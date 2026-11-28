import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

const port = Number(process.env.PORT || 3001);
const host = '127.0.0.1';
const root = process.cwd();
const dataDir = join(root, '.data');
const dbFile = join(dataDir, 'db.json');
const types = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json; charset=utf-8' };
const authAttempts = new Map();
let dbQueue = Promise.resolve();

await mkdir(dataDir, { recursive: true });
try { await stat(dbFile); } catch { await writeFile(dbFile, JSON.stringify({ users:[], establishments:[], sessions:[], pets:[], services:[] }, null, 2)); }

const readDb = async () => JSON.parse(await readFile(dbFile, 'utf8'));
const mutateDb = (mutator) => {
  const operation = dbQueue.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    const temp = `${dbFile}.tmp`;
    await writeFile(temp, JSON.stringify(db, null, 2));
    await rename(temp, dbFile);
    return result;
  });
  dbQueue = operation.catch(() => {});
  return operation;
};
const json = (res, status, payload, extra = {}) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...extra }); res.end(JSON.stringify(payload)); };
const parseBody = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 100_000) throw new Error('PAYLOAD_TOO_LARGE');
  }
  try { return body ? JSON.parse(body) : {}; } catch { throw new Error('INVALID_JSON'); }
};
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((part) => { const [key,...value] = part.trim().split('='); return [key, decodeURIComponent(value.join('='))]; }));
const sessionCookie = (token, maxAge = 60 * 60 * 24 * 7) => `vp_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
const hashPassword = (password) => { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`; };
const verifyPassword = (password, stored) => { const [salt, key] = stored.split(':'); const candidate = scryptSync(password, salt, 64); const original = Buffer.from(key, 'hex'); return candidate.length === original.length && timingSafeEqual(candidate, original); };
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const clean = (value, max = 120) => String(value || '').trim().slice(0, max);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const addDays = (date, days) => { const [y,m,d] = date.split('-').map(Number); const value = new Date(Date.UTC(y,m-1,d + Number(days || 30),12)); return value.toISOString().slice(0,10); };
const getUserContext = async (req) => {
  const token = cookies(req).vp_session;
  if (!token) return null;
  const db = await readDb();
  const session = db.sessions.find((item) => item.token === token && item.expiresAt > Date.now());
  if (!session) return null;
  const user = db.users.find((item) => item.id === session.userId);
  const establishment = db.establishments.find((item) => item.id === user?.establishmentId);
  return user && establishment ? { user, establishment, db, token } : null;
};
const requireAuth = async (req, res) => { const context = await getUserContext(req); if (!context) json(res, 401, { error:'Sua sessão expirou. Entre novamente.' }); return context; };
const rateLimited = (req) => {
  const key = req.socket.remoteAddress || 'local';
  const now = Date.now();
  const recent = (authAttempts.get(key) || []).filter((time) => now - time < 60_000);
  recent.push(now); authAttempts.set(key, recent);
  return recent.length > 12;
};

const api = async (req, res, path) => {
  if (req.method === 'POST' && path === '/api/auth/register') {
    if (rateLimited(req)) return json(res, 429, { error:'Muitas tentativas. Aguarde um minuto.' });
    const body = await parseBody(req);
    const businessName = clean(body.businessName, 80), name = clean(body.name, 80), email = normalizeEmail(body.email), password = String(body.password || '');
    if (businessName.length < 2 || name.length < 2) return json(res, 400, { error:'Informe seu nome e o nome do negócio.' });
    if (!/^\S+@\S+\.\S+$/.test(email)) return json(res, 400, { error:'Digite um e-mail válido.' });
    if (password.length < 8) return json(res, 400, { error:'A senha precisa ter pelo menos 8 caracteres.' });
    const token = randomBytes(32).toString('hex');
    const result = await mutateDb((db) => {
      if (db.users.some((item) => item.email === email)) return null;
      const establishmentId = randomUUID(), userId = randomUUID();
      db.establishments.push({ id:establishmentId, name:businessName, defaultReturnDays:30, createdAt:new Date().toISOString() });
      db.users.push({ id:userId, establishmentId, name, email, passwordHash:hashPassword(password), createdAt:new Date().toISOString() });
      db.sessions.push({ token, userId, expiresAt:Date.now() + 604800000 });
      return { userId };
    });
    if (!result) return json(res, 409, { error:'Já existe uma conta com este e-mail.' });
    return json(res, 201, { ok:true }, { 'Set-Cookie':sessionCookie(token) });
  }
  if (req.method === 'POST' && path === '/api/auth/login') {
    if (rateLimited(req)) return json(res, 429, { error:'Muitas tentativas. Aguarde um minuto.' });
    const body = await parseBody(req), email = normalizeEmail(body.email), password = String(body.password || '');
    const db = await readDb(), user = db.users.find((item) => item.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) return json(res, 401, { error:'E-mail ou senha incorretos.' });
    const token = randomBytes(32).toString('hex');
    await mutateDb((state) => { state.sessions = state.sessions.filter((item) => item.expiresAt > Date.now()); state.sessions.push({ token, userId:user.id, expiresAt:Date.now() + 604800000 }); });
    return json(res, 200, { ok:true }, { 'Set-Cookie':sessionCookie(token) });
  }
  if (req.method === 'POST' && path === '/api/auth/logout') {
    const token = cookies(req).vp_session;
    if (token) await mutateDb((db) => { db.sessions = db.sessions.filter((item) => item.token !== token); });
    return json(res, 200, { ok:true }, { 'Set-Cookie':sessionCookie('', 0) });
  }
  if (req.method === 'GET' && path === '/api/auth/me') {
    const context = await requireAuth(req, res); if (!context) return;
    return json(res, 200, { user:{ id:context.user.id,name:context.user.name,email:context.user.email }, establishment:context.establishment });
  }
  if (path === '/api/pets') {
    const context = await requireAuth(req, res); if (!context) return;
    if (req.method === 'GET') return json(res, 200, { pets:context.db.pets.filter((pet) => pet.establishmentId === context.establishment.id && !pet.archivedAt) });
    if (req.method === 'POST') {
      const body = await parseBody(req);
      const name = clean(body.name, 60), tutorName = clean(body.tutorName, 80), phone = clean(body.phone, 25).replace(/[^\d+]/g,''), service = clean(body.service, 60) || 'Banho', returnDays = Math.min(180, Math.max(7, Number(body.returnDays || 30)));
      if (name.length < 2 || tutorName.length < 2) return json(res, 400, { error:'Informe o nome do pet e do tutor.' });
      const pet = { id:randomUUID(), establishmentId:context.establishment.id, name,tutorName,phone,service,returnDays,lastServiceDate:null,nextReturnDate:null,createdAt:new Date().toISOString() };
      await mutateDb((db) => db.pets.push(pet));
      return json(res, 201, { pet });
    }
  }
  if (path === '/api/services' && req.method === 'POST') {
    const context = await requireAuth(req, res); if (!context) return;
    const body = await parseBody(req);
    const pet = context.db.pets.find((item) => item.id === body.petId && item.establishmentId === context.establishment.id);
    if (!pet) return json(res, 404, { error:'Pet não encontrado.' });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : today();
    const service = { id:randomUUID(), establishmentId:context.establishment.id, petId:pet.id, date, type:clean(body.type,60) || pet.service, amount:Number(body.amount || 0), notes:clean(body.notes,500), createdAt:new Date().toISOString() };
    await mutateDb((db) => { db.services.push(service); const stored = db.pets.find((item) => item.id === pet.id); stored.lastServiceDate = date; stored.nextReturnDate = addDays(date, stored.returnDays); });
    return json(res, 201, { service });
  }
  if (path === '/api/dashboard' && req.method === 'GET') {
    const context = await requireAuth(req, res); if (!context) return;
    const pets = context.db.pets.filter((pet) => pet.establishmentId === context.establishment.id && !pet.archivedAt);
    const now = today();
    const ordered = [...pets].filter((pet) => pet.nextReturnDate).sort((a,b) => a.nextReturnDate.localeCompare(b.nextReturnDate));
    return json(res, 200, { pets, opportunities:ordered.slice(0,8), stats:{ pets:pets.length, dueSoon:ordered.filter((pet) => pet.nextReturnDate >= now && pet.nextReturnDate <= addDays(now,7)).length, overdue:ordered.filter((pet) => pet.nextReturnDate < now).length, services:context.db.services.filter((item) => item.establishmentId === context.establishment.id).length }, today:now });
  }
  return json(res, 404, { error:'Endpoint não encontrado.' });
};

const aliases = { '/':'index.html','/login':'login.html','/cadastro':'cadastro.html','/app':'app.html' };
createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath.startsWith('/api/')) return await api(req, res, urlPath);
    if (urlPath === '/app') { const context = await getUserContext(req); if (!context) { res.writeHead(302,{ Location:'/login' }); return res.end(); } }
    const requested = aliases[urlPath] || urlPath.replace(/^\//,'');
    const safe = normalize(requested).replace(/^(\.\.[/\\])+/, '');
    let filePath = join(root, safe);
    if (!filePath.startsWith(root)) throw new Error('INVALID_PATH');
    if ((await stat(filePath)).isDirectory()) filePath = join(filePath,'index.html');
    const body = await readFile(filePath);
    res.writeHead(200,{ 'Content-Type':types[extname(filePath).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin', 'Cache-Control':extname(filePath)==='.html'?'no-cache':'public, max-age=3600' });
    res.end(body);
  } catch (error) {
    if (error.message === 'PAYLOAD_TOO_LARGE') return json(res,413,{ error:'Conteúdo muito grande.' });
    if (error.message === 'INVALID_JSON') return json(res,400,{ error:'Dados inválidos.' });
    res.writeHead(404,{ 'Content-Type':'text/plain; charset=utf-8' }); res.end('Página não encontrada');
  }
}).listen(port,host,() => console.log(`VoltaPet disponível em http://localhost:${port}`));

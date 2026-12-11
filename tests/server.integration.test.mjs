import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { addCalendarDays, todayInSaoPaulo } from '../domain.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
async function unusedPort(){const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const {port}=probe.address();await new Promise(resolve=>probe.close(resolve));return port;}
test('HTTP system isolates tenants, records explicit outreach and converts a booking once', {timeout:30_000}, async t=>{
  const dataDir=join(root,'.test-data',randomUUID()),port=await unusedPort(),base=`http://127.0.0.1:${port}`;
  await mkdir(dataDir,{recursive:true});
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port),PETORNA_DATA_DIR:dataDir,PILOT_ACCESS:'true',GEMINI_API_KEY:''},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  t.after(async()=>{child.kill();await new Promise(resolve=>child.once('exit',resolve));await rm(dataDir,{recursive:true,force:true});});
  let ready=false;for(let i=0;i<100;i++){if(child.exitCode!==null)break;try{const response=await fetch(base);if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,50));}
  assert.ok(ready,`servidor não iniciou: ${logs}`);
  async function request(path,{method='GET',body,cookie}={}){const response=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});let data={};try{data=await response.json();}catch{}return {response,data};}
  async function account(email){const {response}=await request('/api/auth/register',{method:'POST',body:{name:'Dona Ana',businessName:'Pet shop',email,password:'senha-forte-123'}});assert.equal(response.status,201);const cookie=response.headers.get('set-cookie').split(';')[0];return cookie;}
  const cookieA=await account('ana@example.com'),cookieB=await account('bia@example.com');
  const today=todayInSaoPaulo(),serviceDate=addCalendarDays(today,-31);
  const onboard=await request('/api/onboarding',{method:'POST',cookie:cookieA,body:{tutorName:'Ana',phone:'(11) 99999-1111',petName:'Mel',lastServiceDate:serviceDate,returnIntervalDays:30}});
  assert.equal(onboard.response.status,201);
  const petId=onboard.data.pet.id;
  const pets=await request('/api/pets?limit=100',{cookie:cookieA});assert.equal(pets.data.items.length,1);
  const isolated=await request(`/api/pets/${petId}/history`,{cookie:cookieB});assert.equal(isolated.response.status,404);
  const prepared=await request('/api/whatsapp/prepare',{method:'POST',cookie:cookieA,body:{petId}});assert.equal(prepared.response.status,200);assert.match(prepared.data.url,/^https:\/\/wa\.me\//);
  const suggestions=await request('/api/ai/messages',{method:'POST',cookie:cookieA,body:{petId}});assert.equal(suggestions.response.status,200);assert.equal(suggestions.data.options.length,3);assert.equal(suggestions.data.fallback,true);
  const unconfirmed=await request('/api/outreach',{method:'POST',cookie:cookieA,body:{petId,confirmed:false}});assert.equal(unconfirmed.response.status,400);
  const confirmed=await request('/api/outreach',{method:'POST',cookie:cookieA,body:{petId,confirmed:true,outcome:'awaiting_reply'}});assert.equal(confirmed.response.status,201);
  const scheduledAt=addCalendarDays(today,1)+'T12:00';
  const booking=await request('/api/bookings',{method:'POST',cookie:cookieA,body:{petId,scheduledAt,serviceType:'Banho'} });assert.equal(booking.response.status,201);
  const dashboard=await request('/api/dashboard',{cookie:cookieA});assert.equal(dashboard.data.allOpportunities.items[0].status,'booked');
  const completed=await request(`/api/bookings/${booking.data.booking.id}/complete`,{method:'POST',cookie:cookieA});assert.equal(completed.response.status,200);
  const repeated=await request(`/api/bookings/${booking.data.booking.id}/complete`,{method:'POST',cookie:cookieA});assert.equal(repeated.response.status,200);assert.equal(repeated.data.alreadyConverted,true);assert.equal(repeated.data.service.id,completed.data.service.id);
  const badImport=await request('/api/import/commit',{method:'POST',cookie:cookieA,body:{rows:[{tutorName:'',phone:'x',petName:'',serviceDate:'ontem',returnIntervalDays:2,errors:[],duplicate:false}]}});assert.equal(badImport.response.status,200);assert.equal(badImport.data.created,0);assert.equal(badImport.data.errors.length,1);
  const assistant=await request('/api/ai/ask',{method:'POST',cookie:cookieA,body:{question:'Quantos pets estão em atraso?'}});assert.equal(assistant.response.status,200);assert.equal(typeof assistant.data.text,'string');assert.equal(assistant.data.fallback,true);
  const deleted=await request('/api/account',{method:'DELETE',cookie:cookieB});assert.equal(deleted.response.status,200);
});

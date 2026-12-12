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
const mockGemini = `data:text/javascript,${encodeURIComponent(`
  const fetchOriginal=globalThis.fetch;
  globalThis.fetch=async (url, options)=>{
    if(new URL(url).hostname!=='generativelanguage.googleapis.com')return fetchOriginal(url,options);
    const task=JSON.parse(options.body).contents[0].parts[0].text;
    if(task.includes('Lembre o nome que eu disse'))return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({reply:task.includes('Histórico recente')&&task.includes('Falei sobre a Mel')?'Você falou sobre a Mel.':'Não encontrei o contexto.',action:{type:'none',payload:{},summary:''}})}]}}]});
    if(!task.includes('Cadastre a tutora Nora'))return new Response(null,{status:503});
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
      reply:'Posso cadastrar Nora.',
      action:{type:'create_tutor',summary:'Cadastrar Nora',payload:{name:'Nora'}}
    })}]}}]});
  };
`)}`;
test('HTTP system isolates tenants, records explicit outreach and converts a booking once', {timeout:30_000}, async t=>{
  const dataDir=join(root,'.test-data',randomUUID()),port=await unusedPort(),base=`http://127.0.0.1:${port}`;
  await mkdir(dataDir,{recursive:true});
  const child=spawn(process.execPath,['--import',mockGemini,'server.mjs'],{cwd:root,env:{...process.env,PORT:String(port),PETORNA_DATA_DIR:dataDir,PILOT_ACCESS:'true',GEMINI_API_KEY:'test-key',KIWIFY_WEBHOOK_SECRET:'local-test-secret',KIWIFY_AI_PRODUCT_ID:'test-ai',KIWIFY_ESSENTIAL_PRODUCT_ID:'test-essential'},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  t.after(async()=>{child.kill();await new Promise(resolve=>child.once('exit',resolve));await rm(dataDir,{recursive:true,force:true});});
  let ready=false;for(let i=0;i<100;i++){if(child.exitCode!==null)break;try{const response=await fetch(base);if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,50));}
  assert.ok(ready,`servidor não iniciou: ${logs}`);
  async function request(path,{method='GET',body,cookie,headers}={}){const response=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...headers},body:body?JSON.stringify(body):undefined});let data={};try{data=await response.json();}catch{}return {response,data};}
  async function account(email){const {response}=await request('/api/auth/register',{method:'POST',body:{name:'Dona Ana',businessName:'Pet shop',email,password:'senha-forte-123'}});assert.equal(response.status,201);const cookie=response.headers.get('set-cookie').split(';')[0];return cookie;}
  const cookieA=await account('ana@example.com'),cookieB=await account('bia@example.com');
  const billing=await request('/api/billing/status',{cookie:cookieA});assert.equal(billing.data.checkoutReady,true);assert.match(billing.data.checkoutAi,/arodiPA/);
  await t.test('real Kiwify product offers unlock AI and refund the same order',async()=>{
    const order={order_id:'real-shape-order',order_status:'paid',Product:{product_id:'036f2b70-eb59-11f1-ac7b-abfe8acf6727',product_offer_id:'2e7538f7-a428-400a-9533-db8f83853c10'},Customer:{email:'ana@example.com'},checkout_link:'arodiPA'};
    const send=body=>request('/api/kiwify/webhook',{method:'POST',headers:{'X-Kiwify-Token':'local-test-secret'},body});
    assert.equal((await send(order)).data.changed,true);
    assert.equal((await request('/api/ai/capabilities',{cookie:cookieA})).data.available,true);
    assert.equal((await send(order)).data.reason,'duplicate');
    assert.equal((await send({order:{...order,order_status:'refunded'}})).data.changed,true);
    assert.equal((await request('/api/ai/capabilities',{cookie:cookieA})).data.available,false);
    assert.equal((await send({...order,order_id:'next-purchase'})).data.changed,true);
  });
  await t.test('payments before signup persist and refunded orders cannot reactivate',async()=>{
    const send=(email,status,id)=>request('/api/kiwify/webhook',{method:'POST',headers:{'X-Kiwify-Token':'local-test-secret'},body:{order_id:id,product_id:'test-ai',order_status:status,email}});
    assert.equal((await send('early@example.com','paid','early-order')).data.reason,'awaiting_registration');
    assert.equal((await send('early@example.com','paid','early-order')).data.reason,'duplicate');
    const early=await account('early@example.com');
    assert.equal((await request('/api/billing/status',{cookie:early})).data.active,true);
    assert.equal((await request('/api/ai/capabilities',{cookie:early})).data.available,true);
    assert.equal((await send('early@example.com','refunded','early-order')).data.changed,true);
    assert.equal((await request('/api/billing/status',{cookie:early})).data.active,false);
    await send('refund-first@example.com','refunded','refund-first-order');
    await send('refund-first@example.com','paid','refund-first-order');
    const refunded=await account('refund-first@example.com');
    assert.equal((await request('/api/billing/status',{cookie:refunded})).data.active,false);
    await send('refund-first@example.com','approved','refund-first-order');
    assert.equal((await request('/api/billing/status',{cookie:refunded})).data.active,false);
    await send('refund-first@example.com','paid','new-valid-order');
    assert.equal((await request('/api/billing/status',{cookie:refunded})).data.active,true);
  });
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
  const assistant=await request('/api/ai/ask',{method:'POST',cookie:cookieA,body:{question:'Quantos pets estão em atraso?'}});assert.equal(assistant.response.status,200);assert.equal(typeof assistant.data.text,'string');assert.equal(assistant.data.verified,true);
  const remembered=await request('/api/ai/ask',{method:'POST',cookie:cookieA,body:{question:'Lembre o nome que eu disse',history:[{role:'user',text:'Falei sobre a Mel'}]}});assert.equal(remembered.response.status,200);assert.match(remembered.data.text,/Mel/);
  const createPet=await request('/api/ai/ask',{method:'POST',cookie:cookieA,body:{question:'Criar pet Pipoca para Ana'}});assert.equal(createPet.response.status,200);assert.equal(createPet.data.proposedAction?.type,'create_pet');
  const savedPet=await request('/api/ai/confirm-action',{method:'POST',cookie:cookieA,body:{proposalId:createPet.data.proposedAction.id}});assert.equal(savedPet.response.status,201);assert.equal(savedPet.data.result.pet.name,'Pipoca');
  const removePet=await request('/api/ai/ask',{method:'POST',cookie:cookieA,body:{question:'Excluir pet Pipoca'}});assert.equal(removePet.response.status,200);assert.equal(removePet.data.proposedAction?.type,'archive_pet');
  assert.equal((await request('/api/ai/confirm-action',{method:'POST',cookie:cookieB,body:{proposalId:removePet.data.proposedAction.id}})).response.status,409);
  assert.equal((await request('/api/ai/confirm-action',{method:'POST',cookie:cookieA,body:{proposalId:removePet.data.proposedAction.id}})).response.status,201);
  assert.equal((await request('/api/pets',{cookie:cookieA})).data.items.some(p=>p.name==='Pipoca'),false);
  const cancelledBooking=await request('/api/bookings/'+booking.data.booking.id,{method:'DELETE',cookie:cookieA});assert.equal(cancelledBooking.response.status,409);
  const otherBooking=await request('/api/bookings',{method:'POST',cookie:cookieA,body:{petId,scheduledAt,serviceType:'Banho'}});assert.equal(otherBooking.response.status,201);
  assert.equal((await request('/api/bookings/'+otherBooking.data.booking.id,{method:'DELETE',cookie:cookieB})).response.status,409);
  assert.equal((await request('/api/bookings/'+otherBooking.data.booking.id,{method:'DELETE',cookie:cookieA})).response.status,200);

  await t.test('serves public assets and denies internal files', async()=>{
    for(const path of ['/server.mjs','/.env.example','/.git/config','/handoff.md']){
      assert.equal((await fetch(base+path)).status,404,path);
    }
    assert.equal((await fetch(base+'/app.html',{redirect:'manual'})).status,302);
    assert.equal((await fetch(base+'/assets/workspace.png')).status,200);
  });

  await t.test('AI routes enforce authentication and the active plan', async()=>{
    assert.equal((await request('/api/ai/capabilities')).response.status,401);
    async function payment(eventId, productId, status){
      const { response, data }=await request('/api/kiwify/webhook',{
        method:'POST',headers:{'X-Kiwify-Token':'local-test-secret'},
        body:{event_id:eventId,product_id:productId,order_status:status,email:'bia@example.com'},
      });
      assert.equal(response.status,200);
      assert.equal(data.changed,true);
    }
    for(const [product,status,reason] of [
      ['unknown-product','paid','unknown_product'],
      ['test-ai','pix_generated',null],
    ]){
      const {response,data}=await request('/api/kiwify/webhook',{
        method:'POST',headers:{'X-Kiwify-Token':'local-test-secret'},
        body:{event_id:product,product_id:product,order_status:status,email:'bia@example.com'},
      });
      assert.equal(response.status,200);
      if(reason)assert.equal(data.reason,reason);
      else assert.equal(data.ignored,true);
    }
    await payment('essential-payment','test-essential','paid');
    const capabilities=await request('/api/ai/capabilities',{cookie:cookieB});
    assert.equal(capabilities.data.available,false);
    for(const path of ['ask','messages','prioritize','confirm-action']){
      const result=await request('/api/ai/'+path,{method:'POST',cookie:cookieB,body:{}});
      assert.equal(result.response.status,403,path);
    }
    await payment('complete-payment','test-ai','approved');
    assert.equal((await request('/api/ai/capabilities',{cookie:cookieB})).data.available,true);
    const ask=body=>request('/api/ai/ask',{method:'POST',cookie:cookieB,body});
    assert.equal((await ask({question:' '})).response.status,400);
    assert.equal((await ask({question:'Quantos pets estão em atraso?'})).response.status,200);
    const invented=await request('/api/ai/confirm-action',{
      method:'POST',cookie:cookieB,body:{proposalId:'unknown',action:{type:'create_tutor',payload:{name:'Teste'}}},
    });
    assert.equal(invented.response.status,409);
    const proposal=(await ask({question:'Cadastre a tutora Nora'})).data.proposedAction;
    assert.ok(proposal.id);
    const confirm=(cookie)=>request('/api/ai/confirm-action',{method:'POST',cookie,body:{
      proposalId:proposal.id,action:{type:'create_tutor',payload:{name:'Alterado'}},
    }});
    const otherSession=await request('/api/auth/login',{method:'POST',body:{
      email:'bia@example.com',password:'senha-forte-123',
    }});
    const otherCookie=otherSession.response.headers.get('set-cookie').split(';')[0];
    assert.equal((await confirm(otherCookie)).response.status,409);
    const attempts=await Promise.all([confirm(cookieB),confirm(cookieB)]);
    assert.deepEqual(attempts.map(attempt=>attempt.response.status).sort(),[201,409]);
    assert.equal(attempts.find(attempt=>attempt.response.status===201).data.result.tutor.name,'Nora');
    await payment('complete-refund','test-ai','refunded');
    assert.equal((await ask({question:'Quantos pets estão em atraso?'})).response.status,403);
  });

  const deleted=await request('/api/account',{method:'DELETE',cookie:cookieA});assert.equal(deleted.response.status,200);
});

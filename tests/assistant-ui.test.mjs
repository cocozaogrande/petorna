import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

// Exercise the same send handler used by the panel, including its payload construction.
test('assistant sends a message and includes earlier turns', async()=>{
  const source=await readFile(new URL('../app.js',import.meta.url),'utf8');
  const start=source.indexOf('async function runAiAction(');
  const end=source.indexOf('\ndocument.body.addEventListener',start);
  assert.ok(start>=0&&end>start);
  const payloads=[];
  const fields={
    '#ai-form button[type=submit]':{disabled:false},
    '#ai-generate-messages':{disabled:false},
    '#ai-pet':{value:'pet-1'},
    '#assistant-input':{value:''},
  };
  const context={
    aiBusy:false,aiAvailable:true,aiHistory:[],
    $:selector=>fields[selector],
    toast:()=>{},
    addAiMessage:()=>{},
    addAiTyping:()=>({remove(){}}),
    aiApi:async(path,payload)=>{payloads.push({path,payload});return {text:'Resposta'};},
  };
  await runInNewContext(source.slice(start,end)+'\n(async()=>{await runAiAction("ask","Meu pet é Mel");await runAiAction("ask","Qual é o nome dele?");})()',context);
  assert.equal(payloads.length,2);
  assert.equal(payloads[0].payload.question,'Meu pet é Mel');
  assert.equal(payloads[1].payload.history[0].text,'Meu pet é Mel');
});

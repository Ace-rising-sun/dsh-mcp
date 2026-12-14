import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startServer } from '../src/http-server.mjs';
import { createActions, definitions } from '../src/tools.mjs';
import { readConnection, publishConnection, connectionDirectory } from '../src/connection.mjs';
const token = 'a'.repeat(64);
const opts = { instance: 'test', allowWrites: true, maxOutputChars: 16000 };
const msg = (seq, text) => ({ seq, time: 1, type: 'user/message', data: { id: 'm'+seq, content: [{ type:'text',text }], source:{kind:'user',rpcId:'request-'+seq} } });
function services(events=[]) {
 return { get:()=>undefined, sessionQuery:{readSession:async()=>({events})}, sessionController:{
  list:async()=>({items:[{sessionId:'s1',cwd:'/workspace',projections:{title:'Tests'},running:false}]}),
  state:async()=>({active:false,running:false}),prompt:async()=>({accepted:true}),cancel:async()=>({accepted:true}),
 }};
}

test('backward and forward pages have stable event cursors',async()=>{
 const actions=createActions(services([msg(1,'one'),msg(3,'two'),msg(7,'three')]),opts);
 const read=p=>actions.dsh_read(definitions.dsh_read.schema.parse({sessionId:'s1',...p}));
 const latest=await read({limit:2});assert.deepEqual(latest.records.map(r=>r.seq),[3,7]);assert.equal(latest.nextBeforeSeq,3);assert(latest.hasMore);
 assert.deepEqual((await read({beforeSeq:3})).records.map(r=>r.seq),[1]);
 assert.deepEqual((await read({afterSeq:1,limit:1})).records.map(r=>r.seq),[3]);
});

test('large text is explicitly clipped inside the serialized budget',async()=>{
 const actions=createActions(services([msg(1,'x'.repeat(20000))]),opts);
 const result=await actions.dsh_read(definitions.dsh_read.schema.parse({sessionId:'s1',maxChars:1000}));
 assert(result.records[0].clipped);assert(JSON.stringify(result).length<=1000);assert.equal(result.records[0].seq,1);
});

test('receipt matching never treats text mentioning the request id as acceptance',async()=>{
 const events=[msg(1,'mentions request-99'),msg(2,'actual')];
 const actions=createActions(services(events),opts);
 assert.equal((await actions.dsh_receipt({sessionId:'s1',requestId:'request-99'})).observed,false);
 assert.equal((await actions.dsh_receipt({sessionId:'s1',requestId:'request-2'})).observed,true);
});

test('read-only bridge refuses send and cancel before reaching native mutations',async()=>{
 const ctx=services();ctx.sessionController.prompt=ctx.sessionController.cancel=()=>assert.fail('mutation reached');
 const actions=createActions(ctx,{...opts,allowWrites:false});
 await assert.rejects(actions.dsh_send({sessionId:'s1',requestId:'r',text:'test'}),{code:'read_only'});
 await assert.rejects(actions.dsh_cancel({sessionId:'s1'}),{code:'read_only'});
 await assert.rejects(actions.dsh_schedules({query:'',offset:0,limit:20}),{code:'schedule_unavailable'});
});

test('authenticated MCP boundary validates lifecycle, origins and schemas',async t=>{
 const actions=createActions(services([msg(1,'hello')]),opts);
 const server=await startServer({token,actions,port:0});t.after(()=>server.close());
 assert.equal((await fetch(server.url)).status,401);
 assert.equal((await fetch(server.url,{headers:{Authorization:'Bearer '+token,Origin:'https://other.example'}})).status,403);
 assert.equal((await fetch(server.url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})})).status,400);
 const client=new Client({name:'test',version:'1.0.0'});t.after(()=>client.close());
 await client.connect(new StreamableHTTPClientTransport(new URL(server.url),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
 assert.equal((await client.listTools()).tools.length,9);
 const result=await client.callTool({name:'dsh_read',arguments:{sessionId:'s1'}});assert(JSON.stringify(result).includes('hello'));
 const bad=await client.callTool({name:'dsh_send',arguments:{sessionId:'s1',text:'missing requestId'}});assert(bad.isError);
});

test('private descriptors refuse remote endpoints and ambiguous instances; cleanup cannot remove a replacement',async t=>{
 const home=await mkdtemp(join(tmpdir(),'codex-dsh-test-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const value={version:1,instance:'test',connectionId:'old',token,url:'http://127.0.0.1:12345/mcp'};
 const clean=await publishConnection(home,value);assert.equal((await readConnection({home})).instance,'test');
 await publishConnection(home,{...value,connectionId:'new'});await clean();assert.equal((await readConnection({home})).connectionId,'new');
 await publishConnection(home,{...value,instance:'second'});await assert.rejects(readConnection({home}),/Multiple/);
 const file=join(connectionDirectory(home),'test.json');
 await writeFile(file,JSON.stringify({...value,url:'http://example.com:12345/mcp'}),{mode:0o600});
 await assert.rejects(readConnection({home,instance:'test'}),/loopback/);
 if(process.platform!=='win32') {await chmod(file,0o644);await assert.rejects(readConnection({home,instance:'test'}),/private/);}
});

test('long message fragments can be reassembled without losing text',async()=>{
 const original='abcdef'.repeat(3000);const actions=createActions(services([msg(7,original)]),opts);
 let offset=0;let text='';
 do {const r=await actions.dsh_read(definitions.dsh_read.schema.parse({sessionId:'s1',eventSeq:7,textOffset:offset,maxChars:1000}));const m=r.records[0];text+=m.text;offset=m.nextTextOffset;}while(offset!==null&&offset!==undefined);
 assert.equal(text,original);
});

test('connection loss after mutation is reported as unknown without replaying it',async t=>{
 const {connector}=await import('../src/client.mjs');const {setTimeout:delay}=await import('node:timers/promises');
 const home=await mkdtemp(join(tmpdir(),'codex-dsh-unknown-'));t.after(()=>rm(home,{recursive:true,force:true}));
 let count=0;let server;
 const actions=createActions(services(),opts);
 actions.dsh_send=async()=>{count++;setTimeout(()=>{void server.close();},5);await delay(50);return {accepted:true};};
 server=await startServer({token,actions,port:0});t.after(()=>server.close());
 await publishConnection(home,{version:1,instance:'test',connectionId:'test',token,url:server.url});
 const remote=connector({home,instance:'test'});t.after(()=>remote.close());
 const result=await remote.call('dsh_send',{sessionId:'s1',requestId:'r1',text:'test'});
 assert(result.isError);assert(JSON.stringify(result).includes('outcome_unknown'));assert.equal(count,1);
});

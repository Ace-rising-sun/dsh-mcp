const root=process.env.PROBE_ROOT;
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {writeFile} from 'node:fs/promises';
const require=createRequire(process.env.DSH_RUNTIME_ANCHOR);
const load=async n=>import(require.resolve('@deepseek-ai/'+n));
const {runProfile}=await load('dsh/profile-boot');
const {loadLayeredEnv}=await load('dsh-app-boot');
const {LlmAdapter}=await load('dsh-llm');
const report=[]; const pass=(name,data={})=>{report.push({name,status:'PASS',...data});console.log('PASS',name,JSON.stringify(data));};
class FixtureAdapter extends LlmAdapter {
 blocked = false;
 async listModels(provider){return [{provider,id:'fixture',name:'Deterministic transport fixture'}];}
 async resolveModel(provider,id){return {provider,id,name:id,context:{contextWindow:131072},defaultMaxTokens:256,inputModalities:['text']};}
 async *stream(options){
  const text=JSON.stringify(options.messages.filter(m=>m.role==='user').at(-1)?.content??[]);
  if(text.includes('DSH_PROBE_BLOCK') && !this.blocked){ this.blocked = true; await delay(60000,undefined,{signal:options.signal}); }
  const output='DSH_PROBE_OK';
  yield {type:'block-start',index:0,blockType:'text'};
  yield {type:'text-delta',index:0,text:output};
  yield {type:'block-end',index:0,block:{type:'text',text:output}};
  yield {type:'usage',usage:{inputTokens:1,outputTokens:1}};
  yield {type:'finish',reason:'stop'};
 }
}
process.chdir(root+'/workspace');
const {ctx}=await runProfile({profile:'web',patchFiles:[root+'/overlay.yml'],args:['--no-open','--port','0'],environment:loadLayeredEnv('dsh-feasibility')});
const sig=()=>AbortSignal.timeout(15000);
async function waitFor(fn,limit=10000){const until=Date.now()+limit;while(Date.now()<until){const v=await fn();if(v)return v;await delay(30);}throw Error('condition timed out');}
try{
 const adapter = new FixtureAdapter();ctx.llm.registerAdapter(['feasibility'],adapter);
 const created=await ctx.sessionController.create({cwd:process.cwd(),sessionId:'codex-dsh-feasibility-main'});
 const sid=created.sessionId;
 await ctx.sessionController.rename({sessionId:sid,title:'Codex dsh feasibility — disposable'});
 const listed=await ctx.sessionController.list();assert(listed.items.some(x=>x.id===sid||x.sessionId===sid));pass('session.create-list-rename',{sessionId:sid});
 const initial=await ctx.sessionController.state({sessionId:sid},sig());assert.equal(initial.running,false);pass('session.passive-state');
 const req={sessionId:sid,requestId:'probe-send-once',mode:'queue',content:[{type:'text',text:'DSH_PROBE_PING'}],clientTimeZone:'Asia/Shanghai'};
 const accepted=await Promise.all([ctx.sessionController.prompt(req,sig()),ctx.sessionController.prompt(req,sig())]);assert(accepted.every(x=>x.accepted));
 await waitFor(async()=>{const state=await ctx.sessionController.state({sessionId:sid},sig());return !state.running&&state.cursor>initial.cursor;});
 const raw=await ctx.sessionQuery.readSession(sid);console.log('RAW_SHAPE',Object.keys(raw));
 const page=await ctx.sessionController.events({address:{kind:'session',sessionId:sid},maxMessages:50},sig());
 console.log('PAGE_SHAPE',Object.keys(page));
 await writeFile(root+'/test-session.json',JSON.stringify({raw,page},null,2));
 assert(JSON.stringify(page).includes('DSH_PROBE_OK'));pass('message.send-and-completion');
 const count=JSON.stringify(raw).split('probe-send-once').length-1;console.log('REQUEST_ID_OCCURRENCES',count);
 const records=Array.isArray(raw)?raw:raw.events??raw.log??[];
 assert.equal(records.filter(e=>e.type==='user/message'&&JSON.stringify(e).includes('probe-send-once')).length,1);pass('message.concurrent-request-id-deduplication');
 const blockers=await ctx.sessionController.prompt({...req,requestId:'probe-cancel',content:[{type:'text',text:'DSH_PROBE_BLOCK'}]},sig());assert(blockers.accepted);
 await waitFor(async()=>{const s=await ctx.sessionController.state({sessionId:sid},sig());return s.running && adapter.blocked;});pass('session.running-state');
 const cancelled=await ctx.sessionController.cancel({sessionId:sid});assert(cancelled.accepted);
 await waitFor(async()=>!(await ctx.sessionController.state({sessionId:sid},sig())).running);pass('session.cancel-and-idle');
 const task=await ctx.schedule.create({title:'Codex dsh feasibility cron',prompt:'DSH_PROBE_SCHEDULE',timing:{kind:'cron',cron:{expression:'0 9 * * 1-5',time_zone:'Asia/Shanghai'}},target:{kind:'session',sessionId:sid}});
 console.log('TASK_SHAPE',Object.keys(task));await writeFile(root+'/test-schedule.json',JSON.stringify(task,null,2));
 const tid=task.id??task.record?.id;assert(tid);
 const catalog=await ctx.schedule.catalog();assert(JSON.stringify(catalog).includes(tid));
 const detail=await ctx.schedule.view({id:tid});assert(JSON.stringify(detail).includes('Asia/Shanghai'));pass('schedule.create-catalog-view-timezone',{taskId:tid});
 const run=await ctx.schedule.run({id:tid},sig());
 const history=await ctx.schedule.history({id:tid,limit:10});console.log('HISTORY',JSON.stringify(history));
 assert(JSON.stringify(history).includes(sid));pass('schedule.manual-run-history-session-link');
 await waitFor(async()=>!((await ctx.sessionController.state({sessionId:sid},sig())).running));
 const final=await ctx.sessionController.events({address:{kind:'session',sessionId:sid},maxMessages:50},sig());assert(JSON.stringify(final).includes('DSH_PROBE_SCHEDULE'));pass('schedule.delivered-instruction-in-session');
 await ctx.schedule.edit({id:tid,action:'update',patch:{active:false}});pass('schedule.pause');
 const timerTask=await ctx.schedule.create({title:'Codex dsh feasibility timer',prompt:'DSH_PROBE_AUTO_TIMER',timing:{kind:'after',after_seconds:1},target:{kind:'session',sessionId:sid}});
 const timerHistory=await waitFor(async()=>{const h=await ctx.schedule.history({id:timerTask.id,limit:10});return h.records?.length?h:false;});
 assert.equal(timerHistory.records[0].targetSessionId,sid);assert.equal((await ctx.schedule.view({id:timerTask.id})).status,'ended');pass('schedule.real-timer-auto-delivery');
 await waitFor(async()=>!(await ctx.sessionController.state({sessionId:sid},sig())).running);
 for(const kind of ['new_once','new']){
  const t=await ctx.schedule.create({title:'Codex dsh feasibility '+kind,prompt:'DSH_PROBE_NEW_DESTINATION',timing:{kind:'after',after_seconds:300},target:{kind,create:{cwd:process.cwd()}}});
  await ctx.schedule.run({id:t.id},sig());const h=await ctx.schedule.history({id:t.id,limit:10});assert(h.records.length===1);const dest=h.records[0].targetSessionId;assert.notEqual(dest,sid);
  await waitFor(async()=>!(await ctx.sessionController.state({sessionId:dest},sig())).running);
  const destPage=await ctx.sessionController.events({address:{kind:'session',sessionId:dest},maxMessages:20},sig());assert(JSON.stringify(destPage).includes('DSH_PROBE_OK'));
  if(kind==='new_once')assert.equal((await ctx.schedule.view({id:t.id})).target.sessionId,dest);
  await ctx.schedule.edit({id:t.id,action:'update',patch:{active:false}});pass('schedule.'+kind+'-target-and-history-link');
 }
 // Real user history is copied into this isolated home as a read-only snapshot; never activated.
 const snapshotIds=JSON.parse(await (await import('node:fs/promises')).readFile(root+'/snapshots.json','utf8'));
 for(const id of snapshotIds){
  assert.equal((await ctx.sessionController.state({sessionId:id},sig())).active,false);
  const snapshot=await ctx.sessionQuery.readSession(id);assert(snapshot.events.length>50);
  const surface=await ctx.sessionQuery.readSurface(id);assert(surface);
  assert.equal((await ctx.sessionController.state({sessionId:id},sig())).active,false);
  pass('real-history.snapshot-replay-and-surface-validation',{sessionId:id,eventCount:snapshot.events.length});
 }


 const plugin=await import('../dist/host.mjs');await ctx.plugin(plugin,{port:0});const {readConnection}=await import('../src/connection.mjs');const bridge=await readConnection({home:process.env.DSH_HOME,instance:'web'});assert(bridge);
 const sdkRequire=createRequire(import.meta.url);const {Client}=await import(sdkRequire.resolve('@modelcontextprotocol/sdk/client/index.js'));
 const {StreamableHTTPClientTransport}=await import(sdkRequire.resolve('@modelcontextprotocol/sdk/client/streamableHttp.js'));
 assert.equal((await fetch(bridge.url)).status,401);pass('mcp.unauthenticated-request-rejected');
 const client=new Client({name:'codex-dsh-test',version:'0.0.0'});
 await client.connect(new StreamableHTTPClientTransport(new URL(bridge.url),{requestInit:{headers:{Authorization:'Bearer '+bridge.token}}}));
 const toolkit=await client.listTools();assert.equal(toolkit.tools.length,9);pass('mcp.plugin-load-auth-handshake-tool-discovery',{toolCount:toolkit.tools.length});
 const result=await client.callTool({name:'dsh_sessions',arguments:{}});assert(JSON.stringify(result).includes(sid));pass('mcp.real-dsh-session-query');
 const result2=await client.callTool({name:'dsh_schedule_read',arguments:{id:tid}});assert(JSON.stringify(result2).includes(sid));pass('mcp.schedule-history-query');
 await writeFile(root+'/connection.private.json',JSON.stringify(bridge),{mode:0o600});
 await writeFile(root+'/mcp-ready', 'ready');
 await writeFile(root+'/report.json',JSON.stringify(report,null,2));
 console.log('MCP_READY_FOR_CODEX_APP_SERVER');
 for(let i=0;i<720;i++){if((await import('node:fs')).existsSync(root+'/app-server-done'))break;await delay(250);}
 await client.close();

}catch(e){console.error('PROBE_FAILURE',e.stack);await writeFile(root+'/report.json',JSON.stringify([...report,{status:'FAIL',error:e.message}],null,2));process.exitCode=1;}
finally{await ctx.fiber.dispose();console.log('PROBE_DISPOSED');}

const root=process.env.PROBE_ROOT;
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const require=createRequire(process.env.DSH_RUNTIME_ANCHOR);
const {runProfile}=await import(require.resolve('@deepseek-ai/dsh/profile-boot'));
const {loadLayeredEnv}=await import(require.resolve('@deepseek-ai/dsh-app-boot'));
process.chdir(root+'/workspace');
const {ctx}=await runProfile({profile:'web',patchFiles:[root+'/overlay.yml'],args:['--no-open','--port','0'],environment:loadLayeredEnv('dsh-feasibility')});
const report=[];const pass=name=>{report.push({name,status:'PASS'});console.log('PASS',name);};
try{
 const id='codex-dsh-feasibility-main';const sig=()=>AbortSignal.timeout(10000);
 const state=await ctx.sessionController.state({sessionId:id},sig());assert.equal(state.active,false);pass('restart.cold-session-passive-state');
 const page=await ctx.sessionController.events({address:{kind:'session',sessionId:id},maxMessages:50},sig());assert(JSON.stringify(page).includes('DSH_PROBE_CODEX_TRANSPORT'));pass('restart.message-history-persisted');
 assert.equal((await ctx.sessionController.state({sessionId:id},sig())).active,false);pass('restart.history-read-does-not-activate-agent');
 const tasks=await ctx.schedule.catalog();assert.equal(tasks.length,4);pass('restart.schedule-catalog-persisted');
 const cron=tasks.find(t=>t.title.endsWith('cron'));assert.equal(cron.status,'paused');assert.equal(cron.timeZone,'Asia/Shanghai');
 const history=await ctx.schedule.history({id:cron.id,limit:10});assert.equal(history.records[0].targetSessionId,id);pass('restart.schedule-history-and-pause-persisted');
 const auto=tasks.find(t=>t.title.endsWith('timer'));assert.equal(auto.status,'ended');assert((await ctx.schedule.history({id:auto.id,limit:10})).records.length===1);pass('restart.one-shot-timer-not-redelivered');
 const plugin=await import('../dist/host.mjs');await ctx.plugin(plugin,{port:0});
 const {readConnection}=await import('../src/connection.mjs');const current=await readConnection({home:process.env.DSH_HOME,instance:'web'});
 const previous=JSON.parse(await (await import('node:fs/promises')).readFile(root+'/connection.private.json','utf8'));assert.equal(current.token,previous.token);pass('restart.mcp-credential-persisted');
}catch(e){report.push({status:'FAIL',error:e.message});console.error(e.stack);process.exitCode=1;}
finally{await ctx.fiber.dispose();await writeFile(root+'/restart-report.json',JSON.stringify(report,null,2));console.log('PROBE_DISPOSED');}

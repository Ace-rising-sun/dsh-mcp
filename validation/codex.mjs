// Independent protocol client: no dependency on a messaging bridge or another project.
import { spawn } from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { mkdir,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=process.env.PROBE_ROOT;
const project=new URL('..',import.meta.url).pathname;
process.env.CODEX_HOME=root+'/codex-home';await mkdir(process.env.CODEX_HOME,{recursive:true});
await writeFile(process.env.CODEX_HOME+'/config.toml',`[mcp_servers.dsh_probe]\ncommand = ${JSON.stringify(process.execPath)}\nargs = ${JSON.stringify([decodeURIComponent(project)+'dist/cli.mjs','serve','--home',root+'/home'])}\nstartup_timeout_sec = 15\n`);
const child=spawn(process.env.CODEX_EXECUTABLE||'codex',['app-server','--listen','stdio://'],{env:process.env,stdio:['pipe','pipe','pipe'],windowsHide:true});
child.stderr.resume();
let next=0;const pending=new Map();const results=[];
const pass=name=>{results.push({name,status:'PASS'});console.log('PASS',name);};
const request=(method,params)=>new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},20000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
createInterface({input:child.stdout}).on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}if(m.id!==undefined&&!m.method){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result);}else if(m.id!==undefined)child.stdin.write(JSON.stringify({id:m.id,error:{code:-32601,message:'Not supported in isolated validation'}})+'\n');});
child.on('error',e=>{for(const p of pending.values())p.reject(e);pending.clear();});
try{
 await request('initialize',{clientInfo:{name:'codex_dsh_validation',version:'0.1.0'},capabilities:{experimentalApi:true}});child.stdin.write(JSON.stringify({method:'initialized'})+'\n');pass('codex.app-server-initialize');
 const {thread}=await request('thread/start',{cwd:root+'/workspace',ephemeral:true,sandbox:'read-only',approvalPolicy:'on-request'});
 const listing=await request('mcpServerStatus/list',{threadId:thread.id,serverName:'dsh_probe',limit:10});assert(JSON.stringify(listing).includes('dsh_sessions'));pass('codex.bundled-stdio-tool-discovery');
 const call=(tool,args)=>request('mcpServer/tool/call',{threadId:thread.id,server:'dsh_probe',tool,arguments:args});
 assert(JSON.stringify(await call('dsh_sessions',{})).includes('codex-dsh-feasibility-main'));pass('codex.existing-session-query');
 assert(JSON.stringify(await call('dsh_schedules',{})).includes('feasibility cron'));pass('codex.schedule-query');
 assert(JSON.stringify(await call('dsh_send',{sessionId:'codex-dsh-feasibility-main',requestId:'codex-runtime-probe',text:'DSH_PROBE_CODEX_TRANSPORT'})).includes('accepted'));pass('codex.send-receipt');
 let readback;
 for(let i=0;i<60;i++){readback=await call('dsh_read',{sessionId:'codex-dsh-feasibility-main'});if(JSON.stringify(readback).includes('DSH_PROBE_CODEX_TRANSPORT'))break;await delay(50);}
 await writeFile(root+'/codex-readback.json',JSON.stringify(readback,null,2));
 assert(JSON.stringify(readback).includes('DSH_PROBE_CODEX_TRANSPORT'));pass('codex.message-readback');
 assert(JSON.stringify(await call('dsh_receipt',{sessionId:'codex-dsh-feasibility-main',requestId:'codex-runtime-probe'})).includes('observed'));pass('codex.request-reconciliation');
}catch(e){results.push({status:'FAIL',error:e.message});console.error(e.stack);process.exitCode=1;}
finally{child.kill();await writeFile(root+'/codex-report.json',JSON.stringify(results,null,2));}

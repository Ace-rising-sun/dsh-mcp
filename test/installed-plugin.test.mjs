import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

test('installed plugin exposes nine tools through the actual Codex loader',{
 skip:process.env.CODEX_DSH_TEST_CODEX!=='1',timeout:60000,
},async t=>{
 const root=await mkdtemp(join(tmpdir(),'codex-dsh-loader-'));await mkdir(join(root,'home'));
 const env={...process.env,CODEX_HOME:join(root,'home'),CODEX_DSH_DATA_DIR:join(root,'data')};
 const executable=env.CODEX_EXECUTABLE||'codex';
 execFileSync(process.execPath,['install.mjs'],{cwd:resolve('.'),env,stdio:'pipe',timeout:30000});
 const child=spawn(executable,['app-server','--listen','stdio://'],{cwd:root,env,stdio:['pipe','pipe','pipe'],windowsHide:true});let diagnostic='';child.stderr.on('data',chunk=>{diagnostic=(diagnostic+chunk.toString()).slice(-8000);});
 const pending=new Map();let next=0;
 t.after(async()=>{child.kill();for(const p of pending.values())p.reject(Error('finished'));pending.clear();await rm(root,{recursive:true,force:true});});
 const request=(method,params)=>new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'));},20000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:e=>{clearTimeout(timer);reject(e);}});child.stdin.write(JSON.stringify({id,method,params})+'\n');});
 createInterface({input:child.stdout}).on('line',line=>{let m;try{m=JSON.parse(line);}catch{return;}if(m.id===undefined||m.method)return;const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result);});
 child.on('error',e=>{for(const p of pending.values())p.reject(e);pending.clear();});
 await request('initialize',{clientInfo:{name:'codex_dsh_loader_test',version:'0.1.2'},capabilities:{experimentalApi:true}});child.stdin.write(JSON.stringify({method:'initialized'})+'\n');
 const {thread}=await request('thread/start',{cwd:root,ephemeral:true,sandbox:'read-only',approvalPolicy:'on-request'});
 const result=await request('mcpServerStatus/list',{threadId:thread.id,limit:100});
 function find(value){if(!value||typeof value!=='object')return;if(value.name&&value.tools&&JSON.stringify(value.tools).includes('dsh_sessions'))return value;for(const x of Object.values(value)){const hit=find(x);if(hit)return hit;}}
 const server=find(result);assert(server,'A plugin registration is not enough: its MCP tools must load. '+diagnostic.slice(-3000));assert.equal(Object.keys(server.tools).length,9);
});

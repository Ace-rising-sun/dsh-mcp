import {parseArgs} from 'node:util';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,chmod} from 'node:fs/promises';
import {existsSync,createWriteStream} from 'node:fs';
import {tmpdir,homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const {values}=parseArgs({options:{app:{type:'string'},codex:{type:'string'},'with-snapshots':{type:'boolean',default:false}}});
if(!values.app)throw Error('Required: --app <DeepSeek Harness.app>; optional --codex <Codex executable>');
const app=resolve(values.app);const project=fileURLToPath(new URL('..',import.meta.url));
const root=await mkdtemp(join(tmpdir(),'codex-dsh-probe-'));await chmod(root,0o700);
const runtimeAnchor=join(app,'Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/package.json');
const executable=join(app,'Contents/MacOS/DeepSeek Harness');
for(const p of ['workspace','agents','home'])await mkdir(join(root,p));
await copyFile(join(project,'validation/overlay.yml'),join(root,'overlay.yml'));
const snapshots=[];
if(values['with-snapshots']){
 const {glob,stat}=await import('node:fs/promises');const source=join(homedir(),'.dsh/sessions');const files=[];
 for await(const rel of glob('**/session.v4.jsonl.zstd',{cwd:source}))files.push({rel,time:(await stat(join(source,rel))).mtimeMs});
 for(const {rel} of files.sort((a,b)=>b.time-a.time).slice(0,2)){
  const dest=join(root,'home/sessions',rel);await mkdir(join(dest,'..'),{recursive:true});await copyFile(join(source,rel),dest);snapshots.push(rel.split('/').at(-2));
 }
}
await writeFile(join(root,'snapshots.json'),JSON.stringify(snapshots));
const env={...process.env,PROBE_ROOT:root,DSH_RUNTIME_ANCHOR:runtimeAnchor,DSH_HOME:join(root,'home'),DSH_AGENTS_HOME:join(root,'agents'),DSH_TELEMETRY_DISABLED:'1',ELECTRON_RUN_AS_NODE:'1',CODEX_EXECUTABLE:values.codex||'codex'};
function launch(command,args,label,childEnv=env){
 const log=createWriteStream(join(root,label+'.log'),{mode:0o600});const child=spawn(command,args,{cwd:join(root,'workspace'),env:childEnv,stdio:['ignore','pipe','pipe']});child.stdout.pipe(log);child.stderr.pipe(log);
 const done=new Promise((r,j)=>{child.once('error',j);child.once('exit',(code,signal)=>{log.end();code===0?r():j(Error(label+' exited '+(code??signal)));});});
 // Keep an early failure observed until the orchestrator reaches its await.
 done.catch(()=>{});return {child,done};
}
const host=launch(executable,[join(project,'validation/integration.mjs')],'integration');
try{
 const until=Date.now()+60000;
 while(!existsSync(join(root,'mcp-ready'))){if(host.child.exitCode!==null)await host.done;if(Date.now()>until)throw Error('MCP startup timeout');await delay(100);}
 const botEnv={...env};delete botEnv.ELECTRON_RUN_AS_NODE;
 const bot=launch(process.execPath,[join(project,'validation/codex.mjs')],'codex',botEnv);await bot.done;
 await writeFile(join(root,'app-server-done'),'done');await host.done;
 await launch(executable,[join(project,'validation/restart.mjs')],'restart').done;
 const checks=[];for(const file of ['report.json','codex-report.json','restart-report.json'])checks.push(...JSON.parse(await readFile(join(root,file),'utf8')));
 const result={schemaVersion:1,verifiedAt:new Date().toISOString(),mode:'isolated-real-dsh-services-deterministic-model',checks};
 await writeFile(join(root,'combined-report.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({passed:checks.filter(c=>c.status==='PASS').length,failed:checks.filter(c=>c.status!=='PASS').length,report:join(root,'combined-report.json')}));
 if(checks.some(c=>c.status!=='PASS'))process.exitCode=1;
}catch(e){console.error(e.message);console.error('Private diagnostic directory:',root);process.exitCode=1;}
finally{if(host.child.exitCode===null)host.child.kill('SIGTERM');}

import { execFileSync } from 'node:child_process';
import { mkdir, cp, readFile, readdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const {version}=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const data=process.env.CODEX_DSH_DATA_DIR||(process.platform==='win32'?(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local')):process.platform==='darwin'?join(homedir(),'Library','Application Support'):(process.env.XDG_DATA_HOME||join(homedir(),'.local/share')));
const parent=join(data,'Codex DSH','plugins');const target=join(parent,version);
const codex=process.env.CODEX_EXECUTABLE||'codex';
const run=args=>execFileSync(codex,args,{encoding:'utf8',stdio:['ignore','pipe','inherit'],windowsHide:true});
const readState=()=>{const {marketplaces}=JSON.parse(run(['plugin','marketplace','list','--json']));const source=marketplaces.find(row=>row.name==='codex-dsh-local')?.marketplaceSource;const installed=source?JSON.parse(run(['plugin','list','--marketplace','codex-dsh-local','--json'])).installed:[];return {source,installed:installed.some(row=>row.pluginId==='codex-dsh@codex-dsh-local')};};
const previous=readState();
if(previous.source&&previous.source.sourceType!=='local')throw Error('codex-dsh-local is already registered as a non-local source.');
async function sameTree(a,b){const aa=await readdir(a,{withFileTypes:true});const bb=await readdir(b);if(aa.length!==bb.length)return false;for(const e of aa){if(!bb.includes(e.name))return false;const x=join(a,e.name),y=join(b,e.name);if(e.isDirectory()){if(!(await stat(y)).isDirectory()||!await sameTree(x,y))return false;}else if(!(await readFile(x)).equals(await readFile(y)))return false;}return true;}
await mkdir(parent,{recursive:true});const staged=await mkdtemp(join(parent,'.stage-'));
try{
 for(const name of ['.agents','.codex-plugin','.mcp.json','plugin.json','mcp.json','dist','LICENSE','THIRD_PARTY_NOTICES.md'])await cp(join(root,name),join(staged,name),{recursive:true});
 // Resolve launch paths at installation time for clients that do not expand PLUGIN_ROOT.
 for(const file of ['.mcp.json']){const {writeFile}=await import('node:fs/promises');const json=JSON.parse(await readFile(join(staged,file),'utf8'));json.mcpServers['codex-dsh']={type:'stdio',command:process.execPath,args:[join(target,'dist','cli.mjs'),'serve']};await writeFile(join(staged,file),JSON.stringify(json,null,2)+'\n');}
 const exists=await stat(target).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
 if(exists){if(!exists.isDirectory()||!await sameTree(staged,target))throw Error('Different files already exist for this version. They have been preserved.');}
 else await rename(staged,target);
}finally{await rm(staged,{recursive:true,force:true});}
const changed=!previous.source||resolve(previous.source.source)!==resolve(target);
try{
 if(changed){if(previous.source)run(['plugin','marketplace','remove','codex-dsh-local']);run(['plugin','marketplace','add',target]);}
 run(['plugin','add','codex-dsh@codex-dsh-local']);
}catch(error){
 try{
  const now=readState();if(now.installed)run(['plugin','remove','codex-dsh@codex-dsh-local']);
  if(changed){if(now.source)run(['plugin','marketplace','remove','codex-dsh-local']);if(previous.source)run(['plugin','marketplace','add',previous.source.source]);}
  if(previous.installed)run(['plugin','add','codex-dsh@codex-dsh-local']);
 }catch{throw Error('Installation failed; the previous registration could not be fully restored. Review codex plugin list before retrying.');}
 throw error;
}
console.log('Codex DSH '+version+' installed. Reload Codex to discover the tools. Existing robot processes are not restarted.');
console.log('Enable the codex-dsh bundle in your dsh plugin manager separately.');

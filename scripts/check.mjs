import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
const pkg=JSON.parse(await readFile('package.json','utf8'));
for(const path of ['plugin.json','.codex-plugin/plugin.json']){
 const data=JSON.parse(await readFile(path,'utf8'));assert.equal(data.name,pkg.name);assert.equal(data.version,pkg.version);
 const face=data.interface??data.extensions?.['com.openai']?.interface;assert(face.shortDescription.length<=30);
}
for(const path of ['.mcp.json','mcp.json']){const d=JSON.parse(await readFile(path,'utf8'));assert.equal(d.mcpServers['codex-dsh'].type,'stdio');assert(d.mcpServers['codex-dsh'].args.includes('${PLUGIN_ROOT}/dist/cli.mjs'));}
async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){
 if(['node_modules','.git'].includes(e.name))continue;const path=join(dir,e.name);
 if(e.isDirectory())await walk(path);else{
  assert(!/(?:\.private\.json$|\.log$|credentials|connection\.json$)/i.test(path),'Private file in source: '+path);
  if(/\.(?:mjs|json|md|yml|sh|txt)$/.test(path)){
   const text=await readFile(path,'utf8');assert(!/\/Users\/[a-z][^/]*\//.test(text),'Personal path in '+path);
   assert(!/sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}/.test(text),'Possible credential in '+path);
   assert(path === join('scripts','check.mjs') || !/codex-wecom|wecom-codex|WECOM_PLUGIN_ROOT|WECOM_CONFIG_PATH/.test(text),'Coupling to another project in '+path);
  }
 }
}}
await walk('.');console.log('Manifest, public-source and independence checks passed.');

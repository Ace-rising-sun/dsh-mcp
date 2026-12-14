import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
const pkg=JSON.parse(await readFile('package.json','utf8'));
const connection=await readFile('src/connection.mjs','utf8');assert(connection.includes("VERSION = '"+pkg.version+"'"));
assert(!pkg.files.some(path=>['plugin.json','mcp.json','.codex-plugin/','.mcp.json','.agents/'].includes(path)),'Do not ship a Codex plugin.');
assert(pkg.files.includes('install.mjs'));assert(pkg.files.includes('dist/'));
assert.equal(pkg.exports['./locale/*.json'],'./locale/*.json');assert(pkg.files.includes('locale/'));
for(const language of ['en','zh-cn']){const locale=JSON.parse(await readFile('locale/'+language+'.json','utf8'));assert.equal(locale.meta.title,'DSH MCP');assert.equal(typeof locale.meta.description,'string');}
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
await walk('.');console.log('Package, public-source and independence checks passed.');

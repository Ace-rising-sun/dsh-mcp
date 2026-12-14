import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { startServer } from '../src/http-server.mjs';
import { publishConnection } from '../src/connection.mjs';
import { definitions } from '../src/tools.mjs';
import { openCodex, verifyNative } from '../src/codex.mjs';

const project = resolve('.');
const executable = process.env.CODEX_EXECUTABLE || 'codex';
const enabled = process.env.CODEX_DSH_TEST_CODEX === '1';
const token = 'b'.repeat(64);
const legacyId = 'codex-dsh@codex-dsh-local';

async function run(command, args, env) {
  const child = spawn(command, args, { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let stdout = ''; let stderr = '';
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  const timer = setTimeout(() => child.kill(), 30000);
  try {
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    return { code, stdout, stderr };
  } finally { clearTimeout(timer); }
}

async function fixture(t, extraActions = {}) {
  const root = await mkdtemp(join(tmpdir(), 'codex-dsh-native-'));
  const env = { ...process.env, CODEX_HOME: join(root, 'codex'), DSH_HOME: join(root, 'dsh') };
  await mkdir(env.CODEX_HOME);
  const actions = Object.fromEntries(Object.keys(definitions).map(name => [name, async () => ({})]));
  actions.dsh_info = async () => ({ version: '0.2.0', instance: 'fixture', allowWrites: true, scheduleAvailable: true });
  Object.assign(actions, extraActions);
  const server = await startServer({ token, actions, port: 0 });
  await publishConnection(env.DSH_HOME, { version: 1, instance: 'fixture', token, url: server.url, connectionId: 'test' });
  t.after(async () => { await server.close(); await rm(root, { recursive: true, force: true }); });
  return { root, env, server, config: join(env.CODEX_HOME, 'config.toml') };
}

test('native installer migrates the old plugin and preserves unrelated configuration', { skip: !enabled, timeout: 90000 }, async t => {
  const f = await fixture(t);
  const preserved = '# Keep my settings\nmodel = "example"\n\n[mcp_servers.unrelated]\nenabled = false\ncommand = "unused"\n\n[plugins."unrelated@elsewhere"]\nenabled = false\n';
  await writeFile(f.config, preserved, { mode: 0o600 });
  const legacy = join(f.root, 'legacy');
  await mkdir(join(legacy, '.agents/plugins'), { recursive: true });
  await writeFile(join(legacy, 'plugin.json'), JSON.stringify({ name: 'codex-dsh', version: '0.1.2', description: 'Legacy test fixture' }));
  await writeFile(join(legacy, 'mcp.json'), JSON.stringify({ mcpServers: { 'codex-dsh': { type: 'stdio', command: 'node', args: ['unused.mjs'] } } }));
  await writeFile(join(legacy, '.agents/plugins/marketplace.json'), JSON.stringify({ name: 'codex-dsh-local', plugins: [{ name: 'codex-dsh', source: { source: 'local', path: '.' }, policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity' }] }));
  for (const args of [['plugin', 'marketplace', 'add', legacy], ['plugin', 'add', legacyId]]) {
    const result = await run(executable, args, f.env); assert.equal(result.code, 0, result.stderr);
  }
  const result = await run(process.execPath, ['install.mjs', '--instance', 'fixture'], f.env);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /9 tools verified/);
  assert.match(result.stdout, /Removed the legacy/);
  assert(!result.stdout.includes(token)); assert(!result.stderr.includes(token));
  const content = await readFile(f.config, 'utf8');
  assert(content.startsWith('# Keep my settings\nmodel = "example"\n'));
  assert(content.includes('[mcp_servers.unrelated]\nenabled = false\ncommand = "unused"\n'));
  assert(content.includes('[plugins."unrelated@elsewhere"]\nenabled = false\n'));
  assert(content.includes(f.server.url));
  assert(!content.includes('[plugins."' + legacyId + '"]'));
  if (process.platform !== 'win32') assert.equal((await stat(f.config)).mode & 0o777, 0o600);
  const again = await run(process.execPath, ['install.mjs', '--instance', 'fixture'], f.env);
  assert.equal(again.code, 0, again.stderr); assert.equal(await readFile(f.config, 'utf8'), content);
  const codex = await openCodex({ cwd: f.root, env: f.env });
  try {
    const { tools } = await verifyNative(codex, { cwd: f.root, instance: 'fixture' }); assert.equal(tools.length, 9);
    const config = await codex.request('config/read', { includeLayers: true });
    const native = config.config.mcp_servers['codex-dsh']; assert.equal(native.url, f.server.url); assert.equal(native.command, undefined);
    const marketplace = await run(executable, ['plugin', 'marketplace', 'list', '--json'], f.env);
    assert(!JSON.parse(marketplace.stdout).marketplaces.some(row => row.name === 'codex-dsh-local'));
  } finally { await codex.close(); }
});

test('failed native verification rolls back its entry while preserving other settings', { skip: !enabled, timeout: 60000 }, async t => {
  const f = await fixture(t, { dsh_info: async () => ({ instance: 'unexpected', version: '0.2.0' }) });
  const original = '# Keep this\nmodel = "example"\n\n[mcp_servers.unrelated]\nenabled = false\ncommand = "unused"\n';
  await writeFile(f.config, original, { mode: 0o600 });
  const result = await run(process.execPath, ['install.mjs', '--instance', 'fixture'], f.env);
  assert.notEqual(result.code, 0); assert.match(result.stderr, /different dsh instance/);
  assert.equal(await readFile(f.config, 'utf8'), original);
});

test('native Codex never replays an interrupted write', { skip: !enabled, timeout: 60000 }, async t => {
  let calls = 0; let server;
  const f = await fixture(t, { dsh_send: async () => { calls++; setTimeout(() => { void server.close(); }, 5); await delay(80); return { accepted: true }; } });
  server = f.server;
  const installed = await run(process.execPath, ['install.mjs', '--instance', 'fixture'], f.env); assert.equal(installed.code, 0, installed.stderr);
  const codex = await openCodex({ cwd: f.root, env: f.env });
  try {
    const { call } = await verifyNative(codex, { cwd: f.root, instance: 'fixture' });
    let failed = false;
    try { const result = await call('dsh_send', { sessionId: 'disposable', requestId: 'interrupted-once', text: 'fixture only' }); failed = result.isError || result.result?.isError; }
    catch { failed = true; }
    assert(failed, 'A lost write result must not be reported as successful.');
    await delay(150); assert.equal(calls, 1, 'Codex must not replay the mutation.');
  } finally { await codex.close(); }
});

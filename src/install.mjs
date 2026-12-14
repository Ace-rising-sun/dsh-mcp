import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readConnection } from './connection.mjs';
import { openCodex, verifyNative } from './codex.mjs';

const serverKey = 'mcp_servers.codex-dsh';
const legacyId = 'codex-dsh@codex-dsh-local';

export function nativeConfig(previous, connection) {
  if (previous) {
    const ownedHttp = previous.http_headers?.Authorization === 'Bearer ' + connection.token;
    const ownedStdio = previous.command && previous.args?.some(arg => /(?:^|[/\\])cli\.mjs$/.test(arg)) && previous.args.includes('serve');
    if (!ownedHttp && !ownedStdio) throw new Error('An unrelated codex-dsh MCP configuration already exists; it has been preserved.');
  }
  const config = { ...previous, url: connection.url, enabled: true,
    http_headers: { ...previous?.http_headers, Authorization: 'Bearer ' + connection.token } };
  for (const key of ['command', 'args', 'env', 'env_vars', 'cwd', 'bearer_token_env_var', 'env_http_headers', 'http_headers_helper', 'http_headers_helper_env_vars']) delete config[key];
  return config;
}

export async function install(options = {}) {
  const connection = await readConnection(options);
  const redact = error => new Error(String(error.message).replaceAll(connection.token, '[redacted]'));
  const home = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));
  await mkdir(home, { recursive: true, mode: 0o700 });
  const workspace = await mkdtemp(join(tmpdir(), 'codex-dsh-setup-'));
  let codex;
  let written;
  let previous;
  let configFile;
  try {
    codex = await openCodex({ cwd: workspace });
    const current = await codex.request('config/read', { includeLayers: true });
    const layer = current.layers?.find(row => row.name.type === 'user' && !row.name.profile);
    configFile = layer?.name.file || join(home, 'config.toml');
    previous = layer?.config?.mcp_servers?.['codex-dsh'];
    const value = nativeConfig(previous, connection);
    let original;
    try { original = await readFile(configFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    let backup;
    if (original) {
      const backups = join(home, 'backups');
      await mkdir(backups, { recursive: true, mode: 0o700 });
      backup = join(backups, 'codex-dsh-' + Date.now() + '.toml');
      await writeFile(backup, original, { flag: 'wx', mode: 0o600 });
      if (process.platform !== 'win32') await chmod(configFile, 0o600);
    }
    written = await codex.request('config/batchWrite', {
      edits: [{ keyPath: serverKey, value, mergeStrategy: 'replace' }],
      filePath: configFile, expectedVersion: layer?.version,
    });
    if (process.platform !== 'win32') await chmod(configFile, 0o600);
    if (written.status !== 'ok') throw new Error('A higher-priority Codex configuration overrides this MCP entry.');
    await codex.close();
    codex = await openCodex({ cwd: workspace });
    const verified = await verifyNative(codex, { cwd: workspace, instance: connection.instance });
    // The replacement is now proven. A cleanup failure must not remove it.
    written = undefined;
    let legacyCleanup = 'not-needed';
    if (layer?.config?.plugins?.[legacyId]) {
      const run = args => execFileSync(process.env.CODEX_EXECUTABLE || 'codex', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 30000 });
      try {
        run(['plugin', 'remove', legacyId]);
        const remaining = JSON.parse(run(['plugin', 'list', '--marketplace', 'codex-dsh-local', '--json']));
        if (!remaining.installed.length && !remaining.available.some(row => row.name !== 'codex-dsh')) run(['plugin', 'marketplace', 'remove', 'codex-dsh-local']);
        legacyCleanup = 'removed';
      } catch { legacyCleanup = 'incomplete'; }
    }
    return { instance: connection.instance, tools: verified.tools.length, hostVersion: verified.info.version, configFile, backup, legacyCleanup };
  } catch (error) {
    if (written) {
      try {
        await codex.request('config/batchWrite', {
          edits: [{ keyPath: serverKey, value: previous ?? null, mergeStrategy: 'replace' }],
          filePath: configFile, expectedVersion: written.version,
        });
      } catch {
        throw new Error('Setup failed; the configuration changed concurrently or could not be restored. Review the private backup before retrying.');
      }
    }
    throw redact(error);
  } finally {
    await codex?.close();
    await rm(workspace, { recursive: true, force: true });
  }
}

export async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: { home: { type: 'string' }, instance: { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) {
    console.log('node install.mjs [--home <DSH_HOME>] [--instance <name>]\nRegisters the running dsh server as native HTTP MCP in Codex. No Codex plugin or background adapter is installed.');
    return;
  }
  const result = await install(values);
  console.log('Connected Codex directly to dsh instance ' + result.instance + ': ' + result.tools + ' tools verified.');
  console.log('Native MCP configuration: ' + result.configFile);
  if (result.backup) console.log('Private configuration backup: ' + result.backup);
  if (result.legacyCleanup === 'removed') console.log('Removed the legacy Codex DSH plugin registration.');
  if (result.legacyCleanup === 'incomplete') console.log('Native MCP is connected, but legacy plugin cleanup was incomplete. Remove codex-dsh@codex-dsh-local from Codex plugins.');
  console.log('Reload Codex to refresh existing chats. dsh and existing robot processes were not restarted.');
}

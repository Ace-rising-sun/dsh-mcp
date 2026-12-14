import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdir, readFile, readdir, rename, rm, writeFile, lstat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export const VERSION = '0.1.2';
export const instancePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
export const defaultHome = () => resolve(process.env.DSH_HOME || join(homedir(), '.dsh'));
export const connectionDirectory = home => join(home, 'storages', 'codex-dsh', 'connections');

export function validateConnection(value) {
  if (!value || value.version !== 1 || typeof value.token !== 'string' || !/^[a-f0-9]{64}$/.test(value.token)
    || !instancePattern.test(value.instance) || typeof value.connectionId !== 'string') throw new Error('Invalid codex-dsh connection file.');
  const url = new URL(value.url);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.pathname !== '/mcp'
    || url.username || url.password || url.search || url.hash) throw new Error('codex-dsh only connects to a loopback /mcp endpoint.');
  return value;
}

export async function readConnection({ home = defaultHome(), instance } = {}) {
  if (instance && !instancePattern.test(instance)) throw new Error('Invalid dsh instance name.');
  const dir = connectionDirectory(home);
  let names;
  try { names = (await readdir(dir)).filter(name => name.endsWith('.json')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; names = []; }
  if (instance) names = names.filter(name => name === instance + '.json');
  if (!names.length) throw new Error('No dsh connection found. Enable the codex-dsh plugin in dsh first.');
  if (names.length !== 1) throw new Error('Multiple dsh instances found. Select one with --instance.');
  const file = join(dir, names[0]);
  const stat = await lstat(file);
  if (!stat.isFile() || (process.platform !== 'win32' && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()))) {
    throw new Error('The connection file must be a private file owned by the current user.');
  }
  return validateConnection(JSON.parse(await readFile(file, 'utf8')));
}

export async function publishConnection(home, connection) {
  validateConnection(connection);
  const dir = connectionDirectory(home);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, connection.instance + '.json');
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(connection) + '\n', { mode: 0o600, flag: 'wx' });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
  return async () => {
    try {
      const current = JSON.parse(await readFile(file, 'utf8'));
      if (current.connectionId === connection.connectionId) await rm(file);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  };
}

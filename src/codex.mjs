import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { VERSION } from './connection.mjs';

// This process is used only during setup/validation, never as a tool proxy.
export async function openCodex({ cwd, env = process.env, timeout = 30000 } = {}) {
  const child = spawn(env.CODEX_EXECUTABLE || 'codex', [
    '-c', 'plugins."codex-dsh@codex-dsh-local".enabled=false',
    'app-server', '--listen', 'stdio://',
  ], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const pending = new Map();
  const done = new Promise(resolve => child.once('close', resolve));
  let next = 0;
  let stopped = false;
  child.stderr.resume();
  const fail = error => {
    stopped = true;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  child.on('error', () => fail(new Error('Cannot start Codex. Check CODEX_EXECUTABLE or PATH.')));
  child.on('exit', () => fail(new Error('Codex setup process exited.')));
  child.stdin.on('error', () => fail(new Error('Codex setup connection closed.')));
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.id === undefined) return;
    if (message.method) {
      child.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: 'Setup does not approve interactive requests.' } }) + '\n');
      return;
    }
    const request = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) request?.reject(new Error(message.error.message));
    else request?.resolve(message.result);
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    if (stopped) return reject(new Error('Codex setup process is not running.'));
    const id = ++next;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(method + ' timed out; do not blindly retry mutations.'));
    }, timeout);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  });
  const close = async () => { lines.close(); fail(new Error('Setup finished.')); child.kill(); await done; };
  try {
    await request('initialize', { clientInfo: { name: 'codex_dsh_setup', version: VERSION }, capabilities: { experimentalApi: true } });
    child.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
    return { request, close };
  } catch (error) { await close(); throw error; }
}

export async function verifyNative(codex, { cwd, instance }) {
  const { thread } = await codex.request('thread/start', { cwd, ephemeral: true, sandbox: 'read-only', approvalPolicy: 'on-request' });
  const listing = await codex.request('mcpServerStatus/list', { threadId: thread.id, limit: 100 });
  const server = listing.data.find(row => row.name === 'codex-dsh');
  if (!server || Object.keys(server.tools).length !== 9) throw new Error('Codex did not discover all nine dsh tools.');
  const call = (tool, args = {}) => codex.request('mcpServer/tool/call', { threadId: thread.id, server: server.name, tool, arguments: args });
  const info = toolPayload(await call('dsh_info'));
  if (info.instance !== instance) throw new Error('Codex connected to a different dsh instance.');
  return { call, info, tools: Object.keys(server.tools) };
}

export function toolPayload(result) {
  if (result.isError) throw new Error('dsh rejected the verification request.');
  for (const block of result.content ?? []) if (block.type === 'text') return JSON.parse(block.text);
  if (result.result) return toolPayload(result.result);
  throw new Error('Codex returned no dsh verification result.');
}

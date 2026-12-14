// Exercise the installed Codex client directly against the isolated dsh host.
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { install } from '../src/install.mjs';
import { openCodex, verifyNative } from '../src/codex.mjs';

const root = process.env.PROBE_ROOT;
process.env.CODEX_HOME = root + '/codex-home';
await mkdir(process.env.CODEX_HOME, { recursive: true });
const results = [];
const pass = name => { results.push({ name, status: 'PASS' }); console.log('PASS', name); };
let codex;
try {
  const registered = await install({ home: root + '/home', instance: 'web' });
  assert.equal(registered.tools, 9); pass('codex.native-http-config-registration');
  codex = await openCodex({ cwd: root + '/workspace' });
  const { call, tools } = await verifyNative(codex, { cwd: root + '/workspace', instance: 'web' });
  assert.equal(tools.length, 9); pass('codex.native-http-tool-discovery');
  assert(JSON.stringify(await call('dsh_sessions', {})).includes('codex-dsh-feasibility-main')); pass('codex.existing-session-query');
  assert(JSON.stringify(await call('dsh_schedules', {})).includes('feasibility cron')); pass('codex.schedule-query');
  assert(JSON.stringify(await call('dsh_send', { sessionId: 'codex-dsh-feasibility-main', requestId: 'codex-runtime-probe', text: 'DSH_PROBE_CODEX_TRANSPORT' })).includes('accepted')); pass('codex.send-receipt');
  let readback;
  for (let i = 0; i < 60; i++) {
    readback = await call('dsh_read', { sessionId: 'codex-dsh-feasibility-main' });
    if (JSON.stringify(readback).includes('DSH_PROBE_CODEX_TRANSPORT')) break;
    await delay(50);
  }
  await writeFile(root + '/codex-readback.json', JSON.stringify(readback, null, 2));
  assert(JSON.stringify(readback).includes('DSH_PROBE_CODEX_TRANSPORT')); pass('codex.message-readback');
  assert(JSON.stringify(await call('dsh_receipt', { sessionId: 'codex-dsh-feasibility-main', requestId: 'codex-runtime-probe' })).includes('observed')); pass('codex.request-reconciliation');
} catch (error) {
  results.push({ status: 'FAIL', error: error.message }); console.error(error.stack); process.exitCode = 1;
} finally {
  await codex?.close();
  await writeFile(root + '/codex-report.json', JSON.stringify(results, null, 2));
}

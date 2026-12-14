import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeConfig } from '../src/install.mjs';

const connection = { url: 'http://127.0.0.1:51639/mcp', token: 'c'.repeat(64) };

test('native registration preserves tool policy while replacing the legacy transport', () => {
  const previous = { command: 'node', args: ['/package/dist/cli.mjs', 'serve'], env: { OLD: 'value' }, tool_timeout_sec: 70, disabled_tools: ['dsh_cancel'] };
  const config = nativeConfig(previous, connection);
  assert.equal(config.command, undefined); assert.equal(config.env, undefined);
  assert.equal(config.tool_timeout_sec, 70); assert.deepEqual(config.disabled_tools, ['dsh_cancel']);
  assert.equal(config.url, connection.url); assert.equal(config.http_headers.Authorization, 'Bearer ' + connection.token);
  assert.equal(previous.command, 'node');
});

test('installer refuses a conflicting MCP name and can refresh an owned endpoint', () => {
  assert.throws(() => nativeConfig({ url: 'https://other.example/mcp' }, connection), /preserved/);
  const config = nativeConfig({ url: 'http://127.0.0.1:12345/mcp', http_headers: { Authorization: 'Bearer ' + connection.token, 'X-Custom': 'kept' } }, connection);
  assert.equal(config.url, connection.url); assert.equal(config.http_headers['X-Custom'], 'kept');
});

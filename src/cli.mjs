#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { VERSION } from './connection.mjs';
import { toolInventory } from './tools.mjs';
import { connector } from './client.mjs';

export async function main(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    home: { type: 'string' }, instance: { type: 'string' }, help: { type: 'boolean' }, version: { type: 'boolean' },
  } });
  if (values.version) { console.log(VERSION); return; }
  if (values.help) {
    console.log('codex-dsh [serve|status] [--home <DSH_HOME>] [--instance <name>]\nserve: MCP stdio adapter (default). status: check the live dsh connection without printing credentials.'); return;
  }
  const command = positionals[0] ?? 'serve';
  if (positionals.length > 1 || !['serve', 'status'].includes(command)) throw new Error('Unknown command. Use --help.');
  const remote = connector({ home: values.home, instance: values.instance });
  if (command === 'status') {
    try { const result=await remote.call('dsh_info', {});console.log(JSON.stringify(result));if(result.isError)process.exitCode=1; } finally { await remote.close(); }
    return;
  }
  const server = new Server({ name: 'codex-dsh', version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolInventory() }));
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    try { return await remote.call(request.params.name, request.params.arguments ?? {}, extra.signal); }
    catch (error) { return { isError: true, content: [{ type: 'text', text: String(error.message).slice(0, 1000) }] }; }
  });
  server.onclose = () => { void remote.close(); };
  process.once('SIGTERM', () => { void server.close(); });
  process.once('SIGINT', () => { void server.close(); });
  await server.connect(new StdioServerTransport());
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { readConnection, VERSION } from './connection.mjs';
import { definitions } from './tools.mjs';

export function connector(options) {
  let connection;
  let connecting;
  async function getClient() {
    if (connection) return connection;
    if (connecting) return connecting;
    connecting = (async () => {
      const descriptor = await readConnection(options);
      const client = new Client({ name: 'codex-dsh-local', version: VERSION });
      try {
        await client.connect(new StreamableHTTPClientTransport(new URL(descriptor.url), {
          requestInit: { headers: { Authorization: 'Bearer ' + descriptor.token } },
        }), { timeout: 10000 });
        connection = client;
        client.onclose = () => { if (connection === client) connection = undefined; };
        return client;
      } catch {
        await client.close().catch(() => {});
        throw new Error('Cannot connect to dsh. Check that its codex-dsh plugin is enabled and the instance matches.');
      }
    })();
    try { return await connecting; } finally { connecting = undefined; }
  }
  return {
    async call(name, args, signal) {
      if (!definitions[name]) throw new Error('Unknown codex-dsh tool.');
      const client = await getClient();
      try { return await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 35000 }); }
      catch {
        if (connection === client) connection = undefined;
        await client.close().catch(() => {});
        return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: {
          code: name === 'dsh_send' || name === 'dsh_cancel' ? 'outcome_unknown' : 'connection_lost',
          message: 'dsh connection was lost. Writes are never automatically retried. Reconnect and check dsh_receipt/state before taking further action.',
        }, requestId: args?.requestId }) }] };
      }
    },
    async close() { const client = connection; connection = undefined; await client?.close(); },
  };
}

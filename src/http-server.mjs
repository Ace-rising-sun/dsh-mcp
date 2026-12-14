import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { definitions, bounded } from './tools.mjs';
import { VERSION } from './connection.mjs';

function reply(response, status, message) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ error: message }));
}

async function readBody(request) {
  const chunks = []; let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 1024 * 1024) throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }); }
}

export async function startServer({ token, actions, port, maxOutputChars = 16000, maxSessions = 32 }) {
  const sessions = new Map();
  let closing = false;
  const expected = Buffer.from('Bearer ' + token);
  const http = createServer(async (request, response) => {
    if (closing) return reply(response, 503, 'Shutting down.');
    const given = Buffer.from(request.headers.authorization ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reply(response, 401, 'Unauthorized.');
    const authority = `127.0.0.1:${http.address().port}`;
    if (request.headers.host !== authority || (request.headers.origin && request.headers.origin !== 'http://' + authority)) {
      return reply(response, 403, 'Unexpected Host or Origin.');
    }
    if (request.url !== '/mcp') return reply(response, 404, 'Not found.');
    let entry;
    try {
      const sessionId = request.headers['mcp-session-id'];
      entry = sessions.get(sessionId);
      const body = request.method === 'POST' ? await readBody(request) : undefined;
      if (!entry) {
        if (sessionId) return reply(response, 404, 'Unknown MCP session. Reconnect before the next operation.');
        if (request.method !== 'POST' || !isInitializeRequest(body)) return reply(response, 400, 'Initialize an MCP session first.');
        if (sessions.size >= maxSessions) return reply(response, 429, 'Too many MCP sessions.');
        const server = new McpServer({ name: 'codex-dsh', version: VERSION });
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: randomUUID, enableJsonResponse: true,
          onsessioninitialized: id => sessions.set(id, entry),
        });
        entry = { server, transport, lastUsed: Date.now() };
        for (const [name, definition] of Object.entries(definitions)) {
          server.registerTool(name, { description: definition.description, inputSchema: definition.schema, annotations: definition.annotations }, async params => {
            try {
              const result = bounded(await actions[name](params), params.maxChars ?? maxOutputChars);
              return { content: [{ type: 'text', text: JSON.stringify(result) }] };
            } catch (error) {
              const code = typeof error.code === 'string' ? error.code : 'dsh_error';
              const message = String(error.message || 'dsh operation failed.').replaceAll(token, '[redacted]').slice(0, 1000);
              return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code, message } }) }] };
            }
          });
        }
        await server.connect(transport);
        const onclose = transport.onclose;
        transport.onclose = () => { sessions.delete(transport.sessionId); onclose?.(); };
      }
      entry.lastUsed = Date.now();
      await entry.transport.handleRequest(request, response, body);
    } catch (error) {
      if (entry && !entry.transport.sessionId) await entry.server.close().catch(() => {});
      if (!response.headersSent) reply(response, error.status ?? 500, 'MCP request failed.');
      else if (!response.writableEnded) response.end();
    }
  });
  http.requestTimeout = 30000;
  http.headersTimeout = 10000;
  await new Promise((resolve, reject) => { http.once('error', reject); http.listen(port, '127.0.0.1', resolve); });
  const timer = setInterval(() => {
    for (const entry of sessions.values()) if (Date.now() - entry.lastUsed > 3600000) void entry.server.close();
  }, 60000);
  timer.unref();
  let disposal;
  return {
    url: `http://127.0.0.1:${http.address().port}/mcp`,
    close: () => disposal ??= (async () => {
      closing = true; clearInterval(timer);
      const closingHttp = new Promise(resolve => http.close(resolve));
      await Promise.allSettled([...sessions.values()].map(entry => entry.server.close()));
      http.closeAllConnections(); await closingHttp;
    })(),
  };
}

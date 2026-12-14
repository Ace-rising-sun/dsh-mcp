import { z } from 'zod';
import { randomBytes, randomUUID } from 'node:crypto';
import { createActions } from './tools.mjs';
import { startServer } from './http-server.mjs';
import { defaultHome, publishConnection, VERSION, instancePattern } from './connection.mjs';

export const name = 'codex-dsh';
export const inject = ['sessionController', 'sessionQuery', 'credentials'];

export const configSchema = z.object({
  port: z.number().int().min(0).max(65535).default(51639),
  instance: z.string().regex(instancePattern).optional(),
  allowWrites: z.boolean().default(true),
  maxOutputChars: z.number().int().min(1000).max(100000).default(16000),
  maxSessions: z.number().int().min(1).max(128).default(32),
}).strict();

export async function apply(ctx, config = {}) {
  const options = configSchema.parse(config);
  options.instance ??= ctx.get('profileContext')?.name ?? 'default';
  if (!instancePattern.test(options.instance)) throw new Error('Choose a valid codex-dsh instance name.');
  const home = ctx.get('profileContext')?.home ?? defaultHome();
  const credentialKey = `codex-dsh/mcp-${options.instance}`;
  await ctx.credentials.modifyRecord(credentialKey, record => record ?? {
    kind: 'grant', payload: { token: randomBytes(32).toString('hex') },
  });
  const record = await ctx.credentials.readRecord(credentialKey);
  const token = record?.payload?.token;
  if (record?.kind !== 'grant' || !/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Invalid codex-dsh credential record; restore it before enabling the plugin.');
  const server = await startServer({ ...options, token, actions: createActions(ctx, options) });
  let unpublish;
  try {
    unpublish = await publishConnection(home, {
      version: 1, pluginVersion: VERSION, instance: options.instance, connectionId: randomUUID(),
      url: server.url, token, pid: process.pid, allowWrites: options.allowWrites,
    });
  } catch (error) { await server.close(); throw error; }
  ctx.effect(() => async () => {
    try { await server.close(); } finally { await unpublish(); }
  });
  ctx.logger.info(`codex-dsh ${VERSION}: instance ${options.instance} ready (${options.allowWrites ? 'read/write' : 'read-only'}).`);
}

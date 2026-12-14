import { createRequire as __bundleCreateRequire } from 'node:module'; const require = __bundleCreateRequire(import.meta.url);

// src/install.mjs
import { execFileSync } from "node:child_process";
import { chmod, mkdir as mkdir2, mkdtemp, readFile as readFile2, rm as rm2, writeFile as writeFile2 } from "node:fs/promises";
import { homedir as homedir2, tmpdir } from "node:os";
import { join as join2, resolve as resolve2 } from "node:path";
import { parseArgs } from "node:util";

// src/connection.mjs
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { mkdir, readFile, readdir, rename, rm, writeFile, lstat } from "node:fs/promises";
var VERSION = "0.2.0";
var instancePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
var defaultHome = () => resolve(process.env.DSH_HOME || join(homedir(), ".dsh"));
var connectionDirectory = (home) => join(home, "storages", "codex-dsh", "connections");
function validateConnection(value) {
  if (!value || value.version !== 1 || typeof value.token !== "string" || !/^[a-f0-9]{64}$/.test(value.token) || !instancePattern.test(value.instance) || typeof value.connectionId !== "string") throw new Error("Invalid codex-dsh connection file.");
  const url = new URL(value.url);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/mcp" || url.username || url.password || url.search || url.hash) throw new Error("codex-dsh only connects to a loopback /mcp endpoint.");
  return value;
}
async function readConnection({ home = defaultHome(), instance } = {}) {
  if (instance && !instancePattern.test(instance)) throw new Error("Invalid dsh instance name.");
  const dir = connectionDirectory(home);
  let names;
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    names = [];
  }
  if (instance) names = names.filter((name) => name === instance + ".json");
  if (!names.length) throw new Error("No dsh connection found. Enable the codex-dsh plugin in dsh first.");
  if (names.length !== 1) throw new Error("Multiple dsh instances found. Select one with --instance.");
  const file = join(dir, names[0]);
  const stat = await lstat(file);
  if (!stat.isFile() || process.platform !== "win32" && ((stat.mode & 63) !== 0 || stat.uid !== process.getuid())) {
    throw new Error("The connection file must be a private file owned by the current user.");
  }
  return validateConnection(JSON.parse(await readFile(file, "utf8")));
}

// src/codex.mjs
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
async function openCodex({ cwd, env = process.env, timeout = 3e4 } = {}) {
  const child = spawn(env.CODEX_EXECUTABLE || "codex", [
    "-c",
    'plugins."codex-dsh@codex-dsh-local".enabled=false',
    "app-server",
    "--listen",
    "stdio://"
  ], { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const pending = /* @__PURE__ */ new Map();
  const done = new Promise((resolve3) => child.once("close", resolve3));
  let next = 0;
  let stopped = false;
  child.stderr.resume();
  const fail = (error) => {
    stopped = true;
    for (const request2 of pending.values()) request2.reject(error);
    pending.clear();
  };
  child.on("error", () => fail(new Error("Cannot start Codex. Check CODEX_EXECUTABLE or PATH.")));
  child.on("exit", () => fail(new Error("Codex setup process exited.")));
  child.stdin.on("error", () => fail(new Error("Codex setup connection closed.")));
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.id === void 0) return;
    if (message.method) {
      child.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: "Setup does not approve interactive requests." } }) + "\n");
      return;
    }
    const request2 = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) request2?.reject(new Error(message.error.message));
    else request2?.resolve(message.result);
  });
  const request = (method, params) => new Promise((resolve3, reject) => {
    if (stopped) return reject(new Error("Codex setup process is not running."));
    const id = ++next;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(method + " timed out; do not blindly retry mutations."));
    }, timeout);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve3(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      }
    });
    child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
  });
  const close = async () => {
    lines.close();
    fail(new Error("Setup finished."));
    child.kill();
    await done;
  };
  try {
    await request("initialize", { clientInfo: { name: "codex_dsh_setup", version: VERSION }, capabilities: { experimentalApi: true } });
    child.stdin.write(JSON.stringify({ method: "initialized" }) + "\n");
    return { request, close };
  } catch (error) {
    await close();
    throw error;
  }
}
async function verifyNative(codex, { cwd, instance }) {
  const { thread } = await codex.request("thread/start", { cwd, ephemeral: true, sandbox: "read-only", approvalPolicy: "on-request" });
  const listing = await codex.request("mcpServerStatus/list", { threadId: thread.id, limit: 100 });
  const server = listing.data.find((row) => row.name === "codex-dsh");
  if (!server || Object.keys(server.tools).length !== 9) throw new Error("Codex did not discover all nine dsh tools.");
  const call = (tool, args = {}) => codex.request("mcpServer/tool/call", { threadId: thread.id, server: server.name, tool, arguments: args });
  const info = toolPayload(await call("dsh_info"));
  if (info.instance !== instance) throw new Error("Codex connected to a different dsh instance.");
  return { call, info, tools: Object.keys(server.tools) };
}
function toolPayload(result) {
  if (result.isError) throw new Error("dsh rejected the verification request.");
  for (const block of result.content ?? []) if (block.type === "text") return JSON.parse(block.text);
  if (result.result) return toolPayload(result.result);
  throw new Error("Codex returned no dsh verification result.");
}

// src/install.mjs
var serverKey = "mcp_servers.codex-dsh";
var legacyId = "codex-dsh@codex-dsh-local";
function nativeConfig(previous, connection) {
  if (previous) {
    const ownedHttp = previous.http_headers?.Authorization === "Bearer " + connection.token;
    const ownedStdio = previous.command && previous.args?.some((arg) => /(?:^|[/\\])cli\.mjs$/.test(arg)) && previous.args.includes("serve");
    if (!ownedHttp && !ownedStdio) throw new Error("An unrelated codex-dsh MCP configuration already exists; it has been preserved.");
  }
  const config = {
    ...previous,
    url: connection.url,
    enabled: true,
    http_headers: { ...previous?.http_headers, Authorization: "Bearer " + connection.token }
  };
  for (const key of ["command", "args", "env", "env_vars", "cwd", "bearer_token_env_var", "env_http_headers", "http_headers_helper", "http_headers_helper_env_vars"]) delete config[key];
  return config;
}
async function install(options = {}) {
  const connection = await readConnection(options);
  const redact = (error) => new Error(String(error.message).replaceAll(connection.token, "[redacted]"));
  const home = resolve2(process.env.CODEX_HOME || join2(homedir2(), ".codex"));
  await mkdir2(home, { recursive: true, mode: 448 });
  const workspace = await mkdtemp(join2(tmpdir(), "codex-dsh-setup-"));
  let codex;
  let written;
  let previous;
  let configFile;
  try {
    codex = await openCodex({ cwd: workspace });
    const current = await codex.request("config/read", { includeLayers: true });
    const layer = current.layers?.find((row) => row.name.type === "user" && !row.name.profile);
    configFile = layer?.name.file || join2(home, "config.toml");
    previous = layer?.config?.mcp_servers?.["codex-dsh"];
    const value = nativeConfig(previous, connection);
    let original;
    try {
      original = await readFile2(configFile);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    let backup;
    if (original) {
      const backups = join2(home, "backups");
      await mkdir2(backups, { recursive: true, mode: 448 });
      backup = join2(backups, "codex-dsh-" + Date.now() + ".toml");
      await writeFile2(backup, original, { flag: "wx", mode: 384 });
      if (process.platform !== "win32") await chmod(configFile, 384);
    }
    written = await codex.request("config/batchWrite", {
      edits: [{ keyPath: serverKey, value, mergeStrategy: "replace" }],
      filePath: configFile,
      expectedVersion: layer?.version
    });
    if (process.platform !== "win32") await chmod(configFile, 384);
    if (written.status !== "ok") throw new Error("A higher-priority Codex configuration overrides this MCP entry.");
    await codex.close();
    codex = await openCodex({ cwd: workspace });
    const verified = await verifyNative(codex, { cwd: workspace, instance: connection.instance });
    written = void 0;
    let legacyCleanup = "not-needed";
    if (layer?.config?.plugins?.[legacyId]) {
      const run = (args) => execFileSync(process.env.CODEX_EXECUTABLE || "codex", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: 3e4 });
      try {
        run(["plugin", "remove", legacyId]);
        const remaining = JSON.parse(run(["plugin", "list", "--marketplace", "codex-dsh-local", "--json"]));
        if (!remaining.installed.length && !remaining.available.some((row) => row.name !== "codex-dsh")) run(["plugin", "marketplace", "remove", "codex-dsh-local"]);
        legacyCleanup = "removed";
      } catch {
        legacyCleanup = "incomplete";
      }
    }
    return { instance: connection.instance, tools: verified.tools.length, hostVersion: verified.info.version, configFile, backup, legacyCleanup };
  } catch (error) {
    if (written) {
      try {
        await codex.request("config/batchWrite", {
          edits: [{ keyPath: serverKey, value: previous ?? null, mergeStrategy: "replace" }],
          filePath: configFile,
          expectedVersion: written.version
        });
      } catch {
        throw new Error("Setup failed; the configuration changed concurrently or could not be restored. Review the private backup before retrying.");
      }
    }
    throw redact(error);
  } finally {
    await codex?.close();
    await rm2(workspace, { recursive: true, force: true });
  }
}
async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: { home: { type: "string" }, instance: { type: "string" }, help: { type: "boolean" } } });
  if (values.help) {
    console.log("node install.mjs [--home <DSH_HOME>] [--instance <name>]\nRegisters the running dsh server as native HTTP MCP in Codex. No Codex plugin or background adapter is installed.");
    return;
  }
  const result = await install(values);
  console.log("Connected Codex directly to dsh instance " + result.instance + ": " + result.tools + " tools verified.");
  console.log("Native MCP configuration: " + result.configFile);
  if (result.backup) console.log("Private configuration backup: " + result.backup);
  if (result.legacyCleanup === "removed") console.log("Removed the legacy Codex DSH plugin registration.");
  if (result.legacyCleanup === "incomplete") console.log("Native MCP is connected, but legacy plugin cleanup was incomplete. Remove codex-dsh@codex-dsh-local from Codex plugins.");
  console.log("Reload Codex to refresh existing chats. dsh and existing robot processes were not restarted.");
}
export {
  install,
  main,
  nativeConfig
};

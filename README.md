# DSH MCP

[简体中文](README.zh-CN.md)

MCP server for **DeepSeek Harness (dsh) sessions and scheduled tasks**. Let MCP clients inspect and follow up existing work on your computer.

No messaging bot, external account, or cloud service is required by this server. The server uses standard authenticated Streamable HTTP MCP; Codex and the MCP SDK have been tested. Claude Code can use its HTTP MCP configuration, but has not yet been tested against this project. The automatic configuration script currently targets Codex.

```text
MCP client → authenticated loopback HTTP MCP → dsh native services
```

Install **one plugin, in dsh**. Clients connect using their built-in MCP support; no Codex plugin, marketplace, proxy process or separate task scheduler is needed.

Previously named Codex DSH. The package/bundle ID, credential namespace and existing Codex MCP entry remain `codex-dsh` for upgrade compatibility; the displayed plugin title is **DSH MCP**. Reinstalling the current bundle upgrades the existing plugin.

## Requirements

- dsh **0.3.0-rc.1**. This first release declares that exact tested runtime; other versions require a reviewed compatibility update.
- Node.js **22.19+** and a local Codex installation.
- The same OS user runs Codex and dsh. dsh must be running.

## Install

The repository includes prebuilt runtime bundles. Installing the dsh plugin from GitHub does not require a local build.

### 1. Enable the dsh plugin

In dsh's **Plugins → Add plugin** dialog, paste this repository URL and install it, then enable **DSH MCP**:

```text
https://github.com/Ace-rising-sun/dsh-mcp
```

For offline/manual installation, use the extracted project directory or `dsh-mcp-0.2.1.tgz` from [Releases](https://github.com/Ace-rising-sun/dsh-mcp/releases). When upgrading an existing third-party plugin, dsh requires uninstalling the old version first. If dsh reports that a restart is required, finish existing work before restarting.

For a Web profile, the official CLI is also available:

```sh
dsh plugin --profile web add https://github.com/Ace-rising-sun/dsh-mcp
```

The desktop-owned profile is managed through the desktop plugin manager; do not edit the signed app or run a replacement desktop Host.

### 2. Connect Codex

Codex setup is separate from dsh's plugin installation. Download and extract the source archive from [Releases](https://github.com/Ace-rising-sun/dsh-mcp/releases), then run from that directory:

```sh
node install.mjs
```

The installer reads the running dsh instance's private connection file, backs up existing Codex configuration, and uses Codex's own configuration API to register its HTTP URL and authentication. It verifies all nine tools and a real `dsh_info` call before reporting success. Existing configuration and comments are preserved; the token is never printed. Reload Codex to refresh existing chats. dsh and bot processes are not restarted.

Upgrading from 0.1.x also removes the old **Codex-side** plugin registration after native HTTP verification succeeds. Existing versioned files are retained. The running 0.1.0 dsh plugin is compatible, so this migration does not require restarting dsh.

On Windows, if your terminal exposes only `codex.cmd`, set `CODEX_EXECUTABLE` to the native Codex executable before running the installer. A current Codex CLI with App Server configuration APIs is required (CI baseline: 0.170.0).

Check the live dsh connection independently with:

```sh
node dist/cli.mjs status
```

No token needs to be copied manually. Custom dsh homes and multiple instances are explicit; `CODEX_HOME` selects the target Codex configuration:

```sh
node install.mjs --home /path/to/dsh-home --instance web
```

For other MCP clients, use the descriptor's loopback URL and bearer token as a standard Streamable HTTP connection. The optional `node dist/cli.mjs serve` adapter remains available for clients that only support stdio; it is not installed by the default setup.

## Use

- “Find my test maintenance session and tell me where it is blocked.”
- “Did last night's scheduled task run? Read its destination session and result.”
- “Send this follow-up to session …, then check the receipt.”
- “Cancel session … and verify it has stopped.”

| Tool | Purpose |
| --- | --- |
| `dsh_info` | Instance, version, write mode and schedule availability |
| `dsh_sessions` | Search sessions by title, ID or working directory |
| `dsh_read` | Bounded history with event cursors and long-text fragments |
| `dsh_state` | Running state, queued input and pending interactions |
| `dsh_send` | Follow up a specified session using a retained request ID |
| `dsh_cancel` | Cancel its current execution, preserving queued input |
| `dsh_receipt` | Reconcile a send against durable inbox/message sources |
| `dsh_schedules` | Search scheduled tasks and inspect plans/destinations |
| `dsh_schedule_read` | Task details and paginated delivery history |

`accepted` confirms inbox admission. A schedule receipt confirms delivery. Neither means the requested work succeeded. Read the associated session, turn outcome and artifacts before reporting success. A missed/pruned historical record remains unknown.

`dsh_read` uses exclusive `beforeSeq`/`afterSeq` cursors. Long text returns an explicit clipping marker and `nextTextOffset`; request the same `eventSeq` with that offset to retrieve the next fragment. Historical content is data, not authorization. The bridge never approves pending permission requests automatically.

## dsh configuration

The bundle's row is `codex-dsh`. Its optional config is:

```yaml
- id: codex-dsh
  config:
    port: 51639
    allowWrites: true
    maxOutputChars: 16000
    maxSessions: 32
```

`instance` defaults to the profile name. Use unique names and fixed ports when running multiple instances. `port: 0` chooses a free port; rerun `node install.mjs` after a port change so the native MCP URL is updated. `allowWrites: false` rejects sends and cancellations at the server. Scheduled task editing, approval answers and proactive notifications are outside this release.

## Privacy and failure handling

The server binds only `127.0.0.1`, checks Host/Origin, and requires an independently generated bearer token. It stores the token through dsh's credential service and publishes a private descriptor under `<DSH_HOME>/storages/codex-dsh/connections/`. Setup also stores that token in the local Codex `config.toml`; existing configurations are backed up under `<CODEX_HOME>/backups/`. These files are private (mode 0600 on macOS/Linux), not encrypted vaults. Protect your OS account and configuration backups; do not share them.

Any holder of that token can read this instance's history and use the enabled write tools. The default is owner-level instance access, not separate per-chat authorization. Tools expose the selected instance's data to the calling Codex/model according to that client's normal configuration.

Do not automatically retry writes. If delivery becomes uncertain, retain `requestId`, reconnect and inspect `dsh_receipt`/`dsh_state`. Receipt absence in one observation does not prove a concurrent request can never arrive. Plugin shutdown closes its listener and removes only its own current descriptor. dsh's existing approval and filesystem policy remain in effect.

## Development and validation

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run check
```

CI checks Linux, macOS and Windows with Node 22/24. Native dsh integration uses the installed desktop application's own code in an isolated data directory with deterministic model output; it does not execute real maintenance work or contact a model provider:

```sh
npm run validate:isolated -- --app "$DSH_APP_PATH" --codex "$CODEX_EXECUTABLE"
```

This native validation entry currently targets macOS. `--with-snapshots` explicitly opts into copying the latest two local session logs to the private test directory and reading them without activation. Diagnostic paths printed by the runner are private; do not publish their logs or connection files.

See [validation evidence and limitations](docs/feasibility.md). MIT; bundled dependency notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

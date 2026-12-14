# Codex DSH

[简体中文](README.zh-CN.md)

Let Codex inspect and follow up **existing DeepSeek Harness (dsh) sessions and scheduled tasks** on your computer.

No messaging bot, external account, or cloud service is required. The same tools work from Codex Desktop, CLI, or another MCP client. A messaging integration that uses your local Codex can use them too.

```text
Codex → local stdio adapter → authenticated loopback MCP → dsh native services
```

The MCP server runs **inside dsh**. The small Codex-side adapter discovers its private connection file and forwards tools; it contains no separate agent or task scheduler.

## Requirements

- dsh **0.3.0-rc.1**. This first release declares that exact tested runtime; other versions require a reviewed compatibility update.
- Node.js **22.19+** and a local Codex installation.
- The same OS user runs Codex and dsh. dsh must be running.

## Install

Download and extract the source archive from [Releases](https://github.com/Ace-rising-sun/codex-dsh/releases). Generated runtime bundles are included; there are no install-time build scripts.

### 1. Enable the dsh plugin

In dsh's **Plugins** page, install the extracted project directory or the release's `codex-dsh-0.1.2.tgz` and select the bundle. If dsh reports that a restart is required, finish existing work before restarting.

For a Web profile, the official CLI is also available:

```sh
dsh plugin --profile web add /path/to/codex-dsh-0.1.2.tgz
```

The desktop-owned profile is managed through the desktop plugin manager; do not edit the signed app or run a replacement desktop Host.

### 2. Connect Codex

From the extracted project:

```sh
node install.mjs
```

This installs a versioned, self-contained local Codex plugin. Reload Codex after installation. The installer preserves unrelated plugin registrations and does not restart bots or dsh. On Windows, if your terminal exposes only `codex.cmd`, set `CODEX_EXECUTABLE` to the Codex executable before running the installer.

Alternatively, register just the MCP adapter:

```sh
codex mcp add codex-dsh -- node /absolute/path/to/codex-dsh/dist/cli.mjs serve
```

Use one registration method. Check the live connection with:

```sh
node dist/cli.mjs status
```

No token needs to be pasted into Codex configuration. Custom homes and multiple instances are explicit:

```sh
node dist/cli.mjs status --home /path/to/dsh-home --instance web
codex mcp add codex-dsh -- node /absolute/path/to/dist/cli.mjs serve --home /path/to/dsh-home --instance web
```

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

`instance` defaults to the profile name. Use unique names and ports when running multiple instances; `port: 0` chooses a free port, discovered through the private descriptor. `allowWrites: false` rejects sends and cancellations at the server. Scheduled task editing, approval answers and proactive notifications are outside this release.

## Privacy and failure handling

The server binds only `127.0.0.1`, checks Host/Origin, and requires an independently generated bearer token. It stores the token through dsh's credential service and publishes a private descriptor under `<DSH_HOME>/storages/codex-dsh/connections/`. Files remain local; the default credential store is not an encrypted vault. Protect your OS account and dsh home.

Any holder of that token can read this instance's history and use the enabled write tools. The default is owner-level instance access, not separate per-chat authorization. Tools expose the selected instance's data to the calling Codex/model according to that client's normal configuration.

Writes are never automatically retried. If delivery becomes uncertain, retain `requestId`, reconnect and inspect `dsh_receipt`/`dsh_state`. Receipt absence in one observation does not prove a concurrent request can never arrive. Plugin shutdown closes its listener and removes only its own current descriptor. dsh's existing approval and filesystem policy remain in effect.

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

The 0.1.2 Codex adapter also works with an already-running 0.1.0 dsh server; no dsh restart is required for this manifest fix.

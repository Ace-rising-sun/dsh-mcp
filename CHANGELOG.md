# Changelog

## 0.2.1 — 2026-12-14

- Rename the project to DSH MCP and its GitHub repository to `Ace-rising-sun/dsh-mcp`, reflecting the standard MCP server's support for multiple clients.
- Make installation from the repository URL the primary documented dsh installation path; prebuilt bundles are committed and included in the package.
- Display DSH MCP in dsh's plugin manager using native English/Chinese metadata. Keep existing package/plugin IDs, credentials and client configuration compatible, so reinstalling upgrades the same plugin.
- Add the `dsh-mcp` CLI name while retaining the existing `codex-dsh` alias. Runtime behavior and the nine MCP tools are unchanged.

## 0.2.0 — 2026-12-14

- Install only the dsh plugin; Codex connects directly using native authenticated HTTP MCP.
- Replace the Codex plugin installer with configuration backup, version-checked native config editing, real tool discovery and connection verification. Existing settings and comments are retained; failed verification restores only the changed MCP entry.
- Migrate the old Codex-side plugin after native verification succeeds, preserving unrelated plugins and existing version files. Running dsh 0.1.0 servers remain compatible without a restart.
- Remove Codex plugin manifests from the package. Retain the optional stdio adapter for clients that require it.
- Verify native installation, legacy migration, rollback and interrupted writes against the actual Codex App Server. Native dsh integration now exercises the direct HTTP path.

## 0.1.2 — 2026-12-14

- Declare `type: stdio` in portable/compatibility MCP entries and installer-generated configuration, fixing installed-plugin discovery in current Codex clients.
- Add an actual installed-plugin loader regression test; a successful registration alone is not a tool-discovery check.
- The dsh server protocol is unchanged; the corrected Codex adapter can connect to a running 0.1.0 dsh server without restarting it.

## 0.1.0 — 2026-12-14

- Independent dsh-hosted MCP server for existing sessions and scheduled-task inspection.
- Nine tools for discovery, bounded history, state, follow-up, cancellation, request reconciliation and schedule history.
- Bundled Codex stdio adapter with automatic private endpoint discovery; no messaging-project dependency.
- Persistent local authentication, server-side read-only mode, explicit output clipping and no automatic write retry.
- Portable local Codex plugin, versioned installer, prebuilt dsh bundle and reproducible isolated integration validation.

Compatibility baseline: dsh 0.3.0-rc.1, Node 22.19+. Scheduled-task editing, approval decisions and notifications are outside this release.

# Changelog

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

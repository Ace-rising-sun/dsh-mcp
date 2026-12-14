# Validation evidence

Date: 2026-12-14. Product: codex-dsh 0.2.0.

## Native dsh integration

31 checks passed against the installed dsh **0.3.0-rc.1** code in a separate DSH_HOME, DSH_AGENTS_HOME, workspace and CODEX_HOME. A deterministic model adapter supplied fixed text; Session Controller, Agent loop, Schedule, persistence and MCP were real services.

Covered: session creation/listing/naming; passive state; prompt admission; concurrent request-ID deduplication; running/cancel/idle; Cron/time-zone plans; manual and real timed delivery; delivery history and receiving-session lookup; existing, new_once and new targets; pausing; restart persistence; ended one-shot non-redelivery; persistent MCP credentials; authentication and tool discovery; independent Codex App Server discovery, sends, history and receipts through **native HTTP MCP**.

The original 0.1.0 validation additionally replayed two opt-in copies of real session logs without activating either Agent. That historical check was not repeated for 0.2.0; the current report contains only isolated test sessions and no real history copies.

The native Codex check uses the standard App Server protocol and no messaging bridge, other project's source, model inference or outgoing chat messages.

## Packaging and installation

The original npm tarball was installed into an isolated profile through the normal dsh bundle manifest/Loader. The dsh package entry and bundle configuration are unchanged in 0.2.0; the current native integration loads the rebuilt host and verifies the same service contract.

The current installer was exercised using Codex CLI **0.174.0-alpha.17** in an isolated CODEX_HOME. Three actual-client tests passed: native HTTP registration and migration of the old Codex plugin while preserving unrelated configuration/comments; targeted rollback after failed verification; and an interrupted write reaching the server exactly once without replay. The installed HTTP configuration has no command or adapter path dependency.

The daily desktop instance was also migrated from the Codex-side plugin to native HTTP MCP while its compatible dsh 0.1.0 host remained running. Nine tools, real session listing/state/history and the native schedule query passed. All unrelated configuration values matched before and after migration. No work-session message or cancellation was sent.

## Unit and boundary tests

Ten unit/boundary tests cover event cursor pages, lossless retrieval of long-message fragments, false receipt matches, read-only enforcement, absent Schedule, HTTP authentication/Origin/initialization, schema validation, private/ambiguous descriptors, replacement-safe cleanup, transport loss after mutation, preservation of tool policy during transport migration and conflicting-name protection. The three actual-client tests above run separately with `CODEX_DSH_TEST_CODEX=1`.

CI runs these independent tests and packaging checks on Linux/macOS/Windows with Node 22/24. This is distinct from native desktop integration, which currently has a macOS runner.

## Remaining limits

- This verifies transport and state semantics, not the business correctness of any task's code or reports.
- The installed native desktop/CLI versions above are the evidence baseline. No other dsh version is claimed as tested.
- Write tests use isolated services and disposable sessions. No message or cancellation is sent to an existing daily work session. Real chat-channel delivery, automatic approval and proactive notifications are not verified.
- The scheduler's new_once second reuse, repeated new-target minimum interval, long-offline catch-up and crash-window duplicate delivery were not fault-injection tested.
- Stored schedule history acknowledges inbox delivery. It must be followed into the target session to judge execution; pruned/deleted evidence is not reconstructed.
- Same-user bearer access is owner-level for the selected instance; it is not per-chat or per-team authorization.

See `validation/run.mjs` for the isolated native test and `validation/results.json` for its sanitized result.

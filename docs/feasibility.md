# Validation evidence

Date: 2026-12-14. Product: codex-dsh 0.1.0.

## Native dsh integration

33 checks passed against the installed dsh **0.3.0-rc.1** code in a separate DSH_HOME, DSH_AGENTS_HOME, workspace and CODEX_HOME. A deterministic model adapter supplied fixed text; Session Controller, Agent loop, Schedule, persistence and MCP were real services.

Covered: session creation/listing/naming; passive state; prompt admission; concurrent request-ID deduplication; running/cancel/idle; Cron/time-zone plans; manual and real timed delivery; delivery history and receiving-session lookup; existing, new_once and new targets; pausing; restart persistence; ended one-shot non-redelivery; persistent MCP credentials; authentication and tool discovery; independent Codex App Server discovery and calls through the **bundled stdio adapter**.

Two opt-in copies of real session logs, each containing over four thousand events, also passed native replay and current-surface validation without activating either Agent. The public result file retains only counts and check outcomes, not user history or source IDs.

The native Codex check uses the standard App Server protocol and no messaging bridge, other project's source, model inference or outgoing chat messages.

## Packaging and installation

The generated npm tarball was installed into an isolated profile and selected through the normal dsh bundle manifest/Loader. MCP inventory and version queries passed, and disposing the Host removed its descriptor.

The Codex installer was exercised with an isolated CODEX_HOME and installation directory using the locally installed CLI **0.174.0-alpha.17**. It registered its self-contained local marketplace/plugin without changing the user's actual plugin registrations or restarting any process.

## Unit and boundary tests

Tests cover event cursor pages, lossless retrieval of long-message fragments, false receipt matches, read-only enforcement, absent Schedule, HTTP authentication/Origin/initialization, schema validation, private/ambiguous descriptors, replacement-safe cleanup, and transport loss after mutation without automatic replay.

CI runs these independent tests and packaging checks on Linux/macOS/Windows with Node 22/24. This is distinct from native desktop integration, which currently has a macOS runner.

## Remaining limits

- This verifies transport and state semantics, not the business correctness of any task's code or reports.
- The installed native desktop/CLI versions above are the evidence baseline. No other dsh version is claimed as tested.
- No installation into the daily desktop profile, real chat-channel send, automatic approval, or proactive notification was performed.
- The scheduler's new_once second reuse, repeated new-target minimum interval, long-offline catch-up and crash-window duplicate delivery were not fault-injection tested.
- Stored schedule history acknowledges inbox delivery. It must be followed into the target session to judge execution; pruned/deleted evidence is not reconstructed.
- Same-user bearer access is owner-level for the selected instance; it is not per-chat or per-team authorization.

See `validation/run.mjs` for the isolated native test and `validation/results.json` for its sanitized result.

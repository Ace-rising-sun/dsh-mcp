# codex-dsh

- Keep the product independent of messaging bridges, personal projects and company workspaces.
- `src/` is authoritative. Run `npm run build` after changes; commit matching `dist/` and generated third-party notices.
- Run `npm test` and `npm run check`. Use `validation/run.mjs` for native dsh behavior; unit fixtures do not substitute for that evidence.
- Protect real profiles and in-flight sessions. Integration writes belong in isolated data directories.
- Never commit credentials, connection descriptors, user histories, logs or machine-specific paths.
- Preserve admission vs execution semantics and do not add blind retries to writes.
- Keep manifest versions synchronized. Changing supported dsh versions requires native compatibility evidence.

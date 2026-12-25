# Hard Prohibitions (Zero Exceptions)

1. Never execute `git push`, deploy, branch merge, Git tag, `npm publish`, or remote GitHub Issue/PR state changes without explicit written approval.
2. Never install new npm packages or modify `package.json` dependencies / `package-lock.json`.
3. Never touch sensitive paths or real user memory vaults: `.env`, `.env.*`, `secrets/`, `migrations/`, `tmp/`, `node_modules/`, `~/.mnemon`, `~/.memloom`. Always pass isolated `os.tmpdir()` vaults and `MEMLOOM_DISABLE_AUTO_SYNC=1`.
4. Never delete existing tests, weaken assertions, or skip failing tests (`.skip` / `todo`).
5. Never modify files outside your assigned ownership lane or save scratch scripts/screenshots in the repository.
6. Never claim "done" or "fixed" without real verification command output.
7. Never pass `thinking_budget` to Neon model endpoints (use `thinking_level`).

# Memloom (`@hongmaple0820/memloom`) — AGENTS.md

Zero-SQLite tiered cognitive and procedural memory OS (`Node >= 20`, TypeScript ESM, Preact, esbuild, MCP SDK).
100% `dsh-mnemon` compatible pure-file vault with 13-agent Switchboard, Skill Market 2.0, Anti-Rot 2.0, and Studio UI.
Single source of truth for visual tokens and UX discipline lives in `DESIGN.md`.

## Verification Commands (Windows PowerShell 5.1)

```powershell
npm run typecheck; if ($LASTEXITCODE -eq 0) { npm run build }; if ($LASTEXITCODE -eq 0) { npm run docs:health }; if ($LASTEXITCODE -eq 0) { npm test }
```

| Check | Command |
| :--- | :--- |
| Typecheck | `npm run typecheck` |
| Full build (docs + tsc + UI + plugins) | `npm run build` |
| Docs & manifest health gate | `npm run docs:health` |
| Unit & integration test suite | `npm test` |
| Studio Playwright E2E | `node scripts/e2e-studio.mjs` |

## Ownership Lanes

| Lane | Scope | Must Not Touch |
| :--- | :--- | :--- |
| `@core-sec` | `src/web/**`, `src/opencode-magpie/**`, `src/mcp/**`, `src/store/**`, `src/engine/**`, `scripts/build-*.mjs` | `ui/**`, `docs/**` |
| `@studio-ui` | `DESIGN.md`, `ui/**` | `src/**`, `test/**` |
| `@qa-e2e` | `test/**`, `scripts/e2e-studio.mjs` | `src/**`, `ui/**` |
| `@verifier` | Read-only audit + re-running verification commands | All source files |

## Completion Criteria

- All verification commands exit `0` with real command output attached.
- Cross-model `@verifier` signs off `[approved]` with repo-relative paths and 1-based line numbers.
- No regressions to pure-file vault format, `dsh-mnemon` compatibility, `docs:health`, or CSP self-containment.

## Hard Prohibitions

See `.agents/rules/never.md`: never push/publish/tag without approval, never add npm deps, never touch `~/.mnemon` or `~/.memloom`, always isolate tests with `os.tmpdir()` and `MEMLOOM_DISABLE_AUTO_SYNC=1`, never delete or weaken assertions.

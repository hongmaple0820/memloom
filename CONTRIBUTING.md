# Contributing to Memloom

[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

Thanks for taking the time to contribute! This document explains how to set up the project, what we expect from
changes, and how to get your work merged.

By participating in this project you agree to:

- follow the [Code of Conduct](#code-of-conduct);
- license your contributions under the **Memloom Community License v2.0** (see [LICENSE](LICENSE));
- keep the mandatory attribution requirements intact.

---

## Ways to contribute

- **Bug reports** — open an issue with a minimal reproduction.
- **Feature requests** — open an issue describing the problem before the solution.
- **Code** — bug fixes, new platform adapters, recall/ranking improvements, UI work.
- **Docs & translations** — English/Chinese documentation, examples, typo fixes.
- **Skills** — new `SKILL.md` workflows or eval cases for Skill Market.

Please open an issue first for anything larger than a small fix, so we can agree on the approach.

---

## Development setup

Requirements: **Node.js >= 20** and npm.

```bash
git clone https://github.com/hongmaple0820/memloom.git
cd memloom
npm install
npm run build     # server + Preact Studio + 8 platform plugin bundles
npm test          # build test sources and run the Node test suite
npm run typecheck # type-check server and UI sources
```

Useful scripts:

| Command | Purpose |
| :--- | :--- |
| `npm run build` | Full build (TypeScript, UI bundle, plugin bundles) |
| `npm run build:ui` | Rebuild only the Preact Studio single-file bundle |
| `npm run build:plugin` | Rebuild only the 8 platform plugin bundles |
| `npm test` | Run the automated test suite |
| `npm run typecheck` | Type-check without emitting |
| `npm run dev:mcp` | Start the MCP server from `dist/` |

The static website lives in `docs/` and has **no build step** — edit `index.html`, `site.css` and `site.js`
directly and open `docs/index.html` in a browser.

---

## Project layout

```
src/        core vault engine, recall, MCP server, hooks, plugins, lifecycle
ui/         Preact Studio sources + i18n + Magpie native page
plugin/     plugin manifests, rules (AGENTS.md), skill (SKILL.md)
scripts/    build scripts (UI + plugin bundles)
test/       Node test suites
docs/       zero-build bilingual static site (GitHub Pages)
```

---

## Coding guidelines

1. **Zero-SQLite, pure files.** Do not introduce a database dependency. Memory must stay readable with plain tools.
2. **100% `dsh-mnemon` compatibility.** Do not change the strict v1 runtime/document formats without a migration path.
3. **Local-first.** Network features must be optional and fail gracefully.
4. **Bilingual by default.** Every user-facing string belongs in `ui/i18n.ts` with both `zh-CN` and `en` entries.
5. **No silent failures.** Surface errors or log them with actionable context.
6. **Keep the CSP-clean single-file Studio.** No inline remote scripts, no external CDNs.
7. **Tests.** New behavior needs tests in `test/`. Bug fixes should include a regression test.
8. **Style.** Match the surrounding code; TypeScript strict mode is enforced by `npm run typecheck`.

---

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(studio): add memory board drag-and-drop
fix(recall): prevent BM25 score overflow on long CJK notes
docs(readme): clarify commercial licensing contact
chore(build): bump esbuild
```

Keep commits focused. Avoid mixing refactors with behavior changes.

---

## Pull requests

Before opening a PR:

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes
- [ ] New/updated tests cover the change
- [ ] User-facing text is added to both `zh-CN` and `en` i18n tables
- [ ] `LICENSE` and `THIRD-PARTY-NOTICES.md` remain intact
- [ ] Documentation is updated when behavior or CLI flags change

In the PR description, explain **what** changed and **why**, link the related issue, and include screenshots or
terminal output for UI/CLI changes. Small, reviewable PRs get merged faster.

---

## Reporting bugs

Please include:

- Memloom version (`node dist/cli.js version`), Node version and OS;
- host/agent (Antigravity, ZCode, DSH, Magpie, OpenCode, Claude Code, Codex, WorkBuddy, Cursor…);
- storage scope (`node dist/cli.js scope`);
- exact steps to reproduce, expected vs. actual behavior, and relevant logs;
- whether the vault is `dsh-mnemon` compatible or a custom scope.

**Do not** paste secrets, API keys, tokens, or personal memory contents. Redact paths and identifiers.

---

## Code of Conduct

- Be respectful and constructive. No harassment, discrimination, or personal attacks.
- Assume good intent; critique ideas, not people.
- Keep discussions on topic and in English or Chinese.
- Maintainers may edit, lock, or close contributions that violate these expectations.

---

## License and attribution

Memloom is distributed under the **Memloom Community License v2.0** (PolyForm Perimeter 1.0.1 + Additional
Terms). The published artifacts are free to use commercially; commercial use of the source code requires a paid
license. By submitting a contribution you agree that it is licensed under the same terms.

You must not remove or weaken:

- the `LICENSE` file or copyright notices;
- the attribution block in `README.md` / `.github/README.md`;
- the third-party notices in `THIRD-PARTY-NOTICES.md`.

---

## Questions

- 💬 QQ group: **628043364** (technical discussion only)
- 💚 WeChat: **mapleCx330**
- 🐧 QQ: **2496155694**
- ✉️ Email: **2496155694@qq.com**
- 🌐 Website: <https://scale-os.hongmaple.top/>
- 🐦 X (Twitter): <https://x.com/hongmaple0820>
- 📺 Bilibili: <https://space.bilibili.com/435181713>
- 📰 WeChat Official Account: **鸿枫技术栈**

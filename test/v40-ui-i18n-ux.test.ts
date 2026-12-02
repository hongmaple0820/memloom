import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

describe("Memloom Studio v4.0 UI i18n, Theme & UX Hygiene", () => {
  it("keeps strict 1:1 zh-CN and en key parity and resolves locales cleanly", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-i18n-"));
    const outFile = path.join(tmpDir, "i18n.mjs");
    try {
      await esbuild.build({
        entryPoints: [path.resolve("ui/i18n.ts")],
        bundle: true,
        format: "esm",
        platform: "neutral",
        outfile: outFile,
      });

      const mod = (await import(pathToFileURL(outFile).href)) as {
        MESSAGES: Record<"zh-CN" | "en", Record<string, string>>;
        resolveLocale: (setting: "auto" | "zh-CN" | "en", hostLocale?: string) => "zh-CN" | "en";
        createTranslator: (loc: "zh-CN" | "en") => (key: string, vars?: Record<string, string | number>) => string;
      };

      const zhKeys = Object.keys(mod.MESSAGES["zh-CN"]).sort();
      const enKeys = Object.keys(mod.MESSAGES.en).sort();
      assert.deepEqual(zhKeys, enKeys, "zh-CN and en must share the exact same key set");
      assert.ok(zhKeys.length >= 160, `Expected full UI i18n coverage, got ${zhKeys.length} keys`);

      for (const k of zhKeys) {
        assert.ok(mod.MESSAGES["zh-CN"][k]?.trim().length > 0, `Empty zh-CN translation for ${k}`);
        assert.ok(mod.MESSAGES.en[k]?.trim().length > 0, `Empty en translation for ${k}`);
      }

      // Auto defaults to zh-CN unless English host locale is explicitly provided
      assert.equal(mod.resolveLocale("auto", "en-US"), "en");
      assert.equal(mod.resolveLocale("auto", "zh-CN"), "zh-CN");
      assert.equal(mod.resolveLocale("auto", "ja-JP"), "zh-CN");
      assert.equal(mod.resolveLocale("zh-CN", "en-US"), "zh-CN");
      assert.equal(mod.resolveLocale("en", "zh-CN"), "en");

      // Parameterized interpolation works cleanly
      const tZh = mod.createTranslator("zh-CN");
      const tEn = mod.createTranslator("en");
      assert.ok(tZh("antiRotAlertTitle", { count: 3 }).includes("3"));
      assert.ok(tEn("antiRotAlertTitle", { count: 3 }).includes("3"));

      // Ensure every t("literal") referenced across ui/src/** and key references in src/core/composition.ts exist in MESSAGES
      const walkUiFiles = (dir: string): string[] => {
        const out: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) out.push(...walkUiFiles(full));
          else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
        }
        return out;
      };
      const usedLiterals = new Set<string>();
      for (const file of walkUiFiles(path.resolve("ui/src"))) {
        const src = fs.readFileSync(file, "utf8");
        for (const m of src.matchAll(/\bt\(\s*"([A-Za-z0-9_]+)"/g)) {
          usedLiterals.add(m[1]);
        }
      }
      const compSrc = fs.readFileSync(path.resolve("src/core/composition.ts"), "utf8");
      for (const m of compSrc.matchAll(/(?:nameKey|descKey|messageKey):\s*"([A-Za-z0-9_]+)"/g)) {
        usedLiterals.add(m[1]);
      }
      for (const key of usedLiterals) {
        assert.ok(key in mod.MESSAGES["zh-CN"], `Missing zh-CN i18n key '${key}' referenced by ui/src or composition`);
        assert.ok(key in mod.MESSAGES.en, `Missing en i18n key '${key}' referenced by ui/src or composition`);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("bundles a CSP-clean, theme-aware, bilingual Studio HTML without developer-path or FTS5 leaks", () => {
    const htmlPath = path.resolve("dist/ui/workbench.html");
    assert.ok(fs.existsSync(htmlPath), "dist/ui/workbench.html must exist after npm run build");
    const html = fs.readFileSync(htmlPath, "utf8");

    // Hard CSP & structural invariants
    assert.ok(!/<script[^>]+src=/i.test(html), "Must stay CSP self-contained with zero external script tags");
    assert.ok(html.includes("Memloom Studio"), "Must keep Memloom Studio branding");
    assert.ok(html.includes("收件箱") && html.includes("Inbox"), "Must keep bilingual inbox support");

    // Theme + Icon + UX ergonomics
    assert.ok(html.includes('data-theme="auto"'), "Root HTML must support auto theme attribute");
    assert.ok(html.includes("theme-btn-light") && html.includes("theme-btn-dark"), "Must render Light/Dark theme controls");
    assert.ok(html.includes("ml-ico"), "Must embed clean inline SVG icon classes");
    assert.ok(html.includes("list-row"), "Must use crisp Operate-mode list-row styling");
    assert.ok(html.includes('id="app-root"'), "Must include Preact app-root mount element");
    assert.ok(html.includes("comp-card") && html.includes("drawer-panel"), "Must bundle v5.0 Composition Board and Drawer styles/components");
    assert.ok(html.includes("ver-pill") && html.includes("market-card"), "Must bundle v5.0 Version Center and Skill Market 2.0");
    assert.ok(html.includes("palette-foot") && html.includes("cmdHintKeys"), "Must render Command Palette keyboard hint footer");
    assert.ok(html.includes("btnConfirmDelete") || html.includes("confirming"), "Must include 2-step delete confirmation");
    assert.ok(html.includes("is-loading"), "Must include async button loading feedback");
    assert.ok(!html.includes(">undefined</svg>"), "Must never emit undefined SVG icon paths");
    assert.ok(
      html.includes("gov-left") &&
        html.includes("meta-strip") &&
        html.includes("cmd-group-title") &&
        html.includes("graph-canvas-wrap"),
      "Must use aligned CSS utility/layout classes",
    );
    for (const staleClass of ["gov-pill-group", "meta-table", "cmd-section-title"]) {
      assert.ok(!html.includes(staleClass), `Obsolete unstyled class '${staleClass}' must not appear`);
    }

    // Negative assertions: remove technical leaks & hardcoded developer workspace repos
    for (const forbidden of ["Hybrid FTS5 + Vec", "scale-engine", "ChatLink", "saved in 0600", "0600 store"]) {
      assert.ok(!html.includes(forbidden), `Stale string '${forbidden}' must not appear in dist/ui/workbench.html`);
    }
  });
});

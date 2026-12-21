import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = process.cwd();

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(ROOT, rel));
}

/** Every host panel entry that must boot through the shared splash. */
const PANEL_TEMPLATES = ["ui/workbench.html", "ui/magpie-page.html", "ui/orca-panel.html"];

/** Built single-file bundles (after `npm run build`) that must carry the injected splash. */
const SINGLE_FILE_BUNDLES = [
  "dist/ui/workbench.html",
  "dist/claude-plugin/ui/workbench.html",
  "dist/codebuddy-plugin/ui/workbench.html",
  "dist/codex-plugin/ui/workbench.html",
  "dist/dsh-plugin/ui/workbench.html",
  "dist/magpie-plugin/ui/workbench.html",
  "dist/opencode-plugin/ui/workbench.html",
  "dist/orca-plugin/ui/workbench.html",
  "dist/plugin-bundle/ui/workbench.html",
  "dist/zcode-plugin/ui/workbench.html",
];

/** Split panels (host constraint): page HTML + external style.css / app.js. */
const SPLIT_PANELS = ["dist/magpie-plugin/page/index.html", "dist/orca-plugin/panel/index.html"];

const SPLASH_IDS = [
  'id="memloom-boot"',
  'id="ml-boot-progress"',
  'id="ml-boot-fill"',
  'id="ml-boot-status"',
  'id="ml-boot-pct"',
  'id="ml-boot-skip"',
];

describe("Memloom v6.7: Panel Boot Splash, Skippable 5s Minimum & Skeleton Hand-off", () => {
  it("keeps one shared splash fragment with progress, status, skip and skeleton preview hooks", () => {
    assert.ok(exists("ui/boot-splash.html"), "ui/boot-splash.html must exist as the single splash source");
    const splash = read("ui/boot-splash.html");

    for (const token of SPLASH_IDS) {
      assert.ok(splash.includes(token), `boot-splash.html must expose ${token}`);
    }

    // Accessibility contract: announced as a status region while busy.
    assert.match(splash, /role="status"/);
    assert.match(splash, /aria-busy="true"/);
    assert.match(splash, /role="progressbar"/);

    // i18n hooks are data attributes so the controller can swap copy at runtime.
    for (const key of ["tagline", "status", "hint", "skip", "ver"]) {
      assert.ok(splash.includes(`data-ml-boot="${key}"`), `boot-splash.html must expose data-ml-boot="${key}"`);
    }

    // The splash doubles as a skeleton preview (rails + cards) for a smooth hand-off.
    assert.ok(splash.includes("ml-boot-skel-grid"), "splash should preview the skeleton grid");
    assert.ok(splash.includes("ml-boot-skel-card"), "splash should preview skeleton cards");
  });

  it("wires the splash placeholder into every panel template exactly once", () => {
    for (const tpl of PANEL_TEMPLATES) {
      assert.ok(exists(tpl), `${tpl} must exist`);
      const html = read(tpl);
      const hits = html.split("<!--__MEMLOOM_BOOT__-->").length - 1;
      assert.equal(hits, 1, `${tpl} must contain exactly one <!--__MEMLOOM_BOOT__--> placeholder`);
      assert.ok(
        html.indexOf("<!--__MEMLOOM_BOOT__-->") < html.indexOf('id="app-root"'),
        `${tpl} must inject the splash before #app-root`,
      );

      // Single-file workbench inlines CSS/JS; split panels link them externally
      // (host packaging constraint) — either way the panel must be renderable.
      if (html.includes("/*__MEMLOOM_CSS__*/")) {
        assert.ok(html.includes("/*__MEMLOOM_JS__*/"), `${tpl} must keep the JS injection placeholder`);
      } else {
        assert.ok(html.includes('href="style.css"'), `${tpl} must link style.css when it is not inlined`);
        assert.ok(html.includes('src="app.js"'), `${tpl} must link app.js when it is not inlined`);
      }
    }
  });

  it("injects the shared splash from both build pipelines instead of copying raw templates", () => {
    const buildUi = read("scripts/build-ui.mjs");
    const buildPlugin = read("scripts/build-plugin.mjs");

    for (const [name, src] of [
      ["scripts/build-ui.mjs", buildUi],
      ["scripts/build-plugin.mjs", buildPlugin],
    ] as const) {
      assert.ok(src.includes("boot-splash.html"), `${name} must read ui/boot-splash.html`);
      assert.ok(src.includes("<!--__MEMLOOM_BOOT__-->"), `${name} must replace the splash placeholder`);
    }

    // Magpie / Orca panels used to be plain copyFileSync calls and silently lost the splash.
    assert.ok(
      !/copyFileSync\(\s*path\.join\(rootDir,\s*"ui",\s*"(magpie-page|orca-panel)\.html"/.test(buildPlugin),
      "scripts/build-plugin.mjs must not copy panel templates raw — use writePanelHtml()",
    );
  });

  it("holds the splash for at least 5s, allows skipping, and always hands off the skeleton", () => {
    const boot = read("ui/src/boot.ts");

    assert.match(boot, /const\s+MIN_VISIBLE_MS\s*=\s*5000\b/, "boot minimum must be 5000ms");
    assert.match(boot, /export\s+function\s+initBootLoader/, "initBootLoader must be exported");
    assert.match(boot, /export\s+function\s+markAppReady/, "markAppReady must be exported for the first snapshot");
    assert.match(boot, /export\s+function\s+isBootActive/, "isBootActive must be exported");

    // Skip paths: button, outside-of-card click, Escape.
    assert.match(boot, /ml-boot-skip/, "skip button must be bound");
    assert.match(boot, /Escape/, "Escape must skip the splash");
    assert.match(boot, /closest\("\.ml-boot-card"\)/, "clicking outside the card must skip");
    assert.ok(boot.includes('finish("skip")'), "skip path must call finish(\"skip\")");

    // Hand-off is time-driven, never gated on data being ready.
    assert.match(boot, /elapsed\s*>=\s*MIN_VISIBLE_MS/, "progress tick must hand off once the minimum elapses");
    assert.match(boot, /MIN_VISIBLE_MS\s*\+\s*80/, "a timer must back up requestAnimationFrame throttling");
    assert.match(boot, /prefers-reduced-motion/, "reduced-motion must be honoured");

    // The splash must never leave the document marked as booting.
    assert.ok(
      boot.includes('removeAttribute("data-memloom-booting")'),
      "finish() must clear data-memloom-booting",
    );
  });

  it("renders a Studio skeleton between the splash and the real dashboard", () => {
    assert.ok(exists("ui/src/components/StudioSkeleton.tsx"), "StudioSkeleton component must exist");
    const skeleton = read("ui/src/components/StudioSkeleton.tsx");
    assert.ok(skeleton.includes("sk-studio"), "skeleton must use the .sk-studio container");
    assert.ok(skeleton.includes("sk-card"), "skeleton must render card placeholders");
    assert.ok(skeleton.includes("sk-row"), "skeleton must render row placeholders");
    assert.match(skeleton, /role="status"/, "skeleton must be announced as a status region");

    const app = read("ui/src/App.tsx");
    assert.ok(app.includes("StudioSkeleton"), "App.tsx must render StudioSkeleton while loading");
    assert.ok(app.includes("markAppReady"), "App.tsx must call markAppReady once the first snapshot lands");
    assert.match(app, /if\s*\(data\)\s*markAppReady\(\)/, "markAppReady must be gated on the first snapshot");

    const main = read("ui/src/main.tsx");
    assert.ok(main.includes("initBootLoader"), "main.tsx must start the boot loader");
  });

  it("ships splash + skeleton styles with a reduced-motion escape hatch", () => {
    const css = read("ui/workbench.css");

    for (const token of [".ml-boot {", ".ml-boot-card", ".ml-boot-skip", ".sk-studio", ".sk-card", "@keyframes ml-boot-spin"]) {
      assert.ok(css.includes(token), `workbench.css must define ${token}`);
    }

    // Splash must sit above every in-app layer and be fixed to the viewport.
    assert.match(css, /\.ml-boot\s*\{[^}]*position:\s*fixed/, ".ml-boot must be fixed");
    assert.match(css, /\.ml-boot\s*\{[^}]*z-index:\s*200/, ".ml-boot must sit at z-index 200");
    assert.match(css, /\.ml-boot\.is-leaving/, "the leave transition must be styled");

    const reduce = css.indexOf("@media (prefers-reduced-motion: reduce)");
    assert.ok(reduce > -1, "workbench.css must ship a prefers-reduced-motion block");
    const reduceBlock = css.slice(reduce, reduce + 900);
    assert.match(reduceBlock, /animation:\s*none\s*!important/, "reduced motion must disable animations");
  });

  it("emits splash-bearing, placeholder-free, self-contained panel bundles", () => {
    const bundles = SINGLE_FILE_BUNDLES.filter((rel) => exists(rel));
    const panels = SPLIT_PANELS.filter((rel) => exists(rel));
    assert.ok(bundles.length >= 1, "build must emit the single-file workbench bundle");
    assert.ok(panels.length >= PANEL_TEMPLATES.length - 1, "build must emit the split Magpie/Orca panels");

    for (const rel of [...bundles, ...panels]) {
      const html = read(rel);

      assert.ok(html.includes('id="memloom-boot"'), `${rel} must carry the injected splash`);
      assert.ok(html.includes('id="ml-boot-skip"'), `${rel} must carry a working skip button`);
      assert.ok(!html.includes("__MEMLOOM_BOOT__"), `${rel} must not keep the splash placeholder`);
      assert.ok(!html.includes("__MEMLOOM_CSS__"), `${rel} must not keep the CSS placeholder`);
      assert.ok(!html.includes("__MEMLOOM_JS__"), `${rel} must not keep the JS placeholder`);
    }

    // CSP contract: single-file bundles may not pull external scripts.
    for (const rel of bundles) {
      const html = read(rel);
      assert.ok(!/<script[^>]+src=/i.test(html), `${rel} must stay self-contained (no external <script src=>)`);
    }

    // The controller constants must survive bundling (5000ms floor is not tree-shaken away).
    const workbench = read("dist/ui/workbench.html");
    assert.ok(workbench.includes("5e3"), "bundled controller must keep the 5000ms floor");
    assert.ok(workbench.includes("sk-studio"), "bundled UI must keep the Studio skeleton");
  });
});

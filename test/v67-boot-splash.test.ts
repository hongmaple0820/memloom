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

describe("Memloom v6.7 + Phase 3: Adaptive 150ms Boot Splash, Fluid Motion & Skeleton Hand-off", () => {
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

    assert.ok(
      !/copyFileSync\(\s*path\.join\(rootDir,\s*"ui",\s*"(magpie-page|orca-panel)\.html"/.test(buildPlugin),
      "scripts/build-plugin.mjs must not copy panel templates raw — use writePanelHtml()",
    );
  });

  it("uses 150ms adaptive instant launch (no 5s floor), allows skipping, and hands off immediately on ready", () => {
    const boot = read("ui/src/boot.ts");

    assert.match(boot, /export\s+const\s+BOOT_ADAPTIVE_THRESHOLD_MS\s*=\s*150\b/, "adaptive threshold must be 150ms");
    assert.ok(!/MIN_VISIBLE_MS\s*=\s*5000\b/.test(boot), "5000ms artificial floor must be removed");
    assert.match(boot, /export\s+function\s+initBootLoader/, "initBootLoader must be exported");
    assert.match(boot, /export\s+function\s+markAppReady/, "markAppReady must be exported for the first snapshot");
    assert.match(boot, /export\s+function\s+isBootActive/, "isBootActive must be exported");

    // Skip paths: button, outside-of-card click, Escape.
    assert.match(boot, /ml-boot-skip/, "skip button must be bound");
    assert.match(boot, /Escape/, "Escape must skip the splash");
    assert.match(boot, /closest\("\.ml-boot-card"\)/, "clicking outside the card must skip");
    assert.ok(boot.includes('finish("skip")'), 'skip path must call finish("skip")');

    // Adaptive reveal threshold + safety timeout + reduced-motion.
    assert.match(boot, /BOOT_ADAPTIVE_THRESHOLD_MS/, "adaptive threshold timer must guard reveal");
    assert.match(boot, /BOOT_SAFETY_TIMEOUT_MS/, "safety timeout must prevent indefinite splash");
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

  it("wires usePresence into Drawer, Modal, CommandPalette, and ToastBanner for interruptible motion", () => {
    assert.ok(exists("ui/src/hooks/usePresence.ts"), "ui/src/hooks/usePresence.ts must exist");
    const hook = read("ui/src/hooks/usePresence.ts");
    assert.match(hook, /export\s+function\s+usePresence\(/);
    assert.ok(hook.includes('"entering"') && hook.includes('"entered"') && hook.includes('"exiting"'));
    assert.ok(hook.includes("prefers-reduced-motion"));

    for (const rel of [
      "ui/src/components/Drawer.tsx",
      "ui/src/components/Modal.tsx",
      "ui/src/components/CommandPalette.tsx",
      "ui/src/App.tsx",
    ]) {
      const src = read(rel);
      assert.ok(src.includes("usePresence"), `${rel} must use usePresence`);
      assert.ok(src.includes("data-state="), `${rel} must bind data-state`);
    }
  });

  it("ships unified spring tokens, zero transition:all, <=2 backdrop-filter, and reduced-motion fallbacks", () => {
    const css = read("ui/workbench.css");

    for (const token of [
      ".ml-boot {",
      ".ml-boot.is-visible",
      ".ml-boot.is-leaving",
      ".ml-boot-card",
      ".ml-boot-skip",
      ".sk-studio",
      ".sk-card",
      "@keyframes ml-boot-spin",
      "--ease-spring:",
      "--ease-spring-snappy:",
      "--ease-out:",
      "--dur-instant:",
      "--dur-fast:",
      "--dur-base:",
      "--dur-sheet:",
      "--dur-sheet-exit:",
      '.drawer-panel[data-state="exiting"]',
      '.modal-card[data-state="exiting"]',
      '.palette[data-state="exiting"]',
      '.toast[data-state="exiting"]',
    ]) {
      assert.ok(css.includes(token), `workbench.css must define ${token}`);
    }

    // Zero transition: all redline
    const transAllMatches = css.match(/transition\s*:[^;]*\ball\b/gi) ?? [];
    assert.deepEqual(transAllMatches, [], "workbench.css must contain zero transition: all declarations");

    // Performance budget: at most 2 backdrop-filter declarations across entire stylesheet
    const backdropMatches = css.match(/backdrop-filter\s*:/gi) ?? [];
    assert.ok(
      backdropMatches.length <= 2,
      `workbench.css must keep <= 2 backdrop-filter declarations (found ${backdropMatches.length})`,
    );

    // Zero scale(0) entry redline
    assert.ok(!/transform\s*:\s*[^;]*\bscale\(\s*0\s*\)/i.test(css), "workbench.css must not use scale(0) entries");

    // Splash must sit above every in-app layer and be fixed to the viewport.
    assert.match(css, /\.ml-boot\s*\{[^}]*position:\s*fixed/, ".ml-boot must be fixed");
    assert.match(css, /\.ml-boot\s*\{[^}]*z-index:\s*200/, ".ml-boot must sit at z-index 200");

    assert.ok(
      css.includes("@media (prefers-reduced-transparency: reduce)"),
      "workbench.css must respect prefers-reduced-transparency",
    );
    const reduce = css.indexOf("@media (prefers-reduced-motion: reduce)");
    assert.ok(reduce > -1, "workbench.css must ship a prefers-reduced-motion block");
    const reduceBlock = css.slice(reduce, reduce + 1100);
    assert.match(reduceBlock, /animation:\s*none\s*!important/, "reduced motion must disable animations");
  });

  it("emits adaptive-boot, fluid-motion, placeholder-free, self-contained panel bundles", () => {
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

    const workbench = read("dist/ui/workbench.html");
    assert.ok(workbench.includes("--ease-spring-snappy"), "bundled UI must include unified spring motion tokens");
    assert.ok(workbench.includes("sk-studio"), "bundled UI must keep the Studio skeleton");
    assert.ok(!/transition\s*:[^;}]*\ball\b/i.test(workbench), "bundled UI must contain zero transition: all");
  });
});

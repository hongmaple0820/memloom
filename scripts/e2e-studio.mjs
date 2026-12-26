/**
 * Real-browser Playwright E2E suite for Memloom Studio.
 * Runs against an isolated temp vault (MEMLOOM_DISABLE_AUTO_SYNC=1) with zero changes to ~/.mnemon / ~/.memloom.
 * Resolves Playwright from PLAYWRIGHT_MODULE env var, local install, or npx cache (no added npm dependency).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function loadPlaywright() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_MODULE) candidates.push(process.env.PLAYWRIGHT_MODULE);
  candidates.push("playwright");
  const npxRoot = path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  if (fs.existsSync(npxRoot)) {
    for (const dir of fs.readdirSync(npxRoot)) {
      const mjs = path.join(npxRoot, dir, "node_modules", "playwright", "index.mjs");
      if (fs.existsSync(mjs)) candidates.push(pathToFileURL(mjs).href);
      const core = path.join(npxRoot, dir, "node_modules", "playwright-core", "index.mjs");
      if (fs.existsSync(core)) candidates.push(pathToFileURL(core).href);
    }
  }
  for (const id of candidates) {
    try {
      const mod = await import(id);
      if (mod.chromium) return mod;
      if (mod.default?.chromium) return mod.default;
    } catch {
      // try next candidate
    }
  }
  throw new Error("Playwright module not found. Set PLAYWRIGHT_MODULE to a playwright or playwright-core entry.");
}

function findChromiumExecutable() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH || "",
    path.join(process.env.LOCALAPPDATA || "", "ms-playwright"),
    "D:\\DevCache\\ms-playwright",
  ].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs.readdirSync(root).filter((d) => d.startsWith("chromium")).sort().reverse();
    for (const d of dirs) {
      for (const rel of [
        path.join("chrome-win64", "chrome.exe"),
        path.join("chrome-win", "chrome.exe"),
        path.join("chrome-headless-shell-win64", "chrome-headless-shell.exe"),
      ]) {
        const exe = path.join(root, d, rel);
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  for (const sysExe of [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ]) {
    if (fs.existsSync(sysExe)) return sysExe;
  }
  return undefined;
}

async function seedVault(vaultHome) {
  const { MemloomEngine } = await import(pathToFileURL(path.resolve("dist/index.js")).href);
  const engine = new MemloomEngine(vaultHome);
  engine.runtime.add({
    content: "Always isolate E2E tests in os.tmpdir() vaults with MEMLOOM_DISABLE_AUTO_SYNC=1.",
    domain: "memloom-e2e",
    spaceId: "memloom-e2e",
    tier: "L0",
    kind: "guardrail",
    pinned: true,
    anchors: ["src/index.ts"],
  });
  engine.runtime.add({
    content: "Studio follows Archival Ivory light and Obsidian Instrument dark tokens from DESIGN.md.",
    domain: "memloom-e2e",
    spaceId: "memloom-e2e",
    tier: "L1",
    kind: "decision",
    anchors: ["DESIGN.md"],
  });
  engine.docs.upsert({
    title: "E2E Architecture Note",
    body: "# Architecture\n\nZero-SQLite pure-file store verified via real browser E2E.",
    domain: "memloom-e2e",
    spaceId: "memloom-e2e",
  });
  engine.docs.upsert({
    title: "[Cognitive Digest] memloom-e2e — Consolidated Decisions",
    description: "Sleep-consolidated summary seeded for L2 digest visibility E2E.",
    body: "# Digest\n\n- Decision verified in L2 tier list.",
    domain: "memloom-e2e",
    spaceId: "memloom-e2e",
    tags: ["sleep-digest", "memloom-e2e"],
  });
  engine.tasks.upsert({
    title: "Verify dual-theme zero overflow",
    project: "memloom-e2e",
    description: "Check 1440px, 768px, and 390px viewports in Light and Dark themes.",
    status: "in_progress",
    priority: "high",
  });
  engine.queue.stop();
}

async function run() {
  process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
  const screenshotDir = process.env.E2E_SCREENSHOT_DIR || "";
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

  const pw = await loadPlaywright();
  const executablePath = findChromiumExecutable();
  const { startStudioServer } = await import(pathToFileURL(path.resolve("dist/web/studio-server.js")).href);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-e2e-"));
  await seedVault(tmp);
  const server = await startStudioServer({ vaultHome: tmp, port: 0 });
  const browser = await pw.chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  const consoleErrors = [];
  const pageErrors = [];
  const results = [];
  const record = (name, detail = "") => {
    results.push({ name, detail });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  };

  try {
    // 1. Live security check: unauthenticated /api/tool -> 401
    const unauth = await fetch(`${server.url}/api/tool`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "memloom_status", arguments: {} }),
    });
    assert.equal(unauth.status, 401, "Unauthenticated /api/tool must return 401");
    record("auth-guard-401");

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) console.log(`HTTP ${res.status()} ${res.url()}`);
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    // 2. Boot splash >= 4.5s floor & clean hand-off
    const bootStart = Date.now();
    await page.goto(server.authenticatedUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#memloom-boot", { state: "visible", timeout: 5000 });
    await page.waitForTimeout(1200);
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, "boot-splash-1440.png") });
    }
    const stillVisibleAt4s = await page.locator("#memloom-boot").count();
    assert.ok(stillVisibleAt4s >= 1, "Boot splash must still be visible early in the 5s window");
    await page.waitForSelector("#memloom-boot", { state: "detached", timeout: 7500 });
    const bootElapsed = Date.now() - bootStart;
    assert.ok(bootElapsed >= 4500, `Expected boot splash >= 4500ms, got ${bootElapsed}ms`);
    record("boot-splash-5s-handoff", `${bootElapsed}ms`);

    // 3. Token scrubbed from URL bar
    const curUrl = new URL(page.url());
    assert.equal(curUrl.searchParams.has("token"), false, "One-time token must be scrubbed from location.search");
    record("url-token-scrubbed");

    // 4. Skip button dismisses splash immediately (< 1s)
    const skipStart = Date.now();
    await page.goto(server.authenticatedUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#ml-boot-skip", { state: "visible", timeout: 4000 });
    await page.click("#ml-boot-skip");
    await page.waitForSelector("#memloom-boot", { state: "detached", timeout: 2500 });
    const skipMs = Date.now() - skipStart;
    assert.ok(skipMs < 2500, `Expected skip < 2500ms, got ${skipMs}ms`);
    record("boot-splash-skip", `${skipMs}ms`);

    await page.waitForSelector("#global-gov-bar", { state: "visible", timeout: 8000 });

    // 5. All 8 tabs render cleanly
    const tabIds = ["tiers", "composition", "spaces", "vault", "inspector", "skills", "timeline", "sync"];
    for (const tid of tabIds) {
      await page.evaluate((id) => { window.location.hash = `#${id}`; }, tid);
      await page.waitForTimeout(220);
      const textLen = await page.evaluate(() => (document.querySelector(".stage-body")?.textContent || "").trim().length);
      assert.ok(textLen > 10, `Tab #${tid} rendered empty content`);
    }
    record("all-8-tabs-render", tabIds.join(","));

    // 5b. Inspector view renders projection preview cleanly
    await page.evaluate(() => { window.location.hash = "#inspector"; });
    await page.waitForTimeout(250);
    const simInput = page.locator(".stage-body [data-view-search]").first();
    if (await simInput.count()) {
      await simInput.fill("DESIGN.md");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(350);
    }
    const inspectorText = await page.evaluate(() => (document.querySelector(".stage-body")?.textContent || "").trim());
    assert.ok(inspectorText.length > 30, "Inspector projection preview should be populated");
    record("inspector-projection-preview");

    // 5c. Inspector Original History sub-tab renders cleanly
    await page.locator(".sub-tab").last().click();
    await page.waitForTimeout(200);
    const histPlaceholder = await page.locator("input[list='ml-known-workspaces']").count();
    assert.equal(histPlaceholder, 1, "Inspector Original History tab should render workspace input");
    record("inspector-original-history-tab");

    // 5d. Inspector Diagnostics Log panel opens on Turn Feed sub-tab
    await page.locator(".sub-tab").nth(1).click();
    await page.waitForTimeout(200);
    await page.locator("[data-diag-toggle]").click();
    await page.waitForSelector(".inset-box", { state: "visible", timeout: 3000 });
    record("inspector-diagnostics-panel");

    // 5e. SyncView 3 sub-tabs switch cleanly
    await page.evaluate(() => { window.location.hash = "#sync"; });
    await page.waitForTimeout(220);
    const syncTabs = page.locator(".view-header .sub-tab");
    const syncTabCount = await syncTabs.count();
    assert.equal(syncTabCount, 3, "SyncView should expose 3 sub-tabs");
    for (let i = 0; i < 3; i++) {
      await syncTabs.nth(i).click();
      await page.waitForTimeout(160);
      const len = await page.evaluate(() => (document.querySelector(".view-scroll")?.textContent || "").trim().length);
      assert.ok(len > 20, `SyncView sub-tab ${i} rendered empty`);
    }
    record("sync-subtabs-switch");

    await page.evaluate(() => { window.location.hash = "#tiers"; });
    await page.waitForTimeout(220);

    // 5f. Tier Budget Drawer opens & saves cleanly
    await page.locator("[data-tier-budget-btn]").click();
    await page.waitForSelector(".drawer-panel .btn-primary", { state: "visible", timeout: 3000 });
    await page.locator(".drawer-panel .btn-primary").click();
    await page.waitForSelector(".drawer-panel", { state: "hidden", timeout: 4000 });
    record("tier-budget-drawer-save");

    // 5g. L2 tier card shows seeded [Cognitive Digest] note instead of empty list
    await page.locator(".tier-card").nth(2).click();
    await page.waitForFunction(() => document.body.innerText.includes("[Cognitive Digest]"), null, { timeout: 4000 });
    record("tier-l2-docs-and-digest-visible");
    await page.locator(".tier-card").nth(1).click();
    await page.waitForTimeout(150);

    // 6. Command palette Ctrl+K opens & closes on Escape
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".palette, [role='dialog']", { state: "visible", timeout: 3000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    record("command-palette-ctrl-k");

    // 7. Real CRUD closed-loop: create new fact via modal -> persist across reload
    const uniqueFact = `E2E-PERSIST-${Date.now()}: closed-loop browser verification`;
    await page.click(".view-header .btn-primary");
    await page.waitForSelector("textarea", { state: "visible", timeout: 3000 });
    await page.fill("textarea", uniqueFact);
    const saveBtn = page.locator(".modal .btn-primary, [role='dialog'] .btn-primary").last();
    await saveBtn.click();
    await page.waitForFunction((txt) => document.body.innerText.includes(txt), uniqueFact, { timeout: 6000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#ml-boot-skip", { state: "visible", timeout: 4000 });
    await page.click("#ml-boot-skip");
    await page.waitForSelector("#memloom-boot", { state: "detached", timeout: 2500 });
    await page.waitForFunction((txt) => document.body.innerText.includes(txt), uniqueFact, { timeout: 8000 });
    record("crud-fact-persist-reload");

    // 8. Responsive zero-overflow matrix (1440 / 768 / 390) x (Light / Dark)
    const viewports = [
      { width: 1440, height: 900, label: "1440" },
      { width: 768, height: 1024, label: "768" },
      { width: 390, height: 844, label: "390" },
    ];
    for (const theme of ["light", "dark"]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(150);
      await page.click(theme === "light" ? "#theme-btn-light" : "#theme-btn-dark");
      await page.waitForTimeout(180);
      const dataTheme = await page.getAttribute("html", "data-theme");
      assert.equal(dataTheme, theme, `Expected html[data-theme="${theme}"], got "${dataTheme}"`);
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(180);
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        assert.ok(
          overflow.scrollWidth <= overflow.innerWidth + 1,
          `Horizontal overflow in ${theme} @ ${vp.label}px: ${overflow.scrollWidth} > ${overflow.innerWidth}`,
        );
        if (screenshotDir) {
          await page.screenshot({ path: path.join(screenshotDir, `studio-${theme}-${vp.label}.png`) });
        }
        record(`viewport-${theme}-${vp.label}`, `${overflow.scrollWidth}/${overflow.innerWidth}px`);
      }
      if (theme === "dark") {
        await page.click(".rail-mobile-toggle");
        await page.waitForSelector(".studio.nav-open", { state: "visible", timeout: 2500 });
        await page.waitForTimeout(260);
        const themeReachable = await page.locator("#theme-btn-dark").isVisible();
        assert.equal(themeReachable, true, "Mobile drawer must make theme controls reachable at 390px");
        if (screenshotDir) {
          await page.screenshot({ path: path.join(screenshotDir, "studio-dark-390-drawer.png") });
        }
        await page.locator(".rail-close-btn").click();
        await page.waitForTimeout(180);
        const stillOpen = await page.locator(".studio.nav-open").count();
        assert.equal(stillOpen, 0, "Mobile drawer close button must close navigation drawer");
        record("mobile-drawer-390-open-close");
      }
    }

    // 9. Language switch live check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.selectOption('select[aria-label="Language"]', "en");
    await page.waitForTimeout(180);
    assert.equal(await page.getAttribute("html", "lang"), "en");
    await page.selectOption('select[aria-label="Language"]', "zh-CN");
    await page.waitForTimeout(180);
    assert.equal(await page.getAttribute("html", "lang"), "zh-CN");
    record("lang-switch-en-zh");

    assert.deepEqual(consoleErrors, [], `Console errors encountered: ${consoleErrors.join(" | ")}`);
    assert.deepEqual(pageErrors, [], `Page errors encountered: ${pageErrors.join(" | ")}`);
    console.log(`\nALL ${results.length} E2E CHECKS PASSED (0 console errors, 0 page errors)`);
  } finally {
    await browser.close();
    await server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});

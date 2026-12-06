import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createMemloomDispatcher,
  executeFullUninstall,
  inspectAllPlugins,
  inspectVersionStatus,
  installPlatformPlugin,
  MemloomEngine,
  planFullUninstall,
  runAutoUpdateCycle,
  summarizeVersionsFast,
  syncAllRuntimes,
  uninstallPlatformPlugin,
} from "../src/index.js";

describe("Memloom v5.4: Standard Install, Uninstall, Update, Auto-Update & Safe Safeguards", () => {
  it("installs and safely uninstalls platform plugins while keeping user configs and memories intact", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-plugins-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(home, ".config", "magpie"), { recursive: true });
      fs.writeFileSync(
        path.join(home, ".claude", "settings.json"),
        JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo user-keep" }] }] } }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(home, ".config", "magpie", "plugins.json"),
        JSON.stringify({ plugins: [{ spec: "@magpie-community/page-day-card@latest" }], prefer: { theme: "dark" } }),
        "utf8",
      );

      for (const platform of ["zcode", "claude-code", "dsh", "magpie", "opencode"] as const) {
        const res = installPlatformPlugin(platform, { homeDir: home, vaultHome: vault });
        assert.equal(res.installed, true);
        assert.equal(res.agentConnected, true);
        assert.ok(fs.existsSync(path.join(res.pluginDir, ".memloom-install.json")));
        if (platform === "magpie") {
          assert.ok(res.pluginDir.endsWith(path.join(".config", "magpie", "memloom-plugin")));
        }
      }

      const magpiePluginsAfterInstall = JSON.parse(
        fs.readFileSync(path.join(home, ".config", "magpie", "plugins.json"), "utf8"),
      ) as { plugins: Array<{ spec?: string }>; prefer?: { theme?: string } };
      assert.equal(magpiePluginsAfterInstall.prefer?.theme, "dark");
      assert.ok(magpiePluginsAfterInstall.plugins.some((p) => p.spec === "@magpie-community/page-day-card@latest"));
      assert.ok(magpiePluginsAfterInstall.plugins.some((p) => p.spec?.endsWith("memloom-plugin")));

      const listAfterInstall = inspectAllPlugins(home);
      for (const id of ["zcode", "claude-code", "dsh", "magpie", "opencode"]) {
        const item = listAfterInstall.find((p) => p.id === id);
        assert.equal(item?.installed, true, `${id} should be reported installed`);
        assert.equal(item?.drifted, false, `${id} should have zero initial drift`);
      }

      const disc = uninstallPlatformPlugin("claude-code", { homeDir: home, vaultHome: vault });
      assert.equal(disc.wasInstalled, true);
      assert.equal(disc.agentDisconnected, true);
      assert.equal(disc.memoryPreserved, true);
      assert.equal(fs.existsSync(path.join(home, ".claude", "plugins", "memloom")), false);
      assert.ok(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8").includes("user-keep"));

      const discMagpie = uninstallPlatformPlugin("magpie", { homeDir: home, vaultHome: vault });
      assert.equal(discMagpie.wasInstalled, true);
      const magpiePluginsAfterUninstall = JSON.parse(
        fs.readFileSync(path.join(home, ".config", "magpie", "plugins.json"), "utf8"),
      ) as { plugins: Array<{ spec?: string }>; prefer?: { theme?: string } };
      assert.equal(magpiePluginsAfterUninstall.prefer?.theme, "dark");
      assert.ok(magpiePluginsAfterUninstall.plugins.some((p) => p.spec === "@magpie-community/page-day-card@latest"));
      assert.ok(!magpiePluginsAfterUninstall.plugins.some((p) => p.spec?.includes("memloom-plugin")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects plugin file drift and repairs all installed plugins alongside shared runtime via syncAllRuntimes", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-sync-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

      const engine = new MemloomEngine(vault);
      installPlatformPlugin("claude-code", { homeDir: home, vaultHome: vault });
      const targetFile = path.join(home, ".claude", "plugins", "memloom", "bin", "memloom-mcp.mjs");
      fs.writeFileSync(targetFile, "// drifted content\n", "utf8");

      const badgeBefore = summarizeVersionsFast(engine, home);
      assert.equal(badgeBefore.driftedPlugins, 1);
      assert.equal(badgeBefore.hasAttention, true);

      const sync = syncAllRuntimes(engine, { homeDir: home });
      assert.ok(sync.updatedPlugins.includes("claude-code"));

      const badgeAfter = summarizeVersionsFast(engine, home);
      assert.equal(badgeAfter.driftedPlugins, 0);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs auto-update cycle respecting channel, throttle, skippedVersion, offline fallback & auto-sync", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-auto-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      const engine = new MemloomEngine(vault);
      installPlatformPlugin("zcode", { homeDir: home, vaultHome: vault });

      // 1. Disabled autoCheck skips unforced cycle
      engine.settings.update({ updates: { autoCheck: false } });
      const disRes = await runAutoUpdateCycle(engine, { homeDir: home });
      assert.equal(disRes.ran, false);
      assert.equal(disRes.skippedReason, "disabled");

      // 2. Enable + channel "next" + drift auto-heal + new remote version detected
      engine.settings.update({ updates: { autoCheck: true, autoSyncRuntime: true, channel: "next" } });
      fs.writeFileSync(path.join(home, ".zcode", "plugins", "memloom", "ui", "workbench.html"), "<html>old</html>", "utf8");

      let requestedUrl = "";
      const mockFetch = (async (input: string | URL) => {
        requestedUrl = String(input);
        return new Response(JSON.stringify({ version: "99.1.0-next.1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      const forceRes = await runAutoUpdateCycle(engine, { force: true, homeDir: home, fetcher: mockFetch });
      assert.equal(forceRes.ran, true);
      assert.ok(requestedUrl.endsWith("/next"));
      assert.equal(forceRes.updateAvailable, true);
      assert.ok(forceRes.syncedPlugins.includes("zcode"));
      assert.ok(engine.audit.list(5).some((a) => a.operation === "auto_update"));

      // 3. Throttled right after recent run
      const throttled = await runAutoUpdateCycle(engine, { force: false, homeDir: home, fetcher: mockFetch });
      assert.equal(throttled.ran, false);
      assert.equal(throttled.skippedReason, "throttled");

      // 4. Skipping v99.1.0-next.1 suppresses updateAvailable
      engine.settings.update({ updates: { skippedVersion: "99.1.0-next.1" } });
      const repSkipped = await inspectVersionStatus(engine, { checkRemote: false, homeDir: home });
      assert.equal(repSkipped.updateAvailable, false);
      assert.equal(repSkipped.skippedVersion, "99.1.0-next.1");

      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("plans and executes full safe uninstall while 100% preserving personal memories", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-uninstall-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(home, ".codex"), { recursive: true });

      const engine = new MemloomEngine(vault);
      engine.smartWriteFact({
        content: "Critical architecture memory that must survive plugin uninstallation.",
        tier: "L1",
        kind: "decision",
        spaceId: "default",
      });
      installPlatformPlugin("claude-code", { homeDir: home, vaultHome: vault });
      installPlatformPlugin("codex", { homeDir: home, vaultHome: vault });
      syncAllRuntimes(engine, { homeDir: home });

      const plan = planFullUninstall(engine, { homeDir: home });
      assert.ok(plan.connectedAgents.some((a) => a.agentId === "claude-code"));
      assert.ok(plan.installedPlugins.some((p) => p.id === "codex"));
      assert.ok(plan.sharedRuntimePaths.length >= 1);
      assert.ok(plan.preservedMemoryPaths.length >= 2);

      const res = executeFullUninstall(engine, { homeDir: home, purgeMemoryData: false });
      assert.equal(res.memoryPreserved, true);
      assert.ok(res.removedPlugins.length >= 2);
      assert.equal(fs.existsSync(path.join(vault, "bin")), false);
      assert.equal(fs.existsSync(path.join(vault, "ui")), false);
      assert.equal(
        engine.runtime.list().some((f) => f.content.includes("Critical architecture memory")),
        true,
      );
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("exposes policy, skip-version, and CLI uninstall workflows cleanly", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-cli-"));
    try {
      const vault = path.join(tmp, "vault");
      const disp = createMemloomDispatcher({ vaultHome: vault });
      const pol = await disp.callTool("memloom_app_version_action", {
        op: "update_policy",
        autoCheck: false,
        checkIntervalHours: 168,
        channel: "next",
      });
      const cfg = pol.structuredContent?.updatesConfig as { checkIntervalHours?: number; channel?: string; autoCheck?: boolean };
      assert.equal(cfg.autoCheck, false);
      assert.equal(cfg.checkIntervalHours, 168);
      assert.equal(cfg.channel, "next");

      const skipRes = await disp.callTool("memloom_app_version_action", { op: "skip_version", version: "9.9.9" });
      assert.equal((skipRes.structuredContent?.report as { skippedVersion?: string })?.skippedVersion, "9.9.9");
      const clearRes = await disp.callTool("memloom_app_version_action", { op: "clear_skipped" });
      assert.equal((clearRes.structuredContent?.report as { skippedVersion?: string })?.skippedVersion, undefined);
      disp.getEngine().queue.stop();

      const cliJs = path.resolve("dist/cli.js");
      const plugTarget = path.join(tmp, "target-oc");
      const inst = spawnSync(
        process.execPath,
        [cliJs, "install-plugin", "opencode", "--target", plugTarget, "--no-connect"],
        { encoding: "utf8", timeout: 8000 },
      );
      assert.equal(inst.status, 0, inst.stderr);
      assert.ok(fs.existsSync(path.join(plugTarget, ".memloom-install.json")));

      const uninst = spawnSync(
        process.execPath,
        [cliJs, "uninstall-plugin", "opencode", "--target", plugTarget, "--keep-config"],
        { encoding: "utf8", timeout: 8000 },
      );
      assert.equal(uninst.status, 0, uninst.stderr);
      assert.equal(fs.existsSync(plugTarget), false);

      const dry = spawnSync(process.execPath, [cliJs, "uninstall", "--home", vault, "--dry-run"], {
        encoding: "utf8",
        timeout: 8000,
      });
      assert.equal(dry.status, 0, dry.stderr);
      assert.ok(dry.stdout.includes("preservedMemoryPaths"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

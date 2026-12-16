import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createMemloomDispatcher,
  encodeZipArchive,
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
      assert.ok(magpiePluginsAfterInstall.plugins.some((p) => p.spec === "@hongmaple0820/magpie-memloom@latest"));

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
      assert.ok(
        !magpiePluginsAfterUninstall.plugins.some(
          (p) => p.spec?.includes("memloom-plugin") || p.spec?.includes("magpie-memloom"),
        ),
      );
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
        { encoding: "utf8", timeout: 30000 },
      );
      assert.equal(inst.status, 0, inst.stderr || String(inst.error ?? inst.signal ?? ""));
      assert.ok(fs.existsSync(path.join(plugTarget, ".memloom-install.json")));

      const uninst = spawnSync(
        process.execPath,
        [cliJs, "uninstall-plugin", "opencode", "--target", plugTarget, "--keep-config"],
        { encoding: "utf8", timeout: 30000 },
      );
      assert.equal(uninst.status, 0, uninst.stderr || String(uninst.error ?? uninst.signal ?? ""));
      assert.equal(fs.existsSync(plugTarget), false);

      const dry = spawnSync(process.execPath, [cliJs, "uninstall", "--home", vault, "--dry-run"], {
        encoding: "utf8",
        timeout: 30000,
      });
      assert.equal(dry.status, 0, dry.stderr || String(dry.error ?? dry.signal ?? ""));
      assert.ok(dry.stdout.includes("preservedMemoryPaths"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("integrates DSH desktop profile, Magpie online/offline specs, OpenCode plugin array, and non-clobbering ZCode install", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v54-host-wiring-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");

      // 1. DSH desktop profile: pre-seed existing bundles + legacy dsh-memloom-bridge
      const dshProfileDir = path.join(home, ".dsh", "profiles", "desktop");
      fs.mkdirSync(dshProfileDir, { recursive: true });
      const dshPkgPath = path.join(dshProfileDir, "package.json");
      fs.writeFileSync(
        dshPkgPath,
        JSON.stringify(
          {
            name: "dsh-profile-desktop",
            private: true,
            dependencies: {
              "dsh-mnemon": "0.5.68",
              "dsh-memloom-bridge": "5.0.0",
            },
            dsh: {
              profile: {
                bundles: ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-mnemon", "dsh-memloom-bridge"],
              },
            },
          },
          null,
          2,
        ),
        "utf8",
      );

      const dshInstall = installPlatformPlugin("dsh", { homeDir: home, vaultHome: vault });
      assert.equal(dshInstall.installed, true);
      const dshPkgAfterInstall = JSON.parse(fs.readFileSync(dshPkgPath, "utf8")) as {
        dependencies: Record<string, string>;
        dsh: { profile: { bundles: string[] } };
      };
      assert.equal(dshPkgAfterInstall.dependencies["dsh-mnemon"], "0.5.68");
      assert.equal(dshPkgAfterInstall.dependencies["dsh-memloom-bridge"], undefined);
      assert.ok(Boolean(dshPkgAfterInstall.dependencies["@hongmaple0820/dsh-memloom"]));
      assert.ok(dshPkgAfterInstall.dsh.profile.bundles.includes("@deepseek-ai/dsh-base"));
      assert.ok(dshPkgAfterInstall.dsh.profile.bundles.includes("dsh-mnemon"));
      assert.ok(dshPkgAfterInstall.dsh.profile.bundles.includes("@hongmaple0820/dsh-memloom"));
      assert.ok(!dshPkgAfterInstall.dsh.profile.bundles.includes("dsh-memloom-bridge"));
      const dshNodeModDir = path.join(dshProfileDir, "node_modules", "@hongmaple0820", "dsh-memloom");
      assert.ok(fs.existsSync(path.join(dshNodeModDir, "package.json")));
      assert.ok(fs.existsSync(path.join(dshNodeModDir, "lib", "client.js")));
      assert.ok(fs.existsSync(path.join(dshNodeModDir, "cordis.patch.yml")));

      const dshUninstall = uninstallPlatformPlugin("dsh", { homeDir: home, vaultHome: vault });
      assert.equal(dshUninstall.wasInstalled, true);
      assert.equal(fs.existsSync(dshNodeModDir), false);
      const dshPkgAfterUninstall = JSON.parse(fs.readFileSync(dshPkgPath, "utf8")) as {
        dependencies: Record<string, string>;
        dsh: { profile: { bundles: string[] } };
      };
      assert.equal(dshPkgAfterUninstall.dependencies["dsh-mnemon"], "0.5.68");
      assert.equal(dshPkgAfterUninstall.dependencies["@hongmaple0820/dsh-memloom"], undefined);
      assert.ok(dshPkgAfterUninstall.dsh.profile.bundles.includes("@deepseek-ai/dsh-base"));
      assert.ok(!dshPkgAfterUninstall.dsh.profile.bundles.includes("@hongmaple0820/dsh-memloom"));

      // 2. Magpie: online uses npm spec, offline ZIP uses local directory spec
      const magpieCfgPath = path.join(home, ".config", "magpie", "plugins.json");
      fs.mkdirSync(path.dirname(magpieCfgPath), { recursive: true });
      fs.writeFileSync(
        magpieCfgPath,
        JSON.stringify({ plugins: [{ spec: "@magpie-community/page-usage@latest" }, { spec: "magpie-memloom" }] }),
        "utf8",
      );

      installPlatformPlugin("magpie", { homeDir: home, vaultHome: vault });
      const mpOnline = JSON.parse(fs.readFileSync(magpieCfgPath, "utf8")) as { plugins: Array<{ spec?: string }> };
      assert.ok(mpOnline.plugins.some((p) => p.spec === "@magpie-community/page-usage@latest"));
      assert.ok(mpOnline.plugins.some((p) => p.spec === "@hongmaple0820/magpie-memloom@latest"));
      assert.ok(!mpOnline.plugins.some((p) => p.spec === "magpie-memloom"));

      const mockMagpieZip = path.join(tmp, "memloom-magpie-offline.zip");
      fs.writeFileSync(
        mockMagpieZip,
        encodeZipArchive({
          "package.json": Buffer.from(JSON.stringify({ name: "@hongmaple0820/magpie-memloom", version: "5.0.9" })),
          "index.mjs": Buffer.from("export default async function () { return { tool: {} }; }\n"),
          "memloom.hooks.mjs": Buffer.from("export function onLoad() {}\n"),
          "page/index.html": Buffer.from("<html><body>offline-magpie</body></html>"),
          "ui/workbench.html": Buffer.from("<html><body>wb</body></html>"),
        }),
      );
      const mpOfflineRes = installPlatformPlugin("magpie", {
        homeDir: home,
        vaultHome: vault,
        fromZip: mockMagpieZip,
      });
      const mpOffline = JSON.parse(fs.readFileSync(magpieCfgPath, "utf8")) as { plugins: Array<{ spec?: string }> };
      assert.ok(mpOffline.plugins.some((p) => p.spec === path.resolve(mpOfflineRes.pluginDir)));
      assert.ok(!mpOffline.plugins.some((p) => p.spec === "@hongmaple0820/magpie-memloom@latest"));

      uninstallPlatformPlugin("magpie", { homeDir: home, vaultHome: vault });
      const mpAfterUninstall = JSON.parse(fs.readFileSync(magpieCfgPath, "utf8")) as { plugins: Array<{ spec?: string }> };
      assert.deepEqual(mpAfterUninstall.plugins, [{ spec: "@magpie-community/page-usage@latest" }]);

      // 3. OpenCode: syncs opencode.json plugin array on install & uninstall (online vs offline)
      const ocCfgPath = path.join(home, ".config", "opencode", "opencode.json");
      fs.mkdirSync(path.dirname(ocCfgPath), { recursive: true });
      fs.writeFileSync(
        ocCfgPath,
        JSON.stringify({
          plugin: ["opencode-pty", "opencode-memloom"],
          mcp: { existing: { type: "local", command: ["echo"] } },
        }),
        "utf8",
      );

      installPlatformPlugin("opencode", { homeDir: home, vaultHome: vault });
      const ocOnline = JSON.parse(fs.readFileSync(ocCfgPath, "utf8")) as {
        plugin: string[];
        mcp: Record<string, unknown>;
      };
      assert.ok(ocOnline.plugin.includes("opencode-pty"));
      assert.ok(ocOnline.plugin.includes("@hongmaple0820/opencode-memloom@latest"));
      assert.ok(!ocOnline.plugin.includes("opencode-memloom"));
      assert.ok(Boolean(ocOnline.mcp.memloom));
      assert.ok(Boolean(ocOnline.mcp.existing));

      uninstallPlatformPlugin("opencode", { homeDir: home, vaultHome: vault });
      const ocAfterUninstall = JSON.parse(fs.readFileSync(ocCfgPath, "utf8")) as {
        plugin: string[];
        mcp: Record<string, unknown>;
      };
      assert.deepEqual(ocAfterUninstall.plugin, ["opencode-pty"]);
      assert.equal(ocAfterUninstall.mcp.memloom, undefined);
      assert.ok(Boolean(ocAfterUninstall.mcp.existing));

      // 4. ZCode: offline ZIP install with connectAgent=true must NOT be clobbered by configureAgent("zcode", "connect")
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      const mockZcodeZip = path.join(tmp, "memloom-zcode-offline.zip");
      fs.writeFileSync(
        mockZcodeZip,
        encodeZipArchive({
          ".zcode-plugin/plugin.json": Buffer.from(
            JSON.stringify({ name: "memloom", version: "9.9.9-offline-sentinel" }),
          ),
          "bin/memloom-mcp.mjs": Buffer.from("// offline-zcode-sentinel\n"),
          "ui/workbench.html": Buffer.from("<html><body>offline-zcode</body></html>"),
        }),
      );
      const zcRes = installPlatformPlugin("zcode", {
        homeDir: home,
        vaultHome: vault,
        fromZip: mockZcodeZip,
        connectAgent: true,
      });
      assert.equal(zcRes.installed, true);
      assert.equal(zcRes.agentConnected, true);
      const zcManifest = JSON.parse(
        fs.readFileSync(path.join(zcRes.pluginDir, ".zcode-plugin", "plugin.json"), "utf8"),
      ) as { version?: string };
      assert.equal(zcManifest.version, "9.9.9-offline-sentinel");
      assert.ok(
        fs.readFileSync(path.join(zcRes.pluginDir, "bin", "memloom-mcp.mjs"), "utf8").includes("offline-zcode-sentinel"),
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

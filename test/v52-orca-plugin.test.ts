import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  activateOrcaWorker,
  configureAgent,
  createMemloomDispatcher,
  createOrcaBridgeRuntime,
  deactivateOrcaWorker,
  detectHostUiSupport,
  detectInstalledAgents,
  doctorAgents,
  getAgentCapability,
  inspectAllPlugins,
  installPlatformPlugin,
  MemloomEngine,
  resolveStableNodeBinary,
  uninstallPlatformPlugin,
  type OrcaPluginApi,
} from "../src/index.js";

describe("Memloom v5.2: Orca Native Sidebar Panel, Trusted-Worker RPC & Plugin Bundle", () => {
  it("packages self-contained Orca v2 plugin bundle with strict manifest, worker, panel, and skills", () => {
    const orcaBundle = path.resolve("dist/orca-plugin");
    const manifestPath = path.join(orcaBundle, "orca-plugin.json");
    assert.ok(fs.existsSync(manifestPath), "dist/orca-plugin/orca-plugin.json must exist after npm run build");
    assert.ok(fs.existsSync(path.join(orcaBundle, "worker", "main.mjs")));
    assert.ok(fs.existsSync(path.join(orcaBundle, "panel", "index.html")));
    assert.ok(fs.existsSync(path.join(orcaBundle, "panel", "style.css")));
    assert.ok(fs.existsSync(path.join(orcaBundle, "panel", "app.js")));
    assert.ok(fs.existsSync(path.join(orcaBundle, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(orcaBundle, "ui", "workbench.html")));

    const panelHtml = fs.readFileSync(path.join(orcaBundle, "panel", "index.html"), "utf8");
    assert.ok(panelHtml.includes('name="memloom-orca-panel"'));
    assert.ok(!panelHtml.includes("http://127.0.0.1"), "Orca panel must rely on host RPC instead of localhost HTTP");

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      manifestVersion?: number;
      id?: string;
      execution?: string;
      pluginApi?: number;
      main?: string;
      skills?: string;
      engines?: { orca?: string };
      contributes?: {
        panels?: Array<{ id?: string; title?: string; entry?: string; ui?: string }>;
        mcpServers?: Array<{ name?: string; command?: string; args?: string[] }>;
      };
      capabilities?: Array<{ kind?: string }>;
    };
    assert.equal(manifest.manifestVersion, 2);
    assert.equal(manifest.id, "memloom");
    assert.equal(manifest.execution, "trusted-worker");
    assert.equal(manifest.pluginApi, 1);
    assert.equal(manifest.main, "worker/main.mjs");
    assert.equal(manifest.skills, "skills");
    assert.equal(manifest.engines?.orca, ">=1.4.276");
    assert.equal(manifest.contributes?.panels?.[0]?.id, "studio");
    assert.equal(manifest.contributes?.panels?.[0]?.entry, "panel/index.html");
    assert.equal(manifest.contributes?.panels?.[0]?.ui, "html");
    assert.equal(manifest.contributes?.mcpServers?.[0]?.name, "memloom");
    assert.equal(manifest.capabilities?.[0]?.kind, "workspace:read");
  });

  it("handles Orca panel RPC calls, broadcasts updates on writes, and cleans up on deactivate", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-orca-worker-"));
    try {
      const vault = path.join(tmp, "vault");
      const handlers = new Map<string, (payload: unknown) => Promise<unknown> | unknown>();
      const postedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockOrca: OrcaPluginApi = {
        env: { vaultHome: vault, workspacePath: tmp },
        panels: {
          handle(method, handler) {
            handlers.set(method, handler);
            return () => handlers.delete(method);
          },
          post(event, payload) {
            postedEvents.push({ event, payload });
          },
        },
        host: {
          async call(method) {
            if (method === "workspace.readContext") {
              return { branch: "feat/orca-plugin", activeWorktree: tmp };
            }
            return null;
          },
        },
      };

      const runtime = createOrcaBridgeRuntime(mockOrca);
      try {
        assert.ok(handlers.has("memloom.tool"));
        assert.ok(handlers.has("memloom.context"));

        const toolHandler = handlers.get("memloom.tool")!;
        const missingNameRes = (await toolHandler({})) as { ok?: boolean; error?: string };
        assert.equal(missingNameRes.ok, false);
        assert.ok(String(missingNameRes.error).includes("Missing Memloom tool name"));

        const rememberRes = (await toolHandler({
          name: "memloom_remember",
          arguments: { content: "Orca sidebar uses trusted-worker RPC bridge", project: "orca-test" },
        })) as { ok?: boolean };
        assert.equal(rememberRes.ok, true);
        assert.ok(
          postedEvents.some((e) => e.event === "memloom.update"),
          "Write tool call should broadcast memloom.update to Orca panel",
        );

        const dashRes = (await toolHandler({
          name: "memloom_app_dashboard",
          arguments: { project: "orca-test", forceFresh: true },
        })) as { ok?: boolean; structuredContent?: { status?: { runtimeMemories?: number } } };
        assert.equal(dashRes.ok, true);
        assert.ok((dashRes.structuredContent?.status?.runtimeMemories ?? 0) >= 1);

        const ctxHandler = handlers.get("memloom.context")!;
        const ctx = (await ctxHandler({})) as { workspacePath?: string; branch?: string };
        assert.equal(ctx.workspacePath, tmp);
        assert.equal(ctx.branch, "feat/orca-plugin");
      } finally {
        await runtime.dispose();
      }
      assert.equal(handlers.size, 0);

      // Verify standard Orca module activate / deactivate lifecycle
      await activateOrcaWorker(mockOrca);
      assert.ok(handlers.has("memloom.tool"));
      await deactivateOrcaWorker();
      assert.equal(handlers.size, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("recognizes Orca native UI host, installs/uninstalls plugin via lifecycle & connector, and passes doctor", async () => {
    assert.equal(getAgentCapability("orca").uiMode, "orca-panel");
    assert.equal(getAgentCapability("orca").pluginKind, "orca-plugin");
    assert.equal(getAgentCapability("orca").nativePanelSupported, true);

    const hostUi = detectHostUiSupport({ clientInfo: { name: "orca-desktop", version: "1.4.280" } });
    assert.equal(hostUi.supportsEmbeddedUi, true);
    assert.equal(hostUi.reason, "known-embedded-host");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-orca-install-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".orca"), { recursive: true });

      const installRes = installPlatformPlugin("orca", { homeDir: home, vaultHome: vault });
      assert.equal(installRes.installed, true);
      assert.equal(installRes.agentId, "orca");
      assert.equal(installRes.agentConnected, true);
      assert.ok(installRes.pluginDir.endsWith(path.join(".orca", "plugins", "memloom")));

      const installedManifest = JSON.parse(
        fs.readFileSync(path.join(installRes.pluginDir, "orca-plugin.json"), "utf8"),
      ) as {
        contributes?: { mcpServers?: Array<{ name?: string; command?: string; args?: string[] }> };
      };
      const serverEntry = installedManifest.contributes?.mcpServers?.find((s) => s.name === "memloom");
      // The installer pins a *stable* Node binary: embedded IDE/agent runtimes
      // (e.g. ~/.workbuddy-ai/binaries/node/...) are rewritten to a PATH node so
      // the connector keeps working after a host update.
      assert.equal(serverEntry?.command, resolveStableNodeBinary(process.execPath));
      assert.ok(serverEntry?.args?.[0]?.endsWith("memloom-mcp.mjs"));

      const detected = detectInstalledAgents(home).find((a) => a.id === "orca");
      assert.equal(detected?.detected, true);
      assert.equal(detected?.installed, true);

      const checks = doctorAgents({ homeDir: home, vaultHome: vault });
      const orcaCheck = checks.find((c) => c.agentId === "orca");
      assert.equal(orcaCheck?.connected, true);
      assert.equal(orcaCheck?.healthy, true);
      assert.equal(orcaCheck?.uiMode, "orca-panel");
      assert.equal(orcaCheck?.pluginKind, "orca-plugin");
      assert.equal(orcaCheck?.nativePanelSupported, true);

      const pluginsList = inspectAllPlugins(home);
      const orcaPlug = pluginsList.find((p) => p.id === "orca");
      assert.equal(orcaPlug?.installed, true);
      assert.equal(orcaPlug?.uiMode, "orca-panel");

      const engine = new MemloomEngine(vault);
      const dispatcher = createMemloomDispatcher({
        engine,
        getHostUiContext: () => ({ clientInfo: { name: "orca", version: "1.4.280" } }),
      });
      const wbRes = await dispatcher.callTool("memloom_open_workbench", { tab: "spaces" });
      const studioMeta = wbRes.structuredContent?.studio as { mode?: string; hostReason?: string };
      assert.equal(studioMeta.mode, "embedded");
      assert.equal(studioMeta.hostReason, "known-embedded-host");
      engine.queue.stop();

      const uninst = uninstallPlatformPlugin("orca", { homeDir: home, vaultHome: vault });
      assert.equal(uninst.wasInstalled, true);
      assert.equal(uninst.agentDisconnected, true);
      assert.equal(uninst.memoryPreserved, true);
      assert.equal(fs.existsSync(installRes.pluginDir), false);

      // Also verify direct configureAgent("orca", "connect" / "disconnect")
      const directConn = configureAgent("orca", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(directConn.ok, true);
      assert.ok(fs.existsSync(path.join(home, ".orca", "plugins", "memloom", "orca-plugin.json")));
      const directDisc = configureAgent("orca", "disconnect", { homeDir: home, vaultHome: vault });
      assert.equal(directDisc.ok, true);
      assert.equal(fs.existsSync(path.join(home, ".orca", "plugins", "memloom")), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

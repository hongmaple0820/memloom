import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  createMemloomDispatcher,
  detectHostUiSupport,
  doctorAgents,
  ensureStudioServer,
  getAgentCapability,
  getStudioSessionPath,
  MemloomEngine,
  probeStudioSession,
} from "../src/index.js";

describe("Memloom v5.1: Multi-Agent Studio Fallback, Detached Singleton & ZCode Plugin", () => {
  it("classifies MCP Apps hosts vs CLI/DSH hosts accurately", () => {
    assert.equal(detectHostUiSupport({ workbenchResourceRead: true }).supportsEmbeddedUi, true);
    assert.equal(
      detectHostUiSupport({
        clientCapabilities: { extensions: { "io.modelcontextprotocol/ui": {} } },
        clientInfo: { name: "custom-host", version: "1.0" },
      }).supportsEmbeddedUi,
      true,
    );
    assert.equal(detectHostUiSupport({ clientInfo: { name: "Antigravity" } }).supportsEmbeddedUi, true);
    assert.equal(detectHostUiSupport({ clientInfo: { name: "zcode-desktop" } }).supportsEmbeddedUi, true);
    assert.equal(detectHostUiSupport({ clientInfo: { name: "claude-desktop" } }).supportsEmbeddedUi, true);

    for (const host of [
      "claude-code",
      "dsh-mcp-client",
      "deepseek-harness",
      "codex-cli",
      "opencode",
      "cursor",
      "trae",
      "gemini-cli",
      "",
    ]) {
      const res = detectHostUiSupport({ clientInfo: { name: host } });
      assert.equal(res.supportsEmbeddedUi, false, `Host '${host}' should use browser Studio fallback`);
      assert.equal(res.reason, "browser-fallback");
    }
  });

  it("launches singleton Web Studio for non-UI hosts, reuses across calls, deep-links tabs, and auto-closes on idle", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v51-studio-"));
    const prevNoBrowser = process.env.MEMLOOM_NO_BROWSER;
    process.env.MEMLOOM_NO_BROWSER = "1";
    let closeFn: (() => Promise<void>) | undefined;

    try {
      const vault = path.join(tmp, "vault");
      const first = await ensureStudioServer({
        vaultHome: vault,
        inProcess: true,
        openBrowser: false,
        tab: "skills",
        idleTimeoutMs: 15_000,
      });
      closeFn = first.closeInProcess;

      assert.equal(first.mode, "browser");
      assert.equal(first.reused, false);
      assert.equal(first.browserOpened, false);
      assert.ok(first.targetUrl.endsWith("#skills"), `Expected #skills hash in ${first.targetUrl}`);
      assert.ok(fs.existsSync(getStudioSessionPath(vault)), "studio-session.json must be created");
      assert.equal(await probeStudioSession(first), true);

      // Simulate a DSH/Claude-Code MCP host invoking memloom_open_workbench
      const engine = new MemloomEngine(vault);
      const dispatcher = createMemloomDispatcher({
        engine,
        getHostUiContext: () => ({ clientInfo: { name: "dsh-mcp-client", version: "0.2.2" } }),
      });
      const res = await dispatcher.callTool("memloom_open_workbench", { tab: "composition", openBrowser: false });
      const studio = res.structuredContent?.studio as {
        mode?: string;
        port?: number;
        pid?: number;
        reused?: boolean;
        targetUrl?: string;
      };
      assert.equal(studio.mode, "browser");
      assert.equal(studio.reused, true);
      assert.equal(studio.port, first.port);
      assert.equal(studio.pid, first.pid);
      assert.ok(String(studio.targetUrl).endsWith("#composition"));
      assert.ok(res.content[0]?.text.includes(String(studio.targetUrl)));
      engine.queue.stop();

      // Close reused server cleanly before verifying idle auto-shutdown in isolation
      if (closeFn) {
        await closeFn();
        closeFn = undefined;
      }
      const sessionPath = getStudioSessionPath(vault);
      assert.equal(fs.existsSync(sessionPath), false);

      // Start an isolated short-idle instance without heavy synchronous workload interference
      const idleSrv = await ensureStudioServer({
        vaultHome: vault,
        inProcess: true,
        openBrowser: false,
        tab: "skills",
        idleTimeoutMs: 600,
      });
      closeFn = idleSrv.closeInProcess;
      assert.equal(idleSrv.reused, false);
      assert.ok(fs.existsSync(sessionPath), "studio-session.json must be created for idle test");

      // Wait until background idle timer removes studio-session.json (do not probe before file removal to avoid refreshing lastActivityMs)
      const deadline = Date.now() + 5000;
      let closedByIdle = false;
      while (Date.now() < deadline) {
        if (!fs.existsSync(sessionPath) && !(await probeStudioSession(idleSrv, 400))) {
          closedByIdle = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.equal(closedByIdle, true, "Studio server should auto-close after idleTimeoutMs");
      assert.equal(await probeStudioSession(idleSrv, 400), false);
      assert.equal(fs.existsSync(sessionPath), false);
      closeFn = undefined;
    } finally {
      if (closeFn) await closeFn().catch(() => undefined);
      if (prevNoBrowser === undefined) delete process.env.MEMLOOM_NO_BROWSER;
      else process.env.MEMLOOM_NO_BROWSER = prevNoBrowser;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("packages self-contained ZCode UI plugin, installs it via configureAgent, and exposes capability flags", () => {
    const zcodeBundle = path.resolve("dist/zcode-plugin");
    const manifestPath = path.join(zcodeBundle, ".zcode-plugin", "plugin.json");
    assert.ok(fs.existsSync(manifestPath), "dist/zcode-plugin/.zcode-plugin/plugin.json must exist after npm run build");
    assert.ok(fs.existsSync(path.join(zcodeBundle, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(zcodeBundle, "ui", "workbench.html")));

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      mcpServers?: { memloom?: { command?: string; args?: string[] } };
      ui?: { surfaces?: { workbench?: { resourceUri?: string; server?: string } } };
    };
    assert.equal(manifest.mcpServers?.memloom?.command, "node");
    assert.equal(manifest.ui?.surfaces?.workbench?.server, "memloom");
    assert.equal(manifest.ui?.surfaces?.workbench?.resourceUri, "ui://memloom/workbench.html");

    assert.equal(getAgentCapability("antigravity").nativePanelSupported, true);
    assert.equal(getAgentCapability("zcode").pluginKind, "zcode-plugin");
    assert.equal(getAgentCapability("deepseek-harness").uiMode, "cordis-panel");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v51-zcode-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(home, ".dsh", "profiles", "desktop"), { recursive: true });

      const conn = configureAgent("zcode", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(conn.ok, true);
      assert.ok(fs.existsSync(path.join(home, ".zcode", "mcp.json")));
      assert.ok(fs.existsSync(path.join(home, ".zcode", "plugins", "memloom", ".zcode-plugin", "plugin.json")));
      const agentsMd = fs.readFileSync(path.join(home, ".zcode", "AGENTS.md"), "utf8");
      assert.ok(agentsMd.includes("memloom_open_workbench"));

      const checks = doctorAgents({ homeDir: home, vaultHome: vault });
      const zcodeCheck = checks.find((c) => c.agentId === "zcode");
      const dshCheck = checks.find((c) => c.agentId === "deepseek-harness");
      assert.equal(zcodeCheck?.nativePanelSupported, true);
      assert.equal(zcodeCheck?.uiMode, "mcp-apps");
      assert.equal(dshCheck?.nativePanelSupported, true);
      assert.equal(dshCheck?.uiMode, "cordis-panel");

      configureAgent("zcode", "disconnect", { homeDir: home, vaultHome: vault });
      assert.equal(fs.existsSync(path.join(home, ".zcode", "plugins", "memloom")), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("spawns detached Web Studio daemon when invoked via bundled memloom-mcp.mjs from non-UI MCP client", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v51-mcp-"));
    let spawnedPid: number | undefined;
    try {
      const vault = path.join(tmp, "vault");
      const mcpBin = path.resolve("dist/plugin-bundle/bin/memloom-mcp.mjs");
      const rpc = [
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "claude-code", version: "2.0" } },
        }),
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "memloom_open_workbench", arguments: { tab: "skills", openBrowser: false } },
        }),
      ].join("\n") + "\n";

      const proc = spawnSync(process.execPath, [mcpBin], {
        cwd: path.resolve("dist/plugin-bundle"),
        input: rpc,
        env: { ...process.env, MEMLOOM_HOME: vault, MEMLOOM_NO_BROWSER: "1", MEMLOOM_DISABLE_AUTO_SYNC: "1" },
        encoding: "utf8",
        timeout: 12000,
      });

      assert.equal(proc.status, 0, `Bundled MCP fallback failed: ${proc.stderr}`);
      const msgs = proc.stdout
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { id?: number; result?: { structuredContent?: Record<string, unknown> } });

      const studio = msgs.find((m) => m.id === 2)?.result?.structuredContent?.studio as
        | { mode?: string; pid?: number; port?: number; targetUrl?: string; token?: string; authenticatedUrl?: string }
        | undefined;
      assert.equal(studio?.mode, "browser");
      assert.ok(typeof studio?.pid === "number" && studio.pid > 0);
      assert.ok(String(studio?.targetUrl).endsWith("#skills"));
      spawnedPid = studio?.pid;

      // Verify the detached daemon outlived the MCP stdio process
      const resp = await fetch(`http://127.0.0.1:${studio!.port}/api/health`, {
        headers: { "X-Memloom-Token": new URL(String(studio!.authenticatedUrl)).searchParams.get("token") || "" },
      });
      assert.equal(resp.status, 200);
    } finally {
      if (spawnedPid) {
        try {
          process.kill(spawnedPid, "SIGTERM");
        } catch {
          // already exited
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

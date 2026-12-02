import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  createDshBridgeMessageHandler,
  doctorAgents,
  DSH_MEMLOOM_CHANNEL,
  formatSessionStartResponse,
  getAgentCapability,
  MemloomEngine,
  probeStudioSession,
  registerDshMemloomRpc,
  type DshClientConnectionHandle,
  type DshHostConnectionHandle,
  type DshHostRpcHandler,
} from "../src/index.js";

describe("Memloom v5.2: 6-Platform Plugin Bundles, WorkBuddy/CodeBuddy Hooks & DSH Cordis Shell", () => {
  it("builds all 6 self-contained plugin bundles including DSH Cordis bridge", () => {
    // 1. Claude Code
    const claudeDir = path.resolve("dist/claude-plugin");
    assert.ok(fs.existsSync(path.join(claudeDir, ".claude-plugin", "plugin.json")));
    assert.ok(fs.existsSync(path.join(claudeDir, ".mcp.json")));
    assert.ok(fs.existsSync(path.join(claudeDir, "hooks", "hooks.json")));
    assert.ok(fs.existsSync(path.join(claudeDir, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(claudeDir, "bin", "memloom-hook.mjs")));
    const claudeHooks = fs.readFileSync(path.join(claudeDir, "hooks", "hooks.json"), "utf8");
    assert.ok(claudeHooks.includes("${CLAUDE_PLUGIN_ROOT}"));

    // 2. Codex
    const codexDir = path.resolve("dist/codex-plugin");
    assert.ok(fs.existsSync(path.join(codexDir, "plugin.json")));
    assert.ok(fs.existsSync(path.join(codexDir, ".codex-plugin", "plugin.json")));
    assert.ok(fs.existsSync(path.join(codexDir, "mcp.json")));
    const codexManifest = JSON.parse(fs.readFileSync(path.join(codexDir, "plugin.json"), "utf8")) as {
      extensions?: Record<string, unknown>;
    };
    assert.ok(Boolean(codexManifest.extensions?.["com.openai"]));

    // 3. CodeBuddy / WorkBuddy
    const buddyDir = path.resolve("dist/codebuddy-plugin");
    assert.ok(fs.existsSync(path.join(buddyDir, ".codebuddy-plugin", "plugin.json")));
    assert.ok(fs.existsSync(path.join(buddyDir, ".mcp.json")));
    assert.ok(fs.existsSync(path.join(buddyDir, "hooks", "hooks.json")));
    assert.ok(fs.readFileSync(path.join(buddyDir, "hooks", "hooks.json"), "utf8").includes("--agent codebuddy"));

    // 4. DSH Thin Cordis Shell (dsh-memloom-bridge)
    const dshDir = path.resolve("dist/dsh-plugin");
    assert.ok(fs.existsSync(path.join(dshDir, "package.json")));
    assert.ok(fs.existsSync(path.join(dshDir, "cordis.patch.yml")));
    assert.ok(fs.existsSync(path.join(dshDir, "lib", "index.js")));
    assert.ok(fs.existsSync(path.join(dshDir, "lib", "client.js")));
    assert.ok(fs.existsSync(path.join(dshDir, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(dshDir, "ui", "workbench.html")));
    const dshPkg = JSON.parse(fs.readFileSync(path.join(dshDir, "package.json"), "utf8")) as {
      name?: string;
      exports?: Record<string, string>;
      dsh?: { client?: { inject?: string[] } };
    };
    assert.equal(dshPkg.name, "dsh-memloom-bridge");
    assert.equal(dshPkg.exports?.["."], "./lib/index.js");
    assert.equal(dshPkg.exports?.["./client"], "./lib/client.js");
    assert.ok(dshPkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-sidebar"));
  });

  it("connects CodeBuddy and WorkBuddy hooks non-destructively and exposes agent capability profiles", () => {
    const cbResp = formatSessionStartResponse("codebuddy", "# CodeBuddy Memory");
    assert.equal(
      (cbResp.hookSpecificOutput as { hookEventName?: string; additionalContext?: string })?.additionalContext,
      "# CodeBuddy Memory",
    );
    const wbResp = formatSessionStartResponse("workbuddy", "# WorkBuddy Memory");
    assert.equal(
      (wbResp.hookSpecificOutput as { hookEventName?: string; additionalContext?: string })?.additionalContext,
      "# WorkBuddy Memory",
    );

    assert.equal(getAgentCapability("claude-code").pluginKind, "claude-plugin");
    assert.equal(getAgentCapability("codex").pluginKind, "codex-plugin");
    assert.equal(getAgentCapability("workbuddy").pluginKind, "codebuddy-plugin");
    assert.equal(getAgentCapability("deepseek-harness").uiMode, "cordis-panel");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-buddy-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".codebuddy"), { recursive: true });
      fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });

      const userHook = { hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo user-buddy-hook" }] }] } };
      fs.writeFileSync(path.join(home, ".codebuddy", "settings.json"), JSON.stringify(userHook), "utf8");
      fs.writeFileSync(path.join(home, ".workbuddy", "settings.json"), JSON.stringify(userHook), "utf8");

      for (const agent of ["codebuddy", "workbuddy"] as const) {
        const res = configureAgent(agent, "connect", { homeDir: home, vaultHome: vault });
        assert.equal(res.ok, true);
        assert.equal(res.hooksConnected, true);
      }

      const checks = doctorAgents({ homeDir: home, vaultHome: vault });
      for (const agent of ["codebuddy", "workbuddy"] as const) {
        const chk = checks.find((c) => c.agentId === agent);
        assert.equal(chk?.connected, true);
        assert.equal(chk?.hooksSupported, true);
        assert.equal(chk?.hooksConnected, true);
        assert.equal(chk?.healthy, true);
      }

      for (const agent of ["codebuddy", "workbuddy"] as const) {
        configureAgent(agent, "disconnect", { homeDir: home, vaultHome: vault });
      }
      assert.ok(fs.readFileSync(path.join(home, ".codebuddy", "settings.json"), "utf8").includes("user-buddy-hook"));
      assert.ok(fs.readFileSync(path.join(home, ".workbuddy", "settings.json"), "utf8").includes("user-buddy-hook"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("bridges DSH Cordis RPC host <-> client iframe postMessage cleanly and guards invalid tokens", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-dsh-rpc-"));
    const prevNoBrowser = process.env.MEMLOOM_NO_BROWSER;
    process.env.MEMLOOM_NO_BROWSER = "1";
    let studioPid: number | undefined;

    try {
      const vault = path.join(tmp, "vault");
      new MemloomEngine(vault).queue.stop();

      const handlers = new Map<string, DshHostRpcHandler>();
      const hostConn: DshHostConnectionHandle = {
        rpc: {
          handle(channel, handler) {
            handlers.set(channel, handler);
            return () => handlers.delete(channel);
          },
        },
      };
      const clientConn: DshClientConnectionHandle = {
        rpc: {
          async call(channel, endpoint, payload, signal) {
            const h = handlers.get(channel);
            if (!h) return { ok: false, error: { code: "not-found", message: `No handler for ${channel}` } };
            return h(endpoint, payload, signal);
          },
        },
      };

      const reg = registerDshMemloomRpc(hostConn, { vaultHome: vault });
      try {
        const htmlRes = await clientConn.rpc.call(DSH_MEMLOOM_CHANNEL, "html", {});
        assert.equal(htmlRes.ok, true);
        const htmlVal = (htmlRes as { ok: true; value: { html: string; token: string } }).value;
        assert.equal(htmlVal.token, reg.token);
        assert.ok(htmlVal.html.includes('name="memloom-dsh-bridge" content="1"'));
        assert.ok(htmlVal.html.includes(`name="memloom-dsh-token" content="${reg.token}"`));

        const replies: Array<Record<string, unknown>> = [];
        const onMsg = createDshBridgeMessageHandler(clientConn, reg.token, (m) => replies.push(m));

        // Forged token must be ignored cleanly
        await onMsg({
          type: "memloom-dsh-rpc",
          id: "bad-1",
          token: "wrong-token",
          name: "memloom_status",
        });
        assert.equal(replies.length, 0);

        // Valid token proxies to MemloomToolDispatcher (using real Studio dashboard call)
        await onMsg({
          type: "memloom-dsh-rpc",
          id: "ok-1",
          token: reg.token,
          name: "memloom_app_dashboard",
          arguments: {},
        });
        assert.equal(replies.length, 1);
        assert.equal(replies[0].type, "memloom-dsh-rpc-res");
        assert.equal(replies[0].id, "ok-1");
        assert.equal(replies[0].ok, true);
        assert.ok(replies[0].structuredContent && typeof replies[0].structuredContent === "object");

        // open-browser fallback inside DSH RPC starts/reuses local Web Studio
        const openRes = await clientConn.rpc.call(DSH_MEMLOOM_CHANNEL, "open-browser", {
          tab: "skills",
          openBrowser: false,
        });
        assert.equal(openRes.ok, true);
        const openVal = (openRes as {
          ok: true;
          value: { targetUrl: string; pid: number; port: number };
        }).value;
        studioPid = openVal.pid;
        assert.ok(openVal.targetUrl.endsWith("#skills"));
        const live = await probeStudioSession(
          {
            pid: openVal.pid,
            port: openVal.port,
            url: `http://127.0.0.1:${openVal.port}`,
            authenticatedUrl: openVal.targetUrl,
            token: new URL(openVal.targetUrl).searchParams.get("token") || "",
            vaultHome: vault,
            startedAt: new Date().toISOString(),
          },
          1000,
        );
        assert.equal(live, true);
      } finally {
        reg.dispose();
      }
    } finally {
      if (studioPid) {
        try {
          process.kill(studioPid, "SIGTERM");
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (prevNoBrowser === undefined) delete process.env.MEMLOOM_NO_BROWSER;
      else process.env.MEMLOOM_NO_BROWSER = prevNoBrowser;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("installs DSH Cordis shell and Claude Code plugin bundles via `memloom install-plugin` CLI", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-cli-install-"));
    try {
      const cliJs = path.resolve("dist/cli.js");
      const dshDest = path.join(tmp, "dsh-bridge");
      const claudeDest = path.join(tmp, "claude-plugin");

      const r1 = spawnSync(process.execPath, [cliJs, "install-plugin", "dsh", "--target", dshDest], {
        encoding: "utf8",
        timeout: 8000,
      });
      assert.equal(r1.status, 0, r1.stderr);
      assert.ok(fs.existsSync(path.join(dshDest, "cordis.patch.yml")));
      assert.ok(fs.existsSync(path.join(dshDest, "lib", "client.js")));

      const r2 = spawnSync(process.execPath, [cliJs, "install-plugin", "claude-code", "--target", claudeDest], {
        encoding: "utf8",
        timeout: 8000,
      });
      assert.equal(r2.status, 0, r2.stderr);
      assert.ok(fs.existsSync(path.join(claudeDest, ".claude-plugin", "plugin.json")));
      assert.ok(fs.existsSync(path.join(claudeDest, "hooks", "hooks.json")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

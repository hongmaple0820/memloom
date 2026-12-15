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
  registerDshMemloomTools,
  type DshClientConnectionHandle,
  type DshHostConnectionHandle,
  type DshHostContext,
  type DshHostRpcHandler,
  type DshToolDefinition,
} from "../src/index.js";
import { apply as applyDshMemloomHost, inject as dshHostInject } from "../src/dsh-bridge/host.js";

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

    // 4. DSH Cordis Bundle (@hongmaple0820/dsh-memloom)
    const dshDir = path.resolve("dist/dsh-plugin");
    assert.ok(fs.existsSync(path.join(dshDir, "package.json")));
    assert.ok(fs.existsSync(path.join(dshDir, "cordis.patch.yml")));
    assert.ok(fs.existsSync(path.join(dshDir, "lib", "index.js")));
    assert.ok(fs.existsSync(path.join(dshDir, "lib", "client.js")));
    assert.ok(fs.existsSync(path.join(dshDir, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(dshDir, "ui", "workbench.html")));
    const dshPkg = JSON.parse(fs.readFileSync(path.join(dshDir, "package.json"), "utf8")) as {
      name?: string;
      publishConfig?: { access?: string };
      engines?: { dsh?: string };
      exports?: Record<string, string>;
      dsh?: { bundle?: { patch?: string }; client?: { inject?: string[] } };
    };
    assert.equal(dshPkg.name, "@hongmaple0820/dsh-memloom");
    assert.equal(dshPkg.publishConfig?.access, "public");
    assert.equal(dshPkg.engines?.dsh, ">=0.2.0-rc.2");
    assert.equal(dshPkg.dsh?.bundle?.patch, "./cordis.patch.yml");
    assert.equal(dshPkg.exports?.["."], "./lib/index.js");
    assert.equal(dshPkg.exports?.["./client"], "./lib/client.js");
    assert.ok(dshPkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-sidebar"));
    const dshPatch = fs.readFileSync(path.join(dshDir, "cordis.patch.yml"), "utf8");
    assert.ok(dshPatch.includes("@hongmaple0820/dsh-memloom"));
    const dshClientJs = fs.readFileSync(path.join(dshDir, "lib", "client.js"), "utf8");
    assert.ok(dshClientJs.includes("window.__ModuleLoader__.load("));
    assert.ok(dshClientJs.includes('"@hongmaple0820/dsh-memloom"'));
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
      const isolatedEnv = { ...process.env, HOME: tmp, USERPROFILE: tmp };

      const r1 = spawnSync(
        process.execPath,
        [cliJs, "install-plugin", "dsh", "--home-dir", tmp, "--target", dshDest],
        {
          encoding: "utf8",
          env: isolatedEnv,
          timeout: 8000,
        },
      );
      assert.equal(r1.status, 0, r1.stderr);
      assert.ok(fs.existsSync(path.join(dshDest, "cordis.patch.yml")));
      assert.ok(fs.existsSync(path.join(dshDest, "lib", "client.js")));

      const r2 = spawnSync(
        process.execPath,
        [cliJs, "install-plugin", "claude-code", "--home-dir", tmp, "--target", claudeDest],
        {
          encoding: "utf8",
          env: isolatedEnv,
          timeout: 8000,
        },
      );
      assert.equal(r2.status, 0, r2.stderr);
      assert.ok(fs.existsSync(path.join(claudeDest, ".claude-plugin", "plugin.json")));
      assert.ok(fs.existsSync(path.join(claudeDest, "hooks", "hooks.json")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("registers native DSH Cordis tools backed by the shared Memloom vault", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-dsh-tools-"));
    try {
      const vault = path.join(tmp, "vault");
      const toolsMap = new Map<string, DshToolDefinition>();
      const reg = registerDshMemloomTools(
        {
          register(tool) {
            toolsMap.set(tool.name, tool);
            return () => toolsMap.delete(tool.name);
          },
        },
        { vaultHome: vault },
      );
      try {
        assert.ok(reg.registered.includes("memloom_remember"));
        assert.ok(reg.registered.includes("memloom_search"));
        assert.ok(reg.registered.includes("memloom_status"));

        const rememberTool = toolsMap.get("memloom_remember");
        const searchTool = toolsMap.get("memloom_search");
        assert.ok(rememberTool && searchTool);

        const wrote = await rememberTool.execute({
          content: "DSH native tools share the exact same Memloom vault with all other agents.",
          tier: "L1",
          kind: "decision",
        });
        assert.ok(wrote.length > 0);

        const found = await searchTool.execute({ query: "DSH native tools", limit: 5 });
        assert.ok(found.includes("DSH native tools"));
      } finally {
        reg.dispose();
      }
      assert.equal(toolsMap.size, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("injects [connection, webServer] with extend() and returns DSH-compliant error.details on RPC errors", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v52-dsh-webserver-"));
    try {
      const vault = path.join(tmp, "vault");
      assert.deepEqual(dshHostInject, []);

      const injectedDeps: string[][] = [];
      const registeredRoutes = new Map<string, DshHostRpcHandler>();
      const registeredTools = new Map<string, DshToolDefinition>();
      const disposers: Array<() => void> = [];
      const mockWebServer = { register: () => () => {} };
      let extendedWithWebServer = false;

      const makeConnectionFor = (hasWebServer: boolean): DshHostConnectionHandle => ({
        rpc: {
          handle(channel, handler) {
            if (!hasWebServer) {
              throw new Error("connection: RPC channels require a WebServer");
            }
            registeredRoutes.set(channel, handler);
            return () => registeredRoutes.delete(channel);
          },
        },
      });

      const rootCtx: DshHostContext = {
        // Simulate Cordis where ctx.connection may already be readable before webServer is ready
        connection: makeConnectionFor(false),
        tools: {
          register(tool) {
            registeredTools.set(tool.name, tool);
            return () => registeredTools.delete(tool.name);
          },
        },
        inject(deps, cb) {
          injectedDeps.push(deps);
          if (deps.includes("connection") && deps.includes("webServer")) {
            const webCtx: DshHostContext = {
              connection: makeConnectionFor(false),
              webServer: mockWebServer,
              get(key) {
                return key === "webServer" ? mockWebServer : undefined;
              },
              extend(props) {
                if (props.webServer === mockWebServer) {
                  extendedWithWebServer = true;
                }
                return {
                  ...webCtx,
                  connection: makeConnectionFor(props.webServer === mockWebServer),
                };
              },
              on(ev, fn) {
                if (ev === "dispose") disposers.push(fn);
              },
            };
            cb(webCtx);
          } else if (deps.includes("tools")) {
            cb({
              tools: rootCtx.tools,
              on(ev, fn) {
                if (ev === "dispose") disposers.push(fn);
              },
            });
          }
        },
        on(ev, fn) {
          if (ev === "dispose") disposers.push(fn);
        },
      };

      applyDshMemloomHost(rootCtx, { vaultHome: vault });

      assert.ok(
        injectedDeps.some((d) => d.includes("connection") && d.includes("webServer")),
        `Expected ctx.inject(['connection', 'webServer']), got: ${JSON.stringify(injectedDeps)}`,
      );
      assert.equal(extendedWithWebServer, true);
      assert.ok(registeredRoutes.has(DSH_MEMLOOM_CHANNEL));
      assert.ok(registeredTools.has("memloom_status"));

      const handler = registeredRoutes.get(DSH_MEMLOOM_CHANNEL)!;
      const htmlRes = await handler("html", {});
      assert.equal(htmlRes.ok, true);

      // Verify DSH parseConnectionResponse contract: error.details MUST be a plain object
      const badReq = await handler("tool", {});
      assert.equal(badReq.ok, false);
      if (!badReq.ok) {
        assert.equal(badReq.error.code, "bad-request");
        assert.equal(typeof badReq.error.details, "object");
        assert.ok(badReq.error.details !== null && !Array.isArray(badReq.error.details));
      }

      const notFound = await handler("unknown-endpoint", {});
      assert.equal(notFound.ok, false);
      if (!notFound.ok) {
        assert.equal(notFound.error.code, "not-found");
        assert.equal(typeof notFound.error.details, "object");
        assert.ok(notFound.error.details !== null && !Array.isArray(notFound.error.details));
      }

      for (const stop of disposers) stop();
      assert.equal(registeredRoutes.size, 0);
      assert.equal(registeredTools.size, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

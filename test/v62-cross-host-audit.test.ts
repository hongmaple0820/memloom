import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildDashboardPayload,
  configureAgent,
  createMemloomDispatcher,
  createOrcaBridgeRuntime,
  installPlatformPlugin,
  MemloomEngine,
  normalizeSourceAgent,
  registerDshMemloomRpc,
  registerDshMemloomTools,
} from "../src/index.js";
import type { DshToolsService, HostConnectionHandle } from "../src/dsh-bridge/dsh-types.js";
import type { OrcaPluginApi } from "../src/orca-bridge/worker.js";
import { MESSAGES } from "../ui/i18n.js";

describe("v6.2 Cross-Host Audit Trail, Source Attribution & APP_ONLY Tool Filtering", () => {
  it("normalizes host aliases across Claude Code, Antigravity, DSH, Orca, and Studio", () => {
    assert.equal(normalizeSourceAgent("Claude Code"), "claude-code");
    assert.equal(normalizeSourceAgent("claude-code"), "claude-code");
    assert.equal(normalizeSourceAgent("Google Antigravity"), "antigravity");
    assert.equal(normalizeSourceAgent("agy"), "antigravity");
    assert.equal(normalizeSourceAgent("DSH"), "deepseek-harness");
    assert.equal(normalizeSourceAgent("dsh-memloom"), "deepseek-harness");
    assert.equal(normalizeSourceAgent("stablyai/orca"), "orca");
    assert.equal(normalizeSourceAgent("memloom-studio"), "studio");
    assert.equal(normalizeSourceAgent(""), undefined);
  });

  it("hides APP_ONLY_META tools for non-MCP-Apps hosts (e.g. Claude Code) and preserves them for embedded hosts", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v62-tools-"));
    try {
      const claudeDispatcher = createMemloomDispatcher({
        vaultHome: tmp,
        getHostUiContext: () => ({ clientInfo: { name: "claude-code", version: "2.1.0" } }),
      });
      const claudeTools = claudeDispatcher.listTools();
      assert.ok(claudeTools.some((t) => t.name === "memloom_open_workbench"));
      assert.ok(claudeTools.some((t) => t.name === "memloom_remember"));
      assert.equal(
        claudeTools.some((t) => t.name === "memloom_app_dashboard"),
        false,
        "APP_ONLY tools must be hidden from non-MCP-Apps hosts like Claude Code",
      );

      const agyDispatcher = createMemloomDispatcher({
        vaultHome: tmp,
        getHostUiContext: () => ({ clientInfo: { name: "antigravity", version: "1.0.0" } }),
      });
      const agyTools = agyDispatcher.listTools();
      assert.ok(
        agyTools.some((t) => t.name === "memloom_app_dashboard"),
        "Embedded MCP-Apps hosts should retain APP_ONLY tools",
      );

      claudeDispatcher.getEngine().queue.stop();
      agyDispatcher.getEngine().queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("records cross-host audit receipts across Claude Code, Antigravity, DSH (native & rpc), and Orca and aggregates auditStats", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v62-audit-"));
    const vaultHome = path.join(tmp, "vault");
    try {
      // 1. Claude Code via MCP clientInfo
      const claudeDisp = createMemloomDispatcher({
        vaultHome,
        defaultChannel: "mcp",
        getHostUiContext: () => ({ clientInfo: { name: "claude-code", version: "2.0" } }),
      });
      await claudeDisp.callTool("memloom_remember", {
        content: "Claude Code prefers concise diffs and strict TypeScript gates.",
        project: "memloom",
      });
      await claudeDisp.callTool("memloom_search", {
        query: "strict TypeScript gates",
        project: "memloom",
      });

      // 2. Antigravity via MCP clientInfo
      const agyDisp = createMemloomDispatcher({
        vaultHome,
        defaultChannel: "mcp",
        getHostUiContext: () => ({ clientInfo: { name: "antigravity", version: "1.5" } }),
      });
      await agyDisp.callTool("memloom_save_doc", {
        title: "Cross-Host Architecture",
        body: "All four hosts share one vault and one audit trail.",
        project: "memloom",
      });

      // 3. DSH Native Tool + DSH RPC Bridge
      const registeredTools = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>();
      const mockDshTools: DshToolsService = {
        register(def) {
          registeredTools.set(def.name, def.execute);
          return () => registeredTools.delete(def.name);
        },
      };
      const dshToolsReg = registerDshMemloomTools(mockDshTools, { vaultHome });
      const dshTaskTool = registeredTools.get("memloom_task_upsert");
      assert.ok(dshTaskTool, "DSH native tool memloom_task_upsert should be registered");
      await dshTaskTool!({
        title: "Verify Phase 2 audit",
        project: "memloom",
        status: "in_progress",
      });

      let rpcHandler: ((endpoint: string, payload?: unknown) => Promise<unknown>) | undefined;
      const mockConn: HostConnectionHandle = {
        rpc: {
          handle(_channel, handler) {
            rpcHandler = handler;
            return () => {};
          },
        },
      };
      const dshRpcReg = registerDshMemloomRpc(mockConn, { vaultHome });
      assert.ok(rpcHandler);
      await rpcHandler!("tool", {
        name: "memloom_compile_view",
        arguments: { project: "memloom" },
      });

      // 4. Orca Worker Panel RPC
      const panelHandlers = new Map<string, (payload: unknown) => Promise<unknown> | unknown>();
      const mockOrca: OrcaPluginApi = {
        panels: {
          handle(method, handler) {
            panelHandlers.set(method, handler);
            return () => panelHandlers.delete(method);
          },
          post() {},
        },
      };
      const orcaRuntime = createOrcaBridgeRuntime(mockOrca, { vaultHome });
      const orcaToolHandler = panelHandlers.get("memloom.tool");
      assert.ok(orcaToolHandler);
      await orcaToolHandler!({
        name: "memloom_handoff_save",
        arguments: {
          title: "Orca Audit Handoff",
          project: "memloom",
          summary: "Confirmed native Orca panel calls attribute to sourceAgent=orca.",
        },
      });

      // Verify persisted facts/docs/tasks/sessions carry real sourceAgent (no hardcoded antigravity leakage)
      const verifier = new MemloomEngine(vaultHome);
      const facts = verifier.runtime.list({ spaceId: "memloom" });
      assert.ok(facts.some((f) => f.sourceAgent === "claude-code"), "Claude Code fact must keep sourceAgent=claude-code");
      const tasks = verifier.tasks.list({ project: "memloom" });
      assert.ok(tasks.some((t) => t.sourceAgent === "deepseek-harness"), "DSH task must keep sourceAgent=deepseek-harness");
      const sessions = verifier.sessions.list({ project: "memloom" });
      assert.ok(sessions.some((s) => s.sourceAgent === "orca"), "Orca handoff must keep sourceAgent=orca");

      // Verify TurnAuditStore + DashboardPayload.auditStats
      const receipts = verifier.audit.list(50);
      assert.ok(receipts.some((r) => r.sourceAgent === "claude-code" && r.channel === "mcp" && r.operation === "remember"));
      assert.ok(receipts.some((r) => r.sourceAgent === "claude-code" && r.channel === "mcp" && r.operation === "search"));
      assert.ok(receipts.some((r) => r.sourceAgent === "antigravity" && r.channel === "mcp" && r.operation === "save_doc"));
      assert.ok(
        receipts.some((r) => r.sourceAgent === "deepseek-harness" && r.channel === "dsh-native" && r.operation === "task_upsert"),
      );
      assert.ok(
        receipts.some((r) => r.sourceAgent === "deepseek-harness" && r.channel === "dsh-rpc" && r.operation === "compile_view"),
      );
      assert.ok(receipts.some((r) => r.sourceAgent === "orca" && r.channel === "orca-panel" && r.operation === "handoff_save"));

      const dashboard = buildDashboardPayload(verifier, { project: "memloom", forceFresh: true }) as {
        auditStats?: {
          totalReceipts: number;
          uniqueHosts: number;
          byHost: Array<{ sourceAgent: string; totalCalls: number; channels: string[] }>;
          byChannel: Record<string, number>;
        };
      };
      assert.ok(dashboard.auditStats);
      assert.ok(dashboard.auditStats!.uniqueHosts >= 4);
      const hostIds = new Set(dashboard.auditStats!.byHost.map((h) => h.sourceAgent));
      assert.ok(hostIds.has("claude-code"));
      assert.ok(hostIds.has("antigravity"));
      assert.ok(hostIds.has("deepseek-harness"));
      assert.ok(hostIds.has("orca"));
      assert.ok((dashboard.auditStats!.byChannel["mcp"] ?? 0) >= 3);
      assert.ok((dashboard.auditStats!.byChannel["dsh-native"] ?? 0) >= 1);
      assert.ok((dashboard.auditStats!.byChannel["dsh-rpc"] ?? 0) >= 1);
      assert.ok((dashboard.auditStats!.byChannel["orca-panel"] ?? 0) >= 1);

      // Cleanup
      await orcaRuntime.dispose();
      dshToolsReg.dispose();
      dshRpcReg.dispose();
      claudeDisp.getEngine().queue.stop();
      agyDisp.getEngine().queue.stop();
      verifier.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("injects --agent and MEMLOOM_SOURCE_AGENT when connecting Claude Code, DSH, Orca, and installing Antigravity", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v62-conn-"));
    const home = path.join(tmp, "home");
    const vault = path.join(tmp, "vault");
    try {
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(home, ".dsh", "profiles", "desktop"), { recursive: true });

      configureAgent("claude-code", "connect", { homeDir: home, vaultHome: vault, withHooks: false });
      const claudeCfg = JSON.parse(fs.readFileSync(path.join(home, ".claude.json"), "utf8")) as {
        mcpServers?: { memloom?: { args?: string[]; env?: Record<string, string> } };
      };
      assert.ok(claudeCfg.mcpServers?.memloom?.args?.includes("--agent"));
      assert.ok(claudeCfg.mcpServers?.memloom?.args?.includes("claude-code"));
      assert.equal(claudeCfg.mcpServers?.memloom?.env?.MEMLOOM_SOURCE_AGENT, "claude-code");

      configureAgent("deepseek-harness", "connect", { homeDir: home, vaultHome: vault, skipPluginCopy: true });
      const dshPatch = fs.readFileSync(path.join(home, ".dsh", "profiles", "desktop", "cordis.patch.yml"), "utf8");
      assert.ok(dshPatch.includes('"--agent"'));
      assert.ok(dshPatch.includes('"deepseek-harness"'));
      assert.ok(dshPatch.includes('MEMLOOM_SOURCE_AGENT: "deepseek-harness"'));

      const orcaRes = configureAgent("orca", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(orcaRes.ok, true);
      const orcaManifest = JSON.parse(
        fs.readFileSync(path.join(home, ".orca", "plugins", "memloom", "orca-plugin.json"), "utf8"),
      ) as {
        contributes?: { mcpServers?: Array<{ name?: string; args?: string[]; env?: Record<string, string> }> };
      };
      const orcaMcp = orcaManifest.contributes?.mcpServers?.find((s) => s.name === "memloom");
      assert.ok(orcaMcp?.args?.includes("--agent"));
      assert.ok(orcaMcp?.args?.includes("orca"));
      assert.equal(orcaMcp?.env?.MEMLOOM_SOURCE_AGENT, "orca");

      const agyRes = installPlatformPlugin("antigravity", { homeDir: home, vaultHome: vault });
      assert.equal(agyRes.installed, true);
      const agyCfg = JSON.parse(fs.readFileSync(path.join(agyRes.pluginDir, "mcp_config.json"), "utf8")) as {
        mcpServers?: { memloom?: { args?: string[]; env?: Record<string, string> } };
      };
      assert.deepEqual(agyCfg.mcpServers?.memloom?.args, ["${PLUGIN_ROOT}/bin/memloom-mcp.mjs", "--agent", "antigravity"]);
      assert.equal(agyCfg.mcpServers?.memloom?.env?.MEMLOOM_SOURCE_AGENT, "antigravity");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps Inspector audit i18n keys 1:1 aligned across zh-CN and en", () => {
    const zhKeys = Object.keys(MESSAGES["zh-CN"]).sort();
    const enKeys = Object.keys(MESSAGES.en).sort();
    assert.deepEqual(zhKeys, enKeys);
  });
});

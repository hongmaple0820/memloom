import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  createMemloomDispatcher,
  diagnoseNoiseText,
  extractByLocalRulesWithTrace,
  MemloomEngine,
  smokeTestAgentPlatform,
} from "../src/index.js";
import { runSessionStop } from "../src/hooks/runtime.js";

describe("Memloom v6.5: Live Hook/MCP Smoke Probe & Smart Gate 2.0 Noise Diagnostics", () => {
  it("diagnoses all Smart Gate 2.0 rejection reasons accurately and passes explicit overrides", () => {
    assert.equal(diagnoseNoiseText("太短").reason, "too_short");
    assert.equal(diagnoseNoiseText("NO_REPLY   ").reason, "no_reply");
    assert.equal(diagnoseNoiseText("```ts\nconst x = 1;").reason, "code_block");
    assert.equal(
      diagnoseNoiseText("| **@hongmaple0820/dsh-wxmp** | `1.2.1` | fixed |").reason,
      "markdown_table",
    );
    assert.equal(
      diagnoseNoiseText("你要是愿意，可以跟我说说你自己——我记下来，以后就记得了。").reason,
      "ai_narration",
    );
    assert.equal(
      diagnoseNoiseText("为什么每次都询问授权呢？", { role: "user", forPreferenceOrGuardrail: true }).reason,
      "interrogative_question",
    );
    assert.equal(
      diagnoseNoiseText("记住：生产发布前必须执行全量回归测试", { role: "user", forPreferenceOrGuardrail: true }).noisy,
      false,
    );
  });

  it("traces blocked candidates including assistant_preference in extractByLocalRulesWithTrace()", () => {
    const tracedAssistant = extractByLocalRulesWithTrace(
      "我以后都用 TypeScript 写新模块。偏好：| col1 | col2 | fixed |",
      "memloom",
      "claude-code",
      { role: "assistant" },
    );
    assert.equal(tracedAssistant.candidates.length, 0);
    assert.ok(tracedAssistant.blocked.some((b) => b.reason === "assistant_preference"));

    const tracedTable = extractByLocalRulesWithTrace(
      "踩坑：| **pkg** | `1.0.0` | broken in prod |",
      "memloom",
      "codex",
      { role: "user" },
    );
    assert.equal(tracedTable.candidates.length, 0);
    assert.ok(tracedTable.blocked.some((b) => b.reason === "markdown_table"));

    const tracedMixed = extractByLocalRulesWithTrace(
      "最终决定：统一采用 ESM 输出。踩坑：为什么 Windows 上总是报错？",
      "memloom",
      "codex",
      { role: "user" },
    );
    assert.equal(tracedMixed.candidates.length, 1);
    assert.ok(tracedMixed.candidates[0].content.includes("统一采用 ESM 输出"));
    assert.ok(tracedMixed.blocked.some((b) => b.reason === "interrogative_question"));
  });

  it("records consolidated noise_blocked receipt without inflating errorCount or writeCalls", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v65-audit-"));
    try {
      const vault = path.join(tmp, "vault");
      const engine = new MemloomEngine(vault);

      runSessionStop(
        "codex",
        {
          conversationId: "conv-noise-1",
          cwd: tmp,
          lastUserInput: "我发现明明设置了始终允许，偏好为什么还是询问授权呢？",
        },
        engine,
      );

      const receipts = engine.audit.list(20);
      const blockedRec = receipts.find((r) => r.operation === "noise_blocked");
      assert.ok(blockedRec, "Expected consolidated noise_blocked receipt");
      assert.ok((blockedRec.blockedCount ?? 0) >= 1);
      assert.ok(blockedRec.blockedReason?.includes("interrogative_question"));
      assert.ok(Array.isArray(blockedRec.blockedSamples) && blockedRec.blockedSamples.length >= 1);
      assert.equal(blockedRec.channel, "hook");
      assert.equal(blockedRec.sourceAgent, "codex");

      const summary = engine.audit.summarize();
      assert.ok((summary.blockedCount ?? 0) >= 1);
      assert.equal(summary.errorCount, 0);
      const codexHost = summary.byHost.find((h) => h.sourceAgent === "codex");
      assert.ok(codexHost);
      assert.equal(codexHost.writeCalls, 0);
      assert.equal(codexHost.errorCalls, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("returns blocked trace from engine.distillToInbox() and logs noise_blocked receipt", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v65-distill-"));
    try {
      const vault = path.join(tmp, "vault");
      const engine = new MemloomEngine(vault);
      const rep = await engine.distillToInbox(
        "最终决定：使用纯文件零 SQLite 存储引擎。\n踩坑：| **foo** | `1.2.0` | table noise |",
        { domain: "memloom", sourceAgent: "studio" },
      );
      assert.equal(rep.modeUsed, "rules");
      assert.equal(rep.queuedCount, 1);
      assert.equal(rep.blockedCount, 1);
      assert.equal(rep.blocked?.[0]?.reason, "markdown_table");

      const blockedRec = engine.audit.list(10).find((r) => r.operation === "noise_blocked");
      assert.ok(blockedRec);
      assert.equal(blockedRec.channel, "studio");
      assert.equal(blockedRec.blockedCount, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs real end-to-end Hook + MCP stdio smoke tests in an isolated temp home/vault", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v65-smoke-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "ws");
      fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
      fs.mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });
      fs.mkdirSync(ws, { recursive: true });
      fs.writeFileSync(path.join(home, ".codex", "config.toml"), "", "utf8");
      fs.writeFileSync(path.join(home, ".config", "opencode", "opencode.json"), "{}", "utf8");

      const engine = new MemloomEngine(vault);
      engine.runtime.add({
        content: "Smoke test durable memory fact for E2E verification",
        domain: "personal",
        spaceId: "personal",
        tier: "L0",
        kind: "preference",
        sourceAgent: "test",
      });

      const codexConn = configureAgent("codex", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(codexConn.ok, true);
      const ocConn = configureAgent("opencode", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(ocConn.ok, true);

      const codexSmoke = await smokeTestAgentPlatform("codex", {
        homeDir: home,
        vaultHome: vault,
        workspacePath: ws,
        timeoutMs: 12000,
      });
      assert.equal(codexSmoke.ok, true, `codex smoke failed: ${codexSmoke.detail}`);
      assert.equal(codexSmoke.mode, "hook+mcp");
      assert.equal(codexSmoke.hookOk, true);
      assert.equal(codexSmoke.mcpOk, true);
      assert.ok((codexSmoke.mcpToolsCount ?? 0) >= 15);
      assert.ok((codexSmoke.mcpContextChars ?? 0) > 0);

      const ocSmoke = await smokeTestAgentPlatform("opencode", {
        homeDir: home,
        vaultHome: vault,
        workspacePath: ws,
        timeoutMs: 12000,
      });
      assert.equal(ocSmoke.ok, true, `opencode smoke failed: ${ocSmoke.detail}`);
      assert.equal(ocSmoke.mode, "mcp");
      assert.equal(ocSmoke.mcpOk, true);
      assert.ok((ocSmoke.mcpToolsCount ?? 0) >= 15);

      const audit = new MemloomEngine(vault).audit.list(50);
      assert.ok(audit.some((r) => r.sourceAgent === "codex" && r.channel === "hook" && r.operation === "compile_view"));
      assert.ok(audit.some((r) => r.sourceAgent === "codex" && r.channel === "mcp" && r.operation === "compile_view"));
      assert.ok(audit.some((r) => r.sourceAgent === "opencode" && r.channel === "mcp" && r.operation === "compile_view"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("exposes connect-all, repair-all, probe, and smoke in memloom_app_agent_action schema", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v65-schema-"));
    try {
      const dispatcher = createMemloomDispatcher({ vaultHome: path.join(tmp, "vault") });
      const tool = dispatcher.listTools().find((t) => t.name === "memloom_app_agent_action");
      assert.ok(tool);
      const props = (tool.inputSchema as { properties?: { op?: { enum?: string[] }; mode?: { enum?: string[] } } }).properties;
      const opEnum = props?.op?.enum ?? [];
      for (const expected of ["connect-all", "repair-all", "probe", "smoke"]) {
        assert.ok(opEnum.includes(expected), `Missing op enum value: ${expected}`);
      }
      assert.deepEqual(props?.mode?.enum, ["auto", "hook", "mcp"]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

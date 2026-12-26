import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createMemloomDispatcher,
  createMemloomPlugin,
  DiagnosticsLog,
  MemloomEngine,
  normalizeCrossOsPath,
  normalizeProjectKey,
} from "../src/index.js";

describe("Memloom v7.6 Batch 2 (P1): Cross-OS Paths, Elastic Compiler, Telemetry, Diagnostics & Multi-Agent Capture", () => {
  it("normalizes Windows, POSIX, WSL /mnt/, and UNC WSL paths consistently and matches excludedWorkspaces", () => {
    assert.equal(normalizeCrossOsPath("E:\\project\\maple\\memloom\\"), "e:/project/maple/memloom");
    assert.equal(normalizeCrossOsPath("/mnt/e/project/maple/memloom"), "e:/project/maple/memloom");
    assert.equal(normalizeCrossOsPath("\\\\wsl$\\Ubuntu\\mnt\\e\\project\\maple\\memloom"), "e:/project/maple/memloom");
    assert.equal(normalizeCrossOsPath("\\\\wsl.localhost\\Debian\\mnt\\c\\repo\\"), "c:/repo");
    assert.equal(normalizeProjectKey("\\\\wsl$\\Ubuntu\\mnt\\e\\project\\maple\\memloom"), "memloom");
    assert.equal(normalizeProjectKey("/mnt/e/project/maple/memloom"), "memloom");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v76-wsl-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.settings.update({ excludedWorkspaces: ["E:\\secret\\private-repo"] });
      engine.runtime.add({ content: "Should not leak into excluded WSL repo.", spaceId: "private-repo", tier: "L1" });
      const view = engine.compileView({ workspacePath: "/mnt/e/secret/private-repo" });
      assert.equal(view.renderedMarkdown, "");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("trims context sections elastically without chopping lines mid-sentence when over charBudget", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v76-elastic-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.settings.update({ writePolicy: "auto" });
      engine.runtime.add({
        content: "Guardrail rule: always verify checksums before installing release archives.",
        spaceId: "personal",
        tier: "L0",
        kind: "guardrail",
        pinned: true,
      });
      for (let i = 0; i < 6; i++) {
        engine.docs.upsert({
          title: `Architecture Design Document ${i}`,
          description: `Detailed notes about subsystem ${i} covering storage, indexing, locking, and recovery strategies.`,
          body: `Body for document ${i}.`,
          project: "elastic",
          spaceId: "elastic",
        });
      }
      const view = engine.compileView({ project: "elastic", charBudget: 800, maxDocs: 6 });
      assert.ok(view.renderedMarkdown.length <= 800, `Expected <= 800 chars, got ${view.renderedMarkdown.length}`);
      assert.ok(view.renderedMarkdown.includes("always verify checksums"), "L0 guardrail must survive tight budget");
      assert.ok(view.renderedMarkdown.includes("...(trimmed to 800 chars budget)"));
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("preserves cumulative agent telemetry past the 200-entry ring buffer and redacts secrets in receipts", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v76-tel-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.audit.record({
        operation: "search",
        targetSpace: "personal",
        summary: "Codex searched with leaked sk-1234567890abcdefghijklmnop key",
        sourceAgent: "codex",
        channel: "mcp",
        ok: true,
      });
      for (let i = 0; i < 215; i++) {
        engine.audit.record({
          operation: "compile_view",
          targetSpace: "personal",
          summary: `WorkBuddy turn ${i}`,
          sourceAgent: "workbuddy",
          channel: "hook",
          ok: true,
        });
      }

      const rawAudit = fs.readFileSync(engine.paths.turnAuditPath, "utf8");
      assert.ok(!rawAudit.includes("sk-1234567890abcdefghijklmnop"), "turn-audit.jsonl must redact secrets");

      const stats = engine.audit.summarize();
      const codex = stats.byHost.find((h) => h.sourceAgent === "codex");
      const wb = stats.byHost.find((h) => h.sourceAgent === "workbuddy");
      assert.ok(codex, "Codex must remain visible via persistent agent-telemetry.json after 215 newer receipts");
      assert.equal(codex.totalCalls, 1);
      assert.equal(codex.readCalls, 1);
      assert.ok(wb && wb.totalCalls === 215);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("redacts secrets in DiagnosticsLog, rolls oversized logs, and exposes entries via inspector diagnostics op", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v76-diag-"));
    try {
      const dispatcher = createMemloomDispatcher({ vaultHome: tmp });
      const engine = dispatcher.getEngine();
      engine.diagnostics.error("hook", "failed with token sk-abcdefghijklmnopqrstuvwxyz123456", "detail line");
      const res = await dispatcher.callTool("memloom_app_inspector", { op: "diagnostics", limit: 10 });
      assert.ok(!res.isError);
      const entries = (res.structuredContent as { entries: Array<{ level: string; module: string; message: string }> }).entries;
      assert.ok(entries.length >= 1);
      assert.equal(entries[0].level, "error");
      assert.ok(!entries[0].message.includes("sk-abcdefghijklmnopqrstuvwxyz123456"));

      // Verify log roll keeps file bounded when flooded past 512 KB
      const diag = new DiagnosticsLog(engine.paths);
      const bigDetail = "D".repeat(580);
      for (let i = 0; i < 950; i++) {
        diag.warn("stress", `msg-${i}`, bigDetail);
      }
      assert.ok(fs.statSync(diag.logPath).size <= 512 * 1024, "Diagnostics log must roll at 512 KB");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("captures compile_view telemetry and extracts durable decisions on OpenCode/Magpie session.idle messages", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v76-oc-"));
    try {
      const ws = path.join(tmp, "oc-repo");
      fs.mkdirSync(ws, { recursive: true });
      const plugin = createMemloomPlugin({ vaultHome: tmp, workspacePath: ws });

      await plugin.tool.memloom_remember.execute({
        content: "Use strict TypeScript ESM imports for OpenCode plugin.",
        tier: "L1",
        kind: "decision",
      });

      const sysOut = { system: [] as string[] };
      await plugin["experimental.chat.system.transform"]({}, sysOut);
      assert.ok(sysOut.system.length >= 1);

      await plugin.event({
        event: {
          type: "session.idle",
          properties: {
            messages: [
              { role: "assistant", content: "架构决策：统一使用纯文件 JSONL 替代 SQLite 以便跨平台免编译运行。" },
            ],
          },
        },
      });

      const eng = new MemloomEngine(tmp);
      const ocStats = eng.audit.summarize().byHost.find((h) => h.sourceAgent === "opencode");
      assert.ok(ocStats && ocStats.readCalls >= 1, "system.transform must record compile_view telemetry for opencode");
      assert.ok(
        eng.runtime.list().some((f) => f.content.includes("纯文件 JSONL")),
        "session.idle messages must extract durable decisions via Smart Gate",
      );
      eng.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

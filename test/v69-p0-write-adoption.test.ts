import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine, normalizeProjectKey } from "../src/index.js";
import { parseTranscriptDigest, runSessionStart, runSessionStop } from "../src/hooks/runtime.js";

describe("Memloom v6.9 P0: Stop-time transcript coverage & memory adoption feedback", () => {
  it("digests a long transcript in segments so an early decision survives beyond the old 40-line tail", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v69-digest-"));
    const engine = new MemloomEngine(path.join(tmp, "vault"));
    try {
      const ws = path.join(tmp, "workspace");
      fs.mkdirSync(ws, { recursive: true });
      const project = normalizeProjectKey(ws);
      const earlyDecision = "最终决定：所有时间戳统一用 UTC ISO8601 序列化，避免跨时区歧义。";
      const lines: string[] = [JSON.stringify({ type: "user", message: { content: earlyDecision } })];
      // 追加超过 120 行噪声，并混入 14 条普通 user 消息，让早期决策落出「最后 12 条 user 摘要」窗口
      for (let i = 0; i < 140; i++) {
        if (i % 10 === 0) {
          lines.push(JSON.stringify({ type: "user", message: { content: `继续处理第 ${i} 批普通任务` } }));
        }
        lines.push(
          JSON.stringify({
            type: "tool",
            content: `tool progress step ${i} touched src/runtime/demo-${i % 5}.ts`,
          }),
        );
        if (i === 137) lines.push("{ this is a broken json line");
      }
      const recentUser = "请帮我把最近的日志格式整理一下";
      lines.push(JSON.stringify({ type: "user", message: { content: recentUser } }));

      const transcript = path.join(tmp, "transcript.jsonl");
      fs.writeFileSync(transcript, lines.join("\n"), "utf8");

      const digest = parseTranscriptDigest(transcript);
      assert.equal(digest.userSnippets.length, 12, "userSnippets should keep the last 12 user messages");
      assert.equal(digest.segments?.length, 4, "157 lines should split into four 40-line segments");
      assert.equal(digest.segments?.[0]?.hasSubstantiveContent, true);
      assert.ok(
        digest.segments?.[0]?.highlights.some((h) => h.text.includes("UTC ISO8601")),
        "Early decision must survive as a segment highlight after falling out of the 12-snippet window",
      );

      runSessionStart(
        "codex",
        { workspacePaths: [ws], transcriptPath: transcript, session_id: "s-long", lastUserInput: recentUser },
        engine,
      );
      runSessionStop(
        "codex",
        {
          workspacePaths: [ws],
          transcriptPath: transcript,
          session_id: "s-long",
          lastUserInput: recentUser,
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      const facts = engine.runtime.list({ spaceId: project });
      const decisionFact = facts.find((f) => f.content.includes("UTC ISO8601"));
      assert.ok(decisionFact, `Expected early decision fact, got: ${facts.map((f) => f.content).join(" | ")}`);
      assert.equal(decisionFact.kind, "decision");
      assert.ok(
        engine.audit.list(20).some((r) => r.operation === "remember" && r.recordId === decisionFact.id),
        "Expected a remember receipt for the early decision",
      );

      const session = engine.sessions.latestForProject(project);
      assert.ok(session, "Expected a saved session snapshot");
      assert.ok(session.summary.includes(recentUser), `Summary must keep the last user input, got: ${session.summary}`);
      assert.ok(session.title.includes(recentUser), `Title must keep the last user input, got: ${session.title}`);
      assert.equal(session.recentTurns[0]?.text, recentUser);
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("records positive memory_adoption for cited runtime facts exactly once and skips correction rounds", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v69-adoption-"));
    const engine = new MemloomEngine(path.join(tmp, "vault"));
    try {
      const ws = path.join(tmp, "workspace");
      fs.mkdirSync(ws, { recursive: true });
      const project = normalizeProjectKey(ws);

      const factContent = "订单服务统一采用 HMAC-SHA256 对回调请求验签并校验时间戳";
      const saved = engine.runtime.add({
        content: factContent,
        domain: project,
        spaceId: project,
        tier: "L1",
        kind: "decision",
        sourceAgent: "test",
      });
      const factId = saved.entry.id;
      engine.search.rebuildIndex();

      const view = engine.compileView({ project, sessionId: "s1", query: "订单服务 HMAC 回调验签" });
      assert.ok(
        view.runtimeFacts.some((f) => f.id === factId),
        "compileView should project the L1 fact injected at SessionStart",
      );

      // 手工写入本会话最近的 compile_view 命中回执：重复 hitId 用来验证 hook 侧按 id 去重
      engine.audit.record({
        operation: "compile_view",
        targetSpace: project,
        summary: "Injected test view",
        hitCount: 1,
        hitIds: [factId, factId],
        sourceAgent: "claude-code",
        sessionId: "s1",
        channel: "hook",
        ok: true,
      });

      const transcript = path.join(tmp, "transcript.jsonl");
      fs.writeFileSync(
        transcript,
        [
          JSON.stringify({ type: "user", message: { content: "请继续完善回调接口的验签实现" } }),
          JSON.stringify({
            type: "assistant",
            message: { content: "已按订单服务的 HMAC-SHA256 回调请求验签并校验时间戳方案完成实现。" },
          }),
        ].join("\n"),
        "utf8",
      );

      runSessionStop(
        "claude-code",
        {
          workspacePaths: [ws],
          transcriptPath: transcript,
          session_id: "s1",
          lastUserInput: "请继续完善回调接口的验签实现",
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      const adoptionReceipts = () =>
        engine.audit.list(50).filter((r) => r.operation === "memory_adoption" && r.hitIds?.includes(factId));
      assert.equal(adoptionReceipts().length, 1, "Expected exactly one adoption receipt for the cited fact");

      // 用户纠正轮次：即使 assistant 再次复述该事实，也不记采纳
      const correctionTranscript = path.join(tmp, "correction.jsonl");
      fs.writeFileSync(
        correctionTranscript,
        [
          JSON.stringify({ type: "user", message: { content: "不对，早就不用 HMAC-SHA256 对回调请求验签了" } }),
          JSON.stringify({
            type: "assistant",
            message: { content: "收到，已按订单服务的 HMAC-SHA256 回调请求验签并校验时间戳方案核对。" },
          }),
        ].join("\n"),
        "utf8",
      );
      runSessionStop(
        "claude-code",
        {
          workspacePaths: [ws],
          transcriptPath: correctionTranscript,
          session_id: "s1",
          lastUserInput: "不对，早就不用 HMAC-SHA256 对回调请求验签了",
        },
        engine,
      );

      assert.equal(adoptionReceipts().length, 1, "Correction rounds must not record positive adoption");
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { handleSessionStart } from "../src/hooks/antigravity.js";
import { detectGitBranch, MemloomEngine } from "../src/index.js";

describe("Memloom v3.0 Milestone 2: Composable Strategies, Snapshot Freeze, Branch Visibility & Code-Grounded Anti-Rot", () => {
  it("keeps resident prefix byte-identical across turns via snapshotFreeze and checkpoints immediately on guardrail supersede", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-freeze-"));
    try {
      const engine = new MemloomEngine(tmp);
      const guard = engine.runtime.add({
        content: "禁止在生产数据库执行无 WHERE 条件的 DELETE。",
        target: "user",
        kind: "guardrail",
        tier: "L0",
        pinned: true,
      });
      engine.runtime.add({
        content: "订单查询默认分页大小为 50 条。",
        project: "order-svc",
        tier: "L1",
        kind: "decision",
      });

      // Turn 1: initial compilation establishes session snapshot
      const v1 = engine.compileView({ project: "order-svc", sessionId: "sess-kv-1" });
      assert.equal(v1.snapshotFrozen, false);
      const prefix1 = v1.renderedMarkdown.split("## [L2]")[0]!;

      // Mid-session unpinned L1 addition -> Turn 2 reuses frozen resident prefix to protect LLM Prompt Cache!
      engine.runtime.add({
        content: "导出报表异步任务保留 7 天下载链接。",
        project: "order-svc",
        tier: "L1",
        kind: "fact",
      });
      const v2 = engine.compileView({ project: "order-svc", sessionId: "sess-kv-1" });
      assert.equal(v2.snapshotFrozen, true);
      const prefix2 = v2.renderedMarkdown.split("## [L2]")[0]!;
      assert.equal(prefix2, prefix1, "Frozen resident prefix must stay byte-for-byte identical within session");

      // Critical Guardrail superseded -> Turn 3 MUST checkpoint and refresh prefix immediately!
      engine.runtime.supersede(guard.entry.id, "禁止在生产数据库执行无 WHERE 条件的 UPDATE 或 DELETE。");
      const v3 = engine.compileView({ project: "order-svc", sessionId: "sess-kv-1" });
      assert.equal(v3.snapshotFrozen, false);
      assert.ok(v3.renderedMarkdown.includes("UPDATE 或 DELETE"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("filters L1 runtime memories by Git branch, isolates subagents from USER preferences, and honors excludedWorkspaces", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-branch-"));
    try {
      const vaultDir = path.join(tmp, "vault");
      const repoDir = path.join(tmp, "checkout-svc");
      fs.mkdirSync(path.join(repoDir, ".git"), { recursive: true });
      fs.writeFileSync(path.join(repoDir, ".git", "HEAD"), "ref: refs/heads/feat/stripe-v3\n", "utf8");

      assert.equal(detectGitBranch(repoDir), "feat/stripe-v3");

      const engine = new MemloomEngine(vaultDir);
      engine.runtime.add({
        content: "我平时喜欢深色紫罗兰配色主题与简洁周报。",
        target: "user",
        kind: "preference",
        tier: "L0",
      });
      engine.runtime.add({
        content: "严禁把客户信用卡 CVV 写入任何日志文件。",
        target: "user",
        kind: "guardrail",
        tier: "L0",
        pinned: true,
      });
      engine.runtime.add({
        content: "feat/stripe-v3 分支使用 PaymentIntent API 替代旧 Charges 接口。",
        project: "checkout-svc",
        tier: "L1",
        kind: "decision",
        branches: ["feat/stripe-v3"],
      });
      engine.runtime.add({
        content: "feat/paypal-legacy 分支保留 SOAP XML 回调适配器。",
        project: "checkout-svc",
        tier: "L1",
        kind: "decision",
        branches: ["feat/paypal-legacy"],
      });

      // Normal main agent on feat/stripe-v3 sees USER preference + Guardrail + stripe-v3, NOT paypal-legacy!
      const mainView = engine.compileView({ workspacePath: repoDir });
      assert.equal(mainView.gitBranch, "feat/stripe-v3");
      assert.ok(mainView.renderedMarkdown.includes("紫罗兰配色"));
      assert.ok(mainView.renderedMarkdown.includes("PaymentIntent API"));
      assert.ok(!mainView.renderedMarkdown.includes("SOAP XML"), "Other branch L1 memory must be hidden");

      // Subagent view strips personal USER preference while keeping hard CVV Guardrail!
      const subView = engine.compileView({ workspacePath: repoDir, isSubagent: true });
      assert.ok(!subView.renderedMarkdown.includes("紫罗兰配色"), "Subagent must not inherit personal USER preferences");
      assert.ok(subView.renderedMarkdown.includes("CVV"), "Subagent must retain hard safety Guardrails");

      // Excluded workspace produces empty context without deleting stored memories
      engine.settings.update({ excludedWorkspaces: [repoDir] });
      const excludedView = engine.compileView({ workspacePath: repoDir });
      assert.equal(excludedView.renderedMarkdown, "");
      assert.ok(engine.runtime.list({ project: "checkout-svc" }).length >= 2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects drifted/deleted code anchors via Anti-Rot, pauses L1 injection, self-heals relocated paths, and logs Turn Receipts", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-antirot-"));
    try {
      const vaultDir = path.join(tmp, "vault");
      const repoDir = path.join(tmp, "auth-api");
      fs.mkdirSync(path.join(repoDir, "src", "auth"), { recursive: true });
      fs.writeFileSync(path.join(repoDir, "src", "auth", "tokenVerifier.ts"), "export const v = 1;\n", "utf8");
      fs.writeFileSync(path.join(repoDir, "src", "auth", "deprecatedV1.ts"), "export const old = 1;\n", "utf8");

      const engine = new MemloomEngine(vaultDir);
      const w1 = engine.smartWriteFact({
        content: "JWT 签名校验统一收敛在 src/auth/tokenVerifier.ts 中执行。",
        spaceId: "auth-api",
        tier: "L1",
        kind: "decision",
        anchors: ["src/auth/tokenVerifier.ts"],
      });
      engine.smartWriteFact({
        content: "旧版 Cookie 会话兼容层位于 src/auth/deprecatedV1.ts。",
        spaceId: "auth-api",
        tier: "L1",
        kind: "fact",
        anchors: ["src/auth/deprecatedV1.ts"],
      });

      // Refactor repo: move tokenVerifier.ts -> src/security/tokenVerifier.ts, and delete deprecatedV1.ts!
      fs.mkdirSync(path.join(repoDir, "src", "security"), { recursive: true });
      fs.renameSync(
        path.join(repoDir, "src", "auth", "tokenVerifier.ts"),
        path.join(repoDir, "src", "security", "tokenVerifier.ts"),
      );
      fs.rmSync(path.join(repoDir, "src", "auth", "deprecatedV1.ts"));

      // SessionStart hook automatically triggers Anti-Rot scan and pauses drifted/missing L1 items!
      handleSessionStart({ conversationId: "conv-rot-1", workspacePaths: [repoDir] }, engine);

      const alerts = engine.antiRot.listAlerts("auth-api");
      assert.equal(alerts.length, 2);
      const drifted = alerts.find((a) => a.rotStatus === "drifted");
      const missing = alerts.find((a) => a.rotStatus === "missing");
      assert.equal(drifted?.suggestedAnchors["src/auth/tokenVerifier.ts"], "src/security/tokenVerifier.ts");
      assert.ok(missing?.brokenAnchors.includes("src/auth/deprecatedV1.ts"));

      const pausedView = engine.compileView({ workspacePath: repoDir });
      assert.equal(pausedView.driftedExcludedCount, 2);
      assert.ok(!pausedView.renderedMarkdown.includes("旧版 Cookie 会话兼容层"), "Missing-anchor memory must be paused from L1");
      assert.ok(pausedView.renderedMarkdown.includes("[Anti-Rot Notice]"));

      // 1-Click Self-Heal updates both anchor AND inline path in content, restoring healthy L1 injection!
      const healRes = engine.antiRot.healDrift("fact", w1.entry!.id);
      assert.equal(healRes.healed, true);
      assert.deepEqual(healRes.updatedAnchors, ["src/security/tokenVerifier.ts"]);

      const healedView = engine.compileView({ workspacePath: repoDir });
      assert.equal(healedView.driftedExcludedCount, 1);
      assert.ok(healedView.renderedMarkdown.includes("src/security/tokenVerifier.ts"));

      // Verify Live Turn Audit receipts recorded both smartWriteFact and SessionStart compile_view!
      const auditFeed = engine.audit.list(10);
      assert.ok(auditFeed.some((r) => r.operation === "remember"));
      assert.ok(auditFeed.some((r) => r.operation === "compile_view"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

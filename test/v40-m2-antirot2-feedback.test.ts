import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine, runSessionStop } from "../src/index.js";

function findGitBin(): string {
  if (process.platform === "win32") {
    for (const c of [
      "C:\\Program Files\\Git\\cmd\\git.exe",
      "D:\\Program Files\\Git\\cmd\\git.exe",
      "C:\\Program Files (x86)\\Git\\cmd\\git.exe",
      "D:\\Git\\cmd\\git.exe",
    ]) {
      if (fs.existsSync(c)) return c;
    }
  }
  return "git";
}

function gitExec(cwd: string, args: string[], env?: Record<string, string>): void {
  const res = spawnSync(findGitBin(), args, {
    cwd,
    env: { ...process.env, ...(env ?? {}) },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(res.status, 0, `git ${args.join(" ")} failed: ${res.stderr || res.stdout}`);
}

describe("Memloom v4.0 M2: Anti-Rot 2.0 (Symbol + Git Churn) & Recall Negative Feedback", () => {
  it("detects missing #SymbolName anchors as suspect_stale, pauses projection, and restores on acknowledgeFresh", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-sym-"));
    try {
      const ws = path.join(tmp, "sym-repo");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(ws, "src"), { recursive: true });
      const authPath = path.join(ws, "src", "auth.ts");
      fs.writeFileSync(authPath, "export function verifyJwt(token: string) { return token.length > 0; }\n", "utf8");

      const engine = new MemloomEngine(vault, ws);
      const written = engine.smartWriteFact({
        content: "Token validation uses verifyJwt with RS256 public key checks.",
        domain: "sym-repo",
        spaceId: "sym-repo",
        tier: "L1",
        anchors: ["src/auth.ts#verifyJwt"],
      });
      const factId = written.entry!.id;

      // 1. Healthy when symbol exists
      const rep1 = engine.antiRot.scanWorkspace(ws);
      assert.equal(rep1.suspectStaleCount, 0);

      // 2. Rename/remove symbol -> suspect_stale & paused from L1 projection
      fs.writeFileSync(authPath, "export function verifySessionCookie() { return true; }\n", "utf8");
      const rep2 = engine.antiRot.scanWorkspace(ws);
      assert.equal(rep2.suspectStaleCount, 1);
      assert.deepEqual(rep2.alerts[0]?.brokenSymbols, ["src/auth.ts#verifyJwt"]);

      const view = engine.compileView({ project: "sym-repo", workspacePath: ws });
      assert.equal(view.driftedExcludedCount, 1);
      assert.equal(view.l1Facts?.some((f) => f.id === factId), false);

      // 3. Re-add symbol or acknowledge fresh -> restores healthy
      fs.writeFileSync(authPath, "export function verifyJwt(t: string) { return Boolean(t); }\n", "utf8");
      const rep3 = engine.antiRot.scanWorkspace(ws);
      assert.equal(rep3.suspectStaleCount, 0);
      assert.equal(rep3.healthyRestoredCount, 1);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects post-memory Git churn as suspect_stale, preserves updatedAt across scans, annotates context, and clears on ack", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-churn-"));
    try {
      const ws = path.join(tmp, "churn-repo");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(ws, "src"), { recursive: true });
      const svcPath = path.join(ws, "src", "service.ts");
      fs.writeFileSync(svcPath, "export function runService() {\n  return 1;\n}\n", "utf8");

      gitExec(ws, ["init"]);
      gitExec(ws, ["config", "user.name", "Test"]);
      gitExec(ws, ["config", "user.email", "test@example.com"]);
      gitExec(ws, ["add", "."]);
      gitExec(ws, ["commit", "-m", "initial"], {
        GIT_AUTHOR_DATE: "2024-01-01T00:00:00Z",
        GIT_COMMITTER_DATE: "2024-01-01T00:00:00Z",
      });

      const engine = new MemloomEngine(vault, ws);
      const written = engine.smartWriteFact({
        content: "runService processes jobs sequentially via in-memory array.",
        domain: "churn-repo",
        spaceId: "churn-repo",
        tier: "L1",
        anchors: ["src/service.ts"],
      });
      const factId = written.entry!.id;
      const originalUpdatedAt = engine.runtime.get(factId)!.updatedAt;

      // Make 2 commits AFTER the fact timestamp modifying >= 45 lines
      const future1 = new Date(Date.now() + 60_000).toISOString();
      const future2 = new Date(Date.now() + 120_000).toISOString();
      const block1 = Array.from({ length: 25 }, (_, i) => `export const step${i} = ${i};`).join("\n");
      fs.writeFileSync(svcPath, `${block1}\nexport function runService() { return 2; }\n`, "utf8");
      gitExec(ws, ["add", "."]);
      gitExec(ws, ["commit", "-m", "refactor stage 1"], { GIT_AUTHOR_DATE: future1, GIT_COMMITTER_DATE: future1 });

      const block2 = Array.from({ length: 25 }, (_, i) => `export const phase${i} = ${i * 2};`).join("\n");
      fs.writeFileSync(svcPath, `${block1}\n${block2}\nexport function runService() { return 3; }\n`, "utf8");
      gitExec(ws, ["add", "."]);
      gitExec(ws, ["commit", "-m", "rewrite queue worker"], { GIT_AUTHOR_DATE: future2, GIT_COMMITTER_DATE: future2 });

      // First scan -> suspect_stale, updatedAt MUST be preserved
      const rep1 = engine.antiRot.scanWorkspace(ws);
      assert.equal(rep1.suspectStaleCount, 1);
      assert.ok((rep1.alerts[0]?.rotGitChurn?.commits ?? 0) >= 2);
      assert.equal(engine.runtime.get(factId)?.updatedAt, originalUpdatedAt);

      // Second scan stays suspect_stale (not erased by updatedAt drift)
      const rep2 = engine.antiRot.scanWorkspace(ws);
      assert.equal(rep2.suspectStaleCount, 1);

      const view = engine.compileView({ project: "churn-repo", workspacePath: ws });
      assert.ok(view.renderedMarkdown.includes("[VERIFY: code changed]"));

      // Acknowledge fresh advances updatedAt beyond commits (when commits happened in normal past time, or restores healthy)
      const ack = engine.antiRot.acknowledgeFresh("fact", factId);
      assert.equal(ack.acknowledged, true);
      assert.equal(engine.runtime.get(factId)?.rotStatus, "healthy");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("dampens recalled fact scores on negative feedback, creates a Review Plan on repeat penalty, and detects Hook Stop corrections", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-fb-"));
    try {
      const ws = path.join(tmp, "repo");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(ws, { recursive: true });
      const engine = new MemloomEngine(vault, ws);

      const saved = engine.smartWriteFact({
        content: "Use legacy XML-RPC transport on port 8089 for internal RPC calls.",
        domain: "repo",
        spaceId: "repo",
        tier: "L1",
      });
      const id = saved.entry!.id;
      engine.search.rebuildIndex();

      const before = engine.search.search("legacy XML-RPC transport 8089", { project: "repo", recordHit: false });
      assert.ok(before.length >= 1);
      const scoreBefore = before[0].score;

      // 1st negative feedback dampens vitality
      const fb1 = engine.recordMemoryFeedback("fact", id, "XML-RPC is deprecated");
      assert.equal(fb1.negativeCount, 1);
      assert.equal(fb1.needsReview, false);

      const after1 = engine.search.search("legacy XML-RPC transport 8089", { project: "repo", recordHit: false });
      assert.ok(after1[0].score < scoreBefore, `Expected score ${after1[0].score} < ${scoreBefore}`);

      // Record compile_view receipt as if Antigravity injected this fact in session `s-corr`
      engine.audit.record({
        operation: "compile_view",
        targetSpace: "repo",
        summary: "Injected test view",
        hitCount: 1,
        hitIds: [id],
        sourceAgent: "antigravity",
        sessionId: "s-corr",
      });

      // Hook Stop with user correction auto-triggers 2nd negative feedback & creates a Review Plan
      runSessionStop(
        "antigravity",
        {
          cwd: ws,
          conversationId: "s-corr",
          lastUserInput: "不对，早就不用 legacy XML-RPC transport 8089 了，已经改成 gRPC 了",
        },
        engine,
      );

      const plans = engine.reviewLedger.listPlans(false);
      assert.ok(plans.some((p) => p.operations.some((op) => op.targetId === id)), "Repeat penalty must queue Review Plan");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

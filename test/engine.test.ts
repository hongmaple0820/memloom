import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { handleSessionStart, handleStop } from "../src/hooks/antigravity.js";
import { MemloomEngine } from "../src/index.js";

function createTempVault(): { dir: string; engine: MemloomEngine; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-test-"));
  const engine = new MemloomEngine(dir);
  return {
    dir,
    engine,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

describe("MemloomEngine Storage v2 core lifecycle", () => {
  it("stores per-record ULID notes, extracts wikilinks, deduplicates, and archives cleanly", () => {
    const { engine, cleanup } = createTempVault();
    try {
      const first = engine.docs.upsert({
        title: "OAuth PKCE Retry Policy",
        body: "# OAuth PKCE\nAlways retry 429 with exponential backoff. See [[Auth Architecture]].",
        project: "demo-service",
        tags: ["auth", "retry"],
        sourcePaths: ["src/auth/oauth.ts"],
      });
      assert.equal(first.created, true);
      assert.equal(first.deduplicated, false);
      assert.deepEqual(first.document.links, ["Auth Architecture"]);

      // Stored as an independent per-record JSON file under records/notes/
      const noteFile = path.join(engine.paths.recordsDir, "notes", `${first.document.id}.json`);
      assert.ok(fs.existsSync(noteFile));

      const dup = engine.docs.upsert({
        title: "OAuth PKCE Retry Policy",
        body: "# OAuth PKCE\nAlways retry 429 with exponential backoff. See [[Auth Architecture]].",
        project: "demo-service",
      });
      assert.equal(dup.created, false);
      assert.equal(dup.deduplicated, true);
      assert.equal(dup.document.id, first.document.id);

      // Backlink lookup
      const backlinks = engine.docs.findBacklinks("Auth Architecture");
      assert.equal(backlinks.length, 1);
      assert.equal(backlinks[0].id, first.document.id);

      const archived = engine.docs.archive(first.document.id);
      assert.equal(archived?.status, "archived");
      assert.equal(engine.docs.list({ status: "active" }).length, 0);
      assert.equal(engine.docs.list({ status: "archived" }).length, 1);
    } finally {
      cleanup();
    }
  });

  it("manages facts, tasks, sessions, hybrid search (EN + CJK), and compiled views", () => {
    const { engine, cleanup } = createTempVault();
    try {
      engine.runtime.add({
        content: "构建小程序前必须清理 shell 中的 VITE_APP_ENV 变量，否则会污染测试环境。",
        project: "hotel-app",
        kind: "pitfall",
        importance: 0.9,
      });

      const taskRes = engine.tasks.upsert({
        title: "补齐支付回调验签单元测试",
        description: "覆盖超时与重放场景",
        project: "hotel-app",
        status: "in_progress",
        priority: "p0",
        nextStep: "在 test/pay.spec.ts 增加重放用例",
      });
      assert.equal(taskRes.created, true);

      engine.sessions.save({
        title: "支付模块重构交接",
        project: "hotel-app",
        summary: "已完成验签核心逻辑，待补单测与联调。",
        decisions: ["统一使用 SHA-256 HMAC 验签"],
        openItems: ["补齐重放攻击测试用例"],
        touchedFiles: ["src/pay/verify.ts"],
      });

      engine.docs.upsert({
        title: "支付回调验签设计规范",
        body: "所有外部回调必须校验 timestamp 窗口（5分钟内）及 nonce 去重。",
        project: "hotel-app",
        tags: ["payment", "security"],
      });

      const idxRes = engine.search.rebuildIndex();
      assert.ok(idxRes.indexed >= 4);

      const cjkHits = engine.search.search("验签 重放", { project: "hotel-app" });
      assert.ok(cjkHits.length >= 2);

      const enHits = engine.search.search("VITE_APP_ENV", { project: "hotel-app" });
      assert.equal(enHits[0]?.kind, "runtime");

      const view = engine.compileView({ project: "hotel-app", query: "验签", charBudget: 3000 });
      assert.ok(view.renderedMarkdown.includes("补齐支付回调验签单元测试"));
      assert.ok(view.renderedMarkdown.includes("支付模块重构交接"));
      assert.ok(view.renderedMarkdown.includes("支付回调验签设计规范"));

      const handoffMd = engine.generateProjectHandoff("hotel-app");
      assert.ok(handoffMd.includes("统一使用 SHA-256 HMAC 验签"));
      assert.ok(handoffMd.includes("src/pay/verify.ts"));
    } finally {
      cleanup();
    }
  });

  it("creates verified Storage v2 SHA-256 backups, rejects tampered snapshots, and restores cleanly", () => {
    const { engine, cleanup } = createTempVault();
    try {
      const added = engine.runtime.add({ content: "Critical invariant v1", project: "alpha" });
      const snap = engine.backup.createSnapshot({ label: "baseline" });
      assert.ok(snap.fileCount >= 2);
      assert.ok(fs.existsSync(snap.manifestPath));

      // Mutate live vault
      engine.runtime.add({ content: "Accidental noisy entry", project: "alpha" });
      assert.equal(engine.runtime.list().length, 2);

      // Restore baseline -> extra post-snapshot record is cleaned up
      const restored = engine.backup.restoreSnapshot(snap.snapshotDir);
      assert.ok(restored.restoredFiles >= 2);
      assert.ok(fs.existsSync(restored.safetyBackupDir));
      assert.equal(engine.runtime.list().length, 1);
      assert.equal(engine.runtime.list()[0].content, "Critical invariant v1");

      // Tamper snapshot file -> integrity check must fail
      const snapFact = path.join(snap.snapshotDir, "state", "memloom", "records", "facts", `${added.entry.id}.json`);
      fs.writeFileSync(snapFact, '{"tampered":true}', "utf8");
      assert.throws(() => engine.backup.restoreSnapshot(snap.snapshotDir), /checksum mismatch/i);
    } finally {
      cleanup();
    }
  });

  it("supports Antigravity SessionStart and Stop hooks including rule-based Inbox capture", () => {
    const { engine, cleanup } = createTempVault();
    try {
      engine.tasks.upsert({
        title: "Verify hook injection",
        project: "my-repo",
        status: "in_progress",
        nextStep: "Run integration tests",
      });

      const startOut = handleSessionStart(
        {
          conversationId: "conv-123",
          workspacePaths: ["/work/my-repo"],
          lastUserInput: "Continue working on hooks",
        },
        engine,
      ) as { injectSteps?: Array<{ systemMessage?: { systemMessage?: string } }> };

      assert.ok(Array.isArray(startOut.injectSteps));
      assert.ok(startOut.injectSteps![0]?.systemMessage?.systemMessage?.includes("Verify hook injection"));

      const stopOut = handleStop(
        {
          conversationId: "conv-123",
          workspacePaths: ["/work/my-repo"],
          lastUserInput: "记住以后所有周报都用简洁的三段式中文输出",
          terminationReason: "NO_TOOL_CALL",
          continuationActive: false,
        },
        engine,
      );
      assert.deepEqual(stopOut, {});
      const saved = engine.sessions.latestForProject("my-repo");
      assert.ok(saved?.summary.includes("周报"));
      assert.equal(engine.runtime.list({ tier: "L0" }).length, 1);
    } finally {
      cleanup();
    }
  });
});

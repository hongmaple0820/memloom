import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine, normalizeProjectKey } from "../src/index.js";
import { runSessionStop } from "../src/hooks/runtime.js";

describe("Memloom v7.7: M1/M4/M8 closed-loop residual defect regressions", () => {
  it("M1: admits spaceId=personal items under project filter and gives spaceId-owned project items the 1.3x project boost", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v77-m1-"));
    const engine = new MemloomEngine(tmp);
    try {
      const token = "cobaltfennec";
      const personalBySpace = engine.runtime.add({
        content: `${token} universal personal convention stored via spaceId`,
        project: "legacy-repo",
        spaceId: "personal",
        tier: "L1",
        kind: "preference",
      });
      const ownedBySpace = engine.runtime.add({
        content: `${token} deployment checklist owned via spaceId`,
        project: "other-repo",
        spaceId: "alpha",
        tier: "L1",
        kind: "decision",
      });
      const ownedByProject = engine.runtime.add({
        content: `${token} deployment checklist owned via project`,
        project: "alpha",
        spaceId: "alpha",
        tier: "L1",
        kind: "decision",
      });

      const hits = engine.search.search(`${token} deployment checklist`, {
        project: "alpha",
        recordHit: false,
        limit: 10,
      });

      const personalHit = hits.find((h) => h.id === personalBySpace.entry.id);
      const spaceHit = hits.find((h) => h.id === ownedBySpace.entry.id);
      const projectHit = hits.find((h) => h.id === ownedByProject.entry.id);

      assert.ok(personalHit, "item with spaceId=personal must remain visible under project filter");
      assert.ok(spaceHit, "item owned via spaceId=alpha must be returned");
      assert.ok(projectHit, "item owned via project=alpha must be returned");
      assert.ok(
        spaceHit.score > personalHit.score,
        `spaceId-owned project item must receive 1.3x boost over personal item (${spaceHit.score} vs ${personalHit.score})`,
      );
      assert.ok(
        Math.abs(spaceHit.score - projectHit.score) < 0.25,
        `spaceId-owned and project-owned items should receive symmetric 1.3x boost (${spaceHit.score} vs ${projectHit.score})`,
      );
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("M4-A + M8-A: deduplicates adoption per compile_view across repeated Stops, batches receipts, skips empty adoption audit, and exposes meta.adopted", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v77-m4a-"));
    const engine = new MemloomEngine(path.join(tmp, "vault"));
    try {
      const ws = path.join(tmp, "workspace");
      fs.mkdirSync(ws, { recursive: true });
      const project = normalizeProjectKey(ws);

      const f1 = engine.runtime.add({
        content: "quasarforge 鉴权网关统一校验 Ed25519 签名头并拒绝超时请求",
        project,
        spaceId: project,
        tier: "L1",
        kind: "decision",
      });
      const f2 = engine.runtime.add({
        content: "quasarforge 缓存写入后必须清理二级索引键避免脏读",
        project,
        spaceId: project,
        tier: "L1",
        kind: "pitfall",
      });

      // Empty adoption must not write a noisy 0-item audit receipt
      const emptyAdopt = engine.recordMemoryAdoption(["nonexistent-id"], "no-match");
      assert.equal(emptyAdopt.adopted, 0);
      assert.equal(
        engine.audit.list(50).filter((r) => r.operation === "memory_adoption").length,
        0,
        "0-item recordMemoryAdoption must not append an empty audit receipt",
      );

      const viewReceipt = engine.audit.record({
        operation: "compile_view",
        targetSpace: project,
        summary: "Injected two facts",
        hitCount: 2,
        hitIds: [f1.entry.id, f2.entry.id],
        sourceAgent: "claude-code",
        sessionId: "sess-dedupe",
        channel: "hook",
        ok: true,
      });

      const transcript = path.join(tmp, "transcript.jsonl");
      fs.writeFileSync(
        transcript,
        [
          JSON.stringify({ type: "user", message: { content: "按规范补齐网关与缓存逻辑" } }),
          JSON.stringify({
            type: "assistant",
            message: {
              content:
                "已完成 quasarforge 鉴权网关的 Ed25519 签名头校验，并在 quasarforge 缓存写入后清理二级索引键防止脏读。",
            },
          }),
        ].join("\n"),
        "utf8",
      );

      // First Stop: both facts adopted in ONE batched audit receipt linked to viewReceipt.id
      runSessionStop(
        "claude-code",
        {
          workspacePaths: [ws],
          transcriptPath: transcript,
          session_id: "sess-dedupe",
          lastUserInput: "按规范补齐网关与缓存逻辑",
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      // Second Stop in same session with same tail transcript: must NOT inflate adoption counts
      runSessionStop(
        "claude-code",
        {
          workspacePaths: [ws],
          transcriptPath: transcript,
          session_id: "sess-dedupe",
          lastUserInput: "继续检查边缘用例",
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      const adoptionReceipts = engine.audit.list(50).filter((r) => r.operation === "memory_adoption");
      assert.equal(adoptionReceipts.length, 1, "Expected a single batched memory_adoption receipt across repeated Stops");
      assert.equal(adoptionReceipts[0]?.recordId, viewReceipt.id);
      assert.equal(adoptionReceipts[0]?.sessionId, "sess-dedupe");
      assert.equal(adoptionReceipts[0]?.channel, "hook");
      assert.deepEqual(new Set(adoptionReceipts[0]?.hitIds), new Set([f1.entry.id, f2.entry.id]));

      const hits = engine.search.search("quasarforge Ed25519 签名头", {
        project,
        recordHit: false,
        limit: 5,
      });
      const h1 = hits.find((h) => h.id === f1.entry.id);
      assert.ok(h1, "Adopted fact should be returned by search");
      assert.equal(h1.meta?.adopted, 1, "SearchHit.meta.adopted must expose exact deduplicated adoption count");
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("M4-B + M4-C: avoids cross-session compile_view bleed, survives >20 audit events, and detects anchor/sourcePath citations", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v77-m4bc-"));
    const engine = new MemloomEngine(path.join(tmp, "vault"));
    try {
      const ws = path.join(tmp, "workspace");
      fs.mkdirSync(ws, { recursive: true });
      const project = normalizeProjectKey(ws);

      const anchoredFact = engine.runtime.add({
        content: "Keep incremental cache lock-free",
        project,
        spaceId: project,
        tier: "L1",
        kind: "guardrail",
        anchors: ["src/store/search.ts#rebuildIndex"],
      });
      const sourcedDoc = engine.docs.upsert({
        title: "Sleep Policy",
        description: "Tier eviction rules",
        body: "# Sleep Policy\n\nDetailed notes.",
        project,
        spaceId: project,
        sourcePaths: ["src/engine/sleep.ts"],
      });
      const foreignFact = engine.runtime.add({
        content: "Unrelated session fact about legacy billing retries",
        project,
        spaceId: project,
        tier: "L1",
        kind: "decision",
      });

      // Record an earlier compile_view WITHOUT sessionId for the same agent
      engine.audit.record({
        operation: "compile_view",
        targetSpace: project,
        summary: "Anonymous session view",
        hitCount: 1,
        hitIds: [foreignFact.entry.id],
        sourceAgent: "codex",
        channel: "hook",
        ok: true,
      });

      // Session "sess-b" has NO compile_view of its own -> must NOT adopt foreignFact from the sessionless view
      const foreignTranscript = path.join(tmp, "foreign.jsonl");
      fs.writeFileSync(
        foreignTranscript,
        [
          JSON.stringify({ type: "user", message: { content: "Check billing retries" } }),
          JSON.stringify({
            type: "assistant",
            message: { content: "Checked unrelated session fact about legacy billing retries." },
          }),
        ].join("\n"),
        "utf8",
      );
      runSessionStop(
        "codex",
        {
          workspacePaths: [ws],
          transcriptPath: foreignTranscript,
          session_id: "sess-b",
          lastUserInput: "Check billing retries",
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );
      assert.equal(
        engine.search.getVitalitySnapshot().get(`runtime:${foreignFact.entry.id}`)?.adopted ?? 0,
        0,
        "Session with convId must not fall back to a sessionless compile_view",
      );

      // Now record a compile_view for "sess-c", then push 30 intervening audit records (> old 20-entry cap)
      const sessCView = engine.audit.record({
        operation: "compile_view",
        targetSpace: project,
        summary: "Session C view",
        hitCount: 2,
        hitIds: [anchoredFact.entry.id, sourcedDoc.document.id],
        sourceAgent: "codex",
        sessionId: "sess-c",
        channel: "hook",
        ok: true,
      });
      for (let i = 0; i < 30; i++) {
        engine.audit.record({
          operation: "search",
          targetSpace: project,
          summary: `intervening search ${i}`,
          sourceAgent: "codex",
          sessionId: "sess-c",
          ok: true,
        });
      }

      // Assistant cites ONLY the file paths (fewer than 3 content tokens overlap)
      const anchorTranscript = path.join(tmp, "anchor.jsonl");
      fs.writeFileSync(
        anchorTranscript,
        [
          JSON.stringify({ type: "user", message: { content: "Update search and sleep" } }),
          JSON.stringify({
            type: "assistant",
            message: { content: "Updated src/store/search.ts and src/engine/sleep.ts as requested." },
          }),
        ].join("\n"),
        "utf8",
      );
      runSessionStop(
        "codex",
        {
          workspacePaths: [ws],
          transcriptPath: anchorTranscript,
          session_id: "sess-c",
          lastUserInput: "Update search and sleep",
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      const snapshot = engine.search.getVitalitySnapshot();
      assert.equal(
        snapshot.get(`runtime:${anchoredFact.entry.id}`)?.adopted,
        1,
        "Citing fact anchor path must trigger adoption even past 30 intervening audit entries",
      );
      assert.equal(
        snapshot.get(`document:${sourcedDoc.document.id}`)?.adopted,
        1,
        "Citing doc sourcePath must trigger adoption",
      );
      const sessCReceipt = engine.audit
        .list(50)
        .find((r) => r.operation === "memory_adoption" && r.recordId === sessCView.id);
      assert.ok(sessCReceipt, "Expected adoption receipt linked to sessCView.id");
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("M8-B: SleepConsolidator promotes only positively-adopted L2 facts (adopted>=2, neg=0) and evicts negative/unadopted L1 facts first", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v77-m8b-"));
    const engine = new MemloomEngine(tmp);
    try {
      engine.settings.update({
        writePolicy: "auto",
        tiers: { l1BudgetBytes: 2048, autoSleepConsolidate: false },
      });

      const exposedOnly = engine.runtime.add({
        content: "glacierorca exposed-only L2 note repeatedly recalled without adoption",
        project: "proj-sleep",
        spaceId: "proj-sleep",
        tier: "L2",
        kind: "fact",
      });
      const negativeAndAdopted = engine.runtime.add({
        content: "glacierorca contradicted L2 note that received user correction",
        project: "proj-sleep",
        spaceId: "proj-sleep",
        tier: "L2",
        kind: "fact",
      });
      const trulyAdopted = engine.runtime.add({
        content: "glacierorca validated L2 decision adopted across multiple turns",
        project: "proj-sleep",
        spaceId: "proj-sleep",
        tier: "L2",
        kind: "decision",
      });

      // Expose exposedOnly 4 times (hits >= 4, adopted = 0)
      for (let i = 0; i < 4; i++) {
        engine.search.search("glacierorca exposed-only repeatedly recalled", {
          project: "proj-sleep",
          limit: 5,
        });
      }
      assert.ok(
        (engine.search.getVitalitySnapshot().get(`runtime:${exposedOnly.entry.id}`)?.hits ?? 0) >= 4,
        "exposedOnly should have hits >= 4",
      );

      // Give negativeAndAdopted 2 adoptions PLUS 1 negative feedback
      engine.recordMemoryAdoption([negativeAndAdopted.entry.id], "turn 1");
      engine.recordMemoryAdoption([negativeAndAdopted.entry.id], "turn 2");
      engine.recordMemoryFeedback("fact", negativeAndAdopted.entry.id, "outdated rule");

      // Give trulyAdopted 2 clean adoptions (negativeFeedback = 0)
      engine.recordMemoryAdoption([trulyAdopted.entry.id], "turn 1");
      engine.recordMemoryAdoption([trulyAdopted.entry.id], "turn 2");

      const report = engine.sleep.runSleepCycle({ dryRun: false });
      assert.equal(report.promotedL2ToL1, 1, "Only the cleanly adopted L2 fact should promote to L1");
      assert.equal(engine.runtime.get(exposedOnly.entry.id)?.tier, "L2", "Exposure-only fact must stay in L2");
      assert.equal(
        engine.runtime.get(negativeAndAdopted.entry.id)?.tier,
        "L2",
        "Contradicted fact with negativeFeedback > 0 must not promote to L1",
      );
      assert.equal(engine.runtime.get(trulyAdopted.entry.id)?.tier, "L1", "Adopted fact (adopted>=2, neg=0) must promote to L1");

      // Verify governTiers eviction prioritizes evicting contradicted/unadopted L1 facts over adopted L1 facts
      // (SettingsStore enforces l1BudgetBytes >= 512, so size each fact ~440B and cap budget at 600B)
      const pad = "x".repeat(420);
      const l1Neg = engine.runtime.add({
        content: `L1 negative fact ${pad}`,
        project: "proj-evict",
        spaceId: "proj-evict",
        tier: "L1",
        kind: "fact",
        importance: 0.7,
      });
      const l1Adopted = engine.runtime.add({
        content: `L1 adopted fact ${pad}`,
        project: "proj-evict",
        spaceId: "proj-evict",
        tier: "L1",
        kind: "fact",
        importance: 0.7,
      });
      engine.recordMemoryFeedback("fact", l1Neg.entry.id, "wrong");
      engine.recordMemoryAdoption([l1Adopted.entry.id], "cited");
      engine.recordMemoryAdoption([l1Adopted.entry.id], "cited again");

      // Tighten L1 budget to 600B so exactly one of the two equal-importance facts must spill to L2
      engine.settings.update({
        tiers: { l1BudgetBytes: 600 },
      });
      const spill = engine.sleep.governTiers(false);
      assert.ok(spill.demotedL1ToL2.includes(l1Neg.entry.id), "Negatively-fedback L1 fact should spill first");
      assert.ok(!spill.demotedL1ToL2.includes(l1Adopted.entry.id), "Adopted L1 fact should be preserved in L1");
      assert.equal(engine.runtime.get(l1Neg.entry.id)?.tier, "L2");
      assert.equal(engine.runtime.get(l1Adopted.entry.id)?.tier, "L1");
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

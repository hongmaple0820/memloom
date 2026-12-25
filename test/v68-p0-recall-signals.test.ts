import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine } from "../src/index.js";

describe("Memloom v68 P0 recall signals (M1 project filter / M8 adoption vitality / M4 adoption audit / M3 recallReason)", () => {
  it("M1: project filter uses structured project/spaceId ownership instead of title/body text matching", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v68-m1-"));
    try {
      const engine = new MemloomEngine(tmp);
      // 干扰项：属于 other 项目，但标题与正文都提到目标项目名 alpha
      const foreign = engine.docs.upsert({
        title: "Alpha migration retrospective",
        description: "How the alpha rollout went in another project",
        body: "# Alpha\n\nalpha alpha rollout notes that mention the target project name only in text.",
        project: "other",
      });
      // 正向项 1：project 字段归属 alpha
      const byProject = engine.runtime.add({
        content: "alpha rollout checklist owned by the target project",
        project: "alpha",
        tier: "L1",
        kind: "decision",
      });
      // 正向项 2：project 为 other，但 spaceId 归属 alpha
      const bySpace = engine.runtime.add({
        content: "alpha deployment guardrail recorded under the target space",
        project: "other",
        spaceId: "alpha",
        tier: "L1",
        kind: "fact",
      });
      // personal 条目保持可见
      const personal = engine.runtime.add({
        content: "alpha personal preference note",
        project: "personal",
        tier: "L1",
        kind: "fact",
      });

      const hits = engine.search.search("alpha", { project: "alpha", recordHit: false, limit: 20 });
      const ids = hits.map((h) => h.id);
      assert.ok(!ids.includes(foreign.document.id), "foreign project item must not be admitted by title/body text");
      assert.ok(ids.includes(byProject.entry.id), "item whose project equals target project must be returned");
      assert.ok(ids.includes(bySpace.entry.id), "item whose spaceId equals target project must be returned");
      assert.ok(ids.includes(personal.entry.id), "personal items must remain visible under project filter");

      // 无项目过滤时干扰项仍可被检索，证明上面的排除来自项目过滤而非索引缺失
      const allHits = engine.search.search("alpha", { recordHit: false, limit: 20 });
      assert.ok(allHits.some((h) => h.id === foreign.document.id));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("M8 + M4: repeated exposure does not boost score, adoption does, and audit records memory_adoption", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v68-m8-"));
    try {
      const engine = new MemloomEngine(tmp);
      const query = "zephyrquartz";
      const fact = engine.runtime.add({
        content: "zephyrquartz rollout decision: enable the strict recall gate",
        project: "alpha",
        tier: "L1",
        kind: "decision",
      });
      const doc = engine.docs.upsert({
        title: "Zephyrquartz rollout notes",
        description: "zephyrquartz rollout reference",
        body: "# Zephyrquartz\n\nzephyrquartz rollout details for the target project.",
        project: "alpha",
      });

      const baseline = engine.search.search(query, { project: "alpha", recordHit: false, limit: 10 });
      const baselineHit = baseline.find((h) => h.id === fact.entry.id);
      assert.ok(baselineHit, "target fact should be recalled before adoption");
      const baselineScore = baselineHit.score;

      // 多次默认 search（recordHit 默认 true）只累计曝光 hits，不应提高强化分
      for (let i = 0; i < 3; i++) {
        engine.search.search(query, { project: "alpha", limit: 10 });
      }
      const afterHits = engine.search.search(query, { project: "alpha", recordHit: false, limit: 10 });
      const afterHitsHit = afterHits.find((h) => h.id === fact.entry.id);
      assert.ok(afterHitsHit, "target fact should still be recalled after exposures");
      assert.ok(Number(afterHitsHit.meta?.hits ?? 0) >= 3, "exposure hits should still be counted");
      assert.ok(
        Math.abs(afterHitsHit.score - baselineScore) < 0.01,
        `exposure alone must not change score: before=${baselineScore}, after=${afterHitsHit.score}`,
      );

      const adoption = engine.recordMemoryAdoption(
        [fact.entry.id, doc.document.id, "missing-id"],
        "user accepted the recommendation in turn 3",
      );
      assert.equal(adoption.adopted, 2, "only existing runtime/document ids should be adopted");

      const afterAdopt = engine.search.search(query, { project: "alpha", recordHit: false, limit: 10 });
      const afterAdoptHit = afterAdopt.find((h) => h.id === fact.entry.id);
      assert.ok(afterAdoptHit, "target fact should still be recalled after adoption");
      assert.ok(
        afterAdoptHit.score > baselineScore,
        `adoption must increase score: before=${baselineScore}, after=${afterAdoptHit.score}`,
      );
      assert.ok(Number(afterAdoptHit.meta?.hits ?? 0) >= 3, "adoption must preserve existing exposure hits");

      const receipts = engine.audit.list(20);
      const adoptionReceipt = receipts.find((r) => r.operation === "memory_adoption");
      assert.ok(adoptionReceipt, "audit should contain a memory_adoption receipt");
      assert.equal(adoptionReceipt.ok, true);
      assert.equal(adoptionReceipt.sourceAgent, "memloom-adoption");
      assert.ok(adoptionReceipt.hitIds?.includes(fact.entry.id));
      assert.ok(adoptionReceipt.hitIds?.includes(doc.document.id));
      assert.ok(!adoptionReceipt.hitIds?.includes("missing-id"));
      assert.ok(adoptionReceipt.summary.includes("user accepted the recommendation"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("M3: compileView passes recallReason through to the compiled context view", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v68-m3-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.runtime.add({
        content: "alpha recall reason probe memory",
        project: "alpha",
        tier: "L1",
        kind: "fact",
      });
      const view = engine.compileView({
        project: "alpha",
        sessionId: "sess-v68-recall-reason",
        query: "alpha recall reason probe",
        recallReason: "turn",
      });
      assert.equal(view.recallReason, "turn");

      const viewWithoutReason = engine.compileView({ project: "alpha", sessionId: "sess-v68-recall-reason" });
      assert.equal(viewWithoutReason.recallReason, undefined);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

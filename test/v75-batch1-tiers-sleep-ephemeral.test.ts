import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createMemloomDispatcher,
  isEphemeralSpaceId,
  isInternalOrEphemeralWorkspace,
  MemloomEngine,
  type FactRecord,
} from "../src/index.js";

describe("Memloom v7.5 Batch 1 (P0): Tier Budget Semantics, Auto-Sleep, L2/L3 Archival & Ephemeral Space Cleanup", () => {
  it("computes global effective L1 budget, peak space, L0 all-pinned overflow, and digest/doc counts accurately", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v75-wm-"));
    try {
      const engine = new MemloomEngine(tmp);
      assert.equal(engine.settings.get().tiers.l0BudgetBytes, 8192);
      assert.equal(engine.settings.get().tiers.l1BudgetBytes, 16384);

      engine.settings.update({
        writePolicy: "auto",
        tiers: { l0BudgetBytes: 256, l1BudgetBytes: 1024, autoSleepConsolidate: true },
      });

      engine.runtime.add({
        content: "A".repeat(300),
        spaceId: "personal",
        tier: "L0",
        kind: "guardrail",
        pinned: true,
      });

      engine.runtime.add({ content: "Alpha workspace architectural rule one.", spaceId: "alpha", tier: "L1", kind: "decision" });
      engine.runtime.add({ content: "Beta workspace deployment rule two with extra detail.", spaceId: "beta", tier: "L1", kind: "decision" });
      engine.docs.upsert({
        title: "[Cognitive Digest] alpha — Summary",
        body: "Consolidated digest body.",
        spaceId: "alpha",
        project: "alpha",
        tags: ["sleep-digest", "alpha"],
      });
      const archived = engine.docs.upsert({
        title: "Old Archived Doc",
        body: "Archived content.",
        spaceId: "alpha",
        project: "alpha",
      });
      engine.docs.archive(archived.document.id);
      engine.runtime.add({ content: "Retired cold fact", spaceId: "alpha", tier: "L3", kind: "fact" });

      const globalStats = engine.compiler.getTierStats();
      assert.equal(globalStats.l0AllPinnedOverflow, true);
      assert.equal(globalStats.l1ActiveSpaces, 2);
      assert.equal(globalStats.l1EffectiveBudgetBytes, 2048);
      assert.equal(globalStats.l1PeakSpaceId, "beta");
      assert.equal(globalStats.l2DigestCount, 1);
      assert.equal(globalStats.l3FactCount, 1);
      assert.equal(globalStats.l3DocCount, 1);

      const alphaStats = engine.compiler.getTierStats("alpha");
      assert.equal(alphaStats.l1EffectiveBudgetBytes, 1024);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("synthesizes sleep digest for personal space and demotes >30d 0-hit unpinned L2 facts to L3", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v75-sleep-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.settings.update({ writePolicy: "auto" });

      for (let i = 1; i <= 4; i++) {
        engine.runtime.add({
          content: `Personal durable collaboration preference number ${i} for coding style and reviews.`,
          spaceId: "personal",
          domain: "personal",
          tier: "L2",
          kind: "preference",
        });
      }

      const oldCold = engine.runtime.add({
        content: "Stale unpinned L2 note that should move to L3 after 30 days with zero hits.",
        spaceId: "proj-a",
        domain: "proj-a",
        tier: "L2",
        kind: "fact",
        pinned: false,
      }).entry;
      const oldPinned = engine.runtime.add({
        content: "Old pinned L2 note that must never be archived to L3.",
        spaceId: "proj-a",
        domain: "proj-a",
        tier: "L2",
        kind: "fact",
        pinned: true,
      }).entry;

      const oldIso = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
      for (const id of [oldCold.id, oldPinned.id]) {
        const recPath = engine.repo.recordPath("facts", id);
        const rec = JSON.parse(fs.readFileSync(recPath, "utf8")) as FactRecord;
        fs.writeFileSync(recPath, `${JSON.stringify({ ...rec, createdAt: oldIso, updatedAt: oldIso }, null, 2)}\n`, "utf8");
      }

      const report = engine.sleep.runSleepCycle({ dryRun: false, archiveStaleFactDays: 30 });
      assert.ok(
        report.synthesizedDigestNotes.some((n) => n.spaceId === "personal"),
        "Sleep cycle should synthesize digest for personal space when >= 4 facts exist",
      );
      assert.ok((report.archivedL2FactsToL3 ?? 0) >= 1, "Unpinned 45d 0-hit L2 fact must archive to L3");
      assert.equal(engine.runtime.get(oldCold.id)?.tier, "L3");
      assert.equal(engine.runtime.get(oldPinned.id)?.tier, "L2");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs BackgroundWorkerQueue.startAutoSleep only when enabled and respects lastSleepAt cooldown", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v75-autosleep-"));
    try {
      const engine = new MemloomEngine(tmp);
      let runs = 0;

      // Disabled -> never runs
      engine.settings.update({ tiers: { autoSleepConsolidate: false } });
      engine.queue.startAutoSleep(() => {
        runs++;
      }, 25, 500, 1000);
      await new Promise((r) => setTimeout(r, 90));
      engine.queue.stopAutoSleep();
      assert.equal(runs, 0);

      // Enabled but within cooldown -> skipped
      engine.settings.update({
        tiers: { autoSleepConsolidate: true },
        lastSleepAt: new Date().toISOString(),
      });
      engine.queue.startAutoSleep(() => {
        runs++;
      }, 25, 500, 60_000);
      await new Promise((r) => setTimeout(r, 90));
      engine.queue.stopAutoSleep();
      assert.equal(runs, 0);

      // Enabled & past cooldown -> executes
      engine.settings.update({
        tiers: { autoSleepConsolidate: true },
        lastSleepAt: new Date(Date.now() - 120_000).toISOString(),
      });
      engine.queue.startAutoSleep(() => {
        runs++;
        return { detail: "ok" };
      }, 25, 500, 60_000);
      await new Promise((r) => setTimeout(r, 120));
      engine.queue.stopAutoSleep();
      assert.equal(runs, 1);
      assert.equal(engine.queue.getStatus().lastAutoSleepResult, "ok");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("blocks ephemeral/timestamp/temp workspaces and safely migrates records on cleanup_ephemeral", async () => {
    assert.equal(isEphemeralSpaceId("2026-12-19-15-01-58"), true);
    assert.equal(isEphemeralSpaceId("2026-12-22"), true);
    assert.equal(isEphemeralSpaceId("tmp"), true);
    assert.equal(isEphemeralSpaceId("pull-request-review"), true);
    assert.equal(isEphemeralSpaceId("memloom"), false);
    assert.equal(isEphemeralSpaceId("personal"), false);
    // Bare temp roots, hidden .tmp, scratch, worktrees, and timestamped folders remain blocked
    assert.equal(isInternalOrEphemeralWorkspace("/tmp"), true);
    assert.equal(isInternalOrEphemeralWorkspace("C:\\Users\\demo\\AppData\\Local\\Temp"), true);
    assert.equal(isInternalOrEphemeralWorkspace("C:\\Users\\demo\\.tmp\\scratch-repo"), true);
    assert.equal(isInternalOrEphemeralWorkspace("C:\\Users\\demo\\scratch\\experiment"), true);
    assert.equal(isInternalOrEphemeralWorkspace("E:\\project\\maple\\2026-12-19-15-01-58"), true);
    assert.equal(isInternalOrEphemeralWorkspace("/home/dev/repo/worktrees/pr-42"), true);
    // Project/test subdirectories nested under Linux or Windows os.tmpdir() must remain allowed
    assert.equal(isInternalOrEphemeralWorkspace("/tmp/memloom-v20-full-loop-xyz/demo-service"), false);
    assert.equal(
      isInternalOrEphemeralWorkspace("C:\\Users\\Admin\\AppData\\Local\\Temp\\memloom-v20-full-loop-xyz\\demo-service"),
      false,
    );
    assert.equal(isInternalOrEphemeralWorkspace("E:\\project\\maple\\memloom"), false);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v75-ephemeral-"));
    try {
      const dispatcher = createMemloomDispatcher({ vaultHome: tmp });
      const engine = dispatcher.getEngine();
      engine.runtime.add({
        content: "Temporary investigation note inside timestamped folder.",
        spaceId: "2026-12-19-15-01-58",
        domain: "2026-12-19-15-01-58",
        tier: "L1",
      });
      engine.spaces.upsert({ id: "empty-scratch", name: "Empty Scratch" });
      engine.spaces.upsert({ id: "real-project", name: "Real Project", autoSeededAt: new Date().toISOString() });

      const preview = engine.spaces.cleanupEphemeralSpaces({ dryRun: true });
      assert.ok(preview.cleanedSpaces.includes("2026-12-19-15-01-58"));
      assert.ok(preview.cleanedSpaces.includes("empty-scratch"));
      assert.ok(!preview.cleanedSpaces.includes("real-project"));
      assert.equal(preview.factsMoved, 1);

      const res = await dispatcher.callTool("memloom_app_space_action", { op: "cleanup_ephemeral" });
      assert.ok(!res.isError);
      const data = res.structuredContent as { targetSpaceId: string; factsMoved: number; cleanedSpaces: string[] };
      assert.equal(data.targetSpaceId, "legacy-ephemeral");
      assert.equal(data.factsMoved, 1);
      assert.equal(engine.spaces.isRecallEnabled("legacy-ephemeral"), false);
      assert.equal(engine.runtime.list({ spaceId: "legacy-ephemeral" }).length, 1);
      assert.ok(engine.spaces.get("real-project"));
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("triggers immediate governTiers spillover when tiers budgets are updated via memloom_app_settings_update", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v75-govern-"));
    try {
      const dispatcher = createMemloomDispatcher({ vaultHome: tmp });
      const engine = dispatcher.getEngine();
      engine.settings.update({ writePolicy: "auto", tiers: { l1BudgetBytes: 16384 } });

      for (let i = 0; i < 4; i++) {
        engine.runtime.add({
          content: `Budget spillover test item #${i}: ${"X".repeat(260)}`,
          spaceId: "spill-test",
          domain: "spill-test",
          tier: "L1",
          importance: 0.4 + i * 0.1,
        });
      }
      assert.equal(engine.runtime.list({ spaceId: "spill-test", tier: "L1" }).length, 4);

      const res = await dispatcher.callTool("memloom_app_settings_update", {
        tiers: { l1BudgetBytes: 512 },
      });
      assert.ok(!res.isError);

      const afterL1 = engine.runtime.list({ spaceId: "spill-test", tier: "L1" });
      const afterL2 = engine.runtime.list({ spaceId: "spill-test", tier: "L2" });
      assert.ok(afterL2.length >= 2, `Expected immediate L1->L2 spillover, got L2=${afterL2.length}`);
      assert.ok(afterL1.length <= 2, `Expected L1 trimmed to fit 512B budget, got L1=${afterL1.length}`);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

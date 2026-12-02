import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  loadWorkspaceTeamPack,
  MemloomEngine,
  runRecallBenchmark,
  scaffoldTeamPack,
} from "../src/index.js";

describe("Memloom v4.0 M4: Background Queue, Team Pack (.mnemon/team/), and Recall Benchmark", () => {
  it("debounces embedding backfill and pauses background auto-sync on 3-way true conflicts", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-q-"));
    try {
      const vaultA = path.join(tmp, "vaultA");
      const vaultB = path.join(tmp, "vaultB");
      const syncFolder = path.join(tmp, "cloud-folder");
      fs.mkdirSync(syncFolder, { recursive: true });

      const engA = new MemloomEngine(vaultA);
      const engB = new MemloomEngine(vaultB);

      engA.settings.update({
        embedding: { provider: "ollama", endpoint: "http://127.0.0.1:11434", model: "nomic-embed-text" },
        sync: { provider: "folder", enabled: true, folderPath: syncFolder, e2eeEnabled: false, autoSyncMinutes: 5 },
      });
      engB.settings.update({
        sync: { provider: "folder", enabled: true, folderPath: syncFolder, e2eeEnabled: false },
      });

      const factA = engA.smartWriteFact({
        content: "Background queue auto-embeds and safely syncs clean writes.",
        domain: "personal",
        tier: "L1",
      }).entry!;

      // Test debounced backfill with mock embedding endpoint
      const mockEmbedFetch = (async () => ({
        ok: true,
        status: 200,
        json: async () => ({ embeddings: [[0.5, 0.5, 0.5, 0.5]] }),
      })) as unknown as typeof fetch;

      engA.queue.scheduleEmbeddingBackfill(20, mockEmbedFetch);
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(engA.queue.getStatus().lastBackfillEmbedded! >= 1, true);

      // 1. Clean initial push + fast-forward pull on B
      const tickA = await engA.queue.runAutoSyncTick();
      assert.equal(tickA.ran, true);
      assert.equal(tickA.pausedConflict, false);
      assert.ok(tickA.pushed >= 1);

      await engB.sync.syncNow({ direction: "pull" });
      assert.ok(engB.runtime.get(factA.id));

      // 2. Induce true 3-way conflict (B edits & pushes, A edits offline)
      engB.runtime.update(factA.id, { content: "Device B version of the shared convention." });
      await engB.sync.syncNow({ direction: "push" });

      engA.runtime.update(factA.id, { content: "Device A offline conflicting edit." });
      const conflictTick = await engA.queue.runAutoSyncTick();
      assert.equal(conflictTick.pausedConflict, true);
      assert.equal(engA.queue.getStatus().pausedDueToConflict, true);
      // Device A local data & remote Device B data both remain untouched!
      assert.ok(engA.runtime.get(factA.id)?.content.includes("Device A offline"));

      engA.queue.stop();
      engB.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("loads read-only repository .mnemon/team/ Team Packs into ContextCompiler & SearchEngine without mutating repo files", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-team-"));
    try {
      const ws = path.join(tmp, "team-proj");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(ws, { recursive: true });

      const init = scaffoldTeamPack(ws);
      assert.equal(init.createdFiles.length, 2);

      // Add custom team memory JSON & extra rule
      fs.writeFileSync(
        path.join(init.teamDir, "memories.json"),
        JSON.stringify({ version: 1, entries: [{ content: "Team uses pnpm@9 workspace protocol.", importance: "critical" }] }),
        "utf8",
      );

      const loaded = loadWorkspaceTeamPack(ws);
      assert.ok(loaded);
      assert.ok(loaded.facts.length >= 3);
      assert.equal(loaded.docs.length, 1);

      const engine = new MemloomEngine(vault, ws);
      const view = engine.compileView({ project: "team-proj", workspacePath: ws, isSubagent: true });
      assert.ok((view.teamFactsCount ?? 0) >= 3);
      assert.ok(view.renderedMarkdown.includes("## [TEAM] Repository Shared Memory (Read-Only)"));
      assert.ok(view.renderedMarkdown.includes("pnpm@9 workspace protocol"));

      const hits = engine.search.search("pnpm workspace protocol", { project: "team-proj", workspacePath: ws, recordHit: false });
      assert.ok(hits.length >= 1);
      assert.equal(hits[0].meta?.teamPack, true);
      assert.equal(hits[0].meta?.readOnly, true);

      // Verify personal vault didn't duplicate team-pack records into mutable repo
      assert.equal(engine.runtime.list().filter((f) => f.sourceAgent === "team-pack").length, 0);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("passes bilingual recall quality and snapshot-freeze determinism benchmark targets", async () => {
    const rep = await runRecallBenchmark();
    assert.ok(rep.corpusSize >= 18);
    assert.equal(rep.snapshotFreezeStable, true);
    assert.ok(rep.metrics.strictV1.precisionAt3 >= 0.7, `Expected P@3 >= 0.7, got ${rep.metrics.strictV1.precisionAt3}`);
    assert.ok(rep.metrics.strictV1.recallAt5 >= 0.7, `Expected R@5 >= 0.7, got ${rep.metrics.strictV1.recallAt5}`);
    assert.ok(rep.metrics.strictV1.mrr >= 0.7, `Expected MRR >= 0.7, got ${rep.metrics.strictV1.mrr}`);
    assert.ok(
      rep.metrics.strictV1.noiseRejectionRate >= 0.5,
      `Expected noiseRejectionRate >= 0.5, got ${rep.metrics.strictV1.noiseRejectionRate}`,
    );
  });
});

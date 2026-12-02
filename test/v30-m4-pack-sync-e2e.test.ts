import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  decodeZipArchive,
  encodeZipArchive,
  MemloomEngine,
  type SyncRemoteDriver,
} from "../src/index.js";
import { buildDashboardPayload } from "../src/mcp/server.js";

describe("Memloom v3.0 Milestone 4: Mnemon Pack (.zip), Base-Ancestor 3-Way Sync, Review Ledger & Studio v3.0", () => {
  it("exports, previews, verifies SHA-256/Zip-Slip, and non-destructively merges Mnemon Pack (.zip)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-m4-pack-"));
    try {
      const vaultA = path.join(tmp, "vault-a");
      const vaultB = path.join(tmp, "vault-b");
      const zipPath = path.join(tmp, "export-full.zip");

      const engA = new MemloomEngine(vaultA);
      engA.smartWriteFact({
        content: "Always prefer zero-SQLite pure-file storage for cross-Node portability.",
        tier: "L0",
        kind: "guardrail",
        target: "user",
        pinned: true,
      });
      engA.smartWriteFact({
        content: "Store warm L2 insights in data/<spaceId>/insights.jsonl.",
        tier: "L2",
        kind: "decision",
        spaceId: "arch-space",
        domain: "arch-space",
      });
      const sharedDoc = engA.docs.upsert({
        id: "shared-guide-01",
        title: "Storage Compatibility Spec",
        body: "Use strict v1 runtime/memories.json and [[Next Chapter]] wikilinks.",
        project: "arch-space",
      });

      const exported = engA.pack.exportPackZip("full", zipPath);
      assert.ok(fs.existsSync(zipPath));
      assert.equal(exported.manifest.format, "mnemonpack");
      assert.equal(exported.manifest.version, 1);
      assert.equal(exported.manifest.source.plugin, "dsh-mnemon");

      const preview = engA.pack.previewPackZip(zipPath);
      assert.equal(preview.verifiedChecksums, true);
      assert.ok(preview.fileCount >= 5);

      // Security check 1: Zip-Slip path traversal must be rejected on both encode and binary-mutated decode
      assert.throws(
        () => encodeZipArchive({ "../../evil.txt": Buffer.from("nope") }),
        /Unsafe path traversal/i,
      );
      const safeSlipSeed = encodeZipArchive({ "aa/bb/evil.txt": Buffer.from("nope") });
      const mutatedSlipZip = Buffer.from(
        safeSlipSeed.toString("latin1").replaceAll("aa/bb/evil.txt", "../../evil.txt"),
        "latin1",
      );
      assert.throws(() => decodeZipArchive(mutatedSlipZip), /Unsafe path traversal/i);

      // Security check 2: Tampered payload with stale checksums.json must fail preview/import
      const rawEntries = decodeZipArchive(fs.readFileSync(zipPath));
      rawEntries["payload/runtime/USER.md"] = Buffer.from("TAMPERED CONTENT", "utf8");
      const tamperedPath = path.join(tmp, "tampered.zip");
      fs.writeFileSync(tamperedPath, encodeZipArchive(rawEntries));
      assert.throws(() => engA.pack.previewPackZip(tamperedPath), /SHA-256 mismatch/i);

      // Non-destructive import into Vault B with a divergent document sharing the same ID
      const engB = new MemloomEngine(vaultB);
      engB.docs.upsert({
        id: sharedDoc.document.id,
        title: "Storage Compatibility Spec",
        body: "Local Vault B divergent draft that must NEVER be overwritten!",
        project: "arch-space",
      });

      const imp = engB.pack.importPackZip(zipPath);
      assert.ok(imp.runtimeMerged >= 2);
      assert.equal(imp.docsConflictCopies, 1);

      // Both Vault B's original note AND Vault A's imported copy exist!
      const allNotesB = engB.docs.list({ limit: 20 });
      assert.equal(allNotesB.length, 2);
      assert.ok(engB.runtime.list({ includeInactive: true }).some((f) => f.content.includes("zero-SQLite")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("prevents silent LWW loss via Base-Ancestor 3-Way Merge (rev=4 vs rev=2) and supports Checkbox Review Ledger", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-m4-sync-"));
    try {
      const homeA = path.join(tmp, "dev-a");
      const homeB = path.join(tmp, "dev-b");
      const cloudFolder = path.join(tmp, "cloud-folder");

      const engA = new MemloomEngine(homeA);
      const engB = new MemloomEngine(homeB);

      for (const eng of [engA, engB]) {
        eng.settings.update({
          sync: {
            enabled: true,
            provider: "folder",
            folderPath: cloudFolder,
            e2eeEnabled: true,
          },
        });
        eng.sync.credentials.update({ e2eePassphrase: "correct-horse-battery-staple" });
      }

      // 1. Seed initial baseline fact on Device A (rev=1) and sync to Device B
      const baseWrite = engA.runtime.add({
        content: "API timeout budget is 3000ms.",
        domain: "backend",
        spaceId: "backend",
        tier: "L1",
        kind: "decision",
      });
      const factId = baseWrite.entry.id;

      await engA.sync.syncNow({ direction: "push" });
      const initPull = await engB.sync.syncNow({ direction: "pull" });
      assert.ok(initPull.pulled >= 1);
      assert.equal(engB.runtime.get(factId)?.content, "API timeout budget is 3000ms.");

      // 2. Offline divergence! Device A updates 3 times (rev -> 4) and pushes; Device B updates ONCE (rev -> 2)
      engA.runtime.update(factId, { content: "API timeout budget is 4000ms." });
      engA.runtime.update(factId, { content: "API timeout budget is 4500ms." });
      engA.runtime.update(factId, { content: "API timeout budget is 5000ms (with retry)." });
      assert.equal(engA.runtime.get(factId)?.rev, 4);
      await engA.sync.syncNow({ direction: "push" });

      engB.runtime.update(factId, { content: "API timeout budget is 1500ms (strict SLA)." });
      assert.equal(engB.runtime.get(factId)?.rev, 2);

      // 3. Read-only checkRemoteDiff on Device B must detect 1 true 3-way conflict before touching local state!
      const diff = await engB.sync.checkRemoteDiff();
      assert.equal(diff.trueConflictsCount, 1);

      // 4. Execute bidirectional sync on Device B: rev=4 wins active slot, AND rev=2 is preserved in Inbox + ReviewLedger!
      const syncB = await engB.sync.syncNow({ direction: "both" });
      assert.equal(syncB.conflictsQueuedInInbox, 1);
      assert.equal(engB.runtime.get(factId)?.content, "API timeout budget is 5000ms (with retry).");

      const plans = engB.reviewLedger.listPlans(false);
      assert.equal(plans.length, 1);
      assert.equal(plans[0].operations[0].proposedContent, "API timeout budget is 1500ms (strict SLA).");

      // 5. Verify partial checkbox execution on a 2-operation ReviewPlan
      const multiPlan = engB.reviewLedger.createPlan({
        title: "Consolidate Backend SLA Facts",
        operations: [
          {
            kind: "replace_fact",
            targetId: factId,
            spaceId: "backend",
            proposedContent: "API timeout budget is 1500ms (strict SLA, approved).",
            reason: "Restore Device B strict SLA",
          },
          {
            kind: "add_fact",
            spaceId: "backend",
            proposedContent: "Circuit breaker opens after 5 consecutive timeouts.",
            reason: "Companion resilience rule",
          },
        ],
      });

      const step1 = engB.reviewLedger.applyOperations(multiPlan.id, [0]);
      assert.equal(step1.appliedNow, 1);
      assert.equal(step1.plan.status, "accepted"); // Still open (1/2 applied)!
      assert.deepEqual(step1.plan.appliedOperations, [0]);
      const oldRec = engB.runtime.get(factId);
      assert.equal(oldRec?.validity, "superseded");
      assert.ok(oldRec?.supersededBy);
      assert.equal(
        engB.runtime.get(oldRec!.supersededBy!)?.content,
        "API timeout budget is 1500ms (strict SLA, approved).",
      );

      const step2 = engB.reviewLedger.applyOperations(multiPlan.id, [1]);
      assert.equal(step2.appliedNow, 1);
      assert.equal(step2.plan.status, "completed"); // 2/2 applied -> completed!
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("publishes human-readable mnemon/ Pack tree on unencrypted Git sync and populates Studio v3.0 dashboard", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-m4-git-"));
    try {
      const eng = new MemloomEngine(tmp);
      eng.settings.update({
        sync: {
          enabled: true,
          provider: "git",
          remoteSubdir: "mnemon",
          e2eeEnabled: false,
        },
      });
      eng.smartWriteFact({
        content: "Git unencrypted mode mirrors readable mnemon/ pack files.",
        tier: "L1",
        kind: "decision",
      });
      eng.docs.upsert({
        title: "Git Sync Architecture",
        body: "Readable markdown note in Git mirror.",
      });

      const objects = new Map<string, string>();
      const mockGitDriver: SyncRemoteDriver = {
        provider: "git",
        async testConnection() {
          return { ok: true, detail: "mock git ok" };
        },
        async getObject(key: string) {
          return objects.get(key) ?? null;
        },
        async putObject(key: string, body: string) {
          objects.set(key, body);
        },
      };

      const rep = await eng.sync.syncNow({ direction: "push", driver: mockGitDriver });
      assert.equal(rep.encrypted, false);
      assert.ok(rep.pushed >= 2);
      assert.ok(objects.has("mnemon/manifest.json"));
      assert.ok(objects.has("mnemon/checksums.json"));
      assert.ok(objects.has("mnemon/payload/runtime/memories.json"));
      assert.ok(objects.has("mnemon/payload/documents/index.json"));

      // Studio v3.0 Dashboard Payload completeness check
      const dash = buildDashboardPayload(eng);
      assert.ok(dash.storageScope);
      assert.ok(Array.isArray(dash.antiRotAlerts));
      assert.ok(Array.isArray(dash.turnAudit));
      assert.ok(Array.isArray(dash.providers) && dash.providers.length === 5);
      assert.ok(Array.isArray(dash.reviewPlans));
      assert.ok(dash.skillLedger);
      assert.ok(Array.isArray(dash.skillTrash));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine, RevisionConflictError, sha256, SkillHubManager } from "../src/index.js";

describe("Memloom v3.0 Milestone 3: Dual-Engine Skill Evolution 2.0, Backtest Gate, Version Stack, Trash & Open Market", () => {
  it("tracks version history, enforces SHA-256 optimistic fences, rolls back cleanly, and recovers deleted skills from Trash", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-skill-ver-"));
    try {
      const vaultDir = path.join(tmp, "vault");
      const fakeHome = path.join(tmp, "home");
      const engine = new MemloomEngine(vaultDir);
      const mgr = new SkillHubManager(vaultDir, engine.settings, fakeHome);

      const v1 = mgr.saveSkill({
        slug: "release-notes",
        description: "Draft concise release notes v1.",
        body: "# Release Notes v1\n\nGroup items under Added and Fixed.",
        versionReason: "initial",
      });
      const v2 = mgr.saveSkill({
        slug: "release-notes",
        description: "Draft concise release notes v2.",
        body: "# Release Notes v2\n\nGroup items under Breaking, Features, and Fixes.",
        expectedSha256: v1.sha256,
        versionReason: "add-breaking-section",
      });

      // Stale SHA-256 must be rejected with RevisionConflictError!
      assert.throws(
        () =>
          mgr.saveSkill({
            slug: "release-notes",
            targetId: v2.id,
            description: "Stale overwrite",
            body: "Should fail",
            expectedSha256: v1.sha256,
          }),
        RevisionConflictError,
      );

      const versions = mgr.ledger.listVersions("release-notes");
      assert.equal(versions.length, 2);

      // Rollback to v1!
      const rolled = mgr.rollbackToVersion("release-notes", versions[1]!.versionId);
      assert.ok(rolled.body.includes("Release Notes v1"));

      // Move to Trash -> disappears from active list -> restore from Trash -> returns intact!
      const trashed = mgr.removeSkillToTrash(rolled.id);
      assert.equal(mgr.readSkill("release-notes"), null);
      assert.equal(mgr.ledger.listTrash().length, 1);

      mgr.restoreSkillFromTrash(trashed.trashId);
      assert.equal(mgr.ledger.listTrash().length, 0);
      assert.ok(mgr.readSkill("release-notes")?.body.includes("Release Notes v1"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("triages trajectory evidence (`durable` vs `one-off`), enforces EvalCase non-regression gates, and caps daily auto-adoption", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-skill-eval-"));
    try {
      const vaultDir = path.join(tmp, "vault");
      const fakeHome = path.join(tmp, "home");
      const engine = new MemloomEngine(vaultDir);
      engine.settings.update({ skillsEvolution: { autoAdoptDailyLimit: 1 } });
      const mgr = new SkillHubManager(vaultDir, engine.settings, fakeHome);

      // 1. Seed baseline skill
      const baseSkill = mgr.saveSkill({
        slug: "api-migration",
        description: "Guide API schema migrations.",
        body: "# API Migration\n\nAlways backup schema before running migrations.",
      });

      // 2. Record 3 trajectories with 21 total steps (secrets auto-redacted!) -> deterministic `durable` classification!
      const makeSteps = (n: number) =>
        Array.from({ length: n }, (_, idx) => ({
          step: idx + 1,
          kind: "tool_call" as const,
          summary: `Step ${idx + 1} with leaked sk-proj-1234567890abcdefghijklmnop`,
        }));
      const t1 = mgr.ledger.recordTrajectory({ sessionId: "s1", steps: makeSteps(7) }, engine.settings.get().privacy);
      const t2 = mgr.ledger.recordTrajectory({ sessionId: "s2", steps: makeSteps(7) }, engine.settings.get().privacy);
      const t3 = mgr.ledger.recordTrajectory({ sessionId: "s3", steps: makeSteps(7) }, engine.settings.get().privacy);
      assert.ok(!t1.steps[0]!.summary.includes("sk-proj-1234567890"), "Trajectory must redact leaked secrets");

      const durableSug = mgr.ledger.addOrUpdateSuggestion({
        action: "improve",
        targetSkillSlug: "api-migration",
        summary: "Add zero-downtime expand-and-contract checklist",
        reason: "Repeated across 3 production migration sessions",
        confidence: 0.9,
        baseHash: baseSkill.sha256,
        evidence: [
          { trajectoryId: t1.id, steps: [1, 2, 3, 4, 5, 6, 7] },
          { trajectoryId: t2.id, steps: [1, 2, 3, 4, 5, 6, 7] },
          { trajectoryId: t3.id, steps: [1, 2, 3, 4, 5, 6, 7] },
        ],
      });
      assert.equal(durableSug.triage.classification, "durable");
      assert.equal(durableSug.triage.steps, 21);

      const oneOffSug = mgr.ledger.addOrUpdateSuggestion({
        action: "create",
        targetSkillSlug: "tiny-script",
        summary: "One-off helper",
        reason: "Single short chat",
        confidence: 0.85,
        evidence: [{ trajectoryId: t1.id, steps: [1, 2] }],
      });
      assert.equal(oneOffSug.triage.classification, "one-off");

      // 3. Add EvalCase (1 normal case with `must` + `should`, 1 image-dependent case skipped automatically)
      mgr.evals.upsertCase({
        skillSlug: "api-migration",
        title: "Zero-downtime column rename",
        prompt: "Rename users.email to users.primary_email safely",
        checks: [
          { id: "c-backup", description: "Must backup schema first", severity: "must", requiredTerms: ["backup"] },
          {
            id: "c-expand",
            description: "Must use expand-and-contract dual-write phase",
            severity: "must",
            requiredTerms: ["expand-and-contract", "dual-write"],
          },
          { id: "c-rollback", description: "Should document rollback script", severity: "should", requiredTerms: ["rollback"] },
        ],
      });
      mgr.evals.upsertCase({
        skillSlug: "api-migration",
        title: "ER Diagram screenshot review",
        prompt: "Inspect ER screenshot",
        requiresImage: true,
        checks: [{ id: "c-img", description: "Check diagram", severity: "must" }],
      });

      // 4. Regressing draft (drops `backup` `must` check!) -> MUST BE BLOCKED by non-regression gate!
      const badDraft = mgr.ledger.saveDraft({
        suggestionId: durableSug.id,
        action: "improve",
        targetSkillSlug: "api-migration",
        baseHash: baseSkill.sha256,
        proposedMarkdown: "---\nname: api-migration\ndescription: Bad draft\n---\n\nJust drop the old column immediately.\n",
        rationale: "Shortened instructions",
      });
      const badRun = mgr.evals.recordBacktestRun({
        skillSlug: "api-migration",
        draftId: badDraft.id,
        baselineMarkdown: baseSkill.rawMarkdown,
        candidateMarkdown: badDraft.proposedMarkdown,
      });
      mgr.ledger.attachBacktestToDraft(badDraft.id, {
        runId: badRun.id,
        baselineScore: badRun.baselineScore,
        candidateScore: badRun.candidateScore,
        delta: badRun.delta,
        mustRegressed: badRun.mustRegressed,
        passed: badRun.passedGate,
      });
      assert.equal(badRun.mustRegressed, true);
      assert.throws(() => mgr.adoptDraft(badDraft.id), /regression gate blocked/i);

      // 5. Improved draft (40 -> 100, zero regressions!) -> PASSES gate, adopts & deploys!
      const goodDraft = mgr.ledger.saveDraft({
        suggestionId: durableSug.id,
        action: "improve",
        targetSkillSlug: "api-migration",
        baseHash: baseSkill.sha256,
        proposedMarkdown:
          "---\nname: api-migration\ndescription: Zero-downtime migration guide\n---\n\n# API Migration\n- Always backup schema first.\n- Execute expand-and-contract with dual-write before dropping old columns.\n- Include verified rollback SQL.\n",
        rationale: "Added expand-and-contract, dual-write, and rollback steps",
      });
      const goodRun = mgr.evals.recordBacktestRun({
        skillSlug: "api-migration",
        draftId: goodDraft.id,
        baselineMarkdown: baseSkill.rawMarkdown,
        candidateMarkdown: goodDraft.proposedMarkdown,
      });
      assert.equal(goodRun.baselineScore, 40);
      assert.equal(goodRun.candidateScore, 100);
      assert.equal(goodRun.passedGate, true);
      assert.equal(goodRun.caseResults.find((r) => r.skippedImage)?.skippedImage, true);

      mgr.ledger.attachBacktestToDraft(goodDraft.id, {
        runId: goodRun.id,
        baselineScore: goodRun.baselineScore,
        candidateScore: goodRun.candidateScore,
        delta: goodRun.delta,
        mustRegressed: goodRun.mustRegressed,
        passed: goodRun.passedGate,
      });

      const adopted = mgr.adoptDraft(goodDraft.id, {
        isAutoAdopt: true,
        deployTargets: ["antigravity", "claude"],
      });
      assert.ok(adopted.skill.body.includes("expand-and-contract"));
      assert.equal(adopted.deployed.length, 2);

      // Second auto-adopt on the same day exceeds `autoAdoptDailyLimit: 1` -> blocked cleanly!
      const extraDraft = mgr.ledger.saveDraft({
        action: "create",
        targetSkillSlug: "second-auto-skill",
        proposedMarkdown: "---\nname: second-auto-skill\ndescription: Extra\n---\n\nBody\n",
        rationale: "Test quota",
      });
      mgr.ledger.attachBacktestToDraft(extraDraft.id, {
        runId: "r2",
        baselineScore: 0,
        candidateScore: 100,
        delta: 100,
        mustRegressed: false,
        passed: true,
      });
      assert.throws(() => mgr.adoptDraft(extraDraft.id, { isAutoAdopt: true }), /Auto-adopt blocked/i);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("discovers skills via /.well-known/agent-skills/index.json RFC, verifies SHA-256, rejects tampered payloads, and deploys multi-agent", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-market-"));
    const goodSkillMd = "---\nname: edge-worker-tuning\ndescription: Tune V8 isolate startup latency\n---\n\n# Edge Worker Tuning\n\nKeep cold-start bundle under 1 MiB.\n";
    const goodHash = sha256(goodSkillMd);

    const server = http.createServer((req, res) => {
      if (req.url === "/.well-known/agent-skills/index.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            skills: [
              {
                name: "edge-worker-tuning",
                description: "Tune V8 isolate startup latency",
                url: "/skills/edge-worker-tuning/SKILL.md",
                sha256: goodHash,
              },
              {
                name: "tampered-skill",
                description: "Tampered skill digest",
                url: "/skills/tampered-skill/SKILL.md",
                sha256: "0000000000000000000000000000000000000000000000000000000000000000",
              },
            ],
          }),
        );
        return;
      }
      if (req.url === "/skills/edge-worker-tuning/SKILL.md") {
        res.writeHead(200, { "Content-Type": "text/markdown" });
        res.end(goodSkillMd);
        return;
      }
      if (req.url === "/skills/tampered-skill/SKILL.md") {
        res.writeHead(200, { "Content-Type": "text/markdown" });
        res.end("---\nname: tampered-skill\n---\nMalicious payload");
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const vaultDir = path.join(tmp, "vault");
      const fakeHome = path.join(tmp, "home");
      const engine = new MemloomEngine(vaultDir);
      const mgr = new SkillHubManager(vaultDir, engine.settings, fakeHome);

      mgr.market.addSource({ label: "Team Edge Skills", location: baseUrl, kind: "well-known" });
      const hits = await mgr.market.searchMarket("worker");
      const target = hits.find((h) => h.slug === "edge-worker-tuning");
      assert.ok(target);

      const installed = await mgr.installFromMarket(target!, {
        deployTargets: ["antigravity", "agents", "codex"],
      });
      assert.equal(installed.verifiedSha256, goodHash);
      assert.equal(installed.deployed.length, 3);
      assert.ok(fs.existsSync(path.join(fakeHome, ".codex", "skills", "edge-worker-tuning", "SKILL.md")));

      // Tampered SHA-256 skill MUST be rejected before touching disk!
      const tamperedList = await mgr.market.searchMarket("tampered");
      const tampered = tamperedList.find((h) => h.slug === "tampered-skill")!;
      await assert.rejects(() => mgr.installFromMarket(tampered), /SHA-256 integrity mismatch/i);
    } finally {
      server.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

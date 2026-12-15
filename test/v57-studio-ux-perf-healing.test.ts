import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine } from "../src/index.js";
import { buildDashboardPayload, createDashboardCache, createMemloomDispatcher } from "../src/mcp/dispatcher.js";

describe("Memloom v5.7: Studio Fixed Shell, 100x Dashboard Caching, Batch Self-Healing & Market UX", () => {
  it("caches heavy dashboard sections and invalidates immediately on writes or forceFresh", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v57-cache-"));
    try {
      const vault = path.join(tmp, "vault");
      const dispatcher = createMemloomDispatcher({ vaultHome: vault });
      const engine = dispatcher.getEngine();

      // Seed initial fact
      await dispatcher.callTool("memloom_remember", {
        content: "Initial architectural decision for v5.7 cache test.",
        project: "cache-proj",
        tier: "L1",
        kind: "decision",
      });

      const d1 = await dispatcher.callTool("memloom_app_dashboard", { spaceId: "cache-proj" });
      const sc1 = d1.structuredContent as Record<string, unknown>;
      assert.ok(Array.isArray(sc1.facts));
      assert.equal((sc1.facts as unknown[]).length, 1);

      // Warm cache call via buildDashboardPayload directly
      const cache = createDashboardCache();
      const first = buildDashboardPayload(engine, { spaceId: "cache-proj", cache });
      const second = buildDashboardPayload(engine, { spaceId: "cache-proj", cache });
      assert.equal(first.agents, second.agents, "Cached agents array reference should be reused on warm call");
      assert.equal(first.skills, second.skills, "Cached skills array reference should be reused on warm call");
      assert.equal(
        first.versionSummary,
        second.versionSummary,
        "Cached versionSummary reference should be reused on warm call",
      );

      // forceFresh bypasses cache and recomputes
      const forced = buildDashboardPayload(engine, { spaceId: "cache-proj", cache, forceFresh: true });
      assert.notEqual(first.agents, forced.agents, "forceFresh should bypass cached reference");

      // Mutating via dispatcher immediately invalidates affected buckets and reflects new data
      await dispatcher.callTool("memloom_remember", {
        content: "Second architectural guardrail recorded via dispatcher.",
        project: "cache-proj",
        tier: "L0",
        kind: "guardrail",
      });
      await dispatcher.callTool("memloom_app_skill_action", {
        op: "save",
        slug: "v57-cache-skill",
        name: "v57-cache-skill",
        description: "Skill created to test immediate cache invalidation",
        body: "# v57 Cache Skill\nVerify cache invalidation.",
      });
      await dispatcher.callTool("memloom_app_settings_update", {
        mainStrategy: "general",
      });

      const d2 = await dispatcher.callTool("memloom_app_dashboard", { spaceId: "cache-proj" });
      const sc2 = d2.structuredContent as Record<string, unknown>;
      assert.equal((sc2.facts as unknown[]).length, 2);
      assert.ok((sc2.skills as Array<{ slug: string }>).some((s) => s.slug === "v57-cache-skill"));
      assert.equal((sc2.settings as { mainStrategy?: string }).mainStrategy, "general");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports batch heal_all in memloom_anti_rot and accept_all/dismiss_all in memloom_app_inbox_action", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v57-batch-"));
    try {
      const ws = path.join(tmp, "repo");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(ws, "src", "old"), { recursive: true });
      fs.writeFileSync(path.join(ws, "src", "old", "alpha.ts"), "export const alpha = 1;\n", "utf8");
      fs.writeFileSync(path.join(ws, "src", "old", "beta.ts"), "export const beta = 2;\n", "utf8");

      const dispatcher = createMemloomDispatcher({ vaultHome: vault, workspacePath: ws });
      const engine = dispatcher.getEngine();

      engine.runtime.add({
        content: "Authentication middleware validates JWT tokens in src/old/alpha.ts",
        domain: "repo",
        spaceId: "repo",
        tier: "L1",
        anchors: ["src/old/alpha.ts"],
      });
      engine.runtime.add({
        content: "Database connection pool manager handles retries in src/old/beta.ts",
        domain: "repo",
        spaceId: "repo",
        tier: "L1",
        anchors: ["src/old/beta.ts"],
      });

      // Move both files to src/new/ so Anti-Rot detects 2 drifted anchors with suggestions
      fs.mkdirSync(path.join(ws, "src", "new"), { recursive: true });
      fs.renameSync(path.join(ws, "src", "old", "alpha.ts"), path.join(ws, "src", "new", "alpha.ts"));
      fs.renameSync(path.join(ws, "src", "old", "beta.ts"), path.join(ws, "src", "new", "beta.ts"));

      const scan = await dispatcher.callTool("memloom_anti_rot", { op: "scan", workspacePath: ws });
      const scanSc = scan.structuredContent as { driftedCount: number };
      assert.equal(scanSc.driftedCount, 2);

      const healAll = await dispatcher.callTool("memloom_anti_rot", { op: "heal_all", spaceId: "repo" });
      const healSc = healAll.structuredContent as { healedCount: number; remainingCount: number; healedIds: string[] };
      assert.equal(healSc.healedCount, 2);
      assert.equal(healSc.healedIds.length, 2);
      assert.equal(healSc.remainingCount, 0);

      // Batch inbox accept_all & dismiss_all
      const c1 = engine.inbox.addCandidate({
        kind: "fact",
        title: "Candidate 1",
        content: "Always validate schema boundaries at API entrypoints.",
        domain: "repo",
      });
      const c2 = engine.inbox.addCandidate({
        kind: "fact",
        title: "Candidate 2",
        content: "Use atomic write + temp rename for pure-file JSON state.",
        domain: "repo",
      });

      const accAll = await dispatcher.callTool("memloom_app_inbox_action", {
        action: "accept_all",
        ids: [c1.id, c2.id],
      });
      const accSc = accAll.structuredContent as { processedCount: number; action: string };
      assert.equal(accSc.processedCount, 2);
      assert.equal(accSc.action, "accept_all");
      assert.equal(engine.inbox.list({ status: "pending" }).length, 0);

      const c3 = engine.inbox.addCandidate({
        kind: "fact",
        title: "Candidate 3",
        content: "Ephemeral noise to dismiss in batch.",
        domain: "repo",
      });
      const disAll = await dispatcher.callTool("memloom_app_inbox_action", {
        action: "dismiss_all",
        ids: [c3.id],
      });
      const disSc = disAll.structuredContent as { processedCount: number; action: string };
      assert.equal(disSc.processedCount, 1);
      assert.equal(disSc.action, "dismiss_all");
      assert.equal(engine.inbox.list({ status: "pending" }).length, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports market_search stateFilter, sortBy, categoryCounts, and clears market cache on source edits", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v57-market-"));
    try {
      const vault = path.join(tmp, "vault");
      const dispatcher = createMemloomDispatcher({ vaultHome: vault });
      const engine = dispatcher.getEngine();

      // Disable skills-sh so test runs deterministically offline
      await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_toggle_source",
        id: "skills-sh",
        enabled: false,
      });

      // Install one curated skill locally to test stateFilter="installed" vs "available"
      const listRes = await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_search",
        query: "systematic-debugging",
        sortBy: "name",
        pageSize: 10,
      });
      const listSc = listRes.structuredContent as {
        items: Array<{ slug: string }>;
        categoryCounts: Record<string, number>;
      };
      assert.ok(listSc.items.length >= 1);
      assert.ok(typeof listSc.categoryCounts?.all === "number");

      await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_install",
        item: listSc.items[0],
        targets: [],
      });

      const installedOnly = await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_search",
        query: "",
        stateFilter: "installed",
        sortBy: "name",
        pageSize: 20,
      });
      const instSc = installedOnly.structuredContent as { items: Array<{ slug: string; installState: string }>; total: number };
      assert.ok(instSc.total >= 1);
      assert.ok(instSc.items.every((it) => it.installState === "installed"));
      assert.ok(instSc.items.some((it) => it.slug === "systematic-debugging"));

      const availSorted = await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_search",
        query: "",
        stateFilter: "available",
        sortBy: "name",
        pageSize: 15,
      });
      const avSc = availSorted.structuredContent as { items: Array<{ title: string; installState: string }>; total: number };
      assert.ok(avSc.total >= 10);
      assert.ok(avSc.items.every((it) => it.installState === "available"));
      for (let i = 1; i < avSc.items.length; i++) {
        assert.ok(
          avSc.items[i - 1]!.title.localeCompare(avSc.items[i]!.title) <= 0,
          `Expected alphabetical sort, got ${avSc.items[i - 1]!.title} before ${avSc.items[i]!.title}`,
        );
      }

      // Add custom local registry JSON source & verify immediate cache invalidation
      const customRegPath = path.join(tmp, "custom-reg.json");
      fs.writeFileSync(
        customRegPath,
        JSON.stringify({
          version: 1,
          skills: [
            {
              slug: "v57-local-custom-skill",
              name: "V57 Local Custom Skill",
              description: "Loaded from local registry JSON",
              category: "devops",
            },
          ],
        }),
        "utf8",
      );
      await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_add_source",
        location: customRegPath,
      });
      const afterAdd = await dispatcher.callTool("memloom_app_skill_action", {
        op: "market_search",
        query: "v57-local-custom-skill",
      });
      const afterAddSc = afterAdd.structuredContent as { items: Array<{ slug: string }> };
      assert.ok(afterAddSc.items.some((i) => i.slug === "v57-local-custom-skill"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("bundles fixed-shell layout, ErrorBoundary, SWR cache & clean CSS variables into dist/ui/workbench.html", () => {
    const htmlPath = path.resolve("dist/ui/workbench.html");
    assert.ok(fs.existsSync(htmlPath), "dist/ui/workbench.html must exist after build");
    const html = fs.readFileSync(htmlPath, "utf8");

    for (const token of [
      "gov-bar-wrap",
      "stage-body",
      "view-shell",
      "view-header",
      "view-scroll",
      "view-body-fixed",
      "market-shell",
      "market-toolbar",
      "market-scroll",
      "market-footer",
      "back-top-btn",
      "error-boundary-card",
      "memloom-dashboard-swr-v1",
      "memloom-skill-deploy-targets-v1",
      "data-view-search",
      "heal_all",
    ]) {
      assert.ok(html.includes(token), `Expected bundled workbench.html to contain '${token}'`);
    }

    // Ensure previously undefined CSS tokens were eradicated
    assert.equal(html.includes("var(--fg-muted)"), false, "workbench.html must not contain undefined var(--fg-muted)");
    assert.equal(html.includes("var(--accent)"), false, "workbench.html must not contain undefined var(--accent)");
  });
});

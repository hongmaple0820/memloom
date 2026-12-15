import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { buildDashboardPayload, createDashboardCache, createMemloomDispatcher } from "../src/mcp/dispatcher.js";
import { SkillMarketClient } from "../src/skills/market.js";

describe("Memloom v5.8: ETag Incremental Sync, Heavy Section Caching, Batch Ops & Market Error Diagnostics", () => {
  it("supports dashboardVersion ETag + ifNoneMatch zero-rerender short-circuit and invalidates on write", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v58-etag-"));
    try {
      const vault = path.join(tmp, "vault");
      const dispatcher = createMemloomDispatcher({ vaultHome: vault });

      const d1 = await dispatcher.callTool("memloom_app_dashboard", { spaceId: "etag-proj" });
      const sc1 = d1.structuredContent as Record<string, unknown>;
      assert.equal(typeof sc1.dashboardVersion, "string");
      assert.ok((sc1.dashboardVersion as string).length > 8);
      assert.ok(!sc1.unchanged);
      assert.ok(Array.isArray(sc1.facts));
      assert.ok(Array.isArray(sc1.docs));

      const v1 = sc1.dashboardVersion as string;

      // Calling again with matching ifNoneMatch returns lightweight unchanged payload
      const d2 = await dispatcher.callTool("memloom_app_dashboard", {
        spaceId: "etag-proj",
        ifNoneMatch: v1,
      });
      const sc2 = d2.structuredContent as Record<string, unknown>;
      assert.equal(sc2.unchanged, true);
      assert.equal(sc2.dashboardVersion, v1);
      assert.equal(sc2.facts, undefined);
      assert.equal(sc2.docs, undefined);

      // forceFresh bypasses ifNoneMatch short-circuit
      const dForced = await dispatcher.callTool("memloom_app_dashboard", {
        spaceId: "etag-proj",
        ifNoneMatch: v1,
        forceFresh: true,
      });
      const scForced = dForced.structuredContent as Record<string, unknown>;
      assert.ok(!scForced.unchanged);
      assert.ok(Array.isArray(scForced.facts));

      // Mutating memory invalidates epoch / file fingerprints so ifNoneMatch returns full updated payload
      await dispatcher.callTool("memloom_remember", {
        content: "ETag invalidation test decision stored in runtime ledger.",
        project: "etag-proj",
        tier: "L1",
        kind: "decision",
      });

      const d3 = await dispatcher.callTool("memloom_app_dashboard", {
        spaceId: "etag-proj",
        ifNoneMatch: v1,
      });
      const sc3 = d3.structuredContent as Record<string, unknown>;
      assert.ok(!sc3.unchanged);
      assert.notEqual(sc3.dashboardVersion, v1);
      assert.ok(Array.isArray(sc3.facts));
      assert.equal((sc3.facts as unknown[]).length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("reuses warm cached heavy sections (graph, entities, backups, skillCandidates) and invalidates selectively", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v58-sec-cache-"));
    try {
      const vault = path.join(tmp, "vault");
      const dispatcher = createMemloomDispatcher({ vaultHome: vault });
      const engine = dispatcher.getEngine();

      engine.runtime.add({
        content: "PostgreSQL handles transactional workloads cleanly across Memloom services.",
        domain: "sec-proj",
        spaceId: "sec-proj",
        tier: "L1",
      });

      const cache = createDashboardCache();
      const first = buildDashboardPayload(engine, { spaceId: "sec-proj", cache });
      const second = buildDashboardPayload(engine, { spaceId: "sec-proj", cache });

      assert.equal(first.graph, second.graph, "Warm cache should reuse graph reference");
      assert.equal(first.entities, second.entities, "Warm cache should reuse entities reference");
      assert.equal(first.backups, second.backups, "Warm cache should reuse backups reference");
      assert.equal(first.skillCandidates, second.skillCandidates, "Warm cache should reuse skillCandidates reference");
      assert.ok(cache.getEpoch() >= 0);

      cache.invalidate(["graph", "entities"]);
      const third = buildDashboardPayload(engine, { spaceId: "sec-proj", cache });
      assert.notEqual(first.graph, third.graph, "Invalidating graph should recompute graph");
      assert.notEqual(first.entities, third.entities, "Invalidating entities should recompute entities");
      assert.equal(first.backups, third.backups, "Uninvalidated backups bucket should stay cached");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("executes memloom_app_runtime_batch for pin, unpin, tier and delete", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v58-batch-"));
    try {
      const vault = path.join(tmp, "vault");
      const dispatcher = createMemloomDispatcher({ vaultHome: vault });
      const engine = dispatcher.getEngine();

      const f1 = engine.runtime.add({
        content: "Use esbuild single-file bundling for zero-dependency Studio distribution.",
        domain: "batch-proj",
        spaceId: "batch-proj",
        tier: "L1",
        kind: "decision",
      }).entry;
      const f2 = engine.runtime.add({
        content: "Always release temporary directory locks before rmSync cleanup on Windows.",
        domain: "batch-proj",
        spaceId: "batch-proj",
        tier: "L1",
        kind: "pitfall",
      }).entry;
      const f3 = engine.runtime.add({
        content: "Prefer dark-mode contrast checks when modifying workbench CSS tokens.",
        domain: "batch-proj",
        spaceId: "batch-proj",
        tier: "L1",
        kind: "preference",
      }).entry;

      const targetIds = [f1.id, f2.id];

      const pinRes = await dispatcher.callTool("memloom_app_runtime_batch", {
        op: "pin",
        ids: targetIds,
      });
      assert.equal((pinRes.structuredContent as { processedCount: number }).processedCount, 2);
      assert.equal(engine.runtime.get(f1.id)?.pinned, true);
      assert.equal(engine.runtime.get(f2.id)?.pinned, true);
      assert.equal(engine.runtime.get(f3.id)?.pinned, false);

      const unpinRes = await dispatcher.callTool("memloom_app_runtime_batch", {
        op: "unpin",
        ids: targetIds,
      });
      assert.equal((unpinRes.structuredContent as { processedCount: number }).processedCount, 2);
      assert.equal(engine.runtime.get(f1.id)?.pinned, false);
      assert.equal(engine.runtime.get(f2.id)?.pinned, false);

      const tierRes = await dispatcher.callTool("memloom_app_runtime_batch", {
        op: "tier",
        ids: targetIds,
        tier: "L0",
      });
      assert.equal((tierRes.structuredContent as { processedCount: number }).processedCount, 2);
      assert.equal(engine.runtime.get(f1.id)?.tier, "L0");
      assert.equal(engine.runtime.get(f2.id)?.tier, "L0");
      assert.equal(engine.runtime.get(f3.id)?.tier, "L1");

      const delRes = await dispatcher.callTool("memloom_app_runtime_batch", {
        op: "delete",
        ids: targetIds,
      });
      assert.equal((delRes.structuredContent as { processedCount: number }).processedCount, 2);
      const remaining = engine.runtime.list({ includeInactive: true });
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0]?.id, f3.id);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("reports sourceErrors diagnostics when a remote registry returns HTTP 500 without losing curated items", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v58-market-err-"));
    try {
      const market = new SkillMarketClient(path.join(tmp, "skills"));
      market.toggleSource("skills-sh", false);
      market.addSource({
        label: "Broken Registry",
        location: "https://broken.example/registry.json",
        kind: "registry-json",
      });

      const mockFetch = (async () =>
        new Response("Internal Server Error", {
          status: 500,
          statusText: "Internal Server Error",
        })) as unknown as typeof fetch;

      const paged = await market.searchMarketPaged("", {
        page: 1,
        pageSize: 20,
        fetcher: mockFetch,
      });

      assert.ok(paged.items.length > 0, "Curated builtin skills should still be returned on remote failure");
      assert.ok(paged.sourceErrors.length >= 1, "Failed remote source should be reported in sourceErrors");
      assert.equal(paged.sourceErrors[0]?.label, "Broken Registry");
      assert.match(paged.sourceErrors[0]?.error || "", /500/);
      assert.equal(market.getLastSourceErrors().length, paged.sourceErrors.length);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("includes v5.8 VirtualList, Split Markdown Editor, Batch Ops, ETag & Narrow-Pane assets in source and built UI", () => {
    const root = path.resolve(process.cwd());
    const vaultSrc = fs.readFileSync(path.join(root, "ui", "src", "views", "VaultView.tsx"), "utf8");
    const appSrc = fs.readFileSync(path.join(root, "ui", "src", "App.tsx"), "utf8");
    const cssSrc = fs.readFileSync(path.join(root, "ui", "workbench.css"), "utf8");

    assert.ok(vaultSrc.includes("md-editor-split"));
    assert.ok(appSrc.includes("ifNoneMatch"));
    assert.ok(cssSrc.includes("kn-item-fixed"));
    assert.ok(cssSrc.includes("source-err-banner"));

    const builtHtml = path.join(root, "dist", "ui", "workbench.html");
    if (fs.existsSync(builtHtml)) {
      const html = fs.readFileSync(builtHtml, "utf8");
      for (const token of [
        "md-editor-split",
        "ifNoneMatch",
        "memloom_app_runtime_batch",
        "kn-item-fixed",
        "source-err-banner",
        "12-Platform",
      ]) {
        assert.ok(html.includes(token), `Built workbench.html missing v5.8 token: ${token}`);
      }
    }
  });
});

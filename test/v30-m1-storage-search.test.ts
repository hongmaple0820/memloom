import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  inspectStorageScope,
  MemloomEngine,
  resolveEffectiveStorageRoot,
  RevisionConflictError,
  switchStorageScope,
  withFileLockSync,
} from "../src/index.js";

function findFilesByExt(dir: string, ext: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) findFilesByExt(p, ext, out);
    else if (entry.name.endsWith(ext)) out.push(p);
  }
  return out;
}

describe("Memloom v3.0 Milestone 1: Zero-SQLite Pure-File Compat Storage, Scope Router, v2->v3 Migration & 3-Tier Recall", () => {
  it("auto-detects ~/.mnemon when present, falls back to ~/.memloom, and switches scopes non-destructively", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-scope-"));
    const prevPointer = process.env.MEMLOOM_ROOT_POINTER;
    const prevHome = process.env.MEMLOOM_HOME;
    delete process.env.MEMLOOM_HOME;
    process.env.MEMLOOM_ROOT_POINTER = path.join(tmp, ".memloom-root.json");

    try {
      const fakeHome = path.join(tmp, "home");
      const fakeWs = path.join(tmp, "my-workspace");
      fs.mkdirSync(fakeHome, { recursive: true });
      fs.mkdirSync(fakeWs, { recursive: true });

      // 1. Fresh machine with no ~/.mnemon -> auto-detects ~/.memloom
      const autoFresh = resolveEffectiveStorageRoot({ homeDir: fakeHome, workspacePath: fakeWs });
      assert.equal(autoFresh.autoDetectedSource, "memloom");
      assert.equal(autoFresh.root, path.join(fakeHome, ".memloom"));

      // 2. Host already has ~/.mnemon/runtime -> auto-detects ~/.mnemon!
      fs.mkdirSync(path.join(fakeHome, ".mnemon", "runtime"), { recursive: true });
      const autoMnemon = resolveEffectiveStorageRoot({ homeDir: fakeHome, workspacePath: fakeWs });
      assert.equal(autoMnemon.autoDetectedSource, "mnemon");
      assert.equal(autoMnemon.root, path.join(fakeHome, ".mnemon"));

      // 3. Seed a marker file in ~/.mnemon, then 1-click switch to workspace (.mnemon) -> ~/.mnemon stays untouched!
      fs.writeFileSync(path.join(fakeHome, ".mnemon", "runtime", "keep.txt"), "safe", "utf8");
      const switchedWs = switchStorageScope("workspace", { homeDir: fakeHome, workspacePath: fakeWs });
      assert.equal(switchedWs.configuredScope, "workspace");
      assert.equal(switchedWs.effectiveRoot, path.join(fakeWs, ".mnemon"));
      assert.equal(fs.readFileSync(path.join(fakeHome, ".mnemon", "runtime", "keep.txt"), "utf8"), "safe");

      const status = inspectStorageScope({ homeDir: fakeHome, workspacePath: fakeWs });
      assert.equal(status.candidates.find((c) => c.scope === "workspace")?.active, true);
    } finally {
      if (prevPointer === undefined) delete process.env.MEMLOOM_ROOT_POINTER;
      else process.env.MEMLOOM_ROOT_POINTER = prevPointer;
      if (prevHome !== undefined) process.env.MEMLOOM_HOME = prevHome;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("maintains 100% bidirectional dsh-mnemon compatibility, enforces revision fences, reclaims stale locks, and creates ZERO SQLite files", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-compat-"));
    try {
      const engine = new MemloomEngine(tmp);

      // Write L0 user preference + L1 branch-scoped decision + L2 space fact + Document
      engine.runtime.add({
        content: "始终优先输出精炼表格，禁止废话铺垫。",
        target: "user",
        kind: "preference",
        importance: 0.92,
        pinned: true,
      });
      engine.runtime.add({
        content: "鉴权网关在 feat/oauth2 分支启用 PKCE S256 强制校验。",
        project: "gateway",
        tier: "L1",
        kind: "decision",
        importance: 0.88,
        branches: ["feat/oauth2"],
      });
      engine.runtime.add({
        content: "历史冷知识：旧版 v1 网关曾使用静态 HMAC 密钥。",
        project: "gateway",
        spaceId: "gateway",
        tier: "L2",
        kind: "fact",
        importance: 0.4,
      });
      const savedDoc = engine.docs.upsert({
        title: "Gateway Rate Limiter Architecture",
        description: "Token bucket design & Redis Lua script notes.",
        body: "# Rate Limiter\n\nUses atomic Redis Lua script under `src/limiter.lua`.",
        project: "gateway",
        sourcePaths: ["src/limiter.lua"],
      });

      // Verify exact dsh-mnemon on-disk files & schemas!
      const rawRuntime = JSON.parse(fs.readFileSync(engine.paths.runtimeJsonPath, "utf8")) as {
        version: number;
        entries: Array<Record<string, unknown>>;
      };
      assert.equal(rawRuntime.version, 1);
      assert.equal(rawRuntime.entries.length, 2);
      assert.ok(rawRuntime.entries.every((e) => ["critical", "normal", "low"].includes(String(e.importance))));
      assert.ok(fs.readFileSync(engine.paths.userMdPath, "utf8").includes("始终优先输出精炼表格"));
      assert.ok(fs.readFileSync(engine.paths.runtimeMdPath, "utf8").includes("PKCE S256"));

      // L2 space fact stored in pure JSONL (`data/gateway/insights.jsonl`)
      const jsonl = fs.readFileSync(path.join(engine.paths.dataDir, "gateway", "insights.jsonl"), "utf8");
      assert.ok(jsonl.includes("静态 HMAC 密钥"));

      // Documents index.json & active/*.md strictly match dsh-mnemon v1
      const rawDocIdx = JSON.parse(fs.readFileSync(engine.paths.documentsIndexPath, "utf8")) as {
        version: number;
        documents: Array<Record<string, unknown>>;
      };
      assert.equal(rawDocIdx.version, 1);
      assert.equal(rawDocIdx.documents[0]?.id, savedDoc.document.id);
      assert.ok(fs.existsSync(path.join(tmp, String(rawDocIdx.documents[0]?.relativePath))));

      // Simulate external write directly by dsh-mnemon into `runtime/memories.json`!
      rawRuntime.entries.push({
        content: "External fact written directly by dsh-mnemon host.",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        target: "memory",
        importance: "normal",
      });
      // Bump mtime slightly to ensure sync triggers on fast filesystems
      const nextTime = new Date(Date.now() + 2000);
      fs.writeFileSync(engine.paths.runtimeJsonPath, `${JSON.stringify(rawRuntime, null, 2)}\n`, "utf8");
      fs.utimesSync(engine.paths.runtimeJsonPath, nextTime, nextTime);

      const syncedFacts = engine.runtime.list();
      assert.ok(
        syncedFacts.some((f) => f.content.includes("External fact written directly by dsh-mnemon")),
        "Memloom must live-ingest external edits written to runtime/memories.json",
      );

      // Optimistic concurrency Revision Fence check
      assert.throws(
        () => engine.runtime.add({ content: "Stale revision write", expectedRevision: "000000000000" }),
        RevisionConflictError,
      );

      // Stale `.lock` recovery check (dead PID / expired timestamp)
      const customLock = path.join(tmp, "runtime", ".test.lock");
      fs.writeFileSync(
        customLock,
        JSON.stringify({ token: "old", pid: 99999999, host: os.hostname(), createdAt: Date.now() - 60_000 }),
        "utf8",
      );
      const lockRes = withFileLockSync(customLock, () => "recovered");
      assert.equal(lockRes, "recovered");
      assert.equal(fs.existsSync(customLock), false);

      // Run hybrid search and assert ZERO .sqlite / .db files exist anywhere!
      const hits = engine.search.search("PKCE 鉴权网关");
      assert.ok(hits.length >= 1);
      assert.equal(findFilesByExt(tmp, ".sqlite").length, 0);
      assert.equal(findFilesByExt(tmp, ".db").length, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("automatically migrates a Storage v2 vault (records/ + search.sqlite) into pure-file v3 with safety backup", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-mig-v2-"));
    try {
      // Seed mock v2 layout (`records/facts/*.json`, `records/notes/*.json`, `index/search.sqlite`)
      fs.mkdirSync(path.join(tmp, "records", "facts"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "records", "notes"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "index"), { recursive: true });
      fs.writeFileSync(path.join(tmp, "index", "search.sqlite"), "dummy-sqlite-bytes", "utf8");
      fs.writeFileSync(
        path.join(tmp, "records", "facts", "01V2FACT01.json"),
        JSON.stringify({
          id: "01V2FACT01",
          collection: "facts",
          rev: 2,
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z",
          updatedByDevice: "dev-old",
          content: "V2 Fact preserved across v3 pure-file migration",
          domain: "billing",
          spaceId: "billing",
          tier: "L1",
          kind: "decision",
          validity: "active",
          validFrom: "2026-11-01T00:00:00.000Z",
          anchors: ["src/billing.ts"],
          tags: ["v2"],
          importance: 0.9,
          pinned: true,
          target: "memory",
          sourceAgent: "antigravity",
          contentHash: "hash1",
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmp, "records", "notes", "01V2NOTE01.json"),
        JSON.stringify({
          id: "01V2NOTE01",
          collection: "notes",
          rev: 1,
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z",
          updatedByDevice: "dev-old",
          title: "V2 Architecture Note",
          description: "Migrated to documents/active/*.md",
          body: "# V2 Note\n\nContent intact.",
          status: "active",
          domain: "billing",
          tags: [],
          links: [],
          anchors: ["src/billing.ts"],
          sessionIds: [],
          sourceAgent: "antigravity",
          contentHash: "hash2",
        }),
        "utf8",
      );

      const engine = new MemloomEngine(tmp);
      assert.equal(engine.migration.migrated, true);
      assert.equal(engine.migration.fromVersion, 2);
      assert.equal(engine.migration.factsMigrated, 1);
      assert.equal(engine.migration.notesMigrated, 1);
      assert.ok(engine.migration.backupDir && fs.existsSync(path.join(engine.migration.backupDir, "search.sqlite.bak")));

      // Legacy top-level SQLite & records folder removed; pure-file runtime/ & documents/ materialized!
      assert.equal(fs.existsSync(path.join(tmp, "index", "search.sqlite")), false);
      assert.equal(fs.existsSync(path.join(tmp, "records")), false);
      assert.ok(fs.readFileSync(engine.paths.runtimeMdPath, "utf8").includes("V2 Fact preserved"));
      assert.equal(engine.docs.list({ status: "active" }).length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports Level-2 Dense Embedding async backfill AND Level-3 Remote Memory Space Provider HTTP adapters", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v30-3tier-search-"));
    const server = http.createServer((req, res) => {
      const url = req.url || "/";
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(Buffer.from(c)));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>;
        // Mock Ollama `/api/embed` endpoint: map "JWT expiration" & "鉴权超时" to identical semantic vector!
        if (url === "/api/embed") {
          const text = String(body.input || "");
          const isAuthTimeout = text.includes("JWT") || text.includes("鉴权超时");
          const vec = isAuthTimeout ? [0.98, 0.12, 0.05, 0.02] : [0.01, 0.95, 0.2, 0.1];
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ embeddings: [vec] }));
          return;
        }
        // Mock Mem0 `/memories/search/` endpoint
        if (url === "/memories/search/") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              results: [
                {
                  id: "mem0-hit-1",
                  memory: "Remote Mem0 cloud memory: refresh token TTL is 14 days.",
                  score: 0.88,
                },
              ],
            }),
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const engine = new MemloomEngine(tmp);
      engine.settings.update({
        embedding: { provider: "ollama", endpoint: baseUrl, model: "bge-m3", apiKeyEnvVar: "" },
      });

      // English note with ZERO lexical overlap with Chinese query "鉴权超时"
      engine.docs.upsert({
        title: "JWT Token Expiration Policy",
        body: "Access tokens expire in 15 minutes.",
        project: "auth-svc",
      });
      engine.docs.upsert({
        title: "CSS Grid Spacing Tokens",
        body: "Use 8px baseline spacing.",
        project: "auth-svc",
      });

      // Level-2 async backfill embeds all items
      const bf = await engine.embeddings.backfill(
        engine.settings.get().embedding,
        engine.search.collectAllEmbeddableItems(),
      );
      assert.equal(bf.embedded, 2);

      // Configure Level-3 Mem0 remote provider & bind a remote space
      engine.providers.updateProvider({
        providerId: "mem0",
        enabled: true,
        endpoint: baseUrl,
        apiKey: "secret-mem0-token",
        user: "u-auth",
      });
      // Empty apiKey update must preserve saved secret!
      const viewAfterBlank = engine.providers.updateProvider({ providerId: "mem0", endpoint: baseUrl, apiKey: "" });
      assert.equal(viewAfterBlank.apiKeyConfigured, true);

      engine.spaces.upsert({
        id: "cloud-auth",
        name: "Cloud Auth Space",
        providerId: "mem0",
        recallEnabled: true,
      });

      // Run async 3-tier search for Chinese "鉴权超时": recalls BOTH cross-lingual dense English doc AND remote Mem0 space!
      const asyncHits = await engine.search.searchAsync("鉴权超时", { limit: 6 });
      assert.ok(asyncHits.some((h) => h.title.includes("JWT Token Expiration Policy")), "Dense embedding must bridge cross-lingual semantic gap");
      assert.ok(asyncHits.some((h) => h.kind === "space" && h.snippet.includes("Remote Mem0 cloud memory")), "Remote Mem0 provider adapter must contribute hits");
    } finally {
      server.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

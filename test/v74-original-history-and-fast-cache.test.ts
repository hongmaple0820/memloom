import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { MemloomEngine } from "../src/index.js";
import { buildDashboardPayload, createDashboardCache, createMemloomDispatcher } from "../src/mcp/dispatcher.js";
import { startStudioServer } from "../src/web/studio-server.js";

function makeRolloutLine(role: "user" | "assistant", text: string): string {
  return JSON.stringify({
    type: "response_item",
    payload: {
      type: "message",
      role,
      content: [{ type: "text", text }],
    },
  });
}

function makeMetaLine(cwd: string, id = "demo-session", source = "cli"): string {
  return JSON.stringify({
    type: "session_meta",
    payload: { cwd, id, source },
  });
}

describe("Memloom v7.4: Zero-SQLite OriginalHistoryStore, storeSnapshot Cache & Clean SSE Shutdown", () => {
  it("archives, redacts by default, deduplicates across move, retries partial lines, verifies SHA-256 & creates zero SQLite files", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v74-hist-"));
    try {
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "repo");
      const codexSrc = path.join(tmp, "codex");
      fs.mkdirSync(ws, { recursive: true });
      fs.mkdirSync(path.join(codexSrc, "sessions"), { recursive: true });
      fs.mkdirSync(path.join(codexSrc, "archived_sessions"), { recursive: true });

      const secret = "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
      const body1 = `  café\r\n书签\t key=${secret}  `;
      const rollout = path.join(codexSrc, "sessions", "rollout-demo.jsonl");
      const validLines = [
        makeMetaLine(ws, "sess-1"),
        makeRolloutLine("user", body1),
        makeRolloutLine("assistant", "Verified reply with zero SQLite."),
        makeRolloutLine("user", "<environment_context>skip me</environment_context>"),
      ].join("\n") + "\n";

      // Partial/malformed JSON triggers failure without advancing stamp
      fs.writeFileSync(rollout, `${validLines}{\n`, "utf8");
      const engine = new MemloomEngine(vault);
      const badSync = engine.originalHistory.syncWorkspace({ workspacePath: ws, sourceDir: codexSrc });
      assert.equal(badSync.filesFailed, 1);
      assert.equal(badSync.messagesAdded, 0);

      // Repair file -> retries and imports cleanly with secret redacted by default
      fs.writeFileSync(rollout, validLines, "utf8");
      const okSync = engine.originalHistory.syncWorkspace({ workspacePath: ws, sourceDir: codexSrc });
      assert.equal(okSync.filesFailed, 0);
      assert.equal(okSync.messagesAdded, 2);

      const hits = engine.originalHistory.search({ workspacePath: ws, query: "书签" });
      assert.equal(hits.length, 1);
      const verbatim = engine.originalHistory.readVerbatim({ workspacePath: ws, id: hits[0]!.id });
      assert.equal(verbatim.redacted, true);
      assert.ok(verbatim.body.includes("café"), "UTF-8 characters preserved");
      assert.equal(verbatim.body.includes(secret), false, "Secret must be redacted by default");

      // Move to archived_sessions -> deduplicates cleanly
      fs.renameSync(rollout, path.join(codexSrc, "archived_sessions", "rollout-demo.jsonl"));
      const moveSync = engine.originalHistory.syncWorkspace({ workspacePath: ws, sourceDir: codexSrc });
      assert.equal(moveSync.messagesAdded, 0);
      assert.equal(moveSync.totalMessages, 2);

      // Optional .jsonl.zst test when Node exposes zstdDecompressSync
      const zstdCompress = (zlib as unknown as { zstdCompressSync?: (buf: Buffer) => Buffer }).zstdCompressSync;
      if (typeof zstdCompress === "function") {
        const zstFile = path.join(codexSrc, "sessions", "rollout-zst.jsonl.zst");
        const zstPayload = `${makeMetaLine(ws, "sess-zst")}\n${makeRolloutLine("user", "zstd compressed marker")}\n`;
        fs.writeFileSync(zstFile, zstdCompress(Buffer.from(zstPayload, "utf8")));
        const zSync = engine.originalHistory.syncWorkspace({ workspacePath: ws, sourceDir: codexSrc });
        assert.equal(zSync.messagesAdded, 1);
      }

      // Nested session.source objects (e.g. thread_spawn subagent) must be ignored
      const subagentFile = path.join(codexSrc, "sessions", "rollout-subagent.jsonl");
      const subagentMeta = JSON.stringify({
        type: "session_meta",
        payload: { cwd: ws, id: "sub-1", source: { subagent: { thread_spawn: { parent: "demo" } } } },
      });
      fs.writeFileSync(subagentFile, `${subagentMeta}\n${makeRolloutLine("user", "subagent leak marker")}\n`, "utf8");
      const subSync = engine.originalHistory.syncWorkspace({ workspacePath: ws, sourceDir: codexSrc });
      assert.equal(subSync.messagesAdded, 0, "Nested thread_spawn session.source must be skipped");
      assert.equal(engine.originalHistory.search({ workspacePath: ws, query: "subagent leak marker" }).length, 0);

      // Workspace exclusion blocks search & read
      engine.settings.update({ excludedWorkspaces: [ws] });
      assert.equal(engine.originalHistory.isWorkspacePermitted(ws), false);
      assert.throws(() => engine.originalHistory.search({ workspacePath: ws, query: "café" }), /excluded/i);
      engine.settings.update({ excludedWorkspaces: [] });

      // Tampering with JSONL archive fails SHA-256 verification
      const archiveFiles = fs.readdirSync(engine.originalHistory.baseDir).filter((f) => f.endsWith(".jsonl"));
      assert.equal(archiveFiles.length, 1);
      const archivePath = path.join(engine.originalHistory.baseDir, archiveFiles[0]!);
      const tampered = fs.readFileSync(archivePath, "utf8").replace("café", "TAMPERED");
      fs.writeFileSync(archivePath, tampered, "utf8");
      assert.throws(() => engine.originalHistory.readVerbatim({ workspacePath: ws, id: hits[0]!.id }), /integrity mismatch/i);

      // Zero SQLite files created inside vault
      const hasSqlite = (dir: string): boolean => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory() && hasSqlite(full)) return true;
          if (/\.(sqlite|sqlite3|db)$/i.test(ent.name)) return true;
        }
        return false;
      };
      assert.equal(hasSqlite(vault), false, "Vault must remain strictly Zero-SQLite");
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("exposes history_sync, history_search, history_read, and history_stats via memloom_pack_action", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v74-mcp-"));
    try {
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "proj");
      const codexSrc = path.join(tmp, "codex");
      fs.mkdirSync(ws, { recursive: true });
      fs.mkdirSync(path.join(codexSrc, "sessions"), { recursive: true });
      fs.writeFileSync(
        path.join(codexSrc, "sessions", "rollout-mcp.jsonl"),
        `${makeMetaLine(ws, "mcp-sess")}\n${makeRolloutLine("user", "Exact MCP lookup phrase ALPHA-99")}\n`,
        "utf8",
      );

      const disp = createMemloomDispatcher({ vaultHome: vault, workspacePath: ws });
      const syncRes = await disp.callTool("memloom_pack_action", {
        op: "history_sync",
        workspacePath: ws,
        sourceDir: codexSrc,
      });
      assert.equal(syncRes.isError, undefined);
      assert.equal((syncRes.structuredContent as { messagesAdded: number }).messagesAdded, 1);

      const searchRes = await disp.callTool("memloom_pack_action", {
        op: "history_search",
        workspacePath: ws,
        query: "ALPHA-99",
      });
      const hits = (searchRes.structuredContent as { hits: Array<{ id: number }> }).hits;
      assert.equal(hits.length, 1);

      const readRes = await disp.callTool("memloom_pack_action", {
        op: "history_read",
        workspacePath: ws,
        id: hits[0]!.id,
      });
      assert.equal((readRes.structuredContent as { body: string }).body, "Exact MCP lookup phrase ALPHA-99");

      const statsRes = await disp.callTool("memloom_pack_action", { op: "history_stats", workspacePath: ws });
      assert.equal((statsRes.structuredContent as { totalMessages: number }).totalMessages, 1);
      disp.getEngine().queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("reuses storeSnapshot across warm dashboard calls and invalidates immediately on mutations", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v74-fast-"));
    try {
      const disp = createMemloomDispatcher({ vaultHome: tmp });
      const engine = disp.getEngine();
      for (let i = 0; i < 20; i++) {
        engine.runtime.add({ content: `Warm cache fact ${i}`, domain: "fast", spaceId: "fast", tier: "L1" });
      }
      const cache = createDashboardCache();
      const first = buildDashboardPayload(engine, { cache });
      const second = buildDashboardPayload(engine, { cache });
      assert.equal(first.facts && Array.isArray(first.facts), true);
      assert.equal(first.domains, second.domains, "domains array reference reused on warm storeSnapshot hit");

      await disp.callTool("memloom_remember", {
        content: "New mutation fact breaks storeSnapshot immediately",
        project: "fast",
        tier: "L1",
      });
      const third = buildDashboardPayload(engine, { cache });
      assert.equal(
        (third.facts as Array<{ content: string }>).some((f) => f.content.includes("New mutation fact")),
        true,
      );
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("closes Studio server cleanly within 1s even with an open SSE connection", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v74-sse-"));
    const server = await startStudioServer({ vaultHome: tmp, port: 0 });
    try {
      await new Promise<void>((resolve, reject) => {
        const req = http.get(
          {
            hostname: "127.0.0.1",
            port: server.port,
            path: `/api/events?token=${encodeURIComponent(server.token)}`,
          },
          (res) => {
            res.once("data", () => resolve());
          },
        );
        req.on("error", () => resolve());
        setTimeout(() => reject(new Error("SSE failed to connect")), 3000).unref();
      });

      const t0 = Date.now();
      await server.close();
      const elapsed = Date.now() - t0;
      assert.ok(elapsed < 1000, `Expected clean shutdown < 1000ms with open SSE, got ${elapsed}ms`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

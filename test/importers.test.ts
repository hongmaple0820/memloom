import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { decompressMultiFrameZstd, MemloomEngine } from "../src/index.js";
import { normalizeProjectKey } from "../src/config.js";

describe("Memloom importers (dsh-mnemon & DeepSeek Harness)", () => {
  it("imports mock dsh-mnemon runtime & documents idempotently without modifying source", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-imp-mnemon-"));
    try {
      const mockMnemon = path.join(tmpRoot, "mock-mnemon");
      const vaultHome = path.join(tmpRoot, "vault");
      fs.mkdirSync(path.join(mockMnemon, "runtime"), { recursive: true });
      fs.mkdirSync(path.join(mockMnemon, "documents", "active"), { recursive: true });

      fs.writeFileSync(
        path.join(mockMnemon, "runtime", "memories.json"),
        JSON.stringify({
          version: 1,
          entries: [
            { content: "Mock fact A: always run tsc before publish.", importance: 0.85, target: "memory" },
            { content: "Mock fact B: prefer UTC timestamps in logs.", importance: 0.7, target: "memory" },
          ],
        }),
        "utf8",
      );

      const docBody = `---
id: "11111111-2222-3333-4444-555555555555"
title: "[sample-app] Deployment Checklist"
description: "Staging and production deployment guardrails."
status: "active"
source_paths:
  - "deploy/release.sh"
session_ids:
  - "sess-001"
---

# Deployment Checklist

Drain active jobs before switching symlinks.
`;
      fs.writeFileSync(path.join(mockMnemon, "documents", "active", "sample-app-deploy.md"), docBody, "utf8");
      fs.writeFileSync(
        path.join(mockMnemon, "documents", "index.json"),
        JSON.stringify({
          version: 1,
          documents: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              title: "[sample-app] Deployment Checklist",
              description: "Staging and production deployment guardrails.",
              status: "active",
              relativePath: "documents/active/sample-app-deploy.md",
            },
          ],
        }),
        "utf8",
      );

      const engine = new MemloomEngine(vaultHome);
      const first = engine.importMnemon(mockMnemon);
      assert.equal(first.runtimeImported, 2);
      assert.equal(first.docsImported, 1);
      assert.equal(first.errors.length, 0);

      // Re-running import is idempotent
      const second = engine.importMnemon(mockMnemon);
      assert.equal(second.runtimeImported, 0);
      assert.equal(second.runtimeSkipped, 2);
      assert.equal(second.docsImported, 0);
      assert.equal(second.docsSkipped, 1);

      const doc = engine.docs.get("11111111-2222-3333-4444-555555555555");
      assert.equal(doc?.project, "sample-app");
      assert.ok(doc?.body.includes("Drain active jobs"));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("decompresses multi-frame zstd DSH sessions and imports task-board ledger", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-imp-dsh-"));
    try {
      const mockDsh = path.join(tmpRoot, "mock-dsh");
      const vaultHome = path.join(tmpRoot, "vault");
      const sessDir = path.join(mockDsh, "sessions", "--F-projects-demo-api--", "session-abc12345");
      fs.mkdirSync(path.join(mockDsh, "task-board"), { recursive: true });
      fs.mkdirSync(sessDir, { recursive: true });

      // Mock DSH task-board/ledger-v2.json
      fs.writeFileSync(
        path.join(mockDsh, "task-board", "ledger-v2.json"),
        JSON.stringify({
          schemaVersion: 7,
          tasks: [
            {
              id: "dsh-task-01",
              title: "Migrate queue worker to Redis streams",
              description: "Replace legacy polling loop",
              status: "running",
              cwd: "F:\\projects\\demo-api",
            },
          ],
        }),
        "utf8",
      );

      // Build concatenated multi-frame zstd session file using Node 22 native zstdCompressSync
      const zstdCompress = (zlib as unknown as { zstdCompressSync: (b: Buffer) => Buffer }).zstdCompressSync;
      const frames = [
        JSON.stringify({
          type: "session",
          version: 4,
          id: "abc12345-0000-0000-0000-000000000001",
          createdAt: "2026-11-30T10:00:00.000Z",
          cwd: "F:\\projects\\demo-api",
        }),
        JSON.stringify({
          type: "session/title",
          seq: 1,
          data: { title: "Refactor Redis Stream Consumer" },
        }),
        JSON.stringify({
          type: "user/message",
          seq: 2,
          time: "2026-11-30T10:01:00.000Z",
          data: { role: "user", content: [{ type: "text", text: "Help migrate the worker to XREADGROUP" }] },
        }),
        JSON.stringify({
          type: "assistant/message",
          seq: 3,
          time: "2026-11-30T10:02:00.000Z",
          data: {
            message: {
              role: "assistant",
              content: [{ type: "text", text: "Migrated consumer loop and added dead-letter replay." }],
            },
          },
        }),
      ];

      const multiFrameBuf = Buffer.concat(frames.map((line) => zstdCompress(Buffer.from(`${line}\n`, "utf8"))));
      const zstdFile = path.join(sessDir, "session.v4.jsonl.zstd");
      fs.writeFileSync(zstdFile, multiFrameBuf);

      // Direct unit check on multi-frame decompressor
      const decodedLines = decompressMultiFrameZstd(multiFrameBuf);
      assert.equal(decodedLines.length, 4);

      const engine = new MemloomEngine(vaultHome);
      const report = engine.importDsh({ dshHome: mockDsh, maxSessions: 10 });
      assert.equal(report.tasksImported, 1);
      assert.equal(report.sessionsImported, 1);
      assert.equal(report.errors.length, 0);

      const tasks = engine.tasks.list({ project: "demo-api" });
      assert.equal(tasks.length, 1);
      assert.equal(tasks[0].status, "in_progress");

      const snap = engine.sessions.latestForProject("demo-api");
      assert.equal(snap?.title, "Refactor Redis Stream Consumer");
      assert.equal(snap?.recentTurns.length, 2);
      assert.ok(snap?.summary.includes("XREADGROUP"));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("normalizes Windows and POSIX workspace paths consistently across OSes", () => {
    assert.equal(normalizeProjectKey("F:\\projects\\demo-api"), "demo-api");
    assert.equal(normalizeProjectKey("F:\\projects\\demo-api\\"), "demo-api");
    assert.equal(normalizeProjectKey("/Users/dev/demo-api/"), "demo-api");
    assert.equal(normalizeProjectKey("C:\\"), "personal");
  });
});

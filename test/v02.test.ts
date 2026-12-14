import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine, redactText } from "../src/index.js";

describe("Memloom v0.4: Storage v2, privacy guard, inbox, bi-temporal facts, migration, and Studio MCP App", () => {
  it("redacts leaked secrets on write while keeping normal text readable", () => {
    const sample =
      "Use key sk-proj-1234567890abcdefghijklmnop and token ghp_abcdefghijklmnopqrstuvwx1234 with postgres://admin:s3cr3tPass@192.168.1.42:5432/db";
    const red = redactText(sample, { redactSecrets: true, redactPrivateIps: true });
    assert.ok(red.redactedCount >= 4);
    assert.ok(!red.text.includes("sk-proj-1234567890"));
    assert.ok(!red.text.includes("ghp_abcdef"));
    assert.ok(!red.text.includes("s3cr3tPass"));
    assert.ok(!red.text.includes("192.168.1.42"));
    assert.ok(red.text.includes("[REDACTED:API_KEY]"));
    assert.ok(red.text.includes("[REDACTED:GITHUB_TOKEN]"));
    assert.ok(red.text.includes("[REDACTED:PRIVATE_IP]"));
  });

  it("supports bi-temporal fact superseding, Inbox review workflow, and LWW remote merge", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v04-core-"));
    try {
      const engine = new MemloomEngine(tmp);

      // 1. Inbox candidate -> accept -> promotes to active fact
      const cand = engine.inbox.addCandidate({
        kind: "fact",
        factKind: "preference",
        title: "Writing style preference",
        content: "Prefer concise bullet summaries for personal reading notes.",
        domain: "personal",
      });
      assert.equal(engine.inbox.list({ status: "pending" }).length, 1);

      const accepted = engine.inbox.accept(cand.id);
      assert.ok(accepted?.promotedRecordId);
      assert.equal(engine.inbox.list({ status: "pending" }).length, 0);
      assert.equal(engine.runtime.list().length, 1);

      // 2. Bi-temporal supersede preserves old fact as superseded
      const sup = engine.runtime.supersede(
        accepted!.promotedRecordId,
        "Prefer structured tables plus concise bullets for personal reading notes.",
        { reason: "Refined preference" },
      );
      assert.equal(sup?.previous.validity, "superseded");
      assert.equal(sup?.previous.supersededBy, sup?.current.id);
      assert.equal(engine.runtime.list().length, 1);
      assert.equal(engine.runtime.list({ includeInactive: true }).length, 2);

      // 3. Per-device oplog recorded operations
      const oplog = engine.repo.getOplogStats();
      assert.equal(oplog.deviceFiles, 1);
      assert.ok(oplog.totalEvents >= 4);

      // 4. Deterministic LWW remote record merge
      const localRec = engine.repo.get("facts", sup!.current.id)!;
      const remoteNewer = {
        ...localRec,
        rev: localRec.rev + 2,
        updatedByDevice: "remote-laptop-99",
      };
      assert.equal(engine.repo.mergeRemoteRecord(remoteNewer), "applied");
      assert.equal(engine.repo.get("facts", sup!.current.id)?.rev, remoteNewer.rev);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("automatically migrates a legacy v1 vault into Storage v2 without data loss", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v04-mig-"));
    try {
      // Seed legacy v1 directory layout
      fs.mkdirSync(path.join(tmp, "runtime"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "documents", "active"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "tasks"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "sessions", "snapshots"), { recursive: true });

      fs.writeFileSync(
        path.join(tmp, "runtime", "memories.json"),
        JSON.stringify({
          version: 1,
          entries: [{ id: "legacy-fact-1", content: "Legacy preference preserved", target: "user", importance: 0.9 }],
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmp, "documents", "active", "note-1.md"),
        "---\ntitle: \"Legacy Guide\"\n---\n\nBody text with [[Next Topic]].\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmp, "documents", "index.json"),
        JSON.stringify({
          version: 1,
          documents: [
            {
              id: "legacy-doc-1",
              title: "Legacy Guide",
              description: "Migrated doc",
              status: "active",
              relativePath: "documents/active/note-1.md",
              project: "reading",
            },
          ],
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmp, "tasks", "tasks.json"),
        JSON.stringify({
          version: 1,
          tasks: [{ id: "legacy-task-1", title: "Finish book summary", status: "todo", priority: "p1", project: "reading" }],
        }),
        "utf8",
      );

      const engine = new MemloomEngine(tmp);
      assert.equal(engine.migration.migrated, true);
      assert.equal(engine.migration.factsMigrated, 1);
      assert.equal(engine.migration.notesMigrated, 1);
      assert.equal(engine.migration.tasksMigrated, 1);
      assert.equal(engine.docs.get("legacy-doc-1")?.links[0], "Next Topic");
      assert.equal(engine.runtime.get("legacy-fact-1")?.kind, "preference");
      assert.equal(engine.tasks.get("legacy-task-1")?.title, "Finish book summary");

      // Re-opening vault must not duplicate migration
      const reopened = new MemloomEngine(tmp);
      assert.equal(reopened.migration.migrated, false);
      assert.equal(reopened.runtime.list().length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("audits health, deduplicates safely, and serves the standalone original Studio MCP App bundle", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v04-studio-"));
    try {
      const vaultHome = path.join(tmp, "vault");
      const engine = new MemloomEngine(vaultHome);
      engine.docs.upsert({
        title: "Travel Checklist",
        body: "Always pack passport, universal adapter, offline maps, and travel insurance copy before flights.",
        project: "travel",
      });
      engine.docs.upsert({
        title: "Travel Checklist Updated",
        body: "Always pack passport, universal adapter, offline maps, and travel insurance copy before flights. Check visa rules.",
        project: "travel",
      });
      const preview = engine.consolidate({ dryRun: true });
      assert.equal(preview.duplicateDocs.length, 1);
      const applied = engine.consolidate({ dryRun: false });
      assert.ok(applied.safetyBackupDir && fs.existsSync(applied.safetyBackupDir));
      assert.equal(applied.archivedDocIds.length, 1);

      // Copy self-contained plugin bundle into an isolated directory (zero node_modules)
      const isolatedPlugin = path.join(tmp, "plugin");
      fs.cpSync(path.resolve("dist/plugin-bundle"), isolatedPlugin, { recursive: true });
      const mcpBin = path.join(isolatedPlugin, "bin", "memloom-mcp.mjs");

      const rpc = [
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
        }),
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "resources/read", params: { uri: "ui://memloom/workbench.html" } }),
        JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "memloom_open_workbench", arguments: {} } }),
      ].join("\n") + "\n";

      const proc = spawnSync(process.execPath, [mcpBin], {
        cwd: isolatedPlugin,
        input: rpc,
        env: { ...process.env, MEMLOOM_HOME: vaultHome, MEMLOOM_NO_BROWSER: "1" },
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
        timeout: 12000,
      });

      assert.equal(proc.status, 0, `Standalone Studio MCP failed: ${proc.error?.message || ""} ${proc.stderr}`);
      const msgs = proc.stdout
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { id?: number; result?: Record<string, unknown> });

      const html = ((msgs.find((m) => m.id === 2)?.result as { contents?: Array<{ text?: string }> })?.contents?.[0]?.text) ?? "";
      assert.ok(html.includes("Memloom Studio"), "Must contain original Memloom Studio title");
      assert.ok(html.includes("收件箱") && html.includes("Inbox"), "Must bundle bilingual i18n");
      assert.ok(!/<script[^>]+src=/i.test(html), "Must stay CSP self-contained");

      const dash = (msgs.find((m) => m.id === 3)?.result as {
        structuredContent?: { status?: { schemaVersion?: number }; agents?: unknown[]; domains?: unknown[] };
      })?.structuredContent;
      assert.equal(dash?.status?.schemaVersion, 3);
      assert.ok(Array.isArray(dash?.agents) && dash!.agents!.length >= 10);
      assert.ok(Array.isArray(dash?.domains));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

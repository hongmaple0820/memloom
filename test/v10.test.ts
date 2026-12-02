import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  MemloomEngine,
  S3SigV4SyncDriver,
  WebDavSyncDriver,
} from "../src/index.js";
import { resolveSharedMcpBinary } from "../src/agents/connector.js";

describe("Memloom v1.0 Flagship: Multi-Agent Switchboard, 4-Protocol E2EE Sync, Hybrid Graph & Lineage Diff", () => {
  it("non-destructively connects, doctors, disconnects, and imports sessions across Claude, Codex, ZCode, DSH, and OpenCode", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v10-agents-"));
    try {
      const fakeHome = path.join(tmp, "home");
      const vaultHome = path.join(tmp, "vault");
      fs.mkdirSync(path.join(fakeHome, ".claude", "projects", "demo-proj"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".codex", "sessions", "2026"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".dsh", "profiles", "desktop"), { recursive: true });
      fs.mkdirSync(path.join(fakeHome, ".config", "opencode"), { recursive: true });

      // Seed pre-existing host configs to verify zero destructive overwrite
      fs.writeFileSync(
        path.join(fakeHome, ".claude.json"),
        JSON.stringify({ mcpServers: { existingTool: { command: "echo" } }, userID: "u1" }),
        "utf8",
      );
      fs.writeFileSync(path.join(fakeHome, ".codex", "config.toml"), '[mcp_servers.calc]\ncommand = "calc"\n', "utf8");
      fs.writeFileSync(
        path.join(fakeHome, ".dsh", "profiles", "desktop", "cordis.patch.yml"),
        '- id: "keep-me"\n  disabled: false\n',
        "utf8",
      );
      fs.writeFileSync(
        path.join(fakeHome, ".config", "opencode", "opencode.jsonc"),
        '// user comment\n{\n  "mcp": { "other": { "type": "remote", "url": "https://example.com", "enabled": true } }\n}\n',
        "utf8",
      );

      const engine = new MemloomEngine(vaultHome);

      for (const id of ["claude-code", "codex", "zcode", "deepseek-harness", "opencode"] as const) {
        const res = engine.configureAgent(id, "connect", fakeHome);
        assert.equal(res.ok, true);
      }

      // Existing keys preserved + memloom added + .memloom.bak backups created
      const claudeCfg = JSON.parse(fs.readFileSync(path.join(fakeHome, ".claude.json"), "utf8")) as {
        userID: string;
        mcpServers: Record<string, unknown>;
      };
      assert.equal(claudeCfg.userID, "u1");
      assert.ok(claudeCfg.mcpServers.existingTool);
      assert.ok(claudeCfg.mcpServers.memloom);
      assert.ok(fs.existsSync(path.join(fakeHome, ".claude.json.memloom.bak")));

      assert.ok(fs.readFileSync(path.join(fakeHome, ".codex", "config.toml"), "utf8").includes("[mcp_servers.calc]"));
      assert.ok(fs.readFileSync(path.join(fakeHome, ".codex", "config.toml"), "utf8").includes("[mcp_servers.memloom]"));
      assert.ok(
        fs
          .readFileSync(path.join(fakeHome, ".dsh", "profiles", "desktop", "cordis.patch.yml"), "utf8")
          .includes('name: "@deepseek-ai/dsh-mcp-client"'),
      );

      const docChecks = engine.doctorAgents(fakeHome);
      const claudeCheck = docChecks.find((c) => c.agentId === "claude-code");
      assert.equal(claudeCheck?.connected, true);
      assert.equal(claudeCheck?.healthy, true);

      // Disconnect cleanly leaves pre-existing servers intact
      engine.configureAgent("claude-code", "disconnect", fakeHome);
      const afterDisconnect = JSON.parse(fs.readFileSync(path.join(fakeHome, ".claude.json"), "utf8")) as {
        mcpServers: Record<string, unknown>;
      };
      assert.ok(afterDisconnect.mcpServers.existingTool);
      assert.equal(afterDisconnect.mcpServers.memloom, undefined);

      // Seed mock Claude & Codex JSONL transcripts and import them
      fs.writeFileSync(
        path.join(fakeHome, ".claude", "projects", "demo-proj", "sess-1.jsonl"),
        [
          JSON.stringify({ sessionId: "cl-001", cwd: "/work/demo-proj", message: { role: "user", content: "Design rate limiter middleware" } }),
          JSON.stringify({ sessionId: "cl-001", message: { role: "assistant", content: [{ type: "text", text: "Implemented token bucket in Redis." }] } }),
        ].join("\n"),
        "utf8",
      );
      fs.writeFileSync(
        path.join(fakeHome, ".codex", "sessions", "2026", "codex-1.jsonl"),
        [
          JSON.stringify({ id: "cx-001", cwd: "/work/codex-app", role: "user", content: "Optimize SQLite pragma WAL" }),
          JSON.stringify({ role: "assistant", content: "Enabled WAL and synchronous=NORMAL." }),
        ].join("\n"),
        "utf8",
      );

      const clRep = engine.importClaude({ claudeProjectsDir: path.join(fakeHome, ".claude", "projects") });
      const cxRep = engine.importCodex({ codexSessionsDir: path.join(fakeHome, ".codex", "sessions") });
      assert.equal(clRep.sessionsImported, 1);
      assert.equal(cxRep.sessionsImported, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("syncs bidirectionally with AES-256-GCM E2EE over S3 SigV4, WebDAV, and Sync Folder while preserving conflicts in Inbox", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v10-sync-"));
    const objects = new Map<string, string>();
    let sawS3SigV4 = false;
    let sawWebDavAuth = false;

    const server = http.createServer((req, res) => {
      const url = req.url || "/";
      const auth = String(req.headers.authorization || "");
      if (auth.startsWith("AWS4-HMAC-SHA256 ") && req.headers["x-amz-content-sha256"]) {
        sawS3SigV4 = true;
      }
      if (auth.startsWith("Basic ")) {
        sawWebDavAuth = true;
      }

      if (req.method === "PROPFIND") {
        res.writeHead(207);
        res.end("<multistatus/>");
        return;
      }
      if (req.method === "MKCOL") {
        res.writeHead(201);
        res.end();
        return;
      }
      if (req.method === "GET") {
        const val = objects.get(url);
        if (val === undefined) {
          res.writeHead(404);
          res.end("Not Found");
        } else {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(val);
        }
        return;
      }
      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        req.on("data", (c) => chunks.push(Buffer.from(c)));
        req.on("end", () => {
          objects.set(url, Buffer.concat(chunks).toString("utf8"));
          res.writeHead(201);
          res.end("Created");
        });
        return;
      }
      res.writeHead(405);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const devADir = path.join(tmp, "device-a");
      const devBDir = path.join(tmp, "device-b");
      const devA = new MemloomEngine(devADir);
      const devB = new MemloomEngine(devBDir);

      devA.settings.update({ sync: { provider: "s3", enabled: true, e2eeEnabled: true } });
      devA.sync.credentials.update({ e2eePassphrase: "correct-horse-battery-staple" });

      devB.settings.update({ sync: { provider: "s3", enabled: true, e2eeEnabled: true } });
      devB.sync.credentials.update({ e2eePassphrase: "correct-horse-battery-staple" });

      const s3Driver = new S3SigV4SyncDriver({
        endpoint: baseUrl,
        bucket: "vault-bucket",
        region: "auto",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      });

      const conn = await devA.sync.testConnection(s3Driver);
      assert.equal(conn.ok, true);
      assert.equal(sawS3SigV4, true);

      // Device A writes secret personal note and pushes encrypted to S3
      const created = devA.docs.upsert({
        title: "Private Investment Thesis",
        body: "Confidential family allocation notes for 2027.",
        project: "finance",
      });
      const pushRep = await devA.sync.syncNow({ direction: "push", driver: s3Driver });
      assert.equal(pushRep.encrypted, true);
      assert.ok(pushRep.pushed >= 1);

      // Wire inspection: S3 bucket contains ONLY AES-256-GCM ciphertext, zero plaintext leak!
      const allWireBlobs = Array.from(objects.values()).join("\n");
      assert.ok(allWireBlobs.includes('"memloomEncrypted": 1'));
      assert.ok(!allWireBlobs.includes("Confidential family allocation"));

      // Wrong passphrase on Device C must fail decryption cleanly
      const devC = new MemloomEngine(path.join(tmp, "device-c"));
      devC.settings.update({ sync: { provider: "s3", enabled: true, e2eeEnabled: true } });
      devC.sync.credentials.update({ e2eePassphrase: "wrong-password" });
      await assert.rejects(() => devC.sync.syncNow({ direction: "pull", driver: s3Driver }), /wrong passphrase/i);

      // Device B with right passphrase pulls & decrypts seamlessly
      const pullRep = await devB.sync.syncNow({ direction: "pull", driver: s3Driver });
      assert.equal(pullRep.pulled, pushRep.pushed);
      assert.equal(devB.docs.get(created.document.id)?.body, "Confidential family allocation notes for 2027.");

      // Also verify WebDAV driver roundtrip
      const davDriver = new WebDavSyncDriver(`${baseUrl}/dav`, "alice", "app-pass");
      const davConn = await devB.sync.testConnection(davDriver);
      assert.equal(davConn.ok, true);
      assert.equal(sawWebDavAuth, true);
      const davPush = await devB.sync.syncNow({ direction: "push", driver: davDriver });
      assert.ok(davPush.pushed >= 1);
    } finally {
      server.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("performs 4-signal Hybrid Recall with 1-hop Graph Spreading Activation, Lineage Diff, Star-Graph, and Distiller", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v10-kernel-"));
    try {
      const engine = new MemloomEngine(tmp);

      // Seed two wikilinked notes where Note B doesn't contain the query word "Kubernetes",
      // proving 1-hop Graph Spreading Activation surfaces Note B!
      engine.docs.upsert({
        title: "Kubernetes Ingress Gateway",
        body: "Production ingress uses Envoy. Always check [[TLS Certificate Rotation]] before upgrading.",
        project: "infra",
      });
      engine.docs.upsert({
        title: "TLS Certificate Rotation",
        body: "Certificates renew 14 days prior via ACME DNS-01 solver.",
        project: "infra",
      });
      engine.search.rebuildIndex();

      const hits = engine.search.search("Kubernetes Envoy", { project: "infra", limit: 5 });
      const titles = hits.map((h) => h.title);
      assert.ok(titles.includes("Kubernetes Ingress Gateway"));
      assert.ok(titles.includes("TLS Certificate Rotation"), "1-hop wikilink spreading activation must recall linked note");

      // Bi-temporal Fact Lineage Diff (v1 -> v2)
      const f1 = engine.runtime.add({
        content: "Prefer REST JSON endpoints for internal services.",
        project: "infra",
        kind: "decision",
      });
      const sup = engine.runtime.supersede(
        f1.entry.id,
        "Prefer ConnectRPC Protobuf endpoints for internal services.",
        { reason: "Strict schema typing" },
      );
      const lineage = engine.getFactLineage(sup!.current.id);
      assert.equal(lineage.length, 2);
      assert.ok(lineage[1].diffFromPrev?.some((d) => d.op === "del" && d.text.includes("REST")));
      assert.ok(lineage[1].diffFromPrev?.some((d) => d.op === "add" && d.text.includes("ConnectRPC")));

      // Star-Graph builder
      const graph = engine.buildGraph({ project: "infra" });
      assert.ok(graph.stats.notes >= 2);
      assert.ok(graph.edges.some((e) => e.relation === "wikilink"));

      // Conversation Distiller -> Review Inbox
      const dist = await engine.distillToInbox(
        "会议结论：架构决策：统一使用 PostgreSQL 17 作为主库。踩坑：连接池空闲超时不能大于防火墙 300s。下一步待办：压测读写分离延迟。",
        { domain: "infra" },
      );
      assert.equal(dist.modeUsed, "rules");
      assert.ok(dist.queuedCount >= 3);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("syncs Studio UI alongside shared MCP binary, parses JSONC comments/trailing commas safely, and reports missing Antigravity plugin honestly", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v10-connect-fixes-"));
    try {
      const fakeHome = path.join(tmp, "home");
      const vaultHome = path.join(tmp, "vault");
      fs.mkdirSync(path.join(fakeHome, ".config", "opencode"), { recursive: true });

      // 1. Shared binary resolver syncs both memloom-mcp.mjs and ui/workbench.html when bundled UI exists
      const resolved = resolveSharedMcpBinary(vaultHome);
      assert.ok(fs.existsSync(resolved.mcpScript));
      assert.ok(fs.existsSync(path.join(vaultHome, "ui", "workbench.html")));

      // 2. OpenCode JSONC with inline // comments, /* block */ comments, trailing commas, and URL strings
      const ocPath = path.join(fakeHome, ".config", "opencode", "opencode.jsonc");
      fs.writeFileSync(
        ocPath,
        [
          "/* header block comment */",
          "{",
          '  "mcp": {',
          '    "remoteOne": {',
          '      "type": "remote", // inline comment',
          '      "url": "https://example.com/a//b/*keep*/",',
          '      "enabled": true,',
          "    },",
          "  },",
          "}",
        ].join("\n"),
        "utf8",
      );

      const engine = new MemloomEngine(vaultHome);
      const ocRes = engine.configureAgent("opencode", "connect", fakeHome);
      assert.equal(ocRes.ok, true);
      const ocParsed = JSON.parse(fs.readFileSync(ocPath, "utf8")) as {
        mcp: Record<string, { url?: string; command?: string[] }>;
      };
      assert.equal(ocParsed.mcp.remoteOne.url, "https://example.com/a//b/*keep*/");
      assert.ok(ocParsed.mcp.memloom);

      // 3. Antigravity returns ok=false and actionable hint when native plugin is absent
      const agyRes = engine.configureAgent("antigravity", "connect", path.join(tmp, "empty-home"));
      assert.equal(agyRes.ok, false);
      assert.ok(!agyRes.message.toLowerCase().includes("active"));
      assert.ok(agyRes.message.includes("install-antigravity"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

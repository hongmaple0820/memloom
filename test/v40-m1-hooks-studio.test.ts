import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  doctorAgents,
  formatSessionStartResponse,
  MemloomEngine,
  runSessionStart,
  runSessionStop,
  startStudioServer,
} from "../src/index.js";

describe("Memloom v4.0 M1: Universal Multi-Agent Hook Runtime & Standalone Web Studio", () => {
  it("formats SessionStart payloads natively for Antigravity, Claude Code, Cursor, and Gemini CLI", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-hooks-"));
    try {
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "repo");
      fs.mkdirSync(ws, { recursive: true });
      const engine = new MemloomEngine(vault, ws);
      engine.smartWriteFact({
        content: "Always validate JWT signatures cleanly in middleware.",
        domain: "repo",
        spaceId: "repo",
        tier: "L1",
        kind: "decision",
      });

      const agy = runSessionStart("antigravity", { cwd: ws, conversationId: "s-agy" }, engine);
      assert.ok(Array.isArray(agy.injectSteps), "Antigravity must receive injectSteps");

      const claude = runSessionStart("claude-code", { cwd: ws, session_id: "s-claude" }, engine);
      assert.equal(
        (claude.hookSpecificOutput as { hookEventName?: string })?.hookEventName,
        "SessionStart",
      );

      const cursor = runSessionStart("cursor", { workspace_roots: [ws], conversation_id: "s-cur" }, engine);
      assert.equal(typeof cursor.additional_context, "string");

      const gem = formatSessionStartResponse("gemini-cli", "# Context");
      assert.equal(
        (gem.hookSpecificOutput as { hookEventName?: string; additionalContext?: string })?.additionalContext,
        "# Context",
      );

      // Run Stop from Claude Code style transcript JSONL
      const transcript = path.join(tmp, "claude-transcript.jsonl");
      fs.writeFileSync(
        transcript,
        [
          JSON.stringify({ type: "user", message: { content: [{ type: "text", text: "记住以后都用 Vitest 跑单元测试" }] } }),
          JSON.stringify({ type: "assistant", message: { content: "架构决策：统一采用 Vitest 跑测试并在 src/test/demo.ts 验证。" } }),
        ].join("\n"),
        "utf8",
      );
      runSessionStop("claude-code", { cwd: ws, session_id: "s-claude", transcript_path: transcript }, engine);
      const audits = engine.audit.list(10);
      assert.ok(audits.some((a) => a.sourceAgent === "claude-code"));
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("non-destructively connects & disconnects hooks for Claude Code, Cursor, and Gemini CLI while preserving existing user hooks", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-conn-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(home, ".cursor"), { recursive: true });
      fs.mkdirSync(path.join(home, ".gemini"), { recursive: true });

      // Pre-seed custom existing hooks that MUST survive connect + disconnect
      fs.writeFileSync(
        path.join(home, ".claude", "settings.json"),
        JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo user-claude-hook" }] }] } }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(home, ".cursor", "hooks.json"),
        JSON.stringify({ version: 1, hooks: { sessionStart: [{ command: "echo user-cursor-hook" }] } }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(home, ".gemini", "settings.json"),
        JSON.stringify({ hooks: { AfterAgent: [{ hooks: [{ type: "command", command: "echo user-gemini-hook" }] }] } }),
        "utf8",
      );

      for (const agent of ["claude-code", "cursor", "gemini-cli"] as const) {
        const res = configureAgent(agent, "connect", { homeDir: home, vaultHome: vault });
        assert.equal(res.ok, true);
        assert.equal(res.hooksConnected, true);
      }

      const docsConnected = doctorAgents({ homeDir: home, vaultHome: vault });
      for (const id of ["claude-code", "cursor", "gemini-cli"]) {
        const d = docsConnected.find((x) => x.agentId === id)!;
        assert.equal(d.connected, true);
        assert.equal(d.hooksConnected, true, `${id} should report hooksConnected=true`);
        assert.equal(d.healthy, true);
      }

      // Disconnect all 3 cleanly
      for (const agent of ["claude-code", "cursor", "gemini-cli"] as const) {
        configureAgent(agent, "disconnect", { homeDir: home, vaultHome: vault });
      }

      const claudeRaw = fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8");
      const cursorRaw = fs.readFileSync(path.join(home, ".cursor", "hooks.json"), "utf8");
      const geminiRaw = fs.readFileSync(path.join(home, ".gemini", "settings.json"), "utf8");

      assert.ok(claudeRaw.includes("user-claude-hook") && !claudeRaw.includes("memloom-hook"));
      assert.ok(cursorRaw.includes("user-cursor-hook") && !cursorRaw.includes("memloom-hook"));
      assert.ok(geminiRaw.includes("user-gemini-hook") && !geminiRaw.includes("memloom-hook"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("serves Standalone Web Studio over loopback HTTP with token auth, Origin validation, tool dispatch, and live SSE updates", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-web-"));
    const srv = await startStudioServer({ port: 0, vaultHome: tmp });
    try {
      assert.ok(srv.url.startsWith("http://127.0.0.1:"));

      // 1. Unauthorized without token -> 401
      const unauth = await fetch(`${srv.url}/api/health`);
      assert.equal(unauth.status, 401);

      // 2. Disallowed cross-origin -> 403
      const badOrigin = await fetch(`${srv.url}/api/health`, {
        headers: {
          "X-Memloom-Token": srv.token,
          Origin: "https://evil.example",
        },
      });
      assert.equal(badOrigin.status, 403);

      // 3. Authenticated HTML injects Web Studio flags
      const pageRes = await fetch(srv.authenticatedUrl);
      assert.equal(pageRes.status, 200);
      const html = await pageRes.text();
      assert.ok(html.includes('name="memloom-web-studio"'));
      assert.ok(html.includes("Memloom Studio"));

      // 4. Authenticated SSE stream receives update event after a write tool call
      const sseController = new AbortController();
      const sseRes = await fetch(`${srv.url}/api/events`, {
        headers: { "X-Memloom-Token": srv.token },
        signal: sseController.signal,
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();

      const firstChunk = await reader.read();
      assert.ok(decoder.decode(firstChunk.value).includes(": connected"));

      // Dispatch memloom_remember + memloom_app_dashboard over HTTP
      const rememberRes = await fetch(`${srv.url}/api/tool`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Memloom-Token": srv.token,
        },
        body: JSON.stringify({
          name: "memloom_remember",
          arguments: { content: "Web Studio loopback SSE test fact", project: "studio-test", tier: "L1" },
        }),
      });
      assert.equal(rememberRes.status, 200);
      const rememberJson = (await rememberRes.json()) as { ok: boolean; structuredContent?: { action?: string } };
      assert.equal(rememberJson.ok, true);
      assert.equal(rememberJson.structuredContent?.action, "written");

      let sawUpdate = false;
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline && !sawUpdate) {
        const next = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((r) => setTimeout(() => r({ done: true, value: undefined }), 800)),
        ]);
        if (next.value && decoder.decode(next.value).includes("event: update")) {
          sawUpdate = true;
        }
      }
      sseController.abort();
      assert.equal(sawUpdate, true, "SSE /api/events must broadcast update after vault write");

      const dashRes = await fetch(`${srv.url}/api/tool`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Memloom-Token": srv.token },
        body: JSON.stringify({ name: "memloom_app_dashboard", arguments: {} }),
      });
      const dashJson = (await dashRes.json()) as { structuredContent?: { status?: { schemaVersion?: number } } };
      assert.equal(dashJson.structuredContent?.status?.schemaVersion, 3);
    } finally {
      await srv.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  createMemloomDispatcher,
  MemloomEngine,
  smokeTestAgentPlatform,
} from "../src/index.js";

describe("Memloom v6.6: Idempotent Bootstrap, Same-Space Dedup, Anti-Rot Batch Ack & 7/7 Hook Smoke", () => {
  it("re-bootstraps idempotently with manifest-scoped anchors and cleans pre-existing duplicates", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v66-boot-"));
    try {
      const vault = path.join(tmp, "vault");
      const repo = path.join(tmp, "my-app");
      fs.mkdirSync(path.join(repo, "src", "core"), { recursive: true });
      fs.writeFileSync(path.join(repo, "src", "core", "index.ts"), "export const v = 1;\n", "utf8");
      fs.writeFileSync(
        path.join(repo, "package.json"),
        JSON.stringify({ name: "my-app", scripts: { build: "tsc -p tsconfig.json" }, dependencies: { preact: "^10" } }),
        "utf8",
      );

      const engine = new MemloomEngine(vault);
      const first = engine.bootstrapWorkspace(repo, { spaceId: "my-app" });
      assert.equal(first.ok, true);
      assert.equal(first.factsCreated, 2);
      assert.equal(first.notesCreated, 2);

      // Inject legacy duplicate auto-seed fact & note
      engine.runtime.add({
        content: "[my-app] Tech stack: Node.js. Key commands: npm run build -> `old`.",
        domain: "my-app",
        spaceId: "my-app",
        tier: "L1",
        kind: "decision",
        tags: ["auto-seed", "toolchain"],
        sourceAgent: "memloom-bootstrap",
      });
      engine.docs.upsert({
        title: "my-app — Architecture & Module Map",
        body: "# Old duplicate architecture doc",
        project: "my-app",
        spaceId: "my-app",
        sourceAgent: "memloom-bootstrap",
      });

      // Modify package.json and re-bootstrap with force: true
      fs.writeFileSync(
        path.join(repo, "package.json"),
        JSON.stringify({ name: "my-app", scripts: { build: "tsc", test: "node --test" }, dependencies: { preact: "^10" } }),
        "utf8",
      );
      const second = engine.bootstrapWorkspace(repo, { spaceId: "my-app", force: true });
      assert.equal(second.ok, true);
      assert.ok((second.duplicatesCleaned ?? 0) >= 2, `Expected duplicatesCleaned >= 2, got ${second.duplicatesCleaned}`);

      const activeToolchain = engine.runtime
        .list({ spaceId: "my-app", validity: "active" })
        .filter((f) => f.tags.includes("toolchain"));
      assert.equal(activeToolchain.length, 1);
      assert.ok(activeToolchain[0].anchors.includes("package.json"));
      assert.ok(
        activeToolchain[0].anchors.every((a) => !a.startsWith("src/")),
        `Tech stack anchors must be manifest-scoped, got: ${activeToolchain[0].anchors.join(", ")}`,
      );

      const activeArchDocs = engine.docs
        .list({ spaceId: "my-app", status: "active" })
        .filter((d) => d.title === "my-app — Architecture & Module Map");
      assert.equal(activeArchDocs.length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("never deduplicates identical facts across distinct memory spaces while deduplicating within same space", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v66-dedup-"));
    try {
      const vault = path.join(tmp, "vault");
      const engine = new MemloomEngine(vault);
      const sharedBody = "Guardrails: SOUL.md says who you are and how you work. Change it only when your owner asks.";

      engine.runtime.add({
        content: `[space-alpha] ${sharedBody}`,
        domain: "space-alpha",
        spaceId: "space-alpha",
        tier: "L1",
        kind: "guardrail",
        importance: 0.9,
      });
      engine.runtime.add({
        content: `[space-beta] ${sharedBody}`,
        domain: "space-beta",
        spaceId: "space-beta",
        tier: "L1",
        kind: "guardrail",
        importance: 0.9,
      });
      // Near-duplicate within the SAME space (space-alpha)
      engine.runtime.add({
        content: `[space-alpha] ${sharedBody} Always keep it concise.`,
        domain: "space-alpha",
        spaceId: "space-alpha",
        tier: "L1",
        kind: "guardrail",
        importance: 0.8,
      });

      const rep = engine.consolidate({ dryRun: true });
      assert.equal(rep.duplicateRuntime.length, 1, `Expected 1 same-space duplicate, got ${JSON.stringify(rep.duplicateRuntime)}`);
      const keep = engine.runtime.get(rep.duplicateRuntime[0].keepId);
      const drop = engine.runtime.get(rep.duplicateRuntime[0].removeId);
      assert.equal(keep?.spaceId, "space-alpha");
      assert.equal(drop?.spaceId, "space-alpha");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("batch-acknowledges suspect_stale alerts via acknowledgeAllFresh() and exposes ack_all in tool schema", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v66-ackall-"));
    try {
      const vault = path.join(tmp, "vault");
      const engine = new MemloomEngine(vault);
      const f1 = engine.runtime.add({ content: "Fact one for churn test", domain: "proj-a", spaceId: "proj-a" });
      const f2 = engine.runtime.add({ content: "Fact two for churn test", domain: "proj-a", spaceId: "proj-a" });
      engine.runtime.update(f1.entry.id, { rotStatus: "suspect_stale", rotReason: "modified" });
      engine.runtime.update(f2.entry.id, { rotStatus: "suspect_stale", rotReason: "modified" });

      assert.equal(engine.antiRot.listAlerts("proj-a").length, 2);
      const ackRes = engine.antiRot.acknowledgeAllFresh("proj-a");
      assert.equal(ackRes.acknowledgedCount, 2);
      assert.equal(engine.antiRot.listAlerts("proj-a").length, 0);

      const dispatcher = createMemloomDispatcher({ vaultHome: vault });
      const tool = dispatcher.listTools().find((t) => t.name === "memloom_anti_rot");
      const opEnum = (tool?.inputSchema as { properties?: { op?: { enum?: string[] } } })?.properties?.op?.enum ?? [];
      assert.ok(opEnum.includes("ack_all"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("discovers nested Antigravity and camelCase Cursor SessionStart hooks during smoke test", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v66-hooks-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "ws");
      const agyDir = path.join(home, ".gemini", "config", "plugins", "memloom");
      fs.mkdirSync(path.join(agyDir, "bin"), { recursive: true });
      fs.mkdirSync(path.join(home, ".cursor"), { recursive: true });
      fs.mkdirSync(ws, { recursive: true });

      const engine = new MemloomEngine(vault);
      engine.runtime.add({
        content: "Hook smoke test preference memory for nested schema discovery",
        domain: "personal",
        spaceId: "personal",
        tier: "L0",
        kind: "preference",
        sourceAgent: "test",
      });

      // Mirror built plugin binaries into isolated Antigravity plugin dir
      fs.writeFileSync(path.join(agyDir, "plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.15" }), "utf8");
      fs.copyFileSync(path.resolve("dist/plugin-bundle/bin/memloom-mcp.mjs"), path.join(agyDir, "bin", "memloom-mcp.mjs"));
      fs.copyFileSync(path.resolve("dist/plugin-bundle/bin/memloom-hook.mjs"), path.join(agyDir, "bin", "memloom-hook.mjs"));
      fs.writeFileSync(
        path.join(agyDir, "mcp_config.json"),
        JSON.stringify({
          mcpServers: {
            memloom: {
              command: process.execPath,
              args: ["./bin/memloom-mcp.mjs", "--agent", "antigravity"],
            },
          },
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(agyDir, "hooks.json"),
        JSON.stringify({
          "memloom-lifecycle": {
            enabled: true,
            SessionStart: [
              { type: "command", command: `"${process.execPath}" ./bin/memloom-hook.mjs SessionStart` },
            ],
          },
        }),
        "utf8",
      );

      const agySmoke = await smokeTestAgentPlatform("antigravity", {
        homeDir: home,
        vaultHome: vault,
        workspacePath: ws,
        timeoutMs: 12000,
      });
      assert.equal(agySmoke.ok, true, `antigravity smoke failed: ${agySmoke.detail}`);
      assert.equal(agySmoke.mode, "hook+mcp");
      assert.equal(agySmoke.hookOk, true);
      assert.equal(agySmoke.mcpOk, true);

      fs.writeFileSync(path.join(home, ".cursor", "mcp.json"), "{}", "utf8");
      const cursorConn = configureAgent("cursor", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(cursorConn.ok, true);
      const cursorSmoke = await smokeTestAgentPlatform("cursor", {
        homeDir: home,
        vaultHome: vault,
        workspacePath: ws,
        timeoutMs: 12000,
      });
      assert.equal(cursorSmoke.ok, true, `cursor smoke failed: ${cursorSmoke.detail}`);
      assert.equal(cursorSmoke.mode, "hook+mcp");
      assert.equal(cursorSmoke.hookOk, true);
      assert.equal(cursorSmoke.mcpOk, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

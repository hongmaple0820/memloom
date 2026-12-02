import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildMagpieLiveSnapshot,
  configureAgent,
  createMemloomPlugin,
  doctorAgents,
  getAgentCapability,
  MemloomEngine,
  processOpenStudioRequest,
  writeMagpieLiveFile,
} from "../src/index.js";

describe("Memloom v5.3: OpenCode ESM Plugin & Magpie Native Page + Library MCP", () => {
  it("builds self-contained dist/opencode-plugin and dist/magpie-plugin bundles cleanly", () => {
    const ocDir = path.resolve("dist/opencode-plugin");
    assert.ok(fs.existsSync(path.join(ocDir, "package.json")));
    assert.ok(fs.existsSync(path.join(ocDir, "index.mjs")));
    assert.ok(fs.existsSync(path.join(ocDir, "bin", "memloom-mcp.mjs")));
    assert.ok(fs.existsSync(path.join(ocDir, "ui", "workbench.html")));
    const ocPkg = JSON.parse(fs.readFileSync(path.join(ocDir, "package.json"), "utf8")) as {
      name?: string;
      main?: string;
    };
    assert.equal(ocPkg.name, "opencode-memloom");
    assert.equal(ocPkg.main, "./index.mjs");

    const mpDir = path.resolve("dist/magpie-plugin");
    assert.ok(fs.existsSync(path.join(mpDir, "package.json")));
    assert.ok(fs.existsSync(path.join(mpDir, "index.mjs")));
    assert.ok(fs.existsSync(path.join(mpDir, "memloom.hooks.mjs")));
    assert.ok(fs.existsSync(path.join(mpDir, "page", "index.html")));
    assert.ok(fs.existsSync(path.join(mpDir, "page", "icon.svg")));
    assert.ok(fs.existsSync(path.join(mpDir, "page", "live.js")));
    const mpPkg = JSON.parse(fs.readFileSync(path.join(mpDir, "package.json"), "utf8")) as {
      name?: string;
      magpie?: { page?: { file?: string; icon?: string }; hooks?: string };
    };
    assert.equal(mpPkg.name, "magpie-memloom");
    assert.equal(mpPkg.magpie?.page?.file, "page/index.html");
    assert.equal(mpPkg.magpie?.page?.icon, "page/icon.svg");
    assert.equal(mpPkg.magpie?.hooks, "./memloom.hooks.mjs");

    const pageHtml = fs.readFileSync(path.join(mpDir, "page", "index.html"), "utf8");
    assert.ok(pageHtml.includes("_magpie/bridge.js"));
    assert.ok(!/<script[^>]+src=["']https?:/i.test(pageHtml));
  });

  it("connects Magpie library.json non-destructively and writes OpenCode AGENTS.md guidance", () => {
    assert.equal(getAgentCapability("opencode").pluginKind, "opencode-plugin");
    assert.equal(getAgentCapability("magpie").uiMode, "magpie-page");
    assert.equal(getAgentCapability("magpie").nativePanelSupported, true);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v53-conn-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".config", "magpie"), { recursive: true });
      fs.mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });

      fs.writeFileSync(
        path.join(home, ".config", "magpie", "library.json"),
        JSON.stringify({
          sharedSkills: true,
          mcp: [{ name: "chrome", transport: "stdio", command: "node", args: ["chrome.js"], agents: ["codex"] }],
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(home, ".config", "opencode", "opencode.jsonc"),
        `{\n  // user comment\n  "mcp": { "existing": { "type": "local", "command": ["echo"] } },\n}\n`,
        "utf8",
      );

      const mpConn = configureAgent("magpie", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(mpConn.ok, true);
      const mpLib = JSON.parse(fs.readFileSync(mpConn.configPath, "utf8")) as {
        sharedSkills?: boolean;
        mcp?: Array<{ name?: string; transport?: string; command?: string; args?: string[] }>;
      };
      assert.equal(mpLib.sharedSkills, true);
      assert.ok(mpLib.mcp?.some((m) => m.name === "chrome"));
      assert.ok(mpLib.mcp?.some((m) => m.name === "memloom" && m.transport === "stdio"));

      const ocConn = configureAgent("opencode", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(ocConn.ok, true);
      const ocAgentsMd = fs.readFileSync(path.join(home, ".config", "opencode", "AGENTS.md"), "utf8");
      assert.ok(ocAgentsMd.includes("memloom_open_workbench"));

      const checks = doctorAgents({ homeDir: home, vaultHome: vault });
      const mpCheck = checks.find((c) => c.agentId === "magpie");
      assert.equal(mpCheck?.connected, true);
      assert.equal(mpCheck?.uiMode, "magpie-page");
      assert.equal(mpCheck?.nativePanelSupported, true);
      assert.equal(mpCheck?.healthy, true);

      configureAgent("magpie", "disconnect", { homeDir: home, vaultHome: vault });
      const mpLibAfter = JSON.parse(fs.readFileSync(mpConn.configPath, "utf8")) as {
        mcp?: Array<{ name?: string }>;
      };
      assert.equal(mpLibAfter.mcp?.some((m) => m.name === "memloom"), false);
      assert.equal(mpLibAfter.mcp?.some((m) => m.name === "chrome"), true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs dual OpenCode/Magpie ESM plugin tools and injects bounded context via system transform", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v53-plugin-"));
    try {
      const vault = path.join(tmp, "vault");
      const ws = path.join(tmp, "repo");
      fs.mkdirSync(ws, { recursive: true });

      const plugin = createMemloomPlugin({ vaultHome: vault, workspacePath: ws });
      const rememberOut = await plugin.tool.memloom_remember.execute({
        content: "Use Preact single-file bundles cleanly for Magpie & OpenCode tools.",
        tier: "L1",
        kind: "decision",
      });
      assert.ok(rememberOut.length > 0);

      const searchOut = await plugin.tool.memloom_search.execute({ query: "Preact", limit: 5 });
      assert.ok(searchOut.includes("Preact"));

      const sysOut = { system: [] as string[] };
      await plugin["experimental.chat.system.transform"]({}, sysOut);
      assert.ok(sysOut.system.some((s) => s.includes("Memloom Memory Context") && s.includes("Preact")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("builds Magpie live.js snapshots cleanly and deduplicates openStudioRequest invocations", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v53-hooks-"));
    const prevNoBrowser = process.env.MEMLOOM_NO_BROWSER;
    process.env.MEMLOOM_NO_BROWSER = "1";
    let closeStudio: (() => Promise<void>) | undefined;

    try {
      const vault = path.join(tmp, "vault");
      const pageDir = path.join(tmp, "page");
      const engine = new MemloomEngine(vault);
      engine.smartWriteFact({
        content: "Magpie page uses local live.js without direct HTTP fetch.",
        tier: "L1",
        kind: "decision",
        spaceId: "default",
      });
      engine.queue.stop();

      const snap = buildMagpieLiveSnapshot(vault);
      assert.equal(snap.tierStats.l1Count >= 1, true);
      const livePath = writeMagpieLiveFile(pageDir, snap);
      const liveText = fs.readFileSync(livePath, "utf8");
      assert.ok(liveText.startsWith("globalThis.MemloomMagpieLive = "));
      assert.ok(liveText.includes("Magpie page uses local live.js"));

      const now = 1_700_000_000_000;
      const stale = await processOpenStudioRequest(
        { at: now - 30_000, tab: "skills" },
        { lastHandledAt: 0, nowMs: now, vaultHome: vault, openBrowser: false, inProcess: true },
      );
      assert.equal(stale.handled, false);

      const fresh = await processOpenStudioRequest(
        { at: now - 500, tab: "skills" },
        { lastHandledAt: 0, nowMs: now, vaultHome: vault, openBrowser: false, inProcess: true },
      );
      closeStudio = fresh.closeInProcess;
      assert.equal(fresh.handled, true);
      assert.ok(fresh.targetUrl?.endsWith("#skills"));

      const dup = await processOpenStudioRequest(
        { at: now - 500, tab: "skills" },
        { lastHandledAt: fresh.handledAt, nowMs: now, vaultHome: vault, openBrowser: false, inProcess: true },
      );
      assert.equal(dup.handled, false);
    } finally {
      if (closeStudio) await closeStudio().catch(() => undefined);
      if (prevNoBrowser === undefined) delete process.env.MEMLOOM_NO_BROWSER;
      else process.env.MEMLOOM_NO_BROWSER = prevNoBrowser;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("installs OpenCode and Magpie bundles cleanly via `memloom install-plugin` CLI", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v53-cli-"));
    try {
      const cliJs = path.resolve("dist/cli.js");
      const ocDest = path.join(tmp, "oc-plugin");
      const mpDest = path.join(tmp, "mp-plugin");

      const r1 = spawnSync(process.execPath, [cliJs, "install-plugin", "opencode", "--target", ocDest], {
        encoding: "utf8",
        timeout: 8000,
      });
      assert.equal(r1.status, 0, r1.stderr);
      assert.ok(fs.existsSync(path.join(ocDest, "index.mjs")));
      assert.ok(fs.existsSync(path.join(ocDest, "package.json")));

      const r2 = spawnSync(process.execPath, [cliJs, "install-plugin", "magpie", "--target", mpDest], {
        encoding: "utf8",
        timeout: 8000,
      });
      assert.equal(r2.status, 0, r2.stderr);
      assert.ok(fs.existsSync(path.join(mpDest, "memloom.hooks.mjs")));
      assert.ok(fs.existsSync(path.join(mpDest, "page", "index.html")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

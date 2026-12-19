import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  configureAgent,
  createMemloomDispatcher,
  detectInstalledAgents,
  doctorAgents,
  extractByLocalRules,
  isEphemeralNodeBinary,
  isInternalOrEphemeralWorkspace,
  isNoisyMemoryText,
  MemloomEngine,
  probeAgentPlatform,
  resolveStableNodeBinary,
  syncAllRuntimes,
} from "../src/index.js";
import { formatSessionStartResponse, normalizeHookAgentId, runSessionStop } from "../src/hooks/runtime.js";

describe("Memloom v6.4: Cross-Platform Effectiveness, Self-Heal Audit & Smart Gate 2.0", () => {
  it("resolves stable Node binary and avoids ephemeral IDE/temp runtimes", () => {
    const ephemeral = "C:\\Users\\Alice\\.workbuddy-ai\\binaries\\node\\versions\\22.23.4-6\\node.exe";
    assert.equal(isEphemeralNodeBinary(ephemeral), true);
    assert.equal(isEphemeralNodeBinary("C:\\Users\\Alice\\AppData\\Local\\Temp\\node.exe"), true);
    assert.equal(isEphemeralNodeBinary(process.execPath), isEphemeralNodeBinary(process.execPath));

    const resolvedFromEphemeral = resolveStableNodeBinary(ephemeral);
    if (process.platform === "win32" && !isEphemeralNodeBinary(process.execPath)) {
      assert.equal(isEphemeralNodeBinary(resolvedFromEphemeral), false);
    }
    if (!isEphemeralNodeBinary(process.execPath)) {
      assert.equal(resolveStableNodeBinary(process.execPath), process.execPath);
    }
  });

  it("connects and disconnects Codex hooks without clobbering existing third-party hooks", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-codex-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const codexDir = path.join(home, ".codex");
      fs.mkdirSync(codexDir, { recursive: true });
      fs.writeFileSync(path.join(codexDir, "config.toml"), "", "utf8");
      fs.writeFileSync(
        path.join(codexDir, "hooks.json"),
        JSON.stringify(
          {
            hooks: {
              PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "rtk hook codex" }] }],
              Stop: [{ hooks: [{ type: "command", command: "custom-stop-hook" }] }],
            },
          },
          null,
          2,
        ),
        "utf8",
      );

      assert.equal(normalizeHookAgentId("codex"), "codex");
      const formatted = formatSessionStartResponse("codex", "# Test Context") as {
        hookSpecificOutput?: { hookEventName?: string; additionalContext?: string };
      };
      assert.equal(formatted.hookSpecificOutput?.hookEventName, "SessionStart");
      assert.equal(formatted.hookSpecificOutput?.additionalContext, "# Test Context");

      const conn = configureAgent("codex", "connect", { homeDir: home, vaultHome: vault });
      assert.equal(conn.ok, true);
      assert.equal(conn.hooksConnected, true);

      const hooksAfter = JSON.parse(fs.readFileSync(path.join(codexDir, "hooks.json"), "utf8")) as {
        hooks: Record<string, Array<{ hooks?: Array<{ command?: string }> }>>;
      };
      assert.equal(hooksAfter.hooks.PreToolUse.length, 1);
      assert.ok(hooksAfter.hooks.SessionStart.some((e) => e.hooks?.[0]?.command?.includes("--agent codex")));
      assert.ok(hooksAfter.hooks.Stop.some((e) => e.hooks?.[0]?.command?.includes("custom-stop-hook")));
      assert.ok(hooksAfter.hooks.Stop.some((e) => e.hooks?.[0]?.command?.includes("--agent codex")));

      const checks = doctorAgents({ homeDir: home, vaultHome: vault });
      const codexCheck = checks.find((c) => c.agentId === "codex");
      assert.equal(codexCheck?.hooksSupported, true);
      assert.equal(codexCheck?.hooksConnected, true);
      assert.equal(codexCheck?.attributed, true);
      assert.equal(codexCheck?.healthy, true);

      configureAgent("codex", "disconnect", { homeDir: home, vaultHome: vault });
      const hooksDisc = JSON.parse(fs.readFileSync(path.join(codexDir, "hooks.json"), "utf8")) as {
        hooks: Record<string, Array<{ hooks?: Array<{ command?: string }> }>>;
      };
      assert.equal(hooksDisc.hooks.PreToolUse.length, 1);
      assert.equal(hooksDisc.hooks.SessionStart, undefined);
      assert.equal(hooksDisc.hooks.Stop.length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports WorkBuddy dual-directory (.workbuddy + .workbuddy-ai) and flags partial sync in doctor", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-wb-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const wbClassic = path.join(home, ".workbuddy");
      const wbAi = path.join(home, ".workbuddy-ai");
      fs.mkdirSync(wbClassic, { recursive: true });
      fs.mkdirSync(wbAi, { recursive: true });
      fs.writeFileSync(
        path.join(wbClassic, "mcp.json"),
        JSON.stringify({
          mcpServers: {
            memloom: {
              command: process.execPath,
              args: [path.join(vault, "bin", "memloom-mcp.mjs")],
            },
          },
        }),
        "utf8",
      );

      const detected = detectInstalledAgents(home).find((a) => a.id === "workbuddy");
      assert.equal(detected?.detected, true);
      assert.equal(detected?.installed, true);

      // Doctor must flag missing .workbuddy-ai config and missing --agent attribution
      const before = doctorAgents({ homeDir: home, vaultHome: vault }).find((c) => c.agentId === "workbuddy");
      assert.equal(before?.healthy, false);
      assert.ok(before?.issues.some((i) => i.includes(".workbuddy-ai")));
      assert.ok(before?.issues.some((i) => i.includes("--agent")));

      // Reconnecting syncs BOTH directories and adds attribution
      configureAgent("workbuddy", "connect", { homeDir: home, vaultHome: vault });
      assert.ok(fs.readFileSync(path.join(wbAi, "mcp.json"), "utf8").includes("--agent"));
      assert.ok(fs.readFileSync(path.join(wbAi, "settings.json"), "utf8").includes("memloom-hook"));
      assert.ok(fs.readFileSync(path.join(wbClassic, "mcp.json"), "utf8").includes("--agent"));
      assert.ok(fs.readFileSync(path.join(wbClassic, "settings.json"), "utf8").includes("memloom-hook"));

      const after = doctorAgents({ homeDir: home, vaultHome: vault }).find((c) => c.agentId === "workbuddy");
      assert.equal(after?.healthy, true);
      assert.equal(after?.attributed, true);
      assert.equal(after?.hooksConnected, true);

      const probe = probeAgentPlatform("workbuddy", { homeDir: home, vaultHome: vault });
      assert.equal(probe.ok, true);
      assert.equal(probe.mcpReady, true);
      assert.equal(probe.hookReady, true);
      assert.equal(probe.attributed, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects and deduplicates orphaned duplicate [mcp_servers.memloom] blocks in Codex config.toml", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-codex-dup-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const codexDir = path.join(home, ".codex");
      fs.mkdirSync(codexDir, { recursive: true });
      const tomlPath = path.join(codexDir, "config.toml");
      fs.writeFileSync(
        tomlPath,
        [
          '[windows]',
          'sandbox = "elevated"',
          '',
          '[mcp_servers.memloom]',
          `command = ${JSON.stringify(process.execPath)}`,
          `args = [${JSON.stringify(path.join(vault, "bin", "memloom-mcp.mjs"))}]`,
          '# <<< memloom <<<',
          '',
          '[mcp_servers.other]',
          'url = "https://example.com/mcp"',
          '',
          '# >>> memloom >>>',
          '[mcp_servers.memloom]',
          `command = ${JSON.stringify(process.execPath)}`,
          `args = [${JSON.stringify(path.join(vault, "bin", "memloom-mcp.mjs"))}, "--agent", "codex"]`,
          '# <<< memloom <<<',
          '',
        ].join("\n"),
        "utf8",
      );

      const before = doctorAgents({ homeDir: home, vaultHome: vault }).find((c) => c.agentId === "codex");
      assert.equal(before?.healthy, false);
      assert.ok(before?.issues.some((i) => i.includes("Duplicate [mcp_servers.memloom]")));

      configureAgent("codex", "connect", { homeDir: home, vaultHome: vault });
      const cleaned = fs.readFileSync(tomlPath, "utf8");
      const matches = cleaned.match(/^\s*\[mcp_servers\.memloom\]\s*$/gm) ?? [];
      assert.equal(matches.length, 1);
      assert.ok(cleaned.includes('[mcp_servers.other]'));
      assert.ok(cleaned.includes('"--agent", "codex"'));

      const after = doctorAgents({ homeDir: home, vaultHome: vault }).find((c) => c.agentId === "codex");
      assert.equal(after?.healthy, true);
      assert.equal(after?.attributed, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("flags deleted temporary MCP script paths and ephemeral Node binaries in doctorAgents()", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-doc-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      const orcaDir = path.join(home, ".orca", "plugins", "memloom");
      fs.mkdirSync(orcaDir, { recursive: true });
      fs.writeFileSync(
        path.join(orcaDir, "orca-plugin.json"),
        JSON.stringify({
          manifestVersion: 2,
          id: "memloom",
          contributes: {
            mcpServers: [
              {
                name: "memloom",
                command: "C:\\Users\\Alice\\.workbuddy-ai\\binaries\\node\\versions\\22.23.4-6\\node.exe",
                args: [path.join(os.tmpdir(), "memloom-v51-mcp-GONE", "vault", "bin", "memloom-mcp.mjs"), "--agent", "orca"],
                env: { MEMLOOM_SOURCE_AGENT: "orca" },
              },
            ],
          },
        }),
        "utf8",
      );

      const orcaCheck = doctorAgents({ homeDir: home, vaultHome: vault }).find((c) => c.agentId === "orca");
      assert.equal(orcaCheck?.connected, true);
      assert.equal(orcaCheck?.healthy, false);
      assert.ok(orcaCheck?.issues.some((i) => i.includes("temporary directory") || i.includes("missing")));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("prevents Smart Gate 2.0 noise: questions, AI greetings, and Markdown table rows", () => {
    assert.equal(isNoisyMemoryText("我发现我明明设置的始终允许，最高权限，为什么 ai 还是询问授权呢", { role: "user", forPreferenceOrGuardrail: true }), true);
    assert.equal(isNoisyMemoryText("你要是愿意，可以跟我说说你自己——怎么称呼你、你在做什么、有什么习惯或规矩——我记下来，以后就记得了。", { role: "assistant" }), true);
    assert.equal(isNoisyMemoryText("| **@hongmaple0820/dsh-wxmp** | `1.2.1` | 曾踩坑，已修复 |", { role: "assistant" }), true);
    assert.equal(isNoisyMemoryText("严禁在生产环境使用明文密码或提交 .env 文件", { role: "user", forPreferenceOrGuardrail: true }), false);

    // Assistant greetings never become preference facts
    const assistantRes = extractByLocalRules(
      "你说过的重要偏好我会记下来。你要是愿意，以后我都按你的习惯来。",
      "main",
      "claude-code",
      { role: "assistant" },
    );
    assert.equal(assistantRes.length, 0);

    // Valid decision from assistant is still captured
    const decisionRes = extractByLocalRules(
      "最终决定：所有跨端插件统一使用系统 Node 绝对路径避免版本漂移。",
      "memloom",
      "antigravity",
      { role: "assistant" },
    );
    assert.equal(decisionRes.length, 1);
    assert.equal(decisionRes[0].factKind, "decision");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-stop-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      runSessionStop(
        "antigravity",
        {
          conversationId: "conv-noise-1",
          lastUserInput: "我发现我明明设置的始终允许，最高权限，为什么 ai 还是询问授权呢",
        },
        engine,
      );
      assert.equal(engine.runtime.list({ tier: "L0" }).length, 0);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("ignores internal agent bot/worktree workspaces during auto-seed", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-boot-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      assert.equal(isInternalOrEphemeralWorkspace("C:\\Users\\Admin\\.orca\\bots\\pull-request-review"), true);
      assert.equal(isInternalOrEphemeralWorkspace("E:\\repo\\.claude\\worktrees\\feat-x"), true);
      assert.equal(isInternalOrEphemeralWorkspace("E:\\project\\maple\\memloom"), false);

      const botDir = path.join(tmp, ".orca", "bots", "security-check");
      fs.mkdirSync(botDir, { recursive: true });
      fs.writeFileSync(path.join(botDir, "package.json"), JSON.stringify({ name: "security-check" }), "utf8");
      assert.equal(engine.bootstrapper.hasRecognizableProject(botDir), false);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("isolates unpinned personal L1 decisions from unrelated projects while preserving guardrails", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-l1-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      engine.runtime.add({
        content: "E:\\project\\maple\\skills restructured into Monorepo (Option C)",
        domain: "personal",
        spaceId: "personal",
        tier: "L1",
        kind: "decision",
        pinned: false,
      });
      engine.runtime.add({
        content: "Always run npm test before publishing releases",
        domain: "personal",
        spaceId: "personal",
        tier: "L1",
        kind: "guardrail",
        pinned: false,
      });
      engine.runtime.add({
        content: "maple-strike uses standalone WebSocket gateway",
        domain: "maple-strike",
        spaceId: "maple-strike",
        tier: "L1",
        kind: "decision",
      });

      const view = engine.compileView({ project: "maple-strike" });
      const l1 = view.l1Facts ?? [];
      assert.ok(l1.some((f) => f.content.includes("maple-strike")));
      assert.ok(l1.some((f) => f.content.includes("Always run npm test")));
      assert.ok(!l1.some((f) => f.content.includes("restructured into Monorepo")));
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("respects MEMLOOM_DISABLE_AUTO_SYNC and returns rich effectiveness data from memloom_agents_detect", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v64-mcp-"));
    const prevEnv = process.env.MEMLOOM_DISABLE_AUTO_SYNC;
    try {
      process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      const syncRes = syncAllRuntimes(engine);
      assert.equal(syncRes.updatedPlugins.length, 0);
      assert.equal(syncRes.syncedFiles.length, 0);

      const dispatcher = createMemloomDispatcher({ engine });
      const res = await dispatcher.callTool("memloom_agents_detect", {});
      assert.ok(res.content[0].text.includes("Memloom Cross-Platform Status:"));
      assert.ok(Array.isArray(res.structuredContent?.effectiveness));
      assert.ok(res.structuredContent?.summary);
      engine.queue.stop();
    } finally {
      if (prevEnv === undefined) delete process.env.MEMLOOM_DISABLE_AUTO_SYNC;
      else process.env.MEMLOOM_DISABLE_AUTO_SYNC = prevEnv;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

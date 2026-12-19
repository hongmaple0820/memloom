#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  collectSetupCandidates,
  detectWizardLang,
  executeFullUninstall,
  executeSetupPlan,
  inspectStorageScope,
  inspectVersionStatus,
  installAllDetectedPlugins,
  installPlatformPlugin,
  loadWorkspaceTeamPack,
  MemloomEngine,
  normalizePluginPlatform,
  normalizeProjectKey,
  openUrlInBrowser,
  planFullUninstall,
  resolveExplicitAgentsArg,
  runAutoUpdateCycle,
  runRecallBenchmark,
  scaffoldTeamPack,
  startStudioServer,
  switchStorageScope,
  syncAllRuntimes,
  uninstallPlatformPlugin,
  type MnemonPackScope,
  type StorageScopeKind,
} from "./index.js";
import type { TaskPriority, TaskStatus } from "./types.js";
import { cliVersion, createStyler, isInteractiveTerminal, MEMLOOM_BRAND, renderBrandBanner } from "./system/cli-ui.js";
import {
  runInteractiveHub,
  runInteractiveSetupFlow,
  runInteractiveUninstallFlow,
  runInteractiveUpdateFlow,
} from "./system/cli-hub.js";

function parseFlags(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "-y") {
      flags.yes = true;
    } else if (tok === "-h") {
      flags.help = true;
    } else if (tok === "-v") {
      flags.version = true;
    } else if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      if (eq > 0) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(tok);
    }
  }
  return { positional, flags };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === "string" ? v : undefined;
}

function numFlag(flags: Record<string, string | boolean>, key: string): number | undefined {
  const v = strFlag(flags, key);
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function installAntigravityPlugin(targetDir?: string): string {
  return installPlatformPlugin("antigravity", { targetDir }).pluginDir;
}

function installZcodePlugin(targetDir?: string): string {
  return installPlatformPlugin("zcode", { targetDir }).pluginDir;
}

function printHelp(): void {
  const styler = createStyler(process.stdout);
  for (const line of renderBrandBanner({ lang: "zh", styler })) console.log(line);
  console.log(`  memloom — 本地优先的跨 Agent 记忆、任务与会话续接引擎

快速开始（在交互式终端运行，全程有默认值与步骤提示）:
  memloom                      # 交互式控制中心：安装 / 更新 / Studio / 体检 / 卸载
  memloom setup                # 交互式安装向导（13 Agent 自动探测，--yes 走纯 JSON）
  memloom update               # 检查更新 → 确认 → 同步运行时 → 结果总结
  memloom uninstall            # 卸载预览 → 确认 → 默认保留个人记忆数据
  memloom -v | --version       # 打印版本与作者信息

Usage:
  memloom status
  memloom view [--project <name|path>] [--query <text>] [--budget <chars>]
  memloom search <query> [--project <name>] [--limit <n>]
  memloom remember <fact> [--project <name>] [--importance <0..1>]
  memloom doc save --title <title> --body <markdown> [--project <name>] [--tags <a,b>]
  memloom doc list [--project <name>]
  memloom doc read <id>
  memloom task list [--project <name>] [--all]
  memloom task add --title <title> --project <name> [--priority p0|p1|p2|p3] [--status todo|in_progress|blocked|done] [--next <step>]
  memloom task done <id>
  memloom handoff <project> [--out <path/to/HANDOFF.md>]
  memloom import-mnemon [--source <path/to/.mnemon>]
  memloom import-dsh [--source <path/to/.dsh>] [--project <name>] [--max-sessions <n>]
  memloom inbox list
  memloom inbox add --kind fact|note|task --title <t> --content <c> [--project <domain>]
  memloom inbox accept <id>
  memloom inbox dismiss <id>
  memloom timeline [--project <domain>] [--limit <n>]
  memloom agents
  memloom connect <agent|all>
  memloom disconnect <agent>
  memloom doctor
  memloom sync [--direction both|push|pull]
  memloom sync-test
  memloom import-claude [--max-sessions <n>]
  memloom import-codex [--max-sessions <n>]
  memloom lineage <fact-id>
  memloom backup [--dest <dir>] [--label <name>] [--git]
  memloom backups [--dest <dir>]
  memloom restore <snapshot-dir>
  memloom audit [--stale-days <n>]
  memloom consolidate [--apply] [--stale-days <n>]
  memloom sleep [--apply] [--stale-days <n>]
  memloom bootstrap <workspace-path> [--space <id>] [--force]
  memloom spaces
  memloom space-recall <space-id> <on|off>
  memloom isolate-legacy
  memloom skills [--ecosystem <memloom|antigravity|agents|codex|claude|dsh>]
  memloom crystallize <space-id> [--deploy <antigravity,agents,claude,codex,dsh>]
  memloom scope [auto|global-memloom|global-mnemon|workspace|workspaces|custom] [--path <dir>]
  memloom pack-export --out <path.zip> [--scope full|runtime|documents|memory-spaces]
  memloom pack-import <path.zip>
  memloom anti-rot <workspace-path>
  memloom sync-diff
  memloom studio [--port <n>] [--workspace <dir>] [--no-open]
  memloom bench [--json]
  memloom team-init [workspace-path]
  memloom team-inspect [workspace-path]
  memloom contradictions [--space <id>]
  memloom reindex
  memloom install-antigravity [--target <plugin-dir>]
  memloom install-zcode [--target <plugin-dir>]
  memloom install-plugin <antigravity|zcode|claude-code|codex|codebuddy|workbuddy|dsh|opencode|magpie|orca|all> [--target <dir>] [--from-zip <path.zip>] [--offline-dir <dir>] [--no-connect]
  memloom uninstall-plugin <platform> [--target <dir>] [--keep-config]
  memloom uninstall [--dry-run] [--purge-data --yes]
  memloom version [--remote] [--json]
  memloom update [--remote] [--check-only] [--auto]
  memloom setup [--yes|-y] [--agents <all|detected|none|id1,id2>] [--scope <auto|global-mnemon|global-memloom|workspace|workspaces|custom>] [--path <dir>] [--no-hooks] [--open-studio] [--no-open] [--json] [--lang zh|en]
`);
  console.log(`  ${MEMLOOM_BRAND.license} · ${MEMLOOM_BRAND.author} · ${MEMLOOM_BRAND.authorUrl}`);
  console.log(`  ${MEMLOOM_BRAND.siteUrl} · ${MEMLOOM_BRAND.repoUrl}`);
}

async function main(): Promise<void> {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const cmd = positional[0];
  if (flags.version && !cmd) {
    console.log(`Memloom v${cliVersion()} · ${MEMLOOM_BRAND.author} · ${MEMLOOM_BRAND.siteUrl} · ${MEMLOOM_BRAND.license}`);
    return;
  }
  if (flags.help && !cmd) {
    printHelp();
    return;
  }
  if (!cmd) {
    if (isInteractiveTerminal()) {
      await runInteractiveHub({
        lang: detectWizardLang(strFlag(flags, "lang")),
        homeDir: strFlag(flags, "home-dir") || os.homedir(),
        vaultHome: strFlag(flags, "home"),
        workspacePath: strFlag(flags, "workspace") || process.cwd(),
        openBrowser: !flags["no-open"],
      });
      return;
    }
    printHelp();
    return;
  }
  if (cmd === "help") {
    printHelp();
    return;
  }
  if (flags.help) {
    printHelp();
    return;
  }

  if (cmd === "setup") {
    const homeDir = strFlag(flags, "home-dir") || os.homedir();
    const vaultHome = strFlag(flags, "home");
    const workspacePath = strFlag(flags, "workspace") || process.cwd();
    const lang = detectWizardLang(strFlag(flags, "lang"));
    const isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    const hasExplicitSelection = Boolean(strFlag(flags, "agents") || strFlag(flags, "scope"));
    const nonInteractive = Boolean(flags.yes || flags.json || flags["non-interactive"] || hasExplicitSelection);
    const shouldInteractive = Boolean(flags.interactive) || (isTTY && !nonInteractive);

    if (shouldInteractive) {
      await runInteractiveSetupFlow({
        homeDir,
        vaultHome,
        workspacePath,
        lang,
        defaultWithHooks: !flags["no-hooks"],
        defaultOpenStudio: !flags["no-open"],
        openBrowser: !flags["no-open"],
      });
      return;
    }

    const candidates = collectSetupCandidates({ homeDir, vaultHome });
    const explicitAgents = resolveExplicitAgentsArg(strFlag(flags, "agents"), candidates);
    const selectedAgents =
      explicitAgents !== undefined ? explicitAgents : candidates.filter((c) => c.detected).map((c) => c.id);
    const currentScope = inspectStorageScope({ workspacePath, homeDir });
    const scopeArg = strFlag(flags, "scope") as StorageScopeKind | undefined;
    const validScopes: StorageScopeKind[] = [
      "auto",
      "global-mnemon",
      "global-memloom",
      "workspace",
      "workspaces",
      "custom",
    ];
    if (scopeArg && !validScopes.includes(scopeArg)) {
      console.error(`Unsupported scope '${scopeArg}'. Valid: ${validScopes.join(", ")}`);
      process.exit(1);
    }

    const result = await executeSetupPlan(
      {
        selectedAgents,
        scope: scopeArg ?? currentScope.configuredScope,
        customScopePath: strFlag(flags, "path"),
        withHooks: !flags["no-hooks"],
        openStudio: Boolean(flags["open-studio"]) && !flags["no-open"],
        interactive: false,
      },
      {
        homeDir,
        vaultHome,
        workspacePath,
        openBrowser: !flags["no-open"],
      },
    );
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const engine = new MemloomEngine(strFlag(flags, "home"));

  switch (cmd) {
    case "init":
    case "status": {
      console.log(JSON.stringify(engine.getStatus(), null, 2));
      return;
    }

    case "scope": {
      const nextScope = positional[1] as StorageScopeKind | undefined;
      if (!nextScope) {
        console.log(JSON.stringify(inspectStorageScope({ workspacePath: strFlag(flags, "workspace") }), null, 2));
        return;
      }
      const res = switchStorageScope(nextScope, {
        customPath: strFlag(flags, "path"),
        workspacePath: strFlag(flags, "workspace"),
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "pack-export": {
      const out = strFlag(flags, "out") || positional[1];
      if (!out) {
        console.error("Error: --out <path.zip> is required");
        process.exit(1);
      }
      const scope = (strFlag(flags, "scope") as MnemonPackScope | undefined) || "full";
      const res = engine.pack.exportPackZip(scope, path.resolve(out));
      console.log(JSON.stringify({ out: path.resolve(out), bytes: res.zipBuffer.length, manifest: res.manifest }, null, 2));
      return;
    }

    case "pack-import": {
      const zipPath = positional[1] || strFlag(flags, "file");
      if (!zipPath) {
        console.error("Error: pack zip file path is required");
        process.exit(1);
      }
      const rep = engine.pack.importPackZip(path.resolve(zipPath));
      console.log(JSON.stringify(rep, null, 2));
      return;
    }

    case "anti-rot": {
      const ws = positional[1] || process.cwd();
      const rep = engine.antiRot.scanWorkspace(ws);
      console.log(JSON.stringify(rep, null, 2));
      return;
    }

    case "sync-diff": {
      const diff = await engine.sync.checkRemoteDiff();
      console.log(JSON.stringify(diff, null, 2));
      return;
    }

    case "view": {
      const view = engine.compileView({
        project: strFlag(flags, "project"),
        query: strFlag(flags, "query"),
        charBudget: numFlag(flags, "budget"),
      });
      console.log(view.renderedMarkdown);
      return;
    }

    case "search": {
      const query = positional.slice(1).join(" ");
      if (!query) {
        console.error("Error: search query is required");
        process.exit(1);
      }
      const hits = engine.search.search(query, {
        project: strFlag(flags, "project"),
        workspacePath: strFlag(flags, "workspace"),
        limit: numFlag(flags, "limit") ?? 10,
      });
      console.log(JSON.stringify(hits, null, 2));
      return;
    }

    case "remember": {
      const content = positional.slice(1).join(" ") || strFlag(flags, "content");
      if (!content) {
        console.error("Error: memory content is required");
        process.exit(1);
      }
      const res = engine.runtime.add({
        content,
        project: strFlag(flags, "project"),
        importance: numFlag(flags, "importance"),
        tags: strFlag(flags, "tags")?.split(",").map((s) => s.trim()).filter(Boolean),
        sourceAgent: strFlag(flags, "agent") || "cli",
      });
      engine.search.rebuildIndex();
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "doc": {
      const sub = positional[1];
      if (sub === "list") {
        console.log(JSON.stringify(engine.docs.list({ project: strFlag(flags, "project") }), null, 2));
        return;
      }
      if (sub === "read") {
        const doc = engine.docs.get(positional[2] || "");
        if (!doc) {
          console.error("Document not found");
          process.exit(1);
        }
        console.log(JSON.stringify(doc, null, 2));
        return;
      }
      if (sub === "save") {
        const title = strFlag(flags, "title");
        const body = strFlag(flags, "body");
        if (!title || !body) {
          console.error("Error: --title and --body are required");
          process.exit(1);
        }
        const res = engine.docs.upsert({
          id: strFlag(flags, "id"),
          title,
          description: strFlag(flags, "description"),
          body,
          project: strFlag(flags, "project"),
          tags: strFlag(flags, "tags")?.split(",").map((s) => s.trim()).filter(Boolean),
          sourceAgent: strFlag(flags, "agent") || "cli",
        });
        engine.search.rebuildIndex();
        console.log(JSON.stringify({ id: res.document.id, relativePath: res.document.relativePath, created: res.created }, null, 2));
        return;
      }
      console.error(`Unknown doc subcommand: ${sub}`);
      process.exit(1);
    }

    case "task": {
      const sub = positional[1] || "list";
      if (sub === "list") {
        const tasks = engine.tasks.list({
          project: strFlag(flags, "project"),
          openOnly: !flags.all,
        });
        console.log(JSON.stringify(tasks, null, 2));
        return;
      }
      if (sub === "add") {
        const title = strFlag(flags, "title") || positional.slice(2).join(" ");
        if (!title) {
          console.error("Error: --title is required");
          process.exit(1);
        }
        const res = engine.tasks.upsert({
          title,
          description: strFlag(flags, "description"),
          project: normalizeProjectKey(strFlag(flags, "project") || process.cwd()),
          status: (strFlag(flags, "status") as TaskStatus | undefined) || "todo",
          priority: (strFlag(flags, "priority") as TaskPriority | undefined) || "p1",
          nextStep: strFlag(flags, "next"),
          sourceAgent: strFlag(flags, "agent") || "cli",
        });
        engine.search.rebuildIndex();
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (sub === "done") {
        const id = positional[2];
        const updated = engine.tasks.updateStatus(id || "", { status: "done" });
        if (!updated) {
          console.error("Task not found");
          process.exit(1);
        }
        engine.search.rebuildIndex();
        console.log(JSON.stringify(updated, null, 2));
        return;
      }
      console.error(`Unknown task subcommand: ${sub}`);
      process.exit(1);
    }

    case "handoff": {
      const proj = positional[1] || strFlag(flags, "project") || process.cwd();
      const out = strFlag(flags, "out");
      const md = engine.generateProjectHandoff(proj, out);
      if (out) {
        console.log(`Wrote handoff to ${path.resolve(out)}`);
      } else {
        console.log(md);
      }
      return;
    }

    case "import-mnemon": {
      const report = engine.importMnemon(strFlag(flags, "source"));
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "import-dsh": {
      const report = engine.importDsh({
        dshHome: strFlag(flags, "source"),
        projectFilter: strFlag(flags, "project"),
        maxSessions: numFlag(flags, "max-sessions") ?? 25,
      });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "inbox": {
      const sub = positional[1] || "list";
      if (sub === "list") {
        console.log(JSON.stringify(engine.inbox.list({ status: flags.all ? undefined : "pending" }), null, 2));
        return;
      }
      if (sub === "add") {
        const title = strFlag(flags, "title") || positional.slice(2).join(" ");
        const content = strFlag(flags, "content") || title;
        if (!content) {
          console.error("Error: --content or title is required");
          process.exit(1);
        }
        const item = engine.inbox.addCandidate({
          kind: (strFlag(flags, "kind") as "fact" | "note" | "task" | undefined) || "fact",
          title: title || content.slice(0, 64),
          content,
          domain: strFlag(flags, "project"),
          reason: strFlag(flags, "reason") || "Added via CLI",
          sourceAgent: "cli",
        });
        console.log(JSON.stringify(item, null, 2));
        return;
      }
      if (sub === "accept") {
        const res = engine.inbox.accept(positional[2] || "");
        if (!res) {
          console.error("Inbox item not found or already processed");
          process.exit(1);
        }
        engine.search.rebuildIndex();
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (sub === "dismiss") {
        const res = engine.inbox.dismiss(positional[2] || "");
        if (!res) {
          console.error("Inbox item not found");
          process.exit(1);
        }
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      console.error(`Unknown inbox subcommand: ${sub}`);
      process.exit(1);
    }

    case "timeline": {
      console.log(
        JSON.stringify(
          engine.getTimeline({ project: strFlag(flags, "project"), limit: numFlag(flags, "limit") ?? 30 }),
          null,
          2,
        ),
      );
      return;
    }

    case "agents": {
      console.log(JSON.stringify(engine.detectAgents(), null, 2));
      return;
    }

    case "doctor": {
      if (flags.smoke) {
        const targetId = strFlag(flags, "agent") as Parameters<typeof engine.smokeTestAgent>[0] | undefined;
        const modeRaw = strFlag(flags, "mode");
        const mode = modeRaw === "hook" || modeRaw === "mcp" ? modeRaw : "auto";
        const workspacePath = strFlag(flags, "workspace") || process.cwd();
        const targets = targetId
          ? [targetId]
          : engine.doctorAgents().filter((c) => c.connected).map((c) => c.agentId);
        const smokes = [];
        for (const id of targets) {
          smokes.push(await engine.smokeTestAgent(id, { workspacePath, mode }));
        }
        const checks = engine.getAgentEffectiveness();
        console.log(
          JSON.stringify(
            {
              summary: {
                detected: checks.filter((c) => c.detected).length,
                connected: checks.filter((c) => c.connected).length,
                healthy: checks.filter((c) => c.connected && c.healthy).length,
                needsRepair: checks.filter((c) => c.connected && !c.healthy).length,
                verifiedActive: checks.filter((c) => c.effectivenessState === "verified_active").length,
                smokePassed: smokes.filter((s) => s.ok).length,
                smokeTotal: smokes.length,
              },
              smokes,
              checks,
            },
            null,
            2,
          ),
        );
        return;
      }
      if (flags.repair) {
        const toRepair = engine.getAgentEffectiveness().filter((c) => c.connected && !c.healthy);
        const repaired = toRepair.map((c) => {
          if (c.agentId === "antigravity" || c.agentId === "orca" || c.agentId === "deepseek-harness") {
            const plugId = c.agentId === "deepseek-harness" ? "dsh" : c.agentId;
            try {
              return installPlatformPlugin(plugId, { vaultHome: engine.paths.home, connectAgent: true });
            } catch {
              return engine.configureAgent(c.agentId, "connect");
            }
          }
          return engine.configureAgent(c.agentId, "connect");
        });
        console.log(JSON.stringify({ repairedCount: repaired.length, repaired, checks: engine.getAgentEffectiveness() }, null, 2));
        return;
      }
      if (flags.verify) {
        const checks = engine.getAgentEffectiveness();
        const probes = checks.filter((c) => c.connected).map((c) => engine.probeAgent(c.agentId));
        console.log(
          JSON.stringify(
            {
              summary: {
                detected: checks.filter((c) => c.detected).length,
                connected: checks.filter((c) => c.connected).length,
                healthy: checks.filter((c) => c.connected && c.healthy).length,
                needsRepair: checks.filter((c) => c.connected && !c.healthy).length,
                verifiedActive: checks.filter((c) => c.effectivenessState === "verified_active").length,
              },
              probes,
              checks,
            },
            null,
            2,
          ),
        );
        return;
      }
      console.log(JSON.stringify(engine.getAgentEffectiveness(), null, 2));
      return;
    }

    case "connect":
    case "disconnect": {
      const target = positional[1];
      if (!target) {
        console.error("Usage: memloom connect <agent-id|all>");
        process.exit(1);
      }
      const action = cmd === "connect" ? "connect" : "disconnect";
      const withHooks = !flags["no-hooks"];
      if (target === "all" && action === "connect") {
        const detected = engine.detectAgents().filter((a) => a.detected && a.id !== "antigravity");
        const results = detected.map((a) =>
          engine.configureAgent(a.id as Parameters<typeof engine.configureAgent>[0], "connect", { withHooks }),
        );
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      const res = engine.configureAgent(target as Parameters<typeof engine.configureAgent>[0], action, { withHooks });
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "sync-test": {
      const res = await engine.sync.testConnection();
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(1);
      return;
    }

    case "sync": {
      const dirRaw = strFlag(flags, "direction");
      const direction = dirRaw === "push" || dirRaw === "pull" ? dirRaw : "both";
      const res = await engine.sync.syncNow({ direction });
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "import-claude": {
      console.log(JSON.stringify(engine.importClaude({ maxSessions: numFlag(flags, "max-sessions") ?? 25 }), null, 2));
      return;
    }

    case "import-codex": {
      console.log(JSON.stringify(engine.importCodex({ maxSessions: numFlag(flags, "max-sessions") ?? 25 }), null, 2));
      return;
    }

    case "lineage": {
      console.log(JSON.stringify(engine.getFactLineage(positional[1] || ""), null, 2));
      return;
    }

    case "backup": {
      const res = engine.backup.createSnapshot({
        destinationRoot: strFlag(flags, "dest"),
        label: strFlag(flags, "label") || "cli",
        gitCommit: Boolean(flags.git),
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "backups": {
      console.log(JSON.stringify(engine.backup.listSnapshots(strFlag(flags, "dest")), null, 2));
      return;
    }

    case "restore": {
      const snap = positional[1];
      if (!snap) {
        console.error("Error: snapshot directory path is required");
        process.exit(1);
      }
      const res = engine.backup.restoreSnapshot(snap);
      engine.docs.rebuildIndexFromDisk();
      engine.sessions.rebuildIndexFromDisk();
      engine.search.rebuildIndex();
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "audit": {
      const report = engine.consolidator.audit(numFlag(flags, "stale-days") ?? 90);
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "consolidate": {
      const report = engine.consolidate({
        dryRun: !flags.apply,
        archiveStaleDays: numFlag(flags, "stale-days"),
      });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "sleep": {
      const dryRun = !flags.apply;
      const archiveStaleDays = numFlag(flags, "stale-days");
      const report = dryRun
        ? engine.runSleepConsolidation({ dryRun: true, archiveStaleDays })
        : await engine.runSleepConsolidationAsync({ dryRun: false, archiveStaleDays });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "studio": {
      const port = numFlag(flags, "port") ?? 0;
      const workspacePath = strFlag(flags, "workspace") || process.cwd();
      const srv = await startStudioServer({
        port,
        vaultHome: strFlag(flags, "home"),
        workspacePath,
        registerSession: true,
      });
      console.log(`Memloom v5.0 Web Studio listening at ${srv.url}`);
      console.log(`Authenticated URL: ${srv.authenticatedUrl}`);
      console.log("Press Ctrl+C to stop.");
      if (!flags["no-open"]) {
        openUrlInBrowser(srv.authenticatedUrl);
      }
      await new Promise<void>((resolve) => {
        const shutdown = () => {
          void srv.close().then(() => resolve());
        };
        process.once("SIGINT", shutdown);
        process.once("SIGTERM", shutdown);
      });
      return;
    }

    case "bench": {
      const rep = await runRecallBenchmark();
      if (flags.json) {
        console.log(JSON.stringify(rep, null, 2));
      } else {
        console.log(
          [
            `Memloom Recall Benchmark (${rep.corpusSize} items, ${rep.positiveQueries} positive + ${rep.negativeQueries} negative queries)`,
            `strict-v1: P@3=${rep.metrics.strictV1.precisionAt3}, R@5=${rep.metrics.strictV1.recallAt5}, MRR=${rep.metrics.strictV1.mrr}, NoiseReject=${rep.metrics.strictV1.noiseRejectionRate}, Latency=${rep.metrics.strictV1.avgLatencyMs}ms`,
            `relaxed:   P@3=${rep.metrics.relaxed.precisionAt3}, R@5=${rep.metrics.relaxed.recallAt5}, MRR=${rep.metrics.relaxed.mrr}, NoiseReject=${rep.metrics.relaxed.noiseRejectionRate}, Latency=${rep.metrics.relaxed.avgLatencyMs}ms`,
            `Snapshot Freeze Stable: ${rep.snapshotFreezeStable}`,
          ].join("\n"),
        );
      }
      return;
    }

    case "team-init": {
      const ws = positional[1] || process.cwd();
      const res = scaffoldTeamPack(ws);
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    case "team-inspect": {
      const ws = positional[1] || process.cwd();
      const data = loadWorkspaceTeamPack(ws);
      console.log(
        JSON.stringify(
          data
            ? {
                found: true,
                teamDir: data.teamDir,
                project: data.project,
                factsCount: data.facts.length,
                docsCount: data.docs.length,
                loadedFiles: data.loadedFiles,
              }
            : { found: false, workspacePath: path.resolve(ws) },
          null,
          2,
        ),
      );
      return;
    }

    case "contradictions": {
      const rep = await engine.detectContradictions(strFlag(flags, "space"));
      console.log(JSON.stringify(rep, null, 2));
      return;
    }

    case "bootstrap": {
      const wp = positional[1] || process.cwd();
      const report = engine.bootstrapWorkspace(wp, {
        spaceId: strFlag(flags, "space"),
        force: Boolean(flags.force),
      });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "spaces": {
      console.log(JSON.stringify(engine.spaces.listWithStats(), null, 2));
      return;
    }

    case "space-recall": {
      const spId = positional[1];
      const mode = (positional[2] || "on").toLowerCase();
      if (!spId) {
        console.error("Usage: memloom space-recall <space-id> <on|off>");
        process.exit(1);
      }
      const updated = engine.spaces.setRecall(spId, mode === "on" || mode === "true" || mode === "1");
      console.log(JSON.stringify(updated, null, 2));
      return;
    }

    case "isolate-legacy": {
      console.log(JSON.stringify(engine.isolateLegacyData(), null, 2));
      return;
    }

    case "skills": {
      const eco = strFlag(flags, "ecosystem") as
        | "memloom"
        | "antigravity"
        | "agents"
        | "codex"
        | "claude"
        | "dsh"
        | undefined;
      console.log(JSON.stringify(engine.skills.listSkills(eco), null, 2));
      return;
    }

    case "crystallize": {
      const spId = positional[1];
      if (!spId) {
        console.error("Usage: memloom crystallize <space-id> [--deploy antigravity,agents,...]");
        process.exit(1);
      }
      const deployTargets = strFlag(flags, "deploy")
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean) as Array<"antigravity" | "agents" | "codex" | "claude" | "dsh"> | undefined;
      const res = engine.skills.crystallizeFromSpace(spId, engine.docs, engine.runtime, { deployTargets });
      console.log(JSON.stringify({ skillId: res.skill.id, path: res.skill.skillMdPath, deployed: res.deployed }, null, 2));
      return;
    }

    case "reindex": {
      const docIdx = engine.docs.rebuildIndexFromDisk();
      const sessIdx = engine.sessions.rebuildIndexFromDisk();
      const fts = engine.search.rebuildIndex();
      console.log(
        JSON.stringify(
          {
            documents: docIdx.documents.length,
            sessions: sessIdx.sessions.length,
            searchIndex: fts,
          },
          null,
          2,
        ),
      );
      return;
    }

    case "install-antigravity": {
      const installedDir = installAntigravityPlugin(strFlag(flags, "target"));
      console.log(JSON.stringify({ installed: true, pluginDir: installedDir }, null, 2));
      return;
    }

    case "install-zcode": {
      const installedDir = installZcodePlugin(strFlag(flags, "target"));
      console.log(JSON.stringify({ installed: true, pluginDir: installedDir }, null, 2));
      return;
    }

    case "install-plugin": {
      const rawPlatform = (positional[1] || "").trim().toLowerCase();
      if (rawPlatform === "all") {
        const results = installAllDetectedPlugins({
          homeDir: strFlag(flags, "home-dir"),
          vaultHome: strFlag(flags, "home"),
          connectAgent: !flags["no-connect"],
          offlineDir: strFlag(flags, "offline-dir"),
          allPlatforms: Boolean(flags.every),
        });
        console.log(JSON.stringify({ installed: results.length, results }, null, 2));
        return;
      }
      const platform = normalizePluginPlatform(positional[1]);
      const result = installPlatformPlugin(platform, {
        targetDir: strFlag(flags, "target"),
        homeDir: strFlag(flags, "home-dir"),
        vaultHome: strFlag(flags, "home"),
        connectAgent: !flags["no-connect"],
        fromZip: strFlag(flags, "from-zip"),
        offlineDir: strFlag(flags, "offline-dir"),
      });
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    case "uninstall-plugin": {
      const platform = normalizePluginPlatform(positional[1]);
      const result = uninstallPlatformPlugin(platform, {
        targetDir: strFlag(flags, "target"),
        vaultHome: strFlag(flags, "home"),
        keepConfig: Boolean(flags["keep-config"]),
      });
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    case "uninstall": {
      const dryRun = Boolean(flags["dry-run"]);
      const purgeData = Boolean(flags["purge-data"]);
      if (
        !dryRun &&
        !purgeData &&
        !flags.yes &&
        !flags.json &&
        isInteractiveTerminal()
      ) {
        await runInteractiveUninstallFlow({
          engine,
          lang: detectWizardLang(strFlag(flags, "lang")),
          homeDir: strFlag(flags, "home-dir") || os.homedir(),
        });
        return;
      }
      if (purgeData && !flags.yes && !dryRun) {
        console.error("Refusing to purge user memory data without '--yes'. Pass '--dry-run' first to preview.");
        process.exit(1);
      }
      if (dryRun) {
        console.log(JSON.stringify(planFullUninstall(engine), null, 2));
        return;
      }
      console.log(JSON.stringify(executeFullUninstall(engine, { purgeMemoryData: purgeData }), null, 2));
      return;
    }

    case "version": {
      const report = await inspectVersionStatus(engine, { checkRemote: Boolean(flags.remote) });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "update": {
      if (flags.auto) {
        const cycle = await runAutoUpdateCycle(engine, { force: Boolean(flags.force) });
        console.log(JSON.stringify(cycle, null, 2));
        return;
      }
      if (flags["check-only"]) {
        const report = await inspectVersionStatus(engine, { checkRemote: true });
        console.log(JSON.stringify({ report }, null, 2));
        return;
      }
      if (!flags.json && isInteractiveTerminal()) {
        await runInteractiveUpdateFlow({
          engine,
          lang: detectWizardLang(strFlag(flags, "lang")),
          homeDir: strFlag(flags, "home-dir") || os.homedir(),
        });
        return;
      }
      const sync = syncAllRuntimes(engine, { installPluginFn: installAntigravityPlugin });
      const report = await inspectVersionStatus(engine, { checkRemote: Boolean(flags.remote) });
      console.log(JSON.stringify({ sync, report }, null, 2));
      return;
    }

    case "setup": {
      // Handled before engine instantiation above
      return;
    }

    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      process.exit(1);
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});

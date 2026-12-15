/**
 * Memloom 交互式 CLI 控制中心：
 * - `memloom` 无参数（TTY）进入品牌化菜单：安装 / 更新 / Studio / 体检 / 卸载
 * - `memloom setup`、`memloom update`、`memloom uninstall` 的 TTY 流程共用同一套「预览 → 确认 → 执行 → 总结」版式
 * 所有函数都允许注入 input/output/reader，方便测试与非 TTY 降级。
 */
import os from "node:os";
import { MemloomEngine } from "../index.js";
import { doctorAgents } from "../agents/connector.js";
import { ensureStudioServer } from "../web/studio-launcher.js";
import {
  cliVersion,
  createLineReader,
  createStyler,
  parseYesNo,
  renderBrandBanner,
  renderBrandFooter,
  renderProgressLine,
  renderStepHeading,
  type LineReader,
  type Styler,
} from "./cli-ui.js";
import {
  collectSetupCandidates,
  detectWizardLang,
  executeSetupPlan,
  formatSetupSummary,
  runInteractiveSetupWizard,
  type SetupExecutionResult,
  type WizardLang,
} from "./setup-wizard.js";
import { executeFullUninstall, planFullUninstall, type FullUninstallPlan } from "./lifecycle.js";
import { inspectVersionStatus, runAutoUpdateCycle, type VersionReport } from "./versions.js";

export interface InteractiveFlowOptions {
  lang?: WizardLang;
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  homeDir?: string;
  vaultHome?: string;
  workspacePath?: string;
  openBrowser?: boolean;
  fetcher?: typeof fetch;
  reader?: LineReader;
  styler?: Styler;
}

function resolveLang(lang?: WizardLang): WizardLang {
  return lang ?? detectWizardLang();
}

function makeWriter(output: NodeJS.WritableStream) {
  return (s = "") => output.write(`${s}\n`);
}

function withReader<T>(
  options: InteractiveFlowOptions,
  fn: (reader: LineReader, write: (s?: string) => void, styler: Styler, lang: WizardLang) => Promise<T>,
): Promise<T> {
  const output = options.output ?? process.stdout;
  const input = options.input ?? process.stdin;
  const styler = options.styler ?? createStyler(output);
  const lang = resolveLang(options.lang);
  const write = makeWriter(output);
  if (options.reader) return fn(options.reader, write, styler, lang);
  const reader = createLineReader(input, output);
  return fn(reader, write, styler, lang).finally(() => reader.close());
}

/** 交互式安装向导 + 进度 + 结果总结（setup 命令与 hub 共用）。 */
export async function runInteractiveSetupFlow(
  options: InteractiveFlowOptions & {
    defaultWithHooks?: boolean;
    defaultOpenStudio?: boolean;
  } = {},
): Promise<{ cancelled: boolean; result?: SetupExecutionResult }> {
  const output = options.output ?? process.stdout;
  const styler = options.styler ?? createStyler(output);
  const lang = resolveLang(options.lang);
  const write = makeWriter(output);
  const homeDir = options.homeDir ?? os.homedir();
  const workspacePath = options.workspacePath ?? process.cwd();

  const wiz = await runInteractiveSetupWizard({
    input: options.input,
    output,
    homeDir,
    vaultHome: options.vaultHome,
    workspacePath,
    lang,
    defaultWithHooks: options.defaultWithHooks,
    defaultOpenStudio: options.defaultOpenStudio,
    reader: options.reader,
  });
  if (wiz.cancelled || !wiz.plan) return { cancelled: true };

  write("");
  write(renderStepHeading(1, 1, lang === "zh" ? "正在执行安装计划" : "Applying setup plan", styler));
  const result = await executeSetupPlan(wiz.plan, {
    homeDir,
    vaultHome: options.vaultHome,
    workspacePath,
    openBrowser: options.openBrowser !== false,
    onProgress: (ev) => {
      write(renderProgressLine(ev.step, ev.total, ev.label, ev.status, ev.detail, styler));
    },
  });
  write(formatSetupSummary(result, lang));
  return { cancelled: false, result };
}

/** 把版本报告渲染成人话摘要。 */
function formatVersionOverview(report: VersionReport, lang: WizardLang): string[] {
  const zh = lang === "zh";
  const lines: string[] = [];
  const latest = report.remoteLatest ? `v${report.remoteLatest}` : zh ? "未知（离线或网络不可用）" : "unknown (offline or unreachable)";
  lines.push(`  ${zh ? "当前版本" : "Installed"}   v${report.currentVersion}`);
  lines.push(`  ${zh ? "最新版本" : "Latest"}      ${latest}`);
  lines.push(`  ${zh ? "安装形态" : "Install"}     ${report.installMode}`);
  const drifted = report.plugins.filter((p) => p.installed && p.drifted).length;
  const installed = report.plugins.filter((p) => p.installed).length;
  lines.push(
    `  ${zh ? "插件状态" : "Plugins"}     ${zh ? `${installed} 个已安装，${drifted} 个与当前版本不一致` : `${installed} installed, ${drifted} drifted`}`,
  );
  const outdated = report.components.filter((c) => c.outdated).map((c) => c.id);
  lines.push(
    `  ${zh ? "组件状态" : "Components"}  ${outdated.length === 0 ? (zh ? "全部一致" : "all in sync") : outdated.join(", ")}`,
  );
  return lines;
}

/** 交互式更新：先展示版本对比，再确认执行，最后总结。 */
export async function runInteractiveUpdateFlow(
  options: InteractiveFlowOptions & { engine: MemloomEngine },
): Promise<{ updated: boolean }> {
  return withReader(options, async (reader, write, styler, lang) => {
    const zh = lang === "zh";
    const engine = options.engine;
    const homeDir = options.homeDir ?? os.homedir();

    for (const line of renderBrandBanner({
      lang,
      styler,
      subtitle: zh ? "检查更新并同步共享运行时" : "Check for updates and sync shared runtimes",
    })) {
      write(line);
    }

    write(renderStepHeading(1, 3, zh ? "检查当前版本与远端最新版本" : "Check installed vs latest version", styler));
    const report = await inspectVersionStatus(engine, {
      checkRemote: true,
      homeDir,
      fetcher: options.fetcher,
    });
    for (const line of formatVersionOverview(report, lang)) write(line);
    write("");

    const nothingToDo = !report.updateAvailable && !report.hasUpdatesOrDrift;
    if (nothingToDo) {
      write(`  ${styler.green("✓")} ${zh ? "已是最新，无需更新。" : "Already up to date."}`);
      for (const line of renderBrandFooter(lang, styler)) write(line);
      return { updated: false };
    }

    if (report.updateAvailable && report.remoteLatest) {
      write(
        `  ${styler.cyan("↑")} ${zh ? `发现新版本：v${report.currentVersion} → v${report.remoteLatest}` : `New release: v${report.currentVersion} → v${report.remoteLatest}`}`,
      );
    }
    if (report.hasUpdatesOrDrift && !report.updateAvailable) {
      write(
        `  ${styler.yellow("!")} ${zh ? "版本一致，但插件或共享运行时与当前包不一致，将重新同步。" : "Version matches, but plugins or the shared runtime drifted and will be re-synced."}`,
      );
    }
    write("");
    const confirm = await reader.ask(
      zh
        ? `  是否立即执行更新？ [Y/n]: `
        : `  Apply the update now? [Y/n]: `,
    );
    if (!parseYesNo(confirm, true)) {
      write(styler.yellow(zh ? "  已取消更新，未做任何改动。" : "  Update cancelled; nothing changed."));
      return { updated: false };
    }

    write("");
    write(renderStepHeading(2, 3, zh ? "同步运行时与插件" : "Sync runtimes and plugins", styler));
    const cycle = await runAutoUpdateCycle(engine, {
      force: true,
      homeDir,
      fetcher: options.fetcher,
    });
    write(
      renderProgressLine(
        1,
        2,
        zh ? "共享运行时与插件" : "Shared runtime & plugins",
        cycle.syncedFiles.length > 0 || cycle.syncedPlugins.length > 0 ? "done" : "skip",
        `${cycle.syncedFiles.length} files · ${cycle.syncedPlugins.length} plugins`,
        styler,
      ),
    );

    write("");
    write(renderStepHeading(3, 3, zh ? "更新结果" : "Result", styler));
    if (cycle.offline) {
      write(`  ${styler.yellow("!")} ${zh ? "当前离线，无法访问 npm registry；已同步本地运行时。" : "Offline: npm registry unreachable; local runtime was still synced."}`);
    }
    if (cycle.updateAvailable && cycle.remoteLatest) {
      write(
        `  ${styler.cyan("→")} ${zh ? `CLI 本体升级命令：npm install -g @hongmaple0820/memloom@${cycle.remoteLatest}` : `Upgrade the CLI itself: npm install -g @hongmaple0820/memloom@${cycle.remoteLatest}`}`,
      );
      write(`     ${zh ? "或直接使用最新版：npx -y @hongmaple0820/memloom@latest" : "or run the latest directly: npx -y @hongmaple0820/memloom@latest"}`);
    } else {
      write(`  ${styler.green("✓")} ${zh ? `已是最新：v${cycle.currentVersion}` : `Up to date: v${cycle.currentVersion}`}`);
    }
    if (cycle.syncedPlugins.length > 0) {
      write(`  ${zh ? "已同步插件" : "Synced plugins"}：${cycle.syncedPlugins.join(", ")}`);
    }
    for (const line of renderBrandFooter(lang, styler)) write(line);
    return { updated: cycle.syncedFiles.length > 0 || cycle.syncedPlugins.length > 0 };
  });
}

/** 卸载预览清单：把计划渲染成用户看得懂的条目。 */
function formatUninstallPreview(plan: FullUninstallPlan, lang: WizardLang): string[] {
  const zh = lang === "zh";
  const lines: string[] = [];
  const section = (title: string, items: string[]) => {
    lines.push(`  ${title} (${items.length})`);
    if (items.length === 0) lines.push(`    ${zh ? "- 无" : "- none"}`);
    for (const item of items) lines.push(`    - ${item}`);
  };
  section(
    zh ? "将断开连接的 Agent" : "Agents to disconnect",
    plan.connectedAgents.map((a) => `${a.name} (${a.agentId})`),
  );
  section(
    zh ? "将移除的插件包" : "Plugin bundles to remove",
    plan.installedPlugins.map((p) => `${p.name} -> ${p.installDir}`),
  );
  section(zh ? "将移除的共享运行时" : "Shared runtime to remove", plan.sharedRuntimePaths);
  section(
    zh ? "默认保留的个人记忆数据" : "Personal memory data preserved by default",
    plan.preservedMemoryPaths,
  );
  return lines;
}

/** 交互式卸载：默认保留记忆数据，清除数据需二次确认。 */
export async function runInteractiveUninstallFlow(
  options: InteractiveFlowOptions & { engine: MemloomEngine },
): Promise<{ uninstalled: boolean; purged: boolean }> {
  return withReader(options, async (reader, write, styler, lang) => {
    const zh = lang === "zh";
    const engine = options.engine;
    const homeDir = options.homeDir ?? os.homedir();

    for (const line of renderBrandBanner({
      lang,
      styler,
      subtitle: zh ? "安全卸载向导（默认保留个人记忆数据）" : "Safe uninstall (personal memory data kept by default)",
    })) {
      write(line);
    }

    write(renderStepHeading(1, 3, zh ? "卸载预览" : "Uninstall preview", styler));
    const plan = planFullUninstall(engine, { homeDir });
    for (const line of formatUninstallPreview(plan, lang)) write(line);
    write("");
    write(
      styler.dim(
        zh
          ? "  说明：卸载只会断开 Agent 接入、移除插件包与共享运行时；个人记忆数据默认保留，可随时重新安装继续使用。"
          : "  Uninstall only disconnects agents and removes plugin bundles and shared runtimes. Personal memory data is kept by default and can be reused after reinstalling.",
      ),
    );
    write("");

    const confirm = await reader.ask(zh ? "  确认执行卸载？ [y/N]: " : "  Proceed with uninstall? [y/N]: ");
    if (!parseYesNo(confirm, false)) {
      write(styler.yellow(zh ? "  已取消卸载，未做任何改动。" : "  Uninstall cancelled; nothing changed."));
      return { uninstalled: false, purged: false };
    }

    write("");
    write(renderStepHeading(2, 3, zh ? "是否同时清除个人记忆数据" : "Also delete personal memory data", styler));
    const purgeAns = await reader.ask(
      zh
        ? `  删除以下数据且不可恢复？ [y/N]（默认保留）: `
        : `  Delete the following data permanently? [y/N] (keep by default): `,
    );
    let purgeMemoryData = parseYesNo(purgeAns, false);
    if (purgeMemoryData) {
      const typed = await reader.ask(
        zh ? '  请输入 DELETE 以确认永久删除个人记忆数据: ' : '  Type DELETE to confirm permanent deletion: ',
      );
      if ((typed || "").trim().toUpperCase() !== "DELETE") {
        write(styler.yellow(zh ? "  确认文本不匹配，已改为保留个人记忆数据。" : "  Confirmation did not match; personal memory data will be kept."));
        purgeMemoryData = false;
      }
    }

    write("");
    write(renderStepHeading(3, 3, zh ? "执行卸载" : "Running uninstall", styler));
    const res = executeFullUninstall(engine, { homeDir, purgeMemoryData });
    write(
      renderProgressLine(
        1,
        2,
        zh ? "断开 Agent 接入" : "Disconnect agents",
        res.disconnectedAgents.length > 0 ? "done" : "skip",
        `${res.disconnectedAgents.length}`,
        styler,
      ),
    );
    write(
      renderProgressLine(
        2,
        2,
        zh ? "移除插件包与运行时" : "Remove plugins & runtime",
        res.removedPlugins.length + res.removedRuntimePaths.length > 0 ? "done" : "skip",
        `${res.removedPlugins.length} plugins · ${res.removedRuntimePaths.length} runtime paths`,
        styler,
      ),
    );
    write("");
    write(`  ${styler.green("✓")} ${zh ? "卸载完成" : "Uninstall complete"}`);
    write(
      `  ${zh ? "记忆数据" : "Memory data"}：${
        res.memoryPreserved
          ? zh
            ? `已保留（${res.preservedMemoryPaths.length} 处）`
            : `preserved (${res.preservedMemoryPaths.length} locations)`
          : zh
            ? "已清除"
            : "purged"
      }`,
    );
    if (res.memoryPreserved) {
      for (const p of res.preservedMemoryPaths) write(`    - ${p}`);
    }
    write(
      `  ${zh ? "重新安装" : "Reinstall"}：npx -y @hongmaple0820/memloom setup`,
    );
    for (const line of renderBrandFooter(lang, styler)) write(line);
    return { uninstalled: true, purged: purgeMemoryData };
  });
}

/** `memloom` 无参数时的交互式控制中心。 */
export async function runInteractiveHub(options: InteractiveFlowOptions = {}): Promise<void> {
  return withReader(options, async (reader, write, styler, lang) => {
    const zh = lang === "zh";
    const homeDir = options.homeDir ?? os.homedir();
    const workspacePath = options.workspacePath ?? process.cwd();
    const engine = new MemloomEngine(options.vaultHome, workspacePath);

    try {
      for (const line of renderBrandBanner({ lang, styler })) write(line);
      const candidates = collectSetupCandidates({ homeDir, vaultHome: options.vaultHome });
      const detected = candidates.filter((c) => c.detected).length;
      const status = engine.getStatus();
      write(`  ${styler.dim(zh ? "存储根" : "Vault")}   ${status.home}`);
      write(
        `  ${styler.dim(zh ? "宿主" : "Hosts")}   ${zh ? `已探测 ${detected} / ${candidates.length} 个 AI Agent 宿主` : `${detected} / ${candidates.length} AI Agent hosts detected`}`,
      );
      write(`  ${styler.dim(zh ? "版本" : "Version")}  v${cliVersion()}`);
      write("");

      while (true) {
        write(
          styler.bold(
            zh ? "  请选择要执行的操作：" : "  What would you like to do?",
          ),
        );
        const menu = zh
          ? [
              "安装 / 接入 AI Agent（交互式安装向导）",
              "检查并安装更新",
              "启动 Web Studio",
              "运行健康检查（doctor）",
              "卸载（默认保留个人记忆数据）",
              "退出",
            ]
          : [
              "Install / connect AI agents (interactive setup)",
              "Check for updates and apply",
              "Launch Web Studio",
              "Run health check (doctor)",
              "Uninstall (keeps personal memory data by default)",
              "Exit",
            ];
        menu.forEach((label, i) => {
          const num = i + 1 === menu.length ? "0" : String(i + 1);
          write(`    ${styler.cyan(num)}) ${label}`);
        });
        const ans = await reader.ask(zh ? "\n  输入编号 [0-5，默认 0]: " : "\n  Enter a number [0-5, default 0]: ");
        if (ans === null) break;
        const choice = (ans || "").trim() || "0";
        write("");

        if (choice === "1") {
          await runInteractiveSetupFlow({
            lang,
            input: options.input,
            output: options.output,
            homeDir,
            vaultHome: options.vaultHome,
            workspacePath,
            openBrowser: options.openBrowser,
            reader,
            styler,
          });
        } else if (choice === "2") {
          await runInteractiveUpdateFlow({
            engine,
            lang,
            input: options.input,
            output: options.output,
            homeDir,
            fetcher: options.fetcher,
            reader,
            styler,
          });
        } else if (choice === "3") {
          try {
            const srv = await ensureStudioServer({
              vaultHome: options.vaultHome,
              workspacePath,
              openBrowser: options.openBrowser !== false,
            });
            write(`  ${styler.green("✓")} ${zh ? "Web Studio 已启动" : "Web Studio is running"}：${srv.targetUrl}`);
          } catch (err) {
            write(`  ${styler.yellow("!")} ${zh ? "Web Studio 启动失败" : "Failed to launch Web Studio"}：${String(err instanceof Error ? err.message : err)}`);
          }
        } else if (choice === "4") {
          const doctors = doctorAgents({ homeDir, vaultHome: options.vaultHome });
          const healthy = doctors.filter((d) => d.healthy).length;
          const connected = doctors.filter((d) => d.connected).length;
          write(
            `  ${zh ? "已接入" : "Connected"} ${connected} · ${zh ? "健康" : "Healthy"} ${healthy} / ${doctors.length}`,
          );
          for (const d of doctors) {
            const mark = d.healthy ? styler.green("✓") : d.connected ? styler.yellow("!") : styler.dim("-");
            write(`    ${mark} [${d.agentId}] ${d.name}${d.issues.length > 0 ? ` ${styler.dim("·")} ${d.issues[0]}` : ""}`);
          }
        } else if (choice === "5") {
          const res = await runInteractiveUninstallFlow({
            engine,
            lang,
            input: options.input,
            output: options.output,
            homeDir,
            reader,
            styler,
          });
          if (res.uninstalled) break;
        } else if (choice === "0" || choice.toLowerCase() === "q") {
          break;
        } else {
          write(styler.yellow(zh ? "  未识别的编号，请输入 0-5。" : "  Unrecognized choice; enter 0-5."));
        }
        write("");
      }
      write(`  ${zh ? "再见！文档" : "Bye! Docs"} ${"https://hongmaple0820.github.io/memloom/"} ${styler.dim("·")} ${zh ? "问题反馈" : "Issues"} https://github.com/hongmaple0820/memloom/issues`);
    } finally {
      engine.queue.stop();
    }
  });
}

import os from "node:os";
import {
  configureAgent,
  detectInstalledAgents,
  doctorAgents,
  getAgentCapability,
  type AgentConnectionResult,
  type SupportedAgentId,
} from "../agents/connector.js";
import { detectLocalEmbedding } from "../engine/embedding-detect.js";
import { MemloomEngine } from "../index.js";
import { inspectStorageScope, switchStorageScope, type StorageScopeKind } from "../store/storage-scope.js";
import { ensureStudioServer } from "../web/studio-launcher.js";
import {
  inspectAllPlugins,
  installPlatformPlugin,
  type PluginInstallResult,
  type PluginPlatformId,
} from "./lifecycle.js";
import { syncAllRuntimes, type VersionSyncResult } from "./versions.js";
import {
  createLineReader,
  createStyler,
  parseYesNo,
  renderBrandBanner,
  renderBrandFooter,
  renderStepHeading,
  type CliLang,
  type LineReader,
} from "./cli-ui.js";

export type WizardLang = CliLang;

export const AGENT_TO_PLUGIN_PLATFORM: Partial<Record<SupportedAgentId, PluginPlatformId>> = {
  antigravity: "antigravity",
  zcode: "zcode",
  "deepseek-harness": "dsh",
  magpie: "magpie",
  "claude-code": "claude-code",
  codex: "codex",
  opencode: "opencode",
  codebuddy: "codebuddy",
  workbuddy: "workbuddy",
  orca: "orca",
};

const SCOPE_CHOICES: Array<{
  scope: StorageScopeKind;
  labelZh: string;
  labelEn: string;
}> = [
  {
    scope: "auto",
    labelZh: "自动智能挂载（优先复用已有 ~/.mnemon，否则 ~/.memloom）",
    labelEn: "Auto-detect (mounts ~/.mnemon if present, else ~/.memloom)",
  },
  {
    scope: "global-mnemon",
    labelZh: "全局兼容库 ~/.mnemon（100% 兼容 dsh-mnemon）",
    labelEn: "Global ~/.mnemon (100% dsh-mnemon compatible)",
  },
  {
    scope: "global-memloom",
    labelZh: "全局独立库 ~/.memloom",
    labelEn: "Global isolated ~/.memloom",
  },
  {
    scope: "workspace",
    labelZh: "当前项目本地 ./.mnemon",
    labelEn: "Workspace local ./.mnemon",
  },
  {
    scope: "workspaces",
    labelZh: "按项目隔离映射 ~/.mnemon/workspaces/<hash>",
    labelEn: "Mapped per-workspace ~/.mnemon/workspaces/<hash>",
  },
  {
    scope: "custom",
    labelZh: "自定义绝对路径",
    labelEn: "Custom directory path",
  },
];

export interface SetupAgentCandidate {
  id: SupportedAgentId;
  name: string;
  detected: boolean;
  connected: boolean;
  pluginPlatform?: PluginPlatformId;
  pluginInstalled: boolean;
  uiMode: string;
  configPath: string;
}

export interface SetupPlan {
  selectedAgents: SupportedAgentId[];
  scope: StorageScopeKind;
  customScopePath?: string;
  withHooks: boolean;
  openStudio: boolean;
  interactive: boolean;
}

export interface SetupExecutionResult {
  setupComplete: boolean;
  interactive: boolean;
  storageScope: StorageScopeKind;
  storageRoot: string;
  withHooks: boolean;
  selectedAgents: SupportedAgentId[];
  installedPlugins: PluginInstallResult[];
  antigravityPlugin: string | null;
  connectedAgents: AgentConnectionResult[];
  warnings: string[];
  sync: VersionSyncResult;
  studio?: {
    opened: boolean;
    url: string;
    port: number;
    pid: number;
    browserOpened: boolean;
  };
  nextCommand: string;
}

export interface InteractiveWizardResult {
  cancelled: boolean;
  plan?: SetupPlan;
}

export function detectWizardLang(explicit?: string): WizardLang {
  const clean = (explicit || "").trim().toLowerCase();
  if (clean === "zh" || clean === "zh-cn" || clean === "cn") return "zh";
  if (clean === "en" || clean === "en-us") return "en";
  const envLocale = (
    process.env.MEMLOOM_LANG ||
    process.env.LC_ALL ||
    process.env.LANG ||
    Intl.DateTimeFormat().resolvedOptions().locale ||
    ""
  ).toLowerCase();
  return envLocale.startsWith("zh") ? "zh" : "en";
}

export function collectSetupCandidates(options?: {
  homeDir?: string;
  vaultHome?: string;
}): SetupAgentCandidate[] {
  const homeDir = options?.homeDir ?? os.homedir();
  const detected = detectInstalledAgents(homeDir);
  const doctors = doctorAgents({ homeDir, vaultHome: options?.vaultHome });
  const plugins = inspectAllPlugins(homeDir);

  const docById = new Map(doctors.map((d) => [d.agentId, d]));
  const pluginByAgent = new Map(plugins.map((p) => [p.agentId, p]));

  return detected.map((a) => {
    const agentId = a.id as SupportedAgentId;
    const doc = docById.get(agentId);
    const plug = pluginByAgent.get(agentId);
    const cap = getAgentCapability(agentId);
    return {
      id: agentId,
      name: a.name,
      detected: a.detected,
      connected: Boolean(doc?.connected),
      pluginPlatform: AGENT_TO_PLUGIN_PLATFORM[agentId],
      pluginInstalled: Boolean(plug?.installed),
      uiMode: cap.uiMode,
      configPath: a.configPath,
    };
  });
}

/**
 * 解析交互式编号多选输入：支持空行确认、a 全选、d 仅已检测、n 清空、q 退出，以及逗号/空格/区间切换（如 "1,3 5-7"）。
 */
export function parseSelectionInput(
  raw: string,
  maxIndex: number,
  currentSelection: number[],
  detectedIndices: number[],
): { done: boolean; cancelled?: boolean; selected: number[]; invalid?: boolean } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "ok" || trimmed === "done" || trimmed === "go") {
    return { done: true, selected: [...currentSelection].sort((a, b) => a - b) };
  }
  if (trimmed === "q" || trimmed === "quit" || trimmed === "cancel") {
    return { done: true, cancelled: true, selected: currentSelection };
  }
  if (trimmed === "a" || trimmed === "all") {
    const all = Array.from({ length: maxIndex }, (_, i) => i + 1);
    return { done: false, selected: all };
  }
  if (trimmed === "d" || trimmed === "detected") {
    return { done: false, selected: [...detectedIndices].sort((a, b) => a - b) };
  }
  if (trimmed === "n" || trimmed === "none" || trimmed === "clear") {
    return { done: false, selected: [] };
  }

  const tokens = trimmed.split(/[\s,，]+/).filter(Boolean);
  const next = new Set(currentSelection);
  let matchedAny = false;

  for (const tok of tokens) {
    const rangeMatch = /^(\d+)-(\d+)$/.exec(tok);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(Number(rangeMatch[1]), Number(rangeMatch[2])));
      const end = Math.min(maxIndex, Math.max(Number(rangeMatch[1]), Number(rangeMatch[2])));
      if (start <= end) {
        matchedAny = true;
        for (let n = start; n <= end; n += 1) {
          if (next.has(n)) next.delete(n);
          else next.add(n);
        }
      }
      continue;
    }
    if (/^\d+$/.test(tok)) {
      const n = Number(tok);
      if (n >= 1 && n <= maxIndex) {
        matchedAny = true;
        if (next.has(n)) next.delete(n);
        else next.add(n);
      }
    }
  }

  if (!matchedAny) {
    return { done: false, selected: currentSelection, invalid: true };
  }
  return { done: false, selected: Array.from(next).sort((a, b) => a - b) };
}

export function resolveExplicitAgentsArg(
  raw: string | undefined,
  candidates: SetupAgentCandidate[],
): SupportedAgentId[] | undefined {
  if (!raw || !raw.trim()) return undefined;
  const clean = raw.trim().toLowerCase();
  if (clean === "all") return candidates.map((c) => c.id);
  if (clean === "detected") {
    const det = candidates.filter((c) => c.detected).map((c) => c.id);
    return det.length > 0 ? det : ["antigravity"];
  }
  if (clean === "none") return [];

  const aliasMap: Record<string, SupportedAgentId> = {
    agy: "antigravity",
    claude: "claude-code",
    dsh: "deepseek-harness",
    gemini: "gemini-cli",
  };
  const validSet = new Set(candidates.map((c) => c.id));
  const out: SupportedAgentId[] = [];
  for (const part of clean.split(/[\s,]+/).filter(Boolean)) {
    const mapped = (aliasMap[part] ?? part) as SupportedAgentId;
    if (!validSet.has(mapped)) {
      throw new Error(
        `Unsupported agent '${part}'. Valid: ${candidates.map((c) => c.id).join(", ")}, all, detected, none`,
      );
    }
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

function uiModeLabel(mode: string, lang: WizardLang): string {
  if (lang === "zh") {
    if (mode === "mcp-apps") return "内置面板";
    if (mode === "cordis-panel") return "DSH侧边栏";
    if (mode === "magpie-page") return "Magpie页";
    if (mode === "orca-panel") return "Orca面板";
    return "浏览器Studio";
  }
  if (mode === "mcp-apps") return "Inline Panel";
  if (mode === "cordis-panel") return "Cordis Panel";
  if (mode === "magpie-page") return "Magpie Page";
  if (mode === "orca-panel") return "Orca Panel";
  return "Browser Studio";
}

/**
 * 零依赖交互式安装向导（TTY 友好）：自动扫描 12 大 AI Agent，支持勾选平台、存储作用域、Hooks 与自动打开 Studio。
 */
export async function runInteractiveSetupWizard(options?: {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  homeDir?: string;
  vaultHome?: string;
  workspacePath?: string;
  lang?: WizardLang;
  defaultWithHooks?: boolean;
  defaultOpenStudio?: boolean;
  /** 复用调用方的行读取器（交互式控制中心内嵌套向导时避免重复接管 stdin）。 */
  reader?: LineReader;
}): Promise<InteractiveWizardResult> {
  const input = options?.input ?? process.stdin;
  const output = options?.output ?? process.stdout;
  const homeDir = options?.homeDir ?? os.homedir();
  const lang = options?.lang ?? detectWizardLang();
  const zh = lang === "zh";

  const c = createStyler(output);

  const candidates = collectSetupCandidates({ homeDir, vaultHome: options?.vaultHome });
  const scopeInfo = inspectStorageScope({ workspacePath: options?.workspacePath, homeDir });
  const detectedIndices = candidates
    .map((item, idx) => (item.detected ? idx + 1 : -1))
    .filter((n) => n > 0);
  let selectedIndices = detectedIndices.length > 0 ? [...detectedIndices] : [1];

  const writeLine = (s = "") => output.write(`${s}\n`);
  const ownsReader = !options?.reader;
  const reader = options?.reader ?? createLineReader(input, output);

  try {
    for (const line of renderBrandBanner({
      lang,
      styler: c,
      subtitle: zh
        ? "交互式安装向导 · 13 Agent 切换台"
        : "Interactive setup wizard · 13-agent switchboard",
    })) {
      writeLine(line);
    }
    writeLine(
      c.dim(
        zh
          ? `  当前存储路径: ${scopeInfo.effectiveRoot} (${scopeInfo.configuredScope})`
          : `  Current storage root: ${scopeInfo.effectiveRoot} (${scopeInfo.configuredScope})`,
      ),
    );
    writeLine(
      c.dim(
        zh
          ? `  本机探测到 ${detectedIndices.length} / ${candidates.length} 个 AI Agent 宿主 · 全程可随时按 q 取消`
          : `  Detected ${detectedIndices.length} / ${candidates.length} installed AI Agent hosts · press q at any prompt to cancel`,
      ),
    );
    writeLine("");

    // Step 1: Multi-select AI Agents
    const renderAgentList = () => {
      writeLine(
        renderStepHeading(
          1,
          4,
          zh
            ? "选择要安装插件与接入的 AI Agent 宿主"
            : "Select AI Agent hosts to install & connect",
          c,
        ),
      );
      const selectedSet = new Set(selectedIndices);
      candidates.forEach((cand, idx) => {
        const num = String(idx + 1).padStart(2, " ");
        const checked = selectedSet.has(idx + 1) ? c.green("[x]") : c.dim("[ ]");
        const statusParts: string[] = [];
        if (cand.detected) statusParts.push(c.green(zh ? "已检测" : "detected"));
        else statusParts.push(c.dim(zh ? "未检测" : "not found"));
        if (cand.pluginInstalled) statusParts.push(c.cyan(zh ? "插件已装" : "plugin installed"));
        else if (cand.pluginPlatform) statusParts.push(c.dim(zh ? "含独立插件包" : "plugin bundle"));
        if (cand.connected) statusParts.push(c.cyan(zh ? "已接入" : "connected"));
        const namePad = cand.name.padEnd(26, " ");
        const uiTag = `[${uiModeLabel(cand.uiMode, lang)}]`;
        writeLine(`  ${num}. ${checked} ${namePad} ${c.dim(uiTag.padEnd(16, " "))} ${statusParts.join(" · ")}`);
      });
    };

    renderAgentList();
    while (true) {
      const promptMsg = zh
        ? `\n输入编号切换勾选 (如 1,3 或 1-4)，a=全选 d=仅已检测 n=清空 q=取消，直接回车确认 [已选 ${selectedIndices.length} 项]: `
        : `\nToggle numbers (e.g. 1,3 or 1-4), a=all d=detected n=none q=quit, Enter to confirm [${selectedIndices.length} selected]: `;
      const ans = await reader.ask(promptMsg);
      if (ans === null) break;
      const parsed = parseSelectionInput(ans, candidates.length, selectedIndices, detectedIndices);
      if (parsed.cancelled) {
        writeLine(c.yellow(zh ? "已取消安装向导。" : "Setup wizard cancelled."));
        return { cancelled: true };
      }
      if (parsed.invalid) {
        writeLine(c.yellow(zh ? "未识别的输入，请输入有效编号或直接回车确认。" : "Invalid input; enter numbers or press Enter to confirm."));
        continue;
      }
      selectedIndices = parsed.selected;
      if (parsed.done) break;
      writeLine("");
      renderAgentList();
    }

    const selectedAgents = selectedIndices.map((n) => candidates[n - 1]!.id);

    // Step 2: Storage Scope
    writeLine("");
    writeLine(
      renderStepHeading(
        2,
        4,
        zh
          ? "选择记忆库存储作用域（无损切换，不删除任何已有数据）"
          : "Choose memory vault storage scope (non-destructive)",
        c,
      ),
    );
    const defaultScopeIdx = Math.max(
      1,
      SCOPE_CHOICES.findIndex((s) => s.scope === scopeInfo.configuredScope) + 1,
    );
    SCOPE_CHOICES.forEach((sc, idx) => {
      const marker = idx + 1 === defaultScopeIdx ? c.green("*") : " ";
      const label = zh ? sc.labelZh : sc.labelEn;
      writeLine(`  ${marker} ${idx + 1}. ${c.bold(sc.scope.padEnd(15, " "))} ${label}`);
    });
    const scopeAns = await reader.ask(
      zh
        ? `选择编号 [1-6，默认 ${defaultScopeIdx} (${scopeInfo.configuredScope})]: `
        : `Choose [1-6, default ${defaultScopeIdx} (${scopeInfo.configuredScope})]: `,
    );
    let chosenScope: StorageScopeKind = scopeInfo.configuredScope;
    let customScopePath: string | undefined;
    if (scopeAns && scopeAns.trim()) {
      const idx = Number(scopeAns.trim());
      if (Number.isInteger(idx) && idx >= 1 && idx <= SCOPE_CHOICES.length) {
        chosenScope = SCOPE_CHOICES[idx - 1]!.scope;
      } else if (SCOPE_CHOICES.some((s) => s.scope === scopeAns.trim())) {
        chosenScope = scopeAns.trim() as StorageScopeKind;
      }
    }
    if (chosenScope === "custom") {
      const pathAns = await reader.ask(
        zh ? "请输入自定义记忆库绝对路径: " : "Enter custom vault directory path: ",
      );
      if (pathAns && pathAns.trim()) {
        customScopePath = pathAns.trim();
      } else {
        chosenScope = scopeInfo.configuredScope;
      }
    }

    // Step 3: Lifecycle Hooks
    writeLine("");
    writeLine(
      renderStepHeading(
        3,
        4,
        zh ? "生命周期 Hooks（会话启动自动注入 + 结束自动提炼）" : "Lifecycle Hooks (SessionStart recall + Stop auto-capture)",
        c,
      ),
    );
    const defHooks = options?.defaultWithHooks !== false;
    const hooksAns = await reader.ask(
      zh
        ? `  启用？ ${defHooks ? "[Y/n]" : "[y/N]"}: `
        : `  Enable? ${defHooks ? "[Y/n]" : "[y/N]"}: `,
    );
    const withHooks = parseYesNo(hooksAns, defHooks);

    // Step 4: Auto-open Web Studio
    writeLine("");
    writeLine(
      renderStepHeading(
        4,
        4,
        zh ? "安装完成后启动并打开 Memloom Web Studio" : "Launch Memloom Web Studio after setup",
        c,
      ),
    );
    const defStudio = options?.defaultOpenStudio !== false;
    const studioAns = await reader.ask(
      zh
        ? `  自动打开？ ${defStudio ? "[Y/n]" : "[y/N]"}: `
        : `  Open automatically? ${defStudio ? "[Y/n]" : "[y/N]"}: `,
    );
    const openStudio = parseYesNo(studioAns, defStudio);

    writeLine("");
    writeLine(c.dim("  " + "─".repeat(64)));
    writeLine(c.bold(zh ? "  安装计划" : "  Setup plan"));
    const chosenNames = selectedAgents
      .map((id) => candidates.find((cand) => cand.id === id)?.name || id)
      .join(", ");
    writeLine(
      `  ${c.dim(zh ? "宿主" : "Hosts")}   ${selectedAgents.length > 0 ? chosenNames : zh ? "(无，仅初始化记忆库)" : "(none, vault only)"}`,
    );
    writeLine(`  ${c.dim(zh ? "存储" : "Scope")}   ${chosenScope}${customScopePath ? ` -> ${customScopePath}` : ""}`);
    writeLine(`  ${c.dim("Hooks")}   ${withHooks ? (zh ? "启用" : "enabled") : zh ? "跳过" : "skipped"}`);
    writeLine(`  ${c.dim("Studio")}  ${openStudio ? zh ? "完成后打开" : "open after setup" : zh ? "不打开" : "do not open"}`);
    writeLine(c.dim("  " + "─".repeat(64)));
    writeLine("");
    return {
      cancelled: false,
      plan: {
        selectedAgents,
        scope: chosenScope,
        customScopePath,
        withHooks,
        openStudio,
        interactive: true,
      },
    };
  } finally {
    if (ownsReader) reader.close();
  }
}

export type SetupProgressEvent =
  | { step: number; total: number; status: "start" | "done" | "warn"; label: string; detail?: string };

/**
 * 执行统一的初始化计划：切换作用域 + 批量安装多平台插件包 + 接入纯 MCP/Hook 宿主 + 同步共享运行时 + 可选拉起 Web Studio。
 * onProgress 仅在交互式调用方传入；默认静默，保证 --yes / CI 的 stdout 是纯 JSON。
 */
export async function executeSetupPlan(
  plan: SetupPlan,
  options?: {
    homeDir?: string;
    vaultHome?: string;
    workspacePath?: string;
    openBrowser?: boolean;
    onProgress?: (event: SetupProgressEvent) => void;
  },
): Promise<SetupExecutionResult> {
  const homeDir = options?.homeDir ?? os.homedir();
  const workspacePath = options?.workspacePath ?? process.cwd();

  let scopeStatus = inspectStorageScope({ workspacePath, homeDir });
  if (!options?.vaultHome) {
    const scopeChanged =
      plan.scope !== scopeStatus.configuredScope ||
      (plan.scope === "custom" && Boolean(plan.customScopePath));
    if (scopeChanged) {
      scopeStatus = switchStorageScope(plan.scope, {
        customPath: plan.customScopePath,
        workspacePath,
        homeDir,
      });
    }
  }

  const effectiveVaultHome = options?.vaultHome || scopeStatus.effectiveRoot;
  const engine = new MemloomEngine(effectiveVaultHome, workspacePath);

  const installedPlugins: PluginInstallResult[] = [];
  const connectedAgents: AgentConnectionResult[] = [];
  const warnings: string[] = [];
  let antigravityPlugin: string | null = null;

  // 语义通道默认启用：仅当用户未显式配置嵌入 provider 时探测本机 Ollama；
  // 没装/未启动 Ollama 时静默跳过，不把探测失败变成 setup 噪音或错误。
  try {
    const currentSettings = engine.settings.get();
    if (currentSettings.embedding.provider === "none") {
      const detected = await detectLocalEmbedding({ endpoint: currentSettings.embedding.endpoint });
      if (detected.available && detected.model) {
        engine.settings.update({
          embedding: {
            ...currentSettings.embedding,
            provider: "ollama",
            endpoint: detected.endpoint,
            model: detected.model,
          },
        });
        warnings.push(`embedding: local Ollama detected, semantic embeddings enabled (${detected.model})`);
      }
    }
  } catch {
    // 探测或写设置失败不影响初始化主流程
  }

  // 进度总数：每个选中宿主 1 步 + 运行时同步 1 步 + 可选 Studio 1 步
  const totalSteps = Math.max(1, plan.selectedAgents.length) + 1 + (plan.openStudio ? 1 : 0);
  let progressStep = 0;
  const emit = (status: SetupProgressEvent["status"], label: string, detail?: string) => {
    progressStep += 1;
    options?.onProgress?.({ step: progressStep, total: totalSteps, status, label, detail });
  };

  try {
    if (plan.selectedAgents.length === 0) {
      emit("done", plan.interactive ? "初始化记忆库" : "init vault", engine.paths.home);
    }
    for (const agentId of plan.selectedAgents) {
      emit("start", agentId);
      const pluginPlatform = AGENT_TO_PLUGIN_PLATFORM[agentId];
      if (pluginPlatform) {
        try {
          const plugRes = installPlatformPlugin(pluginPlatform, {
            homeDir,
            vaultHome: engine.paths.home,
            connectAgent: true,
            withHooks: plan.withHooks,
          });
          installedPlugins.push(plugRes);
          if (pluginPlatform === "antigravity") {
            antigravityPlugin = plugRes.pluginDir;
          }
          if (agentId !== "antigravity") {
            connectedAgents.push({
              agentId,
              action: "connect",
              ok: plugRes.agentConnected,
              configPath: plugRes.pluginDir,
              hooksConnected: plan.withHooks,
              restartRequired: plugRes.restartRequired,
              message: plugRes.message,
            });
          }
          emit("done", agentId, `plugin v${plugRes.version} -> ${plugRes.pluginDir}`);
          continue;
        } catch (err) {
          warnings.push(`${agentId}: plugin bundle skipped (${String(err instanceof Error ? err.message : err)})`);
          if (agentId === "antigravity") {
            emit("warn", agentId, String(err instanceof Error ? err.message : err));
            continue;
          }
        }
      }

      try {
        const conn = configureAgent(agentId, "connect", {
          homeDir,
          vaultHome: engine.paths.home,
          withHooks: plan.withHooks,
        });
        connectedAgents.push(conn);
        emit(conn.ok ? "done" : "warn", agentId, conn.configPath);
      } catch (err) {
        warnings.push(`${agentId}: connect failed (${String(err instanceof Error ? err.message : err)})`);
        emit("warn", agentId, String(err instanceof Error ? err.message : err));
      }
    }

    const sync = syncAllRuntimes(engine, { homeDir });
    emit("done", plan.interactive ? "同步共享运行时与插件" : "sync runtimes", `${sync.syncedFiles.length} files`);

    let studio: SetupExecutionResult["studio"];
    if (plan.openStudio) {
      try {
        const srv = await ensureStudioServer({
          vaultHome: engine.paths.home,
          workspacePath,
          openBrowser: options?.openBrowser !== false,
        });
        studio = {
          opened: true,
          url: srv.targetUrl,
          port: srv.port,
          pid: srv.pid,
          browserOpened: srv.browserOpened,
        };
        emit("done", "Web Studio", srv.targetUrl);
      } catch (err) {
        warnings.push(`studio: failed to launch (${String(err instanceof Error ? err.message : err)})`);
        emit("warn", "Web Studio", String(err instanceof Error ? err.message : err));
      }
    }

    return {
      setupComplete: true,
      interactive: plan.interactive,
      storageScope: scopeStatus.configuredScope,
      storageRoot: engine.paths.home,
      withHooks: plan.withHooks,
      selectedAgents: plan.selectedAgents,
      installedPlugins,
      antigravityPlugin,
      connectedAgents,
      warnings,
      sync,
      ...(studio ? { studio } : {}),
      nextCommand: "memloom studio",
    };
  } finally {
    engine.queue.stop();
  }
}

export function formatSetupSummary(result: SetupExecutionResult, lang: WizardLang): string {
  const zh = lang === "zh";
  const lines: string[] = [];
  const rule = "  " + "─".repeat(64);
  lines.push("");
  lines.push(rule);
  lines.push(zh ? "  ✓ Memloom 初始化与多平台安装完成" : "  ✓ Memloom Setup Complete");
  lines.push(rule);
  lines.push(
    zh
      ? `  存储作用域 : ${result.storageScope} -> ${result.storageRoot}`
      : `  Storage Scope : ${result.storageScope} -> ${result.storageRoot}`,
  );
  lines.push(
    zh
      ? `  Hooks 状态 : ${result.withHooks ? "已启用 (SessionStart + Stop)" : "已跳过 (--no-hooks)"}`
      : `  Hooks         : ${result.withHooks ? "Enabled (SessionStart + Stop)" : "Skipped (--no-hooks)"}`,
  );

  if (result.installedPlugins.length > 0) {
    lines.push("");
    lines.push(
      zh
        ? `  已安装多平台插件包 (${result.installedPlugins.length}):`
        : `  Installed Platform Plugin Bundles (${result.installedPlugins.length}):`,
    );
    for (const p of result.installedPlugins) {
      lines.push(`    - [${p.platform}] v${p.version} -> ${p.pluginDir}`);
    }
  }

  const pureConnected = result.connectedAgents.filter(
    (c) => !result.installedPlugins.some((p) => p.agentId === c.agentId),
  );
  if (pureConnected.length > 0) {
    lines.push("");
    lines.push(
      zh
        ? `  已接入其他 AI Agent (${pureConnected.length}):`
        : `  Connected MCP/Hook Agents (${pureConnected.length}):`,
    );
    for (const a of pureConnected) {
      lines.push(`    - [${a.agentId}] ${a.ok ? "OK" : "WARN"} -> ${a.configPath}`);
    }
  }

  if (result.warnings.length > 0) {
    lines.push("");
    lines.push(zh ? "  注意事项:" : "  Warnings:");
    for (const w of result.warnings) lines.push(`    ! ${w}`);
  }

  lines.push("");
  if (result.studio?.opened) {
    lines.push(
      zh
        ? `  Web Studio : ${result.studio.url}${result.studio.browserOpened ? " (已在浏览器打开)" : ""}`
        : `  Web Studio : ${result.studio.url}${result.studio.browserOpened ? " (opened in browser)" : ""}`,
    );
  }
  lines.push(zh ? "  后续常用命令:" : "  Next Steps:");
  lines.push("    memloom                   # " + (zh ? "打开交互式控制中心（安装 / 更新 / 卸载）" : "Open the interactive hub (install / update / uninstall)"));
  lines.push("    memloom studio            # " + (zh ? "启动独立可视化工作台" : "Launch standalone Web Studio"));
  lines.push("    memloom doctor            # " + (zh ? "检查全部 13 个 Agent 接入健康度" : "Verify all 13 agent connections"));
  lines.push("    memloom update            # " + (zh ? "检查更新并同步共享运行时" : "Check updates & sync shared runtimes"));
  lines.push("    memloom version --remote  # " + (zh ? "检查最新版本与插件同步状态" : "Check updates & plugin sync"));
  lines.push(rule);
  lines.push(...renderBrandFooter(lang, createStyler()));
  return lines.join("\n");
}

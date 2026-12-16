import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWriteFileSync, atomicWriteJsonSync, resolveMemloomHome } from "../config.js";
import type { DetectedAgent } from "../types.js";

export type SupportedAgentId =
  | "antigravity"
  | "claude-code"
  | "codex"
  | "zcode"
  | "deepseek-harness"
  | "gemini-cli"
  | "cursor"
  | "opencode"
  | "trae"
  | "codebuddy"
  | "workbuddy"
  | "magpie"
  | "orca";

export interface AgentConnectionResult {
  agentId: SupportedAgentId;
  action: "connect" | "disconnect";
  ok: boolean;
  configPath: string;
  hookConfigPath?: string;
  hooksConnected?: boolean;
  backupPath?: string;
  restartRequired: boolean;
  message: string;
}

export type AgentUiSurfaceMode = "mcp-apps" | "cordis-panel" | "magpie-page" | "orca-panel" | "browser-studio";
export type AgentPluginKind =
  | "native-plugin"
  | "zcode-plugin"
  | "claude-plugin"
  | "codex-plugin"
  | "codebuddy-plugin"
  | "cordis-plugin"
  | "opencode-plugin"
  | "magpie-plugin"
  | "orca-plugin"
  | "ide-mcp"
  | "cli-mcp";

export interface AgentCapabilityProfile {
  uiMode: AgentUiSurfaceMode;
  pluginKind: AgentPluginKind;
  nativePanelSupported: boolean;
}

export const AGENT_CAPABILITIES: Record<SupportedAgentId, AgentCapabilityProfile> = {
  antigravity: { uiMode: "mcp-apps", pluginKind: "native-plugin", nativePanelSupported: true },
  zcode: { uiMode: "mcp-apps", pluginKind: "zcode-plugin", nativePanelSupported: true },
  "claude-code": { uiMode: "browser-studio", pluginKind: "claude-plugin", nativePanelSupported: false },
  codex: { uiMode: "browser-studio", pluginKind: "codex-plugin", nativePanelSupported: false },
  "deepseek-harness": { uiMode: "cordis-panel", pluginKind: "cordis-plugin", nativePanelSupported: true },
  "gemini-cli": { uiMode: "browser-studio", pluginKind: "cli-mcp", nativePanelSupported: false },
  cursor: { uiMode: "browser-studio", pluginKind: "ide-mcp", nativePanelSupported: false },
  opencode: { uiMode: "browser-studio", pluginKind: "opencode-plugin", nativePanelSupported: false },
  trae: { uiMode: "browser-studio", pluginKind: "ide-mcp", nativePanelSupported: false },
  codebuddy: { uiMode: "browser-studio", pluginKind: "codebuddy-plugin", nativePanelSupported: false },
  workbuddy: { uiMode: "browser-studio", pluginKind: "codebuddy-plugin", nativePanelSupported: false },
  magpie: { uiMode: "magpie-page", pluginKind: "magpie-plugin", nativePanelSupported: true },
  orca: { uiMode: "orca-panel", pluginKind: "orca-plugin", nativePanelSupported: true },
};

/**
 * 查询指定 Agent 的插件封装类型与可视化面板支持能力。
 */
export function getAgentCapability(agentId: SupportedAgentId): AgentCapabilityProfile {
  return AGENT_CAPABILITIES[agentId];
}

export interface AgentDoctorCheck {
  agentId: SupportedAgentId;
  name: string;
  detected: boolean;
  connected: boolean;
  healthy: boolean;
  configPath: string;
  binaryOk: boolean;
  hooksSupported: boolean;
  hooksConnected: boolean;
  hookConfigPath?: string;
  uiMode: AgentUiSurfaceMode;
  pluginKind: AgentPluginKind;
  nativePanelSupported: boolean;
  issues: string[];
}

const MD_FENCE_START = "<!-- >>> memloom >>> -->";
const MD_FENCE_END = "<!-- <<< memloom <<< -->";
const HASH_FENCE_START = "# >>> memloom >>>";
const HASH_FENCE_END = "# <<< memloom <<<";

export const DSH_PLUGIN_PACKAGE_NAME = "@hongmaple0820/dsh-memloom";
export const DSH_LEGACY_PLUGIN_PACKAGE_NAME = "dsh-memloom-bridge";
export const OPENCODE_PLUGIN_NPM_SPEC = "@hongmaple0820/opencode-memloom@latest";
export const MAGPIE_PLUGIN_NPM_SPEC = "@hongmaple0820/magpie-memloom@latest";

const SHARED_RULE_SNIPPET = `${MD_FENCE_START}
## Memloom Cross-Agent Memory
- Use \`memloom_compile_view\` or \`memloom_search\` at task start to recall user preferences, prior decisions, pitfalls, and open tasks.
- Persist durable preferences, decisions, and pitfalls via \`memloom_remember\` (or queue via \`memloom_inbox_add\`); evolve outdated facts via \`memloom_fact_supersede\`.
- Track cross-agent tasks with \`memloom_task_upsert\` and session handoffs with \`memloom_handoff_save\`.
- When the user wants the visual memory workbench, Skill Market, or settings UI, call \`memloom_open_workbench\`; if the host has no inline panel, present the returned local browser Studio URL.
${MD_FENCE_END}`;

function backupOnce(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  const bak = `${filePath}.memloom.bak`;
  if (!fs.existsSync(bak)) {
    fs.copyFileSync(filePath, bak);
  }
  return bak;
}

/**
 * 将带注释与尾随逗号的 JSONC 文本规范化为标准 JSON（保留字符串内的 URL 与符号）。
 */
function normalizeJsonc(raw: string): string {
  const noComments: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inString) {
      noComments.push(ch);
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      noComments.push(ch);
      continue;
    }

    // 跳过单行 // 注释（保留换行符）
    if (ch === "/" && next === "/") {
      while (i + 1 < raw.length && raw[i + 1] !== "\n") {
        i += 1;
      }
      continue;
    }

    // 跳过块级 /* ... */ 注释（不误吞 /*/）
    if (ch === "/" && next === "*") {
      i += 2;
      while (i + 1 < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) {
        if (raw[i] === "\n") noComments.push("\n");
        i += 1;
      }
      i += 1;
      continue;
    }

    noComments.push(ch);
  }

  // 清除字符串外部紧邻 } 或 ] 的尾随逗号
  const stripped = noComments.join("");
  const out: string[] = [];
  inString = false;
  escaped = false;

  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (inString) {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out.push(ch);
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      while (j < stripped.length && /\s/.test(stripped[j])) j += 1;
      if (stripped[j] === "}" || stripped[j] === "]") {
        continue;
      }
    }
    out.push(ch);
  }

  return out.join("");
}

function readJsonOrJsonc(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  if (!raw.trim()) return {};
  return JSON.parse(normalizeJsonc(raw)) as Record<string, unknown>;
}

function upsertFencedBlock(filePath: string, startMarker: string, endMarker: string, block: string): void {
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const sIdx = existing.indexOf(startMarker);
  const eIdx = existing.indexOf(endMarker);
  let next: string;
  if (sIdx >= 0 && eIdx > sIdx) {
    next = `${existing.slice(0, sIdx).trimEnd()}\n\n${block}\n${existing.slice(eIdx + endMarker.length)}`;
  } else {
    next = existing.trim() ? `${existing.trimEnd()}\n\n${block}\n` : `${block}\n`;
  }
  atomicWriteFileSync(filePath, next);
}

function removeFencedBlock(filePath: string, startMarker: string, endMarker: string): void {
  if (!fs.existsSync(filePath)) return;
  const existing = fs.readFileSync(filePath, "utf8");
  const sIdx = existing.indexOf(startMarker);
  const eIdx = existing.indexOf(endMarker);
  if (sIdx >= 0 && eIdx > sIdx) {
    const cleaned = `${existing.slice(0, sIdx).trimEnd()}\n${existing.slice(eIdx + endMarker.length).trimStart()}`.trim();
    atomicWriteFileSync(filePath, cleaned ? `${cleaned}\n` : "");
  }
}

/**
 * Ensures a standalone, zero-dependency copy of `memloom-mcp.mjs` lives inside `<MEMLOOM_HOME>/bin/memloom-mcp.mjs`
 * so every connected agent keeps working even if the source repository moves.
 */
export function resolveSharedMcpBinary(
  explicitVaultHome?: string,
  options?: { sync?: boolean },
): { nodeBin: string; mcpScript: string } {
  const vaultHome = resolveMemloomHome(explicitVaultHome);
  const targetBinDir = path.join(vaultHome, "bin");
  const targetMcp = path.join(targetBinDir, "memloom-mcp.mjs");
  const shouldSync = options?.sync !== false;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(__dirname, "memloom-mcp.mjs"),
    path.resolve(__dirname, "..", "bin", "memloom-mcp.mjs"),
    path.resolve(__dirname, "..", "..", "dist", "plugin-bundle", "bin", "memloom-mcp.mjs"),
    path.resolve(__dirname, "..", "..", "..", "dist", "plugin-bundle", "bin", "memloom-mcp.mjs"),
    path.resolve(__dirname, "..", "mcp", "server.js"),
  ];

  const source = candidates.find((p) => fs.existsSync(p));
  if (source && source.endsWith("memloom-mcp.mjs")) {
    if (shouldSync) {
      fs.mkdirSync(targetBinDir, { recursive: true });
      if (path.resolve(source) !== path.resolve(targetMcp)) {
        fs.copyFileSync(source, targetMcp);
      }
      const uiCandidates = [
        path.resolve(path.dirname(source), "..", "ui", "workbench.html"),
        path.resolve(__dirname, "..", "ui", "workbench.html"),
        path.resolve(__dirname, "..", "..", "dist", "ui", "workbench.html"),
        path.resolve(__dirname, "..", "..", "..", "dist", "ui", "workbench.html"),
      ];
      const uiSource = uiCandidates.find((p) => fs.existsSync(p));
      if (uiSource) {
        const targetUiDir = path.join(vaultHome, "ui");
        const targetUi = path.join(targetUiDir, "workbench.html");
        fs.mkdirSync(targetUiDir, { recursive: true });
        if (path.resolve(uiSource) !== path.resolve(targetUi)) {
          fs.copyFileSync(uiSource, targetUi);
        }
      }
    }
    return { nodeBin: process.execPath, mcpScript: targetMcp };
  }

  return {
    nodeBin: process.execPath,
    mcpScript: source ?? targetMcp,
  };
}

/**
 * Ensures a standalone, zero-dependency copy of `memloom-hook.mjs` lives inside `<MEMLOOM_HOME>/bin/memloom-hook.mjs`
 * so Claude Code, Cursor, and Gemini CLI lifecycle hooks keep working seamlessly.
 */
export function resolveSharedHookBinary(
  explicitVaultHome?: string,
  options?: { sync?: boolean },
): { nodeBin: string; hookScript: string } {
  const vaultHome = resolveMemloomHome(explicitVaultHome);
  const targetBinDir = path.join(vaultHome, "bin");
  const targetHook = path.join(targetBinDir, "memloom-hook.mjs");
  const shouldSync = options?.sync !== false;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(__dirname, "memloom-hook.mjs"),
    path.resolve(__dirname, "..", "bin", "memloom-hook.mjs"),
    path.resolve(__dirname, "..", "..", "dist", "plugin-bundle", "bin", "memloom-hook.mjs"),
    path.resolve(__dirname, "..", "..", "..", "dist", "plugin-bundle", "bin", "memloom-hook.mjs"),
    path.resolve(__dirname, "..", "hooks", "antigravity.js"),
  ];

  const source = candidates.find((p) => fs.existsSync(p));
  if (source && source.endsWith("memloom-hook.mjs")) {
    if (shouldSync) {
      fs.mkdirSync(targetBinDir, { recursive: true });
      if (path.resolve(source) !== path.resolve(targetHook)) {
        fs.copyFileSync(source, targetHook);
      }
    }
    return { nodeBin: process.execPath, hookScript: targetHook };
  }

  return {
    nodeBin: process.execPath,
    hookScript: source ?? targetHook,
  };
}

function isMemloomHookEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  const rec = entry as Record<string, unknown>;
  if (typeof rec.command === "string") {
    const lc = rec.command.toLowerCase();
    if (lc.includes("memloom-hook") || lc.includes("hooks/antigravity.js") || lc.includes("hooks\\antigravity.js")) {
      return true;
    }
  }
  if (Array.isArray(rec.hooks)) {
    return rec.hooks.some((h) => isMemloomHookEntry(h));
  }
  return false;
}

function patchClaudeStyleHooks(
  settingsPath: string,
  agentFlag: "claude-code" | "codebuddy" | "workbuddy",
  action: "connect" | "disconnect",
  nodeBin: string,
  hookScript: string,
): string {
  backupOnce(settingsPath);
  const root = readJsonOrJsonc(settingsPath);
  const hooks = (root.hooks && typeof root.hooks === "object"
    ? { ...(root.hooks as Record<string, unknown>) }
    : {}) as Record<string, unknown>;

  const updateEvent = (eventName: "SessionStart" | "Stop") => {
    const existing = Array.isArray(hooks[eventName]) ? (hooks[eventName] as unknown[]) : [];
    const filtered = existing.filter((item) => !isMemloomHookEntry(item));
    if (action === "connect") {
      filtered.push({
        hooks: [
          {
            type: "command",
            command: `"${nodeBin}" "${hookScript}" ${eventName} --agent ${agentFlag}`,
            timeout: 15,
          },
        ],
      });
    }
    if (filtered.length > 0) hooks[eventName] = filtered;
    else delete hooks[eventName];
  };

  updateEvent("SessionStart");
  updateEvent("Stop");
  if (Object.keys(hooks).length > 0) root.hooks = hooks;
  else delete root.hooks;
  atomicWriteJsonSync(settingsPath, root);
  return settingsPath;
}

function patchClaudeCodeHooks(
  homeDir: string,
  action: "connect" | "disconnect",
  nodeBin: string,
  hookScript: string,
): string {
  return patchClaudeStyleHooks(path.join(homeDir, ".claude", "settings.json"), "claude-code", action, nodeBin, hookScript);
}

function patchCursorHooks(
  homeDir: string,
  action: "connect" | "disconnect",
  nodeBin: string,
  hookScript: string,
): string {
  const hooksPath = path.join(homeDir, ".cursor", "hooks.json");
  backupOnce(hooksPath);
  const root = readJsonOrJsonc(hooksPath);
  const hooks = (root.hooks && typeof root.hooks === "object"
    ? { ...(root.hooks as Record<string, unknown>) }
    : {}) as Record<string, unknown>;

  const updateEvent = (cursorEvent: "sessionStart" | "stop", hookMode: "SessionStart" | "Stop") => {
    const existing = Array.isArray(hooks[cursorEvent]) ? (hooks[cursorEvent] as unknown[]) : [];
    const filtered = existing.filter((item) => !isMemloomHookEntry(item));
    if (action === "connect") {
      filtered.push({
        command: `"${nodeBin}" "${hookScript}" ${hookMode} --agent cursor`,
      });
    }
    if (filtered.length > 0) hooks[cursorEvent] = filtered;
    else delete hooks[cursorEvent];
  };

  updateEvent("sessionStart", "SessionStart");
  updateEvent("stop", "Stop");
  if (typeof root.version !== "number") root.version = 1;
  root.hooks = hooks;
  atomicWriteJsonSync(hooksPath, root);
  return hooksPath;
}

function patchGeminiCliHooks(
  homeDir: string,
  action: "connect" | "disconnect",
  nodeBin: string,
  hookScript: string,
): string {
  const settingsPath = path.join(homeDir, ".gemini", "settings.json");
  backupOnce(settingsPath);
  const root = readJsonOrJsonc(settingsPath);
  const hooks = (root.hooks && typeof root.hooks === "object"
    ? { ...(root.hooks as Record<string, unknown>) }
    : {}) as Record<string, unknown>;

  const updateEvent = (geminiEvent: "SessionStart" | "AfterAgent", hookMode: "SessionStart" | "Stop") => {
    const existing = Array.isArray(hooks[geminiEvent]) ? (hooks[geminiEvent] as unknown[]) : [];
    const filtered = existing.filter((item) => !isMemloomHookEntry(item));
    if (action === "connect") {
      filtered.push({
        hooks: [
          {
            type: "command",
            command: `"${nodeBin}" "${hookScript}" ${hookMode} --agent gemini-cli`,
            timeout: 15,
          },
        ],
      });
    }
    if (filtered.length > 0) hooks[geminiEvent] = filtered;
    else delete hooks[geminiEvent];
  };

  updateEvent("SessionStart", "SessionStart");
  updateEvent("AfterAgent", "Stop");
  if (Object.keys(hooks).length > 0) root.hooks = hooks;
  else delete root.hooks;
  atomicWriteJsonSync(settingsPath, root);
  return settingsPath;
}

function fileContains(filePath: string, needle: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    return fs.readFileSync(filePath, "utf8").toLowerCase().includes(needle.toLowerCase());
  } catch {
    return false;
  }
}

function resolveOpenCodeConfig(homeDir: string): string {
  const dir = path.join(homeDir, ".config", "opencode");
  const jsonc = path.join(dir, "opencode.jsonc");
  const json = path.join(dir, "opencode.json");
  if (fs.existsSync(jsonc)) return jsonc;
  if (fs.existsSync(json)) return json;
  return jsonc;
}

function resolveTraeDir(homeDir: string): string {
  const cn = path.join(homeDir, ".trae-cn");
  const global = path.join(homeDir, ".trae");
  return fs.existsSync(cn) ? cn : global;
}

export function detectInstalledAgents(homeDir = os.homedir()): DetectedAgent[] {
  const agyPlugin = path.join(homeDir, ".gemini", "config", "plugins", "memloom", "plugin.json");
  const claudeJson = path.join(homeDir, ".claude.json");
  const claudeDir = path.join(homeDir, ".claude");
  const codexDir = path.join(homeDir, ".codex");
  const codexToml = path.join(codexDir, "config.toml");
  const zcodeDir = path.join(homeDir, ".zcode");
  const zcodeMcp = path.join(zcodeDir, "mcp.json");
  const dshDir = path.join(homeDir, ".dsh");
  const dshPatch = path.join(dshDir, "profiles", "desktop", "cordis.patch.yml");
  const geminiSettings = path.join(homeDir, ".gemini", "settings.json");
  const cursorDir = path.join(homeDir, ".cursor");
  const cursorMcp = path.join(cursorDir, "mcp.json");
  const opencodeCfg = resolveOpenCodeConfig(homeDir);
  const traeDir = resolveTraeDir(homeDir);
  const traeMcp = path.join(traeDir, "mcp.json");
  const codebuddyDir = path.join(homeDir, ".codebuddy");
  const codebuddyMcp = path.join(codebuddyDir, "mcp.json");
  const workbuddyDir = path.join(homeDir, ".workbuddy");
  const workbuddyMcp = path.join(workbuddyDir, "mcp.json");
  const magpieDir = path.join(homeDir, ".config", "magpie");
  const magpieLib = path.join(magpieDir, "library.json");
  const orcaDir = path.join(homeDir, ".orca");
  const orcaPluginManifest = path.join(orcaDir, "plugins", "memloom", "orca-plugin.json");

  return [
    {
      id: "antigravity",
      name: "Google Antigravity",
      detected: fs.existsSync(path.join(homeDir, ".gemini")),
      installed: fs.existsSync(agyPlugin),
      configPath: path.dirname(agyPlugin),
      capabilities: ["Native Plugin", "Star-Graph UI", "Hooks", "Skills"],
    },
    {
      id: "claude-code",
      name: "Claude Code",
      detected: fs.existsSync(claudeDir) || fs.existsSync(claudeJson),
      installed: fileContains(claudeJson, '"memloom"'),
      configPath: claudeJson,
      capabilities: ["MCP", "CLAUDE.md", "Hooks", "Session Importer"],
    },
    {
      id: "codex",
      name: "OpenAI Codex",
      detected: fs.existsSync(codexDir),
      installed: fileContains(codexToml, "[mcp_servers.memloom]"),
      configPath: codexToml,
      capabilities: ["TOML MCP", "AGENTS.md", "Session Importer"],
    },
    {
      id: "zcode",
      name: "ZCode (Z.ai)",
      detected: fs.existsSync(zcodeDir),
      installed: fileContains(zcodeMcp, '"memloom"'),
      configPath: zcodeMcp,
      capabilities: ["Stdio MCP", "AGENTS.md", "GLM Coding"],
    },
    {
      id: "deepseek-harness",
      name: "DeepSeek Harness",
      detected: fs.existsSync(dshDir),
      installed:
        fileContains(dshPatch, "mcp-memloom") ||
        fileContains(path.join(dshDir, "profiles", "desktop", "package.json"), DSH_PLUGIN_PACKAGE_NAME),
      configPath: dshPatch,
      capabilities: ["Cordis Sidebar Bundle", "Cordis Patch MCP", "Task & zstd Importer"],
    },
    {
      id: "gemini-cli",
      name: "Gemini CLI",
      detected: fs.existsSync(geminiSettings),
      installed: fileContains(geminiSettings, '"memloom"'),
      configPath: geminiSettings,
      capabilities: ["MCP", "GEMINI.md", "Hooks"],
    },
    {
      id: "cursor",
      name: "Cursor",
      detected: fs.existsSync(cursorDir),
      installed: fileContains(cursorMcp, '"memloom"'),
      configPath: cursorMcp,
      capabilities: ["MCP", "Hooks"],
    },
    {
      id: "opencode",
      name: "OpenCode",
      detected: fs.existsSync(path.dirname(opencodeCfg)),
      installed: fileContains(opencodeCfg, '"memloom"'),
      configPath: opencodeCfg,
      capabilities: ["JSONC Local MCP"],
    },
    {
      id: "trae",
      name: "Trae",
      detected: fs.existsSync(traeDir),
      installed: fileContains(traeMcp, '"memloom"'),
      configPath: traeMcp,
      capabilities: ["MCP"],
    },
    {
      id: "codebuddy",
      name: "CodeBuddy",
      detected: fs.existsSync(codebuddyDir),
      installed: fileContains(codebuddyMcp, '"memloom"'),
      configPath: codebuddyMcp,
      capabilities: ["MCP"],
    },
    {
      id: "workbuddy",
      name: "WorkBuddy",
      detected: fs.existsSync(workbuddyDir),
      installed: fileContains(workbuddyMcp, '"memloom"'),
      configPath: workbuddyMcp,
      capabilities: ["MCP", "Hooks"],
    },
    {
      id: "magpie",
      name: "Magpie",
      detected: fs.existsSync(magpieDir),
      installed: fileContains(magpieLib, '"memloom"'),
      configPath: magpieLib,
      capabilities: ["Magpie Library MCP", "Magpie Page", "Tools Plugin"],
    },
    {
      id: "orca",
      name: "Orca (Agent IDE)",
      detected: fs.existsSync(orcaDir),
      installed: fs.existsSync(orcaPluginManifest),
      configPath: orcaPluginManifest,
      capabilities: ["Orca Sidebar Panel", "Trusted Worker RPC", "Worktree Context", "Skills"],
    },
  ];
}

function patchStandardMcpServersJson(
  configPath: string,
  action: "connect" | "disconnect",
  nodeBin: string,
  mcpScript: string,
  extraFields?: Record<string, unknown>,
  sourceAgent?: SupportedAgentId,
): string | undefined {
  const backupPath = backupOnce(configPath);
  const root = readJsonOrJsonc(configPath);
  const servers = (root.mcpServers && typeof root.mcpServers === "object"
    ? { ...(root.mcpServers as Record<string, unknown>) }
    : {}) as Record<string, unknown>;

  if (action === "connect") {
    servers.memloom = {
      ...(extraFields ?? {}),
      command: nodeBin,
      args: sourceAgent ? [mcpScript, "--agent", sourceAgent] : [mcpScript],
      ...(sourceAgent ? { env: { MEMLOOM_SOURCE_AGENT: sourceAgent } } : {}),
    };
  } else {
    delete servers.memloom;
  }
  root.mcpServers = servers;
  atomicWriteJsonSync(configPath, root);
  return backupPath;
}

/**
 * 原地同步目录文件（避免在 Windows 上删除正被宿主占用 CWD 的插件根目录引发 EBUSY）。
 */
export function copyDirectoryInPlaceSafe(
  srcDir: string,
  dstDir: string,
  preserveNames = new Set<string>([".memloom-install.json"]),
): void {
  fs.mkdirSync(dstDir, { recursive: true });
  const srcEntries = fs.readdirSync(srcDir, { withFileTypes: true });
  const srcNames = new Set(srcEntries.map((e) => e.name));

  if (fs.existsSync(dstDir)) {
    for (const existing of fs.readdirSync(dstDir, { withFileTypes: true })) {
      if (srcNames.has(existing.name) || preserveNames.has(existing.name)) continue;
      try {
        fs.rmSync(path.join(dstDir, existing.name), { recursive: true, force: true });
      } catch {
        // Windows host/IDE may lock active handle; ignore non-critical stale cleanup
      }
    }
  }

  for (const entry of srcEntries) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryInPlaceSafe(s, d, new Set());
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function findBundledPlatformDir(bundleDirName: string, manifestRelPath: string): string | undefined {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return [
    path.resolve(__dirname, "..", bundleDirName),
    path.resolve(__dirname, "..", "..", "dist", bundleDirName),
    path.resolve(__dirname, "..", "..", "..", "dist", bundleDirName),
  ].find((p) => fs.existsSync(path.join(p, manifestRelPath)));
}

export function getDshDesktopProfileDir(homeDir: string): string {
  return path.join(homeDir, ".dsh", "profiles", "desktop");
}

export function getDshProfileBundleDir(homeDir: string): string {
  return path.join(getDshDesktopProfileDir(homeDir), "node_modules", "@hongmaple0820", "dsh-memloom");
}

/**
 * 无损读写 DeepSeek Harness `profiles/desktop/package.json`（`dependencies` + `dsh.profile.bundles`）
 * 并同步自包含 `@hongmaple0820/dsh-memloom` 到 `profiles/desktop/node_modules/@hongmaple0820/dsh-memloom`。
 */
export function patchDshDesktopProfile(
  homeDir: string,
  action: "connect" | "disconnect",
  options?: {
    dependencySpec?: string;
    sourceBundleDir?: string;
  },
): { profilePkgPath: string; bundleInstallDir: string; changed: boolean } {
  const profileDir = getDshDesktopProfileDir(homeDir);
  const profilePkgPath = path.join(profileDir, "package.json");
  const bundleInstallDir = getDshProfileBundleDir(homeDir);
  const legacyBundleDir = path.join(profileDir, "node_modules", DSH_LEGACY_PLUGIN_PACKAGE_NAME);

  if (action === "disconnect") {
    let changed = false;
    if (fs.existsSync(profilePkgPath)) {
      backupOnce(profilePkgPath);
      const root = readJsonOrJsonc(profilePkgPath);
      const deps =
        root.dependencies && typeof root.dependencies === "object" && !Array.isArray(root.dependencies)
          ? { ...(root.dependencies as Record<string, unknown>) }
          : {};
      if (DSH_PLUGIN_PACKAGE_NAME in deps) {
        delete deps[DSH_PLUGIN_PACKAGE_NAME];
        changed = true;
      }
      if (DSH_LEGACY_PLUGIN_PACKAGE_NAME in deps) {
        delete deps[DSH_LEGACY_PLUGIN_PACKAGE_NAME];
        changed = true;
      }
      if (root.dependencies && typeof root.dependencies === "object" && !Array.isArray(root.dependencies)) {
        root.dependencies = deps;
      }

      const dsh =
        root.dsh && typeof root.dsh === "object" && !Array.isArray(root.dsh)
          ? { ...(root.dsh as Record<string, unknown>) }
          : undefined;
      const profile =
        dsh?.profile && typeof dsh.profile === "object" && !Array.isArray(dsh.profile)
          ? { ...(dsh.profile as Record<string, unknown>) }
          : undefined;
      if (profile && Array.isArray(profile.bundles)) {
        const before = profile.bundles.length;
        const filtered = profile.bundles.filter(
          (item) => item !== DSH_PLUGIN_PACKAGE_NAME && item !== DSH_LEGACY_PLUGIN_PACKAGE_NAME,
        );
        if (filtered.length !== before) changed = true;
        profile.bundles = filtered;
        dsh!.profile = profile;
        root.dsh = dsh;
      }
      if (changed) {
        atomicWriteJsonSync(profilePkgPath, root);
      }
    }

    for (const dirToRemove of [bundleInstallDir, legacyBundleDir]) {
      if (fs.existsSync(dirToRemove)) {
        changed = true;
        try {
          fs.rmSync(dirToRemove, { recursive: true, force: true });
        } catch {
          // ignore locked handle on Windows
        }
      }
    }
    const scopeDir = path.dirname(bundleInstallDir);
    try {
      if (fs.existsSync(scopeDir) && fs.readdirSync(scopeDir).length === 0) {
        fs.rmdirSync(scopeDir);
      }
    } catch {
      // ignore non-empty or locked scope dir
    }

    return { profilePkgPath, bundleInstallDir, changed };
  }

  fs.mkdirSync(profileDir, { recursive: true });
  if (fs.existsSync(profilePkgPath)) {
    backupOnce(profilePkgPath);
  }
  const root = fs.existsSync(profilePkgPath)
    ? readJsonOrJsonc(profilePkgPath)
    : ({
        name: "dsh-profile-desktop",
        private: true,
        dependencies: {},
        dsh: { profile: { bundles: [] } },
      } as Record<string, unknown>);

  const sourceDir = options?.sourceBundleDir ?? findBundledPlatformDir("dsh-plugin", "package.json");
  let versionSpec = options?.dependencySpec;
  if (!versionSpec && sourceDir && fs.existsSync(path.join(sourceDir, "package.json"))) {
    const bundlePkg = readJsonOrJsonc(path.join(sourceDir, "package.json"));
    if (typeof bundlePkg.version === "string" && bundlePkg.version.trim()) {
      versionSpec = bundlePkg.version.trim();
    }
  }

  const deps =
    root.dependencies && typeof root.dependencies === "object" && !Array.isArray(root.dependencies)
      ? { ...(root.dependencies as Record<string, unknown>) }
      : {};
  delete deps[DSH_LEGACY_PLUGIN_PACKAGE_NAME];
  deps[DSH_PLUGIN_PACKAGE_NAME] = versionSpec || "latest";
  root.dependencies = deps;

  const dsh =
    root.dsh && typeof root.dsh === "object" && !Array.isArray(root.dsh)
      ? { ...(root.dsh as Record<string, unknown>) }
      : {};
  const profile =
    dsh.profile && typeof dsh.profile === "object" && !Array.isArray(dsh.profile)
      ? { ...(dsh.profile as Record<string, unknown>) }
      : {};
  const existingBundles = Array.isArray(profile.bundles) ? (profile.bundles as unknown[]) : [];
  const nextBundles = existingBundles.filter(
    (item) => item !== DSH_PLUGIN_PACKAGE_NAME && item !== DSH_LEGACY_PLUGIN_PACKAGE_NAME,
  );
  nextBundles.push(DSH_PLUGIN_PACKAGE_NAME);
  profile.bundles = nextBundles;
  dsh.profile = profile;
  root.dsh = dsh;

  atomicWriteJsonSync(profilePkgPath, root);

  if (sourceDir && fs.existsSync(sourceDir)) {
    copyDirectoryInPlaceSafe(sourceDir, bundleInstallDir, new Set());
  }
  if (fs.existsSync(legacyBundleDir)) {
    try {
      fs.rmSync(legacyBundleDir, { recursive: true, force: true });
    } catch {
      // ignore locked handle on Windows
    }
  }

  return { profilePkgPath, bundleInstallDir, changed: true };
}

/**
 * 无损读写 Magpie `plugins.json` 的 `plugins` 数组：在线模式写入 `@hongmaple0820/magpie-memloom@latest`，
 * 离线 ZIP 模式写入本地插件路径，保留原有 `prefer` 及全部第三方插件。
 */
export function patchMagpiePluginsJson(
  homeDir: string,
  action: "connect" | "disconnect",
  specOrDir: string,
  localPluginDir?: string,
): void {
  const cfgPath = path.join(homeDir, ".config", "magpie", "plugins.json");
  if (action === "disconnect" && !fs.existsSync(cfgPath)) return;

  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  backupOnce(cfgPath);

  const root = readJsonOrJsonc(cfgPath);
  const existing = Array.isArray(root.plugins) ? (root.plugins as Array<Record<string, unknown>>) : [];
  const targetNorm = localPluginDir ? path.resolve(localPluginDir).replace(/\\/g, "/").toLowerCase() : "";
  const specNorm = specOrDir.replace(/\\/g, "/").toLowerCase();

  const filtered = existing.filter((entry) => {
    if (!entry || typeof entry !== "object") return true;
    const rawSpec = typeof entry.spec === "string" ? entry.spec : "";
    const norm = rawSpec.replace(/\\/g, "/").toLowerCase();
    return !(
      (targetNorm && norm === targetNorm) ||
      norm === specNorm ||
      norm.endsWith("/memloom-plugin") ||
      norm.endsWith("/memloom-page") ||
      norm === "magpie-memloom" ||
      norm.startsWith("magpie-memloom@") ||
      norm === "@hongmaple0820/magpie-memloom" ||
      norm.startsWith("@hongmaple0820/magpie-memloom@") ||
      norm === "@hongmaple0820/memloom" ||
      norm.startsWith("@hongmaple0820/memloom@")
    );
  });

  if (action === "connect") {
    filtered.push({ spec: specOrDir });
  }

  atomicWriteJsonSync(cfgPath, {
    ...root,
    plugins: filtered,
  });
}

function isMemloomOpenCodePluginEntry(entry: unknown, extraSpec?: string): boolean {
  if (typeof entry !== "string") return false;
  const norm = entry.trim().replace(/\\/g, "/").toLowerCase();
  if (!norm) return false;
  const extraNorm = extraSpec ? extraSpec.trim().replace(/\\/g, "/").toLowerCase() : "";
  return (
    (Boolean(extraNorm) && norm === extraNorm) ||
    norm === "opencode-memloom" ||
    norm.startsWith("opencode-memloom@") ||
    norm === "@hongmaple0820/opencode-memloom" ||
    norm.startsWith("@hongmaple0820/opencode-memloom@") ||
    norm === "@hongmaple0820/memloom" ||
    norm.startsWith("@hongmaple0820/memloom@") ||
    norm === "@hongmaple0820/memloom/opencode" ||
    norm.endsWith("/opencode/plugins/memloom")
  );
}

export function patchOrcaPluginMcp(pluginDir: string, nodeBin: string, mcpScript: string): boolean {
  const manifestPath = path.join(pluginDir, "orca-plugin.json");
  if (!fs.existsSync(manifestPath)) return false;
  const root = readJsonOrJsonc(manifestPath);
  const contributes =
    root.contributes && typeof root.contributes === "object" && !Array.isArray(root.contributes)
      ? { ...(root.contributes as Record<string, unknown>) }
      : {};
  const existingServers = Array.isArray(contributes.mcpServers)
    ? (contributes.mcpServers as Array<Record<string, unknown>>)
    : [];
  const filtered = existingServers.filter((entry) => entry && entry.name !== "memloom");
  filtered.push({
    name: "memloom",
    command: nodeBin,
    args: [mcpScript, "--agent", "orca"],
    env: { MEMLOOM_SOURCE_AGENT: "orca" },
  });
  contributes.mcpServers = filtered;
  root.contributes = contributes;
  atomicWriteJsonSync(manifestPath, root);
  return true;
}

export function configureAgent(
  agentId: SupportedAgentId,
  action: "connect" | "disconnect",
  options?: {
    homeDir?: string;
    vaultHome?: string;
    withHooks?: boolean;
    skipPluginCopy?: boolean;
    pluginSpec?: string;
  },
): AgentConnectionResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const { nodeBin, mcpScript } = resolveSharedMcpBinary(options?.vaultHome);
  const { hookScript } = resolveSharedHookBinary(options?.vaultHome);
  const attachHooks = options?.withHooks !== false;

  switch (agentId) {
    case "claude-code": {
      const cfg = path.join(homeDir, ".claude.json");
      const claudeMd = path.join(homeDir, ".claude", "CLAUDE.md");
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript, { type: "stdio" }, "claude-code");
      if (action === "connect") upsertFencedBlock(claudeMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
      else removeFencedBlock(claudeMd, MD_FENCE_START, MD_FENCE_END);
      const hookCfg = attachHooks || action === "disconnect" ? patchClaudeCodeHooks(homeDir, action, nodeBin, hookScript) : undefined;
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        hookConfigPath: hookCfg,
        hooksConnected: action === "connect" && attachHooks,
        backupPath: bak,
        restartRequired: false,
        message: `Claude Code ${action === "connect" ? "connected (MCP + Hooks)" : "disconnected"} (${cfg})`,
      };
    }

    case "codex": {
      const cfg = path.join(homeDir, ".codex", "config.toml");
      const agentsMd = path.join(homeDir, ".codex", "AGENTS.md");
      const bak = backupOnce(cfg);
      if (action === "connect") {
        const block = [
          HASH_FENCE_START,
          "[mcp_servers.memloom]",
          `command = ${JSON.stringify(nodeBin)}`,
          `args = [${JSON.stringify(mcpScript)}, "--agent", "codex"]`,
          HASH_FENCE_END,
        ].join("\n");
        upsertFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END, block);
        upsertFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
      } else {
        removeFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END);
        removeFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END);
      }
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: true,
        message: `Codex ${action === "connect" ? "connected" : "disconnected"} (${cfg})`,
      };
    }

    case "zcode": {
      const cfg = path.join(homeDir, ".zcode", "mcp.json");
      const agentsMd = path.join(homeDir, ".zcode", "AGENTS.md");
      const zcodePluginTarget = path.join(homeDir, ".zcode", "plugins", "memloom");
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript, undefined, "zcode");
      let pluginAttached = false;
      if (action === "connect") {
        upsertFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
        if (options?.skipPluginCopy) {
          pluginAttached = fs.existsSync(path.join(zcodePluginTarget, ".zcode-plugin", "plugin.json"));
        } else {
          const zcodeSrc = findBundledPlatformDir("zcode-plugin", path.join(".zcode-plugin", "plugin.json"));
          if (zcodeSrc) {
            copyDirectoryInPlaceSafe(zcodeSrc, zcodePluginTarget);
            pluginAttached = true;
          }
        }
      } else {
        removeFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END);
        if (fs.existsSync(zcodePluginTarget)) {
          fs.rmSync(zcodePluginTarget, { recursive: true, force: true });
        }
      }
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: true,
        message: `ZCode (Z.ai) ${
          action === "connect" ? (pluginAttached ? "connected (MCP + ZCode UI Plugin)" : "connected") : "disconnected"
        } (${cfg})`,
      };
    }

    case "deepseek-harness": {
      const cfg = path.join(homeDir, ".dsh", "profiles", "desktop", "cordis.patch.yml");
      const bak = backupOnce(cfg);
      if (action === "connect") {
        const block = [
          HASH_FENCE_START,
          "- insert:",
          "    - id: \"mcp-memloom\"",
          "      name: \"@deepseek-ai/dsh-mcp-client\"",
          "      config:",
          "        serverName: \"memloom\"",
          "        transport: \"stdio\"",
          `        command: ${JSON.stringify(nodeBin)}`,
          "        args:",
          `          - ${JSON.stringify(mcpScript)}`,
          '          - "--agent"',
          '          - "deepseek-harness"',
          "        env:",
          '          MEMLOOM_SOURCE_AGENT: "deepseek-harness"',
          "        toolCallTimeoutMs: 60000",
          "        failOnStartupError: false",
          HASH_FENCE_END,
        ].join("\n");
        upsertFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END, block);
        if (!options?.skipPluginCopy) {
          patchDshDesktopProfile(homeDir, "connect", {
            dependencySpec: options?.pluginSpec,
          });
        }
      } else {
        removeFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END);
        patchDshDesktopProfile(homeDir, "disconnect");
      }
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: true,
        message: `DeepSeek Harness ${
          action === "connect" ? "connected (MCP + Cordis Sidebar Bundle)" : "disconnected"
        } (restart DSH to reload desktop profile)`,
      };
    }

    case "gemini-cli": {
      const cfg = path.join(homeDir, ".gemini", "settings.json");
      const geminiMd = path.join(homeDir, ".gemini", "GEMINI.md");
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript, undefined, "gemini-cli");
      if (action === "connect") upsertFencedBlock(geminiMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
      else removeFencedBlock(geminiMd, MD_FENCE_START, MD_FENCE_END);
      const hookCfg = attachHooks || action === "disconnect" ? patchGeminiCliHooks(homeDir, action, nodeBin, hookScript) : undefined;
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        hookConfigPath: hookCfg,
        hooksConnected: action === "connect" && attachHooks,
        backupPath: bak,
        restartRequired: false,
        message: `Gemini CLI ${action === "connect" ? "connected (MCP + Hooks)" : "disconnected"} (${cfg})`,
      };
    }

    case "opencode": {
      const cfg = resolveOpenCodeConfig(homeDir);
      const opencodeDir = path.dirname(cfg);
      const agentsMd = path.join(opencodeDir, "AGENTS.md");
      const bak = backupOnce(cfg);
      const root = readJsonOrJsonc(cfg);
      const mcp = (root.mcp && typeof root.mcp === "object"
        ? { ...(root.mcp as Record<string, unknown>) }
        : {}) as Record<string, unknown>;
      const existingPlugins = Array.isArray(root.plugin) ? (root.plugin as unknown[]) : [];
      const filteredPlugins = existingPlugins.filter((item) => !isMemloomOpenCodePluginEntry(item, options?.pluginSpec));

      if (action === "connect") {
        mcp.memloom = {
          type: "local",
          command: [nodeBin, mcpScript, "--agent", "opencode"],
          enabled: true,
        };
        filteredPlugins.push(options?.pluginSpec || OPENCODE_PLUGIN_NPM_SPEC);
        root.plugin = filteredPlugins;
        upsertFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
      } else {
        delete mcp.memloom;
        if (Array.isArray(root.plugin)) {
          root.plugin = filteredPlugins;
        }
        removeFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END);
      }
      root.mcp = mcp;
      atomicWriteJsonSync(cfg, root);
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: true,
        message: `OpenCode ${action === "connect" ? "connected (MCP + Plugin)" : "disconnected"} (${cfg})`,
      };
    }

    case "magpie": {
      const cfg = path.join(homeDir, ".config", "magpie", "library.json");
      const bak = backupOnce(cfg);
      const root = readJsonOrJsonc(cfg);
      const existingMcp = Array.isArray(root.mcp) ? (root.mcp as Array<Record<string, unknown>>) : [];
      const filteredMcp = existingMcp.filter((item) => item && item.name !== "memloom");
      if (action === "connect") {
        filteredMcp.push({
          name: "memloom",
          transport: "stdio",
          command: nodeBin,
          args: [mcpScript, "--agent", "magpie"],
          agents: [],
        });
      } else {
        patchMagpiePluginsJson(
          homeDir,
          "disconnect",
          options?.pluginSpec || MAGPIE_PLUGIN_NPM_SPEC,
          path.join(homeDir, ".config", "magpie", "memloom-plugin"),
        );
      }
      root.mcp = filteredMcp;
      atomicWriteJsonSync(cfg, root);
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: false,
        message: `Magpie ${action === "connect" ? "connected (Library MCP)" : "disconnected"} (${cfg})`,
      };
    }

    case "cursor":
    case "trae":
    case "codebuddy":
    case "workbuddy": {
      const cfgMap: Record<"cursor" | "trae" | "codebuddy" | "workbuddy", string> = {
        cursor: path.join(homeDir, ".cursor", "mcp.json"),
        trae: path.join(resolveTraeDir(homeDir), "mcp.json"),
        codebuddy: path.join(homeDir, ".codebuddy", "mcp.json"),
        workbuddy: path.join(homeDir, ".workbuddy", "mcp.json"),
      };
      const cfg = cfgMap[agentId];
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript, undefined, agentId);
      let hookCfg: string | undefined;
      if (attachHooks || action === "disconnect") {
        if (agentId === "cursor") {
          hookCfg = patchCursorHooks(homeDir, action, nodeBin, hookScript);
        } else if (agentId === "codebuddy") {
          hookCfg = patchClaudeStyleHooks(
            path.join(homeDir, ".codebuddy", "settings.json"),
            "codebuddy",
            action,
            nodeBin,
            hookScript,
          );
        } else if (agentId === "workbuddy") {
          hookCfg = patchClaudeStyleHooks(
            path.join(homeDir, ".workbuddy", "settings.json"),
            "workbuddy",
            action,
            nodeBin,
            hookScript,
          );
        }
      }
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        ...(hookCfg ? { hookConfigPath: hookCfg, hooksConnected: action === "connect" && attachHooks } : {}),
        backupPath: bak,
        restartRequired: true,
        message: `${agentId} ${action === "connect" ? (hookCfg ? "connected (MCP + Hooks)" : "connected") : "disconnected"} (${cfg})`,
      };
    }

    case "antigravity": {
      const pluginDir = path.join(homeDir, ".gemini", "config", "plugins", "memloom");
      const installed = fs.existsSync(path.join(pluginDir, "plugin.json"));
      if (action === "disconnect") {
        return {
          agentId,
          action,
          ok: true,
          configPath: pluginDir,
          restartRequired: false,
          message: "Toggle Memloom off from Antigravity Customizations (customization://memloom).",
        };
      }
      return {
        agentId,
        action,
        ok: installed,
        configPath: pluginDir,
        restartRequired: false,
        message: installed
          ? `Antigravity native plugin active at ${pluginDir}`
          : `Antigravity native plugin not installed at ${pluginDir}. Run 'memloom install-antigravity' first.`,
      };
    }

    case "orca": {
      const pluginDir = path.join(homeDir, ".orca", "plugins", "memloom");
      const manifestPath = path.join(pluginDir, "orca-plugin.json");
      if (action === "disconnect") {
        if (fs.existsSync(pluginDir)) {
          fs.rmSync(pluginDir, { recursive: true, force: true });
        }
        return {
          agentId,
          action,
          ok: true,
          configPath: manifestPath,
          restartRequired: true,
          message: `Orca plugin disconnected (${pluginDir})`,
        };
      }

      if (!options?.skipPluginCopy) {
        const orcaSrc = findBundledPlatformDir("orca-plugin", "orca-plugin.json");
        if (orcaSrc) {
          copyDirectoryInPlaceSafe(orcaSrc, pluginDir);
        }
      }
      const patched = patchOrcaPluginMcp(pluginDir, nodeBin, mcpScript);
      const installed = fs.existsSync(manifestPath);
      return {
        agentId,
        action,
        ok: installed,
        configPath: manifestPath,
        restartRequired: true,
        message: installed
          ? `Orca ${patched ? "connected (Native Sidebar Panel + MCP)" : "connected"} (${manifestPath})`
          : `Orca plugin bundle not built yet at ${manifestPath}. Run 'npm run build' first.`,
      };
    }
  }
}

export function doctorAgents(options?: { homeDir?: string; vaultHome?: string }): AgentDoctorCheck[] {
  const homeDir = options?.homeDir ?? os.homedir();
  const { mcpScript } = resolveSharedMcpBinary(options?.vaultHome, { sync: false });
  const { hookScript } = resolveSharedHookBinary(options?.vaultHome, { sync: false });
  const binaryOk = fs.existsSync(mcpScript);
  const hookBinaryOk = fs.existsSync(hookScript);
  const detected = detectInstalledAgents(homeDir);

  const hookCfgMap: Partial<Record<SupportedAgentId, string>> = {
    antigravity: path.join(homeDir, ".gemini", "config", "plugins", "memloom", "hooks.json"),
    "claude-code": path.join(homeDir, ".claude", "settings.json"),
    cursor: path.join(homeDir, ".cursor", "hooks.json"),
    "gemini-cli": path.join(homeDir, ".gemini", "settings.json"),
    codebuddy: path.join(homeDir, ".codebuddy", "settings.json"),
    workbuddy: path.join(homeDir, ".workbuddy", "settings.json"),
  };

  return detected.map((ag) => {
    const issues: string[] = [];
    const agentId = ag.id as SupportedAgentId;
    const hookConfigPath = hookCfgMap[agentId];
    const hooksSupported = Boolean(hookConfigPath);
    const hooksConnected =
      agentId === "antigravity"
        ? ag.installed && Boolean(hookConfigPath && fs.existsSync(hookConfigPath))
        : Boolean(
            hookConfigPath &&
              (fileContains(hookConfigPath, "memloom-hook") ||
                fileContains(hookConfigPath, "hooks/antigravity.js") ||
                fileContains(hookConfigPath, "hooks\\\\antigravity.js")),
          );

    if (ag.installed && !binaryOk && agentId !== "antigravity") {
      issues.push(`Shared MCP script missing at ${mcpScript}`);
    }
    if (hooksConnected && !hookBinaryOk && agentId !== "antigravity") {
      issues.push(`Shared Hook script missing at ${hookScript}`);
    }
    if (ag.installed && ag.configPath.endsWith(".json") && fs.existsSync(ag.configPath)) {
      try {
        readJsonOrJsonc(ag.configPath);
      } catch (err) {
        issues.push(`Malformed JSON config: ${String(err)}`);
      }
    }
    if (hooksConnected && hookConfigPath && hookConfigPath.endsWith(".json") && fs.existsSync(hookConfigPath)) {
      try {
        readJsonOrJsonc(hookConfigPath);
      } catch (err) {
        issues.push(`Malformed Hook JSON config: ${String(err)}`);
      }
    }
    const capability = getAgentCapability(agentId);
    return {
      agentId,
      name: ag.name,
      detected: ag.detected,
      connected: ag.installed,
      healthy: issues.length === 0,
      configPath: ag.configPath,
      binaryOk,
      hooksSupported,
      hooksConnected,
      hookConfigPath,
      uiMode: capability.uiMode,
      pluginKind: capability.pluginKind,
      nativePanelSupported: capability.nativePanelSupported,
      issues,
    };
  });
}

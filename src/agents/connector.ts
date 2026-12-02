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
  | "magpie";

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

export type AgentUiSurfaceMode = "mcp-apps" | "cordis-panel" | "magpie-page" | "browser-studio";
export type AgentPluginKind =
  | "native-plugin"
  | "zcode-plugin"
  | "claude-plugin"
  | "codex-plugin"
  | "codebuddy-plugin"
  | "cordis-plugin"
  | "opencode-plugin"
  | "magpie-plugin"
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
      installed: fileContains(dshPatch, "mcp-memloom"),
      configPath: dshPatch,
      capabilities: ["Cordis Patch MCP", "Task & zstd Importer"],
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
  ];
}

function patchStandardMcpServersJson(
  configPath: string,
  action: "connect" | "disconnect",
  nodeBin: string,
  mcpScript: string,
  extraFields?: Record<string, unknown>,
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
      args: [mcpScript],
    };
  } else {
    delete servers.memloom;
  }
  root.mcpServers = servers;
  atomicWriteJsonSync(configPath, root);
  return backupPath;
}

export function configureAgent(
  agentId: SupportedAgentId,
  action: "connect" | "disconnect",
  options?: { homeDir?: string; vaultHome?: string; withHooks?: boolean },
): AgentConnectionResult {
  const homeDir = options?.homeDir ?? os.homedir();
  const { nodeBin, mcpScript } = resolveSharedMcpBinary(options?.vaultHome);
  const { hookScript } = resolveSharedHookBinary(options?.vaultHome);
  const attachHooks = options?.withHooks !== false;

  switch (agentId) {
    case "claude-code": {
      const cfg = path.join(homeDir, ".claude.json");
      const claudeMd = path.join(homeDir, ".claude", "CLAUDE.md");
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript, { type: "stdio" });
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
          `args = [${JSON.stringify(mcpScript)}]`,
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
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript);
      let pluginAttached = false;
      if (action === "connect") {
        upsertFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const zcodeSrc = [
          path.resolve(__dirname, "..", "zcode-plugin"),
          path.resolve(__dirname, "..", "..", "dist", "zcode-plugin"),
          path.resolve(__dirname, "..", "..", "..", "dist", "zcode-plugin"),
        ].find((p) => fs.existsSync(path.join(p, ".zcode-plugin", "plugin.json")));
        if (zcodeSrc) {
          fs.mkdirSync(path.dirname(zcodePluginTarget), { recursive: true });
          fs.rmSync(zcodePluginTarget, { recursive: true, force: true });
          fs.cpSync(zcodeSrc, zcodePluginTarget, { recursive: true });
          pluginAttached = true;
        }
      } else {
        removeFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END);
        fs.rmSync(zcodePluginTarget, { recursive: true, force: true });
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
          "        toolCallTimeoutMs: 60000",
          "        failOnStartupError: false",
          HASH_FENCE_END,
        ].join("\n");
        upsertFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END, block);
      } else {
        removeFencedBlock(cfg, HASH_FENCE_START, HASH_FENCE_END);
      }
      return {
        agentId,
        action,
        ok: true,
        configPath: cfg,
        backupPath: bak,
        restartRequired: true,
        message: `DeepSeek Harness ${action === "connect" ? "connected" : "disconnected"} (restart DSH to reload cordis.patch.yml)`,
      };
    }

    case "gemini-cli": {
      const cfg = path.join(homeDir, ".gemini", "settings.json");
      const geminiMd = path.join(homeDir, ".gemini", "GEMINI.md");
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript);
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
      if (action === "connect") {
        mcp.memloom = {
          type: "local",
          command: [nodeBin, mcpScript],
          enabled: true,
        };
        upsertFencedBlock(agentsMd, MD_FENCE_START, MD_FENCE_END, SHARED_RULE_SNIPPET);
      } else {
        delete mcp.memloom;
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
        message: `OpenCode ${action === "connect" ? "connected" : "disconnected"} (${cfg})`,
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
          args: [mcpScript],
          agents: [],
        });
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
      const bak = patchStandardMcpServersJson(cfg, action, nodeBin, mcpScript);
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

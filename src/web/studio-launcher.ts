import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWriteJsonSync, getVaultPaths, resolveMemloomHome } from "../config.js";

export interface StudioSessionRecord {
  pid: number;
  port: number;
  url: string;
  authenticatedUrl: string;
  token: string;
  vaultHome: string;
  startedAt: string;
}

export interface HostUiContext {
  clientCapabilities?: Record<string, unknown>;
  clientInfo?: { name?: string; version?: string };
  workbenchResourceRead?: boolean;
}

export interface HostUiSupportResult {
  supportsEmbeddedUi: boolean;
  reason: "resource-read" | "mcp-apps-capability" | "known-embedded-host" | "browser-fallback";
  clientName: string;
}

export interface EnsureStudioOptions {
  vaultHome?: string;
  workspacePath?: string;
  port?: number;
  idleTimeoutMs?: number;
  tab?: string;
  openBrowser?: boolean;
  inProcess?: boolean;
  daemonScript?: string;
}

export interface EnsureStudioResult extends StudioSessionRecord {
  targetUrl: string;
  reused: boolean;
  browserOpened: boolean;
  mode: "browser";
  closeInProcess?: () => Promise<void>;
}

const VALID_TABS = new Set([
  "composition",
  "tiers",
  "spaces",
  "vault",
  "inspector",
  "skills",
  "timeline",
  "sync",
]);

const TAB_ALIASES: Record<string, string> = {
  graph: "spaces",
  domains: "spaces",
  inbox: "tiers",
  knowledge: "vault",
  market: "skills",
  agents: "sync",
};

/**
 * 规范化工作台 Tab 名称，兼容历史别名（graph/domains/inbox/knowledge 等）。
 */
export function normalizeStudioTab(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const clean = raw.trim().toLowerCase();
  if (VALID_TABS.has(clean)) return clean;
  return TAB_ALIASES[clean];
}

/**
 * 将宿主客户端名称、CLI 参数或环境变量归一化为标准 `sourceAgent` 标识。
 */
export function normalizeSourceAgent(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;
  if (/claude[-_\s]?code|^claude$/i.test(clean)) return "claude-code";
  if (/antigravity|\bagy\b/i.test(clean)) return "antigravity";
  if (/deepseek[-_\s]?harness|^dsh$|^dsh[-_\s]?(memloom|mcp|desktop|client)/i.test(clean)) {
    return "deepseek-harness";
  }
  if (/^orca$|orca[-_\s]?(plugin|worker|desktop|app)|stablyai\/orca/i.test(clean)) return "orca";
  if (/zcode|z\.ai/i.test(clean)) return "zcode";
  if (/codex/i.test(clean)) return "codex";
  if (/opencode/i.test(clean)) return "opencode";
  if (/magpie/i.test(clean)) return "magpie";
  if (/cursor/i.test(clean)) return "cursor";
  if (/gemini[-_\s]?cli/i.test(clean)) return "gemini-cli";
  if (/^trae(-cn)?$/i.test(clean)) return "trae";
  if (/codebuddy/i.test(clean)) return "codebuddy";
  if (/workbuddy/i.test(clean)) return "workbuddy";
  if (/^(memloom[-_\s]?)?(web[-_\s]?)?studio$/i.test(clean)) return "studio";
  return clean.replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || undefined;
}

/**
 * 根据 MCP 握手能力与客户端名称判断宿主是否支持内嵌 MCP Apps (`ui://`) 面板。
 */
export function detectHostUiSupport(ctx?: HostUiContext): HostUiSupportResult {
  const clientName = typeof ctx?.clientInfo?.name === "string" ? ctx.clientInfo.name.trim() : "";

  if (ctx?.workbenchResourceRead) {
    return {
      supportsEmbeddedUi: true,
      reason: "resource-read",
      clientName,
    };
  }

  const caps = ctx?.clientCapabilities;
  if (caps && typeof caps === "object") {
    const ext = caps.extensions && typeof caps.extensions === "object"
      ? (caps.extensions as Record<string, unknown>)
      : undefined;
    const exp = caps.experimental && typeof caps.experimental === "object"
      ? (caps.experimental as Record<string, unknown>)
      : undefined;
    if (ext?.["io.modelcontextprotocol/ui"] || exp?.["io.modelcontextprotocol/ui"] || (caps as Record<string, unknown>).ui) {
      return {
        supportsEmbeddedUi: true,
        reason: "mcp-apps-capability",
        clientName,
      };
    }
  }

  if (clientName && !/claude[-_\s]?code/i.test(clientName)) {
    if (/antigravity|\bagy\b|zcode|orca|claude[-_\s]?desktop|claude\.ai/i.test(clientName)) {
      return {
        supportsEmbeddedUi: true,
        reason: "known-embedded-host",
        clientName,
      };
    }
  }

  return {
    supportsEmbeddedUi: false,
    reason: "browser-fallback",
    clientName,
  };
}

/**
 * 获取当前记忆库对应的本地 Studio 会话记录文件路径（`studio-session.json`）。
 */
export function getStudioSessionPath(vaultHome: string): string {
  const paths = getVaultPaths(resolveMemloomHome(vaultHome));
  return path.join(paths.memloomStateDir, "studio-session.json");
}

/**
 * 读取已登记的本地 Web Studio 会话信息；格式无效时返回 `null`。
 */
export function readStudioSession(vaultHome: string): StudioSessionRecord | null {
  const filePath = getStudioSessionPath(vaultHome);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<StudioSessionRecord>;
    if (
      typeof raw.pid === "number" &&
      typeof raw.port === "number" &&
      typeof raw.url === "string" &&
      typeof raw.authenticatedUrl === "string" &&
      typeof raw.token === "string" &&
      typeof raw.vaultHome === "string"
    ) {
      return raw as StudioSessionRecord;
    }
  } catch {
    // ignore malformed session lock
  }
  return null;
}

/**
 * 以 `0600` 权限写入本地 Web Studio 会话记录，供多终端/多 Agent 复用单例端口。
 */
export function writeStudioSession(vaultHome: string, record: StudioSessionRecord): void {
  const filePath = getStudioSessionPath(vaultHome);
  atomicWriteJsonSync(filePath, record);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Windows NTFS ignores POSIX chmod bits
  }
}

/**
 * 安全清理本地 Studio 会话文件；若指定 `expectedPid`，仅在 PID 匹配时删除。
 */
export function clearStudioSession(vaultHome: string, expectedPid?: number): void {
  const filePath = getStudioSessionPath(vaultHome);
  if (!fs.existsSync(filePath)) return;
  try {
    if (typeof expectedPid === "number") {
      const current = readStudioSession(vaultHome);
      if (current && current.pid !== expectedPid) return;
    }
    fs.rmSync(filePath, { force: true });
  } catch {
    // ignore cleanup failures
  }
}

/**
 * 探测已记录的本地 Studio 实例是否仍在响应且归属同一个 `vaultHome`。
 */
export async function probeStudioSession(
  session: StudioSessionRecord,
  timeoutMs = 2500,
  options?: { requireLocalhostOrigins?: boolean },
): Promise<boolean> {
  if (!session.port || !session.token) return false;
  try {
    const res = await fetch(`http://127.0.0.1:${session.port}/api/health`, {
      method: "GET",
      headers: { "X-Memloom-Token": session.token },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      vaultHome?: string;
      allowLocalhostOrigins?: boolean;
    };
    if (!data?.ok) return false;
    if (options?.requireLocalhostOrigins && data.allowLocalhostOrigins !== true) {
      return false;
    }
    if (data.vaultHome && path.resolve(data.vaultHome) !== path.resolve(session.vaultHome)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 在用户默认浏览器中打开指定 URL；在测试、无头 SSH 或 `MEMLOOM_NO_BROWSER=1` 下安全跳过。
 */
export function openUrlInBrowser(url: string): boolean {
  if (process.env.MEMLOOM_NO_BROWSER === "1" || process.env.NODE_ENV === "test") {
    return false;
  }
  const isHeadlessLinuxSsh =
    process.platform === "linux" &&
    Boolean(process.env.SSH_CONNECTION) &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY;
  if (isHeadlessLinuxSsh) {
    return false;
  }

  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
    return true;
  } catch {
    return false;
  }
}

function resolveDaemonScript(): string | undefined {
  const selfFile = fileURLToPath(import.meta.url);
  const selfNorm = selfFile.replace(/\\/g, "/");
  if (selfNorm.endsWith("/memloom-mcp.mjs") && fs.existsSync(selfFile)) {
    return selfFile;
  }
  const arg1 = process.argv[1];
  if (arg1) {
    const argNorm = path.resolve(arg1).replace(/\\/g, "/");
    if ((argNorm.endsWith("/memloom-mcp.mjs") || argNorm.endsWith("/mcp/server.js")) && fs.existsSync(arg1)) {
      return path.resolve(arg1);
    }
  }
  const siblingServer = path.resolve(path.dirname(selfFile), "..", "mcp", "server.js");
  if (fs.existsSync(siblingServer)) {
    return siblingServer;
  }
  return undefined;
}

/**
 * 确保本机对应 `vaultHome` 有唯一且可用的 Web Studio 守护实例在运行：
 * 1) 优先复用已有健康的 `studio-session.json`；
 * 2) 否则优先拉起独立后台守护进程（避免 MCP 子进程退出后页面断连）；
 * 3) 若受限环境或 `inProcess=true`，则回退为当前进程内启动实例；
 * 4) 附带 `#tab` 锚点并按需拉起系统浏览器。
 */
export async function ensureStudioServer(options: EnsureStudioOptions = {}): Promise<EnsureStudioResult> {
  const vaultHome = resolveMemloomHome(options.vaultHome);
  const idleTimeoutMs = options.idleTimeoutMs ?? 30 * 60 * 1000;
  const normalizedTab = normalizeStudioTab(options.tab);

  let session = readStudioSession(vaultHome);
  let reused = false;
  let closeInProcess: (() => Promise<void>) | undefined;

  if (session && (await probeStudioSession(session))) {
    reused = true;
  } else {
    session = null;
    const daemonScript = options.daemonScript ?? resolveDaemonScript();
    if (!options.inProcess && daemonScript) {
      try {
        const daemonArgs = [
          daemonScript,
          "--studio-daemon",
          "--home",
          vaultHome,
          "--idle-ms",
          String(idleTimeoutMs),
        ];
        if (options.workspacePath) {
          daemonArgs.push("--workspace", options.workspacePath);
        }
        if (typeof options.port === "number" && options.port > 0) {
          daemonArgs.push("--port", String(options.port));
        }
        const child = spawn(process.execPath, daemonArgs, {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        child.unref();

        const deadline = Date.now() + 4500;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 100));
          const candidate = readStudioSession(vaultHome);
          if (candidate && (await probeStudioSession(candidate, 600))) {
            session = candidate;
            break;
          }
        }
      } catch {
        session = null;
      }
    }

    if (!session) {
      const { startStudioServer } = await import("./studio-server.js");
      const srv = await startStudioServer({
        port: options.port ?? 0,
        vaultHome,
        workspacePath: options.workspacePath,
        idleTimeoutMs,
        registerSession: true,
      });
      closeInProcess = () => srv.close();
      session = readStudioSession(vaultHome) ?? {
        pid: process.pid,
        port: srv.port,
        url: srv.url,
        authenticatedUrl: srv.authenticatedUrl,
        token: srv.token,
        vaultHome,
        startedAt: new Date().toISOString(),
      };
    }
  }

  const targetUrl = normalizedTab
    ? `${session.authenticatedUrl}#${encodeURIComponent(normalizedTab)}`
    : session.authenticatedUrl;
  const browserOpened = options.openBrowser === false ? false : openUrlInBrowser(targetUrl);

  return {
    ...session,
    targetUrl,
    reused,
    browserOpened,
    mode: "browser",
    ...(closeInProcess ? { closeInProcess } : {}),
  };
}

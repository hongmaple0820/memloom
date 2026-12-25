import { App } from "@modelcontextprotocol/ext-apps";
import { createTranslator, resolveLocale, type LocaleSetting, type ResolvedLocale } from "../../i18n.js";
import type { DashboardPayload, WriteGatePolicy } from "../../ui-helpers.js";

export type ThemeSetting = "auto" | "light" | "dark";
export const THEME_STORAGE_KEY = "memloom-theme";
const DASHBOARD_CACHE_KEY = "memloom-dashboard-swr-v1";
const DEPLOY_TARGETS_KEY = "memloom-skill-deploy-targets-v1";

export const DEFAULT_DEPLOY_TARGETS: Record<string, boolean> = {
  antigravity: true,
  agents: true,
  codex: false,
  claude: false,
  dsh: false,
};

export function loadSavedDeployTargets(): Record<string, boolean> {
  try {
    const raw = window.localStorage?.getItem(DEPLOY_TARGETS_KEY);
    if (!raw) return { ...DEFAULT_DEPLOY_TARGETS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") throw new Error("corrupt");
    return {
      antigravity: typeof parsed.antigravity === "boolean" ? parsed.antigravity : true,
      agents: typeof parsed.agents === "boolean" ? parsed.agents : true,
      codex: typeof parsed.codex === "boolean" ? parsed.codex : false,
      claude: typeof parsed.claude === "boolean" ? parsed.claude : false,
      dsh: typeof parsed.dsh === "boolean" ? parsed.dsh : false,
    };
  } catch {
    try {
      window.localStorage?.removeItem(DEPLOY_TARGETS_KEY);
    } catch {
      // ignore
    }
    return { ...DEFAULT_DEPLOY_TARGETS };
  }
}

export function saveDeployTargets(targets: Record<string, boolean>): void {
  try {
    window.localStorage?.setItem(DEPLOY_TARGETS_KEY, JSON.stringify(targets));
  } catch {
    // ignore storage errors
  }
}

export function loadCachedDashboard(): DashboardPayload | null {
  try {
    const raw = window.sessionStorage?.getItem(DASHBOARD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; payload?: DashboardPayload };
    if (!parsed?.payload?.status || !parsed?.payload?.tierStats) {
      window.sessionStorage?.removeItem(DASHBOARD_CACHE_KEY);
      return null;
    }
    // Use cached snapshot if newer than 30 minutes
    if (typeof parsed.ts === "number" && Date.now() - parsed.ts > 30 * 60 * 1000) {
      window.sessionStorage?.removeItem(DASHBOARD_CACHE_KEY);
      return null;
    }
    return parsed.payload;
  } catch {
    try {
      window.sessionStorage?.removeItem(DASHBOARD_CACHE_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function saveCachedDashboard(payload: DashboardPayload): void {
  try {
    const serialized = JSON.stringify({ ts: Date.now(), payload });
    // Avoid exceeding sessionStorage quotas on very large vaults
    if (serialized.length < 1_800_000) {
      window.sessionStorage?.setItem(DASHBOARD_CACHE_KEY, serialized);
    }
  } catch {
    // ignore quota errors
  }
}

const webStudioMeta = typeof document !== "undefined" ? document.querySelector('meta[name="memloom-web-studio"]') : null;
const webStudioToken =
  typeof document !== "undefined"
    ? document.querySelector('meta[name="memloom-studio-token"]')?.getAttribute("content") || ""
    : "";

export const isWebStudio = Boolean(webStudioMeta && webStudioToken);

const dshBridgeMeta =
  typeof document !== "undefined" ? document.querySelector('meta[name="memloom-dsh-bridge"]') : null;
const dshBridgeToken =
  typeof document !== "undefined"
    ? document.querySelector('meta[name="memloom-dsh-token"]')?.getAttribute("content") || ""
    : "";

export const isDshBridge = Boolean(dshBridgeMeta && dshBridgeToken);
export const isMagpiePage =
  typeof document !== "undefined" && Boolean(document.querySelector('meta[name="memloom-magpie-page"]'));
export const isOrcaPanel =
  typeof document !== "undefined" && Boolean(document.querySelector('meta[name="memloom-orca-panel"]'));
export const mcpApp = new App({ name: "Memloom Studio", version: "5.1.0" });

interface MagpieThemePayload {
  dark?: boolean;
  theme?: string;
  mode?: string;
  lang?: string;
}

interface MagpieBridgeApi {
  ready?: Promise<MagpieThemePayload | string>;
  theme?: MagpieThemePayload | string | null;
  service?: string;
  visible?: boolean;
  onTheme?: (cb: (theme: MagpieThemePayload | string) => void) => void;
  onVisibility?: (cb: (visible: boolean) => void) => void;
  options?: {
    get?: () => Promise<Record<string, unknown>>;
    set?: (next: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };
}

interface MagpieGlobalHost {
  magpie?: MagpieBridgeApi;
  MemloomMagpieStudio?: { apiBase?: string; token?: string; port?: number } | null;
  MemloomMagpieDashboard?: Record<string, unknown> | null;
}

export function detectMagpieTheme(input: unknown): "light" | "dark" | undefined {
  if (input === "light" || input === "dark") return input;
  if (input && typeof input === "object") {
    const obj = input as MagpieThemePayload;
    if (obj.theme === "light" || obj.theme === "dark") return obj.theme;
    if (obj.mode === "light" || obj.mode === "dark") return obj.mode;
    if (typeof obj.dark === "boolean") return obj.dark ? "dark" : "light";
  }
  return undefined;
}

export interface OrcaBridgeApi {
  plugin?: {
    request?: (method: string, payload?: Record<string, unknown>) => Promise<unknown>;
  };
  on?: (event: string, cb: (payload: unknown) => void) => (() => void) | void;
  theme?: MagpieThemePayload | string | null;
}

interface OrcaGlobalHost {
  orca?: OrcaBridgeApi;
}

export function detectOrcaTheme(input: unknown): "light" | "dark" | undefined {
  return detectMagpieTheme(input);
}

export function getMagpieServiceConfig(): { apiBase: string; token: string } {
  const g = globalThis as unknown as MagpieGlobalHost;
  const proxyBase = typeof g.magpie?.service === "string" ? g.magpie.service.trim() : "";
  const localBase = typeof g.MemloomMagpieStudio?.apiBase === "string" ? g.MemloomMagpieStudio.apiBase.trim() : "";
  const apiBase = (proxyBase || localBase).replace(/\/+$/, "");
  const token = typeof g.MemloomMagpieStudio?.token === "string" ? g.MemloomMagpieStudio.token.trim() : "";
  return { apiBase, token };
}

export function getMagpieInitialDashboard(): Record<string, unknown> | null {
  const g = globalThis as unknown as MagpieGlobalHost;
  return g.MemloomMagpieDashboard && typeof g.MemloomMagpieDashboard === "object"
    ? g.MemloomMagpieDashboard
    : null;
}

/**
 * Resolves a Studio API path relative to the current page URL so Magpie Web's
 * reverse-proxy prefix (`/_magpie/plugin/<token>/_magpie/service/`) is preserved.
 */
export function resolveStudioApiUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, "");
  if (typeof window !== "undefined" && window.location?.href) {
    try {
      return new URL(clean, window.location.href).href;
    } catch {
      // fall through to root-relative path
    }
  }
  return `/${clean}`;
}

function isSafeStudioTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, typeof window !== "undefined" ? window.location.href : "http://127.0.0.1/");
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (typeof window !== "undefined" && parsed.host === window.location.host) return true;
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * Returns the authenticated Studio URL for Magpie top-frame navigation (`location.replace`)
 * when the host page CSP (`connect-src 'none'`) blocks direct loopback fetch calls.
 * Prefers `magpie.service` (Magpie Web reverse proxy) over direct `127.0.0.1:<port>`.
 */
export function getMagpieAuthenticatedStudioUrl(
  tab?: string,
  opts?: { theme?: string; lang?: string },
): string | null {
  const g = globalThis as unknown as {
    magpie?: { service?: string };
    MemloomMagpieStudio?: { apiBase?: string; authenticatedUrl?: string; token?: string } | null;
  };
  const { apiBase, token } = getMagpieServiceConfig();
  const proxyService = typeof g.magpie?.service === "string" ? g.magpie.service.trim() : "";
  const prebuilt = typeof g.MemloomMagpieStudio?.authenticatedUrl === "string"
    ? g.MemloomMagpieStudio.authenticatedUrl.trim()
    : "";

  let baseHref = "";
  if (proxyService && token) {
    baseHref = proxyService.endsWith("/") ? proxyService : `${proxyService}/`;
  } else if (prebuilt) {
    baseHref = prebuilt;
  } else if (apiBase && token) {
    baseHref = apiBase.endsWith("/") ? apiBase : `${apiBase}/`;
  } else {
    return null;
  }

  try {
    const fallbackBase = typeof window !== "undefined" ? window.location.href : "http://127.0.0.1/";
    const target = new URL(baseHref, fallbackBase);
    if (token && !target.searchParams.has("token")) {
      target.searchParams.set("token", token);
    }
    target.searchParams.set("embed", "magpie");
    if (opts?.theme === "light" || opts?.theme === "dark") {
      target.searchParams.set("theme", opts.theme);
    }
    if (opts?.lang && opts.lang.trim()) {
      target.searchParams.set("lang", opts.lang.trim());
    }
    target.hash = tab ? `#${encodeURIComponent(tab)}` : "#tiers";
    const href = target.href;
    return isSafeStudioTarget(href) ? href : null;
  } catch {
    return null;
  }
}

let magpieConnectBlocked = false;
const magpieBlockedListeners = new Set<(blocked: boolean) => void>();
let magpieCspListenerBound = false;

function notifyMagpieConnectBlocked(): void {
  if (magpieConnectBlocked) return;
  magpieConnectBlocked = true;
  for (const cb of magpieBlockedListeners) cb(true);
}

/** Subscribes to Magpie `connect-src` CSP / loopback-fetch blockage signals. */
export function onMagpieConnectBlocked(cb: (blocked: boolean) => void): () => void {
  if (typeof window !== "undefined" && !magpieCspListenerBound) {
    magpieCspListenerBound = true;
    window.addEventListener("securitypolicyviolation", (ev) => {
      const dir = String((ev as SecurityPolicyViolationEvent).violatedDirective || "");
      if (dir.startsWith("connect-src") && getMagpieAuthenticatedStudioUrl()) {
        notifyMagpieConnectBlocked();
      }
    });
  }
  magpieBlockedListeners.add(cb);
  if (magpieConnectBlocked) cb(true);
  return () => {
    magpieBlockedListeners.delete(cb);
  };
}

export function isMagpieConnectBlocked(): boolean {
  return magpieConnectBlocked;
}

let liveReloadInFlight: Promise<void> | null = null;

export function reloadMagpieLiveScript(): Promise<void> {
  if (typeof document === "undefined" || !document.head) return Promise.resolve();
  if (liveReloadInFlight) return liveReloadInFlight;
  liveReloadInFlight = new Promise<void>((resolve) => {
    const s = document.createElement("script");
    s.src = `live.js?t=${Date.now()}`;
    const finish = () => {
      liveReloadInFlight = null;
      s.remove();
      resolve();
    };
    s.onload = finish;
    s.onerror = finish;
    document.head.appendChild(s);
  });
  return liveReloadInFlight;
}

export async function requestMagpieOpenBrowserStudio(tab?: string): Promise<boolean> {
  const g = globalThis as unknown as MagpieGlobalHost;
  const opts = g.magpie?.options;
  if (!opts || typeof opts.get !== "function" || typeof opts.set !== "function") {
    return false;
  }
  const prev = await opts.get();
  await opts.set({
    ...(prev || {}),
    openStudioRequest: { at: Date.now(), tab: tab || "tiers" },
  });
  return true;
}

interface PendingDshCall {
  resolve: (val: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: number;
}

const pendingDshCalls = new Map<string, PendingDshCall>();
let dshListenerBound = false;
let dshSeq = 0;

function ensureDshListener(): void {
  if (dshListenerBound || typeof window === "undefined") return;
  dshListenerBound = true;
  window.addEventListener("message", (ev: MessageEvent) => {
    const msg = ev.data as {
      type?: string;
      id?: string;
      ok?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
      error?: string;
    } | null;
    if (!msg || msg.type !== "memloom-dsh-rpc-res" || typeof msg.id !== "string") return;
    const pending = pendingDshCalls.get(msg.id);
    if (!pending) return;
    pendingDshCalls.delete(msg.id);
    window.clearTimeout(pending.timer);
    if (msg.ok === false) {
      pending.reject(new Error(msg.error || msg.content?.[0]?.text || "DSH Studio RPC failed"));
      return;
    }
    if (msg.structuredContent && typeof msg.structuredContent === "object") {
      pending.resolve(msg.structuredContent);
      return;
    }
    const firstText = msg.content?.find((c) => c.type === "text");
    if (firstText && typeof firstText.text === "string") {
      try {
        pending.resolve(JSON.parse(firstText.text) as Record<string, unknown>);
        return;
      } catch {
        pending.resolve({ text: firstText.text });
        return;
      }
    }
    pending.resolve({});
  });
}

export function getWebStudioToken(): string {
  return webStudioToken;
}

export function loadSavedTheme(): ThemeSetting {
  try {
    const v = window.localStorage?.getItem(THEME_STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "auto") return v;
  } catch {
    // ignore storage errors
  }
  return "auto";
}

export function saveThemeSetting(theme: ThemeSetting): void {
  try {
    window.localStorage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

async function invokeHttpTool(
  baseUrl: string,
  token: string,
  name: string,
  args: Record<string, unknown>,
  timeoutMs = 25000,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : 0;
  let resp: Response;
  const toolUrl = baseUrl ? `${baseUrl}/api/tool` : resolveStudioApiUrl("api/tool");
  try {
    resp = await fetch(toolUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Memloom-Token": token,
      },
      body: JSON.stringify({ name, arguments: args }),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    if (controller?.signal.aborted) {
      throw new Error(`Request timeout (${Math.round(timeoutMs / 1000)}s): ${name}`);
    }
    throw err;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
  const res = (await resp.json()) as {
    ok?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ type: string; text?: string }>;
    error?: string;
  };
  if (!resp.ok || res.ok === false) {
    const err = new Error(res.error || res.content?.[0]?.text || `Tool call failed: ${resp.status}`) as Error & {
      status?: number;
    };
    err.status = resp.status;
    throw err;
  }
  if (res.structuredContent && typeof res.structuredContent === "object") {
    return { status: resp.status, payload: res.structuredContent };
  }
  const firstText = res.content?.find((c) => c.type === "text");
  if (firstText && typeof firstText.text === "string") {
    try {
      return { status: resp.status, payload: JSON.parse(firstText.text) as Record<string, unknown> };
    } catch {
      return { status: resp.status, payload: { text: firstText.text } };
    }
  }
  return { status: resp.status, payload: {} };
}

export async function callServer(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (isWebStudio) {
    const { payload } = await invokeHttpTool("", webStudioToken, name, args);
    return payload;
  }

  if (isMagpiePage) {
    let { apiBase, token } = getMagpieServiceConfig();
    if (apiBase && token) {
      try {
        const { payload } = await invokeHttpTool(apiBase, token, name, args);
        return payload;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          await reloadMagpieLiveScript();
          ({ apiBase, token } = getMagpieServiceConfig());
          if (apiBase && token) {
            try {
              const { payload } = await invokeHttpTool(apiBase, token, name, args);
              return payload;
            } catch {
              // Fall through to live.js snapshot or error below
            }
          }
        } else if (status === undefined && typeof navigator !== "undefined" && navigator.onLine !== false) {
          // Wait a microtask for `securitypolicyviolation` (`connect-src 'none'`) before deciding fallback.
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }
    }
    if (name === "memloom_app_dashboard") {
      await reloadMagpieLiveScript();
      const cached = getMagpieInitialDashboard();
      if (cached) return cached;
    }
    throw new Error("Memloom Magpie companion service unreachable; reload page or open browser Studio");
  }

  if (isDshBridge) {
    ensureDshListener();
    const callId = `dsh-${Date.now()}-${++dshSeq}`;
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingDshCalls.delete(callId);
        reject(new Error(`DSH Studio tool timeout: ${name}`));
      }, 30000);
      pendingDshCalls.set(callId, { resolve, reject, timer });
      window.parent.postMessage(
        {
          type: "memloom-dsh-rpc",
          id: callId,
          token: dshBridgeToken,
          name,
          arguments: args,
        },
        "*",
      );
    });
  }

  if (isOrcaPanel) {
    const g = globalThis as unknown as OrcaGlobalHost;
    const reqFn = g.orca?.plugin?.request;
    if (typeof reqFn !== "function") {
      throw new Error("Orca plugin host bridge unavailable");
    }
    const raw = (await reqFn("memloom.tool", { name, arguments: args })) as {
      ok?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
      error?: string;
    } | null;
    if (!raw || raw.ok === false) {
      throw new Error(raw?.error || raw?.content?.[0]?.text || `Orca tool call failed: ${name}`);
    }
    if (raw.structuredContent && typeof raw.structuredContent === "object") {
      return raw.structuredContent;
    }
    const firstText = raw.content?.find((c) => c.type === "text");
    if (firstText && typeof firstText.text === "string") {
      try {
        return JSON.parse(firstText.text) as Record<string, unknown>;
      } catch {
        return { text: firstText.text };
      }
    }
    return {};
  }

  const res = await mcpApp.callServerTool({ name, arguments: args });
  if (res.structuredContent && typeof res.structuredContent === "object") {
    return res.structuredContent as Record<string, unknown>;
  }
  const firstText = res.content?.find((c) => c.type === "text");
  if (firstText && "text" in firstText && typeof firstText.text === "string") {
    try {
      return JSON.parse(firstText.text) as Record<string, unknown>;
    } catch {
      return { text: firstText.text };
    }
  }
  return {};
}

export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

export type TranslatorFn = (key: string, vars?: Record<string, string | number>) => string;

export function makeTranslator(setting: LocaleSetting, hostLocale?: string): {
  locale: ResolvedLocale;
  t: TranslatorFn;
} {
  const locale = resolveLocale(setting, hostLocale);
  return { locale, t: createTranslator(locale) };
}

export function tEnum(t: TranslatorFn, prefix: string, value: string): string {
  const key = `${prefix}${value}`;
  const out = t(key);
  return out === key ? value : out;
}

export function tPolicy(t: TranslatorFn, policy: WriteGatePolicy | string): string {
  switch (policy) {
    case "smart_gate":
      return t("policySmartGate");
    case "confirm_all":
      return t("policyConfirmAll");
    case "auto":
      return t("policyAuto");
    case "readonly":
      return t("policyReadonly");
    default:
      return String(policy);
  }
}

export function tAntiRotStatus(t: TranslatorFn, status: string): string {
  if (status === "missing") return t("badgeMissing");
  if (status === "drifted") return t("badgeDrifted");
  return t("badgeSuspectStale");
}

export function discoverWorkspacePaths(d: DashboardPayload | null): string[] {
  if (!d) return [];
  const set = new Set<string>();
  for (const sp of d.spaces ?? []) {
    if (sp.workspacePath && sp.workspacePath.trim()) {
      set.add(sp.workspacePath.trim());
    }
  }
  return Array.from(set).slice(0, 6);
}

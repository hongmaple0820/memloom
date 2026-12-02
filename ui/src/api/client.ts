import { App } from "@modelcontextprotocol/ext-apps";
import { createTranslator, resolveLocale, type LocaleSetting, type ResolvedLocale } from "../../i18n.js";
import type { DashboardPayload, WriteGatePolicy } from "../../ui-helpers.js";

export type ThemeSetting = "auto" | "light" | "dark";
export const THEME_STORAGE_KEY = "memloom-theme";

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
export const mcpApp = new App({ name: "Memloom Studio", version: "5.0.0" });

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

export async function callServer(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (isWebStudio) {
    const resp = await fetch("/api/tool", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Memloom-Token": webStudioToken,
      },
      body: JSON.stringify({ name, arguments: args }),
    });
    const res = (await resp.json()) as {
      ok?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
      error?: string;
    };
    if (!resp.ok || res.ok === false) {
      throw new Error(res.error || res.content?.[0]?.text || `Tool call failed: ${resp.status}`);
    }
    if (res.structuredContent && typeof res.structuredContent === "object") {
      return res.structuredContent;
    }
    const firstText = res.content?.find((c) => c.type === "text");
    if (firstText && typeof firstText.text === "string") {
      try {
        return JSON.parse(firstText.text) as Record<string, unknown>;
      } catch {
        return { text: firstText.text };
      }
    }
    return {};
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

/**
 * Memloom Studio adaptive boot splash controller — shared by every panel entry
 * (single-file workbench.html, Magpie page, Orca sidebar panel).
 *
 * Contract (Phase 3 Fluid Motion — Instant Launch):
 * - 常规启动采用 150ms 自适应阈值（BOOT_ADAPTIVE_THRESHOLD_MS = 150）：
 *   若首屏快照在 150ms 内就绪，零闪现直接跳过启动遮罩进入工作台；
 *   超过 150ms 仍未就绪才平滑展现启动遮罩，并在数据到达瞬间立即淡出交接；
 * - 显式重播（?boot=1 / ?splash=1）播放短节奏编排（BOOT_REPLAY_DURATION_MS = 1800ms）；
 * - Esc / 点击卡片外 / 跳过按钮随时可立即跳过，安全上限定时器防止异常卡死；
 * - 尊重 prefers-reduced-motion（减动效模式下瞬时收尾）。
 */

import { loadCachedDashboard } from "./api/client.js";

type BootLocale = "zh-CN" | "en";
type FinishReason = "ready" | "skip" | "timeout";

const BOOT_ID = "memloom-boot";
export const BOOT_ADAPTIVE_THRESHOLD_MS = 150;
export const BOOT_REPLAY_DURATION_MS = 1800;
const BOOT_SAFETY_TIMEOUT_MS = 4500;
const STATUS_INTERVAL_MS = 900;
const LEAVE_MS = 220;

const COPY: Record<
  BootLocale,
  { tagline: string; statuses: string[]; skip: string; hint: string; skipStatus: string; readyStatus: string }
> = {
  "zh-CN": {
    tagline: "分层认知与程序性记忆工作台",
    statuses: [
      "校验本地记忆库完整性…",
      "挂载分层记忆 L0–L3…",
      "同步记忆空间与索引…",
      "恢复技能与跨端连接…",
      "准备交互工作台…",
      "已就绪",
    ],
    skip: "跳过 · Esc",
    hint: "本地优先 · 零 SQLite 纯文件存储",
    skipStatus: "进入工作台…",
    readyStatus: "快照已水合，正在展开…",
  },
  en: {
    tagline: "Tiered cognitive & procedural memory workbench",
    statuses: [
      "Verifying vault integrity…",
      "Mounting L0–L3 tiers…",
      "Syncing spaces & index…",
      "Restoring skills & agents…",
      "Preparing workspace…",
      "Ready",
    ],
    skip: "Skip · Esc",
    hint: "Local-first · zero-SQLite file store",
    skipStatus: "Entering workbench…",
    readyStatus: "Snapshot hydrated, revealing…",
  },
};

const FALLBACK_HTML = `
  <div class="ml-boot-card">
    <div class="ml-boot-titles">
      <p class="ml-boot-brand">Memloom <span class="ml-boot-ver">Studio</span></p>
      <p class="ml-boot-tag" data-ml-boot="tagline"></p>
    </div>
    <div class="ml-boot-progress">
      <div class="ml-boot-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="ml-boot-progress">
        <i class="ml-boot-bar-fill" id="ml-boot-fill"></i>
      </div>
      <div class="ml-boot-meta">
        <span class="ml-boot-status" id="ml-boot-status" data-ml-boot="status"></span>
        <span class="ml-boot-pct" id="ml-boot-pct">0%</span>
      </div>
    </div>
    <div class="ml-boot-foot">
      <span class="ml-boot-hint" data-ml-boot="hint"></span>
      <button id="ml-boot-skip" type="button" class="ml-boot-skip" data-ml-boot="skip"></button>
    </div>
  </div>`;

interface BootState {
  started: boolean;
  shown: boolean;
  replay: boolean;
  ready: boolean;
  finished: boolean;
  startedAt: number;
  shownAt: number;
  statusIndex: number;
  locale: BootLocale;
}

const state: BootState = {
  started: false,
  shown: false,
  replay: false,
  ready: false,
  finished: false,
  startedAt: 0,
  shownAt: 0,
  statusIndex: 0,
  locale: "zh-CN",
};

let root: HTMLElement | null = null;
let rafId = 0;
let thresholdTimer = 0;
let statusTimer = 0;
let maxTimer = 0;
let leaveTimer = 0;
let keyHandler: ((event: KeyboardEvent) => void) | null = null;

function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

export function isExplicitBootReplay(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const explicit = params.get("boot") ?? params.get("splash");
    return explicit === "1" || explicit === "true";
  } catch {
    return false;
  }
}

function readLocale(): BootLocale {
  try {
    const loc = loadCachedDashboard()?.settings?.locale;
    if (loc === "zh-CN") return "zh-CN";
    if (loc === "en") return "en";
  } catch {
    // ignore cache/parse failures — fall through to heuristics
  }
  const lang = (document.documentElement.lang || "").toLowerCase();
  if (lang.startsWith("en")) return "en";
  if (lang.startsWith("zh")) return "zh-CN";
  const nav = (navigator.language || "").toLowerCase();
  return nav.startsWith("en") ? "en" : "zh-CN";
}

function ensureRoot(): HTMLElement | null {
  let el = document.getElementById(BOOT_ID);
  if (!el) {
    if (!document.body) return null;
    el = document.createElement("div");
    el.id = BOOT_ID;
    el.className = "ml-boot";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-busy", "true");
    el.innerHTML = FALLBACK_HTML;
    document.body.insertBefore(el, document.body.firstChild);
  }
  return el;
}

function setText(key: string, value: string): void {
  const el = root ? root.querySelector<HTMLElement>(`[data-ml-boot="${key}"]`) : null;
  if (el) el.textContent = value;
}

function setStatus(text: string): void {
  const el = document.getElementById("ml-boot-status");
  if (!el) return;
  el.classList.remove("is-swap");
  void el.offsetWidth; // restart the entry animation
  el.textContent = text;
  el.classList.add("is-swap");
}

function setProgress(pct: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const fill = document.getElementById("ml-boot-fill");
  const pctEl = document.getElementById("ml-boot-pct");
  const bar = document.getElementById("ml-boot-progress");
  if (fill) fill.style.width = `${clamped}%`;
  if (pctEl) pctEl.textContent = `${clamped}%`;
  if (bar) bar.setAttribute("aria-valuenow", String(clamped));
}

function applyCopy(locale: BootLocale): void {
  const copy = COPY[locale];
  setText("tagline", copy.tagline);
  setStatus(copy.statuses[0]);
  setText("skip", copy.skip);
  setText("hint", copy.hint);
  const skip = document.getElementById("ml-boot-skip");
  if (skip) skip.setAttribute("aria-label", locale === "en" ? "Skip boot animation" : "跳过开机动画");
}

function teardown(): void {
  window.cancelAnimationFrame(rafId);
  window.clearTimeout(thresholdTimer);
  window.clearInterval(statusTimer);
  window.clearTimeout(maxTimer);
  window.clearTimeout(leaveTimer);
  if (keyHandler) {
    window.removeEventListener("keydown", keyHandler);
    keyHandler = null;
  }
}

function finish(reason: FinishReason, immediate = false): void {
  if (state.finished) return;
  state.finished = true;
  state.ready = true;
  teardown();

  const el = root;
  document.documentElement.removeAttribute("data-memloom-booting");
  if (!el) return;

  if (immediate || !state.shown || prefersReducedMotion()) {
    el.setAttribute("aria-busy", "false");
    el.setAttribute("aria-hidden", "true");
    el.remove();
    root = null;
    return;
  }

  const copy = COPY[state.locale];
  setStatus(reason === "skip" ? copy.skipStatus : copy.statuses[copy.statuses.length - 1]);
  setProgress(100);

  el.classList.remove("is-visible");
  el.classList.add("is-leaving");
  el.setAttribute("aria-busy", "false");
  el.setAttribute("aria-hidden", "true");

  const remove = () => {
    window.clearTimeout(leaveTimer);
    el.remove();
    root = null;
  };
  leaveTimer = window.setTimeout(remove, LEAVE_MS + 40);
}

function rotateStatus(): void {
  if (state.finished) return;
  const statuses = COPY[state.locale].statuses;
  state.statusIndex = (state.statusIndex + 1) % statuses.length;
  setStatus(statuses[state.statusIndex]);
}

function bindSkip(): void {
  const el = root;
  if (!el) return;
  const skipBtn = document.getElementById("ml-boot-skip");
  if (skipBtn) {
    skipBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      finish("skip");
    });
  }
  el.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || !target.closest(".ml-boot-card")) finish("skip");
  });
  keyHandler = (event: KeyboardEvent) => {
    if (event.key === "Escape") finish("skip");
  };
  window.addEventListener("keydown", keyHandler, { passive: true });
}

function revealSplash(): void {
  if (state.finished || state.shown || !root) return;
  if (!state.replay && state.ready) {
    finish("ready", true);
    return;
  }

  state.shown = true;
  state.shownAt = performance.now();
  document.documentElement.setAttribute("data-memloom-booting", "1");
  root.classList.remove("is-leaving");
  root.classList.add("is-visible");
  root.removeAttribute("aria-hidden");
  root.setAttribute("aria-busy", "true");

  applyCopy(state.locale);
  bindSkip();
  setProgress(8);

  const targetMs = state.replay ? BOOT_REPLAY_DURATION_MS : 1200;
  const safetyMs = state.replay ? BOOT_REPLAY_DURATION_MS + 120 : BOOT_SAFETY_TIMEOUT_MS;

  const tick = () => {
    if (state.finished) return;
    const elapsed = performance.now() - state.shownAt;
    if (state.replay && elapsed >= BOOT_REPLAY_DURATION_MS) {
      finish("ready");
      return;
    }
    if (!state.replay && state.ready) {
      finish("ready");
      return;
    }
    const ratio = Math.min(1, elapsed / Math.max(200, targetMs));
    setProgress(92 * (1 - Math.pow(1 - ratio, 2.2)));
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  statusTimer = window.setInterval(rotateStatus, STATUS_INTERVAL_MS);
  // Safety net: some hosts throttle rAF while hidden — still hand off to skeleton/content.
  maxTimer = window.setTimeout(() => {
    if (!state.finished) finish("timeout");
  }, safetyMs);
}

function start(locale: BootLocale): void {
  state.locale = locale;
  state.startedAt = performance.now();
  state.replay = isExplicitBootReplay();
  root = ensureRoot();
  if (!root) return;

  root.dataset.mode = state.replay ? "replay" : "adaptive";
  root.dataset.thresholdMs = String(BOOT_ADAPTIVE_THRESHOLD_MS);

  if (state.replay) {
    revealSplash();
    return;
  }

  if (state.ready) {
    finish("ready", true);
    return;
  }

  // Adaptive Instant Launch: keep splash unrevealed during the first 150ms.
  // Fast / cached snapshots dismiss it before a single frame ever paints.
  thresholdTimer = window.setTimeout(() => {
    if (state.finished) return;
    if (state.ready) {
      finish("ready", true);
      return;
    }
    revealSplash();
  }, BOOT_ADAPTIVE_THRESHOLD_MS);
}

/** 首次进入时调用；幂等，重复调用无副作用。 */
export function initBootLoader(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (state.started) return;
  state.started = true;
  const locale = readLocale();
  if (!document.body) {
    document.addEventListener("DOMContentLoaded", () => start(locale), { once: true });
    return;
  }
  start(locale);
}

/** App 首次拿到 dashboard 数据后调用：自适应模式下立即无等待交接；显式重播则提示已水合等待短编排收尾。 */
export function markAppReady(): void {
  const firstReady = !state.ready;
  state.ready = true;
  if (!state.started || state.finished) return;

  if (!state.replay) {
    finish("ready", !state.shown);
    return;
  }
  if (state.shown && performance.now() - state.shownAt >= BOOT_REPLAY_DURATION_MS) {
    finish("ready");
    return;
  }
  if (firstReady && state.shown) setStatus(COPY[state.locale].readyStatus);
}

export function isBootActive(): boolean {
  return state.started && !state.finished;
}

/**
 * Memloom Studio boot splash controller — shared by every panel entry
 * (single-file workbench.html, Magpie page, Orca sidebar panel).
 *
 * Contract:
 * - 开机动画最少展示 MIN_VISIBLE_MS（默认 5000ms），并始终可跳过；
 * - 进度条渐进 + 状态文案轮播，满 5 秒无条件淡出交给骨架屏，绝不因数据未就绪把面板卡死；
 * - Esc / 点击卡片外 / 跳过按钮均可立即跳过；
 * - 尊重 prefers-reduced-motion（无动画时瞬时收尾）；
 * - 标记缺失（旧缓存 HTML）时自动补建最小 splash，保持向后兼容。
 */

import { loadCachedDashboard } from "./api/client.js";

type BootLocale = "zh-CN" | "en";
type FinishReason = "ready" | "skip" | "timeout";

const BOOT_ID = "memloom-boot";
const MIN_VISIBLE_MS = 5000;
const STATUS_INTERVAL_MS = 1150;
const LEAVE_MS = 620;

const COPY: Record<BootLocale, { tagline: string; statuses: string[]; skip: string; hint: string; skipStatus: string; readyStatus: string }> = {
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
  ready: boolean;
  finished: boolean;
  startedAt: number;
  statusIndex: number;
  locale: BootLocale;
}

const state: BootState = {
  started: false,
  ready: false,
  finished: false,
  startedAt: 0,
  statusIndex: 0,
  locale: "zh-CN",
};

let root: HTMLElement | null = null;
let rafId = 0;
let statusTimer = 0;
let maxTimer = 0;
let leaveTimer = 0;

function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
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
  window.clearInterval(statusTimer);
  window.clearTimeout(maxTimer);
  window.clearTimeout(leaveTimer);
}

function finish(reason: FinishReason): void {
  if (!root || state.finished) return;
  state.finished = true;
  state.ready = true;
  teardown();

  const copy = COPY[state.locale];
  setStatus(reason === "skip" ? copy.skipStatus : copy.statuses[copy.statuses.length - 1]);
  setProgress(100);

  const el = root;
  el.classList.add("is-leaving");
  el.setAttribute("aria-busy", "false");
  el.setAttribute("aria-hidden", "true");
  document.documentElement.removeAttribute("data-memloom-booting");

  const remove = () => {
    window.clearTimeout(leaveTimer);
    el.remove();
    root = null;
  };
  if (prefersReducedMotion()) remove();
  else leaveTimer = window.setTimeout(remove, LEAVE_MS + 80);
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
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") finish("skip");
    },
    { passive: true },
  );
}

function start(locale: BootLocale): void {
  state.locale = locale;
  state.startedAt = performance.now();
  root = ensureRoot();
  if (!root) return;

  document.documentElement.setAttribute("data-memloom-booting", "1");
  root.classList.remove("is-leaving");
  root.removeAttribute("aria-hidden");
  root.setAttribute("aria-busy", "true");

  applyCopy(locale);
  bindSkip();
  setProgress(4);

  const tick = () => {
    if (state.finished) return;
    const elapsed = performance.now() - state.startedAt;
    // Always hand off to the skeleton/content after the 5s minimum; the
    // skeleton (not a frozen splash) covers any still-pending first snapshot.
    if (elapsed >= MIN_VISIBLE_MS) {
      finish("ready");
      return;
    }
    const ratio = Math.min(1, elapsed / MIN_VISIBLE_MS);
    setProgress(92 * (1 - Math.pow(1 - ratio, 2.2)));
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  statusTimer = window.setInterval(rotateStatus, STATUS_INTERVAL_MS);
  // Safety net: some hosts throttle rAF while hidden — still finish on time.
  maxTimer = window.setTimeout(() => {
    if (!state.finished) finish("timeout");
  }, MIN_VISIBLE_MS + 80);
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

/** App 首次拿到 dashboard 数据后调用：满 5 秒即淡出，未满则提示已水合等待收尾。 */
export function markAppReady(): void {
  const firstReady = !state.ready;
  state.ready = true;
  if (!state.started || state.finished) return;
  if (performance.now() - state.startedAt >= MIN_VISIBLE_MS) {
    finish("ready");
    return;
  }
  if (firstReady) setStatus(COPY[state.locale].readyStatus);
}

export function isBootActive(): boolean {
  return state.started && !state.finished;
}

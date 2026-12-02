import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MemloomEngine } from "../index.js";
import { atomicWriteFileSync, atomicWriteJsonSync, resolveMemloomHome } from "../config.js";
import { ensureStudioServer } from "../web/studio-launcher.js";

export interface MagpieLiveSnapshot {
  generatedAt: string;
  version: string;
  vaultHome: string;
  tierStats: {
    l0Count: number;
    l1Count: number;
    l2Count: number;
    pendingInbox: number;
    openTasks: number;
    activeDocs: number;
    antiRotAlerts: number;
  };
  spaces: Array<{
    id: string;
    name: string;
    kind: string;
    recallEnabled: boolean;
    totalFacts: number;
  }>;
  recentFacts: Array<{
    id: string;
    tier: string;
    kind: string;
    spaceId: string;
    content: string;
    updatedAt: string;
  }>;
  agents: Array<{
    id: string;
    name: string;
    connected: boolean;
    uiMode: string;
    hooksConnected: boolean;
  }>;
}

export interface MagpieOpenStudioRequest {
  at?: number;
  tab?: string;
}

/**
 * 采集精简后的 Memloom 状态快照，写入 Magpie Page 本地 `live.js` 供无网络页面轮询展示。
 */
export function buildMagpieLiveSnapshot(vaultHome?: string): MagpieLiveSnapshot {
  const engine = new MemloomEngine(vaultHome);
  try {
    const spaces = engine.spaces.listWithStats().map((sp) => ({
      id: sp.id,
      name: sp.name,
      kind: sp.kind,
      recallEnabled: sp.recallEnabled,
      totalFacts: sp.stats.l0Facts + sp.stats.l1Facts + sp.stats.l2Facts,
    }));
    const allFacts = engine.runtime.list();
    const l0Count = allFacts.filter((f) => f.tier === "L0").length;
    const l1Count = allFacts.filter((f) => f.tier === "L1").length;
    const l2Count = allFacts.filter((f) => f.tier === "L2").length;
    const recentFacts = allFacts
      .slice()
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
      .slice(0, 10)
      .map((f) => ({
        id: f.id,
        tier: f.tier,
        kind: f.kind,
        spaceId: f.spaceId || f.domain || "",
        content: f.content.slice(0, 220),
        updatedAt: f.updatedAt,
      }));
    const inbox = engine.inbox.list({ status: "pending", limit: 200 });
    const tasks = engine.tasks.list().filter((t) => t.status !== "done");
    const docs = engine.docs.list({ status: "active" });
    const alerts = engine.antiRot.listAlerts();
    const doctor = engine.doctorAgents();

    return {
      generatedAt: new Date().toISOString(),
      version: "5.0.0",
      vaultHome: engine.paths.home,
      tierStats: {
        l0Count,
        l1Count,
        l2Count,
        pendingInbox: inbox.length,
        openTasks: tasks.length,
        activeDocs: docs.length,
        antiRotAlerts: alerts.length,
      },
      spaces: spaces.slice(0, 12),
      recentFacts,
      agents: doctor.map((d) => ({
        id: d.agentId,
        name: d.name,
        connected: d.connected,
        uiMode: d.uiMode,
        hooksConnected: d.hooksConnected,
      })),
    };
  } finally {
    engine.queue.stop();
  }
}

/**
 * 原子写入 `page/live.js`，保证 Magpie Page 通过 `<script src="live.js">` 无闪烁热读取。
 */
export function writeMagpieLiveFile(pageDir: string, snapshot: MagpieLiveSnapshot): string {
  fs.mkdirSync(pageDir, { recursive: true });
  const target = path.join(pageDir, "live.js");
  atomicWriteFileSync(target, `globalThis.MemloomMagpieLive = ${JSON.stringify(snapshot)};\n`);
  return target;
}

/**
 * 校验并执行来自 `magpie.options.set({ openStudioRequest })` 的唤醒请求，防重放、防过期误触发。
 */
export async function processOpenStudioRequest(
  req: MagpieOpenStudioRequest | undefined,
  options: {
    lastHandledAt: number;
    nowMs?: number;
    vaultHome?: string;
    openBrowser?: boolean;
    inProcess?: boolean;
  },
): Promise<{
  handled: boolean;
  handledAt: number;
  targetUrl?: string;
  pid?: number;
  closeInProcess?: () => Promise<void>;
}> {
  if (!req || typeof req !== "object") {
    return { handled: false, handledAt: options.lastHandledAt };
  }
  const at = Number(req.at || 0);
  const nowMs = options.nowMs ?? Date.now();
  if (!Number.isFinite(at) || at <= 0) {
    return { handled: false, handledAt: options.lastHandledAt };
  }
  if (at <= options.lastHandledAt || nowMs - at > 15_000 || at - nowMs > 5_000) {
    return { handled: false, handledAt: Math.max(options.lastHandledAt, at) };
  }

  const studio = await ensureStudioServer({
    vaultHome: options.vaultHome,
    tab: typeof req.tab === "string" ? req.tab : undefined,
    openBrowser: options.openBrowser !== false,
    inProcess: options.inProcess,
  });

  return {
    handled: true,
    handledAt: at,
    targetUrl: studio.targetUrl,
    pid: studio.pid,
    ...(studio.closeInProcess ? { closeInProcess: studio.closeInProcess } : {}),
  };
}

function readPluginOptions(here: string): { vaultHome?: string; openStudioRequest?: MagpieOpenStudioRequest } {
  const candidates = [
    path.join(os.homedir(), ".config", "magpie", "plugins.json"),
    path.join(os.homedir(), ".config", "magpie", "plugins.yml"),
  ];
  const pkgPath = path.join(here, "package.json");
  let ownName = "magpie-memloom";
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { name?: string };
    if (pkg.name) ownName = pkg.name;
  } catch {
    // ignore
  }
  for (const cfgPath of candidates) {
    if (!cfgPath.endsWith(".json") || !fs.existsSync(cfgPath)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as
        | Array<{ id?: string; name?: string; package?: string; options?: Record<string, unknown> }>
        | { plugins?: Array<{ id?: string; name?: string; package?: string; options?: Record<string, unknown> }> };
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.plugins) ? raw.plugins : [];
      const me = list.find((item) => item && (item.name === ownName || item.package === ownName || item.id === "memloom-page"));
      if (me?.options && typeof me.options === "object") {
        return {
          vaultHome: typeof me.options.vaultHome === "string" && me.options.vaultHome ? me.options.vaultHome : undefined,
          openStudioRequest: me.options.openStudioRequest as MagpieOpenStudioRequest | undefined,
        };
      }
    } catch {
      // ignore malformed host config
    }
  }
  return {};
}

/**
 * 启动 Magpie Host 后台轻量同步循环：定期刷新 `page/live.js` 并响应页面唤醒完整 Studio 的请求。
 */
export function startMagpieHostLoop(options?: {
  pageDir?: string;
  vaultHome?: string;
  intervalMs?: number;
}): { stop(): void } {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pageDir = options?.pageDir ?? path.join(__dirname, "page");
  const vaultHome = options?.vaultHome;
  const intervalMs = options?.intervalMs ?? 3000;
  let lastJson = "";
  let lastHandledAt = 0;

  const engine = new MemloomEngine(vaultHome);
  const cacheFile = path.join(resolveMemloomHome(vaultHome), ".memloom", "magpie-last-open.json");
  engine.queue.stop();
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile, "utf8")) as { at?: number };
    if (typeof parsed.at === "number") lastHandledAt = parsed.at;
  } catch {
    // no prior open cache
  }

  const tick = async () => {
    try {
      const opts = readPluginOptions(__dirname);
      const effectiveHome = opts.vaultHome || vaultHome;
      const snap = buildMagpieLiveSnapshot(effectiveHome);
      const bodyKey = JSON.stringify({ ...snap, generatedAt: "" });
      if (bodyKey !== lastJson) {
        lastJson = bodyKey;
        writeMagpieLiveFile(pageDir, snap);
      }
      const openRes = await processOpenStudioRequest(opts.openStudioRequest, {
        lastHandledAt,
        vaultHome: effectiveHome,
        openBrowser: true,
      });
      if (openRes.handledAt > lastHandledAt) {
        lastHandledAt = openRes.handledAt;
        atomicWriteJsonSync(cacheFile, { at: lastHandledAt });
      }
    } catch {
      // keep background host loop resilient
    }
  };

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref?.();

  return {
    stop() {
      clearInterval(timer);
    },
  };
}

const selfPath = fileURLToPath(import.meta.url).replace(/\\/g, "/");
if (selfPath.endsWith("/memloom.hooks.mjs") && process.env.MEMLOOM_MAGPIE_NO_AUTOSTART !== "1") {
  startMagpieHostLoop();
}

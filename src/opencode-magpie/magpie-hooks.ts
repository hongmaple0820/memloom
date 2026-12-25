import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MemloomEngine } from "../index.js";
import { atomicWriteFileSync, atomicWriteJsonSync, getVaultPaths, resolveMemloomHome } from "../config.js";
import { buildDashboardPayload } from "../mcp/dispatcher.js";
import { resolveCurrentVersion } from "../system/version-info.js";
import { ensureStudioServer, probeStudioSession, readStudioSession } from "../web/studio-launcher.js";
import { startStudioServer, type RunningStudioServer } from "../web/studio-server.js";

export const DEFAULT_MAGPIE_STUDIO_PORT = 19621;

export interface MagpieStudioRuntimeMeta {
  apiBase: string;
  authenticatedUrl?: string;
  token: string;
  port: number;
  version: string;
  vaultHome: string;
  generatedAt: string;
}

export interface MagpieLiveSnapshot {
  generatedAt: string;
  version: string;
  vaultHome: string;
  strategyMode: string;
  writePolicy: string;
  tierWatermarks: {
    l0UsedBytes: number;
    l0BudgetBytes: number;
    l0Count: number;
    l1UsedBytes: number;
    l1BudgetBytes: number;
    l1Count: number;
    l2UsedBytes: number;
    l2BudgetBytes: number;
    l2NoteCount: number;
    l2FactCount: number;
    l3Count: number;
    l3Bytes: number;
  };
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
    activeDocs: number;
    l0Facts: number;
    l1Facts: number;
    l2Facts: number;
  }>;
  recentFacts: Array<{
    id: string;
    tier: string;
    kind: string;
    spaceId: string;
    content: string;
    pinned: boolean;
    anchors: string[];
    sizeBytes: number;
    updatedAt: string;
  }>;
  recentDocs: Array<{
    id: string;
    title: string;
    spaceId: string;
    sizeBytes: number;
    tags: string[];
    updatedAt: string;
  }>;
  pendingInboxItems: Array<{
    id: string;
    kind: string;
    title: string;
    content: string;
    domain: string;
    createdAt: string;
  }>;
  openTaskItems: Array<{
    id: string;
    title: string;
    project: string;
    priority: string;
    status: string;
    nextStep?: string;
  }>;
  skills: {
    total: number;
    enabled: number;
    byEcosystem: Record<string, number>;
    items: Array<{
      id: string;
      slug: string;
      name: string;
      description: string;
      ecosystem: string;
      enabled: boolean;
      isSymlink: boolean;
    }>;
  };
  agents: Array<{
    id: string;
    name: string;
    connected: boolean;
    detected: boolean;
    uiMode: string;
    hooksConnected: boolean;
    configPath: string;
  }>;
}

export interface MagpieOpenStudioRequest {
  at?: number;
  tab?: string;
}

function collectSkillsSnapshot(engine: MemloomEngine): MagpieLiveSnapshot["skills"] {
  const allSkills = engine.skills.listSkills();
  const byEcosystem: Record<string, number> = {};
  for (const sk of allSkills) {
    byEcosystem[sk.ecosystem] = (byEcosystem[sk.ecosystem] || 0) + 1;
  }
  return {
    total: allSkills.length,
    enabled: allSkills.filter((s) => s.enabled).length,
    byEcosystem,
    items: allSkills.slice(0, 24).map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      description: s.description.slice(0, 160),
      ecosystem: s.ecosystem,
      enabled: s.enabled,
      isSymlink: s.isSymlink,
    })),
  };
}

/**
 * Lightweight mtime+size digest over vault index files so idle Magpie ticks skip engine construction (<1ms).
 */
export function computeVaultStateDigest(vaultHome?: string): string {
  const paths = getVaultPaths(vaultHome);
  const targets = [
    paths.runtimeJsonPath,
    paths.documentsIndexPath,
    paths.tasksJsonPath,
    paths.settingsPath,
    paths.turnAuditPath,
    paths.spacesRegistryPath,
    paths.sessionsIndexPath,
    paths.memloomStateDir,
    path.join(paths.recordsDir, "inbox"),
  ];
  return targets
    .map((p) => {
      try {
        const st = fs.statSync(p);
        return `${st.mtimeMs}:${st.size}`;
      } catch {
        return "0";
      }
    })
    .join("|");
}

function collectMagpieSnapshotFromEngine(engine: MemloomEngine): MagpieLiveSnapshot {
  const settings = engine.settings.get();
  const wm = engine.compiler.getTierStats();
  const spaces = engine.spaces.listWithStats().map((sp) => ({
    id: sp.id,
    name: sp.name,
    kind: sp.kind,
    recallEnabled: sp.recallEnabled,
    totalFacts: sp.stats.l0Facts + sp.stats.l1Facts + sp.stats.l2Facts,
    activeDocs: sp.stats.l2Notes,
    l0Facts: sp.stats.l0Facts,
    l1Facts: sp.stats.l1Facts,
    l2Facts: sp.stats.l2Facts,
  }));
  const allFacts = engine.runtime.list();
  const recentFacts = allFacts
    .slice()
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
    .slice(0, 20)
    .map((f) => ({
      id: f.id,
      tier: f.tier,
      kind: f.kind,
      spaceId: f.spaceId || f.domain || "",
      content: f.content.slice(0, 260),
      pinned: Boolean(f.pinned),
      anchors: Array.isArray(f.anchors) ? f.anchors.slice(0, 6) : [],
      sizeBytes: Buffer.byteLength(f.content, "utf8"),
      updatedAt: f.updatedAt,
    }));
  const inbox = engine.inbox.list({ status: "pending", limit: 200 });
  const tasks = engine.tasks.list().filter((t) => t.status !== "done" && t.status !== "cancelled");
  const docs = engine.docs.list({ status: "active" });
  const alerts = engine.antiRot.listAlerts();
  const doctor = engine.doctorAgents();
  const detectedMap = new Map(engine.detectAgents().map((a) => [a.id, a.detected]));

  return {
    generatedAt: new Date().toISOString(),
    version: resolveCurrentVersion(),
    vaultHome: engine.paths.home,
    strategyMode: settings.mainStrategy || "three-tier",
    writePolicy: settings.writePolicy || "smart",
    tierWatermarks: {
      l0UsedBytes: wm.l0UsedBytes,
      l0BudgetBytes: wm.l0BudgetBytes,
      l0Count: wm.l0Count,
      l1UsedBytes: wm.l1UsedBytes,
      l1BudgetBytes: wm.l1BudgetBytes,
      l1Count: wm.l1Count,
      l2UsedBytes: wm.l2UsedBytes,
      l2BudgetBytes: wm.l2BudgetBytes,
      l2NoteCount: wm.l2NoteCount,
      l2FactCount: wm.l2FactCount,
      l3Count: wm.l3Count,
      l3Bytes: wm.l3Bytes,
    },
    tierStats: {
      l0Count: allFacts.filter((f) => f.tier === "L0").length,
      l1Count: allFacts.filter((f) => f.tier === "L1").length,
      l2Count: allFacts.filter((f) => f.tier === "L2").length,
      pendingInbox: inbox.length,
      openTasks: tasks.length,
      activeDocs: docs.length,
      antiRotAlerts: alerts.length,
    },
    spaces: spaces.slice(0, 16),
    recentFacts,
    recentDocs: docs
      .slice()
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
      .slice(0, 12)
      .map((d) => ({
        id: d.id,
        title: d.title,
        spaceId: d.spaceId || d.project || "",
        sizeBytes: d.sizeBytes,
        tags: d.tags.slice(0, 5),
        updatedAt: d.updatedAt,
      })),
    pendingInboxItems: inbox.slice(0, 12).map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      content: item.content.slice(0, 180),
      domain: item.domain,
      createdAt: item.createdAt,
    })),
    openTaskItems: tasks.slice(0, 12).map((tk) => ({
      id: tk.id,
      title: tk.title,
      project: tk.project,
      priority: tk.priority,
      status: tk.status,
      nextStep: tk.nextStep,
    })),
    skills: collectSkillsSnapshot(engine),
    agents: doctor.map((d) => ({
      id: d.agentId,
      name: d.name,
      connected: d.connected,
      detected: Boolean(detectedMap.get(d.agentId)),
      uiMode: d.uiMode,
      hooksConnected: d.hooksConnected,
      configPath: d.configPath,
    })),
  };
}

/**
 * Single-engine bundle builder so background refresh constructs only one MemloomEngine per vault change.
 */
function buildMagpieBundle(vaultHome?: string): {
  snapshot: MagpieLiveSnapshot;
  dashboard: Record<string, unknown>;
} {
  const engine = new MemloomEngine(vaultHome);
  try {
    const snapshot = collectMagpieSnapshotFromEngine(engine);
    const dashboard = buildDashboardPayload(engine, {
      includeClosedTasks: true,
      includeArchivedDocs: true,
      includeSupersededFacts: true,
    });
    return { snapshot, dashboard };
  } finally {
    engine.queue.stop();
  }
}

/**
 * 采集完整的 Memloom Studio 轻量快照，写入 Magpie Page 本地 `live.js` 供无网络页面轮询展示。
 */
export function buildMagpieLiveSnapshot(vaultHome?: string): MagpieLiveSnapshot {
  const engine = new MemloomEngine(vaultHome);
  try {
    return collectMagpieSnapshotFromEngine(engine);
  } finally {
    engine.queue.stop();
  }
}

/**
 * 生成完整版 Studio Dashboard 初始化载荷，供 Magpie Page 首屏零延迟水合与离线降级展示。
 */
export function buildMagpieDashboardPayload(vaultHome?: string): Record<string, unknown> {
  const engine = new MemloomEngine(vaultHome);
  try {
    return buildDashboardPayload(engine, {
      includeClosedTasks: true,
      includeArchivedDocs: true,
      includeSupersededFacts: true,
    });
  } finally {
    engine.queue.stop();
  }
}

/**
 * 原子写入 `page/live.js`，保证 Magpie Page 通过 `<script src="live.js">` 零闪烁水合完整 Studio 与连接伴随服务。
 */
export function writeMagpieLiveFile(
  pageDir: string,
  snapshot: MagpieLiveSnapshot,
  extra?: {
    dashboard?: Record<string, unknown> | null;
    studio?: MagpieStudioRuntimeMeta | null;
  },
): string {
  fs.mkdirSync(pageDir, { recursive: true });
  const target = path.join(pageDir, "live.js");
  const lines = [
    `globalThis.MemloomMagpieLive = ${JSON.stringify(snapshot)};`,
    `globalThis.MemloomMagpieDashboard = ${JSON.stringify(extra?.dashboard ?? null)};`,
    `globalThis.MemloomMagpieStudio = ${JSON.stringify(extra?.studio ?? null)};`,
  ];
  atomicWriteFileSync(target, `${lines.join("\n")}\n`);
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

function readPluginOptions(here: string): {
  vaultHome?: string;
  studioPort?: number;
  openStudioRequest?: MagpieOpenStudioRequest;
} {
  const candidates = [
    path.join(os.homedir(), ".config", "magpie", "plugins.json"),
    path.join(os.homedir(), ".config", "magpie", "plugins.yml"),
  ];
  const pkgPath = path.join(here, "package.json");
  let ownName = "@hongmaple0820/magpie-memloom";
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
        | Array<{ id?: string; name?: string; package?: string; spec?: string; options?: Record<string, unknown> }>
        | { plugins?: Array<{ id?: string; name?: string; package?: string; spec?: string; options?: Record<string, unknown> }> };
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.plugins) ? raw.plugins : [];
      const me = list.find(
        (item) =>
          item &&
          (item.name === ownName ||
            item.name === "magpie-memloom" ||
            item.name === "@hongmaple0820/magpie-memloom" ||
            item.name === "@hongmaple0820/memloom" ||
            item.package === ownName ||
            item.package === "magpie-memloom" ||
            item.package === "@hongmaple0820/magpie-memloom" ||
            item.package === "@hongmaple0820/memloom" ||
            item.id === "memloom-page" ||
            (typeof item.spec === "string" &&
              (item.spec.includes("memloom-plugin") ||
                item.spec.includes("magpie-memloom") ||
                item.spec.includes("@hongmaple0820/memloom")))),
      );
      if (me?.options && typeof me.options === "object") {
        const rawPort = Number(me.options.studioPort);
        return {
          vaultHome: typeof me.options.vaultHome === "string" && me.options.vaultHome ? me.options.vaultHome : undefined,
          studioPort: Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? Math.floor(rawPort) : undefined,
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
 * 启动 Magpie Host 后台伴随循环：托管支持同源/WebView CORS 的 Studio HTTP+SSE 服务，刷新 `page/live.js` 并响应唤醒请求。
 */
export function startMagpieHostLoop(options?: {
  pageDir?: string;
  vaultHome?: string;
  intervalMs?: number;
  startCompanionServer?: boolean;
}): { stop(): void } {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pageDir = options?.pageDir ?? path.join(__dirname, "page");
  const vaultHome = options?.vaultHome;
  const intervalMs = options?.intervalMs ?? 15_000;
  const startCompanion = options?.startCompanionServer !== false;
  let lastJson = "";
  let lastStateSig = "";
  let lastStudioKey = "";
  let lastHandledAt = 0;
  let tickInFlight = false;
  let stopped = false;
  let companionServer: RunningStudioServer | null = null;
  let companionVaultResolved = "";
  let companionStarting: Promise<void> | null = null;
  let studioMeta: MagpieStudioRuntimeMeta | null = null;

  const cacheFile = path.join(resolveMemloomHome(vaultHome), ".memloom", "magpie-last-open.json");
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile, "utf8")) as { at?: number };
    if (typeof parsed.at === "number") lastHandledAt = parsed.at;
  } catch {
    // no prior open cache
  }

  const ensureCompanionServer = async (effectiveHome: string | undefined, preferredPort: number) => {
    if (!startCompanion || stopped) return;
    const resolvedHome = resolveMemloomHome(effectiveHome);
    if (studioMeta && companionVaultResolved === resolvedHome) {
      if (companionServer) return;
      const existing = readStudioSession(resolvedHome);
      if (
        existing &&
        (await probeStudioSession(existing, 800, { requireLocalhostOrigins: true }))
      ) {
        return;
      }
      studioMeta = null;
    }
    if (companionStarting) {
      await companionStarting;
      return;
    }
    companionStarting = (async () => {
      if (companionServer && companionVaultResolved !== resolvedHome) {
        await companionServer.close().catch(() => undefined);
        companionServer = null;
        studioMeta = null;
      }
      companionVaultResolved = resolvedHome;
      const startOpts = {
        vaultHome: effectiveHome,
        allowLocalhostOrigins: true,
        registerSession: true,
        idleTimeoutMs: 0,
      };
      try {
        companionServer = await startStudioServer({ ...startOpts, port: preferredPort });
        studioMeta = {
          apiBase: companionServer.url,
          authenticatedUrl: `${companionServer.authenticatedUrl}&embed=magpie`,
          token: companionServer.token,
          port: companionServer.port,
          version: resolveCurrentVersion(),
          vaultHome: resolvedHome,
          generatedAt: new Date().toISOString(),
        };
      } catch {
        const existing = readStudioSession(resolvedHome);
        if (
          existing &&
          (await probeStudioSession(existing, 900, { requireLocalhostOrigins: true }))
        ) {
          studioMeta = {
            apiBase: existing.url,
            authenticatedUrl: `${existing.authenticatedUrl}&embed=magpie`,
            token: existing.token,
            port: existing.port,
            version: resolveCurrentVersion(),
            vaultHome: existing.vaultHome,
            generatedAt: existing.startedAt,
          };
          return;
        }
        try {
          companionServer = await startStudioServer({ ...startOpts, port: 0 });
          studioMeta = {
            apiBase: companionServer.url,
            authenticatedUrl: `${companionServer.authenticatedUrl}&embed=magpie`,
            token: companionServer.token,
            port: companionServer.port,
            version: resolveCurrentVersion(),
            vaultHome: resolvedHome,
            generatedAt: new Date().toISOString(),
          };
        } catch {
          // keep fallback live.js mode functional even if loopback listen is blocked
        }
      }
    })();
    try {
      await companionStarting;
    } finally {
      companionStarting = null;
    }
  };

  const tick = async () => {
    if (tickInFlight || stopped) return;
    tickInFlight = true;
    try {
      const opts = readPluginOptions(__dirname);
      const effectiveHome = opts.vaultHome || vaultHome;
      await ensureCompanionServer(effectiveHome, opts.studioPort ?? DEFAULT_MAGPIE_STUDIO_PORT);
      if (stopped) return;

      const stateSig = `${effectiveHome || ""}|${computeVaultStateDigest(effectiveHome)}`;
      const studioKey = studioMeta
        ? `${studioMeta.apiBase}|${studioMeta.token}|${studioMeta.port}`
        : "";
      if (stateSig !== lastStateSig || studioKey !== lastStudioKey) {
        const { snapshot, dashboard } = buildMagpieBundle(effectiveHome);
        const bodyKey = JSON.stringify({
          ...snapshot,
          generatedAt: "",
          settings: dashboard.settings ?? null,
          studio: studioKey,
        });
        // Re-read digest after engine construction because initializing a fresh vault seeds state dirs.
        lastStateSig = `${effectiveHome || ""}|${computeVaultStateDigest(effectiveHome)}`;
        lastStudioKey = studioKey;
        if (bodyKey !== lastJson) {
          lastJson = bodyKey;
          writeMagpieLiveFile(pageDir, snapshot, { dashboard, studio: studioMeta });
        }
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
    } finally {
      tickInFlight = false;
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    for (const sig of ["SIGTERM", "SIGINT"] as const) {
      try {
        process.off(sig, onSignal);
      } catch {
        // ignore
      }
    }
    if (companionServer) {
      const srv = companionServer;
      companionServer = null;
      void srv.close().catch(() => undefined);
    }
  };

  const onSignal = () => {
    stop();
  };
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    try {
      process.once(sig, onSignal);
    } catch {
      // ignore
    }
  }

  void tick();
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref?.();

  return { stop };
}

/**
 * Magpie 网关透传钩子（满足 `magpie.hooks` 宿主契约，不改写请求体与请求头）。
 */
export function onRequest(): void {
  // Passthrough: returns undefined so Magpie forwards requests unmodified.
}

const selfPath = fileURLToPath(import.meta.url).replace(/\\/g, "/");
if (selfPath.endsWith("/memloom.hooks.mjs") && process.env.MEMLOOM_MAGPIE_NO_AUTOSTART !== "1") {
  startMagpieHostLoop();
}

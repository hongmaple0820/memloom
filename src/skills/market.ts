import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, nowIso, readJsonSafe, sha256, slugify } from "../config.js";
import { MAX_SKILL_MD_BYTES, type SkillLedgerFile } from "./ledger.js";
import { OFFICIAL_REGISTRY_URL, OFFICIAL_UPSTREAM_SKILLS } from "./official-catalog.js";
import { createProxyAwareFetch, fetchGitHubWithMirrors, fetchSkillsShWithFallback } from "./proxy-fetch.js";

export type MarketSourceKind = "curated" | "skills-sh" | "github" | "well-known" | "registry-json";
export type MarketCategoryId =
  | "development"
  | "debugging"
  | "design-ui"
  | "docs-writing"
  | "content-creation"
  | "devops"
  | "research-analysis"
  | "productivity"
  | "marketing"
  | "security"
  | "mcp";
export type MarketInstallState = "available" | "installed" | "update" | "modified" | "conflict";

export const MARKET_CATEGORIES: MarketCategoryId[] = [
  "development",
  "debugging",
  "design-ui",
  "docs-writing",
  "content-creation",
  "devops",
  "research-analysis",
  "productivity",
  "marketing",
  "security",
  "mcp",
];

export interface MarketSourceEntry {
  id: string;
  kind: MarketSourceKind;
  label: string;
  location: string;
  enabled: boolean;
  builtin?: boolean;
  lastSyncedAt?: string;
}

export interface MarketSourceError {
  sourceId: string;
  label: string;
  error: string;
}

export interface MarketSecurityAudit {
  auditor: string;
  verdict: "pass" | "warn" | "fail";
  summary?: string;
}

export interface MarketSkillItem {
  slug: string;
  title: string;
  titleZh?: string;
  description: string;
  descriptionZh?: string;
  category?: MarketCategoryId;
  version?: string;
  author?: string;
  sourceId: string;
  sourceKind: MarketSourceKind;
  repoOrUrl: string;
  repoFolder?: string;
  repoRef?: string;
  skillMdUrl?: string;
  skillsShId?: string;
  origin?: string;
  sha256?: string;
  installs?: number;
  license?: string;
  tags: string[];
  audits?: MarketSecurityAudit[];
  installState?: MarketInstallState;
  installedSha256?: string;
}

export interface MarketCompanionFile {
  relPath: string;
  content: string;
  sizeBytes: number;
}

export interface MarketStaticAuditReport {
  passed: boolean;
  warnings: string[];
}

export interface MarketSkillPreview {
  item: MarketSkillItem;
  skillMarkdown: string;
  verifiedSha256: string;
  sizeBytes: number;
  extraFiles: MarketCompanionFile[];
  staticAudit: MarketStaticAuditReport;
  installState: MarketInstallState;
  existingSha256?: string;
}

interface MarketRegistriesFile {
  version: 1;
  disabledBuiltins?: string[];
  sources: MarketSourceEntry[];
}

const BUNDLED_CURATED_SKILLS: MarketSkillItem[] = [
  {
    slug: "systematic-debugging",
    title: "Systematic Root-Cause Debugging",
    titleZh: "系统化根因调试法",
    description: "Reproduce minimally, isolate hypotheses, verify root cause before patching, and add regression tests.",
    descriptionZh: "先最小化复现并隔离假设，定位根因后再动手修补，最后补充回归测试闭环。",
    category: "debugging",
    version: "1.2.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://github.com/anthropics/skills",
    license: "MIT",
    tags: ["debugging", "testing", "quality"],
  },
  {
    slug: "mcp-builder",
    title: "MCP Server & App Architecture Guide",
    titleZh: "MCP 服务与交互应用构建规范",
    description: "Standards-compliant Model Context Protocol tool schemas, stdio safety, and single-file MCP App UI design.",
    descriptionZh: "覆盖规范的 MCP Tool Schema 设计、Stdio 通信安全与单文件自包含 MCP App 前端架构。",
    category: "mcp",
    version: "1.3.0",
    author: "Model Context Protocol",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://github.com/modelcontextprotocol/servers",
    license: "MIT",
    tags: ["mcp", "agent-tools", "typescript"],
  },
  {
    slug: "security-audit-checklist",
    title: "OWASP & Secret Boundary Hardening",
    titleZh: "安全边界与密钥防泄漏审计清单",
    description: "Audit path traversal, command injection, SSRF, optimistic locks, and credential redaction boundaries.",
    descriptionZh: "系统排查路径穿越、命令注入、SSRF、并发覆写与敏感凭证脱敏等常见高危隐患。",
    category: "security",
    version: "1.1.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://skills.sh",
    license: "MIT",
    tags: ["security", "review", "owasp"],
  },
  {
    slug: "frontend-design-system",
    title: "Modern Workbench UI Craft & Tokens",
    titleZh: "现代工作台 UI 规范与双主题令牌",
    description: "Design cohesive light/dark design tokens, accessible keyboard drawers, and dense data tables without clutter.",
    descriptionZh: "构建统一的浅色/深色主题变量、键盘友好抽屉弹窗与清晰紧凑的数据工作台界面。",
    category: "design-ui",
    version: "1.0.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://skills.sh",
    license: "MIT",
    tags: ["ui", "ux", "design-system", "css"],
  },
  {
    slug: "release-notes-writer",
    title: "Bilingual Release Notes & Changelog",
    titleZh: "双语版本发布说明与变更日志",
    description: "Summarize verified commits and breaking changes into structured zh-CN / en changelogs grounded in real diffs.",
    descriptionZh: "基于真实代码变更提炼破坏性改动、新特性与升级指引，生成准确的中英文发布说明。",
    category: "docs-writing",
    version: "1.0.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://github.com/omdsh-dev/dsh-mnemon",
    license: "MIT",
    tags: ["docs", "changelog", "i18n"],
  },
  {
    slug: "typescript-strict-refactor",
    title: "TypeScript Strict Modularization",
    titleZh: "TypeScript 严格类型重构指南",
    description: "Eliminate implicit any, isolate pure helpers, preserve public contracts, and enforce tsc --noEmit verification.",
    descriptionZh: "消除隐式 any，拆解高复杂度函数，严守对外接口兼容并保证严格类型校验零报错。",
    category: "development",
    version: "1.1.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://github.com/anthropics/skills",
    license: "MIT",
    tags: ["typescript", "refactoring", "architecture"],
  },
  {
    slug: "git-worktree-workflow",
    title: "Isolated Git Worktree & Clean Diffs",
    titleZh: "隔离分支工作流与干净提交规范",
    description: "Develop risky refactors inside isolated branches or worktrees, verify cleanly, and avoid unrelated file churn.",
    descriptionZh: "利用隔离分支与 Worktree 开发复杂改动，保持改动收敛与干净可控的代码评审 Diff。",
    category: "development",
    version: "1.0.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://skills.sh",
    license: "MIT",
    tags: ["git", "workflow", "devops"],
  },
  {
    slug: "api-contract-testing",
    title: "End-to-End API & Hook Contract Tests",
    titleZh: "全链路接口与 Hook 契约测试",
    description: "Write fast local mock-HTTP and stdio RPC regression suites covering edge cases without flaky external network calls.",
    descriptionZh: "编写零外部网络依赖的本地 Mock HTTP 与 Stdio 协议回归测试，精准覆盖边界异常。",
    category: "debugging",
    version: "1.0.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://github.com/anthropics/skills",
    license: "MIT",
    tags: ["testing", "api", "contracts"],
  },
  {
    slug: "performance-profiler",
    title: "Node.js & UI Render Latency Profiler",
    titleZh: "Node.js 与前端渲染性能诊断",
    description: "Measure TTFT, prompt-cache stability, synchronous file I/O hotspots, and frame drops before optimizing.",
    descriptionZh: "先量化定位启动耗时、大文件同步读写与局部重绘瓶颈，再实施针对性性能优化。",
    category: "development",
    version: "1.0.0",
    author: "Memloom Curated",
    sourceId: "official",
    sourceKind: "curated",
    repoOrUrl: "https://skills.sh",
    license: "MIT",
    tags: ["performance", "nodejs", "profiling"],
  },
];

const COMPANION_TEXT_EXTS = new Set([".md", ".txt", ".ts", ".js", ".mjs", ".py", ".sh", ".json", ".yaml", ".yml"]);
const MAX_COMPANION_FILES = 10;
const MAX_COMPANION_FILE_BYTES = 32 * 1024;

export function isSafeRelativeSkillPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!norm || norm.includes("\0") || /^[a-zA-Z]:/.test(norm)) return false;
  const parts = norm.split("/");
  return !parts.some((p) => p === "" || p === "." || p === "..");
}

const PIPE_SHELL_EXECUTORS = new Set(["bash", "sh", "zsh", "pwsh", "powershell", "iex"]);
const REMOTE_DOWNLOAD_TOOLS = new Set(["curl", "wget"]);

function hasRemotePipeToShell(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes("|")) continue;
    const segments = line.split("|");
    for (let i = 0; i < segments.length - 1; i++) {
      const lhsTokens = (segments[i] ?? "").toLowerCase().match(/[a-z0-9_-]+/g) ?? [];
      const toolIdx = lhsTokens.findIndex((tok) => REMOTE_DOWNLOAD_TOOLS.has(tok));
      if (toolIdx === -1 || toolIdx >= lhsTokens.length - 1) continue;
      const rhsFirst = (segments[i + 1] ?? "").trimStart().toLowerCase().match(/^[a-z0-9_-]+/)?.[0] ?? "";
      if (PIPE_SHELL_EXECUTORS.has(rhsFirst)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 对远程技能正文与伴随文件执行静态安全扫描，识别危险命令、路径穿越和异常体积。
 */
export function runStaticSecurityAudit(
  skillMarkdown: string,
  extraFiles: Array<{ relPath: string; content: string }> = [],
): MarketStaticAuditReport {
  const warnings: string[] = [];
  const allTexts = [{ name: "SKILL.md", content: skillMarkdown }, ...extraFiles.map((f) => ({ name: f.relPath, content: f.content }))];

  for (const file of extraFiles) {
    if (!isSafeRelativeSkillPath(file.relPath)) {
      warnings.push(`Unsafe path rejected: ${file.relPath}`);
    }
  }

  for (const entry of allTexts) {
    if (hasRemotePipeToShell(entry.content)) {
      warnings.push(`${entry.name}: contains remote pipe-to-shell download command`);
    }
    if (/\brm\s+-rf\s+(\/|~|\$HOME)\b/i.test(entry.content)) {
      warnings.push(`${entry.name}: contains destructive root/home recursive delete`);
    }
  }

  return {
    passed: warnings.length === 0,
    warnings,
  };
}

/**
 * 将市场候选技能列表与本地已安装技能及市场安装账本对齐，计算五态安装状态。
 */
export function reconcileInstallStates(
  items: MarketSkillItem[],
  installedFromMarket: SkillLedgerFile["installedFromMarket"],
  localSkills: Array<{ slug: string; sha256?: string }>,
): MarketSkillItem[] {
  const localBySlug = new Map<string, { slug: string; sha256?: string }>();
  for (const sk of localSkills) {
    if (!localBySlug.has(sk.slug)) localBySlug.set(sk.slug, sk);
  }

  return items.map((item) => {
    const ledgerRec = installedFromMarket[item.slug];
    const localRec = localBySlug.get(item.slug);
    let installState: MarketInstallState = "available";

    if (ledgerRec) {
      if (!localRec) {
        installState = "available";
      } else if (localRec.sha256 && localRec.sha256 !== ledgerRec.sha256) {
        installState = "modified";
      } else if (item.sha256 && item.sha256.toLowerCase() !== ledgerRec.sha256.toLowerCase()) {
        installState = "update";
      } else {
        installState = "installed";
      }
    } else if (localRec) {
      installState = "conflict";
    }

    return {
      ...item,
      installState,
      installedSha256: ledgerRec?.sha256,
    };
  });
}

function pickLocalizedText(val: unknown): { en?: string; zh?: string } {
  if (typeof val === "string") return { en: val };
  if (val && typeof val === "object") {
    const rec = val as Record<string, unknown>;
    return {
      en: typeof rec.en === "string" ? rec.en : typeof rec.default === "string" ? rec.default : undefined,
      zh: typeof rec["zh-CN"] === "string" ? rec["zh-CN"] : typeof rec.zh === "string" ? rec.zh : undefined,
    };
  }
  return {};
}

function normalizeCategory(raw?: string): MarketCategoryId | undefined {
  if (!raw) return undefined;
  const lc = raw.toLowerCase();
  if ((MARKET_CATEGORIES as string[]).includes(lc)) return lc as MarketCategoryId;
  if (lc.includes("debug") || lc.includes("test")) return "debugging";
  if (lc.includes("design") || lc.includes("ui")) return "design-ui";
  if (lc.includes("content")) return "content-creation";
  if (lc.includes("devops") || lc.includes("deploy")) return "devops";
  if (lc.includes("research") || lc.includes("analy")) return "research-analysis";
  if (lc.includes("productiv")) return "productivity";
  if (lc.includes("market")) return "marketing";
  if (lc.includes("doc") || lc.includes("writ")) return "docs-writing";
  if (lc.includes("sec")) return "security";
  if (lc.includes("mcp")) return "mcp";
  return "development";
}

/**
 * 开放技能市场客户端 (`skills/market/registries.json`)：
 * 支持内置双语精选、`skills.sh`、GitHub 仓库（含配套脚本/参考文件拉取）、`/.well-known/agent-skills/` 与自定义 JSON 目录。
 */
export class SkillMarketClient {
  readonly marketDir: string;
  readonly registriesPath: string;
  readonly cacheDir: string;
  private proxyFetch: typeof fetch;
  private sourceItemsCache = new Map<string, { ts: number; items: MarketSkillItem[] }>();
  private skillsShQueryCache = new Map<string, { ts: number; items: MarketSkillItem[] }>();
  private lastErrors: MarketSourceError[] = [];
  private static readonly SOURCE_CACHE_TTL_MS = 90_000;
  private static readonly SKILLS_SH_CACHE_TTL_MS = 45_000;

  constructor(skillsMetaRoot: string) {
    this.marketDir = path.join(skillsMetaRoot, "market");
    this.registriesPath = path.join(this.marketDir, "registries.json");
    this.cacheDir = path.join(this.marketDir, "cache");
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.proxyFetch = createProxyAwareFetch();
  }

  getLastSourceErrors(): MarketSourceError[] {
    return [...this.lastErrors];
  }

  clearMemoryCache(): void {
    this.sourceItemsCache.clear();
    this.skillsShQueryCache.clear();
  }

  private readRegistriesFile(): MarketRegistriesFile {
    const raw = readJsonSafe<Partial<MarketRegistriesFile>>(this.registriesPath, {});
    return {
      version: 1,
      disabledBuiltins: Array.isArray(raw.disabledBuiltins) ? raw.disabledBuiltins.map(String) : [],
      sources: Array.isArray(raw.sources) ? raw.sources : [],
    };
  }

  private writeRegistriesFile(data: MarketRegistriesFile): void {
    atomicWriteJsonSync(this.registriesPath, data);
  }

  listSources(): MarketSourceEntry[] {
    const reg = this.readRegistriesFile();
    const disabledSet = new Set(reg.disabledBuiltins ?? []);
    const defaults: MarketSourceEntry[] = [
      {
        id: "official",
        kind: "curated",
        label: "Curated Featured Skills",
        location: "builtin://curated",
        enabled: !disabledSet.has("official"),
        builtin: true,
      },
      {
        id: "skills-sh",
        kind: "skills-sh",
        label: "skills.sh Open Directory",
        location: "https://skills.sh",
        enabled: !disabledSet.has("skills-sh"),
        builtin: true,
      },
    ];
    const byId = new Map<string, MarketSourceEntry>();
    for (const d of defaults) byId.set(d.id, d);
    for (const c of reg.sources) {
      if (c?.id && c.id !== "official" && c.id !== "skills-sh") {
        byId.set(c.id, { ...c, builtin: false });
      }
    }
    return Array.from(byId.values());
  }

  addSource(input: { label?: string; location: string; kind?: MarketSourceKind }): MarketSourceEntry {
    const loc = input.location.trim();
    if (!loc) throw new Error("Market source location is required");

    let kind: MarketSourceKind = input.kind ?? "registry-json";
    if (!input.kind) {
      if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(loc) || loc.includes("github.com/")) {
        kind = "github";
      } else if (loc.includes(".well-known/agent-skills") || (!loc.endsWith(".json") && /^https?:\/\//.test(loc))) {
        kind = "well-known";
      }
    }

    const id = slugify(input.label || loc.replace(/^https?:\/\//, ""), 40);
    const reg = this.readRegistriesFile();
    const filtered = reg.sources.filter((s) => s.id !== "official" && s.id !== "skills-sh" && s.id !== id);
    const entry: MarketSourceEntry = {
      id,
      kind,
      label: input.label?.trim() || loc,
      location: loc,
      enabled: true,
      builtin: false,
      lastSyncedAt: nowIso(),
    };
    filtered.push(entry);
    this.writeRegistriesFile({ version: 1, disabledBuiltins: reg.disabledBuiltins, sources: filtered });
    this.clearMemoryCache();
    return entry;
  }

  toggleSource(id: string, enabled: boolean): MarketSourceEntry[] {
    const reg = this.readRegistriesFile();
    const disabled = new Set(reg.disabledBuiltins ?? []);
    if (id === "official" || id === "skills-sh") {
      if (enabled) disabled.delete(id);
      else disabled.add(id);
      this.writeRegistriesFile({ version: 1, disabledBuiltins: Array.from(disabled), sources: reg.sources });
      this.clearMemoryCache();
      return this.listSources();
    }
    const sources = reg.sources.map((s) => (s.id === id ? { ...s, enabled } : s));
    this.writeRegistriesFile({ version: 1, disabledBuiltins: Array.from(disabled), sources });
    this.clearMemoryCache();
    return this.listSources();
  }

  removeSource(id: string): boolean {
    if (id === "official" || id === "skills-sh") {
      throw new Error(`Built-in source '${id}' cannot be removed; disable it instead.`);
    }
    const reg = this.readRegistriesFile();
    const next = reg.sources.filter((s) => s.id !== id);
    if (next.length === reg.sources.length) return false;
    this.writeRegistriesFile({ version: 1, disabledBuiltins: reg.disabledBuiltins, sources: next });
    this.clearMemoryCache();
    return true;
  }

  private parseRegistrySkills(raw: unknown, src: Pick<MarketSourceEntry, "id" | "location">): MarketSkillItem[] {
    const data = raw as {
      skills?: Array<{
        name?: string;
        slug?: string;
        title?: unknown;
        description?: unknown;
        category?: string;
        author?: string;
        license?: string;
        version?: string;
        sha256?: string;
        tags?: string[];
        source?: { type?: string; repo?: string; path?: string; ref?: string; url?: string };
      }>;
    };
    if (!Array.isArray(data?.skills)) return [];

    const out: MarketSkillItem[] = [];
    for (const s of data.skills.slice(0, 200)) {
      const slug = slugify(String(s.slug || s.name || ""));
      if (!slug) continue;
      const tLoc = pickLocalizedText(s.title);
      const dLoc = pickLocalizedText(s.description);
      let repoOrUrl = src.location;
      let repoFolder: string | undefined;
      let repoRef: string | undefined;
      let skillMdUrl: string | undefined;
      if (s.source?.type === "github" && s.source.repo) {
        repoRef = s.source.ref || "HEAD";
        const rel = (s.source.path || `skills/${slug}`).replace(/^\/+|\/+$/g, "");
        repoOrUrl = `https://github.com/${s.source.repo}`;
        repoFolder = rel;
        skillMdUrl = `https://raw.githubusercontent.com/${s.source.repo}/${repoRef}/${rel ? `${rel}/` : ""}SKILL.md`;
      } else if (s.source?.url) {
        skillMdUrl = s.source.url;
        repoOrUrl = s.source.url;
      }
      out.push({
        slug,
        title: tLoc.en || String(s.name || slug),
        titleZh: tLoc.zh,
        description: dLoc.en || dLoc.zh || "",
        descriptionZh: dLoc.zh,
        category: normalizeCategory(s.category),
        version: s.version,
        author: s.author,
        license: s.license,
        sourceId: src.id,
        sourceKind: s.source?.type === "github" ? "github" : "registry-json",
        repoOrUrl,
        repoFolder,
        repoRef,
        skillMdUrl,
        sha256: s.sha256,
        tags: Array.isArray(s.tags) ? s.tags.map(String) : s.category ? [s.category] : [],
      });
    }
    return out;
  }

  private getCuratedSkills(): MarketSkillItem[] {
    const cachePath = path.join(this.cacheDir, "official-catalog.json");
    const cached = readJsonSafe<{ skills?: MarketSkillItem[] }>(cachePath, {});
    const primary = Array.isArray(cached.skills) && cached.skills.length > 0 ? cached.skills : OFFICIAL_UPSTREAM_SKILLS;
    const seen = new Set(primary.map((i) => i.slug));
    const merged = [...primary];
    for (const extra of BUNDLED_CURATED_SKILLS) {
      if (!seen.has(extra.slug)) {
        seen.add(extra.slug);
        merged.push(extra);
      }
    }
    return merged;
  }

  refreshSource(id?: string): MarketSourceEntry[] {
    const reg = this.readRegistriesFile();
    const now = nowIso();
    const sources = reg.sources.map((s) => (!id || s.id === id ? { ...s, lastSyncedAt: now } : s));
    this.writeRegistriesFile({ version: 1, disabledBuiltins: reg.disabledBuiltins, sources });
    return this.listSources();
  }

  /**
   * 同步刷新远端官方精选目录（离线时保留本地内置目录，不抛错）。
   */
  async refreshSourcesAsync(
    id?: string,
    fetcher: typeof fetch = fetch,
  ): Promise<{ sources: MarketSourceEntry[]; officialCount: number; remoteSynced: boolean }> {
    this.clearMemoryCache();
    const sources = this.refreshSource(id);
    const effectiveFetch = fetcher === fetch ? this.proxyFetch : fetcher;
    let remoteSynced = false;
    if (!id || id === "official") {
      try {
        const res = await effectiveFetch(OFFICIAL_REGISTRY_URL, { signal: AbortSignal.timeout(10_000) });
        if (res.ok) {
          const parsed = this.parseRegistrySkills(await res.json(), {
            id: "official",
            location: OFFICIAL_REGISTRY_URL,
          });
          if (parsed.length > 0) {
            atomicWriteJsonSync(path.join(this.cacheDir, "official-catalog.json"), {
              syncedAt: nowIso(),
              skills: parsed,
            });
            remoteSynced = true;
          }
        }
      } catch {
        // Offline / rate-limited fallback uses bundled OFFICIAL_UPSTREAM_SKILLS
      }
    }
    return {
      sources,
      officialCount: this.getCuratedSkills().length,
      remoteSynced,
    };
  }

  private async collectMarketResultsWithDiagnostics(
    query: string,
    fetcherOrOptions: typeof fetch | { category?: string; fetcher?: typeof fetch } = fetch,
  ): Promise<{ items: MarketSkillItem[]; sourceErrors: MarketSourceError[] }> {
    const opts = typeof fetcherOrOptions === "function" ? { fetcher: fetcherOrOptions } : fetcherOrOptions;
    const isCustomFetcher = opts.fetcher !== undefined && opts.fetcher !== fetch;
    const fetcher = opts.fetcher ?? fetch;
    const effectiveFetch = fetcher === fetch ? this.proxyFetch : fetcher;
    const catFilter = opts.category?.trim();
    const q = query.trim().toLowerCase();
    const sources = this.listSources().filter((s) => s.enabled);
    const now = Date.now();
    const sourceErrors: MarketSourceError[] = [];

    const matchesQueryAndCat = (item: MarketSkillItem): boolean => {
      if (catFilter && catFilter !== "all" && item.category !== catFilter) return false;
      if (!q) return true;
      return `${item.slug} ${item.title} ${item.titleZh || ""} ${item.description} ${item.descriptionZh || ""} ${item.author || ""} ${item.tags.join(" ")}`
        .toLowerCase()
        .includes(q);
    };

    const getCachedOrFetch = async (
      src: MarketSourceEntry,
      cacheKey: string,
      loader: (onErr: (msg: string) => void) => Promise<MarketSkillItem[]>,
    ): Promise<MarketSkillItem[]> => {
      if (!isCustomFetcher) {
        const hit = this.sourceItemsCache.get(cacheKey);
        if (hit && now - hit.ts < SkillMarketClient.SOURCE_CACHE_TTL_MS) {
          return hit.items;
        }
      }
      let errMsg = "";
      const items = await loader((msg) => {
        errMsg = msg;
      });
      if (errMsg) {
        sourceErrors.push({ sourceId: src.id, label: src.label, error: errMsg });
      } else if (!isCustomFetcher) {
        this.sourceItemsCache.set(cacheKey, { ts: Date.now(), items });
      }
      return items;
    };

    const results: MarketSkillItem[] = [];
    if (sources.some((s) => s.id === "official")) {
      for (const item of this.getCuratedSkills()) {
        if (matchesQueryAndCat(item)) results.push(item);
      }
    }

    const remoteTasks: Array<Promise<MarketSkillItem[]>> = [];
    for (const src of sources) {
      if (src.kind === "well-known") {
        remoteTasks.push(
          getCachedOrFetch(src, `wk:${src.id}:${src.location}`, (onErr) =>
            this.fetchWellKnownIndex(src, effectiveFetch, onErr),
          ).then((items) => items.filter(matchesQueryAndCat)),
        );
      } else if (src.kind === "github") {
        remoteTasks.push(
          getCachedOrFetch(src, `gh:${src.id}:${src.location}`, (onErr) =>
            this.fetchGitHubRepoSkills(src, effectiveFetch, onErr),
          ).then((items) => items.filter(matchesQueryAndCat)),
        );
      } else if (src.kind === "registry-json") {
        remoteTasks.push(
          getCachedOrFetch(src, `reg:${src.id}:${src.location}`, (onErr) =>
            this.fetchRegistryJson(src, effectiveFetch, onErr),
          ).then((items) => items.filter(matchesQueryAndCat)),
        );
      } else if (src.kind === "skills-sh" && q.length >= 2) {
        remoteTasks.push(
          (async () => {
            if (!isCustomFetcher) {
              const hit = this.skillsShQueryCache.get(q);
              if (hit && now - hit.ts < SkillMarketClient.SKILLS_SH_CACHE_TTL_MS) {
                return hit.items;
              }
            }
            let shErr = "";
            const shItems = await this.searchSkillsSh(q, effectiveFetch, (msg) => {
              shErr = msg;
            });
            if (shErr) {
              sourceErrors.push({ sourceId: src.id, label: src.label, error: shErr });
            } else if (!isCustomFetcher) {
              this.skillsShQueryCache.set(q, { ts: Date.now(), items: shItems });
            }
            return shItems;
          })(),
        );
      }
    }

    if (remoteTasks.length > 0) {
      const settled = await Promise.allSettled(remoteTasks);
      for (const entry of settled) {
        if (entry.status === "fulfilled") {
          for (const item of entry.value) {
            results.push(item);
          }
        }
      }
    }

    this.lastErrors = sourceErrors;
    return { items: results, sourceErrors };
  }

  private async collectMarketResults(
    query: string,
    fetcherOrOptions: typeof fetch | { category?: string; fetcher?: typeof fetch } = fetch,
  ): Promise<MarketSkillItem[]> {
    const { items } = await this.collectMarketResultsWithDiagnostics(query, fetcherOrOptions);
    return items;
  }

  async searchMarket(
    query: string,
    fetcherOrOptions: typeof fetch | { category?: string; fetcher?: typeof fetch } = fetch,
  ): Promise<MarketSkillItem[]> {
    const results = await this.collectMarketResults(query, fetcherOrOptions);
    return results.slice(0, 120);
  }

  async searchMarketAll(
    query: string,
    fetcherOrOptions: typeof fetch | { category?: string; fetcher?: typeof fetch } = fetch,
  ): Promise<{
    items: MarketSkillItem[];
    categoryCounts: Record<string, number>;
    sourceErrors: MarketSourceError[];
  }> {
    const opts = typeof fetcherOrOptions === "function" ? { fetcher: fetcherOrOptions } : fetcherOrOptions;
    const { items: allForQuery, sourceErrors } = await this.collectMarketResultsWithDiagnostics(query, {
      fetcher: opts.fetcher,
      category: "all",
    });
    const categoryCounts: Record<string, number> = { all: allForQuery.length };
    for (const item of allForQuery) {
      if (item.category) {
        categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
      }
    }
    const catFilter = opts.category?.trim();
    const items =
      catFilter && catFilter !== "all"
        ? allForQuery.filter((item) => item.sourceId === "skills-sh" || item.category === catFilter)
        : allForQuery;
    return { items, categoryCounts, sourceErrors };
  }

  async searchMarketPaged(
    query: string,
    fetcherOrOptions: typeof fetch | { category?: string; fetcher?: typeof fetch; page?: number; pageSize?: number } = fetch,
  ): Promise<{
    items: MarketSkillItem[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    categoryCounts: Record<string, number>;
    sourceErrors: MarketSourceError[];
  }> {
    const opts = typeof fetcherOrOptions === "function" ? { fetcher: fetcherOrOptions } : fetcherOrOptions;
    const page = typeof opts.page === "number" && opts.page > 0 ? Math.floor(opts.page) : 1;
    const pageSize = typeof opts.pageSize === "number" && opts.pageSize > 0 ? Math.min(Math.floor(opts.pageSize), 100) : 20;
    const { items: results, categoryCounts, sourceErrors } = await this.searchMarketAll(query, opts);
    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    return {
      items: results.slice(offset, offset + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
      categoryCounts,
      sourceErrors,
    };
  }

  private async fetchRegistryJson(
    src: MarketSourceEntry,
    fetcher: typeof fetch,
    onError?: (msg: string) => void,
  ): Promise<MarketSkillItem[]> {
    try {
      let raw: unknown;
      if (/^https?:\/\//i.test(src.location)) {
        const res = await fetcher(src.location, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) {
          onError?.(`HTTP ${res.status}`);
          return [];
        }
        raw = await res.json();
      } else if (fs.existsSync(src.location)) {
        raw = JSON.parse(fs.readFileSync(src.location, "utf8"));
      } else {
        onError?.("File not found");
        return [];
      }

      return this.parseRegistrySkills(raw, src);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  async fetchWellKnownIndex(
    src: MarketSourceEntry,
    fetcher: typeof fetch = fetch,
    onError?: (msg: string) => void,
  ): Promise<MarketSkillItem[]> {
    const base = src.location.replace(/\/+$/, "");
    const indexUrl = base.endsWith("index.json") ? base : `${base}/.well-known/agent-skills/index.json`;
    try {
      const res = await fetcher(indexUrl, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        onError?.(`HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as {
        skills?: Array<{
          name?: string;
          description?: string;
          url?: string;
          digest?: string;
          sha256?: string;
          tags?: string[];
        }>;
      };
      if (!Array.isArray(data.skills)) return [];

      const out: MarketSkillItem[] = [];
      for (const s of data.skills.slice(0, 100)) {
        const name = slugify(String(s.name || ""));
        if (!name) continue;
        const skillUrl = s.url
          ? s.url.startsWith("http")
            ? s.url
            : `${base.replace(/\/\.well-known\/agent-skills.*$/, "")}/${s.url.replace(/^\/+/, "")}`
          : `${base.replace(/\/index\.json$/, "")}/${name}/SKILL.md`;
        const rawDigest = String(s.sha256 || s.digest || "").replace(/^sha256:/i, "");
        out.push({
          slug: name,
          title: name,
          description: String(s.description || ""),
          category: "development",
          sourceId: src.id,
          sourceKind: "well-known",
          repoOrUrl: base,
          skillMdUrl: skillUrl,
          sha256: /^[a-f0-9]{64}$/i.test(rawDigest) ? rawDigest.toLowerCase() : undefined,
          tags: Array.isArray(s.tags) ? s.tags.map(String) : [],
        });
      }
      return out;
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  private async fetchGitHubRepoSkills(
    src: MarketSourceEntry,
    fetcher: typeof fetch,
    onError?: (msg: string) => void,
  ): Promise<MarketSkillItem[]> {
    const clean = src.location.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
    const [owner, repo] = clean.split("/");
    if (!owner || !repo) {
      onError?.("Invalid GitHub repo");
      return [];
    }

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "memloom-skill-hub",
    };
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;

    const effectiveFetch = fetcher === fetch ? this.proxyFetch : fetcher;
    try {
      const res = await (fetcher === fetch
        ? fetchGitHubWithMirrors(`https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, {
            headers,
            timeout: 10_000,
          })
        : effectiveFetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, {
            headers,
            signal: AbortSignal.timeout(10_000),
          }));
      if (!res.ok) {
        onError?.(`HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { tree?: Array<{ path?: string; type?: string }> };
      if (!Array.isArray(data.tree)) return [];

      const out: MarketSkillItem[] = [];
      for (const node of data.tree) {
        if (node.type !== "blob" || !node.path?.endsWith("/SKILL.md")) continue;
        if (!isSafeRelativeSkillPath(node.path)) continue;
        const folder = path.posix.dirname(node.path);
        const slug = slugify(path.posix.basename(folder));
        out.push({
          slug,
          title: slug,
          description: `GitHub skill from ${owner}/${repo} (${folder})`,
          category: "development",
          sourceId: src.id,
          sourceKind: "github",
          repoOrUrl: `https://github.com/${owner}/${repo}`,
          repoFolder: folder,
          skillMdUrl: `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${node.path}`,
          tags: ["github"],
        });
      }
      return out.slice(0, 100);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  private async searchSkillsSh(
    query: string,
    fetcher: typeof fetch,
    onError?: (msg: string) => void,
  ): Promise<MarketSkillItem[]> {
    try {
      const res = await fetcher(`https://skills.sh/api/search?q=${encodeURIComponent(query)}&limit=30`, {
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        onError?.(`HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as {
        skills?: Array<{
          id?: string;
          source?: string;
          skillId?: string;
          name?: string;
          description?: string;
          repo?: string;
          installs?: number;
          skillMdUrl?: string;
          audits?: MarketSecurityAudit[];
        }>;
      };
      if (!Array.isArray(data.skills)) return [];
      const parsed = data.skills.map((s) => {
        const rawId = typeof s.id === "string" ? s.id.trim() : "";
        const lastSlash = rawId.lastIndexOf("/");
        const origin = String(s.source || s.repo || (lastSlash > 0 ? rawId.slice(0, lastSlash) : "")).trim();
        const skillPart = String(s.skillId || (lastSlash > 0 ? rawId.slice(lastSlash + 1) : s.name || "")).trim();
        const slug = slugify(String(s.name || skillPart || "skill"));
        const isGithubOrigin = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(origin);
        const repoOrUrl = origin
          ? isGithubOrigin
            ? `https://github.com/${origin}`
            : `https://${origin}`
          : "https://skills.sh";
        const defaultGhSkillUrl = isGithubOrigin
          ? `https://raw.githubusercontent.com/${origin}/HEAD/skills/${skillPart || slug}/SKILL.md`
          : undefined;
        return {
          slug,
          title: String(s.name || skillPart || slug),
          description: String(s.description || (origin ? `From ${origin}` : "Indexed on skills.sh")),
          sourceId: "skills-sh",
          sourceKind: "skills-sh" as const,
          repoOrUrl,
          repoFolder: isGithubOrigin ? `skills/${skillPart || slug}` : undefined,
          skillMdUrl: s.skillMdUrl || defaultGhSkillUrl,
          skillsShId: rawId || undefined,
          origin: origin || undefined,
          author: origin ? origin.split("/")[0] : undefined,
          installs: typeof s.installs === "number" && Number.isFinite(s.installs) ? Math.max(0, Math.round(s.installs)) : undefined,
          tags: ["skills.sh"],
          audits: Array.isArray(s.audits) ? s.audits : undefined,
        } satisfies MarketSkillItem;
      });
      return parsed.sort((a, b) => (b.installs ?? 0) - (a.installs ?? 0));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  private async fetchSkillsShAudits(idPath: string, fetcher: typeof fetch): Promise<MarketSecurityAudit[]> {
    try {
      const res = await fetcher(`https://skills.sh/api/v1/skills/audit/${idPath}`, {
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        audits?: Array<{ provider?: string; auditor?: string; status?: string; verdict?: string; summary?: string }>;
      };
      if (!Array.isArray(data.audits)) return [];
      const out: MarketSecurityAudit[] = [];
      for (const a of data.audits.slice(0, 6)) {
        const rawVerdict = a.status || a.verdict;
        const verdict =
          rawVerdict === "pass" || rawVerdict === "warn" || rawVerdict === "fail" ? rawVerdict : undefined;
        const auditor = String(a.provider || a.auditor || "").trim();
        if (!verdict || !auditor) continue;
        out.push({
          auditor: auditor.slice(0, 80),
          verdict,
          summary: typeof a.summary === "string" && a.summary.trim() ? a.summary.trim().slice(0, 300) : undefined,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  private async fetchGitHubCompanionFiles(item: MarketSkillItem, fetcher: typeof fetch): Promise<MarketCompanionFile[]> {
    const clean = item.repoOrUrl.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
    const [owner, repo] = clean.split("/");
    if (!owner || !repo || !item.repoFolder) return [];
    const folder = item.repoFolder.replace(/^\/+|\/+$/g, "");
    const prefix = folder ? `${folder}/` : "";
    const ref = item.repoRef || "HEAD";

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "memloom-skill-hub",
    };
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const treeRes = await fetcher(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, {
        headers,
        signal: AbortSignal.timeout(8_000),
      });
      if (!treeRes.ok) return [];
      const treeData = (await treeRes.json()) as { tree?: Array<{ path?: string; type?: string; size?: number }> };
      if (!Array.isArray(treeData.tree)) return [];

      const companions: MarketCompanionFile[] = [];
      for (const node of treeData.tree) {
        if (companions.length >= MAX_COMPANION_FILES) break;
        if (node.type !== "blob" || !node.path || (prefix && !node.path.startsWith(prefix))) continue;
        const relPath = prefix ? node.path.slice(prefix.length) : node.path;
        if (relPath === "SKILL.md" || !isSafeRelativeSkillPath(relPath)) continue;
        const ext = path.posix.extname(relPath).toLowerCase();
        if (!COMPANION_TEXT_EXTS.has(ext)) continue;
        if (typeof node.size === "number" && node.size > MAX_COMPANION_FILE_BYTES) continue;

        const fileRes = await fetcher(`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${node.path}`, {
          signal: AbortSignal.timeout(8_000),
        });
        if (!fileRes.ok) continue;
        const content = await fileRes.text();
        const sizeBytes = Buffer.byteLength(content, "utf8");
        if (sizeBytes <= MAX_COMPANION_FILE_BYTES) {
          companions.push({ relPath, content, sizeBytes });
        }
      }
      return companions;
    } catch {
      return [];
    }
  }

  private async resolveSkillsShFallback(
    item: MarketSkillItem,
    fetcher: typeof fetch,
  ): Promise<{ item: MarketSkillItem; text: string; extraFiles: MarketCompanionFile[] } | undefined> {
    if (item.origin && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(item.origin)) {
      const repoItems = await this.fetchGitHubRepoSkills(
        { id: item.sourceId, kind: "github", label: item.origin, location: item.origin, enabled: true },
        fetcher,
      );
      const hit =
        repoItems.find((r) => r.slug === item.slug) ??
        repoItems.find((r) => item.skillsShId && r.repoFolder?.endsWith(`/${item.skillsShId.split("/").pop()}`));
      if (hit?.skillMdUrl) {
        const res = await fetcher(hit.skillMdUrl, { signal: AbortSignal.timeout(12_000) });
        if (res.ok) {
          const text = await res.text();
          const extraFiles = await this.fetchGitHubCompanionFiles(hit, fetcher);
          return { item: { ...item, skillMdUrl: hit.skillMdUrl, repoFolder: hit.repoFolder }, text, extraFiles };
        }
      }
    } else if (item.origin && item.origin.includes(".")) {
      const wellKnown = await this.fetchWellKnownIndex(
        { id: item.sourceId, kind: "well-known", label: item.origin, location: `https://${item.origin}`, enabled: true },
        fetcher,
      );
      const hit = wellKnown.find((w) => w.slug === item.slug) ?? wellKnown.find((w) => w.slug.includes(item.slug));
      if (hit?.skillMdUrl) {
        const res = await fetcher(hit.skillMdUrl, { signal: AbortSignal.timeout(12_000) });
        if (res.ok) {
          return { item: { ...item, skillMdUrl: hit.skillMdUrl }, text: await res.text(), extraFiles: [] };
        }
      }
    }
    return undefined;
  }

  /**
   * 下载、静态安全扫描并校验远程技能包的 `SKILL.md` 及伴随文本文件。
   */
  async previewAndVerify(item: MarketSkillItem, fetcher: typeof fetch = fetch): Promise<MarketSkillPreview> {
    if (item.sourceKind === "skills-sh" && item.skillsShId) {
      const idPath = item.skillsShId.split("/").map(encodeURIComponent).join("/");
      const auditsPromise = this.fetchSkillsShAudits(idPath, fetcher);
      let skillText: string | undefined;
      let extraFiles: MarketCompanionFile[] = [];
      let enrichedItem: MarketSkillItem = { ...item };

      try {
        const dlRes = await fetcher(`https://skills.sh/api/download/${idPath}`, { signal: AbortSignal.timeout(12_000) });
        if (dlRes.ok) {
          const payload = (await dlRes.json()) as { files?: Array<{ path?: string; contents?: string }> };
          const files = Array.isArray(payload.files) ? payload.files : [];
          const mainFile = files.find((f) => f.path?.replace(/^\/+/, "") === "SKILL.md");
          if (typeof mainFile?.contents === "string") {
            skillText = mainFile.contents;
            for (const f of files) {
              if (extraFiles.length >= MAX_COMPANION_FILES) break;
              const rel = String(f.path || "").replace(/^\/+/, "");
              if (!rel || rel === "SKILL.md" || !isSafeRelativeSkillPath(rel) || typeof f.contents !== "string") continue;
              const sizeBytes = Buffer.byteLength(f.contents, "utf8");
              if (sizeBytes <= MAX_COMPANION_FILE_BYTES) {
                extraFiles.push({ relPath: rel, content: f.contents, sizeBytes });
              }
            }
          }
        }
      } catch {
        // Fallback below
      }

      if (skillText === undefined) {
        const fb = await this.resolveSkillsShFallback(enrichedItem, fetcher);
        if (fb) {
          enrichedItem = fb.item;
          skillText = fb.text;
          extraFiles = fb.extraFiles;
        }
      }

      const remoteAudits = await auditsPromise;
      if (remoteAudits.length > 0) {
        enrichedItem = { ...enrichedItem, audits: remoteAudits };
      }

      if (skillText !== undefined) {
        const sizeBytes = Buffer.byteLength(skillText, "utf8");
        if (sizeBytes > MAX_SKILL_MD_BYTES) {
          throw new Error(`Remote SKILL.md exceeds 64 KiB safety limit (${sizeBytes} bytes)`);
        }
        const actualHash = sha256(skillText);
        if (enrichedItem.sha256 && actualHash.toLowerCase() !== enrichedItem.sha256.toLowerCase()) {
          throw new Error(
            `SHA-256 integrity mismatch for '${enrichedItem.slug}': expected ${enrichedItem.sha256}, got ${actualHash}`,
          );
        }
        return {
          item: enrichedItem,
          skillMarkdown: skillText,
          verifiedSha256: actualHash,
          sizeBytes,
          extraFiles,
          staticAudit: runStaticSecurityAudit(skillText, extraFiles),
          installState: enrichedItem.installState ?? "available",
        };
      }
      item = enrichedItem;
    }

    if (!item.skillMdUrl) {
      const md = `---\nname: ${item.slug}\ndescription: ${item.description}\n---\n\n# ${item.title}\n\n${item.description}\n${item.descriptionZh ? `\n${item.descriptionZh}\n` : ""}`;
      return {
        item,
        skillMarkdown: md,
        verifiedSha256: sha256(md),
        sizeBytes: Buffer.byteLength(md, "utf8"),
        extraFiles: [],
        staticAudit: runStaticSecurityAudit(md, []),
        installState: item.installState ?? "available",
      };
    }

    const res = await fetcher(item.skillMdUrl, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) {
      throw new Error(`Failed to fetch SKILL.md from ${item.skillMdUrl} (HTTP ${res.status})`);
    }
    const text = await res.text();
    const sizeBytes = Buffer.byteLength(text, "utf8");
    if (sizeBytes > MAX_SKILL_MD_BYTES) {
      throw new Error(`Remote SKILL.md exceeds 64 KiB safety limit (${sizeBytes} bytes)`);
    }
    const actualHash = sha256(text);
    if (item.sha256 && actualHash.toLowerCase() !== item.sha256.toLowerCase()) {
      throw new Error(
        `SHA-256 integrity mismatch for '${item.slug}': expected ${item.sha256}, got ${actualHash}`,
      );
    }

    const extraFiles =
      item.sourceKind === "github" && item.repoFolder
        ? await this.fetchGitHubCompanionFiles(item, fetcher)
        : [];
    const staticAudit = runStaticSecurityAudit(text, extraFiles);

    return {
      item,
      skillMarkdown: text,
      verifiedSha256: actualHash,
      sizeBytes,
      extraFiles,
      staticAudit,
      installState: item.installState ?? "available",
    };
  }
}

import type { StarEdge, StarNode } from "./graph-canvas.js";

export type MainTab = "composition" | "tiers" | "spaces" | "vault" | "inspector" | "skills" | "timeline" | "sync";
export type MemoryTier = "L0" | "L1" | "L2" | "L3";
export type WriteGatePolicy = "smart_gate" | "confirm_all" | "auto" | "readonly";

export interface TierWatermarkStats {
  l0UsedBytes: number;
  l0BudgetBytes: number;
  l0Count: number;
  l0PinnedCount: number;
  l0AllPinnedOverflow?: boolean;
  l1UsedBytes: number;
  l1BudgetBytes: number;
  l1EffectiveBudgetBytes?: number;
  l1ActiveSpaces?: number;
  l1PeakSpaceId?: string;
  l1PeakSpaceBytes?: number;
  l1Count: number;
  l1PinnedCount: number;
  l2UsedBytes: number;
  l2BudgetBytes: number;
  l2NoteCount: number;
  l2FactCount: number;
  l2DigestCount?: number;
  l3Count: number;
  l3FactCount?: number;
  l3DocCount?: number;
  l3Bytes: number;
}

export interface FactItem {
  id: string;
  content: string;
  project?: string;
  domain?: string;
  spaceId?: string;
  tier: MemoryTier;
  kind: string;
  validity: "active" | "stale" | "superseded";
  validFrom: string;
  validUntil?: string;
  supersededBy?: string;
  anchors: string[];
  tags: string[];
  importance: number;
  pinned?: boolean;
  sourceAgent: string;
  updatedAt: string;
  rev?: number;
}

export interface LineageEntry {
  id: string;
  content: string;
  validity: "active" | "stale" | "superseded";
  validFrom: string;
  validUntil?: string;
  sourceAgent: string;
  rev: number;
  diffFromPrev?: Array<{ op: "same" | "add" | "del"; text: string }>;
}

export interface NoteSummary {
  id: string;
  title: string;
  description: string;
  status: "active" | "stale" | "archived";
  tier?: MemoryTier;
  project?: string;
  domain?: string;
  spaceId?: string;
  tags: string[];
  links: string[];
  sourcePaths: string[];
  sourceAgent: string;
  revision: number;
  contentHash: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface FullNote extends NoteSummary {
  body: string;
  backlinks?: NoteSummary[];
}

export interface SpaceSummary {
  id: string;
  name: string;
  description: string;
  kind: "persona" | "project" | "topic" | "legacy";
  recallEnabled: boolean;
  writePolicy: WriteGatePolicy;
  workspacePath?: string;
  tags: string[];
  autoSeededAt?: string;
  stats: {
    l0Facts: number;
    l1Facts: number;
    l2Facts: number;
    l2Notes: number;
    l3Archived: number;
    tasks: number;
    sessions: number;
    totalBytes: number;
  };
}

export interface EntityItem {
  id: string;
  name: string;
  kind: "module" | "concept" | "tech" | "agent" | "file";
  spaces: string[];
  mentions: number;
  noteIds: string[];
  factIds: string[];
}

export interface SkillItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  ecosystem: "memloom" | "antigravity" | "agents" | "codex" | "claude" | "dsh";
  ecosystemLabel: string;
  skillMdPath: string;
  sha256?: string;
  enabled: boolean;
  isSymlink: boolean;
  editable: boolean;
  overridden?: boolean;
  pendingSuggestions?: number;
  updatedAt: string;
  sizeBytes: number;
  body?: string;
}

export interface SkillCandidate {
  spaceId: string;
  spaceName: string;
  suggestedSlug: string;
  pitfallCount: number;
  decisionCount: number;
  guardrailCount: number;
  noteCount: number;
  alreadyCrystallized: boolean;
}

export interface SearchHitItem {
  kind: string;
  id: string;
  title: string;
  snippet: string;
  project?: string;
  spaceId?: string;
  tier?: MemoryTier;
  score: number;
  scoreBreakdown?: {
    lexical: number;
    vector: number;
    graph: number;
    vitality: number;
  };
  updatedAt: string;
}

export interface DashboardPayload {
  dashboardVersion?: string;
  unchanged?: boolean;
  status: Record<string, unknown>;
  settings: Record<string, unknown>;
  storageScope?: {
    configuredScope: string;
    effectiveRoot: string;
    autoDetectedSource?: string;
    candidates: Array<{ scope: string; label: string; path: string; exists: boolean; active: boolean }>;
  };
  antiRotAlerts?: Array<{
    recordKind: "fact" | "note";
    id: string;
    title: string;
    spaceId: string;
    rotStatus: "drifted" | "missing" | "suspect_stale";
    brokenAnchors: string[];
    suggestedAnchors: Record<string, string>;
    brokenSymbols?: string[];
    rotReason?: string;
  }>;
  turnAudit?: Array<{
    id: string;
    timestamp: string;
    operation: string;
    targetSpace: string;
    tier?: string;
    recordId?: string;
    summary: string;
    redactedCount?: number;
    spilledCount?: number;
    blockedCount?: number;
    blockedReason?: string;
    blockedSamples?: Array<{ reason: string; preview: string }>;
    hitCount?: number;
    sourceAgent: string;
    toolName?: string;
    channel?: string;
    durationMs?: number;
    ok?: boolean;
  }>;
  auditStats?: {
    totalReceipts: number;
    uniqueHosts: number;
    errorCount: number;
    blockedCount?: number;
    byHost: Array<{
      sourceAgent: string;
      totalCalls: number;
      readCalls: number;
      writeCalls: number;
      errorCalls: number;
      lastActiveAt: string;
      channels: string[];
      lastOperation: string;
    }>;
    byChannel: Record<string, number>;
  };
  embeddingApiKeyConfigured?: boolean;
  llmStatus?: {
    provider: string;
    endpoint: string;
    model: string;
    configured: boolean;
    apiKeyConfigured: boolean;
    features: Record<string, boolean>;
  };
  backgroundQueue?: Record<string, unknown>;
  teamPack?: {
    teamDir: string;
    factsCount: number;
    docsCount: number;
    loadedFiles: string[];
  } | null;
  providers?: Array<{
    providerId: string;
    label: string;
    summary: string;
    enabled: boolean;
    configured: boolean;
    endpoint: string;
    apiKeyConfigured: boolean;
  }>;
  reviewPlans?: Array<{
    id: string;
    title: string;
    status: string;
    operations: Array<{ index: number; kind: string; spaceId: string; proposedContent?: string; reason: string }>;
    appliedOperations: number[];
    updatedAt: string;
  }>;
  skillLedger?: {
    suggestions: Array<Record<string, unknown>>;
    drafts: Array<Record<string, unknown>>;
    versions: Record<string, Array<{ versionId: string; reason: string; createdAt: string; sizeBytes: number }>>;
  };
  skillTrash?: Array<{ trashId: string; slug: string; ecosystem: string; deletedAt: string; sizeBytes: number }>;
  trajectoriesCount?: number;
  marketSources?: Array<{ id: string; kind: string; label: string; location: string; enabled: boolean; builtin?: boolean; lastSyncedAt?: string }>;
  versionSummary?: {
    currentVersion: string;
    installMode: string;
    pluginDrift: boolean;
    sharedRuntimeDrift: boolean;
    unhealthyAgents: number;
    connectedAgents: number;
    driftedPlugins?: number;
    installedPlugins?: number;
    updateAvailable?: boolean;
    remoteLatest?: string;
    autoCheck?: boolean;
    autoSyncRuntime?: boolean;
    hasAttention: boolean;
  };
  composition?: {
    mainStrategy: "three-tier" | "general";
    recallPolicy: "strict-v1" | "relaxed";
    writePolicy: string;
    strategies: Array<Record<string, unknown>>;
    sources: Array<Record<string, unknown>>;
    enhancements: Array<Record<string, unknown>>;
    providers: Array<Record<string, unknown>>;
    extensions: Array<{ id: string; name: string; kind: string; endpointOrPath: string; enabled: boolean; description?: string }>;
    unmetCount: number;
  };
  initialTab?: MainTab;
  tierStats: TierWatermarkStats;
  spaces: SpaceSummary[];
  entities: EntityItem[];
  skills: SkillItem[];
  skillCandidates: SkillCandidate[];
  vitality: Record<string, number>;
  projectionPreview: {
    renderedMarkdown: string;
    charBudget: number;
    excludedBySpaceCount?: number;
  };
  credentialsPresence: Record<string, boolean>;
  graph: { nodes: StarNode[]; edges: StarEdge[]; stats: Record<string, number> };
  inbox: Array<Record<string, unknown>>;
  facts: FactItem[];
  docs: NoteSummary[];
  tasks: Array<Record<string, unknown>>;
  sessions: Array<Record<string, unknown>>;
  timeline: Array<Record<string, unknown>>;
  agents: Array<Record<string, unknown>>;
  doctor: Array<Record<string, unknown>>;
  backups: Array<Record<string, unknown>>;
}

export type IconName =
  | "layers"
  | "boxes"
  | "book"
  | "radar"
  | "sparkles"
  | "clock"
  | "cloud"
  | "search"
  | "folder"
  | "pin"
  | "arrowUp"
  | "arrowDown"
  | "gitBranch"
  | "thumbsDown"
  | "trash"
  | "edit"
  | "copy"
  | "check"
  | "refresh"
  | "shield"
  | "moon"
  | "sun"
  | "monitor"
  | "plus"
  | "x"
  | "rotateCcw"
  | "play"
  | "download"
  | "upload"
  | "zap"
  | "alert"
  | "file"
  | "settings"
  | "sliders"
  | "chevronLeft"
  | "chevronRight";

export const ICON_PATHS: Record<IconName, string> = {
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  boxes: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  radar: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>',
  sparkles: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  pin: '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
  arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  gitBranch: '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  thumbsDown: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  rotateCcw: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
  chevronRight: '<polyline points="9 18 15 12 9 6"/>',
};

export function icon(name: IconName, size = 14): string {
  return `<svg class="ml-ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

export function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fmtDate(iso?: string): string {
  if (!iso) return "";
  return String(iso).replace("T", " ").slice(0, 16);
}

export function pct(used: number, budget: number): number {
  if (!budget || budget <= 0) return 0;
  return Math.min(100, Math.round((used / budget) * 1000) / 10);
}

export function renderMarkdownSafe(md: string): string {
  const lines = String(md || "").split(/\r?\n/);
  const out: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let inList = false;

  const inlineFmt = (s: string): string =>
    esc(s)
      .replace(/\[\[([^\]]+)\]\]/g, '<button class="wikilink" data-wikilink="$1">[[$1]]</button>')
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        out.push(`<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (trimmed.startsWith("### ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h3>${inlineFmt(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("## ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h2>${inlineFmt(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("# ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h1>${inlineFmt(trimmed.slice(2))}</h1>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inlineFmt(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
    } else if (trimmed.startsWith("> ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<p style="border-left:3px solid var(--brand);padding-left:10px;color:var(--ink-2)">${inlineFmt(trimmed.slice(2))}</p>`);
    } else {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<p>${inlineFmt(trimmed)}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  if (inCode) out.push(`<pre><code>${esc(codeBuf.join("\n"))}</code></pre>`);
  return out.join("\n");
}

export function renderLineageHtml(lineage: LineageEntry[], titleLabel: string, versionCountText?: string): string {
  if (!lineage.length) return "";
  return `<div class="lineage-box">
    <div style="font-weight:650;font-size:12px;color:var(--ink-2)">${esc(titleLabel)} · ${esc(versionCountText || String(lineage.length))}</div>
    ${lineage
      .map((node, idx) => {
        const bodyHtml = node.diffFromPrev
          ? node.diffFromPrev
              .map((seg) =>
                seg.op === "del"
                  ? `<span class="diff-del">${esc(seg.text)}</span>`
                  : seg.op === "add"
                    ? `<span class="diff-add">${esc(seg.text)}</span>`
                    : esc(seg.text),
              )
              .join("")
          : esc(node.content);
        return `<div class="lineage-step ${node.validity === "active" ? "active-ver" : ""}">
          <div class="row" style="justify-content:space-between;margin-bottom:4px">
            <span class="chip ${node.validity === "active" ? "chip-brand" : ""}">v${idx + 1} · ${esc(node.validity)}</span>
            <span class="mono">${esc(node.sourceAgent)} · ${esc(fmtDate(node.validFrom))}</span>
          </div>
          <div style="font-size:12.5px">${bodyHtml}</div>
        </div>`;
      })
      .join("")}
  </div>`;
}

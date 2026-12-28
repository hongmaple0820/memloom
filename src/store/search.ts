import fs from "node:fs";
import { atomicWriteJsonSync, ensureVaultLayout, normalizeProjectKey, nowIso, readJsonSafe, sha256 } from "../config.js";
import { DenseEmbeddingEngine } from "../engine/embedding-provider.js";
import {
  bufferToVector,
  cosineSimilarity,
  embedTextLocal,
  vectorToBuffer,
} from "../engine/vectors.js";
import { MemoryProviderRegistry, type RemoteProviderId } from "../providers/index.js";
import type { MemoryTier, SearchHit, SearchResultKind, VaultPaths } from "../types.js";
import { RuntimeMemoryStore } from "./runtime.js";
import { SessionStore } from "./sessions.js";
import { SettingsStore } from "./settings.js";
import { MemorySpaceStore } from "./spaces.js";
import { TaskStore } from "./tasks.js";
import { loadWorkspaceTeamPack } from "./team-pack.js";
import { DocumentVault } from "./vault.js";

export function lexicalSearchTokens(value: string, maximum = 64): string[] {
  const normalized = value.normalize("NFKC").toLowerCase();
  const tokens: string[] = [];
  for (const segment of normalized.split(/(\p{Script=Han}+)/gu)) {
    if (/^\p{Script=Han}+$/u.test(segment)) {
      const chars = [...segment];
      if (chars.length <= 2) {
        tokens.push(segment);
      } else {
        for (let i = 0; i < chars.length - 1; i++) {
          tokens.push(`${chars[i]}${chars[i + 1]}`);
        }
      }
      continue;
    }
    const words = segment.match(/[\p{L}\p{N}_.-]{2,}/gu) ?? [];
    tokens.push(...words);
  }
  return Array.from(new Set(tokens)).slice(0, maximum);
}

function buildTermFrequencies(text: string): { tf: Record<string, number>; docLen: number } {
  const normalized = text.normalize("NFKC").toLowerCase();
  const tf: Record<string, number> = {};
  let docLen = 0;

  for (const segment of normalized.split(/(\p{Script=Han}+)/gu)) {
    if (/^\p{Script=Han}+$/u.test(segment)) {
      const chars = [...segment];
      if (chars.length <= 2) {
        tf[segment] = (tf[segment] ?? 0) + 1;
        docLen++;
      } else {
        for (let i = 0; i < chars.length - 1; i++) {
          const bg = `${chars[i]}${chars[i + 1]}`;
          tf[bg] = (tf[bg] ?? 0) + 1;
          docLen++;
        }
      }
      continue;
    }
    const words = segment.match(/[\p{L}\p{N}_.-]{2,}/gu) ?? [];
    for (const w of words) {
      tf[w] = (tf[w] ?? 0) + 1;
      docLen++;
    }
  }
  return { tf, docLen: Math.max(1, docLen) };
}

function makeSnippet(text: string, tokens: string[], maxLen = 240): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  const lower = compact.toLowerCase();
  let bestPos = 0;
  for (const t of tokens) {
    const idx = lower.indexOf(t);
    if (idx >= 0) {
      bestPos = Math.max(0, idx - 60);
      break;
    }
  }
  const slice = compact.slice(bestPos, bestPos + maxLen);
  return `${bestPos > 0 ? "..." : ""}${slice}${bestPos + maxLen < compact.length ? "..." : ""}`;
}

interface IndexableItem {
  kind: SearchResultKind;
  id: string;
  project: string;
  spaceId: string;
  tier: MemoryTier;
  title: string;
  body: string;
  contentHash: string;
  updatedAt: string;
  pinned?: boolean;
  readOnlyTeamPack?: boolean;
  graphKeys: string[];
}

interface CachedEntry {
  hash: string;
  docLen: number;
  tf: Record<string, number>;
  vecB64: string;
}

interface SearchCacheFile {
  version: 3;
  updatedAt: string;
  entries: Record<string, CachedEntry>;
  vitality: Record<string, { hits: number; lastHitAt: string; adopted?: number; negativeFeedback?: number; lastNegativeAt?: string }>;
}

const BM25_K1 = 1.2;
const BM25_B = 0.75;

/**
 * Zero-SQLite 4-Signal Hybrid Recall Engine (Pure TypeScript · Incremental Hash Cache):
 * 1. Okapi BM25 over NFKC CJK Bigrams + Unicode Lexical Tokens (O(1) per-item incremental cache)
 * 2. Optional Level-2 Dense Embeddings (Ollama / OpenAI) with seamless fallback to 256-dim Local Vectors
 * 3. 1-Hop Knowledge Graph Spreading Activation (`[[wikilinks]]`, file anchors, tags, and 4-type Space Edges)
 * 4. Reciprocal Rank Fusion (RRF) + Ebbinghaus Vitality + `strict-v1` Dual-Threshold Quality Gate
 */
export class SearchEngine {
  private cache: SearchCacheFile | null = null;
  private vecMem = new Map<string, Float32Array>();
  private lastCacheMtimeMs = -1;

  constructor(
    private readonly paths: VaultPaths,
    private readonly docs: DocumentVault,
    private readonly runtime: RuntimeMemoryStore,
    private readonly tasks: TaskStore,
    private readonly sessions: SessionStore,
    private readonly spaces?: MemorySpaceStore,
    private readonly settings?: SettingsStore,
    private readonly embeddings?: DenseEmbeddingEngine,
    private readonly providers?: MemoryProviderRegistry,
  ) {
    ensureVaultLayout(paths);
  }

  private loadCacheIfNeeded(): SearchCacheFile {
    if (fs.existsSync(this.paths.searchCachePath)) {
      try {
        const stat = fs.statSync(this.paths.searchCachePath);
        if (this.cache && stat.mtimeMs === this.lastCacheMtimeMs) {
          return this.cache;
        }
        const raw = readJsonSafe<Partial<SearchCacheFile>>(this.paths.searchCachePath, {});
        this.cache = {
          version: 3,
          updatedAt: raw.updatedAt || nowIso(),
          entries: raw.entries && typeof raw.entries === "object" ? raw.entries : {},
          vitality: raw.vitality && typeof raw.vitality === "object" ? raw.vitality : {},
        };
        this.lastCacheMtimeMs = stat.mtimeMs;
        this.vecMem.clear();
        return this.cache;
      } catch {
        // fall through to fresh cache
      }
    }
    if (!this.cache) {
      this.cache = { version: 3, updatedAt: nowIso(), entries: {}, vitality: {} };
    }
    return this.cache;
  }

  private persistCache(cache: SearchCacheFile): void {
    cache.updatedAt = nowIso();
    atomicWriteJsonSync(this.paths.searchCachePath, cache);
    try {
      this.lastCacheMtimeMs = fs.statSync(this.paths.searchCachePath).mtimeMs;
    } catch {
      // ignore
    }
  }

  private getLocalVector(key: string, entry: CachedEntry): Float32Array {
    let v = this.vecMem.get(key);
    if (!v) {
      v = bufferToVector(Buffer.from(entry.vecB64, "base64"));
      this.vecMem.set(key, v);
    }
    return v;
  }

  getVitalityCounts(): Map<string, number> {
    const cache = this.loadCacheIfNeeded();
    const out = new Map<string, number>();
    for (const [k, v] of Object.entries(cache.vitality)) {
      out.set(k, Number(v.hits) || 0);
    }
    return out;
  }

  getVitalitySnapshot(): Map<string, { hits: number; adopted: number; negativeFeedback: number }> {
    const cache = this.loadCacheIfNeeded();
    const out = new Map<string, { hits: number; adopted: number; negativeFeedback: number }>();
    for (const [k, v] of Object.entries(cache.vitality)) {
      out.set(k, {
        hits: Number(v.hits) || 0,
        adopted: Number(v.adopted) || 0,
        negativeFeedback: Number(v.negativeFeedback) || 0,
      });
    }
    return out;
  }

  /**
   * Records explicit or hook-detected negative feedback on a recalled memory,
   * dampening future vitality multipliers (`0.72^count`).
   */
  recordNegativeFeedback(
    kind: SearchResultKind,
    id: string,
    _reason?: string,
  ): { key: string; negativeCount: number; needsReview: boolean } {
    const cache = this.loadCacheIfNeeded();
    const key = `${kind}:${id}`;
    const prev = cache.vitality[key] ?? { hits: 0, lastHitAt: nowIso() };
    const nextNeg = (prev.negativeFeedback ?? 0) + 1;
    cache.vitality[key] = {
      ...prev,
      negativeFeedback: nextNeg,
      lastNegativeAt: nowIso(),
    };
    this.persistCache(cache);
    return {
      key,
      negativeCount: nextNeg,
      needsReview: nextNeg >= 2,
    };
  }

  /**
   * 记录「被采纳」这一正向信号：与曝光计数 hits 分离，避免仅被检索/注入就自我强化排序。
   */
  recordAdoption(kind: SearchResultKind, id: string): { key: string; adoptedCount: number } {
    const cache = this.loadCacheIfNeeded();
    const key = `${kind}:${id}`;
    const prev = cache.vitality[key] ?? { hits: 0, lastHitAt: nowIso() };
    const nextAdopted = (prev.adopted ?? 0) + 1;
    cache.vitality[key] = {
      ...prev,
      adopted: nextAdopted,
    };
    this.persistCache(cache);
    return {
      key,
      adoptedCount: nextAdopted,
    };
  }

  /**
   * Incrementally updates only changed items in `state/memloom/search-cache.json` (zero full-table drop/rebuild!).
   */
  rebuildIndex(): { indexed: number; updated: number; engine: "pure-bm25-vec" } {
    const cache = this.loadCacheIfNeeded();
    const items = this.collectAllItems();
    const seenKeys = new Set<string>();
    let updated = 0;

    for (const item of items) {
      const key = `${item.kind}:${item.id}`;
      seenKeys.add(key);
      const prev = cache.entries[key];
      if (prev && prev.hash === item.contentHash) continue;

      const textForIndex = `${item.title}\n${item.title}\n${item.body}`;
      const { tf, docLen } = buildTermFrequencies(textForIndex);
      const vec = embedTextLocal(`${item.title}\n${item.body}`);
      cache.entries[key] = {
        hash: item.contentHash,
        docLen,
        tf,
        vecB64: vectorToBuffer(vec).toString("base64"),
      };
      this.vecMem.set(key, vec);
      updated++;
    }

    let pruned = 0;
    for (const key of Object.keys(cache.entries)) {
      if (!seenKeys.has(key)) {
        delete cache.entries[key];
        this.vecMem.delete(key);
        pruned++;
      }
    }

    if (updated > 0 || pruned > 0 || !fs.existsSync(this.paths.searchCachePath)) {
      this.persistCache(cache);
    }

    return { indexed: items.length, updated, engine: "pure-bm25-vec" };
  }

  collectAllEmbeddableItems(): Array<{ contentHash: string; text: string }> {
    return this.collectAllItems().map((i) => ({
      contentHash: i.contentHash,
      text: `${i.title}\n${i.body}`,
    }));
  }

  private collectAllItems(): IndexableItem[] {
    const out: IndexableItem[] = [];

    for (const entry of this.docs.list()) {
      if (entry.status === "archived") continue;
      const full = this.docs.get(entry.id);
      const body = [entry.description, entry.tags.join(" "), entry.sourcePaths.join(" "), full?.body ?? ""].join("\n");
      const spaceEdges = this.spaces ? this.spaces.listEdges(entry.spaceId ?? entry.project ?? "personal") : [];
      const edgeNeighbors = spaceEdges
        .filter((e) => e.sourceId === entry.id || e.targetId === entry.id)
        .map((e) => `id:${e.sourceId === entry.id ? e.targetId : e.sourceId}`);

      const graphKeys = [
        `id:${entry.id}`,
        `note:${entry.title.toLowerCase()}`,
        ...(entry.links ?? []).map((l) => `note:${l.toLowerCase()}`),
        ...entry.sourcePaths.map((a) => `anchor:${a.toLowerCase()}`),
        ...entry.tags.map((t) => `tag:${t.toLowerCase()}`),
        ...edgeNeighbors,
      ];
      out.push({
        kind: "document",
        id: entry.id,
        project: entry.project ?? "personal",
        spaceId: entry.spaceId ?? entry.project ?? "personal",
        tier: "L2",
        title: entry.title,
        body,
        contentHash: sha256(`${entry.title}\n${body}`),
        updatedAt: entry.updatedAt,
        graphKeys,
      });
    }

    for (const r of this.runtime.list()) {
      if (r.tier === "L3") continue;
      const sp = r.spaceId ?? r.project ?? "personal";
      const spaceEdges = this.spaces ? this.spaces.listEdges(sp) : [];
      const edgeNeighbors = spaceEdges
        .filter((e) => e.sourceId === r.id || e.targetId === r.id)
        .map((e) => `id:${e.sourceId === r.id ? e.targetId : e.sourceId}`);

      const graphKeys = [
        `id:${r.id}`,
        ...(r.anchors ?? []).map((a) => `anchor:${a.toLowerCase()}`),
        ...r.tags.map((t) => `tag:${t.toLowerCase()}`),
        ...edgeNeighbors,
      ];
      const body = `${r.content}\n${r.tags.join(" ")}\n${(r.anchors ?? []).join(" ")}`;
      out.push({
        kind: "runtime",
        id: r.id,
        project: r.project ?? "personal",
        spaceId: sp,
        tier: r.tier,
        title: r.content.slice(0, 72),
        body,
        contentHash: sha256(`${r.id}:${body}`),
        updatedAt: r.updatedAt,
        pinned: r.pinned,
        graphKeys,
      });
    }

    for (const t of this.tasks.list()) {
      const graphKeys = [`id:${t.id}`, ...(t.linkedDocIds ?? []).map((id) => `id:${id}`)];
      const title = `[${t.status}/${t.priority}] ${t.title}`;
      const body = [t.description, t.nextStep ?? "", (t.blockers ?? []).join(" ")].join("\n");
      out.push({
        kind: "task",
        id: t.id,
        project: t.project,
        spaceId: t.project,
        tier: t.status === "done" || t.status === "cancelled" ? "L3" : "L1",
        title,
        body,
        contentHash: sha256(`${title}\n${body}`),
        updatedAt: t.updatedAt,
        graphKeys,
      });
    }

    for (const s of this.sessions.list()) {
      const full = this.sessions.get(s.id);
      const graphKeys = [`id:${s.id}`, ...(full?.touchedFiles ?? []).map((f) => `anchor:${f.toLowerCase()}`)];
      const body = [
        s.summary,
        ...(full?.decisions ?? []),
        ...(full?.openItems ?? []),
        ...(full?.touchedFiles ?? []),
      ].join("\n");
      out.push({
        kind: "session",
        id: s.id,
        project: s.project,
        spaceId: s.project,
        tier: "L2",
        title: s.title,
        body,
        contentHash: sha256(`${s.title}\n${body}`),
        updatedAt: s.updatedAt,
        graphKeys,
      });
    }

    return out;
  }

  search(
    query: string,
    options?: {
      project?: string;
      workspacePath?: string;
      spaceId?: string;
      includeMutedSpaces?: boolean;
      kinds?: SearchResultKind[];
      limit?: number;
      recordHit?: boolean;
      denseQueryVector?: Float32Array | null;
    },
  ): SearchHit[] {
    const tokens = lexicalSearchTokens(query);
    const limit = options?.limit ?? 10;
    const projectFilter = options?.project ? normalizeProjectKey(options.project) : undefined;
    const spaceFilter = options?.spaceId ? normalizeProjectKey(options.spaceId) : undefined;
    const kindSet = options?.kinds?.length ? new Set(options.kinds) : null;

    if (tokens.length === 0) return [];

    // Ensure incremental cache is up to date (O(1) for unchanged items)
    this.rebuildIndex();
    const cache = this.loadCacheIfNeeded();

    const baseItems = this.collectAllItems();
    const teamPack = options?.workspacePath ? loadWorkspaceTeamPack(options.workspacePath) : null;
    if (teamPack) {
      for (const tf of teamPack.facts) {
        const body = `${tf.content}\n${tf.tags.join(" ")}\n${tf.anchors.join(" ")}`;
        baseItems.push({
          kind: "runtime",
          id: tf.id,
          project: teamPack.project,
          spaceId: teamPack.project,
          tier: "L1",
          title: tf.content.slice(0, 72),
          body,
          contentHash: tf.contentHash,
          updatedAt: tf.updatedAt,
          pinned: tf.pinned,
          readOnlyTeamPack: true,
          graphKeys: [`id:${tf.id}`, "tag:team-pack"],
        });
      }
      for (const td of teamPack.docs) {
        const body = [td.description, td.tags.join(" "), td.sourcePaths.join(" "), td.body].join("\n");
        baseItems.push({
          kind: "document",
          id: td.id,
          project: teamPack.project,
          spaceId: teamPack.project,
          tier: "L2",
          title: td.title,
          body,
          contentHash: td.contentHash,
          updatedAt: td.updatedAt,
          readOnlyTeamPack: true,
          graphKeys: [`id:${td.id}`, `note:${td.title.toLowerCase()}`, "tag:team-pack"],
        });
      }
    }

    const items = baseItems.filter((item) => {
      if (kindSet && !kindSet.has(item.kind)) return false;
      if (spaceFilter) {
        return normalizeProjectKey(item.spaceId) === spaceFilter;
      }
      if (!item.readOnlyTeamPack && !options?.includeMutedSpaces && this.spaces && !this.spaces.isRecallEnabled(item.spaceId)) {
        return false;
      }
      if (projectFilter) {
        // 项目归属只看结构化字段，标题/正文提到项目名不代表属于该项目（避免跨项目串味）
        const itemProject = normalizeProjectKey(item.project);
        const itemSpace = normalizeProjectKey(item.spaceId);
        if (
          itemProject !== "personal" &&
          itemSpace !== "personal" &&
          itemProject !== projectFilter &&
          itemSpace !== projectFilter
        ) {
          return false;
        }
      }
      return true;
    });

    if (items.length === 0) return [];

    // Compute corpus document frequencies & avgdl for exact Okapi BM25 across EN + CJK tokens
    const N = items.length;
    let totalDocLen = 0;
    const df = new Map<string, number>();
    for (const tok of tokens) df.set(tok, 0);

    const ephemeralCache = new Map<string, CachedEntry>();
    for (const item of items) {
      const key = `${item.kind}:${item.id}`;
      let ce = cache.entries[key];
      if (!ce && item.readOnlyTeamPack) {
        const built = buildTermFrequencies(`${item.title}\n${item.title}\n${item.body}`);
        const vec = embedTextLocal(`${item.title}\n${item.body}`);
        ce = {
          hash: item.contentHash,
          docLen: built.docLen,
          tf: built.tf,
          vecB64: vectorToBuffer(vec).toString("base64"),
        };
        ephemeralCache.set(key, ce);
      }
      const dLen = ce?.docLen ?? 20;
      totalDocLen += dLen;
      if (ce) {
        for (const tok of tokens) {
          if ((ce.tf[tok] ?? 0) > 0) {
            df.set(tok, (df.get(tok) ?? 0) + 1);
          }
        }
      }
    }
    const avgdl = Math.max(1, totalDocLen / N);

    const localQueryVec = embedTextLocal(query);
    const embCfg = this.settings?.get().embedding;
    const fullLower = query.trim().toLowerCase();

    const rq = this.settings?.get().recallQuality ?? {
      policy: "strict-v1" as const,
      lowScoreThreshold: 0.16,
      highScoreThreshold: 0.55,
      maxMediumResults: 6,
    };

    const scored = items.map((item) => {
      const key = `${item.kind}:${item.id}`;
      const ce = cache.entries[key] ?? ephemeralCache.get(key);
      const dLen = ce?.docLen ?? 20;

      // 1. Okapi BM25 + Exact Phrase Boost
      let bm25 = 0;
      if (ce) {
        for (const tok of tokens) {
          const f = ce.tf[tok] ?? 0;
          if (f <= 0) continue;
          const docFreq = df.get(tok) ?? 0;
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
          const tfNorm = (f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + BM25_B * (dLen / avgdl)));
          bm25 += idf * tfNorm;
        }
      }

      const titleLower = item.title.toLowerCase();
      const bodyLower = item.body.toLowerCase();
      let lex = bm25 * 3.2;
      if (fullLower.length >= 2) {
        if (titleLower.includes(fullLower)) lex += 14;
        else if (bodyLower.includes(fullLower)) lex += 7;
      }

      // 2. Dense Semantic Vector (if available) or 256-dim Local Signed Feature-Hash Vector
      let cos = 0;
      let usedDense = false;
      if (options?.denseQueryVector && embCfg && embCfg.provider !== "none" && this.embeddings) {
        const denseCos = this.embeddings.scoreAgainstCached(options.denseQueryVector, embCfg, item.contentHash);
        if (denseCos !== null) {
          cos = denseCos;
          usedDense = true;
        } else if (ce) {
          cos = Math.max(0, cosineSimilarity(localQueryVec, this.getLocalVector(key, ce)));
        }
      } else if (ce) {
        cos = Math.max(0, cosineSimilarity(localQueryVec, this.getLocalVector(key, ce)));
      } else {
        cos = Math.max(0, cosineSimilarity(localQueryVec, embedTextLocal(`${item.title}\n${item.body}`)));
      }

      return { item, key, lex, cos, usedDense };
    });

    // Deterministic sorting for RRF ranks (ties broken by updatedAt DESC, id ASC)
    const zeroLexVecFloor = rq.policy === "strict-v1" ? 0.36 : 0.14;
    const lexOrder = [...scored]
      .filter((s) => s.lex > 0)
      .sort((a, b) => b.lex - a.lex || b.item.updatedAt.localeCompare(a.item.updatedAt) || a.item.id.localeCompare(b.item.id));
    const vecOrder = [...scored]
      .filter((s) => s.lex > 0 ? s.cos >= 0.14 : s.usedDense ? s.cos >= 0.25 : s.cos >= zeroLexVecFloor)
      .sort((a, b) => b.cos - a.cos || b.item.updatedAt.localeCompare(a.item.updatedAt) || a.item.id.localeCompare(b.item.id));

    const lexRank = new Map<string, number>();
    lexOrder.forEach((s, i) => lexRank.set(s.key, i + 1));
    const vecRank = new Map<string, number>();
    vecOrder.forEach((s, i) => vecRank.set(s.key, i + 1));

    const nowMs = Date.now();
    const baseScores = new Map<
      string,
      {
        item: IndexableItem;
        score: number;
        lexPart: number;
        vecPart: number;
        graphPart: number;
        vitMult: number;
        lex: number;
        cos: number;
      }
    >();

    for (const s of scored) {
      const rL = lexRank.get(s.key);
      const rV = vecRank.get(s.key);
      if (!rL && !rV) continue;

      const rrfK = 30;
      const lexPart = rL ? 60 / (rrfK + rL) + Math.min(8, s.lex * 0.25) : 0;
      const vecPart = rV ? 45 / (rrfK + rV) + s.cos * 6 : 0;
      let fused = lexPart + vecPart;

      const ageDays = Math.max(0, (nowMs - (Date.parse(s.item.updatedAt) || nowMs)) / 86_400_000);
      const decay = s.item.pinned ? 1.15 : Math.exp(-0.0035 * ageDays);
      const adopted = cache.vitality[s.key]?.adopted ?? 0;
      const negCount = cache.vitality[s.key]?.negativeFeedback ?? 0;
      // 只有被采纳才强化排序；hits 仅作为曝光计数保留
      const reinforcement = 1 + 0.18 * Math.log(1 + adopted);
      const negPenalty = negCount > 0 ? Math.pow(0.72, negCount) : 1;
      const vitMult = Math.max(0.55, decay) * reinforcement * negPenalty;
      fused *= vitMult;

      if (
        projectFilter &&
        (normalizeProjectKey(s.item.project) === projectFilter || normalizeProjectKey(s.item.spaceId) === projectFilter)
      ) {
        fused *= 1.3;
      }

      baseScores.set(s.key, {
        item: s.item,
        score: fused,
        lexPart,
        vecPart,
        graphPart: 0,
        vitMult,
        lex: s.lex,
        cos: s.cos,
      });
    }

    // 4th Signal: 1-Hop Graph Spreading Activation from genuine top seeds (exclude self-id feedback loop)
    const seeds = Array.from(baseScores.values())
      .filter((s) => s.lex > 0 || s.cos >= 0.25)
      .sort((a, b) => b.score - a.score || b.item.updatedAt.localeCompare(a.item.updatedAt) || a.item.id.localeCompare(b.item.id))
      .slice(0, 5);

    const activatedGraphKeys = new Map<string, number>();
    for (const seed of seeds) {
      for (const gk of seed.item.graphKeys) {
        if (gk === `id:${seed.item.id}` || gk === `note:${seed.item.title.toLowerCase()}`) continue;
        const boost = gk.startsWith("note:") ? 1.6 : gk.startsWith("id:") ? 1.5 : gk.startsWith("anchor:") ? 1.3 : 0.7;
        activatedGraphKeys.set(gk, Math.max(activatedGraphKeys.get(gk) ?? 0, boost));
      }
    }

    for (const item of items) {
      const key = `${item.kind}:${item.id}`;
      let gBoost = 0;
      for (const gk of item.graphKeys) {
        gBoost += activatedGraphKeys.get(gk) ?? 0;
      }
      if (gBoost <= 0) continue;
      const cappedGraph = Math.min(3.5, gBoost * 0.75);
      const existing = baseScores.get(key);
      if (existing) {
        existing.graphPart = cappedGraph;
        existing.score += cappedGraph;
      } else if (gBoost >= 1.2) {
        baseScores.set(key, {
          item,
          score: cappedGraph + 0.5,
          lexPart: 0,
          vecPart: 0,
          graphPart: cappedGraph,
          vitMult: 1,
          lex: 0,
          cos: 0,
        });
      }
    }

    // Apply `strict-v1` Recall Quality Policy + Deterministic Tie-Breaking (`updatedAt DESC, id ASC`)

    const sortedAll = Array.from(baseScores.values()).sort(
      (a, b) =>
        b.score - a.score ||
        b.item.updatedAt.localeCompare(a.item.updatedAt) ||
        a.item.id.localeCompare(b.item.id),
    );

    const filtered: Array<(typeof sortedAll)[number] & { normScore: number; band: "high" | "medium" | "low" }> = [];
    let mediumCount = 0;

    for (const entry of sortedAll) {
      // Calibrate raw RRF+vitality score (~0..14) to [0, 1] relevance confidence
      const normScore = Math.max(0, Math.min(1, Number((entry.score / 10).toFixed(3))));
      const hasGraphLink = entry.graphPart >= 0.9;
      if (rq.policy === "strict-v1" && normScore < rq.lowScoreThreshold && !hasGraphLink) {
        continue;
      }
      const band: "high" | "medium" | "low" =
        normScore >= rq.highScoreThreshold ? "high" : normScore >= rq.lowScoreThreshold ? "medium" : "low";
      if (rq.policy === "strict-v1" && band === "medium") {
        if (mediumCount >= rq.maxMediumResults && filtered.length >= 2) continue;
        mediumCount++;
      }
      filtered.push({ ...entry, normScore, band });
      if (filtered.length >= limit) break;
    }

    // Reinforce Ebbinghaus vitality on top recalled results without touching SQLite
    if (options?.recordHit !== false && filtered.length > 0) {
      const now = nowIso();
      for (const f of filtered.slice(0, 3)) {
        const key = `${f.item.kind}:${f.item.id}`;
        const prevEntry = cache.vitality[key];
        const prev = prevEntry?.hits ?? 0;
        // 保留 adopted / negativeFeedback 等既有信号，避免一次曝光把采纳记录覆盖掉
        cache.vitality[key] = { ...(prevEntry ?? { hits: 0, lastHitAt: now }), hits: prev + 1, lastHitAt: now };
      }
      this.persistCache(cache);
    }

    return filtered.map((f) => ({
      kind: f.item.kind,
      id: f.item.id,
      title: f.item.title,
      snippet: makeSnippet(f.item.body, tokens),
      project: f.item.project,
      spaceId: f.item.spaceId,
      tier: f.item.tier,
      score: Number(f.score.toFixed(2)),
      normalizedScore: f.normScore,
      confidenceBand: f.band,
      scoreBreakdown: {
        lexical: Number(f.lexPart.toFixed(2)),
        vector: Number(f.vecPart.toFixed(2)),
        graph: Number(f.graphPart.toFixed(2)),
        vitality: Number(((f.vitMult - 1) * 3).toFixed(2)),
      },
      updatedAt: f.item.updatedAt,
      meta: {
        lexical: Number(f.lex.toFixed(2)),
        semantic: Number(f.cos.toFixed(3)),
        hits: cache.vitality[`${f.item.kind}:${f.item.id}`]?.hits ?? 0,
        adopted: cache.vitality[`${f.item.kind}:${f.item.id}`]?.adopted ?? 0,
        negativeFeedback: cache.vitality[`${f.item.kind}:${f.item.id}`]?.negativeFeedback ?? 0,
        spaceId: f.item.spaceId,
        tier: f.item.tier,
        ...(f.item.readOnlyTeamPack ? { teamPack: true, readOnly: true } : {}),
      },
    }));
  }

  /**
   * Async Level-2 + Level-3 search: computes live dense query embedding (if configured)
   * AND queries any active remote Memory Space Providers (`Mem0`, `OpenViking`, `Hindsight`, `Supermemory`).
   */
  async searchAsync(
    query: string,
    options?: {
      project?: string;
      workspacePath?: string;
      spaceId?: string;
      includeMutedSpaces?: boolean;
      kinds?: SearchResultKind[];
      limit?: number;
      recordHit?: boolean;
      fetcher?: typeof fetch;
    },
  ): Promise<SearchHit[]> {
    const embCfg = this.settings?.get().embedding;
    let denseQueryVector: Float32Array | null = null;
    if (embCfg && embCfg.provider !== "none" && this.embeddings) {
      denseQueryVector = await this.embeddings.embedSingle(embCfg, query, options?.fetcher);
    }

    const localHits = this.search(query, { ...options, denseQueryVector });
    if (!this.spaces || !this.providers) return localHits;
    if (options?.kinds && !options.kinds.includes("space") && !options.kinds.includes("runtime")) {
      return localHits;
    }

    const activeRemoteSpaces = this.spaces
      .listWithStats()
      .filter(
        (s) =>
          s.recallEnabled &&
          s.providerId &&
          s.providerId !== "memloom-native" &&
          (!options?.spaceId || normalizeProjectKey(options.spaceId) === s.id),
      );

    if (activeRemoteSpaces.length === 0) return localHits;

    const remoteBatches = await Promise.all(
      activeRemoteSpaces.map((sp) =>
        this.providers!.searchRemote(
          sp.providerId as RemoteProviderId,
          sp.id,
          query,
          options?.limit ?? 5,
          options?.fetcher,
        ),
      ),
    );

    const remoteHits: SearchHit[] = remoteBatches.flat().map((rh) => ({
      kind: "space" as const,
      id: rh.id,
      title: `[${rh.providerId}] ${rh.content.slice(0, 68)}`,
      snippet: rh.content.slice(0, 240),
      project: rh.spaceId,
      spaceId: rh.spaceId,
      tier: "L2" as const,
      score: Number((rh.score * 10).toFixed(2)),
      normalizedScore: rh.score,
      confidenceBand: rh.score >= 0.55 ? ("high" as const) : ("medium" as const),
      updatedAt: rh.createdAt || nowIso(),
      meta: { providerId: rh.providerId, spaceId: rh.spaceId, tier: "L2" },
    }));

    return [...localHits, ...remoteHits]
      .sort((a, b) => b.score - a.score || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
      .slice(0, options?.limit ?? 10);
  }
}

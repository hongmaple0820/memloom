import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nowIso } from "../config.js";
import { MemloomEngine } from "../index.js";
import type { EmbeddingSettingsConfig } from "../types.js";

export interface BenchmarkMetrics {
  precisionAt3: number;
  recallAt5: number;
  mrr: number;
  noiseRejectionRate: number;
  avgLatencyMs: number;
}

export interface RecallBenchmarkReport {
  generatedAt: string;
  corpusSize: number;
  positiveQueries: number;
  negativeQueries: number;
  snapshotFreezeStable: boolean;
  metrics: {
    strictV1: BenchmarkMetrics;
    relaxed: BenchmarkMetrics;
    dense?: BenchmarkMetrics;
  };
}

interface LabeledBenchQuery {
  query: string;
  project?: string;
  expectedSnippets: string[];
}

const POSITIVE_QUERIES: LabeledBenchQuery[] = [
  { query: "PostgreSQL connection pool timeout", project: "bench-app", expectedSnippets: ["PgBouncer", "pool_size"] },
  { query: "数据库连接池超时排查", project: "bench-app", expectedSnippets: ["PgBouncer", "连接池"] },
  { query: "JWT refresh token rotation", project: "bench-app", expectedSnippets: ["refresh token", "HMAC-SHA256"] },
  { query: "零 SQLite 纯文件存储兼容性", project: "bench-app", expectedSnippets: ["dsh-mnemon", "pure-file"] },
  { query: "Prompt Cache 前缀冻结策略", project: "bench-app", expectedSnippets: ["snapshotFreeze", "KV cache"] },
  { query: "Never force push main branch", project: "personal", expectedSnippets: ["force push", "main"] },
  { query: "Antigravity dark theme contrast", project: "bench-app", expectedSnippets: ["contrast", "accessibility"] },
  { query: "Docker multi stage Alpine build", project: "bench-app", expectedSnippets: ["musl", "Alpine"] },
  { query: "WebDAV 坚果云 E2EE sync", project: "bench-app", expectedSnippets: ["AES-256-GCM", "scrypt"] },
  { query: "Skill eval gate regression", project: "bench-app", expectedSnippets: ["must", "non-regression"] },
];

const NEGATIVE_QUERIES: string[] = [
  "quantum superconducting flux capacitor recipe",
  "南极企鹅迁移路线卫星遥测数据集",
  "medieval cathedral gothic flying buttress geometry",
  "paleozoic trilobite fossil carbonate strata",
];

function evaluatePolicy(engine: MemloomEngine, policy: "strict-v1" | "relaxed"): BenchmarkMetrics {
  engine.settings.update({ recallQuality: { policy } });

  let sumP3 = 0;
  let sumR5 = 0;
  let sumRR = 0;
  let totalMs = 0;

  for (const q of POSITIVE_QUERIES) {
    const t0 = performance.now();
    const hits = engine.search.search(q.query, { project: q.project, limit: 5, recordHit: false });
    totalMs += performance.now() - t0;

    const isRelevant = (snippetText: string) =>
      q.expectedSnippets.some((kw) => snippetText.toLowerCase().includes(kw.toLowerCase()));

    const top3Rel = hits.slice(0, 3).filter((h) => isRelevant(`${h.title}\n${h.snippet}`)).length;
    sumP3 += hits.length > 0 ? top3Rel / Math.min(3, Math.max(1, hits.length)) : 0;

    const hitAnyTop5 = hits.slice(0, 5).some((h) => isRelevant(`${h.title}\n${h.snippet}`));
    sumR5 += hitAnyTop5 ? 1 : 0;

    const firstRank = hits.findIndex((h) => isRelevant(`${h.title}\n${h.snippet}`));
    sumRR += firstRank >= 0 ? 1 / (firstRank + 1) : 0;
  }

  let rejected = 0;
  for (const nq of NEGATIVE_QUERIES) {
    const t0 = performance.now();
    const hits = engine.search.search(nq, { project: "bench-app", limit: 5, recordHit: false });
    totalMs += performance.now() - t0;
    if (hits.length === 0) rejected++;
  }

  const posN = POSITIVE_QUERIES.length;
  const negN = NEGATIVE_QUERIES.length;
  return {
    precisionAt3: Number((sumP3 / posN).toFixed(3)),
    recallAt5: Number((sumR5 / posN).toFixed(3)),
    mrr: Number((sumRR / posN).toFixed(3)),
    noiseRejectionRate: Number((rejected / negN).toFixed(3)),
    avgLatencyMs: Number((totalMs / (posN + negN)).toFixed(2)),
  };
}

/**
 * Self-contained Bilingual Hybrid Recall & Prompt-Freeze Benchmark (`memloom bench`).
 * Spins up an isolated temp vault, seeds 18 EN+CN engineering facts/notes, measures Precision@3, Recall@5,
 * MRR, Noise Rejection under `strict-v1` vs `relaxed`, and verifies session Snapshot Freeze determinism.
 */
export async function runRecallBenchmark(options?: {
  embeddingConfig?: EmbeddingSettingsConfig;
  fetcher?: typeof fetch;
}): Promise<RecallBenchmarkReport> {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-bench-"));
  try {
    const engine = new MemloomEngine(tmpRoot);

    const facts: Array<{ content: string; domain: string; kind: "fact" | "decision" | "pitfall" | "guardrail"; anchors?: string[]; tags?: string[] }> = [
      { content: "Guardrail: Never force push to the main or release branches without explicit team approval.", domain: "personal", kind: "guardrail", tags: ["git"] },
      { content: "Use PgBouncer transaction pooling with pool_size=25 to fix PostgreSQL connection pool timeout errors during traffic spikes.", domain: "bench-app", kind: "pitfall", anchors: ["src/db/pool.ts"], tags: ["postgres"] },
      { content: "JWT refresh token rotation stores SHA-256 token family hashes authenticated by HMAC-SHA256 in Redis.", domain: "bench-app", kind: "decision", anchors: ["src/auth/jwt.ts#rotateRefreshToken"], tags: ["auth"] },
      { content: "Memloom v3+ uses pure-file zero-SQLite storage 100% compatible with dsh-mnemon directories and Mnemon Packs.", domain: "bench-app", kind: "decision", tags: ["storage"] },
      { content: "Enable snapshotFreeze in ContextCompiler to keep L0/L1 prompt prefix byte-identical and preserve LLM KV cache.", domain: "bench-app", kind: "decision", anchors: ["src/engine/compiler.ts"], tags: ["cache"] },
      { content: "Dark theme UI tokens enforce WCAG AA contrast >= 4.5:1 across accessibility borders and surface layers.", domain: "bench-app", kind: "fact", anchors: ["ui/workbench.css"], tags: ["ui"] },
      { content: "Pitfall: Node native binaries compiled on Debian glibc fail inside Alpine musl Docker containers unless rebuilt in multi-stage targets.", domain: "bench-app", kind: "pitfall", tags: ["docker"] },
      { content: "Cloud sync encrypts payloads client-side with scrypt key derivation and AES-256-GCM before uploading to WebDAV or S3.", domain: "bench-app", kind: "decision", anchors: ["src/sync/crypto.ts"], tags: ["sync"] },
      { content: "Skill evolution eval gate requires zero regressions on severity=must checks (2x weight) and candidateScore >= baselineScore (non-regression).", domain: "bench-app", kind: "decision", anchors: ["src/skills/evals.ts"], tags: ["skills"] },
      { content: "数据库连接池超时排查：优先检查 PgBouncer max_client_conn 与连接池空闲回收阈值，避免长事务占满连接。", domain: "bench-app", kind: "pitfall", tags: ["postgres", "chinese"] },
      { content: "Prompt Cache 前缀冻结策略通过会话首轮生成确定性 L0/L1 snapshotFreeze 快照并抑制动态时间戳抖动。", domain: "bench-app", kind: "decision", tags: ["cache", "chinese"] },
      { content: "Distractor: Office espresso machine requires descaling tablets every 60 brew cycles.", domain: "bench-app", kind: "fact", tags: ["office"] },
    ];

    for (const f of facts) {
      engine.runtime.add({
        content: f.content,
        domain: f.domain,
        spaceId: f.domain,
        kind: f.kind,
        anchors: f.anchors,
        tags: f.tags,
        importance: 0.88,
      });
    }

    const docs: Array<{ title: string; body: string; links?: string[] }> = [
      {
        title: "PostgreSQL Pool Architecture",
        body: "Detailed runbook for [[PgBouncer]] transaction mode, idle_in_transaction_session_timeout=30s, and connection pool metrics.",
      },
      {
        title: "零 SQLite 纯文件存储设计",
        body: "详细说明 Memloom 如何通过纯文本 Markdown 与 JSONL 完全兼容 dsh-mnemon 目录布局（pure-file zero-SQLite）并支持三路同步。",
      },
      {
        title: "WebDAV 坚果云与 S3 加密同步指南",
        body: "使用 scrypt + AES-256-GCM 进行端到端加密，并配合 base.json 三路祖先合并防止离线覆盖冲突。",
      },
      {
        title: "Auth JWT Session Guide",
        body: "Covers HMAC-SHA256 signing, refresh token reuse detection, and clock skew tolerance.",
      },
      {
        title: "Skill Evaluation Handbook",
        body: "Explains must (2x) vs should (1x) checks, non-regression gate enforcement, and version rollback.",
      },
      {
        title: "Alpine Docker Build Notes",
        body: "Always build frontend assets in a builder stage and verify musl libc runtime compatibility on Alpine images.",
      },
    ];

    for (const d of docs) {
      engine.docs.upsert({
        title: d.title,
        body: d.body,
        project: "bench-app",
        spaceId: "bench-app",
        tags: ["bench"],
      });
    }

    engine.search.rebuildIndex();

    const strictV1 = evaluatePolicy(engine, "strict-v1");
    const relaxed = evaluatePolicy(engine, "relaxed");
    engine.settings.update({ recallQuality: { policy: "strict-v1" } });

    // Verify Snapshot Freeze byte stability across two turns in the same session
    const v1 = engine.compileView({ project: "bench-app", sessionId: "bench-sess-1", query: "Postgres pool" });
    engine.runtime.add({ content: "Mid-session ephemeral observation", domain: "bench-app", spaceId: "bench-app", tier: "L1" });
    const v2 = engine.compileView({ project: "bench-app", sessionId: "bench-sess-1", query: "JWT refresh" });
    const extractFrozenPrefix = (md: string) => {
      const markers = ["## [TEAM]", "## [L1-Tasks]", "## [L2]", "> [Anti-Rot", "> [Auto-Capture"];
      const indices = markers.map((m) => md.indexOf(m)).filter((idx) => idx > 0);
      const cut = indices.length > 0 ? Math.min(...indices) : md.length;
      return md.slice(0, cut).trimEnd();
    };
    const prefix1 = extractFrozenPrefix(v1.renderedMarkdown);
    const prefix2 = extractFrozenPrefix(v2.renderedMarkdown);
    const snapshotFreezeStable = Boolean(v2.snapshotFrozen && prefix1 === prefix2);

    let dense: BenchmarkMetrics | undefined;
    if (options?.embeddingConfig && options.embeddingConfig.provider !== "none") {
      await engine.embeddings.backfill(options.embeddingConfig, engine.search.collectAllEmbeddableItems(), options.fetcher);
      engine.settings.update({ embedding: options.embeddingConfig });
      dense = evaluatePolicy(engine, "strict-v1");
    }

    engine.queue.stop();

    return {
      generatedAt: nowIso(),
      corpusSize: facts.length + docs.length,
      positiveQueries: POSITIVE_QUERIES.length,
      negativeQueries: NEGATIVE_QUERIES.length,
      snapshotFreezeStable,
      metrics: {
        strictV1,
        relaxed,
        ...(dense ? { dense } : {}),
      },
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nowIso } from "../config.js";
import { MemloomEngine } from "../index.js";
import type { EmbeddingSettingsConfig, FactKind, MemoryTier, SearchHit } from "../types.js";

export interface BenchmarkMetrics {
  precisionAt3: number;
  recallAt5: number;
  mrr: number;
  noiseRejectionRate: number;
  avgLatencyMs: number;
}

/** LongMemEval 五类长期记忆能力（信息抽取 / 跨会话推理 / 时间推理 / 知识更新 / 弃答）。 */
export type BenchmarkCategory =
  | "information-extraction"
  | "multi-session-reasoning"
  | "temporal-reasoning"
  | "knowledge-update"
  | "abstention";

export const BENCHMARK_CATEGORIES: readonly BenchmarkCategory[] = [
  "information-extraction",
  "multi-session-reasoning",
  "temporal-reasoning",
  "knowledge-update",
  "abstention",
];

export const BENCHMARK_CATEGORY_LABELS: Record<BenchmarkCategory, string> = {
  "information-extraction": "信息抽取",
  "multi-session-reasoning": "跨会话推理",
  "temporal-reasoning": "时间推理",
  "knowledge-update": "知识更新",
  abstention: "弃答（无答案）",
};

export interface CategoryBenchmarkMetrics {
  queries: number;
  precisionAt3?: number;
  recallAt5?: number;
  mrr?: number;
  noiseRejectionRate?: number;
  multipleEvidenceHitRate?: number;
  updateAccuracy?: number;
  abstentionAccuracy?: number;
  avgLatencyMs: number;
}

export interface RecallBenchmarkReport {
  generatedAt: string;
  corpusSize: number;
  totalQueries: number;
  positiveQueries: number;
  negativeQueries: number;
  byCategory: Record<BenchmarkCategory, CategoryBenchmarkMetrics>;
  categoryLabels: Record<BenchmarkCategory, string>;
  abstentionAccuracy: number;
  multipleEvidenceHitRate: number;
  updateAccuracy: number;
  snapshotFreezeStable: boolean;
  metrics: {
    strictV1: BenchmarkMetrics;
    relaxed: BenchmarkMetrics;
    dense?: BenchmarkMetrics;
  };
}

interface BenchmarkQuerySeed {
  query: string;
  project: string;
  expectedIds?: string[];
  expectedSnippets?: string[];
  forbiddenIds?: string[];
}

interface BenchmarkQuery extends BenchmarkQuerySeed {
  category: BenchmarkCategory;
  requiresAllEvidence?: boolean;
}

interface BenchFactSeed {
  id: string;
  project: string;
  kind: FactKind;
  content: string;
  tier?: MemoryTier;
  target?: "memory" | "user";
}

interface BenchDocSeed {
  id: string;
  project: string;
  title: string;
  body: string;
}

interface BenchUpdateSeed {
  oldId: string;
  project: string;
  kind: FactKind;
  oldContent: string;
  newContent: string;
  queries: string[];
}

/** 弃答判定：返回空，或最高分仍低于 0.5（strict-v1 下 medium 档仍属低置信）。 */
const ABSTENTION_CONFIDENCE_CEILING = 0.5;

/**
 * 语料刻意不写入项目代号，且每条事实/文档拥有项目内唯一的主题词：
 * 这样查询里的项目代号与疑问词不会误命中其他条目，P@3/MRR 才可稳定复现。
 */
const PERSONAL_FACTS: BenchFactSeed[] = [
  {
    id: "personal-p1",
    project: "personal",
    kind: "preference",
    target: "user",
    tier: "L0",
    content: "User prefers concise Chinese summaries with bullet points and file path references.",
  },
  {
    id: "personal-p2",
    project: "personal",
    kind: "guardrail",
    target: "user",
    tier: "L0",
    content: "Never force push to main or release branches without explicit approval.",
  },
  {
    id: "personal-p3",
    project: "personal",
    kind: "preference",
    target: "user",
    tier: "L0",
    content: "User prefers pnpm workspaces over npm for TypeScript monorepos.",
  },
  {
    id: "personal-p4",
    project: "personal",
    kind: "preference",
    target: "user",
    tier: "L0",
    content: "用户偏好简洁中文要点，并附文件路径与可复现命令。",
  },
];

const FACT_SEEDS: BenchFactSeed[] = [
  // atlas：支付/计费平台（英文）
  { id: "atlas-f1", project: "atlas", kind: "pitfall", content: "Billing retry budget caps at 8 attempts with exponential backoff and jitter (2025-02-14)." },
  { id: "atlas-f2", project: "atlas", kind: "decision", content: "Invoice charges dedupe through idempotency keys kept in Redis for 72 hours (2025-02-27)." },
  { id: "atlas-f3", project: "atlas", kind: "decision", content: "Settlement rounding uses banker's mode to prevent cent drift (2025-03-12)." },
  { id: "atlas-f4", project: "atlas", kind: "pitfall", content: "Fraud scoring calls a risk model with 150ms timeout and allow fallback (2025-03-25)." },
  { id: "atlas-f5", project: "atlas", kind: "decision", content: "Webhook payloads sign with HMAC-SHA256 and enforce 5 minute timestamp tolerance (2025-04-07)." },
  { id: "atlas-f6", project: "atlas", kind: "fact", content: "Merchant onboarding completes KYB verification prior to live charges (2025-04-18)." },
  { id: "atlas-f7", project: "atlas", kind: "decision", content: "Tax engine caches VAT rates per country for 12 hours (2025-05-02)." },
  { id: "atlas-f8", project: "atlas", kind: "decision", content: "API cursor pagination caps page size at 200 rows (2025-05-15)." },
  // beacon：认证/身份服务（英文）
  { id: "beacon-f1", project: "beacon", kind: "decision", content: "Access tokens expire in 15 minutes and carry EdDSA signatures (2025-02-05)." },
  { id: "beacon-f2", project: "beacon", kind: "decision", content: "Password hashes rely on Argon2id with 64 MiB memory and 3 iterations (2025-02-19)." },
  { id: "beacon-f3", project: "beacon", kind: "fact", content: "Login blocks cover sanctioned regions through a geo denylist (2025-03-27)." },
  { id: "beacon-f4", project: "beacon", kind: "decision", content: "MFA supports TOTP and WebAuthn passkeys with 5 registered devices (2025-04-10)." },
  { id: "beacon-f5", project: "beacon", kind: "pitfall", content: "Lockout triggers on 7 consecutive credential failures within 10 minutes (2025-03-14)." },
  { id: "beacon-f6", project: "beacon", kind: "decision", content: "Audit events stream to Kafka topic identity-audit with 7 day retention (2025-04-23)." },
  { id: "beacon-f7", project: "beacon", kind: "decision", content: "Service calls use SPIFFE workload identities rotated hourly (2025-05-06)." },
  { id: "beacon-f8", project: "beacon", kind: "decision", content: "Invitation links expire in 48 hours and workspace owners revoke them (2025-05-20)." },
  // cinder：数据管道/存储（英文）
  { id: "cinder-f1", project: "cinder", kind: "decision", content: "Clickstream ingestion runs Flink jobs with exactly-once checkpoints (2025-01-13)." },
  { id: "cinder-f2", project: "cinder", kind: "decision", content: "Deduplication keys events by event_id within a 10 minute watermark (2025-01-24)." },
  { id: "cinder-f3", project: "cinder", kind: "decision", content: "Table manifests write to S3 with SSE-KMS encryption (2025-02-06)." },
  { id: "cinder-f4", project: "cinder", kind: "fact", content: "Ad hoc inspection uses DuckDB on Parquet files under 50 GB (2025-02-18)." },
  { id: "cinder-f5", project: "cinder", kind: "decision", content: "Latency alerts fire on pipeline lag above 15 minutes (2025-03-03)." },
  { id: "cinder-f6", project: "cinder", kind: "decision", content: "Schema registry enforces backward compatibility for Avro records (2025-03-17)." },
  { id: "cinder-f7", project: "cinder", kind: "pitfall", content: "Nightly vacuum clears tombstone directories older than 7 days (2025-03-28)." },
  { id: "cinder-f8", project: "cinder", kind: "decision", content: "Spend reports tag storage costs by cost_center (2025-04-09)." },
  // dune：中文前端工作台（中文）
  { id: "dune-f1", project: "dune", kind: "decision", content: "表格采用虚拟滚动（2025-02-11 起）。" },
  { id: "dune-f2", project: "dune", kind: "decision", content: "搜索框防抖间隔为 300 毫秒（2025-03-04 起）。" },
  { id: "dune-f3", project: "dune", kind: "decision", content: "通知中心把未读消息折叠成徽标（2025-04-09 起）。" },
  { id: "dune-f4", project: "dune", kind: "decision", content: "编辑器自动保存内容，失焦时立即落盘（2025-05-16 起）。" },
  { id: "dune-f5", project: "dune", kind: "decision", content: "上传按 2 MB 分片，支持断点续传（2025-06-23 起）。" },
  { id: "dune-f6", project: "dune", kind: "decision", content: "图表采用 SVG 绘制以保证打印清晰（2025-07-08 起）。" },
  { id: "dune-f7", project: "dune", kind: "decision", content: "懒加载页面先渲染骨架屏，避免白屏（2025-08-19 起）。" },
  { id: "dune-f8", project: "dune", kind: "decision", content: "错误边界捕获异常并展示重试卡片（2025-09-02 起）。" },
];

const DOC_SEEDS: BenchDocSeed[] = [
  {
    id: "atlas-d1",
    project: "atlas",
    title: "Reconciliation Checkpoint Runbook",
    body: "Nightly reconciliation writes ledger checkpoints to table ledger_ckpt and keeps 45 day snapshots (2025-06-01).",
  },
  {
    id: "atlas-d2",
    project: "atlas",
    title: "Payout Dead-Letter Playbook",
    body: "Payout failures land in dead-letter queues with automatic requeue every 15 minutes and alert threshold 500 (2025-06-12).",
  },
  {
    id: "beacon-d1",
    project: "beacon",
    title: "Session Rotation and Reuse Detection Guide",
    body: "Refresh rotation stores token family hashes in Redis and flags reuse inside a 30 second grace window (2025-01-22).",
  },
  {
    id: "beacon-d2",
    project: "beacon",
    title: "SSO Federation and Device Trust Handbook",
    body: "SAML metadata feeds OIDC federation, while device posture checks enforce mTLS pinning with 120 second clock skew (2025-01-29).",
  },
  {
    id: "cinder-d1",
    project: "cinder",
    title: "Iceberg Compaction Runbook",
    body: "Iceberg compaction rewrites small files every 6 hours toward a 512 MB target size (2025-04-21).",
  },
  {
    id: "cinder-d2",
    project: "cinder",
    title: "Backfill Throttling and Retention Guide",
    body: "Backfills draw at most 40% cluster capacity while raw events keep 30 day retention until Glacier archival (2025-05-05).",
  },
  {
    id: "dune-d1",
    project: "dune",
    title: "主题令牌与暗色对比度",
    body: "工作台通过 CSS 变量维护主题令牌，暗色模式下正文对比度达到无障碍要求（2025-01-15 生效）。",
  },
  {
    id: "dune-d2",
    project: "dune",
    title: "离线草稿与三路合并",
    body: "IndexedDB 持久化本地草稿，网络恢复后按三路合并策略解决冲突（2025-01-28 冻结）。",
  },
];

/**
 * 知识更新：先写入旧事实，再通过 runtime.supersede() 生成新事实。
 * 旧事实进入 superseded 双时态状态，不再被检索索引；查询期望命中新事实且旧 ID 不出现。
 */
const UPDATE_SEEDS: BenchUpdateSeed[] = [
  {
    oldId: "atlas-u1-old",
    project: "atlas",
    kind: "decision",
    oldContent: "Receipt PDFs render with wkhtmltopdf on a dedicated worker.",
    newContent: "Receipt PDFs render with Playwright Chromium to support CSS grid layouts.",
    queries: [
      "receipt pdfs render current playwright",
      "receipt pdfs render latest chromium",
      "receipt pdfs render replaced wkhtmltopdf",
    ],
  },
  {
    oldId: "atlas-u2-old",
    project: "atlas",
    kind: "decision",
    oldContent: "Card fingerprints store as legacy SHA-1 digests.",
    newContent: "Card fingerprints store as keyed BLAKE3 digests in column fp_v2.",
    queries: [
      "card fingerprints blake3 fp_v2 current",
      "fingerprints keyed digests latest",
      "fingerprints sha-1 replaced blake3",
    ],
  },
  {
    oldId: "atlas-u3-old",
    project: "atlas",
    kind: "decision",
    oldContent: "Monthly statements ship through SMTP relay at 06:00 UTC.",
    newContent: "Monthly statements ship through SES API with DKIM signing at 07:00 UTC.",
    queries: ["statements ses dkim current", "statements smtp replaced ses dkim"],
  },
  {
    oldId: "atlas-u4-old",
    project: "atlas",
    kind: "decision",
    oldContent: "Throttle limits public clients at 120 requests per minute.",
    newContent: "Throttle limits public clients at 600 requests per minute per tenant.",
    queries: ["throttle tenant requests current", "throttle 120 replaced tenant"],
  },
  {
    oldId: "beacon-u1-old",
    project: "beacon",
    kind: "decision",
    oldContent: "Session IDs generate with UUIDv4.",
    newContent: "Session IDs generate with ULIDv2 for sortable prefix indexing.",
    queries: ["ulidv2 current sortable", "uuidv4 replaced ulidv2 prefix"],
  },
  {
    oldId: "beacon-u2-old",
    project: "beacon",
    kind: "decision",
    oldContent: "Verification emails go through SendGrid SMTP.",
    newContent: "Verification emails go through Resend HTTP API with idempotency headers.",
    queries: [
      "verification emails resend current",
      "verification sendgrid replaced resend headers",
      "emails resend latest idempotency",
    ],
  },
  {
    oldId: "beacon-u3-old",
    project: "beacon",
    kind: "decision",
    oldContent: "User profiles cache in Memcached for 1 hour.",
    newContent: "User profiles cache in Valkey for 10 minutes with stale-while-revalidate.",
    queries: ["profiles valkey current", "memcached replaced valkey stale-while-revalidate"],
  },
  {
    oldId: "beacon-u4-old",
    project: "beacon",
    kind: "decision",
    oldContent: "Requires 12 character passwords.",
    newContent: "Requires passphrases of at least 16 characters.",
    queries: [
      "passwords passphrases current",
      "12 character passwords replaced passphrases",
      "passphrases 16 characters latest",
    ],
  },
  {
    oldId: "cinder-u1-old",
    project: "cinder",
    kind: "decision",
    oldContent: "Spark jobs run on EMR clusters.",
    newContent: "Spark jobs run on Kubernetes with Kueue queues.",
    queries: ["spark kueue current", "spark emr replaced kubernetes", "spark kubernetes kueue latest"],
  },
  {
    oldId: "cinder-u2-old",
    project: "cinder",
    kind: "decision",
    oldContent: "Raw logs live in Elasticsearch.",
    newContent: "Raw logs live in ClickHouse with 30 day TTL.",
    queries: ["logs clickhouse current ttl", "logs elasticsearch replaced clickhouse"],
  },
  {
    oldId: "cinder-u3-old",
    project: "cinder",
    kind: "decision",
    oldContent: "Publishes metrics through StatsD.",
    newContent: "Publishes metrics through Prometheus remote write.",
    queries: ["metrics prometheus current", "metrics statsd replaced prometheus remote"],
  },
  {
    oldId: "cinder-u4-old",
    project: "cinder",
    kind: "decision",
    oldContent: "Orchestrates workflows with Airflow 2.",
    newContent: "Orchestrates workflows with Dagster assets.",
    queries: [
      "workflows dagster current",
      "workflows airflow replaced dagster assets",
      "orchestrates dagster latest assets",
    ],
  },
  {
    oldId: "dune-u1-old",
    project: "dune",
    kind: "decision",
    oldContent: "页面采用 Vue 2 选项式写法。",
    newContent: "页面采用 Vue 3 组合式写法与 script setup。",
    queries: ["当前 组合式 选项式 写法", "现在 组合式 选项式 替换", "最新 组合式 写法 选项式"],
  },
  {
    oldId: "dune-u2-old",
    project: "dune",
    kind: "decision",
    oldContent: "状态管理采用 Vuex。",
    newContent: "状态管理采用 Pinia 状态库。",
    queries: ["当前 pinia vuex 状态管理", "现在 pinia 状态库 替换", "最新 pinia vuex 状态管理"],
  },
  {
    oldId: "dune-u3-old",
    project: "dune",
    kind: "decision",
    oldContent: "样式方案采用 Less。",
    newContent: "样式方案采用 Sass 变量文件。",
    queries: ["当前 sass less 样式", "现在 sass 样式 替换"],
  },
  {
    oldId: "dune-u4-old",
    project: "dune",
    kind: "decision",
    oldContent: "构建工具采用 Webpack 5。",
    newContent: "构建工具采用 Vite 6 与依赖预构建。",
    queries: ["当前 vite webpack 构建", "现在 vite 构建 工具 替换"],
  },
];

// 信息抽取：单条事实/文档即可回答，期望精确命中目标 ID。
const INFORMATION_EXTRACTION_QUERIES: BenchmarkQuerySeed[] = [
  { query: "explain retry backoff jitter", project: "atlas", expectedIds: ["atlas-f1"] },
  { query: "which invoice idempotency redis", project: "atlas", expectedIds: ["atlas-f2"] },
  { query: "describe settlement rounding cent", project: "atlas", expectedIds: ["atlas-f3"] },
  { query: "what fraud scoring timeout", project: "atlas", expectedIds: ["atlas-f4"] },
  { query: "how webhook timestamp tolerance", project: "atlas", expectedIds: ["atlas-f5"] },
  { query: "explain onboarding kyb verification", project: "atlas", expectedIds: ["atlas-f6"] },
  { query: "which vat tax country", project: "atlas", expectedIds: ["atlas-f7"] },
  { query: "what cursor pagination", project: "atlas", expectedIds: ["atlas-f8"] },
  { query: "describe reconciliation ledger checkpoint", project: "atlas", expectedIds: ["atlas-d1"] },
  { query: "explain payout dead-letter requeue", project: "atlas", expectedIds: ["atlas-d2"] },
  { query: "explain access eddsa", project: "beacon", expectedIds: ["beacon-f1"] },
  { query: "which argon2id iterations", project: "beacon", expectedIds: ["beacon-f2"] },
  { query: "describe sanctioned denylist blocks", project: "beacon", expectedIds: ["beacon-f3"] },
  { query: "what totp webauthn passkeys", project: "beacon", expectedIds: ["beacon-f4"] },
  { query: "explain lockout credential", project: "beacon", expectedIds: ["beacon-f5"] },
  { query: "which kafka identity-audit", project: "beacon", expectedIds: ["beacon-f6"] },
  { query: "describe spiffe workload", project: "beacon", expectedIds: ["beacon-f7"] },
  { query: "what invitation revoke", project: "beacon", expectedIds: ["beacon-f8"] },
  { query: "explain rotation reuse family", project: "beacon", expectedIds: ["beacon-d1"] },
  { query: "describe saml oidc federation mtls", project: "beacon", expectedIds: ["beacon-d2"] },
  { query: "explain clickstream flink", project: "cinder", expectedIds: ["cinder-f1"] },
  { query: "which event_id watermark", project: "cinder", expectedIds: ["cinder-f2"] },
  { query: "describe manifests sse-kms", project: "cinder", expectedIds: ["cinder-f3"] },
  { query: "what duckdb parquet", project: "cinder", expectedIds: ["cinder-f4"] },
  { query: "how latency alerts lag", project: "cinder", expectedIds: ["cinder-f5"] },
  { query: "which avro registry", project: "cinder", expectedIds: ["cinder-f6"] },
  { query: "describe vacuum tombstone", project: "cinder", expectedIds: ["cinder-f7"] },
  { query: "what cost_center spend", project: "cinder", expectedIds: ["cinder-f8"] },
  { query: "how iceberg compaction", project: "cinder", expectedIds: ["cinder-d1"] },
  { query: "describe backfill throttling glacier", project: "cinder", expectedIds: ["cinder-d2"] },
  { query: "请问 表格 虚拟滚动", project: "dune", expectedIds: ["dune-f1"] },
  { query: "搜索框 防抖 如何 设置", project: "dune", expectedIds: ["dune-f2"] },
  { query: "通知中心 徽标 什么 规则", project: "dune", expectedIds: ["dune-f3"] },
  { query: "请问 编辑器 自动保存 失焦", project: "dune", expectedIds: ["dune-f4"] },
  { query: "分片 断点续传 如何 实现", project: "dune", expectedIds: ["dune-f5"] },
  { query: "图表 打印 清晰 什么 作用", project: "dune", expectedIds: ["dune-f6"] },
  { query: "懒加载 骨架屏 什么 作用", project: "dune", expectedIds: ["dune-f7"] },
  { query: "错误边界 重试卡片 什么 用途", project: "dune", expectedIds: ["dune-f8"] },
  { query: "主题令牌 对比度 如何 配置", project: "dune", expectedIds: ["dune-d1"] },
  { query: "离线草稿 三路合并 什么 机制", project: "dune", expectedIds: ["dune-d2"] },
];

// 时间推理：查询包含 when/before/after/how long/deadline/date 或中文时间词，并带唯一日期线索。
const TEMPORAL_QUERIES: BenchmarkQuerySeed[] = [
  { query: "when retry backoff jitter 2025-02-14", project: "atlas", expectedIds: ["atlas-f1"] },
  { query: "when invoice idempotency redis 2025-02-27", project: "atlas", expectedIds: ["atlas-f2"] },
  { query: "before 2025-03-12 settlement rounding cent", project: "atlas", expectedIds: ["atlas-f3"] },
  { query: "after 2025-03-25 fraud scoring timeout", project: "atlas", expectedIds: ["atlas-f4"] },
  { query: "how long webhook timestamp tolerance 2025-04-07", project: "atlas", expectedIds: ["atlas-f5"] },
  { query: "deadline onboarding kyb verification 2025-04-18", project: "atlas", expectedIds: ["atlas-f6"] },
  { query: "when vat tax country 2025-05-02", project: "atlas", expectedIds: ["atlas-f7"] },
  { query: "date cursor pagination rows 2025-05-15", project: "atlas", expectedIds: ["atlas-f8"] },
  { query: "when reconciliation ledger checkpoint 2025-06-01", project: "atlas", expectedIds: ["atlas-d1"] },
  { query: "how long payout dead-letter requeue 2025-06-12", project: "atlas", expectedIds: ["atlas-d2"] },
  { query: "when access eddsa 2025-02-05", project: "beacon", expectedIds: ["beacon-f1"] },
  { query: "when argon2id iterations memory 2025-02-19", project: "beacon", expectedIds: ["beacon-f2"] },
  { query: "before 2025-03-14 lockout credential", project: "beacon", expectedIds: ["beacon-f5"] },
  { query: "after 2025-03-27 sanctioned denylist", project: "beacon", expectedIds: ["beacon-f3"] },
  { query: "when totp webauthn 2025-04-10", project: "beacon", expectedIds: ["beacon-f4"] },
  { query: "deadline kafka retention 2025-04-23", project: "beacon", expectedIds: ["beacon-f6"] },
  { query: "how long spiffe workload 2025-05-06", project: "beacon", expectedIds: ["beacon-f7"] },
  { query: "when invitation revoke 2025-05-20", project: "beacon", expectedIds: ["beacon-f8"] },
  { query: "date rotation reuse 2025-01-22", project: "beacon", expectedIds: ["beacon-d1"] },
  { query: "how long saml oidc 2025-01-29", project: "beacon", expectedIds: ["beacon-d2"] },
  { query: "when clickstream flink 2025-01-13", project: "cinder", expectedIds: ["cinder-f1"] },
  { query: "when event_id watermark 2025-01-24", project: "cinder", expectedIds: ["cinder-f2"] },
  { query: "before 2025-02-06 manifests sse-kms encryption", project: "cinder", expectedIds: ["cinder-f3"] },
  { query: "after 2025-02-18 duckdb parquet", project: "cinder", expectedIds: ["cinder-f4"] },
  { query: "when latency alerts lag 2025-03-03", project: "cinder", expectedIds: ["cinder-f5"] },
  { query: "deadline avro registry 2025-03-17", project: "cinder", expectedIds: ["cinder-f6"] },
  { query: "when vacuum tombstone 2025-03-28", project: "cinder", expectedIds: ["cinder-f7"] },
  { query: "date cost_center spend 2025-04-09", project: "cinder", expectedIds: ["cinder-f8"] },
  { query: "how long iceberg compaction 2025-04-21", project: "cinder", expectedIds: ["cinder-d1"] },
  { query: "when backfill throttling glacier 2025-05-05", project: "cinder", expectedIds: ["cinder-d2"] },
  { query: "何时 表格 虚拟滚动 2025-02-11", project: "dune", expectedIds: ["dune-f1"] },
  { query: "哪一天 搜索框 防抖 2025-03-04", project: "dune", expectedIds: ["dune-f2"] },
  { query: "何时 通知中心 徽标 2025-04-09", project: "dune", expectedIds: ["dune-f3"] },
  { query: "2025-05-16 之前 自动保存 失焦 内容", project: "dune", expectedIds: ["dune-f4"] },
  { query: "何时 分片 断点续传 2025-06-23", project: "dune", expectedIds: ["dune-f5"] },
  { query: "何时 图表 打印 清晰 2025-07-08", project: "dune", expectedIds: ["dune-f6"] },
  { query: "何时 懒加载 骨架屏 2025-08-19", project: "dune", expectedIds: ["dune-f7"] },
  { query: "何时 错误边界 重试卡片 2025-09-02", project: "dune", expectedIds: ["dune-f8"] },
  { query: "哪一天 主题令牌 对比度 暗色 2025-01-15", project: "dune", expectedIds: ["dune-d1"] },
  { query: "2025-01-28 之后 离线草稿 三路合并", project: "dune", expectedIds: ["dune-d2"] },
];

/**
 * 跨会话推理：每个查询需要同时命中两条证据（事实 + 文档 / 两条事实）。
 * 这里用被更新事实的旧 ID 作为占位，构建查询时解析为 supersede 后的新 ID。
 */
const MULTI_SESSION_QUERIES: BenchmarkQuerySeed[] = [
  { query: "compare retry backoff jitter invoice idempotency", project: "atlas", expectedIds: ["atlas-f1", "atlas-f2"] },
  { query: "compare settlement rounding fraud scoring", project: "atlas", expectedIds: ["atlas-f3", "atlas-f4"] },
  { query: "compare webhook timestamp onboarding kyb", project: "atlas", expectedIds: ["atlas-f5", "atlas-f6"] },
  { query: "compare vat tax cursor pagination", project: "atlas", expectedIds: ["atlas-f7", "atlas-f8"] },
  { query: "combine reconciliation ledger payout dead-letter", project: "atlas", expectedIds: ["atlas-d1", "atlas-d2"] },
  { query: "relate retry backoff reconciliation checkpoint", project: "atlas", expectedIds: ["atlas-f1", "atlas-d1"] },
  { query: "relate idempotency redis payout dead-letter", project: "atlas", expectedIds: ["atlas-f2", "atlas-d2"] },
  { query: "between settlement rounding receipt pdfs", project: "atlas", expectedIds: ["atlas-f3", "atlas-u1-old"] },
  { query: "between fraud scoring fingerprints blake3", project: "atlas", expectedIds: ["atlas-f4", "atlas-u2-old"] },
  { query: "both statements dkim throttle requests", project: "atlas", expectedIds: ["atlas-u3-old", "atlas-u4-old"] },
  { query: "compare eddsa argon2id", project: "beacon", expectedIds: ["beacon-f1", "beacon-f2"] },
  { query: "compare sanctioned denylist totp webauthn", project: "beacon", expectedIds: ["beacon-f3", "beacon-f4"] },
  { query: "combine lockout credential kafka identity-audit", project: "beacon", expectedIds: ["beacon-f5", "beacon-f6"] },
  { query: "relate spiffe workload invitation revoke", project: "beacon", expectedIds: ["beacon-f7", "beacon-f8"] },
  { query: "both rotation reuse saml oidc", project: "beacon", expectedIds: ["beacon-d1", "beacon-d2"] },
  { query: "between eddsa refresh family", project: "beacon", expectedIds: ["beacon-f1", "beacon-d1"] },
  { query: "between argon2id posture mtls", project: "beacon", expectedIds: ["beacon-f2", "beacon-d2"] },
  { query: "compare denylist ulidv2 prefix", project: "beacon", expectedIds: ["beacon-f3", "beacon-u1-old"] },
  { query: "relate webauthn resend emails", project: "beacon", expectedIds: ["beacon-f4", "beacon-u2-old"] },
  { query: "combine valkey profiles passphrases", project: "beacon", expectedIds: ["beacon-u3-old", "beacon-u4-old"] },
  { query: "compare clickstream ingestion flink watermark event_id", project: "cinder", expectedIds: ["cinder-f1", "cinder-f2"] },
  { query: "compare manifests sse-kms duckdb parquet", project: "cinder", expectedIds: ["cinder-f3", "cinder-f4"] },
  { query: "combine latency alerts avro registry", project: "cinder", expectedIds: ["cinder-f5", "cinder-f6"] },
  { query: "relate vacuum tombstone cost_center spend", project: "cinder", expectedIds: ["cinder-f7", "cinder-f8"] },
  { query: "both iceberg compaction glacier retention", project: "cinder", expectedIds: ["cinder-d1", "cinder-d2"] },
  { query: "between clickstream rewrites small", project: "cinder", expectedIds: ["cinder-f1", "cinder-d1"] },
  { query: "between watermark throttling backfill", project: "cinder", expectedIds: ["cinder-f2", "cinder-d2"] },
  { query: "compare sse-kms kueue kubernetes", project: "cinder", expectedIds: ["cinder-f3", "cinder-u1-old"] },
  { query: "relate alerts clickhouse logs", project: "cinder", expectedIds: ["cinder-f5", "cinder-u2-old"] },
  { query: "combine prometheus metrics remote dagster workflows", project: "cinder", expectedIds: ["cinder-u3-old", "cinder-u4-old"] },
  { query: "比较 表格 虚拟滚动 搜索框 防抖", project: "dune", expectedIds: ["dune-f1", "dune-f2"] },
  { query: "比较 通知中心 徽标 自动保存 失焦", project: "dune", expectedIds: ["dune-f3", "dune-f4"] },
  { query: "结合 分片 断点续传 图表 打印", project: "dune", expectedIds: ["dune-f5", "dune-f6"] },
  { query: "结合 懒加载 骨架屏 错误边界 重试卡片", project: "dune", expectedIds: ["dune-f7", "dune-f8"] },
  { query: "比较 主题令牌 对比度 离线草稿 三路合并", project: "dune", expectedIds: ["dune-d1", "dune-d2"] },
  { query: "结合 表格 虚拟滚动 主题令牌", project: "dune", expectedIds: ["dune-f1", "dune-d1"] },
  { query: "结合 搜索框 防抖 离线草稿", project: "dune", expectedIds: ["dune-f2", "dune-d2"] },
  { query: "比较 通知中心 徽标 组合式 写法", project: "dune", expectedIds: ["dune-f3", "dune-u1-old"] },
  { query: "比较 自动保存 失焦 pinia 状态管理", project: "dune", expectedIds: ["dune-f4", "dune-u2-old"] },
  { query: "结合 sass vite 构建工具", project: "dune", expectedIds: ["dune-u3-old", "dune-u4-old"] },
];

// 弃答：查询词在语料中完全不存在，期望返回空或低置信度。
const ABSTENTION_QUERIES: BenchmarkQuerySeed[] = [
  { query: "quantum flux capacitor recipe", project: "atlas" },
  { query: "medieval cathedral flying buttress geometry", project: "atlas" },
  { query: "paleozoic trilobite fossil strata", project: "atlas" },
  { query: "mars rover wheel metallurgy", project: "atlas" },
  { query: "opera soprano vibrato training", project: "atlas" },
  { query: "deep sea anglerfish bioluminescence", project: "atlas" },
  { query: "baroque violin rosin formula", project: "atlas" },
  { query: "volcanic pumice quarry", project: "atlas" },
  { query: "antarctic ice core dating", project: "atlas" },
  { query: "tapestry dye pigment", project: "atlas" },
  { query: "neutrino detector cryostat design", project: "beacon" },
  { query: "byzantine mosaic grout tessera", project: "beacon" },
  { query: "coral reef polyp calcification", project: "beacon" },
  { query: "norse longship clinker hull", project: "beacon" },
  { query: "espresso crema extraction pressure", project: "beacon" },
  { query: "alpine tarn moraine survey", project: "beacon" },
  { query: "cello bow pernambuco wood", project: "beacon" },
  { query: "phosphor bronze bell tuning", project: "beacon" },
  { query: "lighthouse fresnel lens prism", project: "beacon" },
  { query: "desert dunes barchan migration", project: "beacon" },
  { query: "orchid mycorrhiza germination protocol", project: "cinder" },
  { query: "basalt columnar jointing fracture", project: "cinder" },
  { query: "silk moth sericin degumming", project: "cinder" },
  { query: "saxon ship burial rivets", project: "cinder" },
  { query: "supernova neutrino burst dynamics", project: "cinder" },
  { query: "lichen symbiosis photobiont", project: "cinder" },
  { query: "harpsichord quill plectrum voicing", project: "cinder" },
  { query: "permafrost methane clathrate", project: "cinder" },
  { query: "origami crease tessellation", project: "cinder" },
  { query: "abyssal sediment turbidite", project: "cinder" },
  { query: "量子 通量 电容器 配方", project: "dune" },
  { query: "南极 企鹅 迁徙 卫星 遥测", project: "dune" },
  { query: "哥特 教堂 飞扶壁 几何", project: "dune" },
  { query: "三叶虫 化石 碳酸盐 地层", project: "dune" },
  { query: "火星 漫游车 车轮 冶金", project: "dune" },
  { query: "歌剧 女高音 颤音 训练", project: "dune" },
  { query: "深海 鮟鱇 生物 发光", project: "dune" },
  { query: "巴洛克 小提琴 松香 配方", project: "dune" },
  { query: "火山 浮石 采石场", project: "dune" },
  { query: "冰芯 年代 测定", project: "dune" },
];

interface CategoryAccumulator {
  queries: number;
  positives: number;
  sumP3: number;
  sumR5: number;
  sumRR: number;
  multiTotal: number;
  multiHits: number;
  updateTotal: number;
  updateHits: number;
  abstentionTotal: number;
  abstentionHits: number;
  rejected: number;
  totalMs: number;
}

interface PolicyEvaluation {
  metrics: BenchmarkMetrics;
  byCategory: Record<BenchmarkCategory, CategoryBenchmarkMetrics>;
  abstentionAccuracy: number;
  multipleEvidenceHitRate: number;
  updateAccuracy: number;
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function createAccumulators(): Record<BenchmarkCategory, CategoryAccumulator> {
  const make = (): CategoryAccumulator => ({
    queries: 0,
    positives: 0,
    sumP3: 0,
    sumR5: 0,
    sumRR: 0,
    multiTotal: 0,
    multiHits: 0,
    updateTotal: 0,
    updateHits: 0,
    abstentionTotal: 0,
    abstentionHits: 0,
    rejected: 0,
    totalMs: 0,
  });
  return {
    "information-extraction": make(),
    "multi-session-reasoning": make(),
    "temporal-reasoning": make(),
    "knowledge-update": make(),
    abstention: make(),
  };
}

function buildCategoryMetrics(acc: CategoryAccumulator): CategoryBenchmarkMetrics {
  const metrics: CategoryBenchmarkMetrics = {
    queries: acc.queries,
    avgLatencyMs: round2(acc.totalMs / Math.max(1, acc.queries)),
  };
  if (acc.positives > 0) {
    metrics.precisionAt3 = round3(acc.sumP3 / acc.positives);
    metrics.recallAt5 = round3(acc.sumR5 / acc.positives);
    metrics.mrr = round3(acc.sumRR / acc.positives);
  }
  if (acc.multiTotal > 0) {
    metrics.multipleEvidenceHitRate = round3(acc.multiHits / acc.multiTotal);
  }
  if (acc.updateTotal > 0) {
    metrics.updateAccuracy = round3(acc.updateHits / acc.updateTotal);
  }
  if (acc.abstentionTotal > 0) {
    metrics.abstentionAccuracy = round3(acc.abstentionHits / acc.abstentionTotal);
    metrics.noiseRejectionRate = round3(acc.rejected / acc.abstentionTotal);
  }
  return metrics;
}

function buildBenchmarkQueries(newIdByOldId: Map<string, string>): BenchmarkQuery[] {
  const resolveId = (id: string): string => newIdByOldId.get(id) ?? id;
  const queries: BenchmarkQuery[] = [];

  for (const seed of INFORMATION_EXTRACTION_QUERIES) {
    queries.push({ ...seed, category: "information-extraction" });
  }
  for (const seed of TEMPORAL_QUERIES) {
    queries.push({ ...seed, category: "temporal-reasoning" });
  }
  for (const seed of MULTI_SESSION_QUERIES) {
    queries.push({
      ...seed,
      expectedIds: seed.expectedIds?.map(resolveId),
      category: "multi-session-reasoning",
      requiresAllEvidence: true,
    });
  }
  for (const pair of UPDATE_SEEDS) {
    const newId = newIdByOldId.get(pair.oldId);
    if (!newId) throw new Error(`Missing superseded fact id for ${pair.oldId}`);
    for (const query of pair.queries) {
      queries.push({
        query,
        project: pair.project,
        category: "knowledge-update",
        expectedIds: [newId],
        forbiddenIds: [pair.oldId],
      });
    }
  }
  for (const seed of ABSTENTION_QUERIES) {
    queries.push({ ...seed, category: "abstention" });
  }
  return queries;
}

function evaluatePolicy(
  engine: MemloomEngine,
  policy: "strict-v1" | "relaxed",
  queries: BenchmarkQuery[],
): PolicyEvaluation {
  engine.settings.update({ recallQuality: { policy } });

  const accumulators = createAccumulators();
  let sumP3 = 0;
  let sumR5 = 0;
  let sumRR = 0;
  let totalMs = 0;
  let positives = 0;
  let negatives = 0;
  let rejected = 0;

  for (const q of queries) {
    const t0 = performance.now();
    const hits = engine.search.search(q.query, { project: q.project, limit: 5, recordHit: false });
    const latencyMs = performance.now() - t0;
    totalMs += latencyMs;

    const acc = accumulators[q.category];
    acc.queries++;
    acc.totalMs += latencyMs;

    if (q.category === "abstention") {
      negatives++;
      acc.abstentionTotal++;
      const topScore = hits[0]?.normalizedScore ?? 0;
      if (hits.length === 0) {
        rejected++;
        acc.rejected++;
        acc.abstentionHits++;
      } else if (topScore < ABSTENTION_CONFIDENCE_CEILING) {
        acc.abstentionHits++;
      }
      continue;
    }

    positives++;
    acc.positives++;

    const isRelevant = (hit: SearchHit): boolean => {
      if (q.expectedIds && q.expectedIds.length > 0) {
        return q.expectedIds.includes(hit.id);
      }
      const text = `${hit.title}\n${hit.snippet}`.toLowerCase();
      return (q.expectedSnippets ?? []).some((kw) => text.includes(kw.toLowerCase()));
    };

    const top3Relevant = hits.slice(0, 3).filter(isRelevant).length;
    const p3 = hits.length > 0 ? top3Relevant / Math.min(3, Math.max(1, hits.length)) : 0;

    let r5: number;
    if (q.requiresAllEvidence && q.expectedIds && q.expectedIds.length > 0) {
      const top5Ids = new Set(hits.slice(0, 5).map((h) => h.id));
      const found = q.expectedIds.filter((id) => top5Ids.has(id)).length;
      r5 = found / q.expectedIds.length;
      acc.multiTotal++;
      if (found === q.expectedIds.length) acc.multiHits++;
    } else {
      r5 = hits.slice(0, 5).some(isRelevant) ? 1 : 0;
    }

    const firstRank = hits.findIndex(isRelevant);
    const rr = firstRank >= 0 ? 1 / (firstRank + 1) : 0;

    sumP3 += p3;
    sumR5 += r5;
    sumRR += rr;
    acc.sumP3 += p3;
    acc.sumR5 += r5;
    acc.sumRR += rr;

    const forbidden = q.forbiddenIds;
    if (forbidden && forbidden.length > 0) {
      acc.updateTotal++;
      const expectedNew = q.expectedIds?.[0];
      const hasNew = expectedNew ? hits.some((h) => h.id === expectedNew) : false;
      const hasForbidden = hits.some((h) => forbidden.includes(h.id));
      if (hasNew && !hasForbidden) acc.updateHits++;
    }
  }

  const byCategory = {} as Record<BenchmarkCategory, CategoryBenchmarkMetrics>;
  for (const category of BENCHMARK_CATEGORIES) {
    byCategory[category] = buildCategoryMetrics(accumulators[category]);
  }

  return {
    metrics: {
      precisionAt3: round3(positives > 0 ? sumP3 / positives : 0),
      recallAt5: round3(positives > 0 ? sumR5 / positives : 0),
      mrr: round3(positives > 0 ? sumRR / positives : 0),
      noiseRejectionRate: round3(negatives > 0 ? rejected / negatives : 0),
      avgLatencyMs: round2(totalMs / Math.max(1, queries.length)),
    },
    byCategory,
    abstentionAccuracy: byCategory.abstention.abstentionAccuracy ?? 0,
    multipleEvidenceHitRate: byCategory["multi-session-reasoning"].multipleEvidenceHitRate ?? 0,
    updateAccuracy: byCategory["knowledge-update"].updateAccuracy ?? 0,
  };
}

/**
 * Self-contained Bilingual Hybrid Recall & Prompt-Freeze Benchmark (`memloom bench`).
 * Spins up an isolated temp vault, seeds 76 records (60 indexed + 16 superseded) across 4 projects + personal preferences,
 * evaluates 200 queries over LongMemEval's five abilities under `strict-v1` vs `relaxed`,
 * and verifies session Snapshot Freeze determinism.
 */
export async function runRecallBenchmark(options?: {
  embeddingConfig?: EmbeddingSettingsConfig;
  fetcher?: typeof fetch;
}): Promise<RecallBenchmarkReport> {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-bench-"));
  try {
    const engine = new MemloomEngine(tmpRoot);

    for (const fact of [...PERSONAL_FACTS, ...FACT_SEEDS]) {
      engine.runtime.add({
        id: fact.id,
        content: fact.content,
        domain: fact.project,
        spaceId: fact.project,
        kind: fact.kind,
        tier: fact.tier,
        target: fact.target,
        importance: 0.88,
      });
    }

    for (const doc of DOC_SEEDS) {
      engine.docs.upsert({
        id: doc.id,
        title: doc.title,
        body: doc.body,
        project: doc.project,
        spaceId: doc.project,
      });
    }

    const newIdByOldId = new Map<string, string>();
    for (const pair of UPDATE_SEEDS) {
      engine.runtime.add({
        id: pair.oldId,
        content: pair.oldContent,
        domain: pair.project,
        spaceId: pair.project,
        kind: pair.kind,
        importance: 0.88,
      });
      const superseded = engine.runtime.supersede(pair.oldId, pair.newContent, {
        reason: "benchmark-knowledge-update",
        sourceAgent: "benchmark",
      });
      if (!superseded) throw new Error(`Benchmark supersede failed for ${pair.oldId}`);
      newIdByOldId.set(pair.oldId, superseded.current.id);
    }

    engine.search.rebuildIndex();

    const queries = buildBenchmarkQueries(newIdByOldId);
    const strictV1 = evaluatePolicy(engine, "strict-v1", queries);
    const relaxed = evaluatePolicy(engine, "relaxed", queries);
    engine.settings.update({ recallQuality: { policy: "strict-v1" } });

    // Verify Snapshot Freeze byte stability across two turns in the same session
    const v1 = engine.compileView({ project: "atlas", sessionId: "bench-sess-1", query: "retry backoff" });
    engine.runtime.add({ content: "Mid-session ephemeral observation", domain: "atlas", spaceId: "atlas", tier: "L1" });
    const v2 = engine.compileView({ project: "atlas", sessionId: "bench-sess-1", query: "invoice idempotency" });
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
      dense = evaluatePolicy(engine, "strict-v1", queries).metrics;
    }

    engine.queue.stop();

    const corpusSize = PERSONAL_FACTS.length + FACT_SEEDS.length + DOC_SEEDS.length + UPDATE_SEEDS.length * 2;
    const positiveQueries = queries.filter((q) => q.category !== "abstention").length;
    const negativeQueries = queries.length - positiveQueries;

    return {
      generatedAt: nowIso(),
      corpusSize,
      totalQueries: queries.length,
      positiveQueries,
      negativeQueries,
      byCategory: strictV1.byCategory,
      categoryLabels: { ...BENCHMARK_CATEGORY_LABELS },
      abstentionAccuracy: strictV1.abstentionAccuracy,
      multipleEvidenceHitRate: strictV1.multipleEvidenceHitRate,
      updateAccuracy: strictV1.updateAccuracy,
      snapshotFreezeStable,
      metrics: {
        strictV1: strictV1.metrics,
        relaxed: relaxed.metrics,
        ...(dense ? { dense } : {}),
      },
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

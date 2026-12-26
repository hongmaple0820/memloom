import type { RecordCollection, SyncRecordBase } from "./store/repository.js";
import type { StorageScopeKind } from "./store/storage-scope.js";

export type DocumentStatus = "active" | "stale" | "archived";
export type MemoryTier = "L0" | "L1" | "L2" | "L3";
export type MemorySpaceKind = "persona" | "project" | "topic" | "legacy";
export type WriteGatePolicy = "smart_gate" | "confirm_all" | "auto" | "readonly";
export type RotStatus = "healthy" | "drifted" | "missing" | "suspect_stale";
export type MainStrategyId = "three-tier" | "general";

export interface RotGitChurnInfo {
  commits: number;
  linesChanged: number;
  latestCommitSubject: string;
  latestCommitSha: string;
}

export interface LlmWorkerConfig {
  provider: "none" | "ollama" | "openai-compatible";
  endpoint: string;
  model: string;
  apiKeyEnvVar: string;
  timeoutMs: number;
  features: {
    semanticDistill: boolean;
    contradictionCheck: boolean;
    sleepSynthesis: boolean;
    skillBacktest: boolean;
  };
}

export interface SpaceRecord extends SyncRecordBase {
  collection: "spaces";
  name: string;
  description: string;
  kind: MemorySpaceKind;
  recallEnabled: boolean;
  writePolicy: WriteGatePolicy;
  providerId?: string;
  providerConfig?: Record<string, string | number | boolean>;
  workspacePath?: string;
  tags: string[];
  autoSeededAt?: string;
}

export interface DocumentIndexEntry {
  id: string;
  title: string;
  description: string;
  status: DocumentStatus;
  tier?: MemoryTier;
  spaceId?: string;
  filename: string;
  relativePath: string;
  project?: string;
  domain?: string;
  tags: string[];
  links: string[];
  sourcePaths: string[];
  sessionIds: string[];
  sourceAgent: string;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt?: string;
  revision: number;
  contentHash: string;
  sizeBytes: number;
  rotStatus?: RotStatus;
  suggestedAnchors?: Record<string, string>;
  rotReason?: string;
  rotGitChurn?: RotGitChurnInfo;
  brokenSymbols?: string[];
}

export interface MemoryDocument extends DocumentIndexEntry {
  body: string;
}

export interface NoteRecord extends SyncRecordBase {
  collection: "notes";
  title: string;
  description: string;
  body: string;
  status: DocumentStatus;
  domain: string;
  spaceId?: string;
  filename?: string;
  tags: string[];
  links: string[];
  anchors: string[];
  sessionIds: string[];
  sourceAgent: string;
  contentHash: string;
  lastAccessedAt?: string;
  rotStatus?: RotStatus;
  suggestedAnchors?: Record<string, string>;
  rotReason?: string;
  rotGitChurn?: RotGitChurnInfo;
  brokenSymbols?: string[];
}

export interface UpsertDocumentInput {
  id?: string;
  title: string;
  description?: string;
  body: string;
  project?: string;
  domain?: string;
  spaceId?: string;
  tags?: string[];
  sourcePaths?: string[];
  anchors?: string[];
  sessionIds?: string[];
  sourceAgent?: string;
  status?: DocumentStatus;
  expectedRevision?: string;
}

export type FactKind = "fact" | "preference" | "decision" | "pitfall" | "guardrail" | "goal" | "contact";
export type FactValidity = "active" | "stale" | "superseded";

export interface RuntimeMemoryEntry {
  id: string;
  content: string;
  project?: string;
  domain?: string;
  spaceId?: string;
  tier: MemoryTier;
  kind: FactKind;
  validity: FactValidity;
  validFrom: string;
  validUntil?: string;
  supersededBy?: string;
  anchors: string[];
  branches?: string[];
  tags: string[];
  importance: number;
  pinned?: boolean;
  target: "memory" | "user";
  sourceAgent: string;
  createdAt: string;
  updatedAt: string;
  contentHash: string;
  rev?: number;
  rotStatus?: RotStatus;
  suggestedAnchors?: Record<string, string>;
  rotReason?: string;
  rotGitChurn?: RotGitChurnInfo;
  brokenSymbols?: string[];
}

export interface FactRecord extends SyncRecordBase {
  collection: "facts";
  content: string;
  domain: string;
  spaceId?: string;
  tier?: MemoryTier;
  kind: FactKind;
  validity: FactValidity;
  validFrom: string;
  validUntil?: string;
  supersededBy?: string;
  anchors: string[];
  branches?: string[];
  tags: string[];
  importance: number;
  pinned: boolean;
  target: "memory" | "user";
  sourceAgent: string;
  contentHash: string;
  rotStatus?: RotStatus;
  suggestedAnchors?: Record<string, string>;
  rotReason?: string;
  rotGitChurn?: RotGitChurnInfo;
  brokenSymbols?: string[];
}

export type TaskStatus = "todo" | "in_progress" | "blocked" | "done" | "cancelled";
export type TaskPriority = "p0" | "p1" | "p2" | "p3";

export interface ProjectTask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  project: string;
  workspacePath?: string;
  sourceAgent: string;
  nextStep?: string;
  blockers?: string[];
  linkedDocIds?: string[];
  linkedSessionIds?: string[];
  externalId?: string;
  createdAt: string;
  updatedAt: string;
  rev?: number;
}

export interface TaskRecord extends SyncRecordBase {
  collection: "tasks";
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  domain: string;
  workspacePath?: string;
  sourceAgent: string;
  nextStep?: string;
  blockers: string[];
  linkedDocIds: string[];
  linkedSessionIds: string[];
  externalId?: string;
}

export interface SessionTurn {
  role: "user" | "assistant" | "system";
  text: string;
  timestamp?: string;
}

export interface SessionSnapshot {
  id: string;
  title: string;
  project: string;
  workspacePath?: string;
  sourceAgent: string;
  externalSessionId?: string;
  summary: string;
  decisions: string[];
  openItems: string[];
  touchedFiles: string[];
  recentTurns: SessionTurn[];
  createdAt: string;
  updatedAt: string;
  rev?: number;
}

export interface SessionRecord extends SyncRecordBase {
  collection: "sessions";
  title: string;
  domain: string;
  workspacePath?: string;
  sourceAgent: string;
  externalSessionId?: string;
  summary: string;
  decisions: string[];
  openItems: string[];
  touchedFiles: string[];
  recentTurns: SessionTurn[];
}

export interface SessionIndexEntry {
  id: string;
  title: string;
  project: string;
  workspacePath?: string;
  sourceAgent: string;
  externalSessionId?: string;
  summary: string;
  openItemCount: number;
  createdAt: string;
  updatedAt: string;
  filename: string;
}

export type InboxItemKind = "fact" | "note" | "task";
export type InboxStatus = "pending" | "accepted" | "dismissed";

export interface InboxRecord extends SyncRecordBase {
  collection: "inbox";
  kind: InboxItemKind;
  title: string;
  content: string;
  domain: string;
  factKind?: FactKind;
  tags: string[];
  anchors: string[];
  confidence: number;
  reason: string;
  sourceAgent: string;
  sourceSessionId?: string;
  status: InboxStatus;
  promotedRecordId?: string;
}

export interface SyncRemoteConfig {
  provider: "none" | "git" | "s3" | "webdav" | "folder";
  enabled: boolean;
  label?: string;
  remoteUrl?: string;
  branch?: string;
  remoteSubdir?: string;
  endpoint?: string;
  bucket?: string;
  region?: string;
  folderPath?: string;
  e2eeEnabled: boolean;
  autoSyncMinutes?: number;
  lastSyncedAt?: string;
}

export interface ExtractorConfig {
  mode: "rules" | "llm";
  baseUrl?: string;
  model?: string;
  apiKeyEnvVar?: string;
}

export interface EmbeddingSettingsConfig {
  provider: "none" | "ollama" | "openai-compatible";
  endpoint: string;
  model: string;
  apiKeyEnvVar: string;
}

export interface RecallQualityConfig {
  policy: "strict-v1" | "relaxed";
  lowScoreThreshold: number;
  highScoreThreshold: number;
  maxMediumResults: number;
}

export interface StrategyEnhancementsConfig {
  snapshotFreeze: boolean;
  branchVisibility: boolean;
  autoCapture: boolean;
  subagentIsolation: boolean;
}

export interface SkillsEvolutionSettings {
  enabled: boolean;
  allowCreate: boolean;
  allowUpdate: boolean;
  autoBacktest: boolean;
  autoAdopt: boolean;
  autoAdoptDailyLimit: number;
  targetScope: "user" | "project" | "storage";
}

export interface PrivacyConfig {
  redactSecrets: boolean;
  redactPrivateIps: boolean;
}

export interface TierBudgetConfig {
  l0BudgetBytes: number;
  l1BudgetBytes: number;
  l2BudgetBytes: number;
  autoSleepConsolidate: boolean;
}

export interface UpdatesSettingsConfig {
  autoCheck: boolean;
  autoSyncRuntime: boolean;
  checkIntervalHours: number;
  channel: "stable" | "next";
  skippedVersion?: string;
  lastCheckedAt?: string;
  lastAutoUpdatedAt?: string;
}

export interface MemloomSettings {
  version: 3;
  locale: "auto" | "zh-CN" | "en";
  contextBudgetChars: number;
  strategy: "layered" | "compact" | "manual";
  mainStrategy: MainStrategyId;
  enhancements: StrategyEnhancementsConfig;
  writePolicy: WriteGatePolicy;
  tiers: TierBudgetConfig;
  embedding: EmbeddingSettingsConfig;
  recallQuality: RecallQualityConfig;
  skillsEvolution: SkillsEvolutionSettings;
  excludedWorkspaces: string[];
  lastSleepAt?: string;
  privacy: PrivacyConfig;
  extractor: ExtractorConfig;
  llmWorker: LlmWorkerConfig;
  sync: SyncRemoteConfig;
  updates: UpdatesSettingsConfig;
  updatedAt: string;
}

export type SearchResultKind = "document" | "runtime" | "task" | "session" | "space";

export interface SearchScoreBreakdown {
  lexical: number;
  vector: number;
  graph: number;
  vitality: number;
}

export interface SearchHit {
  kind: SearchResultKind;
  id: string;
  title: string;
  snippet: string;
  project?: string;
  spaceId?: string;
  tier?: MemoryTier;
  score: number;
  normalizedScore?: number;
  confidenceBand?: "high" | "medium" | "low";
  scoreBreakdown?: SearchScoreBreakdown;
  updatedAt: string;
  meta?: Record<string, unknown>;
}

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

export interface CompiledContextView {
  project?: string;
  workspacePath?: string;
  gitBranch?: string;
  recallReason?: string;
  mainStrategy?: MainStrategyId;
  snapshotFrozen?: boolean;
  driftedExcludedCount?: number;
  teamFactsCount?: number;
  teamDocsCount?: number;
  generatedAt: string;
  charBudget: number;
  l0Facts?: RuntimeMemoryEntry[];
  l1Facts?: RuntimeMemoryEntry[];
  tierStats?: TierWatermarkStats;
  excludedBySpaceCount?: number;
  runtimeFacts: RuntimeMemoryEntry[];
  activeTasks: ProjectTask[];
  relevantDocs: Array<{
    id: string;
    title: string;
    description: string;
    project?: string;
    excerpt: string;
    updatedAt: string;
  }>;
  latestSessions: SessionIndexEntry[];
  renderedMarkdown: string;
}

export type AuditChannel =
  | "mcp"
  | "hook"
  | "dsh-native"
  | "dsh-rpc"
  | "orca-panel"
  | "studio"
  | "cli"
  | "internal";

export interface MemoryReceipt {
  id: string;
  timestamp: string;
  operation:
    | "remember"
    | "supersede"
    | "save_doc"
    | "search"
    | "compile_view"
    | "pack_import"
    | "sync"
    | "anti_rot"
    | "negative_feedback"
    | "memory_adoption"
    | "auto_sync"
    | "auto_update"
    | "contradiction"
    | "task_upsert"
    | "handoff_save"
    | "inbox_add"
    | "open_workbench"
    | "noise_blocked"
    | "tool_call";
  targetSpace: string;
  tier?: MemoryTier;
  recordId?: string;
  summary: string;
  redactedCount?: number;
  spilledCount?: number;
  blockedCount?: number;
  blockedReason?: string;
  blockedSamples?: Array<{ reason: string; preview: string }>;
  hitCount?: number;
  hitIds?: string[];
  sourceAgent: string;
  sessionId?: string;
  toolName?: string;
  channel?: AuditChannel;
  durationMs?: number;
  ok?: boolean;
}

export interface AuditHostSummary {
  sourceAgent: string;
  totalCalls: number;
  readCalls: number;
  writeCalls: number;
  errorCalls: number;
  lastActiveAt: string;
  channels: AuditChannel[];
  lastOperation: string;
}

export interface AuditStatsSummary {
  totalReceipts: number;
  uniqueHosts: number;
  errorCount: number;
  blockedCount?: number;
  byHost: AuditHostSummary[];
  byChannel: Record<string, number>;
}

export interface DetectedAgent {
  id: string;
  name: string;
  detected: boolean;
  installed: boolean;
  configPath: string;
  capabilities: string[];
  notes?: string;
}

export interface VaultPaths {
  home: string;
  storageScope?: StorageScopeKind;
  stateDir: string;
  memloomStateDir: string;
  vaultMetaPath: string;
  settingsPath: string;
  metaExtPath: string;
  searchCachePath: string;
  embeddingsDir: string;
  turnAuditPath: string;
  sessionSnapshotsStateDir: string;
  machinePath: string;
  tombstonesPath: string;
  runtimeIndexPath: string;
  reviewLedgerPath: string;
  providersConfigPath: string;
  syncBasePath: string;
  recordsDir: string;
  oplogDir: string;
  exportsDir: string;
  indexDir: string;
  backupsDir: string;
  // dsh-mnemon 100% compatible authoritative directories & files
  runtimeDir: string;
  runtimeJsonPath: string;
  runtimeLockPath: string;
  runtimeArchivedDir: string;
  runtimeMdPath: string;
  userMdPath: string;
  documentsDir: string;
  documentsLockPath: string;
  activeDocsDir: string;
  archivedDocsDir: string;
  documentsIndexPath: string;
  dataDir: string;
  spacesRegistryPath: string;
  skillsDir: string;
  // Legacy v1/v2 migration lookup paths
  legacyRecordsDir: string;
  legacyOplogDir: string;
  legacySqlitePath: string;
  sqlitePath: string;
  tasksDir: string;
  tasksJsonPath: string;
  tasksMdPath: string;
  sessionsDir: string;
  sessionSnapshotsDir: string;
  sessionsIndexPath: string;
}

export type { RecordCollection, SyncRecordBase, StorageScopeKind };

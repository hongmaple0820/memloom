import {
  AGENT_CAPABILITIES,
  configureAgent,
  detectInstalledAgents,
  doctorAgents,
  getAgentCapability,
  isEphemeralNodeBinary,
  probeAgentPlatform,
  smokeTestAgentPlatform,
  resolveSharedHookBinary,
  resolveSharedMcpBinary,
  resolveStableNodeBinary,
  resolveWorkBuddyDirs,
  type AgentCapabilityProfile,
  type AgentConnectionResult,
  type AgentDoctorCheck,
  type AgentPluginKind,
  type AgentProbeResult,
  type AgentSmokeResult,
  type AgentUiSurfaceMode,
  type EffectivenessState,
  type SupportedAgentId,
} from "./agents/connector.js";
import { atomicWriteFileSync, ensureVaultLayout, getVaultPaths, normalizeProjectKey, nowIso } from "./config.js";
import { AntiRotEngine, type AntiRotAlert, type AntiRotScanReport } from "./engine/anti-rot.js";
import { BackgroundWorkerQueue, type BackgroundQueueStatus } from "./engine/background-queue.js";
import { BackupManager } from "./engine/backup.js";
import { runRecallBenchmark, type BenchmarkMetrics, type RecallBenchmarkReport } from "./engine/benchmark.js";
import { WorkspaceBootstrapper, isInternalOrEphemeralWorkspace, type BootstrapOptions, type BootstrapReport } from "./engine/bootstrap.js";
import { ContextCompiler, type CompileViewOptions } from "./engine/compiler.js";
import { buildShinglesHelper, jaccardSimilarity, MemoryConsolidator, type ConsolidateOptions, type ConsolidateReport } from "./engine/consolidator.js";
import { DenseEmbeddingEngine } from "./engine/embedding-provider.js";
import { extractEntities, type EntitySummary } from "./engine/entities.js";
import {
  diagnoseNoiseText,
  distillTextToInbox,
  extractByLocalRules,
  extractByLocalRulesWithTrace,
  isNoisyMemoryText,
  type BlockedMemoryCandidate,
  type ExtractionReport,
  type NoiseCheckResult,
  type NoiseRejectionReason,
} from "./engine/extractor.js";
import { detectGitBranch } from "./engine/git-branch.js";
import { buildKnowledgeGraph, getFactLineage, type KnowledgeGraphPayload, type LineageNode } from "./engine/graph.js";
import {
  BackgroundLlmWorker,
  type DetectedConflictItem,
  type LlmWorkerStatusView,
} from "./engine/llm-worker.js";
import { SleepConsolidator, type SleepCycleReport, type TierSpillReport } from "./engine/sleep.js";
import { cosineSimilarity, embedTextLocal } from "./engine/vectors.js";
import { importFromClaudeCode, type ClaudeImportReport } from "./importers/claude.js";
import { importFromCodex, type CodexImportReport } from "./importers/codex.js";
import { importFromDsh, type DshImportOptions, type DshImportReport } from "./importers/dsh.js";
import { importFromMnemon, type MnemonImportReport } from "./importers/mnemon.js";
import {
  MemoryProviderRegistry,
  PROVIDER_CATALOG,
  type ProviderConnectionView,
  type RemoteMemoryHit,
  type RemoteProviderId,
} from "./providers/index.js";
import { redactText, scanSecrets } from "./security/redactor.js";
import {
  SkillEvalEngine,
  type BacktestRun,
  type EvalCase,
} from "./skills/evals.js";
import {
  MAX_SKILL_MD_BYTES,
  SkillLedgerStore,
  triageSkillSuggestion,
  type RecordedTrajectory,
  type SkillDraftRecord,
  type SkillSuggestionRecord,
  type SkillVersionMeta,
  type TrashSkillEntry,
} from "./skills/ledger.js";
import {
  SkillHubManager,
  type FullSkill,
  type SkillEcosystem,
  type SkillEvolutionCandidate,
  type SkillIntegrityCheckResult,
  type SkillSummary,
} from "./skills/manager.js";
import {
  computeSkillDirectoryMerkleHash,
  computeSkillTreeMerkleHash,
  isSafeRelativeSkillPath,
  MARKET_CATEGORIES,
  reconcileInstallStates,
  runStaticSecurityAudit,
  SkillMarketClient,
  verifySkillTreeMerkleLock,
  type MarketCategoryId,
  type MarketInstallState,
  type MarketSecurityFinding,
  type MarketSkillItem,
  type MarketSkillPreview,
  type MarketSourceEntry,
  type MarketStaticAuditReport,
  type SkillTreeMerkleVerifyResult,
} from "./skills/market.js";
import { RevisionConflictError, withFileLock, withFileLockSync } from "./store/file-lock.js";
import { InboxStore } from "./store/inbox.js";
import { migrateV1ToV2IfNeeded, type MigrationReport } from "./store/migrate.js";
import {
  OriginalHistoryStore,
  type OriginalHistoryEntry,
  type OriginalHistorySearchHit,
  type OriginalHistorySyncResult,
} from "./store/original-history.js";
import { getOrCreateVaultMeta, RecordRepository, type VaultMetaFile } from "./store/repository.js";
import { RuntimeMemoryStore } from "./store/runtime.js";
import { lexicalSearchTokens, SearchEngine } from "./store/search.js";
import { SessionStore } from "./store/sessions.js";
import { SettingsStore } from "./store/settings.js";
import { MemorySpaceStore, type LegacyIsolationReport, type SpaceSummary, type UpsertSpaceInput } from "./store/spaces.js";
import {
  inspectStorageScope,
  resolveEffectiveStorageRoot,
  switchStorageScope,
  type StorageScopeKind,
  type StorageScopeStatus,
} from "./store/storage-scope.js";
import { TaskStore } from "./store/tasks.js";
import { loadWorkspaceTeamPack, scaffoldTeamPack, type TeamPackData } from "./store/team-pack.js";
import { TurnAuditStore } from "./store/turn-audit.js";
import { DiagnosticsLog, type DiagnosticEntry } from "./store/diagnostics.js";
import { DocumentVault } from "./store/vault.js";
import { CredentialsStore } from "./sync/credentials.js";
import { decryptOrPassThrough, encryptPayload } from "./sync/crypto.js";
import {
  createSyncDriver,
  FolderSyncDriver,
  GitSyncDriver,
  S3SigV4SyncDriver,
  WebDavSyncDriver,
  type SyncRemoteDriver,
} from "./sync/drivers.js";
import { CloudSyncEngine, type RemoteDiffPreview, type SyncRunReport } from "./sync/engine.js";
import {
  decodeZipArchive,
  encodeZipArchive,
  MnemonPackManager,
  type MnemonPackImportReport,
  type MnemonPackManifest,
  type MnemonPackPreview,
  type MnemonPackScope,
} from "./sync/mnemon-pack.js";
import { ReviewLedgerStore, type ReviewPlanOperation, type ReviewPlanRecord } from "./sync/review-ledger.js";
import type { AuditChannel, DetectedAgent, FactKind, InboxRecord, MemoryTier, RuntimeMemoryEntry, SearchResultKind, VaultPaths } from "./types.js";

export * from "./types.js";
export * from "./config.js";
export { ulid } from "./store/ulid.js";
export { RevisionConflictError, withFileLockSync, withFileLock } from "./store/file-lock.js";
export {
  inspectStorageScope,
  switchStorageScope,
  resolveEffectiveStorageRoot,
  type StorageScopeStatus,
};
export { RecordRepository, getOrCreateVaultMeta } from "./store/repository.js";
export { InboxStore } from "./store/inbox.js";
export { DocumentVault } from "./store/vault.js";
export { RuntimeMemoryStore } from "./store/runtime.js";
export { SettingsStore } from "./store/settings.js";
export { MemorySpaceStore, type SpaceSummary, type UpsertSpaceInput, type LegacyIsolationReport } from "./store/spaces.js";
export { TaskStore } from "./store/tasks.js";
export { SessionStore } from "./store/sessions.js";
export { SearchEngine, lexicalSearchTokens } from "./store/search.js";
export { TurnAuditStore } from "./store/turn-audit.js";
export { DiagnosticsLog, type DiagnosticEntry } from "./store/diagnostics.js";
export { AntiRotEngine, parseCodeAnchor, type AntiRotAlert, type AntiRotScanReport } from "./engine/anti-rot.js";
export { BackgroundWorkerQueue, type BackgroundQueueStatus } from "./engine/background-queue.js";
export { BackgroundLlmWorker, type DetectedConflictItem, type LlmWorkerStatusView } from "./engine/llm-worker.js";
export { runRecallBenchmark, type BenchmarkMetrics, type RecallBenchmarkReport } from "./engine/benchmark.js";
export { loadWorkspaceTeamPack, scaffoldTeamPack, type TeamPackData } from "./store/team-pack.js";
export {
  buildDashboardPayload,
  createMemloomDispatcher,
  loadWorkbenchHtml,
  type MemloomToolDispatcher,
  type MemloomToolResult,
} from "./mcp/dispatcher.js";
export {
  startStudioServer,
  type RunningStudioServer,
  type StudioServerOptions,
} from "./web/studio-server.js";
export {
  clearStudioSession,
  detectHostUiSupport,
  ensureStudioServer,
  getStudioSessionPath,
  normalizeSourceAgent,
  normalizeStudioTab,
  openUrlInBrowser,
  probeStudioSession,
  readStudioSession,
  type EnsureStudioOptions,
  type EnsureStudioResult,
  type HostUiContext,
  type HostUiSupportResult,
  type StudioSessionRecord,
} from "./web/studio-launcher.js";
export {
  DSH_MEMLOOM_CHANNEL,
  DSH_MEMLOOM_PANEL_ID,
  type ClientConnectionHandle as DshClientConnectionHandle,
  type DshBridgeConfig,
  type DshClientContext,
  type DshHostContext,
  type DshToolDefinition,
  type DshToolsService,
  type HostConnectionHandle as DshHostConnectionHandle,
  type HostRpcHandler as DshHostRpcHandler,
  type RpcError as DshRpcError,
  type RpcResult as DshRpcResult,
} from "./dsh-bridge/dsh-types.js";
export {
  createDshBridgeMessageHandler,
  injectDshBridgeMeta,
  type DshBridgeMessageRequest,
} from "./dsh-bridge/bridge-core.js";
export {
  registerDshMemloomRpc,
  registerDshMemloomTools,
  type RegisteredDshMemloomRpc,
  type RegisteredDshMemloomTools,
} from "./dsh-bridge/host.js";
export {
  createMemloomPlugin,
  MemloomPlugin,
  MemloomPlugin as default,
  type MemloomDualPluginInstance,
  type OpenCodeMagpiePluginContext,
  type OpenCodeMagpieToolDef,
} from "./opencode-magpie/plugin.js";
export {
  buildMagpieDashboardPayload,
  buildMagpieLiveSnapshot,
  DEFAULT_MAGPIE_STUDIO_PORT,
  processOpenStudioRequest,
  startMagpieHostLoop,
  writeMagpieLiveFile,
  type MagpieLiveSnapshot,
  type MagpieOpenStudioRequest,
  type MagpieStudioRuntimeMeta,
} from "./opencode-magpie/magpie-hooks.js";
export {
  createOrcaBridgeRuntime,
  default as activateOrcaWorker,
  deactivate as deactivateOrcaWorker,
  type OrcaBridgeRuntime,
  type OrcaHostPanelRpcPayload,
  type OrcaPluginApi,
} from "./orca-bridge/worker.js";
export { detectGitBranch } from "./engine/git-branch.js";
export {
  formatSessionStartResponse,
  normalizeHookAgentId,
  parseTranscriptDigest,
  runSessionStart,
  runSessionStop,
  type HookAgentId,
  type UniversalHookInput,
} from "./hooks/runtime.js";
export { DenseEmbeddingEngine } from "./engine/embedding-provider.js";
export {
  MemoryProviderRegistry,
  PROVIDER_CATALOG,
  type RemoteProviderId,
  type ProviderConnectionView,
  type RemoteMemoryHit,
} from "./providers/index.js";
export { ContextCompiler } from "./engine/compiler.js";
export { BackupManager } from "./engine/backup.js";
export { MemoryConsolidator } from "./engine/consolidator.js";
export { SleepConsolidator, type SleepCycleReport, type TierSpillReport } from "./engine/sleep.js";
export { WorkspaceBootstrapper, type BootstrapOptions, type BootstrapReport } from "./engine/bootstrap.js";
export { extractEntities, type EntitySummary } from "./engine/entities.js";
export {
  SkillHubManager,
  SkillLedgerStore,
  SkillEvalEngine,
  SkillMarketClient,
  MARKET_CATEGORIES,
  reconcileInstallStates,
  runStaticSecurityAudit,
  computeSkillTreeMerkleHash,
  computeSkillDirectoryMerkleHash,
  verifySkillTreeMerkleLock,
  triageSkillSuggestion,
  isSafeRelativeSkillPath,
  MAX_SKILL_MD_BYTES,
  type SkillSummary,
  type FullSkill,
  type SkillEcosystem,
  type SkillEvolutionCandidate,
  type SkillIntegrityCheckResult,
  type RecordedTrajectory,
  type SkillSuggestionRecord,
  type SkillDraftRecord,
  type SkillVersionMeta,
  type TrashSkillEntry,
  type EvalCase,
  type BacktestRun,
  type MarketCategoryId,
  type MarketInstallState,
  type MarketSecurityFinding,
  type MarketSkillItem,
  type MarketSkillPreview,
  type MarketSourceEntry,
  type MarketStaticAuditReport,
  type SkillTreeMerkleVerifyResult,
};
export {
  OriginalHistoryStore,
  type OriginalHistoryEntry,
  type OriginalHistorySearchHit,
  type OriginalHistorySyncResult,
};
export { embedTextLocal, cosineSimilarity } from "./engine/vectors.js";
export { buildKnowledgeGraph, getFactLineage } from "./engine/graph.js";
export {
  diagnoseNoiseText,
  distillTextToInbox,
  extractByLocalRules,
  extractByLocalRulesWithTrace,
  isNoisyMemoryText,
  type BlockedMemoryCandidate,
  type NoiseCheckResult,
  type NoiseRejectionReason,
} from "./engine/extractor.js";
export { isEphemeralSpaceId, isInternalOrEphemeralWorkspace } from "./engine/bootstrap.js";
export { redactText, scanSecrets } from "./security/redactor.js";
export {
  AGENT_CAPABILITIES,
  detectInstalledAgents,
  configureAgent,
  doctorAgents,
  getAgentCapability,
  isEphemeralNodeBinary,
  patchOrcaPluginMcp,
  probeAgentPlatform,
  smokeTestAgentPlatform,
  resolveSharedMcpBinary,
  resolveSharedHookBinary,
  resolveStableNodeBinary,
  resolveWorkBuddyDirs,
  type SupportedAgentId,
  type AgentCapabilityProfile,
  type AgentPluginKind,
  type AgentUiSurfaceMode,
  type AgentConnectionResult,
  type AgentDoctorCheck,
  type AgentProbeResult,
  type AgentSmokeResult,
  type EffectivenessState,
} from "./agents/connector.js";
export {
  CloudSyncEngine,
  MnemonPackManager,
  ReviewLedgerStore,
  encodeZipArchive,
  decodeZipArchive,
  CredentialsStore,
  encryptPayload,
  decryptOrPassThrough,
  createSyncDriver,
  FolderSyncDriver,
  WebDavSyncDriver,
  S3SigV4SyncDriver,
  GitSyncDriver,
  type SyncRemoteDriver,
  type SyncRunReport,
  type RemoteDiffPreview,
  type MnemonPackManifest,
  type MnemonPackPreview,
  type MnemonPackImportReport,
  type MnemonPackScope,
  type ReviewPlanRecord,
  type ReviewPlanOperation,
};
export { importFromMnemon } from "./importers/mnemon.js";
export { importFromDsh, decompressMultiFrameZstd, parseDshSessionFile } from "./importers/dsh.js";
export { importFromClaudeCode } from "./importers/claude.js";
export { importFromCodex } from "./importers/codex.js";
export {
  getCurrentPackageVersion,
  detectInstallMode,
  summarizeVersionsFast,
  inspectVersionStatus,
  syncAllRuntimes,
  syncAndUpgradeAll,
  runAutoUpdateCycle,
  type InstallMode,
  type ComponentVersionStatus,
  type VersionSummaryBadge,
  type VersionReport,
  type VersionSyncResult,
  type VersionUpgradeResult,
  type AutoUpdateCycleResult,
} from "./system/versions.js";
export {
  getPluginAssetPrefix,
  inspectAllPlugins,
  installAllDetectedPlugins,
  installPlatformPlugin,
  installPlatformPluginAsync,
  uninstallPlatformPlugin,
  planFullUninstall,
  executeFullUninstall,
  normalizePluginPlatform,
  type PluginPlatformId,
  type PluginInstallStatus,
  type PluginInstallResult,
  type PluginUninstallResult,
  type FullUninstallPlan,
  type FullUninstallResult,
} from "./system/lifecycle.js";
export {
  compareSemver,
  getEmbeddedBuildVersion,
  OFFICIAL_PACKAGE_NAMES,
  resolveCurrentVersion,
  resolveVersionFromDirectory,
} from "./system/version-info.js";
export {
  downloadVerifiedReleaseAsset,
  extractSharedRuntimeFromZip,
  fetchReleaseChecksums,
  fetchReleaseManifest,
  GITHUB_RELEASE_BASE,
  type ReleaseManifest,
  type ReleaseManifestArtifact,
} from "./system/remote-release.js";
export {
  AGENT_TO_PLUGIN_PLATFORM,
  collectSetupCandidates,
  detectWizardLang,
  executeSetupPlan,
  formatSetupSummary,
  parseSelectionInput,
  resolveExplicitAgentsArg,
  runInteractiveSetupWizard,
  type InteractiveWizardResult,
  type SetupAgentCandidate,
  type SetupExecutionResult,
  type SetupPlan,
  type SetupProgressEvent,
  type WizardLang,
} from "./system/setup-wizard.js";
export {
  MEMLOOM_BRAND,
  cliVersion,
  createLineReader,
  createStyler,
  isInteractiveTerminal,
  renderBrandBanner,
  renderBrandFooter,
  renderProgressLine,
  renderStepHeading,
  type CliLang,
  type Styler,
} from "./system/cli-ui.js";
export {
  runInteractiveHub,
  runInteractiveSetupFlow,
  runInteractiveUninstallFlow,
  runInteractiveUpdateFlow,
  type InteractiveFlowOptions,
} from "./system/cli-hub.js";
export {
  buildCompositionSnapshot,
  loadCustomExtensions,
  saveCustomExtensions,
  upsertCustomExtension,
  removeCustomExtension,
  type CompositionComponentRole,
  type CompositionDrawerId,
  type CompositionUnmetReq,
  type CompositionEntry,
  type CustomExtensionRecord,
  type CompositionSnapshot,
} from "./core/composition.js";
export type { ConsolidateOptions, ConsolidateReport } from "./engine/consolidator.js";
export type { MigrationReport } from "./store/migrate.js";
export type { KnowledgeGraphPayload, LineageNode };

export interface EngineStatus {
  home: string;
  storageScope?: StorageScopeKind;
  schemaVersion: 3;
  deviceId: string;
  deviceLabel: string;
  activeDocuments: number;
  staleDocuments: number;
  archivedDocuments: number;
  runtimeMemories: number;
  pendingInbox: number;
  openTasks: number;
  totalTasks: number;
  sessions: number;
  backups: number;
  oplogEvents: number;
  oplogDevices: number;
  projects: string[];
}

export interface TimelineItem {
  id: string;
  kind: "session" | "task" | "fact" | "note";
  title: string;
  summary: string;
  domain: string;
  sourceAgent: string;
  timestamp: string;
  badge?: string;
}

export interface SmartWriteResult {
  action: "written" | "queued_inbox" | "rejected_readonly";
  reason?: string;
  entry?: RuntimeMemoryEntry;
  inboxItem?: InboxRecord;
  spilledCount?: number;
  receipt?: import("./types.js").MemoryReceipt;
}

export class MemloomEngine {
  readonly paths: VaultPaths;
  readonly meta: VaultMetaFile;
  readonly repo: RecordRepository;
  readonly settings: SettingsStore;
  readonly spaces: MemorySpaceStore;
  readonly docs: DocumentVault;
  readonly runtime: RuntimeMemoryStore;
  readonly tasks: TaskStore;
  readonly sessions: SessionStore;
  readonly inbox: InboxStore;
  readonly originalHistory: OriginalHistoryStore;
  readonly audit: TurnAuditStore;
  readonly diagnostics: DiagnosticsLog;
  readonly antiRot: AntiRotEngine;
  readonly embeddings: DenseEmbeddingEngine;
  readonly providers: MemoryProviderRegistry;
  readonly search: SearchEngine;
  readonly compiler: ContextCompiler;
  readonly backup: BackupManager;
  readonly consolidator: MemoryConsolidator;
  readonly sleep: SleepConsolidator;
  readonly bootstrapper: WorkspaceBootstrapper;
  readonly skills: SkillHubManager;
  readonly pack: MnemonPackManager;
  readonly reviewLedger: ReviewLedgerStore;
  readonly sync: CloudSyncEngine;
  readonly llm: BackgroundLlmWorker;
  readonly queue: BackgroundWorkerQueue;
  readonly migration: MigrationReport;

  constructor(homeInput?: string, workspacePath?: string) {
    this.paths = getVaultPaths(homeInput, workspacePath);
    ensureVaultLayout(this.paths);
    this.meta = getOrCreateVaultMeta(this.paths.home);
    this.repo = new RecordRepository(this.paths.home, this.meta.deviceId);
    this.settings = new SettingsStore(this.paths);
    this.spaces = new MemorySpaceStore(this.repo, this.paths);

    this.migration = migrateV1ToV2IfNeeded(this.paths, this.repo, this.meta);

    this.docs = new DocumentVault(this.paths, this.repo, this.settings);
    this.runtime = new RuntimeMemoryStore(this.paths, this.repo, this.settings);
    this.tasks = new TaskStore(this.paths, this.repo, this.settings);
    this.sessions = new SessionStore(this.paths, this.repo, this.settings);
    this.inbox = new InboxStore(this.repo, this.settings, this.runtime, this.docs, this.tasks);
    this.originalHistory = new OriginalHistoryStore(this.paths, this.settings, this.spaces);
    this.audit = new TurnAuditStore(this.paths);
    this.diagnostics = new DiagnosticsLog(this.paths);
    this.antiRot = new AntiRotEngine(this.runtime, this.docs);
    this.embeddings = new DenseEmbeddingEngine(this.paths);
    this.providers = new MemoryProviderRegistry(this.paths);
    this.search = new SearchEngine(
      this.paths,
      this.docs,
      this.runtime,
      this.tasks,
      this.sessions,
      this.spaces,
      this.settings,
      this.embeddings,
      this.providers,
    );
    this.compiler = new ContextCompiler(
      this.docs,
      this.runtime,
      this.tasks,
      this.sessions,
      this.search,
      this.spaces,
      this.settings,
      this.paths,
    );
    this.backup = new BackupManager(this.paths);
    this.consolidator = new MemoryConsolidator(
      this.docs,
      this.runtime,
      this.tasks,
      this.sessions,
      this.search,
      this.backup,
    );
    this.sleep = new SleepConsolidator(
      this.docs,
      this.runtime,
      this.search,
      this.settings,
      this.spaces,
      this.consolidator,
    );
    this.bootstrapper = new WorkspaceBootstrapper(
      this.docs,
      this.runtime,
      this.spaces,
      this.search,
      this.settings,
      this.sleep,
    );
    this.skills = new SkillHubManager(this.paths.home, this.settings);
    this.pack = new MnemonPackManager(this.paths, this.runtime, this.docs, this.spaces, this.audit);
    this.reviewLedger = new ReviewLedgerStore(this.paths, this.runtime, this.docs);
    this.sync = new CloudSyncEngine(
      this.paths.home,
      this.repo,
      this.settings,
      this.inbox,
      this.search,
      this.reviewLedger,
      this.pack,
    );
    this.llm = new BackgroundLlmWorker(this.settings, this.sync.credentials);
    this.queue = new BackgroundWorkerQueue(
      this.settings,
      this.embeddings,
      this.search,
      this.sync,
      this.audit,
      this.diagnostics,
    );

    if (this.migration.migrated) {
      this.runtime.flushCompatFiles();
      this.docs.flushCompatFiles();
      this.spaces.flushCompatRegistry();
      this.search.rebuildIndex();
    }
  }

  getStatus(): EngineStatus {
    const allDocs = this.docs.readIndex().documents;
    const allTasks = this.tasks.readFile().tasks;
    const allSessions = this.sessions.readIndex().sessions;
    const allFacts = this.runtime.list();
    const pendingInbox = this.inbox.list({ status: "pending" }).length;
    const oplog = this.repo.getOplogStats();

    const domainSet = new Set<string>();
    for (const d of allDocs) if (d.project) domainSet.add(d.project);
    for (const f of allFacts) if (f.project) domainSet.add(f.project);
    for (const t of allTasks) if (t.project) domainSet.add(t.project);
    for (const s of allSessions) if (s.project) domainSet.add(s.project);

    return {
      home: this.paths.home,
      storageScope: this.paths.storageScope,
      schemaVersion: 3,
      deviceId: this.meta.deviceId,
      deviceLabel: this.meta.deviceLabel,
      activeDocuments: allDocs.filter((d) => d.status === "active").length,
      staleDocuments: allDocs.filter((d) => d.status === "stale").length,
      archivedDocuments: allDocs.filter((d) => d.status === "archived").length,
      runtimeMemories: allFacts.length,
      pendingInbox,
      openTasks: allTasks.filter((t) => t.status === "todo" || t.status === "in_progress" || t.status === "blocked")
        .length,
      totalTasks: allTasks.length,
      sessions: allSessions.length,
      backups: this.backup.listSnapshots().length,
      oplogEvents: oplog.totalEvents,
      oplogDevices: oplog.deviceFiles,
      projects: Array.from(domainSet).sort(),
    };
  }

  getTimeline(options?: { project?: string; limit?: number }): TimelineItem[] {
    const items: TimelineItem[] = [];
    const proj = options?.project;

    for (const s of this.sessions.list({ project: proj, limit: 40 })) {
      items.push({
        id: s.id,
        kind: "session",
        title: s.title,
        summary: s.summary,
        domain: s.project,
        sourceAgent: s.sourceAgent,
        timestamp: s.updatedAt,
        badge: s.openItemCount > 0 ? `${s.openItemCount} open` : undefined,
      });
    }

    for (const t of this.tasks.list({ project: proj, limit: 40 })) {
      items.push({
        id: t.id,
        kind: "task",
        title: t.title,
        summary: t.nextStep || t.description || "",
        domain: t.project,
        sourceAgent: t.sourceAgent,
        timestamp: t.updatedAt,
        badge: t.status,
      });
    }

    for (const d of this.docs.list({ project: proj, limit: 40 })) {
      items.push({
        id: d.id,
        kind: "note",
        title: d.title,
        summary: d.description,
        domain: d.project || "personal",
        sourceAgent: d.sourceAgent,
        timestamp: d.updatedAt,
        badge: d.status,
      });
    }

    for (const f of this.runtime.list({ project: proj, limit: 40 })) {
      items.push({
        id: f.id,
        kind: "fact",
        title: f.content.slice(0, 72),
        summary: f.content,
        domain: f.project || "personal",
        sourceAgent: f.sourceAgent,
        timestamp: f.updatedAt,
        badge: f.kind,
      });
    }

    items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return items.slice(0, options?.limit ?? 60);
  }

  buildGraph(options?: { project?: string; maxNodes?: number }): KnowledgeGraphPayload {
    return buildKnowledgeGraph(this.docs, this.runtime, this.tasks, options);
  }

  getFactLineage(factId: string): LineageNode[] {
    return getFactLineage(this.repo, factId);
  }

  /**
   * Smart Write Gate (`智能分级水闸`):
   * - Respects space/global `writePolicy` (`smart_gate` | `confirm_all` | `auto` | `readonly`)
   * - Under `smart_gate`: high-confidence clean facts write directly into L0/L1/L2 and trigger automatic tier budget spillover;
   *   low-confidence or overlapping/conflicting facts route into Review Inbox for user confirmation.
   */
  smartWriteFact(input: {
    content: string;
    domain?: string;
    spaceId?: string;
    tier?: MemoryTier;
    kind?: FactKind;
    target?: "memory" | "user";
    pinned?: boolean;
    importance?: number;
    confidence?: number;
    anchors?: string[];
    tags?: string[];
    sourceAgent?: string;
    sourceSessionId?: string;
    channel?: AuditChannel;
    toolName?: string;
    durationMs?: number;
  }): SmartWriteResult {
    const spaceId = normalizeProjectKey(input.spaceId || input.domain);
    const spaceRec = this.spaces.get(spaceId);
    const policy = spaceRec?.writePolicy ?? this.settings.get().writePolicy;

    if (policy === "readonly") {
      return { action: "rejected_readonly", reason: `Space '${spaceId}' is read-only.` };
    }

    if (policy === "confirm_all") {
      const inboxItem = this.inbox.addCandidate({
        kind: "fact",
        factKind: input.kind ?? "fact",
        title: input.content.trim().slice(0, 68),
        content: input.content.trim(),
        domain: spaceId,
        tags: input.tags,
        anchors: input.anchors,
        confidence: input.confidence ?? 0.85,
        reason: "Write-Before-Confirm policy active: awaiting user approval",
        sourceAgent: input.sourceAgent ?? "memloom",
        sourceSessionId: input.sourceSessionId,
      });
      return { action: "queued_inbox", reason: "confirm_all", inboxItem };
    }

    if (policy === "smart_gate") {
      const conf = input.confidence ?? 0.86;
      if (conf < 0.78) {
        const inboxItem = this.inbox.addCandidate({
          kind: "fact",
          factKind: input.kind ?? "fact",
          title: input.content.trim().slice(0, 68),
          content: input.content.trim(),
          domain: spaceId,
          tags: input.tags,
          anchors: input.anchors,
          confidence: conf,
          reason: `Smart Gate: confidence (${conf.toFixed(2)}) below direct-write threshold (0.78)`,
          sourceAgent: input.sourceAgent ?? "memloom",
          sourceSessionId: input.sourceSessionId,
        });
        return { action: "queued_inbox", reason: "low_confidence", inboxItem };
      }

      // Check for near-overlap / potential contradiction with existing active L0/L1 facts in this space
      const incomingShingles = buildShinglesHelper(input.content);
      if (incomingShingles.size >= 4) {
        const peers = this.runtime.list({ spaceId, validity: "active" }).filter((f) => f.tier === "L0" || f.tier === "L1");
        for (const p of peers) {
          if (p.content.trim() === input.content.trim()) break; // exact match merges cleanly
          const sim = jaccardSimilarity(incomingShingles, buildShinglesHelper(p.content));
          if (sim >= 0.48) {
            const inboxItem = this.inbox.addCandidate({
              kind: "fact",
              factKind: input.kind ?? p.kind,
              title: `[Potential Revision] ${input.content.trim().slice(0, 56)}`,
              content: input.content.trim(),
              domain: spaceId,
              tags: input.tags,
              anchors: input.anchors,
              confidence: conf,
              reason: `Smart Gate: overlaps (${Math.round(sim * 100)}%) with existing ${p.tier} memory '${p.content.slice(0, 42)}...'`,
              sourceAgent: input.sourceAgent ?? "memloom",
              sourceSessionId: input.sourceSessionId,
            });
            return { action: "queued_inbox", reason: "potential_conflict", inboxItem };
          }
        }
      }
    }

    const res = this.runtime.add({
      content: input.content,
      domain: spaceId,
      spaceId,
      tier: input.tier,
      kind: input.kind,
      target: input.target,
      pinned: input.pinned,
      importance: input.importance ?? 0.8,
      anchors: input.anchors,
      tags: input.tags,
      sourceAgent: input.sourceAgent ?? "memloom",
    });
    const spill = this.sleep.governTiers(false);
    const spilledCount = spill.demotedL0ToL1.length + spill.demotedL1ToL2.length;
    this.search.rebuildIndex();

    const receipt = this.audit.record({
      operation: "remember",
      targetSpace: spaceId,
      tier: res.entry.tier,
      recordId: res.entry.id,
      summary: `Saved ${res.entry.kind} in ${spaceId} (${res.entry.tier}): ${res.entry.content.slice(0, 56)}`,
      redactedCount: res.redactedCount,
      spilledCount,
      sourceAgent: input.sourceAgent ?? "memloom",
      sessionId: input.sourceSessionId,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.toolName ? { toolName: input.toolName } : {}),
      ...(typeof input.durationMs === "number" ? { durationMs: input.durationMs } : {}),
      ok: true,
    });

    if (this.settings.get().embedding.provider !== "none") {
      this.queue.scheduleEmbeddingBackfill(1500);
    }

    return {
      action: "written",
      entry: res.entry,
      spilledCount,
      receipt,
    };
  }

  extractRules(text: string, domain = "personal", sourceAgent = "memloom") {
    return extractByLocalRules(text, domain, sourceAgent);
  }

  recordMemoryFeedback(
    recordKind: "fact" | "note",
    id: string,
    reason?: string,
  ): { key: string; negativeCount: number; needsReview: boolean; planId?: string } {
    const searchKind = recordKind === "note" ? "document" : "runtime";
    const fb = this.search.recordNegativeFeedback(searchKind, id, reason);
    const spaceId =
      recordKind === "fact"
        ? this.runtime.get(id)?.spaceId || "personal"
        : this.docs.get(id)?.spaceId || "personal";

    this.audit.record({
      operation: "negative_feedback",
      targetSpace: spaceId,
      recordId: id,
      summary: `Negative recall feedback (#${fb.negativeCount}) on ${recordKind} ${id.slice(0, 8)}${reason ? `: ${reason.slice(0, 80)}` : ""}`,
      sourceAgent: "memloom-feedback",
    });

    let planId: string | undefined;
    if (fb.needsReview) {
      const existing = this.reviewLedger
        .listPlans(false)
        .find((pl) => pl.operations.some((op) => op.targetId === id));
      if (!existing) {
        const previewText =
          recordKind === "fact"
            ? this.runtime.get(id)?.content || id
            : this.docs.get(id)?.title || id;
        const plan = this.reviewLedger.createPlan({
          title: `Low-Value Memory Review (${fb.negativeCount}x negative feedback)`,
          userInstruction: reason || "Frequently contradicted or rejected after recall.",
          operations: [
            recordKind === "note"
              ? {
                  kind: "archive_doc",
                  targetId: id,
                  spaceId,
                  reason: `Received ${fb.negativeCount} negative feedback signals: ${previewText.slice(0, 64)}`,
                }
              : {
                  kind: "replace_fact",
                  targetId: id,
                  spaceId,
                  proposedContent: `[Needs verification] ${previewText}`,
                  reason: `Received ${fb.negativeCount} negative feedback signals`,
                },
          ],
        });
        planId = plan.id;
      }
    }

    return { ...fb, planId };
  }

  /**
   * 记录召回后被真正采纳的记忆（正向闭环信号）：只对存在的 runtime 事实或 document 计数并写审计。
   */
  recordMemoryAdoption(
    ids: string[],
    evidence?: string,
    meta?: {
      sessionId?: string;
      sourceAgent?: string;
      channel?: AuditChannel;
      compileViewId?: string;
    },
  ): { adopted: number } {
    const seen = new Set<string>();
    const adoptedEntries: Array<{ id: string; kind: SearchResultKind; spaceId: string }> = [];
    for (const rawId of ids) {
      const id = typeof rawId === "string" ? rawId.trim() : "";
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const fact = this.runtime.get(id);
      if (fact) {
        this.search.recordAdoption("runtime", id);
        adoptedEntries.push({ id, kind: "runtime", spaceId: fact.spaceId || fact.project || "personal" });
        continue;
      }
      const doc = this.docs.get(id);
      if (doc) {
        this.search.recordAdoption("document", id);
        adoptedEntries.push({ id, kind: "document", spaceId: doc.spaceId || doc.project || "personal" });
      }
    }
    if (adoptedEntries.length === 0) {
      return { adopted: 0 };
    }
    const evidenceText = evidence?.trim();
    const evidenceNote = evidenceText ? `; evidence: ${evidenceText.slice(0, 160)}` : "";
    this.audit.record({
      operation: "memory_adoption",
      targetSpace: adoptedEntries[0]?.spaceId || "personal",
      ...(meta?.compileViewId ? { recordId: meta.compileViewId } : {}),
      hitCount: adoptedEntries.length,
      hitIds: adoptedEntries.map((e) => e.id),
      summary: `Adopted ${adoptedEntries.length} memory item(s) via positive recall signal${evidenceNote}`,
      sourceAgent: meta?.sourceAgent || "memloom-adoption",
      ...(meta?.sessionId ? { sessionId: meta.sessionId } : {}),
      ...(meta?.channel ? { channel: meta.channel } : {}),
      ok: true,
    });
    return { adopted: adoptedEntries.length };
  }

  async detectContradictions(
    spaceIdInput?: string,
    options?: { fetcher?: typeof fetch },
  ): Promise<{ scannedCount: number; conflicts: DetectedConflictItem[]; planId?: string }> {
    const spaceFilter = spaceIdInput ? normalizeProjectKey(spaceIdInput) : undefined;
    const facts = this.runtime
      .list({ validity: "active", ...(spaceFilter ? { spaceId: spaceFilter } : {}) })
      .filter((f) => this.spaces.isRecallEnabled(f.spaceId || f.domain));

    const bySpace = new Map<string, typeof facts>();
    for (const f of facts) {
      const sp = normalizeProjectKey(f.spaceId || f.domain);
      const arr = bySpace.get(sp) ?? [];
      arr.push(f);
      bySpace.set(sp, arr);
    }

    const allConflicts: DetectedConflictItem[] = [];
    const operations: Array<Omit<ReviewPlanOperation, "index">> = [];
    for (const [sp, list] of bySpace) {
      if (list.length < 2) continue;
      const hits = await this.llm.detectContradictions(list, options?.fetcher);
      for (const h of hits) {
        allConflicts.push(h);
        operations.push({
          kind: "replace_fact",
          targetId: h.existingId,
          spaceId: sp,
          proposedContent: h.suggestedMergedContent,
          reason: `${h.reason} (Old: "${h.existingContent.slice(0, 68)}")`,
        });
      }
    }

    let planId: string | undefined;
    if (operations.length > 0) {
      const plan = this.reviewLedger.createPlan({
        title: `Contradiction Check (${operations.length} conflict${operations.length > 1 ? "s" : ""})`,
        userInstruction: "Review detected contradictions and apply replacements cleanly via checkboxes.",
        operations,
      });
      planId = plan.id;
      this.audit.record({
        operation: "contradiction",
        targetSpace: spaceFilter || "personal",
        summary: `Detected ${operations.length} potential fact contradiction(s); queued Review Plan ${plan.id.slice(0, 8)}`,
        sourceAgent: this.llm.isConfigured("contradictionCheck") ? "background-llm" : "contradiction-rules",
      });
    }

    return { scannedCount: facts.length, conflicts: allConflicts, planId };
  }

  async autoDraftSkillFromSuggestion(
    suggestionId: string,
    options?: { runBacktest?: boolean; fetcher?: typeof fetch },
  ): Promise<{ draft: SkillDraftRecord; backtestRun?: BacktestRun; usedLlm: boolean }> {
    const ledger = this.skills.ledger.readLedger();
    const sug = ledger.suggestions.find((s) => s.id === suggestionId);
    if (!sug) throw new Error(`Skill suggestion not found: ${suggestionId}`);

    const cur = this.skills.readSkill(`memloom:${sug.targetSkillSlug}`) ?? this.skills.readSkill(sug.targetSkillSlug);
    const baselineMd =
      cur?.rawMarkdown ??
      `---\nname: ${sug.targetSkillSlug}\ndescription: ${JSON.stringify(sug.summary || sug.targetSkillSlug)}\n---\n\n# ${sug.targetSkillSlug}\n\n${sug.reason}\n`;

    const trajectories = new Map(this.skills.ledger.listTrajectories().map((tr) => [tr.id, tr]));
    const evidenceSnippets: string[] = [];
    for (const ref of sug.evidence) {
      const traj = trajectories.get(ref.trajectoryId);
      if (!traj) continue;
      for (const s of traj.steps) {
        if (ref.steps.includes(s.step) && s.summary) {
          evidenceSnippets.push(`[${s.kind}] ${s.summary.slice(0, 200)}`);
        }
      }
    }
    let proposedMd = await this.llm.draftSkillUpdate(
      sug.targetSkillSlug,
      baselineMd,
      sug.summary,
      evidenceSnippets,
      options?.fetcher,
    );
    const usedLlm = Boolean(proposedMd);

    if (!proposedMd) {
      const extraBullets = [
        `- **${sug.summary}**`,
        ...(sug.reason ? [`  - Rationale: ${sug.reason}`] : []),
        ...evidenceSnippets.slice(0, 4).map((e) => `  - Evidence: ${e}`),
      ].join("\n");
      proposedMd = `${baselineMd.trimEnd()}\n\n## Verified Refinements\n\n${extraBullets}\n`;
    }

    const draft = this.skills.ledger.saveDraft({
      suggestionId: sug.id,
      action: sug.action,
      targetSkillSlug: sug.targetSkillSlug,
      proposedMarkdown: proposedMd,
      rationale: sug.reason || sug.summary,
      baseHash: cur?.sha256,
    });

    let backtestRun: BacktestRun | undefined;
    if (options?.runBacktest !== false) {
      const cfg = this.llm.resolveEffectiveConfig();
      if (this.llm.isConfigured("skillBacktest")) {
        backtestRun = await this.skills.evals.runBackgroundLlmBacktest({
          skillSlug: sug.targetSkillSlug,
          draftId: draft.id,
          baselineMarkdown: baselineMd,
          candidateMarkdown: draft.proposedMarkdown,
          endpoint: cfg.cfg.endpoint,
          model: cfg.cfg.model,
          apiKey: cfg.apiKey,
          fetcher: options?.fetcher,
        });
      } else {
        backtestRun = this.skills.evals.recordBacktestRun({
          skillSlug: sug.targetSkillSlug,
          draftId: draft.id,
          executedBy: "rubric-matcher",
          baselineMarkdown: baselineMd,
          candidateMarkdown: draft.proposedMarkdown,
        });
      }
      this.skills.ledger.attachBacktestToDraft(draft.id, {
        runId: backtestRun.id,
        baselineScore: backtestRun.baselineScore,
        candidateScore: backtestRun.candidateScore,
        delta: backtestRun.delta,
        mustRegressed: backtestRun.mustRegressed,
        passed: backtestRun.passedGate,
      });
    }

    return { draft, backtestRun, usedLlm };
  }

  bootstrapWorkspace(workspacePath: string, options?: BootstrapOptions): BootstrapReport {
    return this.bootstrapper.bootstrap(workspacePath, options);
  }

  runSleepConsolidation(options?: { dryRun?: boolean; archiveStaleDays?: number }): SleepCycleReport {
    return this.sleep.runSleepCycle(options);
  }

  async runSleepConsolidationAsync(options?: {
    dryRun?: boolean;
    archiveStaleDays?: number;
    fetcher?: typeof fetch;
  }) {
    return await this.sleep.runSleepCycleAsync({
      ...options,
      llm: this.llm,
      reviewLedger: this.reviewLedger,
    });
  }

  extractEntities(options?: { spaceId?: string; includeMutedSpaces?: boolean; limit?: number }): EntitySummary[] {
    return extractEntities(this.docs, this.runtime, this.spaces, options);
  }

  isolateLegacyData(): LegacyIsolationReport {
    const rep = this.spaces.isolateLegacyImports();
    this.search.rebuildIndex();
    return rep;
  }

  async distillToInbox(
    text: string,
    options?: { domain?: string; sourceAgent?: string; fetcher?: typeof fetch },
  ): Promise<ExtractionReport> {
    const rep = await distillTextToInbox(text, this.inbox, this.settings, this.sync.credentials, {
      ...options,
      llm: this.llm,
    });
    if (rep.blocked && rep.blocked.length > 0) {
      const uniqueReasons = Array.from(new Set(rep.blocked.map((b) => b.reason)));
      this.audit.record({
        operation: "noise_blocked",
        targetSpace: normalizeProjectKey(options?.domain),
        blockedCount: rep.blocked.length,
        blockedReason: uniqueReasons.join(", "),
        blockedSamples: rep.blocked.slice(0, 4).map((b) => ({
          reason: b.reason,
          preview: b.text.slice(0, 90),
        })),
        summary: `Smart Gate 2.0 blocked ${rep.blocked.length} noisy candidate(s) (${uniqueReasons.join(", ")})`,
        sourceAgent: options?.sourceAgent || "memloom-distiller",
        channel: "studio",
        ok: true,
      });
    }
    return rep;
  }

  detectAgents(homeDir?: string): DetectedAgent[] {
    return detectInstalledAgents(homeDir);
  }

  configureAgent(
    agentId: SupportedAgentId,
    action: "connect" | "disconnect",
    homeDirOrOptions?: string | { homeDir?: string; withHooks?: boolean },
  ): AgentConnectionResult {
    const opts =
      typeof homeDirOrOptions === "string"
        ? { homeDir: homeDirOrOptions, vaultHome: this.paths.home }
        : { ...(homeDirOrOptions ?? {}), vaultHome: this.paths.home };
    return configureAgent(agentId, action, opts);
  }

  doctorAgents(homeDir?: string): AgentDoctorCheck[] {
    return doctorAgents({ homeDir, vaultHome: this.paths.home });
  }

  /**
   * Merges doctor health checks with live turn-audit telemetry so every platform reports
   * real-world effectiveness state (`verified_active`, `needs_repair`, `configured_idle`, `disconnected`).
   */
  getAgentEffectiveness(homeDir?: string): AgentDoctorCheck[] {
    const checks = this.doctorAgents(homeDir);
    const summary = this.audit.summarize();
    const byHost = new Map(summary.byHost.map((h) => [h.sourceAgent.toLowerCase(), h]));

    return checks.map((c) => {
      const host = byHost.get(c.agentId.toLowerCase());
      const totalCalls = host?.totalCalls ?? 0;
      const effectivenessState: EffectivenessState = !c.detected
        ? "not_detected"
        : !c.connected
          ? "disconnected"
          : !c.healthy
            ? "needs_repair"
            : totalCalls > 0
              ? "verified_active"
              : "configured_idle";
      return {
        ...c,
        totalCalls,
        readCalls: host?.readCalls ?? 0,
        writeCalls: host?.writeCalls ?? 0,
        errorCalls: host?.errorCalls ?? 0,
        lastActiveAt: host?.lastActiveAt,
        channels: host?.channels ?? [],
        lastOperation: host?.lastOperation,
        effectivenessState,
      };
    });
  }

  probeAgent(agentId: SupportedAgentId, homeDir?: string): AgentProbeResult {
    return probeAgentPlatform(agentId, { homeDir, vaultHome: this.paths.home });
  }

  async smokeTestAgent(
    agentId: SupportedAgentId,
    options?: { homeDir?: string; workspacePath?: string; timeoutMs?: number; mode?: "auto" | "hook" | "mcp" },
  ): Promise<AgentSmokeResult> {
    return await smokeTestAgentPlatform(agentId, {
      homeDir: options?.homeDir,
      vaultHome: this.paths.home,
      workspacePath: options?.workspacePath,
      timeoutMs: options?.timeoutMs,
      mode: options?.mode,
    });
  }

  consolidate(options?: ConsolidateOptions): ConsolidateReport {
    return this.consolidator.consolidate(options);
  }

  compileView(options?: CompileViewOptions) {
    return this.compiler.compile(options);
  }

  importMnemon(sourceHome?: string): MnemonImportReport {
    const report = importFromMnemon(this.docs, this.runtime, sourceHome);
    this.search.rebuildIndex();
    return report;
  }

  importDsh(options?: DshImportOptions): DshImportReport {
    const report = importFromDsh(this.tasks, this.sessions, options);
    this.search.rebuildIndex();
    return report;
  }

  importClaude(options?: { claudeProjectsDir?: string; maxSessions?: number }): ClaudeImportReport {
    const report = importFromClaudeCode(this.sessions, options);
    this.search.rebuildIndex();
    return report;
  }

  importCodex(options?: { codexSessionsDir?: string; maxSessions?: number }): CodexImportReport {
    const report = importFromCodex(this.sessions, options);
    this.search.rebuildIndex();
    return report;
  }

  generateProjectHandoff(projectOrPath: string, writeToFile?: string): string {
    const project = normalizeProjectKey(projectOrPath);
    const view = this.compiler.compile({
      project,
      charBudget: 16000,
      maxRuntime: 12,
      maxTasks: 20,
      maxDocs: 10,
      maxSessions: 5,
    });

    const latestSnap = this.sessions.latestForProject(project);
    const lines: string[] = [
      `# Context Handoff: ${project}`,
      "",
      `> Generated by **Memloom v1.0** (Storage v2) at ${nowIso()}.`,
      "",
      view.renderedMarkdown,
    ];

    if (latestSnap?.decisions?.length) {
      lines.push("", "## Key Decisions (Latest Session)");
      for (const d of latestSnap.decisions) lines.push(`- ${d}`);
    }
    if (latestSnap?.openItems?.length) {
      lines.push("", "## Open Items (Latest Session)");
      for (const o of latestSnap.openItems) lines.push(`- [ ] ${o}`);
    }
    if (latestSnap?.touchedFiles?.length) {
      lines.push("", "## Recently Referenced Files");
      for (const f of latestSnap.touchedFiles) lines.push(`- \`${f}\``);
    }

    const md = `${lines.join("\n").trimEnd()}\n`;
    if (writeToFile) {
      atomicWriteFileSync(writeToFile, md);
    }
    return md;
  }
}

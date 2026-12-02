import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, ensureVaultLayout, nowIso, readJsonSafe } from "../config.js";
import type { MemloomSettings, VaultPaths } from "../types.js";

export const DEFAULT_SETTINGS: Omit<MemloomSettings, "updatedAt"> = {
  version: 3,
  locale: "auto",
  contextBudgetChars: 6500,
  strategy: "layered",
  mainStrategy: "three-tier",
  enhancements: {
    snapshotFreeze: true,
    branchVisibility: true,
    autoCapture: true,
    subagentIsolation: true,
  },
  writePolicy: "smart_gate",
  tiers: {
    l0BudgetBytes: 4096,
    l1BudgetBytes: 10240,
    l2BudgetBytes: 10 * 1024 * 1024,
    autoSleepConsolidate: true,
  },
  embedding: {
    provider: "none",
    endpoint: "http://127.0.0.1:11434",
    model: "nomic-embed-text",
    apiKeyEnvVar: "OPENAI_API_KEY",
  },
  recallQuality: {
    policy: "strict-v1",
    lowScoreThreshold: 0.16,
    highScoreThreshold: 0.55,
    maxMediumResults: 6,
  },
  skillsEvolution: {
    enabled: false,
    allowCreate: true,
    allowUpdate: true,
    autoBacktest: true,
    autoAdopt: false,
    autoAdoptDailyLimit: 2,
    targetScope: "user",
  },
  excludedWorkspaces: [],
  privacy: {
    redactSecrets: true,
    redactPrivateIps: false,
  },
  extractor: {
    mode: "rules",
    baseUrl: "",
    model: "",
    apiKeyEnvVar: "OPENAI_API_KEY",
  },
  llmWorker: {
    provider: "none",
    endpoint: "http://127.0.0.1:11434/v1",
    model: "",
    apiKeyEnvVar: "OPENAI_API_KEY",
    timeoutMs: 20_000,
    features: {
      semanticDistill: true,
      contradictionCheck: true,
      sleepSynthesis: true,
      skillBacktest: true,
    },
  },
  sync: {
    provider: "none",
    enabled: false,
    branch: "mnemon-sync",
    remoteSubdir: "mnemon",
    e2eeEnabled: true,
    autoSyncMinutes: 0,
  },
  updates: {
    autoCheck: true,
    autoSyncRuntime: true,
    checkIntervalHours: 24,
    channel: "stable",
  },
};

export interface SettingsUpdatePatch {
  locale?: MemloomSettings["locale"];
  contextBudgetChars?: number;
  strategy?: MemloomSettings["strategy"];
  mainStrategy?: MemloomSettings["mainStrategy"];
  enhancements?: Partial<MemloomSettings["enhancements"]>;
  writePolicy?: MemloomSettings["writePolicy"];
  tiers?: Partial<MemloomSettings["tiers"]>;
  embedding?: Partial<MemloomSettings["embedding"]>;
  recallQuality?: Partial<MemloomSettings["recallQuality"]>;
  skillsEvolution?: Partial<MemloomSettings["skillsEvolution"]>;
  excludedWorkspaces?: string[];
  lastSleepAt?: string;
  privacy?: Partial<MemloomSettings["privacy"]>;
  extractor?: Partial<MemloomSettings["extractor"]>;
  llmWorker?: Partial<Omit<MemloomSettings["llmWorker"], "features">> & {
    features?: Partial<MemloomSettings["llmWorker"]["features"]>;
  };
  sync?: Partial<MemloomSettings["sync"]>;
  updates?: Partial<MemloomSettings["updates"]>;
}

export class SettingsStore {
  constructor(private readonly paths: VaultPaths) {
    ensureVaultLayout(paths);
    // Automatically migrate root settings.json -> state/memloom/settings.json if needed
    const legacyRootSettings = path.join(paths.home, "settings.json");
    if (!fs.existsSync(paths.settingsPath) && fs.existsSync(legacyRootSettings)) {
      try {
        fs.copyFileSync(legacyRootSettings, paths.settingsPath);
      } catch {
        // non-blocking
      }
    }
  }

  get(): MemloomSettings {
    const saved = readJsonSafe<Partial<MemloomSettings>>(this.paths.settingsPath, {});
    const mainStrategy =
      saved.mainStrategy === "general"
        ? "general"
        : saved.strategy === "compact"
          ? "general"
          : "three-tier";

    return {
      version: 3,
      locale: saved.locale === "zh-CN" || saved.locale === "en" ? saved.locale : "auto",
      contextBudgetChars:
        typeof saved.contextBudgetChars === "number" && saved.contextBudgetChars >= 800
          ? saved.contextBudgetChars
          : DEFAULT_SETTINGS.contextBudgetChars,
      strategy: saved.strategy === "compact" || saved.strategy === "manual" ? saved.strategy : "layered",
      mainStrategy,
      enhancements: {
        snapshotFreeze: saved.enhancements?.snapshotFreeze ?? DEFAULT_SETTINGS.enhancements.snapshotFreeze,
        branchVisibility: saved.enhancements?.branchVisibility ?? DEFAULT_SETTINGS.enhancements.branchVisibility,
        autoCapture: saved.enhancements?.autoCapture ?? DEFAULT_SETTINGS.enhancements.autoCapture,
        subagentIsolation: saved.enhancements?.subagentIsolation ?? DEFAULT_SETTINGS.enhancements.subagentIsolation,
      },
      writePolicy:
        saved.writePolicy === "confirm_all" || saved.writePolicy === "auto" || saved.writePolicy === "readonly"
          ? saved.writePolicy
          : "smart_gate",
      tiers: {
        l0BudgetBytes:
          typeof saved.tiers?.l0BudgetBytes === "number" && saved.tiers.l0BudgetBytes >= 256
            ? saved.tiers.l0BudgetBytes
            : DEFAULT_SETTINGS.tiers.l0BudgetBytes,
        l1BudgetBytes:
          typeof saved.tiers?.l1BudgetBytes === "number" && saved.tiers.l1BudgetBytes >= 512
            ? saved.tiers.l1BudgetBytes
            : DEFAULT_SETTINGS.tiers.l1BudgetBytes,
        l2BudgetBytes:
          typeof saved.tiers?.l2BudgetBytes === "number" && saved.tiers.l2BudgetBytes >= 65536
            ? saved.tiers.l2BudgetBytes
            : DEFAULT_SETTINGS.tiers.l2BudgetBytes,
        autoSleepConsolidate: saved.tiers?.autoSleepConsolidate ?? DEFAULT_SETTINGS.tiers.autoSleepConsolidate,
      },
      embedding: {
        provider:
          saved.embedding?.provider === "ollama" || saved.embedding?.provider === "openai-compatible"
            ? saved.embedding.provider
            : "none",
        endpoint: saved.embedding?.endpoint ?? DEFAULT_SETTINGS.embedding.endpoint,
        model: saved.embedding?.model ?? DEFAULT_SETTINGS.embedding.model,
        apiKeyEnvVar: saved.embedding?.apiKeyEnvVar ?? DEFAULT_SETTINGS.embedding.apiKeyEnvVar,
      },
      recallQuality: {
        policy: saved.recallQuality?.policy === "relaxed" ? "relaxed" : "strict-v1",
        lowScoreThreshold:
          typeof saved.recallQuality?.lowScoreThreshold === "number"
            ? Math.max(0, Math.min(0.95, saved.recallQuality.lowScoreThreshold))
            : DEFAULT_SETTINGS.recallQuality.lowScoreThreshold,
        highScoreThreshold:
          typeof saved.recallQuality?.highScoreThreshold === "number"
            ? Math.max(0.1, Math.min(1, saved.recallQuality.highScoreThreshold))
            : DEFAULT_SETTINGS.recallQuality.highScoreThreshold,
        maxMediumResults:
          typeof saved.recallQuality?.maxMediumResults === "number" && saved.recallQuality.maxMediumResults >= 1
            ? saved.recallQuality.maxMediumResults
            : DEFAULT_SETTINGS.recallQuality.maxMediumResults,
      },
      skillsEvolution: {
        enabled: saved.skillsEvolution?.enabled ?? DEFAULT_SETTINGS.skillsEvolution.enabled,
        allowCreate: saved.skillsEvolution?.allowCreate ?? DEFAULT_SETTINGS.skillsEvolution.allowCreate,
        allowUpdate: saved.skillsEvolution?.allowUpdate ?? DEFAULT_SETTINGS.skillsEvolution.allowUpdate,
        autoBacktest: saved.skillsEvolution?.autoBacktest ?? DEFAULT_SETTINGS.skillsEvolution.autoBacktest,
        autoAdopt: saved.skillsEvolution?.autoAdopt ?? DEFAULT_SETTINGS.skillsEvolution.autoAdopt,
        autoAdoptDailyLimit:
          typeof saved.skillsEvolution?.autoAdoptDailyLimit === "number"
            ? Math.max(0, Math.min(100, saved.skillsEvolution.autoAdoptDailyLimit))
            : DEFAULT_SETTINGS.skillsEvolution.autoAdoptDailyLimit,
        targetScope:
          saved.skillsEvolution?.targetScope === "project" || saved.skillsEvolution?.targetScope === "storage"
            ? saved.skillsEvolution.targetScope
            : "user",
      },
      excludedWorkspaces: Array.isArray(saved.excludedWorkspaces)
        ? saved.excludedWorkspaces.filter((w): w is string => typeof w === "string")
        : [],
      lastSleepAt: saved.lastSleepAt,
      privacy: {
        redactSecrets: saved.privacy?.redactSecrets ?? DEFAULT_SETTINGS.privacy.redactSecrets,
        redactPrivateIps: saved.privacy?.redactPrivateIps ?? DEFAULT_SETTINGS.privacy.redactPrivateIps,
      },
      extractor: {
        mode: saved.extractor?.mode === "llm" ? "llm" : "rules",
        baseUrl: saved.extractor?.baseUrl ?? DEFAULT_SETTINGS.extractor.baseUrl,
        model: saved.extractor?.model ?? DEFAULT_SETTINGS.extractor.model,
        apiKeyEnvVar: saved.extractor?.apiKeyEnvVar ?? DEFAULT_SETTINGS.extractor.apiKeyEnvVar,
      },
      llmWorker: (() => {
        const rawLlm = saved.llmWorker;
        const legacyLlm = saved.extractor?.mode === "llm" && !rawLlm?.provider;
        const provider =
          rawLlm?.provider === "ollama" || rawLlm?.provider === "openai-compatible"
            ? rawLlm.provider
            : legacyLlm
              ? "openai-compatible"
              : "none";
        return {
          provider,
          endpoint:
            rawLlm?.endpoint ??
            (legacyLlm && saved.extractor?.baseUrl ? saved.extractor.baseUrl : DEFAULT_SETTINGS.llmWorker.endpoint),
          model:
            rawLlm?.model ??
            (legacyLlm && saved.extractor?.model ? saved.extractor.model : DEFAULT_SETTINGS.llmWorker.model),
          apiKeyEnvVar:
            rawLlm?.apiKeyEnvVar ?? saved.extractor?.apiKeyEnvVar ?? DEFAULT_SETTINGS.llmWorker.apiKeyEnvVar,
          timeoutMs:
            typeof rawLlm?.timeoutMs === "number" && rawLlm.timeoutMs >= 1000
              ? Math.min(120_000, rawLlm.timeoutMs)
              : DEFAULT_SETTINGS.llmWorker.timeoutMs,
          features: {
            semanticDistill: rawLlm?.features?.semanticDistill ?? DEFAULT_SETTINGS.llmWorker.features.semanticDistill,
            contradictionCheck:
              rawLlm?.features?.contradictionCheck ?? DEFAULT_SETTINGS.llmWorker.features.contradictionCheck,
            sleepSynthesis: rawLlm?.features?.sleepSynthesis ?? DEFAULT_SETTINGS.llmWorker.features.sleepSynthesis,
            skillBacktest: rawLlm?.features?.skillBacktest ?? DEFAULT_SETTINGS.llmWorker.features.skillBacktest,
          },
        };
      })(),
      sync: {
        provider:
          saved.sync?.provider === "git" ||
          saved.sync?.provider === "s3" ||
          saved.sync?.provider === "webdav" ||
          saved.sync?.provider === "folder"
            ? saved.sync.provider
            : "none",
        enabled: Boolean(saved.sync?.enabled),
        label: saved.sync?.label,
        remoteUrl: saved.sync?.remoteUrl,
        branch: saved.sync?.branch || DEFAULT_SETTINGS.sync.branch,
        remoteSubdir: saved.sync?.remoteSubdir || DEFAULT_SETTINGS.sync.remoteSubdir,
        endpoint: saved.sync?.endpoint,
        bucket: saved.sync?.bucket,
        region: saved.sync?.region,
        folderPath: saved.sync?.folderPath,
        e2eeEnabled: saved.sync?.e2eeEnabled ?? DEFAULT_SETTINGS.sync.e2eeEnabled,
        autoSyncMinutes: saved.sync?.autoSyncMinutes ?? DEFAULT_SETTINGS.sync.autoSyncMinutes,
        lastSyncedAt: saved.sync?.lastSyncedAt,
      },
      updates: {
        autoCheck: saved.updates?.autoCheck ?? DEFAULT_SETTINGS.updates.autoCheck,
        autoSyncRuntime: saved.updates?.autoSyncRuntime ?? DEFAULT_SETTINGS.updates.autoSyncRuntime,
        checkIntervalHours:
          typeof saved.updates?.checkIntervalHours === "number" && saved.updates.checkIntervalHours >= 1
            ? Math.min(720, Math.round(saved.updates.checkIntervalHours))
            : DEFAULT_SETTINGS.updates.checkIntervalHours,
        channel: saved.updates?.channel === "next" ? "next" : "stable",
        skippedVersion:
          typeof saved.updates?.skippedVersion === "string" && saved.updates.skippedVersion.trim()
            ? saved.updates.skippedVersion.trim()
            : undefined,
        lastCheckedAt: saved.updates?.lastCheckedAt,
        lastAutoUpdatedAt: saved.updates?.lastAutoUpdatedAt,
      },
      updatedAt: saved.updatedAt || nowIso(),
    };
  }

  update(patch: SettingsUpdatePatch): MemloomSettings {
    const current = this.get();
    const next: MemloomSettings = {
      version: 3,
      locale: patch.locale ?? current.locale,
      contextBudgetChars:
        typeof patch.contextBudgetChars === "number" && patch.contextBudgetChars >= 800
          ? patch.contextBudgetChars
          : current.contextBudgetChars,
      strategy: patch.strategy ?? current.strategy,
      mainStrategy: patch.mainStrategy ?? current.mainStrategy,
      enhancements: {
        ...current.enhancements,
        ...(patch.enhancements ?? {}),
      },
      writePolicy: patch.writePolicy ?? current.writePolicy,
      tiers: {
        ...current.tiers,
        ...(patch.tiers ?? {}),
      },
      embedding: {
        ...current.embedding,
        ...(patch.embedding ?? {}),
      },
      recallQuality: {
        ...current.recallQuality,
        ...(patch.recallQuality ?? {}),
      },
      skillsEvolution: {
        ...current.skillsEvolution,
        ...(patch.skillsEvolution ?? {}),
      },
      excludedWorkspaces: patch.excludedWorkspaces ?? current.excludedWorkspaces,
      lastSleepAt: patch.lastSleepAt ?? current.lastSleepAt,
      privacy: {
        ...current.privacy,
        ...(patch.privacy ?? {}),
      },
      extractor: {
        ...current.extractor,
        ...(patch.extractor ?? {}),
      },
      llmWorker: {
        ...current.llmWorker,
        ...(patch.llmWorker ?? {}),
        features: {
          ...current.llmWorker.features,
          ...(patch.llmWorker?.features ?? {}),
        },
      },
      sync: {
        ...current.sync,
        ...(patch.sync ?? {}),
      },
      updates: (() => {
        const merged = {
          ...current.updates,
          ...(patch.updates ?? {}),
        };
        merged.checkIntervalHours =
          typeof merged.checkIntervalHours === "number" && Number.isFinite(merged.checkIntervalHours)
            ? Math.max(1, Math.min(720, Math.round(merged.checkIntervalHours)))
            : DEFAULT_SETTINGS.updates.checkIntervalHours;
        merged.channel = merged.channel === "next" ? "next" : "stable";
        if (typeof patch.updates?.skippedVersion === "string" && !patch.updates.skippedVersion.trim()) {
          delete merged.skippedVersion;
        }
        return merged;
      })(),
      updatedAt: nowIso(),
    };
    atomicWriteJsonSync(this.paths.settingsPath, next);
    return next;
  }
}

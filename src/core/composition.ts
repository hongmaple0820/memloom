import fs from "node:fs";
import path from "node:path";
import { atomicWriteJsonSync, nowIso, readJsonSafe, slugify } from "../config.js";
import type { MemloomEngine } from "../index.js";
import { loadWorkspaceTeamPack } from "../store/team-pack.js";

export type CompositionComponentRole = "strategy" | "source" | "enhancement" | "provider" | "extension";
export type CompositionDrawerId =
  | "strategy"
  | "tiers"
  | "spaces"
  | "vault"
  | "skills"
  | "embedding"
  | "llm"
  | "sync"
  | "providers"
  | "extensions";

export interface CompositionUnmetReq {
  code: string;
  messageKey: string;
  targetDrawer: CompositionDrawerId;
}

export interface CompositionEntry {
  id: string;
  role: CompositionComponentRole;
  nameKey: string;
  descKey: string;
  customName?: string;
  customDesc?: string;
  enabled: boolean;
  active?: boolean;
  configurable: boolean;
  configDrawer?: CompositionDrawerId;
  stats?: Record<string, string | number>;
  unmetRequirements: CompositionUnmetReq[];
}

export interface CustomExtensionRecord {
  id: string;
  name: string;
  kind: "provider" | "market" | "rule";
  endpointOrPath: string;
  enabled: boolean;
  description?: string;
  updatedAt: string;
}

export interface CompositionSnapshot {
  mainStrategy: "three-tier" | "general";
  recallPolicy: "strict-v1" | "relaxed";
  writePolicy: string;
  strategies: CompositionEntry[];
  sources: CompositionEntry[];
  enhancements: CompositionEntry[];
  providers: CompositionEntry[];
  extensions: CustomExtensionRecord[];
  unmetCount: number;
}

interface ExtensionsFile {
  version: 1;
  extensions: CustomExtensionRecord[];
}

function extensionsPath(vaultHome: string): string {
  return path.join(vaultHome, "extensions.json");
}

/**
 * 读取 `<vaultHome>/extensions.json` 中的轻量用户自定义扩展列表。
 */
export function loadCustomExtensions(vaultHome: string): CustomExtensionRecord[] {
  const filePath = extensionsPath(vaultHome);
  if (!fs.existsSync(filePath)) return [];
  const raw = readJsonSafe<Partial<ExtensionsFile>>(filePath, {});
  return Array.isArray(raw.extensions) ? raw.extensions : [];
}

/**
 * 将自定义扩展列表原子写入 `<vaultHome>/extensions.json`。
 */
export function saveCustomExtensions(vaultHome: string, list: CustomExtensionRecord[]): CustomExtensionRecord[] {
  atomicWriteJsonSync(extensionsPath(vaultHome), { version: 1, extensions: list } satisfies ExtensionsFile);
  return list;
}

/**
 * 新增或更新一条自定义扩展，返回更新后的完整列表。
 */
export function upsertCustomExtension(
  vaultHome: string,
  input: {
    id?: string;
    name: string;
    kind: "provider" | "market" | "rule";
    endpointOrPath: string;
    enabled?: boolean;
    description?: string;
  },
): CustomExtensionRecord[] {
  const list = loadCustomExtensions(vaultHome);
  const id = slugify(input.id || input.name, 48) || `ext-${Date.now()}`;
  const record: CustomExtensionRecord = {
    id,
    name: input.name.trim() || id,
    kind: input.kind,
    endpointOrPath: input.endpointOrPath.trim(),
    enabled: input.enabled !== false,
    description: input.description?.trim(),
    updatedAt: nowIso(),
  };
  const next = list.filter((e) => e.id !== id);
  next.push(record);
  return saveCustomExtensions(vaultHome, next);
}

/**
 * 删除一条自定义扩展记录。
 */
export function removeCustomExtension(vaultHome: string, id: string): CustomExtensionRecord[] {
  const next = loadCustomExtensions(vaultHome).filter((e) => e.id !== id);
  return saveCustomExtensions(vaultHome, next);
}

/**
 * 汇总主策略、记忆来源、可选增强、远端 Provider 与自定义扩展的声明式组合面板快照与依赖缺失提示。
 */
export function buildCompositionSnapshot(engine: MemloomEngine, workspacePath?: string): CompositionSnapshot {
  const settings = engine.settings.get();
  const mainStrategy = settings.mainStrategy === "general" ? "general" : "three-tier";
  const recallPolicy = settings.recallQuality?.policy === "relaxed" ? "relaxed" : "strict-v1";
  const stats = engine.compiler.getTierStats();
  const spaces = engine.spaces.listWithStats();
  const docs = engine.docs.list();
  const skills = engine.skills.listSkills();
  const teamPack = workspacePath ? loadWorkspaceTeamPack(workspacePath) : null;
  const providersList = engine.providers.listProviders();
  const embHasKey = engine.embeddings.hasConfiguredApiKey(settings.embedding);
  const llmStatus = engine.llm.getStatusView();
  const extensions = loadCustomExtensions(engine.paths.home);

  const strategies: CompositionEntry[] = [
    {
      id: "three-tier",
      role: "strategy",
      nameKey: "compStratThreeTierName",
      descKey: "compStratThreeTierDesc",
      enabled: mainStrategy === "three-tier",
      active: mainStrategy === "three-tier",
      configurable: true,
      configDrawer: "strategy",
      stats: { l0: stats.l0Count, l1: stats.l1Count, l2: stats.l2FactCount + stats.l2NoteCount },
      unmetRequirements: [],
    },
    {
      id: "general",
      role: "strategy",
      nameKey: "compStratGeneralName",
      descKey: "compStratGeneralDesc",
      enabled: mainStrategy === "general",
      active: mainStrategy === "general",
      configurable: true,
      configDrawer: "strategy",
      stats: { budgetChars: settings.contextBudgetChars },
      unmetRequirements: [],
    },
  ];

  const sources: CompositionEntry[] = [
    {
      id: "runtime",
      role: "source",
      nameKey: "compSrcRuntimeName",
      descKey: "compSrcRuntimeDesc",
      enabled: true,
      configurable: true,
      configDrawer: "tiers",
      stats: { facts: stats.l0Count + stats.l1Count + stats.l2FactCount, pinned: stats.l0PinnedCount + stats.l1PinnedCount },
      unmetRequirements: [],
    },
    {
      id: "documents",
      role: "source",
      nameKey: "compSrcDocsName",
      descKey: "compSrcDocsDesc",
      enabled: true,
      configurable: true,
      configDrawer: "vault",
      stats: { active: docs.filter((d) => d.status !== "archived").length, archived: docs.filter((d) => d.status === "archived").length },
      unmetRequirements: [],
    },
    {
      id: "memory-spaces",
      role: "source",
      nameKey: "compSrcSpacesName",
      descKey: "compSrcSpacesDesc",
      enabled: spaces.some((s) => s.recallEnabled),
      configurable: true,
      configDrawer: "spaces",
      stats: { total: spaces.length, activeRecall: spaces.filter((s) => s.recallEnabled).length },
      unmetRequirements: [],
    },
    {
      id: "skills",
      role: "source",
      nameKey: "compSrcSkillsName",
      descKey: "compSrcSkillsDesc",
      enabled: true,
      configurable: true,
      configDrawer: "skills",
      stats: { total: skills.length, enabled: skills.filter((s) => s.enabled).length },
      unmetRequirements: [],
    },
    {
      id: "team-pack",
      role: "source",
      nameKey: "compSrcTeamPackName",
      descKey: "compSrcTeamPackDesc",
      enabled: Boolean(teamPack),
      configurable: true,
      configDrawer: "spaces",
      stats: teamPack ? { facts: teamPack.facts.length, docs: teamPack.docs.length } : { facts: 0, docs: 0 },
      unmetRequirements: [],
    },
  ];

  const embMissing =
    settings.embedding.provider !== "none" &&
    (!settings.embedding.endpoint?.trim() || (settings.embedding.provider === "openai-compatible" && !embHasKey));
  const llmMissing =
    settings.llmWorker.provider !== "none" &&
    (!settings.llmWorker.model?.trim() || (settings.llmWorker.provider === "openai-compatible" && !llmStatus.apiKeyConfigured));

  const enhancements: CompositionEntry[] = [
    {
      id: "snapshotFreeze",
      role: "enhancement",
      nameKey: "compEnhFreezeName",
      descKey: "compEnhFreezeDesc",
      enabled: settings.enhancements.snapshotFreeze !== false,
      configurable: true,
      configDrawer: "strategy",
      unmetRequirements: [],
    },
    {
      id: "branchVisibility",
      role: "enhancement",
      nameKey: "compEnhBranchName",
      descKey: "compEnhBranchDesc",
      enabled: settings.enhancements.branchVisibility !== false,
      configurable: true,
      configDrawer: "strategy",
      unmetRequirements: [],
    },
    {
      id: "autoCapture",
      role: "enhancement",
      nameKey: "compEnhCaptureName",
      descKey: "compEnhCaptureDesc",
      enabled: settings.enhancements.autoCapture !== false,
      configurable: true,
      configDrawer: "strategy",
      unmetRequirements: [],
    },
    {
      id: "subagentIsolation",
      role: "enhancement",
      nameKey: "compEnhSubagentName",
      descKey: "compEnhSubagentDesc",
      enabled: settings.enhancements.subagentIsolation !== false,
      configurable: true,
      configDrawer: "strategy",
      unmetRequirements: [],
    },
    {
      id: "denseEmbedding",
      role: "enhancement",
      nameKey: "compEnhEmbeddingName",
      descKey: "compEnhEmbeddingDesc",
      enabled: settings.embedding.provider !== "none",
      configurable: true,
      configDrawer: "embedding",
      stats: { provider: settings.embedding.provider },
      unmetRequirements: embMissing
        ? [{ code: "missing_embedding_config", messageKey: "reqMissingEmbedding", targetDrawer: "embedding" }]
        : [],
    },
    {
      id: "backgroundLlm",
      role: "enhancement",
      nameKey: "compEnhLlmName",
      descKey: "compEnhLlmDesc",
      enabled: settings.llmWorker.provider !== "none",
      configurable: true,
      configDrawer: "llm",
      stats: { provider: settings.llmWorker.provider },
      unmetRequirements: llmMissing
        ? [{ code: "missing_llm_config", messageKey: "reqMissingLlm", targetDrawer: "llm" }]
        : [],
    },
    {
      id: "skillAutoEvolve",
      role: "enhancement",
      nameKey: "compEnhSkillEvoName",
      descKey: "compEnhSkillEvoDesc",
      enabled: Boolean(settings.skillsEvolution.enabled),
      configurable: true,
      configDrawer: "skills",
      unmetRequirements: [],
    },
  ];

  const providers: CompositionEntry[] = providersList.map((pv) => ({
    id: pv.providerId,
    role: "provider",
    nameKey: pv.label,
    descKey: pv.summary,
    customName: pv.label,
    customDesc: pv.summary,
    enabled: pv.enabled,
    configurable: pv.providerId !== "memloom-native",
    configDrawer: "providers",
    unmetRequirements:
      pv.providerId !== "memloom-native" && pv.enabled && (!pv.endpoint || !pv.apiKeyConfigured)
        ? [{ code: "missing_provider_credentials", messageKey: "reqMissingProvider", targetDrawer: "providers" }]
        : [],
  }));

  const unmetCount = [...strategies, ...sources, ...enhancements, ...providers].reduce(
    (acc, item) => acc + item.unmetRequirements.length,
    0,
  );

  return {
    mainStrategy,
    recallPolicy,
    writePolicy: settings.writePolicy,
    strategies,
    sources,
    enhancements,
    providers,
    extensions,
    unmetCount,
  };
}

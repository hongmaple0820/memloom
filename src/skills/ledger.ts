import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync, atomicWriteJsonSync, nowIso, readJsonSafe, sha256, slugify } from "../config.js";
import { redactText } from "../security/redactor.js";
import { withFileLockSync } from "../store/file-lock.js";
import { ulid } from "../store/ulid.js";
import type { PrivacyConfig } from "../types.js";

export const MAX_SKILL_MD_BYTES = 65_536; // 64 KiB dsh-mnemon standard limit

export type TrajectoryStepKind = "user" | "tool_call" | "tool_error" | "skill_load" | "correction";

export interface TrajectoryStep {
  step: number;
  kind: TrajectoryStepKind;
  summary: string;
}

export interface RecordedTrajectory {
  id: string;
  sessionId: string;
  workspace?: string;
  pinned?: boolean;
  score: number;
  steps: TrajectoryStep[];
  createdAt: string;
}

export interface EvidenceRef {
  trajectoryId: string;
  steps: number[];
}

export type SuggestionClassification = "durable" | "one-off" | "uncertain";

export interface SuggestionTriage {
  version: 1;
  classification: SuggestionClassification;
  windows: number;
  sessions: number;
  steps: number;
  confidence: number;
}

export interface SkillSuggestionRecord {
  id: string;
  action: "create" | "improve";
  targetSkillSlug: string;
  originPath?: string;
  workspace?: string;
  summary: string;
  reason: string;
  confidence: number;
  baseHash?: string;
  evidence: EvidenceRef[];
  triage: SuggestionTriage;
  status: "pending" | "drafted" | "adopted" | "dismissed";
  createdAt: string;
  updatedAt: string;
}

export interface SkillDraftBacktestSummary {
  runId: string;
  baselineScore: number;
  candidateScore: number;
  delta: number;
  mustRegressed: boolean;
  passed: boolean;
}

export interface SkillDraftRecord {
  id: string;
  suggestionId?: string;
  action: "create" | "improve";
  targetSkillSlug: string;
  originPath?: string;
  proposedMarkdown: string;
  rationale: string;
  baseHash?: string;
  backtest?: SkillDraftBacktestSummary;
  status: "review" | "adopted" | "discarded";
  createdAt: string;
  updatedAt: string;
}

export interface SkillVersionMeta {
  versionId: string;
  slug: string;
  sha256: string;
  sizeBytes: number;
  reason: string;
  createdAt: string;
}

export interface TrashSkillEntry {
  trashId: string;
  slug: string;
  ecosystem: string;
  originalFolderPath: string;
  sha256: string;
  sizeBytes: number;
  deletedAt: string;
}

export interface SkillLedgerFile {
  version: 1;
  suggestions: SkillSuggestionRecord[];
  drafts: SkillDraftRecord[];
  versions: Record<string, SkillVersionMeta[]>;
  installedFromMarket: Record<
    string,
    {
      sourceId: string;
      originRef: string;
      sha256: string;
      merkleHash?: string;
      fileCount?: number;
      installedAt: string;
      deployedEcosystems: string[];
    }
  >;
}

/**
 * Deterministic evidence triage matching dsh-mnemon `triage.ts`:
 * - >= 3 distinct windows, >= 20 distinct evidence steps, and confidence >= 0.8 -> `durable`
 * - 1 window and < 20 steps -> `one-off`
 * - Otherwise -> `uncertain`
 */
export function triageSkillSuggestion(
  evidence: readonly EvidenceRef[],
  confidenceInput: number,
  trajectories: ReadonlyMap<string, Pick<RecordedTrajectory, "id" | "sessionId">>,
): SuggestionTriage {
  const windows = new Set<string>();
  const sessions = new Set<string>();
  const steps = new Set<string>();

  for (const ref of evidence) {
    const traj = trajectories.get(ref.trajectoryId);
    if (!traj) continue;
    const validSteps = ref.steps.filter((s) => Number.isInteger(s) && s > 0);
    if (validSteps.length === 0) continue;
    windows.add(traj.id);
    sessions.add(traj.sessionId);
    for (const st of validSteps) {
      steps.add(`${traj.id}:${st}`);
    }
  }

  const confidence = Number.isFinite(confidenceInput) ? Math.max(0, Math.min(1, confidenceInput)) : 0;
  const classification: SuggestionClassification =
    windows.size >= 3 && steps.size >= 20 && confidence >= 0.8
      ? "durable"
      : windows.size === 1 && steps.size < 20
        ? "one-off"
        : "uncertain";

  return {
    version: 1,
    classification,
    windows: windows.size,
    sessions: sessions.size,
    steps: steps.size,
    confidence,
  };
}

/**
 * Pure-File Skill Evolution Ledger, Version History Stack, Trajectory Evidence & Recoverable Trash Store
 * (`<storageRoot>/skills/{ledger.json, trajectories/, versions/, trash/, auto-adoption-budget.json}`).
 */
export class SkillLedgerStore {
  readonly ledgerPath: string;
  readonly lockPath: string;
  readonly trajectoriesDir: string;
  readonly versionsDir: string;
  readonly trashDir: string;
  readonly autoAdoptBudgetPath: string;

  constructor(readonly skillsMetaRoot: string) {
    this.ledgerPath = path.join(skillsMetaRoot, "ledger.json");
    this.lockPath = path.join(skillsMetaRoot, ".skills.lock");
    this.trajectoriesDir = path.join(skillsMetaRoot, "trajectories");
    this.versionsDir = path.join(skillsMetaRoot, "versions");
    this.trashDir = path.join(skillsMetaRoot, "trash");
    this.autoAdoptBudgetPath = path.join(skillsMetaRoot, "auto-adoption-budget.json");

    for (const d of [skillsMetaRoot, this.trajectoriesDir, this.versionsDir, this.trashDir]) {
      fs.mkdirSync(d, { recursive: true });
    }
  }

  readLedger(): SkillLedgerFile {
    const raw = readJsonSafe<Partial<SkillLedgerFile>>(this.ledgerPath, {});
    return {
      version: 1,
      suggestions: Array.isArray(raw.suggestions) ? raw.suggestions : [],
      drafts: Array.isArray(raw.drafts) ? raw.drafts : [],
      versions: raw.versions && typeof raw.versions === "object" ? raw.versions : {},
      installedFromMarket:
        raw.installedFromMarket && typeof raw.installedFromMarket === "object" ? raw.installedFromMarket : {},
    };
  }

  private writeLedger(ledger: SkillLedgerFile): void {
    // Enforce dsh-mnemon retention bounds: 200 suggestions, 60 drafts
    ledger.suggestions = ledger.suggestions.slice(0, 200);
    ledger.drafts = ledger.drafts.slice(0, 60);
    atomicWriteJsonSync(this.ledgerPath, ledger);
  }

  recordTrajectory(
    input: {
      id?: string;
      sessionId: string;
      workspace?: string;
      pinned?: boolean;
      steps: TrajectoryStep[];
    },
    privacy?: PrivacyConfig,
  ): RecordedTrajectory {
    const id = input.id || ulid();
    const sanitizedSteps = input.steps.map((st, idx) => ({
      step: st.step || idx + 1,
      kind: st.kind,
      summary: redactText(st.summary.slice(0, 600), privacy).text,
    }));

    // Score trajectory window matching dsh-mnemon signal scoring
    const toolCount = sanitizedSteps.filter((s) => s.kind === "tool_call" || s.kind === "tool_error").length;
    const errorOrCorrection = sanitizedSteps.filter((s) => s.kind === "tool_error" || s.kind === "correction").length;
    const score = 1 + Math.min(3, Math.floor(sanitizedSteps.length / 4)) + Math.min(2, toolCount) + errorOrCorrection * 2;

    const traj: RecordedTrajectory = {
      id,
      sessionId: input.sessionId,
      workspace: input.workspace,
      pinned: input.pinned,
      score,
      steps: sanitizedSteps,
      createdAt: nowIso(),
    };

    atomicWriteJsonSync(path.join(this.trajectoriesDir, `${id}.json`), traj);
    this.pruneTrajectories();
    return traj;
  }

  listTrajectories(limit?: number): RecordedTrajectory[] {
    if (!fs.existsSync(this.trajectoriesDir)) return [];
    const out: RecordedTrajectory[] = [];
    for (const f of fs.readdirSync(this.trajectoriesDir)) {
      if (!f.endsWith(".json")) continue;
      const t = readJsonSafe<RecordedTrajectory | null>(path.join(this.trajectoriesDir, f), null);
      if (t?.id) out.push(t);
    }
    const sorted = out.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return typeof limit === "number" && limit > 0 ? sorted.slice(0, limit) : sorted;
  }

  /**
   * 固定或取消固定某条对话证据轨迹，防止被自动清理回收。
   */
  pinTrajectory(id: string, pinned: boolean): RecordedTrajectory {
    const p = path.join(this.trajectoriesDir, `${id}.json`);
    const existing = readJsonSafe<RecordedTrajectory | null>(p, null);
    if (!existing) throw new Error(`Trajectory not found: ${id}`);
    const next: RecordedTrajectory = { ...existing, pinned };
    atomicWriteJsonSync(p, next);
    return next;
  }

  /**
   * 删除指定对话证据轨迹文件。
   */
  deleteTrajectory(id: string): boolean {
    const p = path.join(this.trajectoriesDir, `${id}.json`);
    if (!fs.existsSync(p)) return false;
    fs.rmSync(p, { force: true });
    return true;
  }

  private pruneTrajectories(): void {
    const all = this.listTrajectories();
    if (all.length <= 100) return;
    const ledger = this.readLedger();
    const referenced = new Set<string>();
    for (const s of ledger.suggestions) {
      for (const ev of s.evidence) referenced.add(ev.trajectoryId);
    }
    const removable = all.filter((t) => !t.pinned && !referenced.has(t.id));
    const toDelete = removable.slice(Math.max(0, 100 - (all.length - removable.length)));
    for (const d of toDelete) {
      fs.rmSync(path.join(this.trajectoriesDir, `${d.id}.json`), { force: true });
    }
  }

  addOrUpdateSuggestion(input: {
    action: "create" | "improve";
    targetSkillSlug: string;
    originPath?: string;
    workspace?: string;
    summary: string;
    reason: string;
    confidence: number;
    baseHash?: string;
    evidence: EvidenceRef[];
  }): SkillSuggestionRecord {
    return withFileLockSync(this.lockPath, () => {
      const ledger = this.readLedger();
      const trajMap = new Map(this.listTrajectories().map((t) => [t.id, t]));
      const slug = slugify(input.targetSkillSlug);
      const now = nowIso();

      const existing = ledger.suggestions.find(
        (s) => s.targetSkillSlug === slug && s.action === input.action && s.status === "pending",
      );

      if (existing) {
        const mergedEvidence = [...existing.evidence];
        for (const ev of input.evidence) {
          const prevEv = mergedEvidence.find((e) => e.trajectoryId === ev.trajectoryId);
          if (prevEv) {
            prevEv.steps = Array.from(new Set([...prevEv.steps, ...ev.steps])).sort((a, b) => a - b);
          } else {
            mergedEvidence.push({ trajectoryId: ev.trajectoryId, steps: [...ev.steps] });
          }
        }
        const nextConf = Math.max(existing.confidence, input.confidence);
        existing.evidence = mergedEvidence;
        if (input.confidence >= existing.confidence) {
          existing.summary = input.summary.slice(0, 240);
          existing.reason = input.reason.slice(0, 600);
        }
        existing.confidence = nextConf;
        existing.baseHash = input.baseHash ?? existing.baseHash;
        existing.triage = triageSkillSuggestion(mergedEvidence, nextConf, trajMap);
        existing.updatedAt = now;
        this.writeLedger(ledger);
        return existing;
      }

      const triage = triageSkillSuggestion(input.evidence, input.confidence, trajMap);
      const created: SkillSuggestionRecord = {
        id: ulid(),
        action: input.action,
        targetSkillSlug: slug,
        originPath: input.originPath,
        workspace: input.workspace,
        summary: input.summary.slice(0, 240),
        reason: input.reason.slice(0, 600),
        confidence: Math.max(0, Math.min(1, input.confidence)),
        baseHash: input.baseHash,
        evidence: input.evidence,
        triage,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };
      ledger.suggestions.unshift(created);
      // Prioritize `durable` suggestions ahead of `one-off`
      ledger.suggestions.sort((a, b) => {
        const rank = (c: SuggestionClassification) => (c === "durable" ? 0 : c === "uncertain" ? 1 : 2);
        return rank(a.triage.classification) - rank(b.triage.classification) || b.updatedAt.localeCompare(a.updatedAt);
      });
      this.writeLedger(ledger);
      return created;
    });
  }

  saveDraft(input: {
    suggestionId?: string;
    action: "create" | "improve";
    targetSkillSlug: string;
    originPath?: string;
    proposedMarkdown: string;
    rationale: string;
    baseHash?: string;
  }): SkillDraftRecord {
    const bytes = Buffer.byteLength(input.proposedMarkdown, "utf8");
    if (bytes > MAX_SKILL_MD_BYTES) {
      throw new Error(
        `Draft SKILL.md exceeds 64 KiB limit (${bytes} bytes > ${MAX_SKILL_MD_BYTES}). Move detailed reference material into references/ instead.`,
      );
    }

    return withFileLockSync(this.lockPath, () => {
      const ledger = this.readLedger();
      const now = nowIso();
      const slug = slugify(input.targetSkillSlug);
      const draft: SkillDraftRecord = {
        id: ulid(),
        suggestionId: input.suggestionId,
        action: input.action,
        targetSkillSlug: slug,
        originPath: input.originPath,
        proposedMarkdown: input.proposedMarkdown,
        rationale: input.rationale,
        baseHash: input.baseHash,
        status: "review",
        createdAt: now,
        updatedAt: now,
      };
      ledger.drafts.unshift(draft);
      if (input.suggestionId) {
        const sug = ledger.suggestions.find((s) => s.id === input.suggestionId);
        if (sug && sug.status === "pending") {
          sug.status = "drafted";
          sug.updatedAt = now;
        }
      }
      this.writeLedger(ledger);
      return draft;
    });
  }

  attachBacktestToDraft(draftId: string, backtest: SkillDraftBacktestSummary): SkillDraftRecord | null {
    return withFileLockSync(this.lockPath, () => {
      const ledger = this.readLedger();
      const draft = ledger.drafts.find((d) => d.id === draftId);
      if (!draft) return null;
      draft.backtest = backtest;
      draft.updatedAt = nowIso();
      this.writeLedger(ledger);
      return draft;
    });
  }

  markDraftAdopted(draftId: string): void {
    withFileLockSync(this.lockPath, () => {
      const ledger = this.readLedger();
      const now = nowIso();
      const draft = ledger.drafts.find((d) => d.id === draftId);
      if (draft) {
        draft.status = "adopted";
        draft.updatedAt = now;
        if (draft.suggestionId) {
          const sug = ledger.suggestions.find((s) => s.id === draft.suggestionId);
          if (sug) {
            sug.status = "adopted";
            sug.updatedAt = now;
          }
        }
        this.writeLedger(ledger);
      }
    });
  }

  /**
   * Snapshots a version of `SKILL.md` into `skills/versions/<slug>/<versionId>.md` (retaining latest 30).
   */
  recordVersion(slugInput: string, rawMarkdown: string, reason = "edit"): SkillVersionMeta {
    return withFileLockSync(this.lockPath, () => {
      const slug = slugify(slugInput);
      const versionId = ulid();
      const hash = sha256(rawMarkdown);
      const sizeBytes = Buffer.byteLength(rawMarkdown, "utf8");
      const createdAt = nowIso();

      const skillVerDir = path.join(this.versionsDir, slug);
      fs.mkdirSync(skillVerDir, { recursive: true });
      atomicWriteFileSync(path.join(skillVerDir, `${versionId}.md`), rawMarkdown);

      const ledger = this.readLedger();
      const list = ledger.versions[slug] ?? [];
      const meta: SkillVersionMeta = { versionId, slug, sha256: hash, sizeBytes, reason, createdAt };
      list.unshift(meta);

      // Retain max 30 versions per skill
      if (list.length > 30) {
        const evicted = list.splice(30);
        for (const ev of evicted) {
          fs.rmSync(path.join(skillVerDir, `${ev.versionId}.md`), { force: true });
        }
      }
      ledger.versions[slug] = list;
      this.writeLedger(ledger);
      return meta;
    });
  }

  listVersions(slugInput: string): SkillVersionMeta[] {
    const slug = slugify(slugInput);
    return this.readLedger().versions[slug] ?? [];
  }

  /**
   * 记录市场技能的安装来源与内容校验和，用于对比本地修改与上游更新。
   */
  recordMarketInstall(
    slugInput: string,
    info: {
      sourceId: string;
      originRef: string;
      sha256: string;
      merkleHash?: string;
      fileCount?: number;
      deployedEcosystems: string[];
    },
  ): void {
    withFileLockSync(this.lockPath, () => {
      const slug = slugify(slugInput);
      const ledger = this.readLedger();
      ledger.installedFromMarket[slug] = {
        sourceId: info.sourceId,
        originRef: info.originRef,
        sha256: info.sha256,
        ...(info.merkleHash ? { merkleHash: info.merkleHash } : {}),
        ...(typeof info.fileCount === "number" ? { fileCount: info.fileCount } : {}),
        installedAt: nowIso(),
        deployedEcosystems: info.deployedEcosystems,
      };
      this.writeLedger(ledger);
    });
  }

  readVersionMarkdown(slugInput: string, versionId: string): string | null {
    const slug = slugify(slugInput);
    const p = path.join(this.versionsDir, slug, `${versionId}.md`);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, "utf8");
  }

  /**
   * Moves a skill folder into `skills/trash/<trashId>` instead of permanently deleting it.
   */
  moveToTrash(slug: string, ecosystem: string, skillFolderPath: string): TrashSkillEntry {
    return withFileLockSync(this.lockPath, () => {
      const skillMd = path.join(skillFolderPath, "SKILL.md");
      const raw = fs.existsSync(skillMd) ? fs.readFileSync(skillMd, "utf8") : "";
      const trashId = `${slug}-${Date.now()}`;
      const destDir = path.join(this.trashDir, trashId);
      const payloadDir = path.join(destDir, "payload");
      fs.mkdirSync(destDir, { recursive: true });
      fs.cpSync(skillFolderPath, payloadDir, { recursive: true });
      fs.rmSync(skillFolderPath, { recursive: true, force: true });

      const meta: TrashSkillEntry = {
        trashId,
        slug,
        ecosystem,
        originalFolderPath: skillFolderPath,
        sha256: sha256(raw),
        sizeBytes: Buffer.byteLength(raw, "utf8"),
        deletedAt: nowIso(),
      };
      atomicWriteJsonSync(path.join(destDir, "trash-meta.json"), meta);
      return meta;
    });
  }

  listTrash(): TrashSkillEntry[] {
    if (!fs.existsSync(this.trashDir)) return [];
    const out: TrashSkillEntry[] = [];
    for (const entry of fs.readdirSync(this.trashDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const meta = readJsonSafe<TrashSkillEntry | null>(
        path.join(this.trashDir, entry.name, "trash-meta.json"),
        null,
      );
      if (meta?.trashId) out.push(meta);
    }
    return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  restoreTrash(trashId: string, options?: { renameSlug?: string; overwrite?: boolean }): { restoredPath: string } {
    return withFileLockSync(this.lockPath, () => {
      const itemDir = path.join(this.trashDir, trashId);
      const meta = readJsonSafe<TrashSkillEntry | null>(path.join(itemDir, "trash-meta.json"), null);
      if (!meta) throw new Error(`Trash entry not found: ${trashId}`);

      const parentDir = path.dirname(meta.originalFolderPath);
      const finalSlug = options?.renameSlug ? slugify(options.renameSlug) : meta.slug;
      const targetFolder = path.join(parentDir, finalSlug);

      if (fs.existsSync(targetFolder) && !options?.overwrite) {
        throw new Error(
          `Skill '${finalSlug}' already exists at ${targetFolder}. Pass overwrite=true or renameSlug to restore safely.`,
        );
      }

      fs.mkdirSync(parentDir, { recursive: true });
      if (fs.existsSync(targetFolder) && options?.overwrite) {
        fs.rmSync(targetFolder, { recursive: true, force: true });
      }
      fs.cpSync(path.join(itemDir, "payload"), targetFolder, { recursive: true });
      fs.rmSync(itemDir, { recursive: true, force: true });
      return { restoredPath: targetFolder };
    });
  }

  reserveDailyAutoAdoptQuota(slugInput: string, dailyLimit: number): { allowed: boolean; usedToday: number; reason?: string } {
    return withFileLockSync(this.lockPath, () => {
      if (dailyLimit <= 0) return { allowed: false, usedToday: 0, reason: "Daily auto-adopt limit is set to 0." };
      const today = nowIso().slice(0, 10);
      const raw = readJsonSafe<{ entries?: Array<{ date: string; slug: string; at: string }> }>(
        this.autoAdoptBudgetPath,
        {},
      );
      const entries = (raw.entries ?? []).filter((e) => e.date >= today);
      const todayEntries = entries.filter((e) => e.date === today);
      const slug = slugify(slugInput);

      if (todayEntries.some((e) => e.slug === slug)) {
        return { allowed: false, usedToday: todayEntries.length, reason: `Skill '${slug}' already used its daily auto-adopt slot today.` };
      }
      if (todayEntries.length >= dailyLimit) {
        return { allowed: false, usedToday: todayEntries.length, reason: `Daily auto-adopt budget (${dailyLimit}) reached for ${today}.` };
      }

      entries.push({ date: today, slug, at: nowIso() });
      atomicWriteJsonSync(this.autoAdoptBudgetPath, { version: 1, entries });
      return { allowed: true, usedToday: todayEntries.length + 1 };
    });
  }
}

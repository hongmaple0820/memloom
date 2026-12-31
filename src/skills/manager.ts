import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { atomicWriteFileSync, normalizeProjectKey, nowIso, sha256, slugify } from "../config.js";
import { redactText } from "../security/redactor.js";
import { RevisionConflictError } from "../store/file-lock.js";
import { parseFrontmatter } from "../store/frontmatter.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { SettingsStore } from "../store/settings.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { DocumentVault } from "../store/vault.js";
import { SkillEvalEngine, type BacktestRun, type EvalCase } from "./evals.js";
import { MAX_SKILL_MD_BYTES, SkillLedgerStore } from "./ledger.js";
import {
  computeSkillTreeMerkleHash,
  isSafeRelativeSkillPath,
  type MarketSkillItem,
  type MarketSkillPreview,
  reconcileInstallStates,
  SkillMarketClient,
  verifySkillTreeMerkleLock,
} from "./market.js";

export type SkillEcosystem = "memloom" | "antigravity" | "agents" | "codex" | "claude" | "dsh";

export interface SkillSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  ecosystem: SkillEcosystem;
  ecosystemLabel: string;
  skillMdPath: string;
  sha256: string;
  enabled: boolean;
  isSymlink: boolean;
  editable: boolean;
  overridden?: boolean;
  pendingSuggestions?: number;
  updatedAt: string;
  sizeBytes: number;
}

export interface FullSkill extends SkillSummary {
  body: string;
  rawMarkdown: string;
}

export interface SkillIntegrityCheckResult {
  ok: boolean;
  status: "trusted" | "unregistered" | "missing" | "drifted" | "symlink-rejected";
  slug: string;
  expectedHash?: string;
  actualHash?: string;
  fileCount?: number;
  symlinks?: string[];
  reason: string;
}

export interface SkillEvolutionCandidate {
  spaceId: string;
  spaceName: string;
  suggestedSlug: string;
  pitfallCount: number;
  decisionCount: number;
  guardrailCount: number;
  noteCount: number;
  alreadyCrystallized: boolean;
}

interface RootDef {
  ecosystem: SkillEcosystem;
  label: string;
  dir: string;
}

const RESERVED_SKILL_META_DIRS = new Set(["trajectories", "versions", "market", "trash", ".disabled"]);

/**
 * Procedural Memory & Cross-Agent Skill Hub v3.0:
 * 1. Discovers, inspects, versions, enables/disables, and edits `SKILL.md` packages across 6 ecosystems.
 * 2. Full dsh-mnemon-grade Self-Evolution: Trajectory Evidence -> Triage (`durable` vs `one-off`) -> Draft ->
 *    Baseline-vs-Candidate Eval Backtest Gate -> SHA-256 Fenced Adoption + Version Stack + Recoverable Trash.
 * 3. Open Agent Skills Market (`skills.sh`, GitHub, `/.well-known/agent-skills/` RFC) with SHA-256 verification & 1-click multi-agent deploy.
 */
export class SkillHubManager {
  readonly memloomSkillsDir: string;
  readonly ledger: SkillLedgerStore;
  readonly evals: SkillEvalEngine;
  readonly market: SkillMarketClient;

  constructor(
    private readonly vaultHome: string,
    private readonly settings: SettingsStore,
    private readonly customHomeDir?: string,
  ) {
    this.memloomSkillsDir = path.join(vaultHome, "skills");
    fs.mkdirSync(this.memloomSkillsDir, { recursive: true });
    this.ledger = new SkillLedgerStore(this.memloomSkillsDir);
    this.evals = new SkillEvalEngine(this.memloomSkillsDir);
    this.market = new SkillMarketClient(this.memloomSkillsDir);
  }

  private getRoots(): RootDef[] {
    const home = this.customHomeDir || os.homedir();
    return [
      { ecosystem: "memloom", label: "Memloom Native", dir: this.memloomSkillsDir },
      { ecosystem: "antigravity", label: "Antigravity (.gemini)", dir: path.join(home, ".gemini", "config", "skills") },
      { ecosystem: "agents", label: "Universal (.agents)", dir: path.join(home, ".agents", "skills") },
      { ecosystem: "codex", label: "OpenAI Codex", dir: path.join(home, ".codex", "skills") },
      { ecosystem: "claude", label: "Claude Code", dir: path.join(home, ".claude", "skills") },
      { ecosystem: "dsh", label: "DeepSeek Harness", dir: path.join(home, ".dsh", "skills") },
    ];
  }

  private scanDirForSkills(
    root: RootDef,
    subDir: string,
    enabled: boolean,
    pendingBySlug: Map<string, number>,
    out: SkillSummary[],
  ): void {
    if (!fs.existsSync(subDir)) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(subDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".") || RESERVED_SKILL_META_DIRS.has(entry.name)) continue;
      const folderPath = path.join(subDir, entry.name);
      const skillMdPath = path.join(folderPath, "SKILL.md");
      if (!fs.existsSync(skillMdPath)) continue;

      let isSymlink = false;
      try {
        isSymlink = fs.lstatSync(folderPath).isSymbolicLink() || fs.lstatSync(skillMdPath).isSymbolicLink();
      } catch {
        // ignore lstat issues
      }

      try {
        const stat = fs.statSync(skillMdPath);
        const fullRaw = fs.readFileSync(skillMdPath, "utf8");
        const parsed = parseFrontmatter(fullRaw.slice(0, 6000));
        const name = String(parsed.data.name || entry.name);
        const description = String(
          parsed.data.description ||
            parsed.body
              .split(/\r?\n/)
              .find((l) => l.trim() && !l.startsWith("#") && !l.startsWith("<!--"))
              ?.slice(0, 180) ||
            "",
        );

        out.push({
          id: `${root.ecosystem}:${entry.name}`,
          slug: entry.name,
          name,
          description,
          ecosystem: root.ecosystem,
          ecosystemLabel: root.label,
          skillMdPath,
          sha256: sha256(fullRaw),
          enabled,
          isSymlink,
          editable: !isSymlink,
          pendingSuggestions: pendingBySlug.get(entry.name) ?? 0,
          updatedAt: stat.mtime.toISOString(),
          sizeBytes: stat.size,
        });
      } catch {
        // skip unreadable skill
      }
    }
  }

  listSkills(ecosystemFilter?: SkillEcosystem): SkillSummary[] {
    const ledgerData = this.ledger.readLedger();
    const pendingBySlug = new Map<string, number>();
    for (const s of ledgerData.suggestions) {
      if (s.status === "pending" || s.status === "drafted") {
        pendingBySlug.set(s.targetSkillSlug, (pendingBySlug.get(s.targetSkillSlug) ?? 0) + 1);
      }
    }

    const out: SkillSummary[] = [];
    for (const root of this.getRoots()) {
      if (ecosystemFilter && root.ecosystem !== ecosystemFilter) continue;
      this.scanDirForSkills(root, root.dir, true, pendingBySlug, out);
      this.scanDirForSkills(root, path.join(root.dir, ".disabled"), false, pendingBySlug, out);
    }

    // Mark overridden duplicate slugs across roots
    const seenActiveSlugs = new Set<string>();
    for (const item of out) {
      if (!item.enabled) continue;
      if (seenActiveSlugs.has(item.slug)) {
        item.overridden = true;
      } else {
        seenActiveSlugs.add(item.slug);
      }
    }

    return out.sort((a, b) => {
      if (a.ecosystem === "memloom" && b.ecosystem !== "memloom") return -1;
      if (b.ecosystem === "memloom" && a.ecosystem !== "memloom") return 1;
      return a.name.localeCompare(b.name);
    });
  }

  readSkill(id: string): FullSkill | null {
    const found = this.listSkills().find((s) => s.id === id || s.slug === id);
    if (!found || !fs.existsSync(found.skillMdPath)) return null;
    const rawMarkdown = fs.readFileSync(found.skillMdPath, "utf8");
    const parsed = parseFrontmatter(rawMarkdown);
    return {
      ...found,
      sha256: sha256(rawMarkdown),
      body: parsed.body,
      rawMarkdown,
    };
  }

  toggleSkill(id: string, enabled: boolean): SkillSummary | null {
    const found = this.listSkills().find((s) => s.id === id);
    if (!found) return null;
    if (found.enabled === enabled) return found;

    const root = this.getRoots().find((r) => r.ecosystem === found.ecosystem);
    if (!root) return null;

    const activeFolder = path.join(root.dir, found.slug);
    const disabledRoot = path.join(root.dir, ".disabled");
    const disabledFolder = path.join(disabledRoot, found.slug);

    if (enabled) {
      if (fs.existsSync(disabledFolder) && !fs.existsSync(activeFolder)) {
        fs.mkdirSync(root.dir, { recursive: true });
        fs.renameSync(disabledFolder, activeFolder);
      }
    } else {
      if (fs.existsSync(activeFolder) && !fs.existsSync(disabledFolder)) {
        fs.mkdirSync(disabledRoot, { recursive: true });
        fs.renameSync(activeFolder, disabledFolder);
      }
    }

    return this.listSkills().find((s) => s.id === id) ?? null;
  }

  saveSkill(input: {
    slug?: string;
    name?: string;
    description?: string;
    body?: string;
    rawMarkdown?: string;
    targetId?: string;
    expectedSha256?: string;
    versionReason?: string;
  }): FullSkill {
    const privacy = this.settings.get().privacy;
    let slug = slugify(input.slug || input.name || "custom-skill");
    let md: string;

    if (input.rawMarkdown !== undefined) {
      md = redactText(input.rawMarkdown.trim(), privacy).text + "\n";
      const parsed = parseFrontmatter(md);
      if (parsed.data.name) slug = slugify(String(parsed.data.name));
    } else {
      const cleanDesc = redactText((input.description || "").trim().replace(/\r?\n/g, " "), privacy).text;
      const cleanBody = redactText((input.body || "").trim(), privacy).text;
      md = `---\nname: ${slug}\ndescription: ${cleanDesc}\n---\n\n${cleanBody}\n`;
    }

    const byteSize = Buffer.byteLength(md, "utf8");
    if (byteSize > MAX_SKILL_MD_BYTES) {
      throw new Error(
        `SKILL.md size (${byteSize} bytes) exceeds 64 KiB limit (${MAX_SKILL_MD_BYTES}). Move detailed sections to references/.`,
      );
    }

    let destSkillMd = path.join(this.memloomSkillsDir, slug, "SKILL.md");
    let targetId = `memloom:${slug}`;

    if (input.targetId) {
      const existing = this.listSkills().find((s) => s.id === input.targetId);
      if (existing) {
        if (existing.isSymlink) {
          throw new Error("Linked skill is read-only; fork/save into Memloom Native skills instead.");
        }
        destSkillMd = existing.skillMdPath;
        targetId = existing.id;
        slug = existing.slug;
      }
    }

    // Optimistic SHA-256 hash fence check
    if (fs.existsSync(destSkillMd) && input.expectedSha256) {
      const currentHash = sha256(fs.readFileSync(destSkillMd, "utf8"));
      if (currentHash !== input.expectedSha256) {
        throw new RevisionConflictError(
          `SKILL.md '${slug}' was modified externally since read; reload before saving.`,
          input.expectedSha256,
          currentHash,
        );
      }
    }

    atomicWriteFileSync(destSkillMd, md);
    this.ledger.recordVersion(slug, md, input.versionReason || "save");
    return this.readSkill(targetId)!;
  }

  rollbackToVersion(skillIdOrSlug: string, versionId: string): FullSkill {
    const existing = this.readSkill(skillIdOrSlug);
    const slug = existing ? existing.slug : slugify(skillIdOrSlug);
    const historicalMd = this.ledger.readVersionMarkdown(slug, versionId);
    if (!historicalMd) {
      throw new Error(`Version ${versionId} not found for skill '${slug}'`);
    }
    return this.saveSkill({
      slug,
      rawMarkdown: historicalMd,
      targetId: existing?.id,
      versionReason: `rollback:${versionId.slice(0, 8)}`,
    });
  }

  removeSkillToTrash(id: string) {
    const found = this.listSkills().find((s) => s.id === id);
    if (!found) throw new Error(`Skill not found: ${id}`);
    if (found.isSymlink) throw new Error("Cannot trash a symlinked skill directory.");
    const folderPath = path.dirname(found.skillMdPath);
    return this.ledger.moveToTrash(found.slug, found.ecosystem, folderPath);
  }

  restoreSkillFromTrash(trashId: string, options?: { renameSlug?: string; overwrite?: boolean }) {
    return this.ledger.restoreTrash(trashId, options);
  }

  /**
   * Adopts a reviewed (or auto-backtested) Skill Draft after verifying:
   * 1. Base SHA-256 hash has not drifted externally
   * 2. Backtest Non-Regression Gate passed (`!mustRegressed && candidateScore >= baselineScore`) unless `force === true`
   * 3. Daily auto-adopt budget quota when `isAutoAdopt === true`
   */
  adoptDraft(
    draftId: string,
    options?: {
      force?: boolean;
      isAutoAdopt?: boolean;
      deployTargets?: Array<Exclude<SkillEcosystem, "memloom">>;
    },
  ): { skill: FullSkill; deployed: string[] } {
    const ledgerData = this.ledger.readLedger();
    const draft = ledgerData.drafts.find((d) => d.id === draftId);
    if (!draft) throw new Error(`Skill draft not found: ${draftId}`);
    if (draft.status !== "review") {
      throw new Error(`Draft ${draftId} is already ${draft.status}`);
    }

    if (options?.isAutoAdopt) {
      const dailyLimit = this.settings.get().skillsEvolution.autoAdoptDailyLimit;
      const quota = this.ledger.reserveDailyAutoAdoptQuota(draft.targetSkillSlug, dailyLimit);
      if (!quota.allowed) {
        throw new Error(`Auto-adopt blocked: ${quota.reason}`);
      }
    }

    // Enforce Backtest Non-Regression Gate!
    if (!options?.force || options?.isAutoAdopt) {
      if (!draft.backtest) {
        throw new Error("Draft cannot be adopted without a completed Eval Backtest (or explicit manual force=true).");
      }
      if (draft.backtest.mustRegressed || !draft.backtest.passed) {
        throw new Error(
          `Backtest regression gate blocked adoption: baseline=${draft.backtest.baselineScore} -> candidate=${draft.backtest.candidateScore} (mustRegressed=${draft.backtest.mustRegressed}).`,
        );
      }
    }

    const existing = this.readSkill(`memloom:${draft.targetSkillSlug}`) ?? this.readSkill(draft.targetSkillSlug);
    const saved = this.saveSkill({
      slug: draft.targetSkillSlug,
      rawMarkdown: draft.proposedMarkdown,
      targetId: existing?.id,
      expectedSha256: draft.action === "improve" ? draft.baseHash : undefined,
      versionReason: `adopt-draft:${draft.id.slice(0, 8)}`,
    });

    this.ledger.markDraftAdopted(draft.id);

    let deployed: string[] = [];
    if (options?.deployTargets?.length) {
      deployed = this.deploySkill(saved.id, options.deployTargets).deployed;
    }
    return { skill: saved, deployed };
  }

  /**
   * 在安装前预览并验证远程市场技能的正文、伴随文件与当前本地安装状态。
   */
  async previewMarketSkill(item: MarketSkillItem, fetcher?: typeof fetch): Promise<MarketSkillPreview> {
    const preview = await this.market.previewAndVerify(item, fetcher);
    const ledger = this.ledger.readLedger();
    const localSkills = this.listSkills();
    const [reconciled] = reconcileInstallStates(
      [{ ...item, sha256: preview.verifiedSha256 }],
      ledger.installedFromMarket,
      localSkills,
    );
    const localMatch = localSkills.find((s) => s.slug === item.slug);
    return {
      ...preview,
      installState: reconciled?.installState ?? "available",
      existingSha256: localMatch?.sha256,
    };
  }

  async installFromMarket(
    item: MarketSkillItem,
    options?: {
      deployTargets?: Array<Exclude<SkillEcosystem, "memloom">>;
      fetcher?: typeof fetch;
      allowUnsafeOverride?: boolean;
    },
  ): Promise<{
    skill: FullSkill;
    deployed: string[];
    verifiedSha256: string;
    merkleHash: string;
    extraFilesWritten: string[];
  }> {
    const preview = await this.market.previewAndVerify(item, options?.fetcher);
    if (!preview.staticAudit.passed && !options?.allowUnsafeOverride) {
      const reasons = preview.staticAudit.warnings.slice(0, 4).join("; ");
      throw new Error(`Blocked unsafe skill '${item.slug}' by static security audit: ${reasons}`);
    }
    const saved = this.saveSkill({
      slug: item.slug,
      rawMarkdown: preview.skillMarkdown,
      versionReason: `market-install:${item.sourceId}`,
    });

    const skillDir = path.resolve(path.dirname(saved.skillMdPath));
    const extraFilesWritten: string[] = [];
    for (const ef of preview.extraFiles) {
      if (!isSafeRelativeSkillPath(ef.relPath)) continue;
      const destPath = path.resolve(skillDir, ef.relPath);
      if (!destPath.startsWith(skillDir + path.sep)) continue;
      atomicWriteFileSync(destPath, ef.content);
      extraFilesWritten.push(ef.relPath);
    }

    const merkleHash =
      preview.merkleHash ??
      computeSkillTreeMerkleHash(
        preview.skillMarkdown,
        preview.extraFiles.filter((ef) => extraFilesWritten.includes(ef.relPath)),
      );

    let deployed: string[] = [];
    if (options?.deployTargets?.length) {
      deployed = this.deploySkill(saved.id, options.deployTargets).deployed;
    }

    this.ledger.recordMarketInstall(saved.slug, {
      sourceId: item.sourceId,
      originRef: item.skillMdUrl || item.repoOrUrl,
      sha256: saved.sha256,
      merkleHash,
      fileCount: 1 + extraFilesWritten.length,
      deployedEcosystems: deployed,
    });

    return {
      skill: saved,
      deployed,
      verifiedSha256: saved.sha256,
      merkleHash,
      extraFilesWritten,
    };
  }

  /**
   * 按全树 Merkle 哈希锁校验已安装市场技能目录完整性（捕获伴生脚本静默篡改与符号链接逃逸）。
   */
  verifyInstalledSkillIntegrity(slugInput: string): SkillIntegrityCheckResult {
    const slug = slugify(slugInput);
    const ledger = this.ledger.readLedger();
    const rec = ledger.installedFromMarket[slug];
    if (!rec || !rec.merkleHash) {
      return {
        ok: false,
        status: "unregistered",
        slug,
        reason: `Skill '${slug}' has no recorded full-tree Merkle lock baseline`,
      };
    }
    const skillDir = path.join(this.memloomSkillsDir, slug);
    if (!fs.existsSync(skillDir)) {
      return {
        ok: false,
        status: "missing",
        slug,
        expectedHash: rec.merkleHash,
        reason: `Installed skill directory missing: ${skillDir}`,
      };
    }
    const check = verifySkillTreeMerkleLock(skillDir, rec.merkleHash);
    if (check.symlinks.length > 0) {
      return {
        ok: false,
        status: "symlink-rejected",
        slug,
        expectedHash: check.expectedHash,
        actualHash: check.actualHash,
        fileCount: check.fileCount,
        symlinks: check.symlinks,
        reason: check.reason,
      };
    }
    return {
      ok: check.ok,
      status: check.ok ? "trusted" : "drifted",
      slug,
      expectedHash: check.expectedHash,
      actualHash: check.actualHash,
      fileCount: check.fileCount,
      symlinks: check.symlinks,
      reason: check.reason,
    };
  }

  /**
   * 将指定对话轨迹中的证据步骤转换为结构化评测用例。
   */
  evidenceToEvalCase(input: {
    trajectoryId: string;
    skillSlug: string;
    title?: string;
    stepNumbers?: number[];
  }): EvalCase {
    const traj = this.ledger.listTrajectories().find((t) => t.id === input.trajectoryId);
    if (!traj) throw new Error(`Trajectory not found: ${input.trajectoryId}`);

    const picked =
      input.stepNumbers?.length
        ? traj.steps.filter((s) => input.stepNumbers!.includes(s.step))
        : traj.steps.slice(0, 6);
    const chosen = picked.length > 0 ? picked : traj.steps.slice(0, 4);
    const slug = slugify(input.skillSlug);
    const prompt = chosen.map((s) => `[${s.kind}] ${s.summary}`).join("\n");
    const checks = chosen
      .filter((s) => s.kind === "correction" || s.kind === "tool_error" || s.kind === "user")
      .slice(0, 4)
      .map((s, idx) => ({
        id: `ev-chk-${idx + 1}`,
        description: s.summary.slice(0, 120),
        severity: (s.kind === "correction" ? "must" : "should") as "must" | "should",
      }));

    if (checks.length === 0) {
      checks.push({
        id: "ev-chk-1",
        description: `Follow ${slug} workflow accurately`,
        severity: "must",
      });
    }

    return this.evals.upsertCase({
      skillSlug: slug,
      title: input.title?.trim() || `Evidence ${traj.sessionId.slice(0, 16)}`,
      prompt,
      context: traj.workspace,
      checks,
    });
  }

  /**
   * 针对当前已安装技能或指定修订草案执行回归评测用例套件。
   */
  runSkillEvals(skillSlugInput: string, draftId?: string): BacktestRun {
    const slug = slugify(skillSlugInput);
    const existing = this.readSkill(`memloom:${slug}`) ?? this.readSkill(slug);
    const baselineMarkdown = existing?.rawMarkdown ?? "";
    const draft = draftId ? this.ledger.readLedger().drafts.find((d) => d.id === draftId) : undefined;
    const candidateMarkdown = draft?.proposedMarkdown ?? baselineMarkdown;
    return this.evals.recordBacktestRun({
      skillSlug: slug,
      draftId,
      baselineMarkdown,
      candidateMarkdown,
    });
  }

  deploySkill(
    skillIdOrSlug: string,
    targets: Array<Exclude<SkillEcosystem, "memloom">>,
  ): { deployed: string[]; skippedSymlinks: string[] } {
    const skill =
      this.readSkill(skillIdOrSlug.includes(":") ? skillIdOrSlug : `memloom:${skillIdOrSlug}`) ??
      this.readSkill(skillIdOrSlug);
    if (!skill) {
      throw new Error(`Skill not found: ${skillIdOrSlug}`);
    }

    const deployed: string[] = [];
    const skippedSymlinks: string[] = [];
    const roots = this.getRoots();

    for (const targetEco of targets) {
      const root = roots.find((r) => r.ecosystem === targetEco);
      if (!root) continue;
      const destFolder = path.join(root.dir, skill.slug);
      if (fs.existsSync(destFolder)) {
        try {
          if (fs.lstatSync(destFolder).isSymbolicLink()) {
            skippedSymlinks.push(`${targetEco}:${destFolder}`);
            continue;
          }
        } catch {
          // continue
        }
      }
      const destFile = path.join(destFolder, "SKILL.md");
      atomicWriteFileSync(destFile, skill.rawMarkdown);
      deployed.push(destFile);
    }

    return { deployed, skippedSymlinks };
  }

  listEvolutionCandidates(
    docs: DocumentVault,
    runtime: RuntimeMemoryStore,
    spaces: MemorySpaceStore,
  ): SkillEvolutionCandidate[] {
    const memloomSlugs = new Set(this.listSkills("memloom").map((s) => s.slug));
    const candidates: SkillEvolutionCandidate[] = [];

    for (const sp of spaces.listWithStats()) {
      if (sp.kind === "legacy") continue;
      const facts = runtime.list({ spaceId: sp.id, validity: "active" });
      const notes = docs.list({ spaceId: sp.id, status: "active" });

      const pitfallCount = facts.filter((f) => f.kind === "pitfall").length;
      const decisionCount = facts.filter((f) => f.kind === "decision").length;
      const guardrailCount = facts.filter((f) => f.kind === "guardrail" || f.kind === "preference").length;

      if (pitfallCount + decisionCount + guardrailCount < 2 && notes.length < 2) continue;
      const suggestedSlug = `${slugify(sp.id)}-playbook`;

      candidates.push({
        spaceId: sp.id,
        spaceName: sp.name,
        suggestedSlug,
        pitfallCount,
        decisionCount,
        guardrailCount,
        noteCount: notes.length,
        alreadyCrystallized: memloomSlugs.has(suggestedSlug),
      });
    }

    return candidates.sort(
      (a, b) =>
        b.pitfallCount + b.guardrailCount + b.decisionCount - (a.pitfallCount + a.guardrailCount + a.decisionCount),
    );
  }

  crystallizeFromSpace(
    spaceIdInput: string,
    docs: DocumentVault,
    runtime: RuntimeMemoryStore,
    options?: {
      slug?: string;
      deployTargets?: Array<Exclude<SkillEcosystem, "memloom">>;
    },
  ): { skill: FullSkill; deployed: string[] } {
    const spaceId = normalizeProjectKey(spaceIdInput);
    const facts = runtime.list({ spaceId, validity: "active" });
    const notes = docs.list({ spaceId, status: "active", limit: 6 });

    if (facts.length === 0 && notes.length === 0) {
      throw new Error(`No active memories found in space '${spaceId}' to crystallize.`);
    }

    const slug = slugify(options?.slug || `${spaceId}-playbook`);
    const guardrails = facts.filter((f) => f.kind === "guardrail" || f.kind === "preference");
    const pitfalls = facts.filter((f) => f.kind === "pitfall");
    const decisions = facts.filter((f) => f.kind === "decision" || f.kind === "fact");

    const description = `Domain guardrails, architecture decisions, and verified troubleshooting playbook for ${spaceId} (crystallized by Memloom at ${nowIso().slice(0, 10)}). Activate when working on ${spaceId} code, debugging, or reviewing changes.`;

    const lines: string[] = [
      `# ${spaceId} — Procedural Playbook & Guardrails`,
      "",
      `> Auto-crystallized from **${facts.length} atomic memories** and **${notes.length} knowledge notes** in Memloom space \`${spaceId}\`.`,
      "",
      "## When to Activate",
      `- Developing, refactoring, reviewing, or debugging tasks related to \`${spaceId}\`.`,
      "- Checking project conventions, build/test commands, or avoiding previously encountered pitfalls.",
    ];

    if (guardrails.length > 0) {
      lines.push("", "## Hard Guardrails & Preferences (L0/L1)");
      for (const g of guardrails) {
        lines.push(`- ${g.content}`);
      }
    }

    if (pitfalls.length > 0) {
      lines.push("", "## Known Pitfalls & Root-Cause Fixes");
      for (const p of pitfalls) {
        lines.push(`- **Pitfall**: ${p.content}`);
      }
    }

    if (decisions.length > 0) {
      lines.push("", "## Architecture Decisions & Conventions");
      for (const d of decisions) {
        lines.push(`- ${d.content}`);
      }
    }

    if (notes.length > 0) {
      lines.push("", "## Reference Knowledge Notes");
      for (const n of notes) {
        lines.push(`- **${n.title}** (\`${n.id.slice(0, 8)}\`): ${n.description}`);
      }
    }

    lines.push(
      "",
      "## Verification Checklist",
      "1. Verify changes comply with all Hard Guardrails listed above.",
      "2. Run the project's build & test suite cleanly before completing the task.",
      "3. Record any newly discovered pitfalls or decisions back via `memloom_remember` or `memloom_fact_supersede`.",
    );

    const skill = this.saveSkill({
      slug,
      name: slug,
      description,
      body: lines.join("\n"),
      versionReason: "crystallize-space",
    });

    let deployed: string[] = [];
    if (options?.deployTargets?.length) {
      deployed = this.deploySkill(skill.id, options.deployTargets).deployed;
    }

    return { skill, deployed };
  }
}

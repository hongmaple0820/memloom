import { normalizeProjectKey, nowIso } from "../config.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { SearchEngine } from "../store/search.js";
import { SettingsStore } from "../store/settings.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { DocumentVault } from "../store/vault.js";
import type { ReviewLedgerStore } from "../sync/review-ledger.js";
import type { ConsolidateReport } from "./consolidator.js";
import { MemoryConsolidator } from "./consolidator.js";
import type { BackgroundLlmWorker } from "./llm-worker.js";

export interface TierSpillReport {
  demotedL0ToL1: string[];
  demotedL1ToL2: string[];
  promotedL2ToL1: string[];
}

export interface SleepCycleReport {
  executedAt: string;
  dryRun: boolean;
  spilledL0ToL1: number;
  spilledL1ToL2: number;
  promotedL2ToL1: number;
  archivedL2FactsToL3?: number;
  synthesizedDigestNotes: Array<{ id: string; title: string; spaceId: string; sourceCount: number }>;
  consolidate: ConsolidateReport;
}

/**
 * Cognitive Sleep-Time Consolidation & Tier Budget Governor:
 * 1. Enforces L0 & L1 byte watermarks by automatically spilling lowest-vitality unpinned items down a tier.
 * 2. Promotes positively-adopted (adopted >= 2, negativeFeedback === 0) L2 facts up to L1 hot working memory when headroom exists.
 * 3. Clusters >= 4 unlinked domain facts into a structured L2 Markdown Digest Note (`[[wikilinked]]`).
 * 4. Deduplicates near-identical records and cold-archives stale notes into L3.
 */
export class SleepConsolidator {
  constructor(
    private readonly docs: DocumentVault,
    private readonly runtime: RuntimeMemoryStore,
    private readonly search: SearchEngine,
    private readonly settings: SettingsStore,
    private readonly spaces: MemorySpaceStore,
    private readonly consolidator: MemoryConsolidator,
  ) {}

  /**
   * Fast, deterministic budget spillover check (safe to run synchronously after writes).
   */
  governTiers(dryRun = false): TierSpillReport {
    const cfg = this.settings.get().tiers;
    const vitality = this.search.getVitalitySnapshot();
    const demotedL0ToL1: string[] = [];
    const demotedL1ToL2: string[] = [];
    const promotedL2ToL1: string[] = [];

    const scoreEntry = (id: string, importance: number): number => {
      const v = vitality.get(`runtime:${id}`);
      const adopted = v?.adopted ?? 0;
      const neg = v?.negativeFeedback ?? 0;
      return importance + 0.18 * Math.log(1 + adopted) - 0.35 * neg;
    };

    // 1. Govern L0 global persona/guardrail budget
    const activeL0 = this.runtime
      .list({ tier: "L0", validity: "active" })
      .filter((f) => this.spaces.isRecallEnabled(f.spaceId || f.domain));
    let l0Bytes = activeL0.reduce((sum, f) => sum + Buffer.byteLength(f.content, "utf8"), 0);

    if (l0Bytes > cfg.l0BudgetBytes) {
      const candidates = activeL0
        .filter((f) => !f.pinned && f.kind !== "guardrail")
        .sort((a, b) => scoreEntry(a.id, a.importance) - scoreEntry(b.id, b.importance));
      for (const c of candidates) {
        if (l0Bytes <= cfg.l0BudgetBytes) break;
        demotedL0ToL1.push(c.id);
        l0Bytes -= Buffer.byteLength(c.content, "utf8");
        if (!dryRun) {
          this.runtime.setTier(c.id, "L1");
        }
      }
    }

    // 2. Govern L1 hot working memory budget per active space
    const activeL1 = this.runtime
      .list({ tier: "L1", validity: "active" })
      .filter((f) => this.spaces.isRecallEnabled(f.spaceId || f.domain));

    const bySpace = new Map<string, typeof activeL1>();
    for (const f of activeL1) {
      const sp = normalizeProjectKey(f.spaceId || f.domain);
      const arr = bySpace.get(sp) ?? [];
      arr.push(f);
      bySpace.set(sp, arr);
    }

    for (const [, list] of bySpace) {
      let used = list.reduce((sum, f) => sum + Buffer.byteLength(f.content, "utf8"), 0);
      if (used <= cfg.l1BudgetBytes) continue;
      const evictable = list
        .filter((f) => !f.pinned)
        .sort((a, b) => scoreEntry(a.id, a.importance) - scoreEntry(b.id, b.importance));
      for (const item of evictable) {
        if (used <= cfg.l1BudgetBytes) break;
        demotedL1ToL2.push(item.id);
        used -= Buffer.byteLength(item.content, "utf8");
        if (!dryRun) {
          this.runtime.setTier(item.id, "L2");
        }
      }
    }

    return { demotedL0ToL1, demotedL1ToL2, promotedL2ToL1 };
  }

  /**
   * Full Sleep-Time Consolidation cycle (`闲时睡眠整合`).
   */
  runSleepCycle(options?: {
    dryRun?: boolean;
    archiveStaleDays?: number;
    archiveStaleFactDays?: number;
  }): SleepCycleReport {
    const dryRun = Boolean(options?.dryRun);
    const cfg = this.settings.get().tiers;
    const vitality = this.search.getVitalitySnapshot();

    // Step 1: Spillover governance
    const spill = this.governTiers(dryRun);

    // Step 2: Promote positively adopted L2 facts (adopted >= 2, negativeFeedback === 0) up to L1 if headroom exists
    const activeL2 = this.runtime
      .list({ tier: "L2", validity: "active" })
      .filter((f) => this.spaces.isRecallEnabled(f.spaceId || f.domain));

    for (const f of activeL2) {
      const v = vitality.get(`runtime:${f.id}`);
      const adopted = v?.adopted ?? 0;
      const neg = v?.negativeFeedback ?? 0;
      if (adopted < 2 || neg > 0) continue;
      const sp = normalizeProjectKey(f.spaceId || f.domain);
      const currentL1Bytes = this.runtime
        .list({ tier: "L1", spaceId: sp, validity: "active" })
        .reduce((s, x) => s + Buffer.byteLength(x.content, "utf8"), 0);
      const itemBytes = Buffer.byteLength(f.content, "utf8");
      if (currentL1Bytes + itemBytes <= cfg.l1BudgetBytes * 0.85) {
        spill.promotedL2ToL1.push(f.id);
        if (!dryRun) {
          this.runtime.setTier(f.id, "L1");
        }
      }
    }

    // Step 3: Cluster >= 4 uncondensed facts in a project space into a structured L2 Semantic Digest Note
    const synthesizedDigestNotes: SleepCycleReport["synthesizedDigestNotes"] = [];
    const allActiveFacts = this.runtime
      .list({ validity: "active" })
      .filter((f) => {
        const sp = normalizeProjectKey(f.spaceId || f.domain);
        return !sp.startsWith("legacy") && !f.tags.includes("digested") && this.spaces.isRecallEnabled(sp);
      });

    const clusterMap = new Map<string, typeof allActiveFacts>();
    for (const f of allActiveFacts) {
      const sp = normalizeProjectKey(f.spaceId || f.domain);
      const arr = clusterMap.get(sp) ?? [];
      arr.push(f);
      clusterMap.set(sp, arr);
    }

    for (const [sp, group] of clusterMap) {
      if (group.length < 4) continue;
      const title = `[Cognitive Digest] ${sp} — Consolidated Decisions & Pitfalls`;
      if (!dryRun) {
        const lines: string[] = [
          `# ${title}`,
          "",
          `> Automatically consolidated from ${group.length} atomic memories during Sleep-Time Consolidation.`,
          "",
          "## Key Decisions & Conventions",
        ];
        const decisions = group.filter((g) => g.kind === "decision" || g.kind === "fact" || g.kind === "preference");
        const pitfalls = group.filter((g) => g.kind === "pitfall" || g.kind === "guardrail");
        for (const d of decisions) {
          lines.push(`- **[${d.kind}]** ${d.content}`);
        }
        if (pitfalls.length > 0) {
          lines.push("", "## Pitfalls & Guardrails");
          for (const p of pitfalls) {
            lines.push(`- **[${p.kind}]** ${p.content}`);
          }
        }
        const saved = this.docs.upsert({
          title,
          description: `Sleep-consolidated semantic summary of ${group.length} facts for ${sp}.`,
          body: lines.join("\n"),
          project: sp,
          spaceId: sp,
          tags: ["sleep-digest", sp],
          sourceAgent: "memloom-sleep",
        });
        for (const item of group) {
          this.runtime.update(item.id, {
            tags: Array.from(new Set([...item.tags, "digested"])),
          });
        }
        synthesizedDigestNotes.push({
          id: saved.document.id,
          title,
          spaceId: sp,
          sourceCount: group.length,
        });
      } else {
        synthesizedDigestNotes.push({
          id: "dry-run",
          title,
          spaceId: sp,
          sourceCount: group.length,
        });
      }
    }

    // Step 3.5: Demote unpinned, 0-hit L2 facts older than archiveStaleFactDays (default 30d) to L3 cold storage
    const staleFactDays = options?.archiveStaleFactDays ?? 30;
    const staleFactCutoffMs = Date.now() - staleFactDays * 24 * 60 * 60 * 1000;
    let archivedL2FactsToL3 = 0;
    if (staleFactDays > 0) {
      const coldCandidates = this.runtime
        .list({ tier: "L2", validity: "active" })
        .filter((f) => !f.pinned && this.spaces.isRecallEnabled(f.spaceId || f.domain));
      for (const f of coldCandidates) {
        const v = vitality.get(`runtime:${f.id}`);
        const hits = v?.hits ?? 0;
        const adopted = v?.adopted ?? 0;
        const ts = Date.parse(f.updatedAt || f.createdAt || "");
        if (hits === 0 && adopted === 0 && Number.isFinite(ts) && ts < staleFactCutoffMs) {
          archivedL2FactsToL3++;
          if (!dryRun) {
            this.runtime.setTier(f.id, "L3");
          }
        }
      }
    }

    // Step 4: Deduplicate & archive stale L2 notes to L3
    const consolidate = this.consolidator.consolidate({
      dryRun,
      archiveStaleDays: options?.archiveStaleDays ?? 90,
    });

    const executedAt = nowIso();
    if (!dryRun) {
      this.settings.update({ lastSleepAt: executedAt });
      this.search.rebuildIndex();
    }

    return {
      executedAt,
      dryRun,
      spilledL0ToL1: spill.demotedL0ToL1.length,
      spilledL1ToL2: spill.demotedL1ToL2.length,
      promotedL2ToL1: spill.promotedL2ToL1.length,
      archivedL2FactsToL3,
      synthesizedDigestNotes,
      consolidate,
    };
  }

  /**
   * Async LLM-assisted Sleep Consolidation:
   * - Synthesizes project facts into cohesive Markdown digests via `BackgroundLlmWorker` when enabled
   * - Scans for semantic contradictions and queues non-destructive `ReviewPlanRecord` entries into Review Ledger
   */
  async runSleepCycleAsync(options?: {
    dryRun?: boolean;
    archiveStaleDays?: number;
    archiveStaleFactDays?: number;
    llm?: BackgroundLlmWorker;
    reviewLedger?: ReviewLedgerStore;
    fetcher?: typeof fetch;
  }): Promise<SleepCycleReport & { llmSynthesizedCount: number; contradictionPlansCreated: number }> {
    const dryRun = Boolean(options?.dryRun);
    let llmSynthesizedCount = 0;
    let contradictionPlansCreated = 0;

    // 1. Pre-synthesize clusters via LLM before deterministic cycle marks items digested
    const synthesizedDigestNotes: SleepCycleReport["synthesizedDigestNotes"] = [];

    if (!dryRun && options?.llm?.isConfigured("sleepSynthesis")) {
      const allActiveFacts = this.runtime
        .list({ validity: "active" })
        .filter((f) => {
          const sp = normalizeProjectKey(f.spaceId || f.domain);
          return !sp.startsWith("legacy") && !f.tags.includes("digested") && this.spaces.isRecallEnabled(sp);
        });

      const clusterMap = new Map<string, typeof allActiveFacts>();
      for (const f of allActiveFacts) {
        const sp = normalizeProjectKey(f.spaceId || f.domain);
        const arr = clusterMap.get(sp) ?? [];
        arr.push(f);
        clusterMap.set(sp, arr);
      }

      for (const [sp, group] of clusterMap) {
        if (group.length < 4) continue;
        const md = await options.llm.synthesizeDigestMarkdown(sp, group, options.fetcher);
        if (!md) continue;
        const title = `[Cognitive Digest] ${sp} — Consolidated Decisions & Pitfalls`;
        const saved = this.docs.upsert({
          title,
          description: `LLM-synthesized semantic summary of ${group.length} facts for ${sp}.`,
          body: md,
          project: sp,
          spaceId: sp,
          tags: ["sleep-digest", "llm-synthesized", sp],
          sourceAgent: "memloom-sleep",
        });
        for (const item of group) {
          this.runtime.update(item.id, {
            tags: Array.from(new Set([...item.tags, "digested"])),
          });
        }
        llmSynthesizedCount++;
        synthesizedDigestNotes.push({
          id: saved.document.id,
          title,
          spaceId: sp,
          sourceCount: group.length,
        });
      }
    }

    // 2. Run deterministic tier spillover, promotions, remaining digests & archive cleanup
    const baseReport = this.runSleepCycle({
      dryRun,
      archiveStaleDays: options?.archiveStaleDays,
      archiveStaleFactDays: options?.archiveStaleFactDays,
    });
    baseReport.synthesizedDigestNotes = [...synthesizedDigestNotes, ...baseReport.synthesizedDigestNotes];

    // 3. Detect semantic contradictions across active spaces and queue Review Ledger plans
    if (!dryRun && options?.llm && options.reviewLedger) {
      const activeFacts = this.runtime.list({ validity: "active" });
      const bySpace = new Map<string, typeof activeFacts>();
      for (const f of activeFacts) {
        const sp = normalizeProjectKey(f.spaceId || f.domain);
        if (!this.spaces.isRecallEnabled(sp)) continue;
        const arr = bySpace.get(sp) ?? [];
        arr.push(f);
        bySpace.set(sp, arr);
      }

      for (const [sp, list] of bySpace) {
        if (list.length < 2) continue;
        const conflicts = await options.llm.detectContradictions(list, options.fetcher);
        if (conflicts.length === 0) continue;
        options.reviewLedger.createPlan({
          title: `Sleep Contradiction Check · ${sp} (${conflicts.length})`,
          userInstruction: "Detected potentially conflicting facts during sleep consolidation. Review & select checkboxes to supersede.",
          operations: conflicts.map((c) => ({
            kind: "replace_fact",
            targetId: c.existingId,
            spaceId: sp,
            proposedContent: c.suggestedMergedContent,
            reason: `${c.reason} (Previous: "${c.existingContent.slice(0, 72)}")`,
          })),
        });
        contradictionPlansCreated++;
      }
    }

    return {
      ...baseReport,
      llmSynthesizedCount,
      contradictionPlansCreated,
    };
  }
}

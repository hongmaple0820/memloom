import { atomicWriteJsonSync, nowIso, readJsonSafe } from "../config.js";
import { withFileLockSync } from "../store/file-lock.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { ulid } from "../store/ulid.js";
import { DocumentVault } from "../store/vault.js";
import type { VaultPaths } from "../types.js";

export type ReviewOperationKind = "replace_fact" | "add_fact" | "archive_doc" | "keep_both";

export interface ReviewPlanOperation {
  index: number;
  kind: ReviewOperationKind;
  targetId?: string;
  spaceId: string;
  proposedContent?: string;
  reason: string;
}

export interface ReviewPlanRecord {
  id: string;
  title: string;
  userInstruction?: string;
  status: "pending" | "accepted" | "rejected" | "completed";
  comments: Array<{ text: string; createdAt: string }>;
  operations: ReviewPlanOperation[];
  appliedOperations: number[];
  createdAt: string;
  updatedAt: string;
}

interface ReviewLedgerFile {
  version: 1;
  plans: ReviewPlanRecord[];
}

/**
 * Checkbox-Selectable Consolidation & Conflict Review Ledger (`state/review-ledger.json`, mode `0600`).
 * Matches dsh-mnemon's Memory Consolidation Ledger:
 * - Plans never overwrite live memories without user approval
 * - Rejected plans require explicit `reopen` before comments feed a new run
 * - Accepted plans can execute a partial subset of checkboxes (`appliedOperations`), staying open until 100% applied
 */
export class ReviewLedgerStore {
  readonly filePath: string;
  readonly lockPath: string;

  constructor(
    paths: VaultPaths,
    private readonly runtime: RuntimeMemoryStore,
    private readonly docs: DocumentVault,
  ) {
    this.filePath = paths.reviewLedgerPath;
    this.lockPath = `${paths.reviewLedgerPath}.lock`;
  }

  private readStore(): ReviewLedgerFile {
    const raw = readJsonSafe<Partial<ReviewLedgerFile>>(this.filePath, {});
    return {
      version: 1,
      plans: Array.isArray(raw.plans) ? raw.plans : [],
    };
  }

  private writeStore(store: ReviewLedgerFile): void {
    store.plans = store.plans.slice(0, 200);
    atomicWriteJsonSync(this.filePath, store, 0o600);
  }

  listPlans(includeCompleted = false): ReviewPlanRecord[] {
    const all = this.readStore().plans;
    return includeCompleted ? all : all.filter((p) => p.status !== "completed");
  }

  createPlan(input: {
    title: string;
    userInstruction?: string;
    operations: Array<Omit<ReviewPlanOperation, "index">>;
  }): ReviewPlanRecord {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const now = nowIso();
      const plan: ReviewPlanRecord = {
        id: ulid(),
        title: input.title.trim(),
        userInstruction: input.userInstruction?.trim(),
        status: "pending",
        comments: [],
        operations: input.operations.map((op, idx) => ({ ...op, index: idx })),
        appliedOperations: [],
        createdAt: now,
        updatedAt: now,
      };
      store.plans.unshift(plan);
      this.writeStore(store);
      return plan;
    });
  }

  addComment(planId: string, comment: string): ReviewPlanRecord {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const plan = store.plans.find((p) => p.id === planId);
      if (!plan) throw new Error(`Review plan not found: ${planId}`);
      plan.comments.push({ text: comment.trim(), createdAt: nowIso() });
      plan.updatedAt = nowIso();
      this.writeStore(store);
      return plan;
    });
  }

  setStatus(planId: string, status: "accepted" | "rejected" | "pending"): ReviewPlanRecord {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const plan = store.plans.find((p) => p.id === planId);
      if (!plan) throw new Error(`Review plan not found: ${planId}`);
      plan.status = status;
      plan.updatedAt = nowIso();
      this.writeStore(store);
      return plan;
    });
  }

  /**
   * Applies only the checked operation indices (`selectedIndices`).
   * Keeps the plan in the active list showing `appliedOperations.length / operations.length` until every operation is applied!
   */
  applyOperations(planId: string, selectedIndices: number[]): { plan: ReviewPlanRecord; appliedNow: number } {
    if (!Array.isArray(selectedIndices) || selectedIndices.length === 0) {
      throw new Error("Select at least one operation checkbox to execute.");
    }

    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const plan = store.plans.find((p) => p.id === planId);
      if (!plan) throw new Error(`Review plan not found: ${planId}`);
      if (plan.status === "rejected") {
        throw new Error("Rejected review plans must be reopened and accepted before execution.");
      }
      plan.status = "accepted";

      const alreadyApplied = new Set(plan.appliedOperations);
      let appliedNow = 0;

      for (const idx of selectedIndices) {
        if (alreadyApplied.has(idx)) continue;
        const op = plan.operations.find((o) => o.index === idx);
        if (!op) continue;

        if (op.kind === "replace_fact" && op.targetId && op.proposedContent) {
          this.runtime.supersede(op.targetId, op.proposedContent, { reason: op.reason, sourceAgent: "review-ledger" });
        } else if (op.kind === "add_fact" && op.proposedContent) {
          this.runtime.add({
            content: op.proposedContent,
            domain: op.spaceId,
            spaceId: op.spaceId,
            sourceAgent: "review-ledger",
          });
        } else if (op.kind === "archive_doc" && op.targetId) {
          this.docs.archive(op.targetId);
        }
        alreadyApplied.add(idx);
        appliedNow++;
      }

      plan.appliedOperations = Array.from(alreadyApplied).sort((a, b) => a - b);
      if (plan.appliedOperations.length >= plan.operations.length) {
        plan.status = "completed";
      }
      plan.updatedAt = nowIso();
      this.writeStore(store);
      return { plan, appliedNow };
    });
  }
}

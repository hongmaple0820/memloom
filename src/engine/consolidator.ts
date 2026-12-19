import { scanSecrets, type SecretFinding } from "../security/redactor.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { SearchEngine } from "../store/search.js";
import { SessionStore } from "../store/sessions.js";
import { TaskStore } from "../store/tasks.js";
import { DocumentVault } from "../store/vault.js";
import { BackupManager } from "./backup.js";

export interface DuplicateDocCandidate {
  keepId: string;
  keepTitle: string;
  archiveId: string;
  archiveTitle: string;
  similarity: number;
}

export interface DuplicateRuntimeCandidate {
  keepId: string;
  removeId: string;
  similarity: number;
  preview: string;
}

export interface PrivacyAlert {
  recordKind: "fact" | "note";
  id: string;
  title: string;
  domain: string;
  findings: SecretFinding[];
}

export interface HealthAudit {
  unscopedDocuments: number;
  inProgressWithoutNextStep: Array<{ id: string; title: string; project: string }>;
  blockedTasks: Array<{ id: string; title: string; project: string; blockers: string[] }>;
  staleDocuments: Array<{ id: string; title: string; updatedAt: string }>;
  privacyAlerts: PrivacyAlert[];
  latestBackupAt?: string;
}

export interface ConsolidateOptions {
  dryRun?: boolean;
  docSimilarityThreshold?: number;
  runtimeSimilarityThreshold?: number;
  archiveStaleDays?: number;
}

export interface ConsolidateReport {
  dryRun: boolean;
  safetyBackupDir?: string;
  duplicateDocs: DuplicateDocCandidate[];
  duplicateRuntime: DuplicateRuntimeCandidate[];
  archivedDocIds: string[];
  removedRuntimeIds: string[];
  health: HealthAudit;
}

export function buildShinglesHelper(text: string): Set<string> {
  return buildShingles(text);
}

function buildShingles(text: string): Set<string> {
  const norm = text
    .toLowerCase()
    .replace(/[`*_#>\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const set = new Set<string>();
  if (!norm) return set;

  const tokens = norm.match(/[a-z0-9_.-]{2,}|[\u4e00-\u9fff]+/g) ?? [];
  for (const tok of tokens) {
    if (/^[\u4e00-\u9fff]+$/.test(tok)) {
      if (tok.length <= 2) {
        set.add(tok);
      } else {
        for (let i = 0; i <= tok.length - 2; i++) {
          set.add(tok.slice(i, i + 2));
        }
      }
    } else {
      set.add(tok);
    }
  }
  return set;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersect = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) {
    if (large.has(item)) intersect++;
  }
  const union = a.size + b.size - intersect;
  const jaccard = union === 0 ? 0 : intersect / union;

  if (small.size >= 8 && small.size / large.size >= 0.5) {
    const containment = intersect / small.size;
    return Math.max(jaccard, containment * 0.9);
  }
  return jaccard;
}

export class MemoryConsolidator {
  constructor(
    private readonly docs: DocumentVault,
    private readonly runtime: RuntimeMemoryStore,
    private readonly tasks: TaskStore,
    _sessions: SessionStore,
    private readonly search: SearchEngine,
    private readonly backup: BackupManager,
  ) {}

  audit(staleDays = 90): HealthAudit {
    const activeDocs = this.docs.list({ status: "active" });
    const openTasks = this.tasks.list({ openOnly: true });
    const snapshots = this.backup.listSnapshots();

    const cutoffMs = Date.now() - staleDays * 24 * 60 * 60 * 1000;
    const staleDocuments = activeDocs
      .filter((d) => Date.parse(d.updatedAt) < cutoffMs)
      .map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt }));

    const privacyAlerts: PrivacyAlert[] = [];
    for (const fact of this.runtime.list()) {
      const findings = scanSecrets(fact.content);
      if (findings.length > 0) {
        privacyAlerts.push({
          recordKind: "fact",
          id: fact.id,
          title: fact.content.slice(0, 64),
          domain: fact.domain || fact.project || "personal",
          findings,
        });
      }
    }
    for (const entry of activeDocs) {
      const full = this.docs.get(entry.id);
      if (!full) continue;
      const findings = scanSecrets(`${full.title}\n${full.body}`);
      if (findings.length > 0) {
        privacyAlerts.push({
          recordKind: "note",
          id: full.id,
          title: full.title,
          domain: full.domain || full.project || "personal",
          findings,
        });
      }
    }

    return {
      unscopedDocuments: activeDocs.filter((d) => !d.project || d.project === "personal").length,
      inProgressWithoutNextStep: openTasks
        .filter((t) => t.status === "in_progress" && !t.nextStep?.trim())
        .map((t) => ({ id: t.id, title: t.title, project: t.project })),
      blockedTasks: openTasks
        .filter((t) => t.status === "blocked")
        .map((t) => ({ id: t.id, title: t.title, project: t.project, blockers: t.blockers ?? [] })),
      staleDocuments,
      privacyAlerts: privacyAlerts.slice(0, 30),
      latestBackupAt: snapshots[0]?.createdAt,
    };
  }

  consolidate(options: ConsolidateOptions = {}): ConsolidateReport {
    const dryRun = options.dryRun !== false;
    const docThreshold = options.docSimilarityThreshold ?? 0.72;
    const runtimeThreshold = options.runtimeSimilarityThreshold ?? 0.78;
    const health = this.audit(options.archiveStaleDays ?? 90);

    const activeEntries = this.docs.list({ status: "active" });
    const docShingles = activeEntries.map((entry) => {
      const full = this.docs.get(entry.id);
      const text = `${entry.title}\n${entry.description}\n${full?.body ?? ""}`;
      return {
        entry,
        bodyLen: full?.body.length ?? 0,
        shingles: buildShingles(text),
      };
    });

    const duplicateDocs: DuplicateDocCandidate[] = [];
    const archiveDocIdsSet = new Set<string>();

    for (let i = 0; i < docShingles.length; i++) {
      const a = docShingles[i];
      if (archiveDocIdsSet.has(a.entry.id)) continue;
      for (let j = i + 1; j < docShingles.length; j++) {
        const b = docShingles[j];
        if (archiveDocIdsSet.has(b.entry.id)) continue;
        if (a.entry.project && b.entry.project && a.entry.project !== b.entry.project) continue;

        const sim = jaccardSimilarity(a.shingles, b.shingles);
        if (sim >= docThreshold) {
          const keepA =
            a.entry.updatedAt > b.entry.updatedAt ||
            (a.entry.updatedAt === b.entry.updatedAt && a.bodyLen >= b.bodyLen);
          const keep = keepA ? a.entry : b.entry;
          const drop = keepA ? b.entry : a.entry;
          archiveDocIdsSet.add(drop.id);
          duplicateDocs.push({
            keepId: keep.id,
            keepTitle: keep.title,
            archiveId: drop.id,
            archiveTitle: drop.title,
            similarity: Number(sim.toFixed(3)),
          });
        }
      }
    }

    const runtimeEntries = this.runtime.list();
    const rtShingles = runtimeEntries.map((entry) => ({
      entry,
      shingles: buildShingles(entry.content),
    }));

    const duplicateRuntime: DuplicateRuntimeCandidate[] = [];
    const removeRuntimeIdsSet = new Set<string>();

    for (let i = 0; i < rtShingles.length; i++) {
      const a = rtShingles[i];
      if (removeRuntimeIdsSet.has(a.entry.id)) continue;
      const spaceA = (a.entry.spaceId || a.entry.domain || a.entry.project || "personal").toLowerCase();
      for (let j = i + 1; j < rtShingles.length; j++) {
        const b = rtShingles[j];
        if (removeRuntimeIdsSet.has(b.entry.id)) continue;
        const spaceB = (b.entry.spaceId || b.entry.domain || b.entry.project || "personal").toLowerCase();
        // Never deduplicate facts across distinct memory spaces
        if (spaceA !== spaceB) continue;
        const sim = jaccardSimilarity(a.shingles, b.shingles);
        if (sim >= runtimeThreshold) {
          const keepA =
            a.entry.importance > b.entry.importance ||
            (a.entry.importance === b.entry.importance && a.entry.updatedAt > b.entry.updatedAt) ||
            (a.entry.importance === b.entry.importance &&
              a.entry.updatedAt === b.entry.updatedAt &&
              a.entry.content.length >= b.entry.content.length);
          const keep = keepA ? a.entry : b.entry;
          const drop = keepA ? b.entry : a.entry;
          removeRuntimeIdsSet.add(drop.id);
          duplicateRuntime.push({
            keepId: keep.id,
            removeId: drop.id,
            similarity: Number(sim.toFixed(3)),
            preview: drop.content.slice(0, 120),
          });
        }
      }
    }

    if (options.archiveStaleDays && options.archiveStaleDays > 0) {
      for (const stale of health.staleDocuments) {
        archiveDocIdsSet.add(stale.id);
      }
    }

    const archivedDocIds: string[] = [];
    const removedRuntimeIds: string[] = [];
    let safetyBackupDir: string | undefined;

    if (!dryRun && (archiveDocIdsSet.size > 0 || removeRuntimeIdsSet.size > 0)) {
      const snap = this.backup.createSnapshot({ label: "pre-consolidate" });
      safetyBackupDir = snap.snapshotDir;

      for (const id of archiveDocIdsSet) {
        if (this.docs.archive(id)) {
          archivedDocIds.push(id);
        }
      }
      for (const id of removeRuntimeIdsSet) {
        if (this.runtime.remove(id)) {
          removedRuntimeIds.push(id);
        }
      }
      this.search.rebuildIndex();
    }

    return {
      dryRun,
      safetyBackupDir,
      duplicateDocs,
      duplicateRuntime,
      archivedDocIds,
      removedRuntimeIds,
      health,
    };
  }
}

import { normalizeProjectKey, nowIso } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { ProjectTask, TaskPriority, TaskRecord, TaskStatus, VaultPaths } from "../types.js";
import { RecordRepository } from "./repository.js";
import { SettingsStore } from "./settings.js";
import { ulid } from "./ulid.js";

export interface UpsertTaskInput {
  id?: string;
  externalId?: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  project: string;
  workspacePath?: string;
  sourceAgent?: string;
  nextStep?: string;
  blockers?: string[];
  linkedDocIds?: string[];
  linkedSessionIds?: string[];
}

const PRIORITY_RANK: Record<TaskPriority, number> = { p0: 0, p1: 1, p2: 2, p3: 3 };
const STATUS_RANK: Record<TaskStatus, number> = {
  in_progress: 0,
  blocked: 1,
  todo: 2,
  done: 3,
  cancelled: 4,
};

function toProjectTask(rec: TaskRecord): ProjectTask {
  return {
    id: rec.id,
    externalId: rec.externalId,
    title: rec.title,
    description: rec.description,
    status: rec.status,
    priority: rec.priority,
    project: rec.domain,
    workspacePath: rec.workspacePath,
    sourceAgent: rec.sourceAgent,
    nextStep: rec.nextStep,
    blockers: rec.blockers,
    linkedDocIds: rec.linkedDocIds,
    linkedSessionIds: rec.linkedSessionIds,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    rev: rec.rev,
  };
}

/**
 * Storage v2 Cross-Agent Task Store (`records/tasks/<ulid>.json`).
 * Zero monolithic file conflicts across synced devices.
 */
export class TaskStore {
  constructor(
    _paths: VaultPaths,
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
  ) {}

  readFile(): { version: 2; updatedAt: string; tasks: ProjectTask[] } {
    return {
      version: 2,
      updatedAt: nowIso(),
      tasks: this.list(),
    };
  }

  private sortTasks(tasks: ProjectTask[]): ProjectTask[] {
    return [...tasks].sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  list(filter?: {
    project?: string;
    statuses?: TaskStatus[];
    openOnly?: boolean;
    limit?: number;
  }): ProjectTask[] {
    let tasks = this.repo.list<TaskRecord>("tasks").map(toProjectTask);
    if (filter?.project) {
      const target = normalizeProjectKey(filter.project);
      tasks = tasks.filter(
        (t) =>
          normalizeProjectKey(t.project) === target ||
          (t.workspacePath && normalizeProjectKey(t.workspacePath) === target),
      );
    }
    if (filter?.openOnly) {
      tasks = tasks.filter((t) => t.status === "todo" || t.status === "in_progress" || t.status === "blocked");
    } else if (filter?.statuses?.length) {
      const set = new Set(filter.statuses);
      tasks = tasks.filter((t) => set.has(t.status));
    }
    tasks = this.sortTasks(tasks);
    if (filter?.limit && filter.limit > 0) {
      tasks = tasks.slice(0, filter.limit);
    }
    return tasks;
  }

  get(id: string): ProjectTask | null {
    const byId = this.repo.get<TaskRecord>("tasks", id);
    if (byId) return toProjectTask(byId);
    const byExt = this.repo.list<TaskRecord>("tasks").find((t) => t.externalId === id);
    return byExt ? toProjectTask(byExt) : null;
  }

  upsert(input: UpsertTaskInput): { task: ProjectTask; created: boolean } {
    const privacy = this.settings.get().privacy;
    const cleanTitle = redactText(input.title.trim(), privacy).text;
    const cleanDesc = input.description !== undefined ? redactText(input.description.trim(), privacy).text : undefined;
    const cleanNext = input.nextStep !== undefined ? redactText(input.nextStep.trim(), privacy).text : undefined;

    const all = this.repo.list<TaskRecord>("tasks");
    const existing =
      (input.id ? this.repo.get<TaskRecord>("tasks", input.id) : null) ||
      (input.externalId ? all.find((t) => t.externalId === input.externalId) ?? null : null);

    const domain = normalizeProjectKey(input.project || input.workspacePath || existing?.domain);
    const now = nowIso();

    const record: TaskRecord = existing
      ? {
          ...existing,
          title: cleanTitle || existing.title,
          description: cleanDesc !== undefined ? cleanDesc : existing.description,
          status: input.status ?? existing.status,
          priority: input.priority ?? existing.priority,
          domain,
          workspacePath: input.workspacePath ?? existing.workspacePath,
          sourceAgent: input.sourceAgent ?? existing.sourceAgent,
          nextStep: cleanNext !== undefined ? cleanNext : existing.nextStep,
          blockers: input.blockers !== undefined ? input.blockers : existing.blockers,
          linkedDocIds: Array.from(new Set([...existing.linkedDocIds, ...(input.linkedDocIds ?? [])])),
          linkedSessionIds: Array.from(new Set([...existing.linkedSessionIds, ...(input.linkedSessionIds ?? [])])),
        }
      : {
          id: input.id || ulid(),
          collection: "tasks",
          rev: 1,
          createdAt: now,
          updatedAt: now,
          updatedByDevice: this.repo.deviceId,
          externalId: input.externalId,
          title: cleanTitle,
          description: cleanDesc ?? "",
          status: input.status ?? "todo",
          priority: input.priority ?? "p1",
          domain,
          workspacePath: input.workspacePath,
          sourceAgent: input.sourceAgent ?? "memloom",
          nextStep: cleanNext,
          blockers: input.blockers ?? [],
          linkedDocIds: input.linkedDocIds ?? [],
          linkedSessionIds: input.linkedSessionIds ?? [],
        };

    const saved = this.repo.put("tasks", record, `task:${record.status}:${record.title.slice(0, 40)}`);
    return { task: toProjectTask(saved), created: !existing };
  }

  updateStatus(
    id: string,
    patch: { status?: TaskStatus; priority?: TaskPriority; nextStep?: string; blockers?: string[]; description?: string },
  ): ProjectTask | null {
    const existing = this.repo.get<TaskRecord>("tasks", id);
    if (!existing) return null;
    const privacy = this.settings.get().privacy;
    const updated: TaskRecord = {
      ...existing,
      status: patch.status ?? existing.status,
      priority: patch.priority ?? existing.priority,
      nextStep: patch.nextStep !== undefined ? redactText(patch.nextStep, privacy).text : existing.nextStep,
      blockers: patch.blockers !== undefined ? patch.blockers : existing.blockers,
      description: patch.description !== undefined ? redactText(patch.description, privacy).text : existing.description,
    };
    const saved = this.repo.put("tasks", updated, `task-status:${updated.status}`);
    return toProjectTask(saved);
  }

  remove(id: string): boolean {
    return this.repo.softDelete<TaskRecord>("tasks", id, "task-delete");
  }
}

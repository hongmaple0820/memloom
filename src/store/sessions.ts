import { normalizeProjectKey, nowIso } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { SessionIndexEntry, SessionRecord, SessionSnapshot, SessionTurn, VaultPaths } from "../types.js";
import { RecordRepository } from "./repository.js";
import { SettingsStore } from "./settings.js";
import { ulid } from "./ulid.js";

export interface SaveSessionInput {
  id?: string;
  externalSessionId?: string;
  title: string;
  project: string;
  workspacePath?: string;
  sourceAgent?: string;
  summary: string;
  decisions?: string[];
  openItems?: string[];
  touchedFiles?: string[];
  recentTurns?: SessionTurn[];
  createdAt?: string;
}

function toSnapshot(rec: SessionRecord): SessionSnapshot {
  return {
    id: rec.id,
    externalSessionId: rec.externalSessionId,
    title: rec.title,
    project: rec.domain,
    workspacePath: rec.workspacePath,
    sourceAgent: rec.sourceAgent,
    summary: rec.summary,
    decisions: rec.decisions,
    openItems: rec.openItems,
    touchedFiles: rec.touchedFiles,
    recentTurns: rec.recentTurns,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    rev: rec.rev,
  };
}

function toIndexEntry(rec: SessionRecord): SessionIndexEntry {
  return {
    id: rec.id,
    title: rec.title,
    project: rec.domain,
    workspacePath: rec.workspacePath,
    sourceAgent: rec.sourceAgent,
    externalSessionId: rec.externalSessionId,
    summary: rec.summary.slice(0, 320),
    openItemCount: rec.openItems.length,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    filename: `${rec.id}.json`,
  };
}

/**
 * Storage v2 Cross-Agent Session Handoff Store (`records/sessions/<ulid>.json`).
 */
export class SessionStore {
  constructor(
    _paths: VaultPaths,
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
  ) {}

  readIndex(): { version: 2; updatedAt: string; sessions: SessionIndexEntry[] } {
    const sessions = this.repo
      .list<SessionRecord>("sessions")
      .map(toIndexEntry)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { version: 2, updatedAt: nowIso(), sessions };
  }

  list(filter?: { project?: string; sourceAgent?: string; limit?: number }): SessionIndexEntry[] {
    let records = this.repo.list<SessionRecord>("sessions");
    if (filter?.project) {
      const target = normalizeProjectKey(filter.project);
      records = records.filter(
        (s) =>
          normalizeProjectKey(s.domain) === target ||
          (s.workspacePath && normalizeProjectKey(s.workspacePath) === target),
      );
    }
    if (filter?.sourceAgent) {
      const agent = filter.sourceAgent.toLowerCase();
      records = records.filter((s) => s.sourceAgent.toLowerCase() === agent);
    }
    let entries = records.map(toIndexEntry).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (filter?.limit && filter.limit > 0) {
      entries = entries.slice(0, filter.limit);
    }
    return entries;
  }

  get(id: string): SessionSnapshot | null {
    const byId = this.repo.get<SessionRecord>("sessions", id);
    if (byId) return toSnapshot(byId);
    const byExt = this.repo.list<SessionRecord>("sessions").find((s) => s.externalSessionId === id);
    return byExt ? toSnapshot(byExt) : null;
  }

  save(input: SaveSessionInput): { snapshot: SessionSnapshot; created: boolean } {
    const privacy = this.settings.get().privacy;
    const all = this.repo.list<SessionRecord>("sessions");
    const existing =
      (input.id ? this.repo.get<SessionRecord>("sessions", input.id) : null) ||
      (input.externalSessionId ? all.find((s) => s.externalSessionId === input.externalSessionId) ?? null : null);

    const domain = normalizeProjectKey(input.project || input.workspacePath || existing?.domain);
    const now = nowIso();
    const id = existing?.id || input.id || ulid();

    const cleanSummary = redactText(input.summary.trim(), privacy).text;
    const cleanTitle = redactText(input.title.trim() || existing?.title || `Session ${id.slice(-8)}`, privacy).text;
    const cleanTurns = (input.recentTurns ?? existing?.recentTurns ?? []).slice(-16).map((turn) => ({
      ...turn,
      text: redactText(turn.text, privacy).text,
    }));

    const record: SessionRecord = {
      id,
      collection: "sessions",
      rev: existing ? existing.rev + 1 : 1,
      createdAt: existing?.createdAt || input.createdAt || now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      externalSessionId: input.externalSessionId ?? existing?.externalSessionId,
      title: cleanTitle,
      domain,
      workspacePath: input.workspacePath ?? existing?.workspacePath,
      sourceAgent: input.sourceAgent ?? existing?.sourceAgent ?? "memloom",
      summary: cleanSummary,
      decisions: Array.from(
        new Set([...(existing?.decisions ?? []), ...(input.decisions ?? []).map((d) => redactText(d, privacy).text)].filter(Boolean)),
      ),
      openItems: (input.openItems ?? existing?.openItems ?? []).map((o) => redactText(o, privacy).text),
      touchedFiles: Array.from(new Set([...(existing?.touchedFiles ?? []), ...(input.touchedFiles ?? [])].filter(Boolean))),
      recentTurns: cleanTurns,
    };

    const saved = this.repo.put("sessions", record, `session:${cleanTitle.slice(0, 40)}`);
    return { snapshot: toSnapshot(saved), created: !existing };
  }

  latestForProject(projectOrPath: string): SessionSnapshot | null {
    const entries = this.list({ project: projectOrPath, limit: 1 });
    if (entries.length === 0) return null;
    return this.get(entries[0].id);
  }

  rebuildIndexFromDisk(): { version: 2; updatedAt: string; sessions: SessionIndexEntry[] } {
    return this.readIndex();
  }
}

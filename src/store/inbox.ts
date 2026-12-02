import { normalizeProjectKey, nowIso } from "../config.js";
import { redactText } from "../security/redactor.js";
import type { FactKind, InboxItemKind, InboxRecord, InboxStatus } from "../types.js";
import { RecordRepository } from "./repository.js";
import { RuntimeMemoryStore } from "./runtime.js";
import { SettingsStore } from "./settings.js";
import { TaskStore } from "./tasks.js";
import { ulid } from "./ulid.js";
import { DocumentVault } from "./vault.js";

export interface AddInboxCandidateInput {
  kind: InboxItemKind;
  title: string;
  content: string;
  domain?: string;
  factKind?: FactKind;
  tags?: string[];
  anchors?: string[];
  confidence?: number;
  reason?: string;
  sourceAgent?: string;
  sourceSessionId?: string;
}

/**
 * Memory Quality Gate (Inbox): holds candidate facts, notes, or tasks extracted from sessions
 * for 1-click user review (Accept -> promotes into Vault, Dismiss -> archives without polluting memory).
 */
export class InboxStore {
  constructor(
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
    private readonly facts: RuntimeMemoryStore,
    private readonly notes: DocumentVault,
    private readonly tasks: TaskStore,
  ) {}

  list(filter?: { status?: InboxStatus; domain?: string; limit?: number }): InboxRecord[] {
    let items = this.repo.list<InboxRecord>("inbox");
    if (filter?.status) {
      items = items.filter((i) => i.status === filter.status);
    }
    if (filter?.domain) {
      const target = normalizeProjectKey(filter.domain);
      items = items.filter((i) => normalizeProjectKey(i.domain) === target);
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (filter?.limit && filter.limit > 0) {
      items = items.slice(0, filter.limit);
    }
    return items;
  }

  get(id: string): InboxRecord | null {
    return this.repo.get<InboxRecord>("inbox", id);
  }

  addCandidate(input: AddInboxCandidateInput): InboxRecord {
    const privacy = this.settings.get().privacy;
    const cleanTitle = redactText(input.title.trim(), privacy).text;
    const cleanContent = redactText(input.content.trim(), privacy).text;
    const now = nowIso();

    const record: InboxRecord = {
      id: ulid(),
      collection: "inbox",
      rev: 1,
      createdAt: now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      kind: input.kind,
      title: cleanTitle || cleanContent.slice(0, 64),
      content: cleanContent,
      domain: normalizeProjectKey(input.domain),
      factKind: input.factKind,
      tags: Array.from(new Set((input.tags ?? []).filter(Boolean))),
      anchors: Array.from(new Set((input.anchors ?? []).filter(Boolean))),
      confidence: typeof input.confidence === "number" ? Math.max(0, Math.min(1, input.confidence)) : 0.75,
      reason: input.reason?.trim() || "Extracted candidate awaiting review",
      sourceAgent: input.sourceAgent || "memloom",
      sourceSessionId: input.sourceSessionId,
      status: "pending",
    };

    return this.repo.put("inbox", record, `inbox-add:${record.kind}`);
  }

  accept(id: string): { item: InboxRecord; promotedRecordId: string } | null {
    const item = this.repo.get<InboxRecord>("inbox", id);
    if (!item || item.status !== "pending") return null;

    let promotedRecordId = "";
    if (item.kind === "fact") {
      const res = this.facts.add({
        content: item.content,
        domain: item.domain,
        kind: item.factKind ?? "fact",
        tags: item.tags,
        anchors: item.anchors,
        importance: Math.max(0.7, item.confidence),
        sourceAgent: item.sourceAgent,
      });
      promotedRecordId = res.entry.id;
    } else if (item.kind === "note") {
      const res = this.notes.upsert({
        title: item.title,
        body: item.content,
        domain: item.domain,
        tags: item.tags,
        anchors: item.anchors,
        sourceAgent: item.sourceAgent,
      });
      promotedRecordId = res.document.id;
    } else {
      const res = this.tasks.upsert({
        title: item.title,
        description: item.content,
        project: item.domain,
        status: "todo",
        sourceAgent: item.sourceAgent,
      });
      promotedRecordId = res.task.id;
    }

    const updated = this.repo.put<InboxRecord>(
      "inbox",
      { ...item, status: "accepted", promotedRecordId },
      `inbox-accept:${item.kind}`,
    );
    return { item: updated, promotedRecordId };
  }

  dismiss(id: string): InboxRecord | null {
    const item = this.repo.get<InboxRecord>("inbox", id);
    if (!item) return null;
    return this.repo.put<InboxRecord>("inbox", { ...item, status: "dismissed" }, "inbox-dismiss");
  }
}

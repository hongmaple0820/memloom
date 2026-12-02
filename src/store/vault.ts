import fs from "node:fs";
import path from "node:path";
import {
  atomicWriteFileSync,
  atomicWriteJsonSync,
  extractWikiLinks,
  normalizeProjectKey,
  nowIso,
  readJsonSafe,
  sha256,
  slugify,
} from "../config.js";
import { redactText } from "../security/redactor.js";
import type {
  DocumentIndexEntry,
  DocumentStatus,
  MemoryDocument,
  NoteRecord,
  UpsertDocumentInput,
  VaultPaths,
} from "../types.js";
import { RevisionConflictError, withFileLockSync } from "./file-lock.js";
import { parseFrontmatter } from "./frontmatter.js";
import { RecordRepository } from "./repository.js";
import { SettingsStore } from "./settings.js";
import { ulid } from "./ulid.js";

export interface MnemonCompatDocumentRecord {
  id: string;
  title: string;
  description: string;
  status: "active" | "archived";
  filename: string;
  relativePath: string;
  sourcePaths: string[];
  sessionIds: string[];
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string;
  revision: number;
  contentHash: string;
  sizeBytes: number;
  archivedAt?: string;
  archiveSummary?: string;
  memoryBodyIds: string[];
}

export interface MnemonCompatDocumentIndex {
  version: 1;
  documents: MnemonCompatDocumentRecord[];
}

function buildFilename(rec: Pick<NoteRecord, "id" | "title" | "filename">): string {
  if (rec.filename && /^[a-zA-Z0-9._-]+\.md$/.test(rec.filename)) return rec.filename;
  const shortId = rec.id.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toLowerCase() || "doc";
  return `${slugify(rec.title)}-${shortId}.md`;
}

function compatStatus(status: DocumentStatus): "active" | "archived" {
  return status === "archived" ? "archived" : "active";
}

function renderMnemonMarkdown(rec: NoteRecord, filename: string, contentHash: string): string {
  const status = compatStatus(rec.status);
  const sources =
    rec.anchors.length === 0 ? "  []" : rec.anchors.map((p) => `  - ${JSON.stringify(p)}`).join("\n");
  const sessions =
    rec.sessionIds.length === 0 ? "  []" : rec.sessionIds.map((s) => `  - ${JSON.stringify(s)}`).join("\n");
  const spaceId = rec.spaceId || rec.domain;
  const bodies = spaceId ? `  - ${JSON.stringify(spaceId)}` : "  []";
  return `---
id: ${JSON.stringify(rec.id)}
title: ${JSON.stringify(rec.title)}
description: ${JSON.stringify(rec.description)}
status: ${JSON.stringify(status)}
created_at: ${JSON.stringify(rec.createdAt)}
updated_at: ${JSON.stringify(rec.updatedAt)}
content_hash: ${JSON.stringify(contentHash)}
source_paths:
${sources}
session_ids:
${sessions}
memory_body_ids:
${bodies}
---

${rec.body.trim()}\n`;
}

function toIndexEntry(rec: NoteRecord): DocumentIndexEntry {
  const filename = buildFilename(rec);
  const folder = compatStatus(rec.status);
  return {
    id: rec.id,
    title: rec.title,
    description: rec.description,
    status: rec.status,
    tier: rec.status === "archived" ? "L3" : "L2",
    spaceId: rec.spaceId || rec.domain,
    filename,
    relativePath: `documents/${folder}/${filename}`,
    project: rec.domain,
    domain: rec.domain,
    tags: rec.tags,
    links: rec.links ?? [],
    sourcePaths: rec.anchors,
    sessionIds: rec.sessionIds,
    sourceAgent: rec.sourceAgent,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    lastAccessedAt: rec.lastAccessedAt,
    revision: rec.rev,
    contentHash: rec.contentHash,
    sizeBytes: Buffer.byteLength(rec.body, "utf8"),
    rotStatus: rec.rotStatus,
    suggestedAnchors: rec.suggestedAnchors,
    rotReason: rec.rotReason,
    rotGitChurn: rec.rotGitChurn,
    brokenSymbols: rec.brokenSymbols,
  };
}

function toMemoryDocument(rec: NoteRecord): MemoryDocument {
  return {
    ...toIndexEntry(rec),
    body: rec.body,
  };
}

/**
 * Pure-File Knowledge Document Vault (100% compatible with dsh-mnemon `documents/`).
 * - Maintains `documents/index.json` (`version: 1`) + `documents/active/*.md` & `documents/archived/*.md`
 *   protected by `.index.lock` and SHA-256 revision checks
 * - Bi-directionally ingests any external Markdown notes created by dsh-mnemon
 * - Preserves `[[wikilinks]]`, tags, stale/anti-rot state, and domains in Memloom sidecar records
 */
export class DocumentVault {
  private lastExternalMtimeMs = -1;

  constructor(
    private readonly paths: VaultPaths,
    private readonly repo: RecordRepository,
    private readonly settings: SettingsStore,
  ) {}

  getDocumentsRevision(): string {
    if (!fs.existsSync(this.paths.documentsIndexPath)) return sha256("");
    return sha256(fs.readFileSync(this.paths.documentsIndexPath));
  }

  /**
   * Synchronizes external documents written directly to `documents/index.json` + `documents/{active,archived}/*.md`
   * by dsh-mnemon or manual user edits.
   */
  syncFromExternalIfNeeded(): void {
    if (!fs.existsSync(this.paths.documentsIndexPath)) return;
    try {
      const stat = fs.statSync(this.paths.documentsIndexPath);
      if (stat.mtimeMs === this.lastExternalMtimeMs) return;
      this.lastExternalMtimeMs = stat.mtimeMs;

      const rawIdx = readJsonSafe<{ version?: number; documents?: Array<Record<string, unknown>> }>(
        this.paths.documentsIndexPath,
        {},
      );
      if (!Array.isArray(rawIdx.documents)) return;

      for (const item of rawIdx.documents) {
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const rel = typeof item.relativePath === "string" ? item.relativePath : "";
        if (!id || !rel) continue;

        const mdPath = path.join(this.paths.home, rel);
        if (!fs.existsSync(mdPath)) continue;

        const existing = this.repo.get<NoteRecord>("notes", id);
        const itemRev = typeof item.revision === "number" ? item.revision : 1;
        if (existing && existing.rev >= itemRev && existing.updatedAt >= String(item.updatedAt || "")) {
          continue;
        }

        const rawMd = fs.readFileSync(mdPath, "utf8");
        const parsed = parseFrontmatter(rawMd);
        const title = String(item.title || parsed.data.title || path.basename(mdPath, ".md"));
        const body = parsed.body.trim() || String(item.description || title);
        const status: DocumentStatus = item.status === "archived" ? "archived" : existing?.status === "stale" ? "stale" : "active";
        const bodyIds = Array.isArray(item.memoryBodyIds) ? item.memoryBodyIds.map(String) : [];
        const domain = normalizeProjectKey(bodyIds[0] || existing?.domain || "personal");
        const now = nowIso();

        const rec: NoteRecord = {
          id,
          collection: "notes",
          rev: itemRev,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : existing?.createdAt || now,
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : now,
          updatedByDevice: this.repo.deviceId,
          title,
          description: String(item.description || existing?.description || title),
          body,
          status,
          domain,
          spaceId: existing?.spaceId || domain,
          filename: typeof item.filename === "string" ? item.filename : path.basename(mdPath),
          tags: existing?.tags ?? [],
          links: extractWikiLinks(body),
          anchors: Array.isArray(item.sourcePaths) ? item.sourcePaths.map(String) : existing?.anchors ?? [],
          sessionIds: Array.isArray(item.sessionIds) ? item.sessionIds.map(String) : existing?.sessionIds ?? [],
          sourceAgent: existing?.sourceAgent || "dsh-mnemon",
          contentHash: sha256(`${title}\n${body}`),
          lastAccessedAt: typeof item.lastAccessedAt === "string" ? item.lastAccessedAt : now,
        };
        this.repo.put("notes", rec, "external-doc-sync");
      }
    } catch {
      // Ignore transient race
    }
  }

  /**
   * Flushes all notes into dsh-mnemon compatible `documents/index.json` + `documents/{active,archived}/*.md`.
   */
  flushCompatFiles(expectedRevision?: string): void {
    withFileLockSync(this.paths.documentsLockPath, () => {
      if (expectedRevision !== undefined) {
        const currentRev = this.getDocumentsRevision();
        if (currentRev !== expectedRevision) {
          throw new RevisionConflictError(
            "documents/index.json changed concurrently; reload before retrying.",
            expectedRevision,
            currentRev,
          );
        }
      }

      fs.mkdirSync(this.paths.activeDocsDir, { recursive: true });
      fs.mkdirSync(this.paths.archivedDocsDir, { recursive: true });

      const notes = this.repo
        .list<NoteRecord>("notes")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

      const compatDocs: MnemonCompatDocumentRecord[] = [];
      const activeFilesToKeep = new Set<string>();
      const archivedFilesToKeep = new Set<string>();

      for (const rec of notes) {
        const filename = buildFilename(rec);
        const status = compatStatus(rec.status);
        const renderedMd = renderMnemonMarkdown(rec, filename, rec.contentHash);
        const sizeBytes = Buffer.byteLength(renderedMd, "utf8");
        const targetPath =
          status === "active"
            ? path.join(this.paths.activeDocsDir, filename)
            : path.join(this.paths.archivedDocsDir, filename);
        const oppositePath =
          status === "active"
            ? path.join(this.paths.archivedDocsDir, filename)
            : path.join(this.paths.activeDocsDir, filename);

        atomicWriteFileSync(targetPath, renderedMd);
        if (fs.existsSync(oppositePath)) {
          fs.rmSync(oppositePath, { force: true });
        }

        if (status === "active") activeFilesToKeep.add(filename);
        else archivedFilesToKeep.add(filename);

        const sp = rec.spaceId || rec.domain;
        compatDocs.push({
          id: rec.id,
          title: rec.title,
          description: rec.description,
          status,
          filename,
          relativePath: `documents/${status}/${filename}`,
          sourcePaths: rec.anchors,
          sessionIds: rec.sessionIds,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          lastAccessedAt: rec.lastAccessedAt || rec.updatedAt,
          revision: rec.rev,
          contentHash: sha256(renderedMd),
          sizeBytes,
          ...(status === "archived" ? { archivedAt: rec.updatedAt } : {}),
          memoryBodyIds: sp ? [sp] : [],
        });
      }

      // Clean deleted note markdown files
      for (const f of fs.readdirSync(this.paths.activeDocsDir)) {
        if (f.endsWith(".md") && !activeFilesToKeep.has(f)) {
          fs.rmSync(path.join(this.paths.activeDocsDir, f), { force: true });
        }
      }
      for (const f of fs.readdirSync(this.paths.archivedDocsDir)) {
        if (f.endsWith(".md") && !archivedFilesToKeep.has(f)) {
          fs.rmSync(path.join(this.paths.archivedDocsDir, f), { force: true });
        }
      }

      const compatIndex: MnemonCompatDocumentIndex = {
        version: 1,
        documents: compatDocs,
      };
      atomicWriteJsonSync(this.paths.documentsIndexPath, compatIndex);

      try {
        this.lastExternalMtimeMs = fs.statSync(this.paths.documentsIndexPath).mtimeMs;
      } catch {
        // ignore
      }
    });
  }

  readIndex(): { version: 3; updatedAt: string; documents: DocumentIndexEntry[] } {
    this.syncFromExternalIfNeeded();
    const docs = this.repo
      .list<NoteRecord>("notes")
      .map(toIndexEntry)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      version: 3,
      updatedAt: nowIso(),
      documents: docs,
    };
  }

  list(filter?: {
    status?: DocumentStatus;
    project?: string;
    spaceId?: string;
    tag?: string;
    excludeDrifted?: boolean;
    limit?: number;
  }): DocumentIndexEntry[] {
    this.syncFromExternalIfNeeded();
    let records = this.repo.list<NoteRecord>("notes");
    if (filter?.status) {
      records = records.filter((r) => r.status === filter.status);
    }
    if (filter?.excludeDrifted) {
      records = records.filter((r) => r.rotStatus !== "drifted" && r.rotStatus !== "missing");
    }
    if (filter?.spaceId) {
      const targetSpace = normalizeProjectKey(filter.spaceId);
      records = records.filter((r) => normalizeProjectKey(r.spaceId || r.domain) === targetSpace);
    }
    if (filter?.project) {
      const target = normalizeProjectKey(filter.project);
      records = records.filter((r) => {
        if (normalizeProjectKey(r.domain) === target) return true;
        if (r.title.toLowerCase().includes(target)) return true;
        if (r.tags.some((t) => t.toLowerCase() === target)) return true;
        return r.anchors.some((p) => p.toLowerCase().includes(target));
      });
    }
    if (filter?.tag) {
      const t = filter.tag.toLowerCase();
      records = records.filter((r) => r.tags.some((x) => x.toLowerCase() === t));
    }
    let entries = records.map(toIndexEntry).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (filter?.limit && filter.limit > 0) {
      entries = entries.slice(0, filter.limit);
    }
    return entries;
  }

  get(id: string): MemoryDocument | null {
    this.syncFromExternalIfNeeded();
    const rec = this.repo.get<NoteRecord>("notes", id);
    if (!rec) return null;
    return toMemoryDocument(rec);
  }

  findBacklinks(titleOrId: string): DocumentIndexEntry[] {
    this.syncFromExternalIfNeeded();
    const target = titleOrId.trim().toLowerCase();
    if (!target) return [];
    return this.repo
      .list<NoteRecord>("notes")
      .filter(
        (r) =>
          r.id.toLowerCase() !== target &&
          (r.links ?? []).some((l) => l.toLowerCase() === target),
      )
      .map(toIndexEntry);
  }

  upsert(input: UpsertDocumentInput): {
    document: MemoryDocument;
    created: boolean;
    deduplicated: boolean;
    redactedCount: number;
  } {
    this.syncFromExternalIfNeeded();
    const privacy = this.settings.get().privacy;
    const redBody = redactText(input.body.trim(), privacy);
    const redTitle = redactText(input.title.trim(), privacy);
    const cleanTitle = redTitle.text;
    const cleanBody = redBody.text;
    const redactedCount = redBody.redactedCount + redTitle.redactedCount;
    const contentHash = sha256(`${cleanTitle}\n${cleanBody}`);

    const all = this.repo.list<NoteRecord>("notes");
    const existing = input.id
      ? this.repo.get<NoteRecord>("notes", input.id)
      : all.find((d) => d.contentHash === contentHash) ?? null;

    if (existing && !input.id && existing.contentHash === contentHash) {
      return {
        document: toMemoryDocument(existing),
        created: false,
        deduplicated: true,
        redactedCount: 0,
      };
    }

    const now = nowIso();
    const id = existing?.id || input.id || ulid();
    const domain = normalizeProjectKey(input.domain || input.project || existing?.domain);
    const spaceId = input.spaceId ? normalizeProjectKey(input.spaceId) : existing?.spaceId || domain;
    const anchors = Array.from(
      new Set([...(existing?.anchors ?? []), ...(input.anchors ?? []), ...(input.sourcePaths ?? [])].filter(Boolean)),
    );
    const tags = Array.from(new Set([...(existing?.tags ?? []), ...(input.tags ?? [])].filter(Boolean)));
    const sessionIds = Array.from(
      new Set([...(existing?.sessionIds ?? []), ...(input.sessionIds ?? [])].filter(Boolean)),
    );
    const links = extractWikiLinks(cleanBody);
    const description =
      input.description?.trim() ||
      existing?.description ||
      cleanBody.split("\n").find((l) => l.trim() && !l.startsWith("#"))?.slice(0, 180) ||
      cleanTitle;

    const record: NoteRecord = {
      id,
      collection: "notes",
      rev: existing ? existing.rev + 1 : 1,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      updatedByDevice: this.repo.deviceId,
      title: cleanTitle,
      description,
      body: cleanBody,
      status: input.status || existing?.status || "active",
      domain,
      spaceId,
      filename: existing?.filename || buildFilename({ id, title: cleanTitle }),
      tags,
      links,
      anchors,
      sessionIds,
      sourceAgent: input.sourceAgent || existing?.sourceAgent || "memloom",
      contentHash,
      lastAccessedAt: now,
    };

    const saved = this.repo.put("notes", record, `note:${cleanTitle.slice(0, 48)}`);
    this.flushCompatFiles(input.expectedRevision);
    return {
      document: toMemoryDocument(saved),
      created: !existing,
      deduplicated: false,
      redactedCount,
    };
  }

  updateRotStatus(
    id: string,
    rotStatus: NoteRecord["rotStatus"],
    suggestedAnchors?: Record<string, string>,
    extra?: {
      rotReason?: string;
      rotGitChurn?: NoteRecord["rotGitChurn"];
      brokenSymbols?: string[];
      touchUpdatedAt?: boolean;
    },
  ): DocumentIndexEntry | null {
    const existing = this.repo.get<NoteRecord>("notes", id);
    if (!existing) return null;
    const isHealthy = rotStatus === "healthy";
    const saved = this.repo.put(
      "notes",
      {
        ...existing,
        rotStatus,
        suggestedAnchors: isHealthy ? undefined : suggestedAnchors,
        rotReason: isHealthy ? undefined : extra?.rotReason,
        rotGitChurn: isHealthy ? undefined : extra?.rotGitChurn,
        brokenSymbols: isHealthy ? undefined : extra?.brokenSymbols,
        ...(extra?.touchUpdatedAt ? { updatedAt: nowIso() } : {}),
      },
      `note-rot:${rotStatus}`,
      { preserveUpdatedAt: !extra?.touchUpdatedAt },
    );
    return toIndexEntry(saved);
  }

  reanchor(id: string, oldAnchor: string, newAnchor: string): DocumentIndexEntry | null {
    const existing = this.repo.get<NoteRecord>("notes", id);
    if (!existing) return null;
    const nextAnchors = existing.anchors.map((a) => (a === oldAnchor ? newAnchor : a));
    const saved = this.repo.put(
      "notes",
      {
        ...existing,
        anchors: Array.from(new Set(nextAnchors)),
        rotStatus: "healthy" as const,
        suggestedAnchors: undefined,
        rotReason: undefined,
        rotGitChurn: undefined,
        brokenSymbols: undefined,
      },
      `note-reanchor:${newAnchor}`,
    );
    this.flushCompatFiles();
    return toIndexEntry(saved);
  }

  setStatus(id: string, status: DocumentStatus): DocumentIndexEntry | null {
    this.syncFromExternalIfNeeded();
    const existing = this.repo.get<NoteRecord>("notes", id);
    if (!existing) return null;
    const saved = this.repo.put("notes", { ...existing, status }, `note-status:${status}`);
    this.flushCompatFiles();
    return toIndexEntry(saved);
  }

  archive(id: string): DocumentIndexEntry | null {
    return this.setStatus(id, "archived");
  }

  unarchive(id: string): DocumentIndexEntry | null {
    return this.setStatus(id, "active");
  }

  markStale(id: string): DocumentIndexEntry | null {
    return this.setStatus(id, "stale");
  }

  setSpace(id: string, spaceId: string): DocumentIndexEntry | null {
    const existing = this.repo.get<NoteRecord>("notes", id);
    if (!existing) return null;
    const saved = this.repo.put(
      "notes",
      { ...existing, spaceId: normalizeProjectKey(spaceId) },
      `note-space:${spaceId}`,
    );
    this.flushCompatFiles();
    return toIndexEntry(saved);
  }

  remove(id: string): boolean {
    const ok = this.repo.softDelete<NoteRecord>("notes", id, "note-delete");
    if (ok) {
      this.flushCompatFiles();
    }
    return ok;
  }

  rebuildIndexFromDisk(): { version: 3; updatedAt: string; documents: DocumentIndexEntry[] } {
    return this.readIndex();
  }
}

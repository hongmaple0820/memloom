import fs from "node:fs";
import path from "node:path";
import { normalizeProjectKey, readJsonSafe, resolveMnemonHome } from "../config.js";
import { parseFrontmatter } from "../store/frontmatter.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { DocumentVault } from "../store/vault.js";

export interface MnemonImportReport {
  sourceHome: string;
  runtimeImported: number;
  runtimeSkipped: number;
  docsImported: number;
  docsSkipped: number;
  errors: string[];
}

interface RawMnemonMemoriesFile {
  version?: number;
  entries?: Array<{
    content?: string;
    importance?: number;
    target?: string;
    created_at?: string;
    updated_at?: string;
  }>;
}

interface RawMnemonDocIndex {
  version?: number;
  documents?: Array<{
    id?: string;
    title?: string;
    description?: string;
    status?: string;
    relativePath?: string;
    filename?: string;
    sourcePaths?: string[];
    sessionIds?: string[];
  }>;
}

function inferProjectFromMeta(title: string, filename: string, sourcePaths: string[]): string | undefined {
  // Prefer bracketed prefix like [my-project ...]
  const bracket = title.match(/^\[([a-zA-Z0-9._-]+)\b/);
  if (bracket?.[1]) return normalizeProjectKey(bracket[1]);

  // Check filename prefix like audio-transcription-...
  const fnPrefix = filename.match(/^([a-z0-9]+(?:-[a-z0-9]+){1,2})-20\d{2}/i);
  if (fnPrefix?.[1]) return normalizeProjectKey(fnPrefix[1]);

  // Check sourcePaths for recognizable root folder
  for (const sp of sourcePaths) {
    if (!sp || sp === ".") continue;
    const norm = sp.replace(/\\/g, "/");
    if (/^[a-zA-Z]:\//.test(norm)) {
      const parts = norm.split("/").filter(Boolean);
      if (parts.length >= 3) return normalizeProjectKey(parts[2]);
    }
  }
  return undefined;
}

/**
 * Non-destructive, idempotent importer from an existing dsh-mnemon directory (~/.mnemon).
 * Never mutates or deletes any files in the source directory.
 */
export function importFromMnemon(
  docs: DocumentVault,
  runtime: RuntimeMemoryStore,
  explicitSourceHome?: string,
): MnemonImportReport {
  const sourceHome = resolveMnemonHome(explicitSourceHome);
  const report: MnemonImportReport = {
    sourceHome,
    runtimeImported: 0,
    runtimeSkipped: 0,
    docsImported: 0,
    docsSkipped: 0,
    errors: [],
  };

  if (!fs.existsSync(sourceHome)) {
    report.errors.push(`Mnemon directory not found: ${sourceHome}`);
    return report;
  }

  // 1. Import runtime memories (prefer memories.json, fallback to MEMORY.md split by §)
  const runtimeJsonPath = path.join(sourceHome, "runtime", "memories.json");
  const runtimeMdPath = path.join(sourceHome, "runtime", "MEMORY.md");
  const rawMem = readJsonSafe<RawMnemonMemoriesFile>(runtimeJsonPath, {});

  if (Array.isArray(rawMem.entries) && rawMem.entries.length > 0) {
    for (const entry of rawMem.entries) {
      const content = entry.content?.trim();
      if (!content) continue;
      try {
        const res = runtime.add({
          content,
          importance: typeof entry.importance === "number" ? entry.importance : 0.7,
          target: entry.target === "user" ? "user" : "memory",
          sourceAgent: "dsh-mnemon",
          tags: ["imported:mnemon"],
        });
        if (res.created) report.runtimeImported++;
        else report.runtimeSkipped++;
      } catch (err) {
        report.errors.push(`Runtime entry error: ${String(err)}`);
      }
    }
  } else if (fs.existsSync(runtimeMdPath)) {
    const rawMd = fs.readFileSync(runtimeMdPath, "utf8");
    const chunks = rawMd
      .split(/\r?\n§\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const chunk of chunks) {
      const res = runtime.add({
        content: chunk,
        sourceAgent: "dsh-mnemon",
        tags: ["imported:mnemon"],
      });
      if (res.created) report.runtimeImported++;
      else report.runtimeSkipped++;
    }
  }

  // 2. Import structured Markdown documents (active + archived)
  const indexPath = path.join(sourceHome, "documents", "index.json");
  const indexData = readJsonSafe<RawMnemonDocIndex>(indexPath, {});
  const seenFiles = new Set<string>();

  const importDocFile = (
    absPath: string,
    fallbackMeta?: {
      id?: string;
      title?: string;
      description?: string;
      status?: "active" | "archived";
      sourcePaths?: string[];
      sessionIds?: string[];
    },
  ) => {
    const canonical = path.resolve(absPath);
    if (seenFiles.has(canonical) || !fs.existsSync(canonical)) return;
    seenFiles.add(canonical);

    try {
      const raw = fs.readFileSync(canonical, "utf8");
      const { data, body } = parseFrontmatter(raw);
      const filename = path.basename(canonical);
      const title = String(data.title || fallbackMeta?.title || filename.replace(/\.md$/, ""));
      const description = String(data.description || fallbackMeta?.description || "");
      const status =
        data.status === "archived" || fallbackMeta?.status === "archived" ? "archived" : "active";
      const sourcePaths = Array.isArray(data.source_paths)
        ? data.source_paths.map(String)
        : (fallbackMeta?.sourcePaths ?? []);
      const sessionIds = Array.isArray(data.session_ids)
        ? data.session_ids.map(String)
        : (fallbackMeta?.sessionIds ?? []);
      const project = data.project
        ? normalizeProjectKey(String(data.project))
        : inferProjectFromMeta(title, filename, sourcePaths);

      const res = docs.upsert({
        id: data.id ? String(data.id) : fallbackMeta?.id,
        title,
        description,
        body: body.trim() || description || title,
        status,
        project,
        tags: ["imported:mnemon"],
        sourcePaths,
        sessionIds,
        sourceAgent: "dsh-mnemon",
      });
      if (res.created) report.docsImported++;
      else report.docsSkipped++;
    } catch (err) {
      report.errors.push(`Doc ${path.basename(canonical)}: ${String(err)}`);
    }
  };

  if (Array.isArray(indexData.documents)) {
    for (const item of indexData.documents) {
      const rel = item.relativePath || (item.filename ? `documents/${item.status || "active"}/${item.filename}` : "");
      if (!rel) continue;
      importDocFile(path.join(sourceHome, rel), {
        id: item.id,
        title: item.title,
        description: item.description,
        status: item.status === "archived" ? "archived" : "active",
        sourcePaths: item.sourcePaths,
        sessionIds: item.sessionIds,
      });
    }
  }

  // Also sweep any unindexed markdown files in active/archived
  for (const status of ["active", "archived"] as const) {
    const dir = path.join(sourceHome, "documents", status);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".md")) continue;
      importDocFile(path.join(dir, name), { status });
    }
  }

  return report;
}

import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync, extractWikiLinks, normalizeProjectKey, nowIso, readJsonSafe, sha256 } from "../config.js";
import type { MemoryDocument, RuntimeMemoryEntry } from "../types.js";
import { parseFrontmatter } from "./frontmatter.js";
import { mnemonImportanceToNumber } from "./runtime.js";

export interface TeamPackData {
  teamDir: string;
  project: string;
  facts: RuntimeMemoryEntry[];
  docs: MemoryDocument[];
  loadedFiles: string[];
}

function deterministicFactId(seed: string): string {
  return `team-fact-${sha256(seed).slice(0, 12)}`;
}

function deterministicDocId(relName: string): string {
  return `team-doc-${sha256(relName).slice(0, 12)}`;
}

/**
 * Loads optional repository-scoped read-only Team Pack from `<workspacePath>/.mnemon/team/`:
 * - `rules.md` & `MEMORY.md`: parsed bullet lines become read-only L1 shared facts
 * - `memories.json`: dsh-mnemon v1 `{ entries: [...] }` array
 * - `docs/*.md`: YAML frontmatter + Markdown notes exposed as read-only L2 team docs
 */
export function loadWorkspaceTeamPack(workspacePath?: string): TeamPackData | null {
  if (!workspacePath) return null;
  const absWs = path.resolve(workspacePath);
  const teamDir = path.join(absWs, ".mnemon", "team");
  if (!fs.existsSync(teamDir)) return null;

  const project = normalizeProjectKey(absWs);
  const facts: RuntimeMemoryEntry[] = [];
  const docs: MemoryDocument[] = [];
  const loadedFiles: string[] = [];
  const seenHashes = new Set<string>();
  const now = nowIso();

  // 1. Markdown bullet rule files (`rules.md`, `MEMORY.md`)
  for (const name of ["rules.md", "MEMORY.md"]) {
    const filePath = path.join(teamDir, name);
    if (!fs.existsSync(filePath)) continue;
    loadedFiles.push(path.relative(absWs, filePath).replace(/\\/g, "/"));
    let mtimeIso = now;
    try {
      mtimeIso = fs.statSync(filePath).mtime.toISOString();
    } catch {
      // keep now
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = parseFrontmatter(raw);
    for (const line of parsed.body.split(/\r?\n/)) {
      const m = line.match(/^\s*[-*]\s+(.+)$/);
      if (!m) continue;
      const content = m[1].trim();
      if (content.length < 4) continue;
      const h = sha256(content);
      if (seenHashes.has(h)) continue;
      seenHashes.add(h);

      const isGuardrail = /(?:\[GUARDRAIL\]|严禁|禁止|never|must not)/i.test(content);
      facts.push({
        id: deterministicFactId(`${name}:${h}`),
        content,
        project,
        domain: project,
        spaceId: project,
        tier: "L1",
        kind: isGuardrail ? "guardrail" : "decision",
        validity: "active",
        validFrom: mtimeIso,
        anchors: [],
        tags: ["team-pack", "readonly"],
        importance: isGuardrail ? 0.92 : 0.84,
        pinned: isGuardrail,
        target: "memory",
        sourceAgent: "team-pack",
        createdAt: mtimeIso,
        updatedAt: mtimeIso,
        contentHash: h,
      });
    }
  }

  // 2. dsh-mnemon compatible `memories.json`
  const memJsonPath = path.join(teamDir, "memories.json");
  if (fs.existsSync(memJsonPath)) {
    loadedFiles.push(path.relative(absWs, memJsonPath).replace(/\\/g, "/"));
    const raw = readJsonSafe<{ entries?: Array<Record<string, unknown>> }>(memJsonPath, {});
    if (Array.isArray(raw.entries)) {
      for (const item of raw.entries) {
        if (typeof item.content !== "string" || !item.content.trim()) continue;
        const content = item.content.trim();
        const h = sha256(content);
        if (seenHashes.has(h)) continue;
        seenHashes.add(h);

        const createdAt = typeof item.created_at === "string" ? item.created_at : now;
        const updatedAt = typeof item.updated_at === "string" ? item.updated_at : createdAt;
        facts.push({
          id: deterministicFactId(`json:${h}`),
          content,
          project,
          domain: project,
          spaceId: project,
          tier: "L1",
          kind: "decision",
          validity: "active",
          validFrom: createdAt,
          anchors: Array.isArray(item.anchors) ? item.anchors.map(String) : [],
          tags: ["team-pack", "readonly"],
          importance: mnemonImportanceToNumber(item.importance as string | number | undefined),
          pinned: Boolean(item.pinned),
          target: "memory",
          sourceAgent: "team-pack",
          createdAt,
          updatedAt,
          contentHash: h,
        });
      }
    }
  }

  // 3. `docs/*.md` Markdown knowledge notes
  const docsDir = path.join(teamDir, "docs");
  if (fs.existsSync(docsDir)) {
    for (const file of fs.readdirSync(docsDir).sort()) {
      if (!file.toLowerCase().endsWith(".md")) continue;
      const fullPath = path.join(docsDir, file);
      let stat: fs.Stats | null = null;
      try {
        stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
      } catch {
        continue;
      }
      loadedFiles.push(path.relative(absWs, fullPath).replace(/\\/g, "/"));
      const raw = fs.readFileSync(fullPath, "utf8");
      const parsed = parseFrontmatter(raw);
      const title = String(parsed.data.title || file.replace(/\.md$/i, ""));
      const body = parsed.body.trim() || title;
      const description =
        String(parsed.data.description || "").trim() ||
        body.split("\n").find((l) => l.trim() && !l.startsWith("#"))?.slice(0, 180) ||
        title;
      const mtimeIso = stat.mtime.toISOString();
      const sourcePaths = Array.isArray(parsed.data.source_paths)
        ? parsed.data.source_paths.map(String)
        : Array.isArray(parsed.data.anchors)
          ? parsed.data.anchors.map(String)
          : [];

      docs.push({
        id: deterministicDocId(file),
        title,
        description,
        status: "active",
        tier: "L2",
        spaceId: project,
        filename: file,
        relativePath: `.mnemon/team/docs/${file}`,
        project,
        domain: project,
        tags: ["team-pack", "readonly"],
        links: extractWikiLinks(body),
        sourcePaths,
        sessionIds: [],
        sourceAgent: "team-pack",
        createdAt: mtimeIso,
        updatedAt: mtimeIso,
        revision: 1,
        contentHash: sha256(`${title}\n${body}`),
        sizeBytes: Buffer.byteLength(raw, "utf8"),
        body,
      });
    }
  }

  return { teamDir, project, facts, docs, loadedFiles };
}

/**
 * Non-destructively scaffolds `.mnemon/team/` starter files for repository-shared read-only knowledge.
 */
export function scaffoldTeamPack(workspacePath: string): { teamDir: string; createdFiles: string[] } {
  const absWs = path.resolve(workspacePath);
  const teamDir = path.join(absWs, ".mnemon", "team");
  const docsDir = path.join(teamDir, "docs");
  fs.mkdirSync(docsDir, { recursive: true });

  const createdFiles: string[] = [];
  const rulesPath = path.join(teamDir, "rules.md");
  if (!fs.existsSync(rulesPath)) {
    const proj = normalizeProjectKey(absWs);
    atomicWriteFileSync(
      rulesPath,
      [
        `# Team Shared Rules (${proj})`,
        "",
        "<!-- Commit `.mnemon/team/` to Git so teammates automatically share repository conventions without polluting personal preferences. -->",
        "",
        "- [GUARDRAIL] Never commit credentials, `.env` secrets, or private keys into the repository.",
        "- Prefer adding unit tests alongside every bug fix or feature module change.",
        "",
      ].join("\n"),
    );
    createdFiles.push(rulesPath);
  }

  const archPath = path.join(docsDir, "architecture.md");
  if (!fs.existsSync(archPath)) {
    atomicWriteFileSync(
      archPath,
      [
        "---",
        `title: "${normalizeProjectKey(absWs)} Team Architecture Overview"`,
        'description: "Shared repository conventions and module boundaries (read-only Team Pack)"',
        "---",
        "",
        "Document shared module boundaries, build commands, and deployment guardrails here so every developer's agent picks them up automatically.",
        "",
      ].join("\n"),
    );
    createdFiles.push(archPath);
  }

  return { teamDir, createdFiles };
}

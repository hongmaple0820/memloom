import { normalizeProjectKey } from "../config.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { DocumentVault } from "../store/vault.js";

export type EntityKind = "module" | "concept" | "tech" | "agent" | "file";

export interface EntitySummary {
  id: string;
  name: string;
  kind: EntityKind;
  spaces: string[];
  mentions: number;
  noteIds: string[];
  factIds: string[];
}

const KNOWN_TECH = [
  "TypeScript",
  "SQLite",
  "FTS5",
  "AES-256-GCM",
  "WebDAV",
  "S3",
  "SigV4",
  "PostgreSQL",
  "Redis",
  "Docker",
  "Kubernetes",
  "MCP",
  "Vue",
  "React",
  "Python",
  "Rust",
  "Node.js",
  "UniApp",
];

/**
 * Extracts structured Entity Cards (Modules, Concepts, Technologies, Files, and Source Agents)
 * across active Memory Spaces for entity-centric browsing and graph navigation.
 */
export function extractEntities(
  docs: DocumentVault,
  runtime: RuntimeMemoryStore,
  spaces: MemorySpaceStore,
  options?: { spaceId?: string; includeMutedSpaces?: boolean; limit?: number },
): EntitySummary[] {
  const spaceFilter = options?.spaceId ? normalizeProjectKey(options.spaceId) : undefined;
  const map = new Map<
    string,
    { name: string; kind: EntityKind; spaces: Set<string>; mentions: number; noteIds: Set<string>; factIds: Set<string> }
  >();

  const bump = (key: string, name: string, kind: EntityKind, space: string, ref: { noteId?: string; factId?: string }) => {
    let cur = map.get(key);
    if (!cur) {
      cur = { name, kind, spaces: new Set(), mentions: 0, noteIds: new Set(), factIds: new Set() };
      map.set(key, cur);
    }
    cur.mentions++;
    cur.spaces.add(space);
    if (ref.noteId) cur.noteIds.add(ref.noteId);
    if (ref.factId) cur.factIds.add(ref.factId);
  };

  for (const n of docs.list({ status: "active" })) {
    const sp = normalizeProjectKey(n.spaceId || n.project);
    if (spaceFilter && sp !== spaceFilter) continue;
    if (!spaceFilter && !options?.includeMutedSpaces && !spaces.isRecallEnabled(sp)) continue;

    const full = docs.get(n.id);
    const text = `${n.title}\n${n.description}\n${full?.body ?? ""}`;

    for (const link of n.links ?? []) {
      bump(`concept:${link.toLowerCase()}`, link, "concept", sp, { noteId: n.id });
    }
    for (const tag of n.tags) {
      if (tag.startsWith("imported:") || tag === "auto-seed" || tag === "digested") continue;
      bump(`concept:${tag.toLowerCase()}`, `#${tag}`, "concept", sp, { noteId: n.id });
    }
    for (const p of n.sourcePaths) {
      const clean = p.replace(/\\/g, "/");
      const m = clean.match(/^src\/([a-zA-Z0-9_-]+)\//);
      if (m?.[1]) {
        bump(`module:src/${m[1]}`, `src/${m[1]}`, "module", sp, { noteId: n.id });
      } else if (clean.length <= 64) {
        bump(`file:${clean.toLowerCase()}`, clean, "file", sp, { noteId: n.id });
      }
    }
    for (const tech of KNOWN_TECH) {
      if (text.toLowerCase().includes(tech.toLowerCase())) {
        bump(`tech:${tech.toLowerCase()}`, tech, "tech", sp, { noteId: n.id });
      }
    }
    if (n.sourceAgent) {
      bump(`agent:${n.sourceAgent}`, n.sourceAgent, "agent", sp, { noteId: n.id });
    }
  }

  for (const f of runtime.list({ validity: "active" })) {
    const sp = normalizeProjectKey(f.spaceId || f.domain);
    if (spaceFilter && sp !== spaceFilter) continue;
    if (!spaceFilter && !options?.includeMutedSpaces && !spaces.isRecallEnabled(sp)) continue;

    for (const a of f.anchors) {
      const clean = a.replace(/\\/g, "/");
      const m = clean.match(/^src\/([a-zA-Z0-9_-]+)\//);
      if (m?.[1]) {
        bump(`module:src/${m[1]}`, `src/${m[1]}`, "module", sp, { factId: f.id });
      } else if (clean.length <= 64) {
        bump(`file:${clean.toLowerCase()}`, clean, "file", sp, { factId: f.id });
      }
    }
    for (const tech of KNOWN_TECH) {
      if (f.content.toLowerCase().includes(tech.toLowerCase())) {
        bump(`tech:${tech.toLowerCase()}`, tech, "tech", sp, { factId: f.id });
      }
    }
    if (f.sourceAgent) {
      bump(`agent:${f.sourceAgent}`, f.sourceAgent, "agent", sp, { factId: f.id });
    }
  }

  const limit = options?.limit ?? 80;
  return Array.from(map.entries())
    .map(([id, v]) => ({
      id,
      name: v.name,
      kind: v.kind,
      spaces: Array.from(v.spaces),
      mentions: v.mentions,
      noteIds: Array.from(v.noteIds),
      factIds: Array.from(v.factIds),
    }))
    .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name))
    .slice(0, limit);
}

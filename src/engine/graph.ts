import type { FactRecord } from "../types.js";
import { RecordRepository } from "../store/repository.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { TaskStore } from "../store/tasks.js";
import { DocumentVault } from "../store/vault.js";

export type GraphNodeKind = "domain" | "note" | "fact" | "task" | "agent";

export interface GraphNode {
  id: string;
  label: string;
  kind: GraphNodeKind;
  domain?: string;
  weight: number;
  recordId?: string;
  subtitle?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: "domain" | "wikilink" | "anchor" | "agent";
}

export interface KnowledgeGraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: {
    domains: number;
    notes: number;
    facts: number;
    tasks: number;
    edges: number;
  };
}

export interface DiffSegment {
  op: "same" | "add" | "del";
  text: string;
}

export interface LineageNode {
  id: string;
  content: string;
  validity: "active" | "stale" | "superseded";
  validFrom: string;
  validUntil?: string;
  sourceAgent: string;
  rev: number;
  diffFromPrev?: DiffSegment[];
}

/**
 * Builds an interactive Knowledge Star-Graph connecting Domains, Notes, Facts, Open Tasks,
 * `[[wikilinks]]`, shared file/URL anchors, and authoring Agents.
 */
export function buildKnowledgeGraph(
  docs: DocumentVault,
  facts: RuntimeMemoryStore,
  tasks: TaskStore,
  options?: { project?: string; maxNodes?: number },
): KnowledgeGraphPayload {
  const maxNodes = options?.maxNodes ?? 110;
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addNode = (n: GraphNode) => {
    if (nodes.size >= maxNodes && !nodes.has(n.id)) return false;
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    else nodes.get(n.id)!.weight += 0.5;
    return true;
  };

  const addEdge = (source: string, target: string, relation: GraphEdge["relation"]) => {
    if (source === target || !nodes.has(source) || !nodes.has(target)) return;
    const k = `${source}->${target}:${relation}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    edges.push({ source, target, relation });
  };

  const ensureDomain = (dom?: string): string => {
    const d = dom || "personal";
    const id = `dom:${d}`;
    addNode({ id, label: d, kind: "domain", domain: d, weight: 3 });
    return id;
  };

  const ensureAgent = (agent?: string): string | null => {
    if (!agent) return null;
    const id = `ag:${agent}`;
    if (!addNode({ id, label: agent, kind: "agent", weight: 2 })) return null;
    return id;
  };

  const noteTitleMap = new Map<string, string>();
  const anchorHolders = new Map<string, string[]>();

  const activeNotes = docs.list({ project: options?.project, limit: 45 }).filter((d) => d.status !== "archived");
  for (const n of activeNotes) {
    const nid = `note:${n.id}`;
    if (!addNode({ id: nid, label: n.title.slice(0, 32), kind: "note", domain: n.project, weight: 2, recordId: n.id, subtitle: n.description.slice(0, 80) })) {
      continue;
    }
    noteTitleMap.set(n.title.toLowerCase(), nid);
    addEdge(nid, ensureDomain(n.project), "domain");
    const agId = ensureAgent(n.sourceAgent);
    if (agId) addEdge(nid, agId, "agent");

    for (const anc of n.sourcePaths.slice(0, 4)) {
      const k = anc.toLowerCase();
      const arr = anchorHolders.get(k) ?? [];
      arr.push(nid);
      anchorHolders.set(k, arr);
    }
  }

  // Wire [[wikilinks]] between notes
  for (const n of activeNotes) {
    const src = `note:${n.id}`;
    for (const link of n.links ?? []) {
      const target = noteTitleMap.get(link.toLowerCase());
      if (target) addEdge(src, target, "wikilink");
    }
  }

  const activeFacts = facts.list({ project: options?.project, limit: 35 });
  for (const f of activeFacts) {
    const fid = `fact:${f.id}`;
    if (!addNode({ id: fid, label: f.content.slice(0, 28), kind: "fact", domain: f.project, weight: f.pinned ? 2.4 : 1.4, recordId: f.id, subtitle: f.content.slice(0, 90) })) {
      continue;
    }
    addEdge(fid, ensureDomain(f.project), "domain");
    for (const anc of (f.anchors ?? []).slice(0, 4)) {
      const k = anc.toLowerCase();
      const arr = anchorHolders.get(k) ?? [];
      arr.push(fid);
      anchorHolders.set(k, arr);
    }
  }

  const openTasks = tasks.list({ project: options?.project, openOnly: true, limit: 20 });
  for (const tk of openTasks) {
    const tid = `task:${tk.id}`;
    if (!addNode({ id: tid, label: tk.title.slice(0, 28), kind: "task", domain: tk.project, weight: 1.8, recordId: tk.id, subtitle: tk.nextStep || tk.status })) {
      continue;
    }
    addEdge(tid, ensureDomain(tk.project), "domain");
  }

  // Wire shared file/URL anchor edges
  for (const holders of anchorHolders.values()) {
    if (holders.length < 2) continue;
    for (let i = 0; i < holders.length - 1; i++) {
      addEdge(holders[i], holders[i + 1], "anchor");
    }
  }

  const nodeArr = Array.from(nodes.values());
  return {
    nodes: nodeArr,
    edges,
    stats: {
      domains: nodeArr.filter((n) => n.kind === "domain").length,
      notes: nodeArr.filter((n) => n.kind === "note").length,
      facts: nodeArr.filter((n) => n.kind === "fact").length,
      tasks: nodeArr.filter((n) => n.kind === "task").length,
      edges: edges.length,
    },
  };
}

function diffWords(oldText: string, newText: string): DiffSegment[] {
  const tokRegex = /[A-Za-z0-9_./-]+|[\u4e00-\u9fff]|[^\s]/g;
  const a = oldText.match(tokRegex) ?? [];
  const b = newText.match(tokRegex) ?? [];

  // LCS dynamic programming capped for clean UI performance
  const m = Math.min(a.length, 160);
  const n = Math.min(b.length, 160);
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ op: "same", text: a[i++] });
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ op: "del", text: a[i++] });
    } else {
      raw.push({ op: "add", text: b[j++] });
    }
  }
  while (i < m) raw.push({ op: "del", text: a[i++] });
  while (j < n) raw.push({ op: "add", text: b[j++] });

  // Coalesce adjacent segments of the same op
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    const sep = /^[A-Za-z0-9]/.test(seg.text) && prev && /[A-Za-z0-9]$/.test(prev.text) ? " " : "";
    if (prev && prev.op === seg.op) {
      prev.text += sep + seg.text;
    } else {
      merged.push({ op: seg.op, text: (prev ? sep : "") + seg.text });
    }
  }
  return merged;
}

/**
 * Reconstructs the complete bi-temporal evolution chain (`v1 -> v2 -> ... -> latest`)
 * for any Fact ID (even if queried from a middle or superseded node) with inline word diffs.
 */
export function getFactLineage(repo: RecordRepository, factId: string): LineageNode[] {
  const all = repo.list<FactRecord>("facts");
  const byId = new Map(all.map((f) => [f.id, f]));
  const predMap = new Map<string, FactRecord>();
  for (const f of all) {
    if (f.supersededBy) predMap.set(f.supersededBy, f);
  }

  const start = byId.get(factId) ?? repo.get<FactRecord>("facts", factId);
  if (!start) return [];

  // Walk back to earliest ancestor
  let head = start;
  const visited = new Set<string>([head.id]);
  while (predMap.has(head.id)) {
    const prev = predMap.get(head.id)!;
    if (visited.has(prev.id)) break;
    visited.add(prev.id);
    head = prev;
  }

  // Walk forward to latest active descendant
  const chain: FactRecord[] = [head];
  let cur = head;
  while (cur.supersededBy && byId.has(cur.supersededBy)) {
    const next = byId.get(cur.supersededBy)!;
    if (chain.some((x) => x.id === next.id)) break;
    chain.push(next);
    cur = next;
  }

  return chain.map((rec, idx) => ({
    id: rec.id,
    content: rec.content,
    validity: rec.validity,
    validFrom: rec.validFrom || rec.createdAt,
    validUntil: rec.validUntil,
    sourceAgent: rec.sourceAgent,
    rev: rec.rev,
    diffFromPrev: idx > 0 ? diffWords(chain[idx - 1].content, rec.content) : undefined,
  }));
}

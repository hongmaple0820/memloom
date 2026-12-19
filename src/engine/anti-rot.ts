import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { normalizeProjectKey } from "../config.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { DocumentVault } from "../store/vault.js";
import type { RotGitChurnInfo, RotStatus } from "../types.js";

export interface AntiRotAlert {
  recordKind: "fact" | "note";
  id: string;
  title: string;
  spaceId: string;
  rotStatus: Exclude<RotStatus, "healthy">;
  brokenAnchors: string[];
  suggestedAnchors: Record<string, string>;
  brokenSymbols?: string[];
  rotReason?: string;
  rotGitChurn?: RotGitChurnInfo;
}

export interface AntiRotScanReport {
  workspacePath: string;
  project: string;
  scannedFacts: number;
  scannedNotes: number;
  driftedCount: number;
  missingCount: number;
  suspectStaleCount: number;
  healthyRestoredCount: number;
  alerts: AntiRotAlert[];
}

interface ParsedCodeAnchor {
  raw: string;
  filePath: string;
  symbolName?: string;
}

interface FileCommitRecord {
  sha: string;
  timestampMs: number;
  subject: string;
  linesChanged: number;
}

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "dist-test",
  "build",
  "coverage",
  "tmp",
  ".next",
  ".nuxt",
  ".mnemon",
  ".memloom",
  "__pycache__",
  "target",
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseCodeAnchor(anchor: string): ParsedCodeAnchor | null {
  const clean = anchor.trim();
  if (!clean) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(clean)) return null; // URLs (`https://`, `viking://`)
  const hashIdx = clean.indexOf("#");
  const filePart = (hashIdx >= 0 ? clean.slice(0, hashIdx) : clean).replace(/\\/g, "/").trim();
  const symbolName = hashIdx >= 0 ? clean.slice(hashIdx + 1).trim() || undefined : undefined;
  if (!filePart || path.isAbsolute(filePart)) return null;
  if (!/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]{1,8}$/.test(filePart)) return null;
  return { raw: clean, filePath: filePart, symbolName };
}

function symbolExistsInFile(absFilePath: string, symbolName: string): boolean {
  try {
    const stat = fs.statSync(absFilePath);
    if (!stat.isFile() || stat.size > 512 * 1024) return true; // skip huge binaries safely
    const content = fs.readFileSync(absFilePath, "utf8");
    const escaped = escapeRegExp(symbolName);
    const declRe = new RegExp(
      `(?:\\b(?:function|class|interface|type|enum|const|let|var|def|fn|struct|pub\\s+fn|async\\s+function)\\s+${escaped}\\b|\\b${escaped}\\s*[:=(])`,
    );
    if (declRe.test(content)) return true;
    return new RegExp(`\\b${escaped}\\b`).test(content);
  } catch {
    return true;
  }
}

function resolveGitCommand(): string {
  if (process.platform === "win32") {
    const winCandidates = [
      "C:\\Program Files\\Git\\cmd\\git.exe",
      "D:\\Program Files\\Git\\cmd\\git.exe",
      "C:\\Program Files (x86)\\Git\\cmd\\git.exe",
      "D:\\Git\\cmd\\git.exe",
    ];
    for (const c of winCandidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  return "git";
}

function collectRepoGitChurn(absWs: string): Map<string, FileCommitRecord[]> | null {
  if (!fs.existsSync(path.join(absWs, ".git"))) return null;
  try {
    const res = spawnSync(resolveGitCommand(), ["log", "-n", "50", "--numstat", "--format=__MLC__%H|%cI|%s"], {
      cwd: absWs,
      encoding: "utf8",
      timeout: 3000,
      windowsHide: true,
    });
    if (res.status !== 0 || !res.stdout) return null;

    const map = new Map<string, FileCommitRecord[]>();
    let curSha = "";
    let curMs = 0;
    let curSubject = "";

    for (const line of res.stdout.split(/\r?\n/)) {
      if (line.startsWith("__MLC__")) {
        const rest = line.slice(7);
        const firstSep = rest.indexOf("|");
        const secondSep = firstSep >= 0 ? rest.indexOf("|", firstSep + 1) : -1;
        if (firstSep > 0 && secondSep > firstSep) {
          curSha = rest.slice(0, firstSep);
          curMs = Date.parse(rest.slice(firstSep + 1, secondSep)) || 0;
          curSubject = rest.slice(secondSep + 1).trim();
        }
        continue;
      }
      if (!curSha || !line.trim()) continue;
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const added = parts[0] === "-" ? 0 : Number(parts[0]) || 0;
      const deleted = parts[1] === "-" ? 0 : Number(parts[1]) || 0;
      const rawFile = parts.slice(2).join("\t").replace(/\\/g, "/").trim();
      // Handle git rename notation `old => new` gracefully
      const relFile = rawFile.includes(" => ") ? rawFile.split(" => ").pop()!.replace(/[{}]/g, "") : rawFile;
      if (!relFile) continue;

      const list = map.get(relFile) ?? [];
      list.push({
        sha: curSha.slice(0, 8),
        timestampMs: curMs,
        subject: curSubject.slice(0, 80),
        linesChanged: added + deleted,
      });
      map.set(relFile, list);
    }
    return map;
  } catch {
    return null;
  }
}

function summarizeChurnForAnchors(
  anchors: ParsedCodeAnchor[],
  updatedAtIso: string,
  churnMap: Map<string, FileCommitRecord[]> | null,
): RotGitChurnInfo | undefined {
  if (!churnMap || anchors.length === 0) return undefined;
  const baselineMs = (Date.parse(updatedAtIso) || 0) + 5000;
  let commits = 0;
  let linesChanged = 0;
  let latestCommitSha = "";
  let latestCommitSubject = "";
  let latestMs = 0;
  const seenShas = new Set<string>();

  for (const anc of anchors) {
    const records = churnMap.get(anc.filePath);
    if (!records) continue;
    for (const r of records) {
      if (r.timestampMs <= baselineMs) continue;
      linesChanged += r.linesChanged;
      if (!seenShas.has(r.sha)) {
        seenShas.add(r.sha);
        commits++;
      }
      if (r.timestampMs > latestMs) {
        latestMs = r.timestampMs;
        latestCommitSha = r.sha;
        latestCommitSubject = r.subject;
      }
    }
  }

  if (commits >= 2 || linesChanged >= 40) {
    return { commits, linesChanged, latestCommitSubject, latestCommitSha };
  }
  return undefined;
}

function indexWorkspaceFiles(workspaceRoot: string, maxFiles = 2000): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (out.length >= maxFiles || !fs.existsSync(dir)) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (IGNORED_DIRS.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        out.push(path.relative(workspaceRoot, abs).replace(/\\/g, "/"));
      }
    }
  };
  walk(workspaceRoot);
  return out;
}

function findRelocatedAnchor(missingRel: string, repoFiles: string[]): string | undefined {
  const norm = missingRel.replace(/\\/g, "/");
  const base = path.posix.basename(norm).toLowerCase();
  const stem = base.replace(/\.[^.]+$/, "");

  const exactBase = repoFiles.filter((f) => path.posix.basename(f).toLowerCase() === base);
  if (exactBase.length === 1) return exactBase[0];
  if (exactBase.length > 1) {
    const origParts = new Set(path.posix.dirname(norm).toLowerCase().split("/").filter(Boolean));
    exactBase.sort((a, b) => {
      const score = (p: string) =>
        path.posix
          .dirname(p)
          .toLowerCase()
          .split("/")
          .filter((seg) => origParts.has(seg)).length;
      return score(b) - score(a) || a.length - b.length;
    });
    return exactBase[0];
  }

  if (stem.length >= 4) {
    const stemMatches = repoFiles.filter(
      (f) => path.posix.basename(f).toLowerCase().replace(/\.[^.]+$/, "") === stem,
    );
    if (stemMatches.length === 1) return stemMatches[0];
  }
  return undefined;
}

/**
 * Code-Grounded Anti-Rot 2.0 Engine:
 * 1. Checks missing/relocated file paths (`drifted` / `missing`)
 * 2. Validates symbol anchors `#SymbolName` inside live files (`suspect_stale`)
 * 3. Sniffs post-memory Git churn via a single batched `git log` call (`suspect_stale`)
 * 4. Supports `acknowledgeFresh()` to clear churn alerts once verified
 */
export class AntiRotEngine {
  constructor(
    private readonly runtime: RuntimeMemoryStore,
    private readonly docs: DocumentVault,
  ) {}

  scanWorkspace(workspacePath: string): AntiRotScanReport {
    const absWs = path.resolve(workspacePath);
    const project = normalizeProjectKey(absWs);
    if (!fs.existsSync(absWs)) {
      return {
        workspacePath: absWs,
        project,
        scannedFacts: 0,
        scannedNotes: 0,
        driftedCount: 0,
        missingCount: 0,
        suspectStaleCount: 0,
        healthyRestoredCount: 0,
        alerts: [],
      };
    }

    let lazyRepoFiles: string[] | null = null;
    const getRepoFiles = () => {
      if (!lazyRepoFiles) lazyRepoFiles = indexWorkspaceFiles(absWs);
      return lazyRepoFiles;
    };
    const gitChurnMap = collectRepoGitChurn(absWs);

    const alerts: AntiRotAlert[] = [];
    let scannedFacts = 0;
    let scannedNotes = 0;
    let driftedCount = 0;
    let missingCount = 0;
    let suspectStaleCount = 0;
    let healthyRestoredCount = 0;

    const inspectAnchors = (rawAnchors: string[], updatedAt: string) => {
      const parsed = rawAnchors.map(parseCodeAnchor).filter((x): x is ParsedCodeAnchor => x !== null);
      if (parsed.length === 0) return null;

      const broken: string[] = [];
      const suggested: Record<string, string> = {};
      const brokenSymbols: string[] = [];
      const existingParsed: ParsedCodeAnchor[] = [];

      for (const anc of parsed) {
        const absFile = path.join(absWs, anc.filePath);
        if (!fs.existsSync(absFile)) {
          broken.push(anc.raw);
          const relocated = findRelocatedAnchor(anc.filePath, getRepoFiles());
          if (relocated) {
            suggested[anc.raw] = anc.symbolName ? `${relocated}#${anc.symbolName}` : relocated;
          }
        } else {
          existingParsed.push(anc);
          if (anc.symbolName && !symbolExistsInFile(absFile, anc.symbolName)) {
            brokenSymbols.push(anc.raw);
          }
        }
      }

      if (broken.length > 0) {
        const nextStatus: Exclude<RotStatus, "healthy"> =
          Object.keys(suggested).length > 0 ? "drifted" : "missing";
        return {
          status: nextStatus,
          broken,
          suggested,
          brokenSymbols: brokenSymbols.length > 0 ? brokenSymbols : undefined,
          rotReason: nextStatus === "drifted" ? "Anchored file relocated in repository" : "Anchored file missing in workspace",
          rotGitChurn: undefined,
        };
      }

      if (brokenSymbols.length > 0) {
        return {
          status: "suspect_stale" as const,
          broken: brokenSymbols,
          suggested: {},
          brokenSymbols,
          rotReason: `Anchored symbol(s) no longer found: ${brokenSymbols.join(", ")}`,
          rotGitChurn: undefined,
        };
      }

      const churn = summarizeChurnForAnchors(existingParsed, updatedAt, gitChurnMap);
      if (churn) {
        return {
          status: "suspect_stale" as const,
          broken: existingParsed.map((a) => a.raw),
          suggested: {},
          brokenSymbols: undefined,
          rotReason: `Anchored code modified across ${churn.commits} commit(s) (${churn.linesChanged} lines): ${churn.latestCommitSubject}`,
          rotGitChurn: churn,
        };
      }

      return { status: "healthy" as const, broken: [], suggested: {} };
    };

    // 1. Check active project facts with code anchors
    const facts = this.runtime
      .list({ validity: "active" })
      .filter((f) => normalizeProjectKey(f.spaceId || f.domain) === project && f.anchors.length > 0);

    for (const f of facts) {
      const check = inspectAnchors(f.anchors, f.updatedAt);
      if (!check) continue;
      scannedFacts++;

      if (check.status === "healthy") {
        if (f.rotStatus && f.rotStatus !== "healthy") {
          this.runtime.update(f.id, { rotStatus: "healthy" });
          healthyRestoredCount++;
        }
        continue;
      }

      if (check.status === "drifted") driftedCount++;
      else if (check.status === "missing") missingCount++;
      else suspectStaleCount++;

      if (
        f.rotStatus !== check.status ||
        f.rotReason !== check.rotReason ||
        JSON.stringify(f.suggestedAnchors ?? {}) !== JSON.stringify(check.suggested)
      ) {
        this.runtime.update(f.id, {
          rotStatus: check.status,
          suggestedAnchors: Object.keys(check.suggested).length > 0 ? check.suggested : undefined,
          rotReason: check.rotReason,
          rotGitChurn: check.rotGitChurn,
          brokenSymbols: check.brokenSymbols,
        });
      }

      alerts.push({
        recordKind: "fact",
        id: f.id,
        title: f.content.slice(0, 72),
        spaceId: f.spaceId || project,
        rotStatus: check.status,
        brokenAnchors: check.broken,
        suggestedAnchors: check.suggested,
        brokenSymbols: check.brokenSymbols,
        rotReason: check.rotReason,
        rotGitChurn: check.rotGitChurn,
      });
    }

    // 2. Check active project documents with sourcePaths
    const notes = this.docs
      .list({ status: "active" })
      .filter((n) => normalizeProjectKey(n.spaceId || n.project) === project && n.sourcePaths.length > 0);

    for (const n of notes) {
      const check = inspectAnchors(n.sourcePaths, n.updatedAt);
      if (!check) continue;
      scannedNotes++;

      if (check.status === "healthy") {
        if (n.rotStatus && n.rotStatus !== "healthy") {
          this.docs.updateRotStatus(n.id, "healthy");
          healthyRestoredCount++;
        }
        continue;
      }

      if (check.status === "drifted") driftedCount++;
      else if (check.status === "missing") missingCount++;
      else suspectStaleCount++;

      if (
        n.rotStatus !== check.status ||
        n.rotReason !== check.rotReason ||
        JSON.stringify(n.suggestedAnchors ?? {}) !== JSON.stringify(check.suggested)
      ) {
        this.docs.updateRotStatus(
          n.id,
          check.status,
          Object.keys(check.suggested).length > 0 ? check.suggested : undefined,
          {
            rotReason: check.rotReason,
            rotGitChurn: check.rotGitChurn,
            brokenSymbols: check.brokenSymbols,
          },
        );
      }

      alerts.push({
        recordKind: "note",
        id: n.id,
        title: n.title,
        spaceId: n.spaceId || project,
        rotStatus: check.status,
        brokenAnchors: check.broken,
        suggestedAnchors: check.suggested,
        brokenSymbols: check.brokenSymbols,
        rotReason: check.rotReason,
        rotGitChurn: check.rotGitChurn,
      });
    }

    return {
      workspacePath: absWs,
      project,
      scannedFacts,
      scannedNotes,
      driftedCount,
      missingCount,
      suspectStaleCount,
      healthyRestoredCount,
      alerts,
    };
  }

  listAlerts(projectFilter?: string): AntiRotAlert[] {
    const proj = projectFilter ? normalizeProjectKey(projectFilter) : undefined;
    const out: AntiRotAlert[] = [];

    for (const f of this.runtime.list({ validity: "active" })) {
      if (!f.rotStatus || f.rotStatus === "healthy") continue;
      const sp = normalizeProjectKey(f.spaceId || f.domain);
      if (proj && sp !== proj) continue;
      out.push({
        recordKind: "fact",
        id: f.id,
        title: f.content.slice(0, 72),
        spaceId: sp,
        rotStatus: f.rotStatus,
        brokenAnchors: f.brokenSymbols?.length ? f.brokenSymbols : f.anchors,
        suggestedAnchors: f.suggestedAnchors ?? {},
        brokenSymbols: f.brokenSymbols,
        rotReason: f.rotReason,
        rotGitChurn: f.rotGitChurn,
      });
    }

    for (const n of this.docs.list({ status: "active" })) {
      if (!n.rotStatus || n.rotStatus === "healthy") continue;
      const sp = normalizeProjectKey(n.spaceId || n.project);
      if (proj && sp !== proj) continue;
      out.push({
        recordKind: "note",
        id: n.id,
        title: n.title,
        spaceId: sp,
        rotStatus: n.rotStatus,
        brokenAnchors: n.brokenSymbols?.length ? n.brokenSymbols : n.sourcePaths,
        suggestedAnchors: n.suggestedAnchors ?? {},
        brokenSymbols: n.brokenSymbols,
        rotReason: n.rotReason,
        rotGitChurn: n.rotGitChurn,
      });
    }

    return out;
  }

  /**
   * 1-Click Self-Heal: applies all `suggestedAnchors` on a drifted fact or note and restores it to `healthy`.
   */
  healDrift(recordKind: "fact" | "note", id: string): { healed: boolean; updatedAnchors: string[] } {
    if (recordKind === "fact") {
      const f = this.runtime.get(id);
      if (!f || !f.suggestedAnchors) return { healed: false, updatedAnchors: [] };
      const map = f.suggestedAnchors;
      const updatedAnchors = Array.from(new Set(f.anchors.map((a) => map[a] ?? a)));
      let nextContent = f.content;
      for (const [oldPath, newPath] of Object.entries(map)) {
        nextContent = nextContent.replaceAll(oldPath.split("#")[0], newPath.split("#")[0]);
      }
      this.runtime.update(id, {
        content: nextContent,
        anchors: updatedAnchors,
        rotStatus: "healthy",
        touchUpdatedAt: true,
      });
      return { healed: true, updatedAnchors };
    }

    const n = this.docs.get(id);
    if (!n || !n.suggestedAnchors) return { healed: false, updatedAnchors: [] };
    const map = n.suggestedAnchors;
    let updatedAnchors = [...n.sourcePaths];
    for (const [oldPath, newPath] of Object.entries(map)) {
      const res = this.docs.reanchor(id, oldPath, newPath);
      if (res) updatedAnchors = res.sourcePaths;
    }
    return { healed: true, updatedAnchors };
  }

  /**
   * 1-Click Acknowledge Fresh: clears `suspect_stale` git churn warning & refreshes `updatedAt`.
   */
  acknowledgeFresh(recordKind: "fact" | "note", id: string): { acknowledged: boolean } {
    if (recordKind === "fact") {
      const updated = this.runtime.update(id, { rotStatus: "healthy", touchUpdatedAt: true });
      return { acknowledged: Boolean(updated) };
    }
    const updated = this.docs.updateRotStatus(id, "healthy", undefined, { touchUpdatedAt: true });
    return { acknowledged: Boolean(updated) };
  }

  /**
   * 1-Click Batch Acknowledge Fresh: clears all `suspect_stale` git churn alerts in the optional space scope.
   */
  acknowledgeAllFresh(projectFilter?: string): { acknowledgedCount: number; acknowledgedIds: string[] } {
    const staleAlerts = this.listAlerts(projectFilter).filter((a) => a.rotStatus === "suspect_stale");
    const acknowledgedIds: string[] = [];
    for (const alert of staleAlerts) {
      const res = this.acknowledgeFresh(alert.recordKind, alert.id);
      if (res.acknowledged) acknowledgedIds.push(alert.id);
    }
    return { acknowledgedCount: acknowledgedIds.length, acknowledgedIds };
  }
}

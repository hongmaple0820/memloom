import fs from "node:fs";
import path from "node:path";
import { normalizeProjectKey, nowIso } from "../config.js";
import { redactText } from "../security/redactor.js";
import { RuntimeMemoryStore } from "../store/runtime.js";
import { SearchEngine } from "../store/search.js";
import { SettingsStore } from "../store/settings.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { DocumentVault } from "../store/vault.js";
import { SleepConsolidator } from "./sleep.js";

export interface BootstrapOptions {
  spaceId?: string;
  name?: string;
  force?: boolean;
}

export interface BootstrapReport {
  ok: boolean;
  alreadySeeded: boolean;
  spaceId: string;
  workspacePath: string;
  stack: string[];
  modulesDiscovered: string[];
  factsCreated: number;
  notesCreated: number;
  factsUpdated?: number;
  notesUpdated?: number;
  duplicatesCleaned?: number;
}

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "dist-test",
  "build",
  "target",
  ".next",
  ".nuxt",
  ".venv",
  "venv",
  "__pycache__",
  "coverage",
  ".cache",
  ".idea",
  ".vscode",
]);

function safeReadCap(filePath: string, maxChars = 3600): string {
  if (!fs.existsSync(filePath)) return "";
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 512 * 1024) return "";
    return fs.readFileSync(filePath, "utf8").slice(0, maxChars);
  } catch {
    return "";
  }
}

const INTERNAL_WORKSPACE_MARKERS = [
  "/.orca/bots/",
  "/.claude/worktrees/",
  "/.codex/worktrees/",
  "/worktrees/",
  "/.worktrees/",
  "/.gemini/",
  "/.mnemon/",
  "/.memloom/",
  "/node_modules/",
  "/.git/",
  "/.tmp/",
  "/scratch/",
];
// Note: bare /tmp, /var/tmp, C:\Users\...\AppData\Local\Temp, and E:\project\tmp are still
// blocked by isEphemeralSpaceId(normalizeProjectKey(workspacePath)) below because
// EPHEMERAL_SPACE_NAMES includes "tmp" and "temp". We intentionally avoid matching "/tmp/",
// "/temp/", or "/appdata/local/temp/" mid-path so valid project/test subdirectories created
// under os.tmpdir() (e.g. Linux /tmp/memloom-.../demo-service) remain allowed.

const TIMESTAMP_SPACE_RE = /^\d{4}-\d{2}-\d{2}(?:[-_]\d{2}[-_]\d{2}(?:[-_]\d{2})?)?$/;
const EPHEMERAL_SPACE_NAMES = new Set([
  "tmp",
  "temp",
  "main",
  "master",
  "worktree",
  "scratch",
  "sandbox",
  "bug-investigation",
  "dependency-updates",
  "pull-request-review",
  "security-check",
  "unreviewed-agent-work",
  "workspace-cleanup",
]);

/**
 * Returns true when a space ID represents a timestamped folder, scratch dir, or transient branch/worktree.
 */
export function isEphemeralSpaceId(spaceId: string): boolean {
  const clean = (spaceId || "").trim().toLowerCase();
  if (!clean || clean === "personal" || clean.startsWith("legacy")) return false;
  return TIMESTAMP_SPACE_RE.test(clean) || EPHEMERAL_SPACE_NAMES.has(clean);
}

/**
 * Returns true for internal agent bot/worktree/config/temp directories that must not be
 * auto-seeded into project memory spaces.
 */
export function isInternalOrEphemeralWorkspace(workspacePath?: string): boolean {
  if (!workspacePath) return false;
  const norm = workspacePath.replace(/\\/g, "/").toLowerCase();
  const padded = norm.endsWith("/") ? norm : `${norm}/`;
  if (INTERNAL_WORKSPACE_MARKERS.some((marker) => padded.includes(marker))) return true;
  return isEphemeralSpaceId(normalizeProjectKey(workspacePath));
}

/**
 * Cold-Start Workspace Auto-Seeder:
 * Scans a local repository (manifests, README, agent rules, and module topology)
 * to populate native L0/L1/L2 tiered memories and wikilinked architecture notes in <80ms.
 */
export class WorkspaceBootstrapper {
  constructor(
    private readonly docs: DocumentVault,
    private readonly runtime: RuntimeMemoryStore,
    private readonly spaces: MemorySpaceStore,
    private readonly search: SearchEngine,
    private readonly settings: SettingsStore,
    private readonly sleep: SleepConsolidator,
  ) {}

  hasRecognizableProject(workspacePath: string): boolean {
    if (!workspacePath || !fs.existsSync(workspacePath)) return false;
    if (isInternalOrEphemeralWorkspace(workspacePath)) return false;
    const markers = ["package.json", "pyproject.toml", "Cargo.toml", "go.mod", "pom.xml", "README.md", "AGENTS.md"];
    return markers.some((m) => fs.existsSync(path.join(workspacePath, m)));
  }

  bootstrap(workspacePathInput: string, options?: BootstrapOptions): BootstrapReport {
    const workspacePath = path.resolve(workspacePathInput);
    if (!fs.existsSync(workspacePath) || !fs.statSync(workspacePath).isDirectory()) {
      throw new Error(`Workspace directory does not exist: ${workspacePath}`);
    }

    const baseName = path.basename(workspacePath);
    const spaceId = normalizeProjectKey(options?.spaceId || baseName);
    const existingSpace = this.spaces.get(spaceId);

    if (existingSpace?.autoSeededAt && !options?.force) {
      return {
        ok: true,
        alreadySeeded: true,
        spaceId,
        workspacePath,
        stack: existingSpace.tags,
        modulesDiscovered: [],
        factsCreated: 0,
        notesCreated: 0,
      };
    }

    const privacy = this.settings.get().privacy;
    const stack: string[] = [];
    const scriptsSummary: string[] = [];
    let pkgName = options?.name || baseName;
    let pkgDesc = "";
    let nodeEngine = "";
    let depsList: string[] = [];

    // 1. Inspect package.json
    const pkgRaw = safeReadCap(path.join(workspacePath, "package.json"), 16000);
    if (pkgRaw) {
      stack.push("Node.js");
      try {
        const pkg = JSON.parse(pkgRaw) as Record<string, unknown>;
        if (typeof pkg.name === "string" && pkg.name.trim()) pkgName = pkg.name.trim();
        if (typeof pkg.description === "string") pkgDesc = pkg.description.trim();
        const engines = pkg.engines as Record<string, string> | undefined;
        if (engines?.node) nodeEngine = engines.node;

        const scripts = (pkg.scripts as Record<string, string> | undefined) ?? {};
        for (const [k, v] of Object.entries(scripts).slice(0, 8)) {
          scriptsSummary.push(`npm run ${k} -> \`${v}\``);
        }

        const deps = Object.keys((pkg.dependencies as Record<string, unknown>) ?? {});
        const devDeps = Object.keys((pkg.devDependencies as Record<string, unknown>) ?? {});
        depsList = [...deps, ...devDeps].slice(0, 16);
        if (depsList.includes("typescript") || fs.existsSync(path.join(workspacePath, "tsconfig.json"))) {
          stack.push("TypeScript");
        }
        if (depsList.some((d) => d.includes("modelcontextprotocol"))) stack.push("MCP");
        if (depsList.includes("vue") || depsList.includes("nuxt")) stack.push("Vue");
        if (depsList.includes("react") || depsList.includes("next")) stack.push("React");
      } catch {
        // ignore malformed package.json
      }
    }

    if (fs.existsSync(path.join(workspacePath, "pyproject.toml")) || fs.existsSync(path.join(workspacePath, "requirements.txt"))) {
      stack.push("Python");
    }
    if (fs.existsSync(path.join(workspacePath, "Cargo.toml"))) stack.push("Rust");
    if (fs.existsSync(path.join(workspacePath, "go.mod"))) stack.push("Go");

    // 2. Scan top-level and src/ module structure
    const topDirs: string[] = [];
    const modulesDiscovered: string[] = [];
    const manifestAnchors: string[] = [];
    const anchorPaths: string[] = [];

    for (const entry of fs.readdirSync(workspacePath, { withFileTypes: true })) {
      if (entry.name.startsWith(".") && entry.name !== ".github") continue;
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (entry.isDirectory()) {
        topDirs.push(entry.name);
      } else if (
        entry.isFile() &&
        /^(package\.json|tsconfig\.json|README\.md|AGENTS\.md|CLAUDE\.md|pyproject\.toml|Cargo\.toml|go\.mod)$/i.test(
          entry.name,
        )
      ) {
        manifestAnchors.push(entry.name);
        anchorPaths.push(entry.name);
      }
    }

    const srcDir = path.join(workspacePath, "src");
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
          const subFiles = fs
            .readdirSync(path.join(srcDir, entry.name))
            .filter((f) => /\.(ts|tsx|js|mjs|py|rs|go|vue)$/.test(f))
            .slice(0, 8);
          modulesDiscovered.push(
            `src/${entry.name}/ (${subFiles.join(", ") || "module"})`,
          );
          for (const sf of subFiles.slice(0, 3)) {
            anchorPaths.push(`src/${entry.name}/${sf}`);
          }
        } else if (entry.isFile() && /\.(ts|tsx|js|mjs|py|rs|go)$/.test(entry.name)) {
          modulesDiscovered.push(`src/${entry.name}`);
          anchorPaths.push(`src/${entry.name}`);
        }
      }
    }

    // 3. Read README & Agent Rule files safely (redacting any accidental secrets)
    const readmeRaw = redactText(safeReadCap(path.join(workspacePath, "README.md"), 2800), privacy).text;
    const agentsRuleRaw = redactText(
      safeReadCap(path.join(workspacePath, "AGENTS.md"), 2000) ||
        safeReadCap(path.join(workspacePath, "CLAUDE.md"), 2000),
      privacy,
    ).text;

    let factsCreated = 0;
    let notesCreated = 0;
    let factsUpdated = 0;
    let notesUpdated = 0;
    let duplicatesCleaned = 0;

    // 4. Upsert active Project Memory Space
    this.spaces.upsert({
      id: spaceId,
      name: pkgName,
      description: pkgDesc || `Native auto-seeded workspace memory space for ${workspacePath}`,
      kind: "project",
      recallEnabled: true,
      writePolicy: "smart_gate",
      workspacePath,
      tags: Array.from(new Set(["auto-seeded", ...stack.map((s) => s.toLowerCase())])),
      autoSeededAt: nowIso(),
    });

    const upsertAutoSeedFact = (
      roleTag: string,
      prefixMatch: string,
      input: {
        content: string;
        kind: "decision" | "fact" | "guardrail";
        importance: number;
        pinned?: boolean;
        anchors: string[];
        tags: string[];
      },
    ) => {
      const matches = this.runtime
        .list({ spaceId, validity: "active" })
        .filter(
          (f) =>
            (f.tags.includes("auto-seed") && f.tags.includes(roleTag)) ||
            (f.sourceAgent === "memloom-bootstrap" && f.content.startsWith(prefixMatch)),
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      if (matches.length === 0) {
        const res = this.runtime.add({
          content: input.content,
          domain: spaceId,
          spaceId,
          tier: "L1",
          kind: input.kind,
          importance: input.importance,
          pinned: input.pinned,
          anchors: input.anchors,
          tags: input.tags,
          sourceAgent: "memloom-bootstrap",
        });
        if (res.created) factsCreated++;
        return;
      }

      const primary = matches[0];
      if (primary.content.trim() === input.content.trim()) {
        this.runtime.update(primary.id, {
          anchors: input.anchors,
          tags: input.tags,
          pinned: input.pinned,
          rotStatus: "healthy",
          touchUpdatedAt: true,
        });
      } else {
        const sup = this.runtime.supersede(primary.id, input.content, {
          sourceAgent: "memloom-bootstrap",
          reason: "bootstrap-refresh",
        });
        if (sup) {
          this.runtime.update(sup.current.id, {
            anchors: input.anchors,
            tags: input.tags,
            pinned: input.pinned,
            rotStatus: "healthy",
            touchUpdatedAt: true,
          });
          factsUpdated++;
        }
      }

      for (const dup of matches.slice(1)) {
        this.runtime.update(dup.id, { validity: "superseded", pinned: false });
        duplicatesCleaned++;
      }
    };

    const upsertAutoSeedNote = (
      title: string,
      input: {
        description: string;
        body: string;
        sourcePaths: string[];
        tags: string[];
      },
    ) => {
      const matches = this.docs
        .list({ spaceId, status: "active" })
        .filter((n) => n.title === title)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      const primary = matches[0];
      const res = this.docs.upsert({
        id: primary?.id,
        title,
        description: input.description,
        body: input.body,
        project: spaceId,
        spaceId,
        sourcePaths: input.sourcePaths,
        tags: input.tags,
        sourceAgent: "memloom-bootstrap",
      });
      this.docs.updateRotStatus(res.document.id, "healthy", undefined, { touchUpdatedAt: true });
      if (res.created) notesCreated++;
      else if (primary) notesUpdated++;

      for (const dup of matches.slice(1)) {
        this.docs.archive(dup.id);
        duplicatesCleaned++;
      }
    };

    // 5. Seed L1 Working Memory Facts (idempotent; manifest-scoped anchors prevent volatile churn alerts)
    if (stack.length > 0 || scriptsSummary.length > 0) {
      const stackFact = `[${pkgName}] Tech stack: ${stack.join(", ") || "General"}${
        nodeEngine ? ` (Node ${nodeEngine})` : ""
      }. Key commands: ${scriptsSummary.slice(0, 4).join("; ") || "see project manifest"}.`;
      upsertAutoSeedFact("toolchain", `[${pkgName}] Tech stack:`, {
        content: stackFact,
        kind: "decision",
        importance: 0.88,
        pinned: true,
        anchors: manifestAnchors.length > 0 ? manifestAnchors.slice(0, 4) : ["package.json"],
        tags: ["auto-seed", "toolchain"],
      });
    }

    if (depsList.length > 0) {
      const depFact = `[${pkgName}] Core dependencies (${depsList.length}): ${depsList.join(", ")}. Workspace path: ${workspacePath.replace(/\\/g, "/")}.`;
      upsertAutoSeedFact("dependencies", `[${pkgName}] Core dependencies`, {
        content: depFact,
        kind: "fact",
        importance: 0.78,
        anchors: ["package.json"],
        tags: ["auto-seed", "dependencies"],
      });
    }

    if (agentsRuleRaw.trim()) {
      const compactRule = agentsRuleRaw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("-") || l.startsWith("*"))
        .slice(0, 4)
        .join(" ");
      if (compactRule.length >= 16) {
        upsertAutoSeedFact("guardrail", `[${pkgName} Guardrails]`, {
          content: `[${pkgName} Guardrails] ${compactRule.slice(0, 320)}`,
          kind: "guardrail",
          importance: 0.9,
          anchors: ["AGENTS.md"],
          tags: ["auto-seed", "guardrail"],
        });
      }
    }

    // 6. Seed L2 Wikilinked Architecture & Playbook Notes
    const archTitle = `${pkgName} — Architecture & Module Map`;
    const playbookTitle = `${pkgName} — Build Playbook & Conventions`;

    const archBody = [
      `# ${archTitle}`,
      "",
      pkgDesc ? `> ${pkgDesc}` : `> Auto-seeded codebase map for \`${workspacePath.replace(/\\/g, "/")}\`.`,
      "",
      `- **Related Playbook**: [[${playbookTitle}]]`,
      `- **Detected Stack**: ${stack.join(", ") || "General"}`,
      `- **Top-Level Directories**: ${topDirs.map((d) => `\`${d}/\``).join(", ") || "(flat root)"}`,
      "",
      "## Source Modules",
      ...(modulesDiscovered.length > 0
        ? modulesDiscovered.map((m) => `- \`${m}\``)
        : ["- No `src/` subdirectories detected; inspect root files."]),
      "",
      readmeRaw ? "## README Snapshot\n\n" + readmeRaw.slice(0, 1400) : "",
    ]
      .filter(Boolean)
      .join("\n");

    upsertAutoSeedNote(archTitle, {
      description: `Module topology, entrypoints, and architecture map for ${pkgName}.`,
      body: archBody,
      sourcePaths: anchorPaths.slice(0, 15),
      tags: ["auto-seed", "architecture", ...stack.map((s) => s.toLowerCase())],
    });

    const playbookBody = [
      `# ${playbookTitle}`,
      "",
      `- **Architecture Map**: [[${archTitle}]]`,
      `- **Workspace Root**: \`${workspacePath.replace(/\\/g, "/")}\``,
      nodeEngine ? `- **Runtime Engine**: Node \`${nodeEngine}\`` : "",
      "",
      "## Commands & Scripts",
      ...(scriptsSummary.length > 0 ? scriptsSummary.map((s) => `- ${s}`) : ["- Standard platform build/test workflow."]),
      "",
      depsList.length > 0 ? `## Key Packages\n\n${depsList.map((d) => `- \`${d}\``).join("\n")}` : "",
      agentsRuleRaw ? `## Repository Instructions\n\n${agentsRuleRaw.slice(0, 1200)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    upsertAutoSeedNote(playbookTitle, {
      description: `Build, test, runtime constraints, and repository conventions for ${pkgName}.`,
      body: playbookBody,
      sourcePaths: anchorPaths.slice(0, 8),
      tags: ["auto-seed", "playbook"],
    });

    this.sleep.governTiers(false);
    this.search.rebuildIndex();

    return {
      ok: true,
      alreadySeeded: false,
      spaceId,
      workspacePath,
      stack,
      modulesDiscovered,
      factsCreated,
      notesCreated,
      factsUpdated,
      notesUpdated,
      duplicatesCleaned,
    };
  }
}

import fs from "node:fs";
import path from "node:path";

/**
 * Resolves the active Git branch name for a workspace in <0.2ms using pure filesystem reads
 * (zero child process spawning, zero Windows console window flashing, supports git worktrees).
 * Returns `undefined` for non-git directories or detached HEAD commits.
 */
export function detectGitBranch(workspacePath?: string): string | undefined {
  if (!workspacePath?.trim()) return undefined;
  let current = path.resolve(workspacePath);

  for (let depth = 0; depth < 12; depth++) {
    const dotGit = path.join(current, ".git");
    if (fs.existsSync(dotGit)) {
      try {
        const stat = fs.statSync(dotGit);
        let gitDir = dotGit;
        if (stat.isFile()) {
          // Git worktree or submodule pointer (`gitdir: /path/to/.git/worktrees/foo`)
          const ptr = fs.readFileSync(dotGit, "utf8").trim();
          const m = ptr.match(/^gitdir:\s*(.+)$/i);
          if (!m?.[1]) return undefined;
          gitDir = path.resolve(current, m[1].trim());
        }
        const headPath = path.join(gitDir, "HEAD");
        if (!fs.existsSync(headPath)) return undefined;
        const headRaw = fs.readFileSync(headPath, "utf8").trim();
        const refMatch = headRaw.match(/^ref:\s*refs\/heads\/(.+)$/);
        if (refMatch?.[1]) {
          return refMatch[1].trim();
        }
        // Detached HEAD -> return undefined (all entries remain visible, matching dsh-mnemon)
        return undefined;
      } catch {
        return undefined;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}

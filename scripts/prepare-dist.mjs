import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const hasCli = fs.existsSync(path.join(rootDir, "dist", "cli.js"));
const hasBundle = fs.existsSync(path.join(rootDir, "dist", "plugin-bundle", "plugin.json"));

if (hasCli && hasBundle) {
  process.exit(0);
}

const hasSources =
  fs.existsSync(path.join(rootDir, "src", "cli.ts")) &&
  fs.existsSync(path.join(rootDir, "tsconfig.json"));
const hasBuildTools =
  fs.existsSync(path.join(rootDir, "node_modules", "typescript")) &&
  fs.existsSync(path.join(rootDir, "node_modules", "esbuild"));

if (!hasSources || !hasBuildTools) {
  process.exit(0);
}

const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
const res = spawnSync(npmBin, ["run", "build"], {
  cwd: rootDir,
  stdio: "inherit",
  shell: process.platform === "win32",
});

process.exit(res.status ?? 1);

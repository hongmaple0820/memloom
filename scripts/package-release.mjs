import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeZipArchive } from "../dist/sync/mnemon-pack.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const releaseDir = path.join(distDir, "release");

const BUNDLE_ASSETS = [
  { bundleDir: "plugin-bundle", assetPrefix: "memloom-antigravity" },
  { bundleDir: "zcode-plugin", assetPrefix: "memloom-zcode" },
  { bundleDir: "dsh-plugin", assetPrefix: "memloom-dsh" },
  { bundleDir: "claude-plugin", assetPrefix: "memloom-claude-code" },
  { bundleDir: "codex-plugin", assetPrefix: "memloom-codex" },
  { bundleDir: "codebuddy-plugin", assetPrefix: "memloom-codebuddy" },
  { bundleDir: "opencode-plugin", assetPrefix: "memloom-opencode" },
  { bundleDir: "magpie-plugin", assetPrefix: "memloom-magpie" },
  { bundleDir: "orca-plugin", assetPrefix: "memloom-orca" },
];

function collectFiles(dirPath, baseDir = dirPath, acc = {}) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const abs = path.join(dirPath, entry.name);
    const rel = path.relative(baseDir, abs).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      collectFiles(abs, baseDir, acc);
    } else if (entry.isFile()) {
      acc[rel] = fs.readFileSync(abs);
    }
  }
  return acc;
}

function buildArtifact(item, fileName, buffer) {
  return {
    platform: item.assetPrefix.replace(/^memloom-/, ""),
    fileName,
    size: buffer.length,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
  };
}

function buildManifest(pkg, version, tag, artifacts) {
  return {
    schemaVersion: 1,
    package: String(pkg.name || "@hongmaple0820/memloom"),
    version,
    tag,
    generatedBy: "scripts/package-release.mjs",
    checksumsFile: "SHA256SUMS.txt",
    artifacts,
  };
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const version = String(pkg.version || "5.0.0").replace(/^v/, "");
  const tag = `v${version}`;

  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.mkdirSync(releaseDir, { recursive: true });

  const checksumLines = [];
  const artifacts = [];

  for (const item of BUNDLE_ASSETS) {
    const srcDir = path.join(distDir, item.bundleDir);
    if (!fs.existsSync(srcDir)) {
      throw new Error(`Missing built bundle '${srcDir}'. Run 'npm run build' first.`);
    }
    const filesMap = collectFiles(srcDir);
    const zipBuffer = encodeZipArchive(filesMap);
    const zipName = `${item.assetPrefix}-${tag}.zip`;
    const zipPath = path.join(releaseDir, zipName);
    fs.writeFileSync(zipPath, zipBuffer);

    const artifact = buildArtifact(item, zipName, zipBuffer);
    artifacts.push(artifact);
    checksumLines.push(`${artifact.sha256}  ${zipName}`);
    console.log(
      `Packaged ${zipName} (${(zipBuffer.length / 1024).toFixed(1)} KiB, ${artifact.size} bytes, sha256=${artifact.sha256.slice(0, 12)}...)`,
    );
  }

  fs.writeFileSync(path.join(releaseDir, "SHA256SUMS.txt"), `${checksumLines.join("\n")}\n`, "utf8");
  console.log(`Wrote checksums: ${path.join(releaseDir, "SHA256SUMS.txt")}`);

  const manifest = buildManifest(pkg, version, tag, artifacts);
  fs.writeFileSync(path.join(releaseDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Wrote manifest: ${path.join(releaseDir, "manifest.json")} (${artifacts.length} artifacts)`);
}

main();

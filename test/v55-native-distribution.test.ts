import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { decodeZipArchive, inspectVersionStatus, MemloomEngine } from "../src/index.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

describe("Memloom v5.5: Scoped npm, Root Native Plugin Manifests & GitHub Release Bundles", () => {
  it("validates all 7 root-level native plugin manifests and scoped @hongmaple0820/memloom wiring", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
      name: string;
      version: string;
      publishConfig?: { access?: string };
    };
    assert.equal(pkg.name, "@hongmaple0820/memloom");
    assert.equal(pkg.publishConfig?.access, "public");

    const manifests = [
      ".claude-plugin/marketplace.json",
      ".claude-plugin/plugin.json",
      ".mcp.json",
      "hooks/hooks.json",
      ".codex-plugin/plugin.json",
      ".zcode-plugin/plugin.json",
      ".codebuddy-plugin/plugin.json",
    ];

    for (const rel of manifests) {
      const fullPath = path.join(ROOT_DIR, rel);
      assert.ok(fs.existsSync(fullPath), `Missing root manifest: ${rel}`);
      const raw = fs.readFileSync(fullPath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.version === "string") {
        assert.equal(parsed.version, pkg.version, `Version mismatch in ${rel}`);
      }
      if (rel === ".mcp.json" || rel === "hooks/hooks.json" || rel === ".zcode-plugin/plugin.json") {
        assert.ok(raw.includes("@hongmaple0820/memloom"), `Expected scoped npm entry in ${rel}`);
      }
    }

    assert.ok(fs.existsSync(path.join(ROOT_DIR, ".github", "workflows", "release.yml")));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "scripts", "install.ps1")));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "scripts", "install.sh")));
  });

  it("queries scoped npm registry first and falls back to GitHub Releases tag when npm returns 404", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v55-version-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(home, { recursive: true });
      const engine = new MemloomEngine(vault);

      const requestedUrls: string[] = [];
      const fallbackFetch = (async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("registry.npmjs.org")) {
          return new Response("Not Found", { status: 404 });
        }
        if (url.includes("api.github.com/repos/hongmaple0820/memloom/releases/latest")) {
          return new Response(JSON.stringify({ tag_name: "v99.2.0" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("Unexpected URL", { status: 500 });
      }) as typeof fetch;

      const rep = await inspectVersionStatus(engine, {
        checkRemote: true,
        homeDir: home,
        fetcher: fallbackFetch,
      });

      assert.equal(rep.offline, false);
      assert.equal(rep.remoteLatest, "99.2.0");
      assert.equal(rep.updateAvailable, true);
      assert.ok(requestedUrls[0]?.includes("@hongmaple0820%2Fmemloom"));
      assert.ok(requestedUrls.some((u) => u.includes("api.github.com/repos/hongmaple0820/memloom/releases/latest")));
      assert.ok(rep.commands.npmUpdate.includes("@hongmaple0820/memloom"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("packages all 8 self-contained platform release zips with valid SHA256SUMS.txt and expected entries", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
    const tag = `v${pkg.version}`;

    const pack = spawnSync(process.execPath, [path.join(ROOT_DIR, "scripts", "package-release.mjs")], {
      cwd: ROOT_DIR,
      encoding: "utf8",
    });
    assert.equal(pack.status, 0, pack.stderr || pack.stdout);

    const releaseDir = path.join(ROOT_DIR, "dist", "release");
    const sumsPath = path.join(releaseDir, "SHA256SUMS.txt");
    assert.ok(fs.existsSync(sumsPath), "Missing dist/release/SHA256SUMS.txt");
    const sumsLines = fs.readFileSync(sumsPath, "utf8").trim().split(/\r?\n/);

    const expectedArchives: Array<{ file: string; requiredEntry: string }> = [
      { file: `memloom-antigravity-${tag}.zip`, requiredEntry: "plugin.json" },
      { file: `memloom-zcode-${tag}.zip`, requiredEntry: ".zcode-plugin/plugin.json" },
      { file: `memloom-dsh-${tag}.zip`, requiredEntry: "cordis.patch.yml" },
      { file: `memloom-claude-code-${tag}.zip`, requiredEntry: ".claude-plugin/plugin.json" },
      { file: `memloom-codex-${tag}.zip`, requiredEntry: ".codex-plugin/plugin.json" },
      { file: `memloom-codebuddy-${tag}.zip`, requiredEntry: ".codebuddy-plugin/plugin.json" },
      { file: `memloom-opencode-${tag}.zip`, requiredEntry: "index.mjs" },
      { file: `memloom-magpie-${tag}.zip`, requiredEntry: "page/index.html" },
    ];

    assert.equal(sumsLines.length, expectedArchives.length);

    for (const item of expectedArchives) {
      const zipPath = path.join(releaseDir, item.file);
      assert.ok(fs.existsSync(zipPath), `Missing release zip: ${item.file}`);
      const buf = fs.readFileSync(zipPath);
      const actualHash = crypto.createHash("sha256").update(buf).digest("hex");
      const matchingLine = sumsLines.find((line) => line.endsWith(`  ${item.file}`));
      assert.ok(matchingLine, `Missing checksum entry for ${item.file}`);
      assert.equal(matchingLine.split(/\s+/)[0], actualHash);

      const decoded = decodeZipArchive(buf);
      assert.ok(decoded[item.requiredEntry], `Expected entry '${item.requiredEntry}' inside ${item.file}`);
    }
  });
});

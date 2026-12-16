import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  decodeZipArchive,
  inspectVersionStatus,
  installAllDetectedPlugins,
  installPlatformPlugin,
  MemloomEngine,
} from "../src/index.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

describe("Memloom v5.5: Scoped npm, Root Native Plugin Manifests & GitHub Release Bundles", () => {
  it("validates all 7 root-level native plugin manifests and scoped @hongmaple0820/memloom wiring", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
      name: string;
      version: string;
      publishConfig?: { access?: string };
      scripts?: Record<string, string>;
    };
    assert.equal(pkg.name, "@hongmaple0820/memloom");
    assert.equal(pkg.publishConfig?.access, "public");
    assert.ok(pkg.scripts?.prepare?.includes("prepare-dist.mjs"));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "scripts", "prepare-dist.mjs")));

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
      if (rel === ".claude-plugin/plugin.json") {
        assert.equal(parsed.license, "SEE LICENSE IN LICENSE");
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

  it("packages all 9 self-contained platform release zips with valid SHA256SUMS.txt and expected entries", () => {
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
      { file: `memloom-orca-${tag}.zip`, requiredEntry: "orca-plugin.json" },
    ];

    assert.equal(sumsLines.length, expectedArchives.length);

    const manifestPath = path.join(releaseDir, "manifest.json");
    assert.ok(fs.existsSync(manifestPath), "Missing dist/release/manifest.json");
    const manifestRaw = fs.readFileSync(manifestPath, "utf8");
    const manifest = JSON.parse(manifestRaw) as {
      schemaVersion: number;
      package: string;
      version: string;
      tag: string;
      generatedBy?: string;
      checksumsFile?: string;
      artifacts?: Array<{ platform?: string; fileName?: string; size?: number; sha256?: string }>;
    };
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.package, "@hongmaple0820/memloom");
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.tag, tag);
    assert.equal(manifest.checksumsFile, "SHA256SUMS.txt");
    assert.ok(!/generatedAt|timestamp/i.test(manifestRaw), "manifest.json must stay deterministic (no timestamps)");
    assert.equal(manifest.artifacts?.length, expectedArchives.length);

    for (const item of expectedArchives) {
      const zipPath = path.join(releaseDir, item.file);
      assert.ok(fs.existsSync(zipPath), `Missing release zip: ${item.file}`);
      const buf = fs.readFileSync(zipPath);
      const actualHash = crypto.createHash("sha256").update(buf).digest("hex");
      const matchingLine = sumsLines.find((line) => line.endsWith(`  ${item.file}`));
      assert.ok(matchingLine, `Missing checksum entry for ${item.file}`);
      assert.equal(matchingLine.split(/\s+/)[0], actualHash);

      const artifact: { platform?: string; fileName?: string; size?: number; sha256?: string } | undefined =
        manifest.artifacts?.find((entry) => entry.fileName === item.file);
      assert.ok(artifact, `Missing manifest artifact entry for ${item.file}`);
      assert.equal(artifact.size, buf.length, `Size mismatch in manifest for ${item.file}`);
      assert.equal(artifact.sha256, actualHash, `SHA-256 mismatch in manifest for ${item.file}`);
      assert.equal(
        artifact.platform,
        item.file.replace(/^memloom-/, "").replace(new RegExp(`-${tag}\\.zip$`), ""),
        `Platform mismatch in manifest for ${item.file}`,
      );

      const decoded = decodeZipArchive(buf);
      assert.ok(decoded[item.requiredEntry], `Expected entry '${item.requiredEntry}' inside ${item.file}`);
      assert.ok(decoded["LICENSE"], `Expected LICENSE inside ${item.file}`);
    }
  });

  it("installs plugins offline from release ZIPs via installPlatformPlugin, installAllDetectedPlugins and install.ps1", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
    const tag = `v${pkg.version}`;
    const releaseDir = path.join(ROOT_DIR, "dist", "release");
    const zcodeZip = path.join(releaseDir, `memloom-zcode-${tag}.zip`);
    assert.ok(fs.existsSync(zcodeZip), `Missing ${zcodeZip}`);

    const tmp1 = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v55-zip-"));
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v55-all-"));
    const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v55-ps1-"));
    try {
      // 1. Single-platform install from --from-zip
      const res1 = installPlatformPlugin("zcode", {
        fromZip: zcodeZip,
        homeDir: tmp1,
        connectAgent: false,
      });
      assert.equal(res1.installed, true);
      assert.ok(fs.existsSync(path.join(res1.pluginDir, ".zcode-plugin", "plugin.json")));
      const marker1 = JSON.parse(
        fs.readFileSync(path.join(res1.pluginDir, ".memloom-install.json"), "utf8"),
      ) as { installer?: string; platform?: string };
      assert.equal(marker1.platform, "zcode");
      assert.equal(marker1.installer, "offline-zip");

      // 2. Auto-detect + offlineDir install across detected hosts
      fs.mkdirSync(path.join(tmp2, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(tmp2, ".codex"), { recursive: true });
      const resAll = installAllDetectedPlugins({
        homeDir: tmp2,
        connectAgent: false,
        offlineDir: releaseDir,
      });
      assert.deepEqual(
        resAll.map((r) => r.platform).sort(),
        ["codex", "zcode"],
      );
      for (const r of resAll) {
        const m = JSON.parse(fs.readFileSync(path.join(r.pluginDir, ".memloom-install.json"), "utf8")) as {
          installer?: string;
        };
        assert.equal(m.installer, "offline-zip");
      }

      // 3. Windows PowerShell offline installer test with isolated -HomeDir
      if (process.platform === "win32") {
        const ps = spawnSync(
          "powershell",
          [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            path.join(ROOT_DIR, "scripts", "install.ps1"),
            "-Platform",
            "zcode",
            "-OfflineDir",
            releaseDir,
            "-HomeDir",
            tmp3,
          ],
          { cwd: ROOT_DIR, encoding: "utf8" },
        );
        assert.equal(ps.status, 0, ps.stderr || ps.stdout);
        const psInstallDir = path.join(tmp3, ".zcode", "plugins", "memloom");
        assert.ok(fs.existsSync(path.join(psInstallDir, ".zcode-plugin", "plugin.json")));
        const psMarker = JSON.parse(
          fs.readFileSync(path.join(psInstallDir, ".memloom-install.json"), "utf8"),
        ) as { installer?: string; platform?: string };
        assert.equal(psMarker.platform, "zcode");
        assert.equal(psMarker.installer, "github-offline-zip");
      }
    } finally {
      fs.rmSync(tmp1, { recursive: true, force: true });
      fs.rmSync(tmp2, { recursive: true, force: true });
      fs.rmSync(tmp3, { recursive: true, force: true });
    }
  });

  it("exposes root-package dual-compat declarations for DSH, Magpie, and OpenCode alongside independent subpackages", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
      name: string;
      main?: string;
      exports?: Record<string, string>;
      dsh?: { bundle?: { patch?: string }; client?: { inject?: string[]; platform?: string } };
      magpie?: { page?: { file?: string; icon?: string }; hooks?: string };
      engines?: Record<string, string>;
    };
    assert.equal(pkg.main, "./dist/index.js");
    assert.equal(pkg.exports?.["."], "./dist/index.js");
    assert.equal(pkg.exports?.["./dsh"], "./dist/dsh-plugin/lib/index.js");
    assert.equal(pkg.exports?.["./client"], "./dist/dsh-root/client.js");
    assert.equal(pkg.exports?.["./opencode"], "./dist/opencode-plugin/index.mjs");
    assert.equal(pkg.dsh?.bundle?.patch, "./dist/dsh-root/cordis.patch.yml");
    assert.equal(pkg.dsh?.client?.platform, "web");
    assert.equal(pkg.magpie?.page?.file, "dist/magpie-plugin/page/index.html");
    assert.equal(pkg.magpie?.hooks, "./dist/magpie-plugin/memloom.hooks.mjs");
    assert.equal(pkg.engines?.dsh, undefined, "Root package must not lock engines.dsh to avoid cross-host conflicts");
    assert.equal(pkg.engines?.magpie, undefined, "Root package must not lock engines.magpie to avoid cross-host conflicts");

    const rootPatch = fs.readFileSync(path.join(ROOT_DIR, "dist", "dsh-root", "cordis.patch.yml"), "utf8");
    assert.ok(rootPatch.includes("@hongmaple0820/memloom/dsh"));
    const rootClient = fs.readFileSync(path.join(ROOT_DIR, "dist", "dsh-root", "client.js"), "utf8");
    assert.ok(rootClient.includes("window.__ModuleLoader__.load("));
    assert.ok(rootClient.includes('"@hongmaple0820/memloom"'));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "dist", "magpie-plugin", "page", "index.html")));
    assert.ok(fs.existsSync(path.join(ROOT_DIR, "dist", "magpie-plugin", "memloom.hooks.mjs")));
  });
});

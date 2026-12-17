import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  downloadVerifiedReleaseAsset,
  encodeZipArchive,
  inspectVersionStatus,
  installPlatformPlugin,
  installPlatformPluginAsync,
  MemloomEngine,
  resolveVersionFromDirectory,
  syncAndUpgradeAll,
} from "../src/index.js";
import { MESSAGES } from "../ui/i18n.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

function collectBundleFiles(dirPath: string, baseDir = dirPath, acc: Record<string, Buffer> = {}): Record<string, Buffer> {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const abs = path.join(dirPath, entry.name);
    const rel = path.relative(baseDir, abs).replace(/\\/g, "/");
    if (entry.isDirectory()) collectBundleFiles(abs, baseDir, acc);
    else if (entry.isFile()) acc[rel] = fs.readFileSync(abs);
  }
  return acc;
}

async function callMcpStdio(
  scriptPath: string,
  vaultHome: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, "--home", vaultHome, "--agent", "claude-code"], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, MEMLOOM_NO_STUDIO: "1" },
    });

    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(new Error(`MCP stdio timeout. stderr=${stderrBuf}`));
      }
    }, 20000);

    const finish = (err: Error | null, res?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      if (err) reject(err);
      else resolve(res ?? {});
    };

    child.stderr.on("data", (d) => {
      stderrBuf += d.toString("utf8");
    });

    child.stdout.on("data", (chunk) => {
      stdoutBuf += chunk.toString("utf8");
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as { id?: number; result?: Record<string, unknown>; error?: unknown };
          if (msg.id === 1) {
            child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
            child.stdin.write(
              JSON.stringify({
                jsonrpc: "2.0",
                id: 2,
                method: "tools/call",
                params: { name: toolName, arguments: args },
              }) + "\n",
            );
          } else if (msg.id === 2) {
            if (msg.error) finish(new Error(`MCP error: ${JSON.stringify(msg.error)}`));
            else finish(null, msg.result ?? {});
          }
        } catch {
          // Ignore non-JSON lines if any
        }
      }
    });

    child.on("error", (err) => finish(err));
    child.on("exit", (code) => {
      if (!settled) finish(new Error(`MCP process exited early (${code}): ${stderrBuf}`));
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "claude-code", version: "2.1.0" },
        },
      }) + "\n",
    );
  });
}

describe("Memloom v6.3: Build-Time Version Injection & Verified Remote Self-Healing", () => {
  it("resolves version across all host plugin layouts (DSH, Magpie, OpenCode, Orca, ZCode, Claude, CodeBuddy, install marker)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v63-dirs-"));
    try {
      const cases: Array<{ relFile: string; startSub: string; content: Record<string, unknown>; expected: string }> = [
        {
          relFile: "dsh/package.json",
          startSub: "dsh/lib",
          content: { name: "@hongmaple0820/dsh-memloom", version: "5.1.1" },
          expected: "5.1.1",
        },
        {
          relFile: "magpie/package.json",
          startSub: "magpie/page",
          content: { name: "@hongmaple0820/magpie-memloom", version: "5.1.2" },
          expected: "5.1.2",
        },
        {
          relFile: "opencode/package.json",
          startSub: "opencode/bin",
          content: { name: "@hongmaple0820/opencode-memloom", version: "5.1.3" },
          expected: "5.1.3",
        },
        {
          relFile: "orca/orca-plugin.json",
          startSub: "orca/worker",
          content: { id: "memloom", version: "5.1.4" },
          expected: "5.1.4",
        },
        {
          relFile: "zcode/.zcode-plugin/plugin.json",
          startSub: "zcode/bin",
          content: { name: "memloom", version: "5.1.5" },
          expected: "5.1.5",
        },
        {
          relFile: "claude/.claude-plugin/plugin.json",
          startSub: "claude/bin",
          content: { name: "memloom", version: "5.1.6" },
          expected: "5.1.6",
        },
        {
          relFile: "codebuddy/.codebuddy-plugin/plugin.json",
          startSub: "codebuddy/bin",
          content: { name: "memloom", version: "5.1.7" },
          expected: "5.1.7",
        },
        {
          relFile: "marker/.memloom-install.json",
          startSub: "marker/bin",
          content: { platform: "antigravity", version: "5.1.8" },
          expected: "5.1.8",
        },
      ];

      for (const c of cases) {
        const filePath = path.join(tmp, c.relFile);
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(c.content), "utf8");
        const startDir = path.join(tmp, c.startSub);
        fs.mkdirSync(startDir, { recursive: true });
        assert.equal(resolveVersionFromDirectory(startDir), c.expected, `failed for ${c.relFile}`);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("reports real build-time version (not 5.0.0) from an isolated copied memloom-mcp.mjs over stdio MCP", async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
    const bundledMcp = path.join(ROOT_DIR, "dist", "plugin-bundle", "bin", "memloom-mcp.mjs");
    assert.ok(fs.existsSync(bundledMcp), "dist/plugin-bundle/bin/memloom-mcp.mjs must exist");

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v63-standalone-"));
    try {
      const vaultHome = path.join(tmp, ".mnemon");
      const binDir = path.join(vaultHome, "bin");
      fs.mkdirSync(binDir, { recursive: true });
      const isolatedMcp = path.join(binDir, "memloom-mcp.mjs");
      fs.copyFileSync(bundledMcp, isolatedMcp);

      const res = await callMcpStdio(isolatedMcp, vaultHome, "memloom_app_version_action", { op: "status" });
      const report = (res.structuredContent as { report?: { currentVersion?: string; installMode?: string } })?.report;
      assert.equal(report?.currentVersion, pkg.version, "isolated shared MCP must report build version, never 5.0.0");
      assert.equal(report?.installMode, "plugin-bundle");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("enforces fail-closed SHA-256 and size checks in downloadVerifiedReleaseAsset and falls back to SHA256SUMS.txt", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v63-verify-"));
    try {
      const zipBuf = encodeZipArchive({ "hello.txt": Buffer.from("memloom-release-test") });
      const zipHash = crypto.createHash("sha256").update(zipBuf).digest("hex");
      const fileName = "memloom-zcode-v99.0.0.zip";

      const okFetch = (async () => new Response(new Uint8Array(zipBuf), { status: 200 })) as unknown as typeof fetch;

      // 1. Valid manifest passes
      const verified = await downloadVerifiedReleaseAsset({
        version: "99.0.0",
        assetPrefix: "memloom-zcode",
        destDir: path.join(tmp, "ok"),
        manifest: {
          version: "99.0.0",
          tag: "v99.0.0",
          artifacts: [{ platform: "zcode", fileName, size: zipBuf.length, sha256: zipHash }],
        },
        fetcher: okFetch,
      });
      assert.equal(verified.verifiedBy, "manifest");
      assert.equal(verified.sha256, zipHash);
      assert.ok(fs.existsSync(verified.zipPath));

      // 2. Tampered content fails
      await assert.rejects(
        downloadVerifiedReleaseAsset({
          version: "99.0.0",
          assetPrefix: "memloom-zcode",
          destDir: path.join(tmp, "bad-hash"),
          manifest: {
            version: "99.0.0",
            tag: "v99.0.0",
            artifacts: [{ platform: "zcode", fileName, size: zipBuf.length, sha256: "0".repeat(64) }],
          },
          fetcher: okFetch,
        }),
        /SHA-256 mismatch/,
      );

      // 3. Size mismatch fails
      await assert.rejects(
        downloadVerifiedReleaseAsset({
          version: "99.0.0",
          assetPrefix: "memloom-zcode",
          destDir: path.join(tmp, "bad-size"),
          manifest: {
            version: "99.0.0",
            tag: "v99.0.0",
            artifacts: [{ platform: "zcode", fileName, size: zipBuf.length + 10, sha256: zipHash }],
          },
          fetcher: okFetch,
        }),
        /size mismatch/,
      );

      // 4. Unlisted asset fails closed
      await assert.rejects(
        downloadVerifiedReleaseAsset({
          version: "99.0.0",
          assetPrefix: "memloom-zcode",
          destDir: path.join(tmp, "unlisted"),
          manifest: { version: "99.0.0", tag: "v99.0.0", artifacts: [] },
          fetcher: okFetch,
        }),
        /integrity metadata missing/i,
      );

      // 5. Fallback to SHA256SUMS.txt succeeds
      const sumsVerified = await downloadVerifiedReleaseAsset({
        version: "99.0.0",
        assetPrefix: "memloom-zcode",
        destDir: path.join(tmp, "sums"),
        checksums: new Map([[fileName, zipHash]]),
        fetcher: okFetch,
      });
      assert.equal(sumsVerified.verifiedBy, "sha256sums");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("upgrades shared runtime and installed plugins via syncAndUpgradeAll and installPlatformPluginAsync with staged restart status", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v63-upgrade-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
      fs.mkdirSync(path.join(home, ".orca"), { recursive: true });
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });

      const engine = new MemloomEngine(vault);
      installPlatformPlugin("antigravity", { homeDir: home, vaultHome: vault });
      installPlatformPlugin("claude-code", { homeDir: home, vaultHome: vault });
      installPlatformPlugin("orca", { homeDir: home, vaultHome: vault });

      // Build mock v99.0.0 ZIP payloads from real dist bundles
      const agyFiles = collectBundleFiles(path.join(ROOT_DIR, "dist", "plugin-bundle"));
      const agyPluginJson = JSON.parse(agyFiles["plugin.json"]!.toString("utf8")) as Record<string, unknown>;
      agyPluginJson.version = "99.0.0";
      agyFiles["plugin.json"] = Buffer.from(JSON.stringify(agyPluginJson, null, 2));
      agyFiles["ui/workbench.html"] = Buffer.from("<html><body>v99.0.0-workbench</body></html>");
      const agyZip = encodeZipArchive(agyFiles);

      const claudeFiles = collectBundleFiles(path.join(ROOT_DIR, "dist", "claude-plugin"));
      const claudeManifest = JSON.parse(claudeFiles[".claude-plugin/plugin.json"]!.toString("utf8")) as Record<string, unknown>;
      claudeManifest.version = "99.0.0";
      claudeFiles[".claude-plugin/plugin.json"] = Buffer.from(JSON.stringify(claudeManifest, null, 2));
      const claudeZip = encodeZipArchive(claudeFiles);

      const orcaFiles = collectBundleFiles(path.join(ROOT_DIR, "dist", "orca-plugin"));
      const orcaManifest = JSON.parse(orcaFiles["orca-plugin.json"]!.toString("utf8")) as Record<string, unknown>;
      orcaManifest.version = "99.0.0";
      orcaFiles["orca-plugin.json"] = Buffer.from(JSON.stringify(orcaManifest, null, 2));
      const orcaZip = encodeZipArchive(orcaFiles);

      const zcodeFiles = collectBundleFiles(path.join(ROOT_DIR, "dist", "zcode-plugin"));
      const zcodeManifest = JSON.parse(zcodeFiles[".zcode-plugin/plugin.json"]!.toString("utf8")) as Record<string, unknown>;
      zcodeManifest.version = "99.0.0";
      zcodeFiles[".zcode-plugin/plugin.json"] = Buffer.from(JSON.stringify(zcodeManifest, null, 2));
      const zcodeZip = encodeZipArchive(zcodeFiles);

      const assets = new Map<string, Buffer>([
        ["memloom-antigravity-v99.0.0.zip", agyZip],
        ["memloom-claude-code-v99.0.0.zip", claudeZip],
        ["memloom-orca-v99.0.0.zip", orcaZip],
        ["memloom-zcode-v99.0.0.zip", zcodeZip],
      ]);
      const manifest = {
        schemaVersion: 1,
        version: "99.0.0",
        tag: "v99.0.0",
        artifacts: [...assets.entries()].map(([fileName, buf]) => ({
          platform: fileName.replace(/^memloom-/, "").replace(/-v99\.0\.0\.zip$/, ""),
          fileName,
          size: buf.length,
          sha256: crypto.createHash("sha256").update(buf).digest("hex"),
        })),
      };

      const mockFetch = (async (input: string | URL) => {
        const url = String(input);
        if (url.includes("registry.npmjs.org")) {
          return new Response(JSON.stringify({ version: "99.0.0" }), { status: 200 });
        }
        if (url.endsWith("/manifest.json")) {
          return new Response(JSON.stringify(manifest), { status: 200 });
        }
        for (const [name, buf] of assets.entries()) {
          if (url.endsWith(`/${name}`)) {
            return new Response(new Uint8Array(buf), { status: 200 });
          }
        }
        return new Response("not found", { status: 404 });
      }) as typeof fetch;

      const upg = await syncAndUpgradeAll(engine, {
        homeDir: home,
        checkRemote: true,
        fetcher: mockFetch,
      });
      assert.equal(upg.mode, "remote-upgrade");
      assert.equal(upg.upgradedTo, "99.0.0");
      assert.equal(upg.restartRequired, true);
      assert.equal(upg.syncErrors.length, 0, upg.syncErrors.join("; "));
      assert.ok(upg.updatedPlugins.includes("antigravity"));
      assert.ok(upg.updatedPlugins.includes("claude-code"));
      assert.ok(upg.updatedPlugins.includes("orca"));

      assert.ok(fs.readFileSync(path.join(vault, "ui", "workbench.html"), "utf8").includes("v99.0.0-workbench"));
      const runtimeMarker = JSON.parse(
        fs.readFileSync(path.join(vault, "bin", ".memloom-runtime.json"), "utf8"),
      ) as { version?: string };
      assert.equal(runtimeMarker.version, "99.0.0");

      const agyCfg = JSON.parse(
        fs.readFileSync(path.join(home, ".gemini", "config", "plugins", "memloom", "mcp_config.json"), "utf8"),
      ) as { mcpServers?: { memloom?: { args?: string[]; env?: Record<string, string> } } };
      assert.deepEqual(agyCfg.mcpServers?.memloom?.args, ["${PLUGIN_ROOT}/bin/memloom-mcp.mjs", "--agent", "antigravity"]);
      assert.equal(agyCfg.mcpServers?.memloom?.env?.MEMLOOM_SOURCE_AGENT, "antigravity");

      const orcaCfg = JSON.parse(
        fs.readFileSync(path.join(home, ".orca", "plugins", "memloom", "orca-plugin.json"), "utf8"),
      ) as {
        version?: string;
        contributes?: { mcpServers?: Array<{ name?: string; args?: string[]; env?: Record<string, string> }> };
      };
      assert.equal(orcaCfg.version, "99.0.0");
      const orcaMcp = orcaCfg.contributes?.mcpServers?.find((s) => s.name === "memloom");
      assert.ok(orcaMcp?.args?.includes("--agent") && orcaMcp?.args?.includes("orca"));
      assert.equal(orcaMcp?.env?.MEMLOOM_SOURCE_AGENT, "orca");

      // Inspect status should expose stagedVersion & restartRequiredToApply
      const repAfter = await inspectVersionStatus(engine, { checkRemote: true, homeDir: home, fetcher: mockFetch });
      assert.equal(repAfter.stagedVersion, "99.0.0");
      assert.equal(repAfter.restartRequiredToApply, true);
      assert.equal(repAfter.restartRecommended, true);

      // Online install of a new plugin (ZCode) with forceRemote
      const zcRes = await installPlatformPluginAsync("zcode", {
        homeDir: home,
        vaultHome: vault,
        remoteVersion: "99.0.0",
        forceRemote: true,
        fetcher: mockFetch,
      });
      assert.equal(zcRes.installed, true);
      assert.equal(zcRes.version, "99.0.0");

      // Offline graceful error reporting when remote assets are unavailable
      const offlineFetch = (async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
      const offRes = await syncAndUpgradeAll(engine, {
        homeDir: home,
        targetVersion: "99.5.0",
        fetcher: offlineFetch,
      });
      assert.equal(offRes.restartRequired, false);
      assert.ok(offRes.syncErrors.some((e) => e.includes("v99.5.0")));

      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps new VersionDialog i18n keys aligned across zh-CN/en and bundled in dist/ui/workbench.html", () => {
    const zhKeys = Object.keys(MESSAGES["zh-CN"]).sort();
    const enKeys = Object.keys(MESSAGES.en).sort();
    assert.deepEqual(zhKeys, enKeys);

    const html = fs.readFileSync(path.join(ROOT_DIR, "dist", "ui", "workbench.html"), "utf8");
    for (const key of ["verHeroUpdateSub", "verHeroStagedTitle", "verHeroStagedSub", "verPluginOnlineReady", "toastUpgradedRestart"]) {
      assert.ok(key in MESSAGES["zh-CN"], `missing zh-CN key ${key}`);
      assert.ok(html.includes(key), `built UI workbench.html missing ${key}`);
    }
  });
});

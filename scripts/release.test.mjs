import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  computeNextVersion,
  DEFAULT_REGISTRY,
  inspectMemloomTarball,
  inspectPlatformTarball,
  parseArgs,
  parseWindowsProxyServer,
  PLATFORM_NPM_PACKAGES,
  readRepoVersions,
  runRelease,
  syncRepoVersions,
  validateVersionSync,
} from "./release.mjs";

test("parseArgs handles release modes, aliases, semver bumps, and rejects invalid flags", () => {
  const def = parseArgs([]);
  assert.equal(def.mode, "split");
  assert.equal(def.testScope, "core");
  assert.equal(def.registry, DEFAULT_REGISTRY);
  assert.equal(def.directGh, false);
  assert.equal(def.retag, false);

  assert.equal(parseArgs(["--mode=ci"]).mode, "split");
  assert.equal(parseArgs(["--mode", "local"]).mode, "npm-only");
  assert.equal(parseArgs(["--mode=github"]).mode, "github");
  assert.equal(parseArgs(["--mode", "github-only"]).mode, "github");
  assert.equal(parseArgs(["--mode", "pack"]).mode, "pack");
  assert.equal(parseArgs(["--mode=check"]).mode, "check");

  const custom = parseArgs([
    "--mode=npm-only",
    "--version",
    "v5.0.1",
    "--test-scope=full",
    "--dry-run",
    "--direct-gh",
    "--retag",
    "--wait-ci",
    "--keep-dist",
    "--otp=654321",
  ]);
  assert.equal(custom.mode, "npm-only");
  assert.equal(custom.version, "5.0.1");
  assert.equal(custom.testScope, "full");
  assert.equal(custom.dryRun, true);
  assert.equal(custom.directGh, true);
  assert.equal(custom.retag, true);
  assert.equal(custom.waitCi, true);
  assert.equal(custom.keepDist, true);
  assert.equal(custom.otp, "654321");

  assert.equal(parseArgs(["--version", "patch"]).version, "patch");
  assert.equal(parseArgs(["--skip-tests"]).testScope, "none");
  assert.equal(parseArgs(["--proxy", "127.0.0.1:7897"]).proxy, "127.0.0.1:7897");
  assert.equal(parseArgs(["--proxy=http://127.0.0.1:7897"]).proxy, "http://127.0.0.1:7897");

  assert.throws(() => parseArgs(["--mode", "invalid"]));
  assert.throws(() => parseArgs(["--test-scope", "nope"]));
  assert.throws(() => parseArgs(["--version", "not-a-ver"]));
  assert.throws(() => parseArgs(["--unknown-flag"]));
});

test("computeNextVersion resolves patch, minor, major and explicit semver", () => {
  assert.equal(computeNextVersion("5.0.0", "patch"), "5.0.1");
  assert.equal(computeNextVersion("5.0.3", "minor"), "5.1.0");
  assert.equal(computeNextVersion("5.2.3", "major"), "6.0.0");
  assert.equal(computeNextVersion("5.0.0", "v5.4.0-rc.1"), "5.4.0-rc.1");
  assert.throws(() => computeNextVersion("bad", "patch"));
  assert.throws(() => computeNextVersion("5.0.0", "bad-spec"));
});

test("readRepoVersions, validateVersionSync, and syncRepoVersions update all 8 manifest locations", () => {
  const dir = mkdtempSync(join(tmpdir(), "memloom-rel-"));
  try {
    for (const sub of ["plugin", ".claude-plugin", ".zcode-plugin", ".codex-plugin", ".codebuddy-plugin", "docs"]) {
      mkdirSync(join(dir, sub), { recursive: true });
    }
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@hongmaple0820/memloom", version: "5.0.0" }));
    writeFileSync(join(dir, "plugin/plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.0" }));
    writeFileSync(join(dir, ".claude-plugin/plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.0" }));
    writeFileSync(
      join(dir, ".claude-plugin/marketplace.json"),
      JSON.stringify({ name: "memloom-marketplace", plugins: [{ name: "memloom", version: "4.9.0" }] }),
    );
    writeFileSync(join(dir, ".zcode-plugin/plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.0" }));
    writeFileSync(join(dir, ".codex-plugin/plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.0" }));
    writeFileSync(join(dir, ".codebuddy-plugin/plugin.json"), JSON.stringify({ name: "memloom", version: "5.0.0" }));
    writeFileSync(join(dir, "docs/site.js"), 'var VERSION_TAG = "v5.0.0";\n');

    const before = readRepoVersions(dir);
    const checkBefore = validateVersionSync(before);
    assert.equal(checkBefore.ok, false);
    assert.equal(checkBefore.mismatched.claudeMarket, "4.9.0");

    const after = syncRepoVersions("5.0.1", dir);
    const checkAfter = validateVersionSync(after);
    assert.equal(checkAfter.ok, true);
    assert.equal(after.root, "5.0.1");
    assert.equal(after.claudeMarket, "5.0.1");
    assert.equal(after.siteJs, "5.0.1");
    assert.match(readFileSync(join(dir, "docs/site.js"), "utf8"), /VERSION_TAG\s*=\s*"v5\.0\.1"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("inspectMemloomTarball validates required entries and blocks forbidden release artifacts", () => {
  const validEntries = [
    "package/dist/cli.js",
    "package/dist/mcp/server.js",
    "package/dist/hooks/antigravity.js",
    "package/dist/ui/workbench.html",
    "package/LICENSE",
    "package/THIRD-PARTY-NOTICES.md",
    "package/dist/plugin-bundle/plugin.json",
    "package/dist/zcode-plugin/.zcode-plugin/plugin.json",
    "package/dist/dsh-plugin/package.json",
    "package/dist/dsh-root/cordis.patch.yml",
    "package/dist/dsh-root/client.js",
    "package/dist/claude-plugin/.claude-plugin/plugin.json",
    "package/dist/codex-plugin/.codex-plugin/plugin.json",
    "package/dist/codebuddy-plugin/.codebuddy-plugin/plugin.json",
    "package/dist/opencode-plugin/package.json",
    "package/dist/magpie-plugin/package.json",
  ];
  assert.equal(inspectMemloomTarball(validEntries, 7 * 1024 * 1024).ok, true);

  const missingCli = inspectMemloomTarball(validEntries.slice(1), 7 * 1024 * 1024);
  assert.equal(missingCli.ok, false);
  assert.deepEqual(missingCli.missing, ["package/dist/cli.js"]);

  const leakedZip = inspectMemloomTarball([...validEntries, "package/dist/release/memloom-zcode-v5.0.0.zip"], 8 * 1024 * 1024);
  assert.equal(leakedZip.ok, false);
  assert.equal(leakedZip.forbidden.length, 1);
});

test("inspectPlatformTarball validates independent DSH, OpenCode, and Magpie npm packages", () => {
  assert.deepEqual(
    PLATFORM_NPM_PACKAGES.map((p) => p.name),
    ["@hongmaple0820/dsh-memloom", "@hongmaple0820/opencode-memloom", "@hongmaple0820/magpie-memloom"],
  );
  for (const spec of PLATFORM_NPM_PACKAGES) {
    assert.equal(inspectPlatformTarball(spec, spec.requiredEntries, 1024 * 1024).ok, true);
    const missingOne = inspectPlatformTarball(spec, spec.requiredEntries.slice(1), 1024 * 1024);
    assert.equal(missingOne.ok, false);
    assert.deepEqual(missingOne.missing, [spec.requiredEntries[0]]);
    const leakedEnv = inspectPlatformTarball(spec, [...spec.requiredEntries, "package/.env"], 1024 * 1024);
    assert.equal(leakedEnv.ok, false);
    assert.equal(leakedEnv.forbidden.length, 1);
  }
});

test("runRelease --help returns cleanly", async () => {
  const res = await runRelease(["--help"]);
  assert.equal(res.ok, true);
  assert.equal(res.help, true);
});

test("parseWindowsProxyServer normalizes plain, URL, and multi-scheme Windows proxy strings", () => {
  assert.deepEqual(parseWindowsProxyServer("127.0.0.1:7897"), {
    http: "http://127.0.0.1:7897",
    https: "http://127.0.0.1:7897",
  });
  assert.deepEqual(parseWindowsProxyServer("http://127.0.0.1:7897"), {
    http: "http://127.0.0.1:7897",
    https: "http://127.0.0.1:7897",
  });
  assert.deepEqual(parseWindowsProxyServer("http=127.0.0.1:7897;https=127.0.0.1:7898"), {
    http: "http://127.0.0.1:7897",
    https: "http://127.0.0.1:7898",
  });
  assert.deepEqual(parseWindowsProxyServer(""), { http: "", https: "" });
});

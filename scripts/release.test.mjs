import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  computeNextVersion,
  DEFAULT_REGISTRY,
  ensureNpmAuth,
  inspectMemloomTarball,
  inspectPlatformTarball,
  isAlreadyOnNpm,
  isTransientNpmNetworkError,
  parseArgs,
  parseWindowsProxyServer,
  PLATFORM_NPM_PACKAGES,
  publishTarball,
  readRepoVersions,
  resolveNetworkEnv,
  REQUIRED_RELEASE_ASSETS,
  runRelease,
  syncRepoVersions,
  validateVersionSync,
  verifyGithubReleaseAssets,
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

test("R12 defaults: split/github wait for CI, no-wait-ci is explicit emergency switch", () => {
  assert.equal(parseArgs([]).waitCi, true);
  assert.equal(parseArgs(["--mode", "github"]).waitCi, true);
  assert.equal(parseArgs(["--mode", "pack"]).waitCi, false);
  assert.equal(parseArgs(["--mode", "npm-only"]).waitCi, false);
  assert.equal(parseArgs(["--no-wait-ci"]).waitCi, false);
  assert.equal(parseArgs(["--skip-release-verify"]).skipReleaseVerify, true);
});

function releaseFetch({ names, sumsText, status = 200 }) {
  return async (url) => {
    if (url.includes("/releases/tags/")) {
      return { ok: status >= 200 && status < 300, status, json: async () => ({ assets: names.map((name) => ({ name, browser_download_url: `https://assets.test/${name}` })) }) };
    }
    return { ok: true, status: 200, text: async () => sumsText };
  };
}

test("verifyGithubReleaseAssets blocks missing assets, HTTP 404 and invalid SHA256SUMS", async () => {
  const version = "5.0.15";
  const names = REQUIRED_RELEASE_ASSETS.map((n) => n.replaceAll("{version}", version));
  const sumsText = names
    .filter((n) => n.endsWith(".zip"))
    .map((n, i) => `${"a".repeat(63)}${i}  ${n}`)
    .join("\n");

  const ok = await verifyGithubReleaseAssets({ version, fetchImpl: releaseFetch({ names, sumsText }) });
  assert.equal(ok.ok, true);
  assert.equal(ok.required, names.length);

  await assert.rejects(
    () => verifyGithubReleaseAssets({ version, fetchImpl: releaseFetch({ names: names.slice(0, -1), sumsText }) }),
    /缺少必需资产/,
  );
  await assert.rejects(
    () =>
      verifyGithubReleaseAssets({
        version,
        fetchImpl: releaseFetch({ names, sumsText, status: 404 }),
      }),
    /HTTP 404/,
  );
  await assert.rejects(
    () => verifyGithubReleaseAssets({ version, fetchImpl: releaseFetch({ names, sumsText: "bad-checksum\n" }) }),
    /SHA256SUMS\.txt 缺少合法摘要/,
  );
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
    "package/dist/plugin-bundle/README.md",
    "package/dist/plugin-bundle/README.zh-CN.md",
    "package/dist/zcode-plugin/README.md",
    "package/dist/claude-plugin/README.md",
    "package/dist/codex-plugin/README.md",
    "package/dist/codebuddy-plugin/README.md",
    "package/dist/dsh-plugin/README.md",
    "package/dist/opencode-plugin/README.md",
    "package/dist/magpie-plugin/README.md",
    "package/dist/orca-plugin/README.md",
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

test("isTransientNpmNetworkError matches transient network faults and ignores auth errors", () => {
  assert.equal(isTransientNpmNetworkError("npm error code ECONNRESET"), true);
  assert.equal(isTransientNpmNetworkError("reason: socket hang up"), true);
  assert.equal(isTransientNpmNetworkError("request failed with ETIMEDOUT"), true);
  assert.equal(
    isTransientNpmNetworkError("network request to https://registry.npmjs.org/@hongmaple0820%2fmagpie-memloom failed"),
    true,
  );
  assert.equal(isTransientNpmNetworkError(new Error("npm error code E401 Unauthorized")), false);
  assert.equal(isTransientNpmNetworkError("npm error code EOTP This operation requires a one-time password"), false);
  assert.equal(isTransientNpmNetworkError(""), false);
});

test("ensureNpmAuth and isAlreadyOnNpm propagate resolved proxy env cleanly", async () => {
  const netEnv = resolveNetworkEnv({}, "127.0.0.1:7897");
  assert.equal(netEnv.HTTPS_PROXY, "http://127.0.0.1:7897");
  assert.equal(netEnv.HTTP_PROXY, "http://127.0.0.1:7897");

  const calls = [];
  const user = ensureNpmAuth(DEFAULT_REGISTRY, netEnv, {
    runNpm: (args, opts) => {
      calls.push({ args, env: opts.env });
      return { status: 0, stdout: "hongmaple0820\n" };
    },
  });
  assert.equal(user, "hongmaple0820");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].env.HTTPS_PROXY, "http://127.0.0.1:7897");

  // When fetch fails due to proxy/network, isAlreadyOnNpm falls back to npm view with the same netEnv
  const fallbackCalls = [];
  const foundViaFallback = await isAlreadyOnNpm("@hongmaple0820/magpie-memloom", "5.0.9", DEFAULT_REGISTRY, netEnv, {
    fetcher: async () => {
      throw new Error("socket hang up");
    },
    runNpm: (args, opts) => {
      fallbackCalls.push({ args, env: opts.env });
      return { status: 0, stdout: "5.0.9\n" };
    },
  });
  assert.equal(foundViaFallback, true);
  assert.equal(fallbackCalls.length, 1);
  assert.equal(fallbackCalls[0].env.HTTPS_PROXY, "http://127.0.0.1:7897");
  assert.equal(fallbackCalls[0].args[0], "view");
});

test("publishTarball inherits proxy env, retries up to 3 times on transient network errors, and deduplicates idempotently", async () => {
  const netEnv = resolveNetworkEnv({}, "127.0.0.1:7897");
  const baseOpts = { registry: DEFAULT_REGISTRY, dryRun: false, retryDelayMs: 0 };

  // 1. Retries transient ECONNRESET / ETIMEDOUT / socket hang up up to 3 times and succeeds on retry #3 (4th attempt)
  {
    let execCount = 0;
    let isLive = false;
    const seenProxies = [];
    const res = await publishTarball(
      "@hongmaple0820/magpie-memloom",
      "5.0.9",
      "hongmaple0820-magpie-memloom-5.0.9.tgz",
      baseOpts,
      netEnv,
      {
        isTTY: true,
        verifyDelayMs: 0,
        sleepFn: async () => {},
        checkPublished: async (_pkg, _ver, _reg, env) => {
          seenProxies.push(env.HTTPS_PROXY);
          return isLive;
        },
        execPublish: async (_args, env) => {
          seenProxies.push(env.HTTPS_PROXY);
          execCount += 1;
          if (execCount === 1) throw new Error("npm error code ECONNRESET\nsocket hang up");
          if (execCount === 2) throw new Error("npm error code ETIMEDOUT");
          if (execCount === 3) throw new Error("network request to https://registry.npmjs.org/ failed, reason: socket hang up");
          isLive = true;
          return { status: 0, output: "" };
        },
      },
    );
    assert.equal(res.published, true);
    assert.equal(res.attempts, 4);
    assert.equal(execCount, 4);
    assert.ok(seenProxies.every((p) => p === "http://127.0.0.1:7897"));
  }

  // 2. Exhausts 3 retries (4 total attempts) and throws when ECONNRESET persists
  {
    let execCount = 0;
    await assert.rejects(
      () =>
        publishTarball(
          "@hongmaple0820/magpie-memloom",
          "5.0.9",
          "hongmaple0820-magpie-memloom-5.0.9.tgz",
          baseOpts,
          netEnv,
          {
            isTTY: true,
            verifyDelayMs: 0,
            sleepFn: async () => {},
            checkPublished: async () => false,
            execPublish: async () => {
              execCount += 1;
              throw new Error("npm error code ECONNRESET");
            },
          },
        ),
      /ECONNRESET/,
    );
    assert.equal(execCount, 4);
  }

  // 3. Does NOT retry non-transient auth errors (stops after 1 attempt)
  {
    let execCount = 0;
    await assert.rejects(
      () =>
        publishTarball(
          "@hongmaple0820/magpie-memloom",
          "5.0.9",
          "hongmaple0820-magpie-memloom-5.0.9.tgz",
          baseOpts,
          netEnv,
          {
            isTTY: true,
            verifyDelayMs: 0,
            sleepFn: async () => {},
            checkPublished: async () => false,
            execPublish: async () => {
              execCount += 1;
              throw new Error("npm error code E401 Unauthorized");
            },
          },
        ),
      /E401/,
    );
    assert.equal(execCount, 1);
  }

  // 4. Idempotent recovery: socket drops after upload actually succeeded on npm -> no extra retry
  {
    let execCount = 0;
    let checkCount = 0;
    const res = await publishTarball(
      "@hongmaple0820/magpie-memloom",
      "5.0.9",
      "hongmaple0820-magpie-memloom-5.0.9.tgz",
      baseOpts,
      netEnv,
      {
        isTTY: true,
        verifyDelayMs: 0,
        sleepFn: async () => {},
        checkPublished: async () => {
          checkCount += 1;
          // Initial check: not published yet; post-failure idempotent check: already landed!
          return checkCount >= 2;
        },
        execPublish: async () => {
          execCount += 1;
          throw new Error("socket hang up");
        },
      },
    );
    assert.equal(res.published, true);
    assert.equal(res.recovered, true);
    assert.equal(res.attempts, 1);
    assert.equal(execCount, 1);
  }

  // 5. Idempotent skip before attempt 1 when version already exists
  {
    let execCount = 0;
    const res = await publishTarball(
      "@hongmaple0820/magpie-memloom",
      "5.0.9",
      "hongmaple0820-magpie-memloom-5.0.9.tgz",
      baseOpts,
      netEnv,
      {
        isTTY: true,
        checkPublished: async () => true,
        execPublish: async () => {
          execCount += 1;
        },
      },
    );
    assert.equal(res.published, false);
    assert.equal(res.skipped, true);
    assert.equal(execCount, 0);
  }
});

test("syncRepoVersions updates README and ROADMAP both on bump and when re-aligning drifted docs", () => {
  const dir = mkdtempSync(join(tmpdir(), "memloom-rel-sync-"));
  try {
    for (const rel of [
      "plugin",
      ".claude-plugin",
      ".zcode-plugin",
      ".codex-plugin",
      ".codebuddy-plugin",
      ".github",
      "docs",
    ]) {
      mkdirSync(join(dir, rel), { recursive: true });
    }
    for (const rel of [
      "package.json",
      "plugin/plugin.json",
      ".claude-plugin/plugin.json",
      ".zcode-plugin/plugin.json",
      ".codex-plugin/plugin.json",
      ".codebuddy-plugin/plugin.json",
    ]) {
      writeFileSync(join(dir, rel), JSON.stringify({ name: "memloom", version: "5.1.1" }, null, 2) + "\n", "utf8");
    }
    writeFileSync(
      join(dir, ".claude-plugin/marketplace.json"),
      JSON.stringify({ plugins: [{ name: "memloom", version: "5.1.1" }] }, null, 2) + "\n",
      "utf8",
    );
    writeFileSync(join(dir, "docs/site.js"), 'const VERSION_TAG = "v5.1.1";\n', "utf8");
    writeFileSync(join(dir, "docs/releases.js"), 'window.MEMLOOM_RELEASES = { current: "5.1.1", changelog: [{ version: "5.1.1" }] };\n', "utf8");
    writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 5.1.1 - 2026-12-25\n- prev\n", "utf8");
    writeFileSync(join(dir, "ROADMAP.md"), "# Roadmap\n\n> 最后更新：2026-12-25 · 当前版本：v5.1.1\n", "utf8");
    writeFileSync(join(dir, "README.md"), "# Memloom v5.1.1 (Studio v5.8)\n", "utf8");
    writeFileSync(join(dir, ".github/README.md"), "# Memloom v5.1.1 (Studio v5.8)\n", "utf8");

    // (a) Bump 5.1.1 -> 5.1.2 updates every version surface including READMEs & ROADMAP
    const bumped = syncRepoVersions("5.1.2", dir);
    assert.equal(validateVersionSync(bumped).ok, true, JSON.stringify(validateVersionSync(bumped)));
    assert.equal(bumped.readmeZh, "5.1.2");
    assert.equal(bumped.readmeEn, "5.1.2");
    assert.equal(bumped.roadmap, "5.1.2");

    // (b) Re-aligning when package.json is already 5.1.2 still fixes drifted READMEs & ROADMAP
    writeFileSync(join(dir, "ROADMAP.md"), "# Roadmap\n\n> 最后更新：2026-12-25 · 当前版本：v5.1.1\n", "utf8");
    writeFileSync(join(dir, "README.md"), "# Memloom v5.1.1 (Studio v5.8)\n", "utf8");
    writeFileSync(join(dir, ".github/README.md"), "# Memloom v5.1.1 (Studio v5.8)\n", "utf8");
    const realigned = syncRepoVersions("5.1.2", dir);
    assert.equal(validateVersionSync(realigned).ok, true, JSON.stringify(validateVersionSync(realigned)));
    assert.equal(realigned.readmeZh, "5.1.2");
    assert.equal(realigned.readmeEn, "5.1.2");
    assert.equal(realigned.roadmap, "5.1.2");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

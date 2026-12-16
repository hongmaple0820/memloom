import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

type ReleaseFixture = {
  dir: string;
  tag: string;
  version: string;
  zipName: string;
};

function ensureReleaseFixture(): ReleaseFixture {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
  const tag = `v${pkg.version}`;
  const zipName = `memloom-zcode-${tag}.zip`;
  const releaseDir = path.join(ROOT_DIR, "dist", "release");
  const required = [
    path.join(releaseDir, "SHA256SUMS.txt"),
    path.join(releaseDir, "manifest.json"),
    path.join(releaseDir, zipName),
  ];
  if (required.some((file) => !fs.existsSync(file))) {
    const pack = spawnSync(process.execPath, [path.join(ROOT_DIR, "scripts", "package-release.mjs")], {
      cwd: ROOT_DIR,
      encoding: "utf8",
    });
    assert.equal(pack.status, 0, pack.stderr || pack.stdout);
  }
  return { dir: releaseDir, tag, version: pkg.version, zipName };
}

function copyFixture(releaseDir: string, zipName: string, withManifest: boolean, withSums: boolean): string {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-manifest-"));
  const release = path.join(tmp, "release");
  fs.mkdirSync(release, { recursive: true });
  if (withSums) {
    fs.copyFileSync(path.join(releaseDir, "SHA256SUMS.txt"), path.join(release, "SHA256SUMS.txt"));
  }
  if (withManifest) {
    fs.copyFileSync(path.join(releaseDir, "manifest.json"), path.join(release, "manifest.json"));
  }
  fs.copyFileSync(path.join(releaseDir, zipName), path.join(release, zipName));
  fs.mkdirSync(path.join(tmp, "home"), { recursive: true });
  return tmp;
}

interface BashRuntime {
  bin: string;
  drivePrefix: "" | "/mnt" | "/cygdrive";
}

function detectBashRuntime(): BashRuntime | null {
  const candidates: string[] = [];
  if (process.platform === "win32") {
    if (process.env.GIT_BASH) candidates.push(process.env.GIT_BASH);
    const whereGit = spawnSync("where", ["git"], { encoding: "utf8" });
    if (whereGit.status === 0 && whereGit.stdout) {
      for (const line of whereGit.stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const gitRoot = path.resolve(path.dirname(trimmed), "..");
        candidates.push(path.join(gitRoot, "bin", "bash.exe"));
        candidates.push(path.join(gitRoot, "usr", "bin", "bash.exe"));
      }
    }
    candidates.push(
      "C:\\Program Files\\Git\\bin\\bash.exe",
      "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
      "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
      "bash",
    );
  } else {
    candidates.push("bash");
  }

  const seen = new Set<string>();
  for (const bin of candidates) {
    const key = process.platform === "win32" ? bin.toLowerCase() : bin;
    if (seen.has(key)) continue;
    seen.add(key);
    if (bin !== "bash" && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ["-c", "uname -s"], { encoding: "utf8" });
    if (probe.status !== 0) continue;
    const kernel = (probe.stdout || "").trim().toUpperCase();
    let drivePrefix: "" | "/mnt" | "/cygdrive" = "";
    if (process.platform === "win32") {
      if (kernel.includes("CYGWIN")) {
        drivePrefix = "/cygdrive";
      } else if (kernel.includes("LINUX")) {
        drivePrefix = "/mnt";
      } else {
        drivePrefix = "";
      }
    }
    return { bin, drivePrefix };
  }
  return null;
}

function toBashPath(value: string, runtime: BashRuntime): string {
  if (process.platform !== "win32") return value;
  const match = /^([A-Za-z]):[\\/](.*)$/.exec(value);
  if (match) return `${runtime.drivePrefix}/${match[1].toLowerCase()}/${match[2].replace(/\\/g, "/")}`;
  return value.replace(/\\/g, "/");
}

const bashRuntime = detectBashRuntime();
const hasBash = bashRuntime !== null;

function runInstallSh(args: string[], homeDir: string): { status: number | null; output: string } {
  assert.ok(bashRuntime, "Expected bash runtime");
  const normalizedArgs = args.map((arg) => (/^[A-Za-z]:[\\/]/.test(arg) ? toBashPath(arg, bashRuntime) : arg));
  const res = spawnSync(
    bashRuntime.bin,
    [
      toBashPath(path.join(ROOT_DIR, "scripts", "install.sh"), bashRuntime),
      ...normalizedArgs,
      "--home-dir",
      toBashPath(homeDir, bashRuntime),
      "--yes",
    ],
    {
      cwd: ROOT_DIR,
      encoding: "utf8",
    },
  );
  return { status: res.status, output: `${res.stdout || ""}${res.stderr || ""}` };
}

function runInstallPs(args: string[]): { status: number | null; output: string } {
  const res = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(ROOT_DIR, "scripts", "install.ps1"),
      ...args,
    ],
    { cwd: ROOT_DIR, encoding: "utf8" },
  );
  return { status: res.status, output: `${res.stdout || ""}${res.stderr || ""}` };
}

function expectHints(output: string): void {
  assert.ok(output.includes("Verification hints for "), "Expected copy-paste verification hints");
  assert.ok(output.includes("Get-FileHash -Algorithm SHA256"), "Expected PowerShell verification hint");
  assert.ok(output.includes("certutil -hashfile"), "Expected cmd verification hint");
  assert.ok(output.includes("sha256sum -c SHA256SUMS.txt"), "Expected sha256sum verification hint");
  assert.ok(output.includes("GPG / minisign signatures are on the roadmap"), "Expected signature roadmap hint");
}

describe("Memloom offline manifest verification", () => {
  it("install.sh verifies archives against manifest.json in --zip and --offline-dir modes", (t) => {
    if (!hasBash) {
      t.skip("bash is not available on this host");
      return;
    }
    const fixture = ensureReleaseFixture();
    const tmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      const zipResult = runInstallSh(
        ["zcode", "--zip", path.join(tmp, "release", fixture.zipName)],
        path.join(tmp, "home"),
      );
      assert.equal(zipResult.status, 0, zipResult.output);
      assert.ok(zipResult.output.includes(`Verified ${fixture.zipName} (`), "Expected manifest verification log line");
      assert.ok(zipResult.output.includes("against manifest.json"));
      assert.ok(zipResult.output.includes("Integrity  : manifest.json size+SHA-256 x1"));

      const dirResult = runInstallSh(
        ["zcode", "--offline-dir", path.join(tmp, "release")],
        path.join(tmp, "home", "second"),
      );
      assert.equal(dirResult.status, 0, dirResult.output);
      assert.ok(dirResult.output.includes("against manifest.json"));
      assert.ok(dirResult.output.includes("Integrity  : manifest.json size+SHA-256 x1"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("install.sh rejects size-mismatched, content-tampered and unlisted archives with verification hints", (t) => {
    if (!hasBash) {
      t.skip("bash is not available on this host");
      return;
    }
    const fixture = ensureReleaseFixture();

    // 1. Appended byte -> size mismatch
    const sizeTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      fs.appendFileSync(path.join(sizeTmp, "release", fixture.zipName), "x");
      const res = runInstallSh(
        ["zcode", "--zip", path.join(sizeTmp, "release", fixture.zipName)],
        path.join(sizeTmp, "home"),
      );
      assert.notEqual(res.status, 0, "Expected non-zero exit for size mismatch");
      assert.ok(res.output.includes(`Size mismatch for ${fixture.zipName}`), res.output);
      expectHints(res.output);
      assert.ok(!fs.existsSync(path.join(sizeTmp, "home", ".zcode", "plugins", "memloom", ".memloom-install.json")));
    } finally {
      fs.rmSync(sizeTmp, { recursive: true, force: true });
    }

    // 2. Same-size byte flip -> SHA-256 mismatch
    const hashTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      const zipPath = path.join(hashTmp, "release", fixture.zipName);
      const buf = fs.readFileSync(zipPath);
      buf[Math.floor(buf.length / 2)] ^= 0xff;
      fs.writeFileSync(zipPath, buf);
      const res = runInstallSh(["zcode", "--zip", zipPath], path.join(hashTmp, "home"));
      assert.notEqual(res.status, 0, "Expected non-zero exit for SHA-256 mismatch");
      assert.ok(res.output.includes(`SHA-256 mismatch for ${fixture.zipName}`), res.output);
      assert.ok(res.output.includes("manifest says"));
      expectHints(res.output);
    } finally {
      fs.rmSync(hashTmp, { recursive: true, force: true });
    }

    // 3. Renamed archive not listed in manifest.json
    const listingTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      const renamed = path.join(listingTmp, "release", "renamed-zcode.zip");
      fs.renameSync(path.join(listingTmp, "release", fixture.zipName), renamed);
      const res = runInstallSh(["zcode", "--zip", renamed], path.join(listingTmp, "home"));
      assert.notEqual(res.status, 0, "Expected non-zero exit for unlisted archive");
      assert.ok(res.output.includes("renamed-zcode.zip is not listed in manifest.json"), res.output);
      expectHints(res.output);
    } finally {
      fs.rmSync(listingTmp, { recursive: true, force: true });
    }
  });

  it("install.sh falls back to SHA256SUMS.txt without manifest.json and warns when both are missing", (t) => {
    if (!hasBash) {
      t.skip("bash is not available on this host");
      return;
    }
    const fixture = ensureReleaseFixture();

    // Legacy bundle: SHA256SUMS.txt only
    const legacyTmp = copyFixture(fixture.dir, fixture.zipName, false, true);
    try {
      const ok = runInstallSh(
        ["zcode", "--zip", path.join(legacyTmp, "release", fixture.zipName)],
        path.join(legacyTmp, "home"),
      );
      assert.equal(ok.status, 0, ok.output);
      assert.ok(ok.output.includes(`manifest.json not found for ${fixture.zipName}`), ok.output);
      assert.ok(ok.output.includes("Integrity  : SHA256SUMS.txt x1"), ok.output);

      fs.appendFileSync(path.join(legacyTmp, "release", fixture.zipName), "x");
      const bad = runInstallSh(
        ["zcode", "--zip", path.join(legacyTmp, "release", fixture.zipName)],
        path.join(legacyTmp, "home"),
      );
      assert.notEqual(bad.status, 0, "Expected non-zero exit for legacy checksum mismatch");
      assert.ok(bad.output.includes("SHA256SUMS.txt says"), bad.output);
      expectHints(bad.output);
    } finally {
      fs.rmSync(legacyTmp, { recursive: true, force: true });
    }

    // Bare archive with no checksums at all
    const bareTmp = copyFixture(fixture.dir, fixture.zipName, false, false);
    try {
      const res = runInstallSh(
        ["zcode", "--zip", path.join(bareTmp, "release", fixture.zipName)],
        path.join(bareTmp, "home"),
      );
      assert.equal(res.status, 0, res.output);
      assert.ok(res.output.includes("neither manifest.json nor SHA256SUMS.txt was found"), res.output);
      assert.ok(res.output.includes("Integrity  : unverified x1"), res.output);
    } finally {
      fs.rmSync(bareTmp, { recursive: true, force: true });
    }
  });

  it("install.ps1 enforces manifest.json size + SHA-256 and falls back gracefully", (t) => {
    if (process.platform !== "win32") {
      t.skip("PowerShell installer tests only run on Windows");
      return;
    }
    const fixture = ensureReleaseFixture();

    // 1. Valid offline directory
    const validTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      const res = runInstallPs([
        "-Platform",
        "zcode",
        "-OfflineDir",
        path.join(validTmp, "release"),
        "-HomeDir",
        path.join(validTmp, "home"),
      ]);
      assert.equal(res.status, 0, res.output);
      assert.ok(res.output.includes(`Verified ${fixture.zipName} (`), res.output);
      assert.ok(res.output.includes("against manifest.json"), res.output);
      assert.ok(res.output.includes("Integrity  : manifest.json size+SHA-256 x1"), res.output);
      assert.ok(
        fs.existsSync(path.join(validTmp, "home", ".zcode", "plugins", "memloom", ".zcode-plugin", "plugin.json")),
      );
    } finally {
      fs.rmSync(validTmp, { recursive: true, force: true });
    }

    // 2. Size mismatch
    const sizeTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      fs.appendFileSync(path.join(sizeTmp, "release", fixture.zipName), "x");
      const res = runInstallPs([
        "-Platform",
        "zcode",
        "-ZipPath",
        path.join(sizeTmp, "release", fixture.zipName),
        "-HomeDir",
        path.join(sizeTmp, "home"),
      ]);
      assert.notEqual(res.status, 0, "Expected non-zero exit for size mismatch");
      assert.ok(res.output.includes(`Size mismatch for ${fixture.zipName}`), res.output);
      expectHints(res.output);
    } finally {
      fs.rmSync(sizeTmp, { recursive: true, force: true });
    }

    // 3. Renamed archive not listed in manifest.json
    const listingTmp = copyFixture(fixture.dir, fixture.zipName, true, true);
    try {
      const renamed = path.join(listingTmp, "release", "renamed-zcode.zip");
      fs.renameSync(path.join(listingTmp, "release", fixture.zipName), renamed);
      const res = runInstallPs([
        "-Platform",
        "zcode",
        "-ZipPath",
        renamed,
        "-HomeDir",
        path.join(listingTmp, "home"),
      ]);
      assert.notEqual(res.status, 0, "Expected non-zero exit for unlisted archive");
      assert.ok(res.output.includes("renamed-zcode.zip is not listed in manifest.json"), res.output);
      expectHints(res.output);
    } finally {
      fs.rmSync(listingTmp, { recursive: true, force: true });
    }

    // 4. Legacy bundle without manifest.json falls back to SHA256SUMS.txt
    const legacyTmp = copyFixture(fixture.dir, fixture.zipName, false, true);
    try {
      const res = runInstallPs([
        "-Platform",
        "zcode",
        "-ZipPath",
        path.join(legacyTmp, "release", fixture.zipName),
        "-HomeDir",
        path.join(legacyTmp, "home"),
      ]);
      assert.equal(res.status, 0, res.output);
      assert.ok(res.output.includes(`manifest.json not found for ${fixture.zipName}`), res.output);
      assert.ok(res.output.includes("Integrity  : SHA256SUMS.txt x1"), res.output);
    } finally {
      fs.rmSync(legacyTmp, { recursive: true, force: true });
    }
  });
});

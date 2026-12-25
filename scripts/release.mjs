/**
 * Memloom 双轨自动化发版与多平台离线分发工具（支持任意路径 / 绝对路径调用）：
 *   - 轨道 A（npm 轨）：本地全量构建 + 合约校验 + 浏览器 Web 授权直发 npmjs（@hongmaple0820/memloom）
 *   - 轨道 B（GitHub 轨）：推送 main & v<ver> 标签触发 GitHub Actions 编译发布 9 平台离线 ZIP + .tgz + SHA256SUMS.txt + manifest.json，
 *                         或传入 --direct-gh 在本地直接通过 gh CLI 上传 Release 资产
 *
 * 用法:
 *   node E:\project\maple\memloom\scripts\release.mjs [选项]
 *   E:\project\maple\memloom\release.ps1 [-Mode split|github|npm-only|pack|check] [-Version x.y.z|patch|minor|major] [-DryRun]
 *   或双击 release.cmd
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generateDocsPages } from "./docs-pages.mjs";
import { writePluginReadmes } from "./plugin-readme.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "..");
export const DEFAULT_REGISTRY = "https://registry.npmjs.org/";
export const GITHUB_REPO = "hongmaple0820/memloom";
export const PKG_NAME = "@hongmaple0820/memloom";

export const PLATFORM_NPM_PACKAGES = [
  {
    id: "dsh",
    name: "@hongmaple0820/dsh-memloom",
    dir: "dist/dsh-plugin",
    requiredEntries: [
      "package/package.json",
      "package/cordis.patch.yml",
      "package/lib/index.js",
      "package/lib/client.js",
      "package/bin/memloom-mcp.mjs",
      "package/ui/workbench.html",
      "package/README.md",
      "package/README.zh-CN.md",
      "package/assets/logo.svg",
      "package/LICENSE",
    ],
  },
  {
    id: "opencode",
    name: "@hongmaple0820/opencode-memloom",
    dir: "dist/opencode-plugin",
    requiredEntries: [
      "package/package.json",
      "package/index.mjs",
      "package/bin/memloom-mcp.mjs",
      "package/ui/workbench.html",
      "package/README.md",
      "package/README.zh-CN.md",
      "package/assets/logo.svg",
      "package/LICENSE",
    ],
  },
  {
    id: "magpie",
    name: "@hongmaple0820/magpie-memloom",
    dir: "dist/magpie-plugin",
    requiredEntries: [
      "package/package.json",
      "package/index.mjs",
      "package/memloom.hooks.mjs",
      "package/page/index.html",
      "package/page/style.css",
      "package/page/app.js",
      "package/page/icon.svg",
      "package/ui/workbench.html",
      "package/README.md",
      "package/README.zh-CN.md",
      "package/assets/logo.svg",
      "package/LICENSE",
    ],
  },
];

const MODE_ALIAS = {
  split: "split",
  ci: "split",
  github: "github",
  "github-only": "github",
  "npm-only": "npm-only",
  local: "npm-only",
  pack: "pack",
  check: "check",
};

/** R12：GitHub Release 必需资产，SHA256SUMS.txt 先核验通过后才允许发 npm。 */
export const REQUIRED_RELEASE_ASSETS = [
  "memloom-antigravity-v{version}.zip",
  "memloom-zcode-v{version}.zip",
  "memloom-dsh-v{version}.zip",
  "memloom-claude-code-v{version}.zip",
  "memloom-codex-v{version}.zip",
  "memloom-codebuddy-v{version}.zip",
  "memloom-opencode-v{version}.zip",
  "memloom-magpie-v{version}.zip",
  "memloom-orca-v{version}.zip",
  "SHA256SUMS.txt",
  "manifest.json",
  "hongmaple0820-memloom-{version}.tgz",
  "hongmaple0820-dsh-memloom-{version}.tgz",
  "hongmaple0820-opencode-memloom-{version}.tgz",
  "hongmaple0820-magpie-memloom-{version}.tgz",
];

const CORE_TEST_FILES = [
  "dist-test/test/v52-multi-plugins-dsh-shell.test.js",
  "dist-test/test/v53-opencode-magpie.test.js",
  "dist-test/test/v54-lifecycle-autoupdate.test.js",
  "dist-test/test/v55-native-distribution.test.js",
  "dist-test/test/v56-skill-market-upgrade.test.js",
  "scripts/release.test.mjs",
];

const VERSION_FILES = [
  "package.json",
  "plugin/plugin.json",
  ".claude-plugin/plugin.json",
  ".claude-plugin/marketplace.json",
  ".zcode-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".codebuddy-plugin/plugin.json",
  "docs/site.js",
  "docs/releases.js",
  "docs/docs-manifest.js",
  "docs/docs-search-index.js",
  "docs/pages/tutorials.js",
  "docs/pages/faq.js",
  "docs/pages/readme.js",
  "docs/pages/roadmap.js",
  "docs/pages/changelog.js",
  "docs/pages/license.js",
  "docs/pages/release.js",
  "CHANGELOG.md",
  "ROADMAP.md",
  "README.md",
  ".github/README.md",
];

const REQUIRED_TARBALL_ENTRIES = [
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

const MAX_TARBALL_BYTES = 25 * 1024 * 1024;

export function parseArgs(argv = []) {
  let explicitWaitCi = false;
  const opts = {
    mode: "split",
    version: "",
    testScope: "core",
    dryRun: false,
    skipTests: false,
    skipGit: false,
    waitCi: false,
    skipReleaseVerify: false,
    directGh: false,
    retag: false,
    allowDirty: false,
    keepDist: false,
    otp: "",
    proxy: "",
    registry: DEFAULT_REGISTRY,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const nextVal = () => {
      if (i + 1 >= argv.length) throw new Error(`参数 ${a} 缺少取值`);
      return argv[++i];
    };
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--mode") opts.mode = nextVal();
    else if (a.startsWith("--mode=")) opts.mode = a.slice(7);
    else if (a === "--version") opts.version = nextVal();
    else if (a.startsWith("--version=")) opts.version = a.slice(10);
    else if (a === "--test-scope") opts.testScope = nextVal();
    else if (a.startsWith("--test-scope=")) opts.testScope = a.slice(13);
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--skip-tests") {
      opts.skipTests = true;
      opts.testScope = "none";
    } else if (a === "--skip-git") opts.skipGit = true;
    else if (a === "--wait-ci") {
      opts.waitCi = true;
      explicitWaitCi = true;
    } else if (a === "--no-wait-ci") {
      opts.waitCi = false;
      explicitWaitCi = true;
    } else if (a === "--skip-release-verify") opts.skipReleaseVerify = true;
    else if (a === "--direct-gh") opts.directGh = true;
    else if (a === "--retag") opts.retag = true;
    else if (a === "--allow-dirty") opts.allowDirty = true;
    else if (a === "--keep-dist") opts.keepDist = true;
    else if (a === "--otp") opts.otp = nextVal();
    else if (a.startsWith("--otp=")) opts.otp = a.slice(6);
    else if (a === "--proxy") opts.proxy = nextVal();
    else if (a.startsWith("--proxy=")) opts.proxy = a.slice(8);
    else if (a === "--registry") opts.registry = nextVal();
    else if (a.startsWith("--registry=")) opts.registry = a.slice(11);
    else throw new Error(`未知参数: ${a}`);
  }

  const canonicalMode = MODE_ALIAS[opts.mode];
  if (!canonicalMode) {
    throw new Error(`--mode 仅支持 split | github | npm-only | pack | check（兼容 ci | local | github-only），收到: ${opts.mode}`);
  }
  opts.mode = canonicalMode;
  // R12：split / github 默认等待 CI；仅显式 --no-wait-ci 允许应急跳过。
  if (!explicitWaitCi) opts.waitCi = opts.mode === "split" || opts.mode === "github";

  if (!["core", "full", "none"].includes(opts.testScope)) {
    throw new Error(`--test-scope 仅支持 core | full | none，收到: ${opts.testScope}`);
  }
  if (opts.testScope === "none") opts.skipTests = true;

  if (opts.version) {
    const clean = opts.version.replace(/^v/i, "");
    if (!["patch", "minor", "major"].includes(clean) && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(clean)) {
      throw new Error(`版本号不合法（需 semver 如 5.0.1 或 patch / minor / major）: ${opts.version}`);
    }
    opts.version = clean;
  }

  return opts;
}

export function computeNextVersion(current, spec) {
  const cleanSpec = String(spec || "").trim().replace(/^v/i, "");
  if (!cleanSpec) return current;
  if (["patch", "minor", "major"].includes(cleanSpec)) {
    const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(current || "").trim().replace(/^v/i, ""));
    if (!m) throw new Error(`无法基于当前版本号 '${current}' 计算 ${cleanSpec} 递进版本`);
    let major = Number(m[1]);
    let minor = Number(m[2]);
    let patch = Number(m[3]);
    if (cleanSpec === "major") {
      major += 1;
      minor = 0;
      patch = 0;
    } else if (cleanSpec === "minor") {
      minor += 1;
      patch = 0;
    } else {
      patch += 1;
    }
    return `${major}.${minor}.${patch}`;
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleanSpec)) {
    throw new Error(`版本号不合法: ${spec}`);
  }
  return cleanSpec;
}

export function readRepoVersions(root = REPO_ROOT) {
  const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));
  const readText = (rel) => existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : "";
  const matchVersion = (text, pattern) => pattern.exec(text || "")?.[1] ?? null;

  const rootPkg = readJson("package.json");
  const pluginPkg = readJson("plugin/plugin.json");
  const claudePlugin = readJson(".claude-plugin/plugin.json");
  const claudeMarket = readJson(".claude-plugin/marketplace.json");
  const zcodePlugin = readJson(".zcode-plugin/plugin.json");
  const codexPlugin = readJson(".codex-plugin/plugin.json");
  const codebuddyPlugin = readJson(".codebuddy-plugin/plugin.json");

  const siteVersion = matchVersion(readText("docs/site.js"), /VERSION_TAG\s*=\s*["']v?([^"']+)["']/);
  const releasesText = readText("docs/releases.js");
  const releasesVersion = matchVersion(releasesText, /current:\s*["']v?([^"']+)["']/);
  const releasesChangelog = matchVersion(releasesText.slice(releasesText.indexOf("changelog: [")), /version:\s*["']v?([^"']+)["']/);
  const manifestVersion = matchVersion(readText("docs/docs-manifest.js"), /"version":\s*"v?([^"]+)"/);
  const changelogVersion = matchVersion(readText("CHANGELOG.md"), /^## (\d+\.\d+\.\d+) - \d{4}-\d{2}-\d{2}$/m);
  const roadmapVersion = matchVersion(readText("ROADMAP.md"), /当前版本：v?(\d+\.\d+\.\d+)/);
  const readmeZhVersion = matchVersion(readText("README.md"), /^# Memloom v?(\d+\.\d+\.\d+)/m);
  const readmeEnVersion = matchVersion(readText(".github/README.md"), /^# Memloom v?(\d+\.\d+\.\d+)/m);

  return {
    root: rootPkg.version ?? null,
    plugin: pluginPkg.version ?? null,
    claudePlugin: claudePlugin.version ?? null,
    claudeMarket: claudeMarket?.plugins?.[0]?.version ?? null,
    zcode: zcodePlugin.version ?? null,
    codex: codexPlugin.version ?? null,
    codebuddy: codebuddyPlugin.version ?? null,
    siteJs: siteVersion,
    releasesJs: releasesVersion,
    releasesChangelog,
    docsManifest: manifestVersion,
    changelog: changelogVersion,
    roadmap: roadmapVersion,
    readmeZh: readmeZhVersion,
    readmeEn: readmeEnVersion,
  };
}

export function validateVersionSync(versions) {
  const entries = Object.entries(versions).filter(([, v]) => v !== null && v !== undefined);
  const canonical = versions.root || entries[0]?.[1] || "";
  const mismatched = {};
  for (const [k, v] of entries) {
    if (v !== canonical) mismatched[k] = v;
  }
  return {
    ok: entries.length > 0 && Object.keys(mismatched).length === 0,
    versions,
    mismatched,
  };
}

export function syncRepoVersions(newVersion, root = REPO_ROOT) {
  // Capture previous version BEFORE overwriting package.json so doc replacements are never no-ops.
  const previous = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;

  const updateJson = (rel, mutator) => {
    const file = join(root, rel);
    const data = JSON.parse(readFileSync(file, "utf8"));
    mutator(data);
    writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  };

  for (const rel of [
    "package.json",
    "plugin/plugin.json",
    ".claude-plugin/plugin.json",
    ".zcode-plugin/plugin.json",
    ".codex-plugin/plugin.json",
    ".codebuddy-plugin/plugin.json",
  ]) {
    updateJson(rel, (d) => {
      d.version = newVersion;
    });
  }

  updateJson(".claude-plugin/marketplace.json", (d) => {
    if (Array.isArray(d.plugins) && d.plugins[0]) {
      d.plugins[0].version = newVersion;
    }
  });

  const siteJsPath = join(root, "docs/site.js");
  if (existsSync(siteJsPath)) {
    const raw = readFileSync(siteJsPath, "utf8");
    const updated = raw.replace(/(VERSION_TAG\s*=\s*["'])v?[^"']+(["'])/, `$1v${newVersion}$2`);
    writeFileSync(siteJsPath, updated, "utf8");
  }

  // 文档与官网数据属于发版面，必须和 package.json 一起升降版本；
  // 即使 package.json 已是目标版本，也强制对齐标题中的权威版本号以修复历史漂移。
  const replaceAllVersions = (text) =>
    previous && previous !== newVersion
      ? String(text).split(`v${previous}`).join(`v${newVersion}`).split(previous).join(newVersion)
      : String(text);
  for (const rel of ["README.md", ".github/README.md"]) {
    if (!existsSync(join(root, rel))) continue;
    const next = replaceAllVersions(readFileSync(join(root, rel), "utf8")).replace(
      /^(# Memloom v?)\d+\.\d+\.\d+/m,
      `$1${newVersion}`,
    );
    writeFileSync(join(root, rel), next, "utf8");
  }
  if (existsSync(join(root, "ROADMAP.md"))) {
    const next = replaceAllVersions(readFileSync(join(root, "ROADMAP.md"), "utf8")).replace(
      /(当前版本：v?)\d+\.\d+\.\d+/,
      `$1${newVersion}`,
    );
    writeFileSync(join(root, "ROADMAP.md"), next, "utf8");
  }

  const releasesPath = join(root, "docs/releases.js");
  if (existsSync(releasesPath)) {
    let releases = readFileSync(releasesPath, "utf8");
    releases = releases.replace(/(current:\s*["'])v?[^"']+(["'])/, `$1${newVersion}$2`);
    const marker = "changelog: [";
    const idx = releases.indexOf(marker);
    if (idx >= 0) {
      const head = releases.slice(0, idx + marker.length);
      const tail = releases.slice(idx + marker.length).replace(/version:\s*["']v?[^"']+["']/, `version: "${newVersion}"`);
      releases = head + tail;
    }
    writeFileSync(releasesPath, releases, "utf8");
  }

  const changelogPath = join(root, "CHANGELOG.md");
  if (existsSync(changelogPath)) {
    const changelog = readFileSync(changelogPath, "utf8");
    if (!new RegExp(`^## ${newVersion.replace(/\./g, "\\.")} - `, "m").test(changelog)) {
      const date = new Date().toISOString().slice(0, 10);
      const block =
        `## ${newVersion} - ${date}\n\n` +
        "### 中文\n- 本版本发布说明见上方 Unreleased；发布前请补充本版本条目。\n\n" +
        "### English\n- See Unreleased above; please fill in this release entry before publishing.\n\n";
      const firstHeading = changelog.search(/\n## /);
      const merged = firstHeading < 0
        ? changelog.trimEnd() + "\n\n" + block
        : changelog.slice(0, firstHeading + 1) + block + changelog.slice(firstHeading + 1);
      writeFileSync(changelogPath, merged, "utf8");
    }
  }

  // 清单必须随版本重生成，否则 docs:health 会判定页面过期。
  if (existsSync(join(root, "TUTORIALS.md")) && existsSync(join(root, "docs", "RELEASE.md"))) {
    generateDocsPages(root);
  }

  return readRepoVersions(root);
}

/**
 * 校验 npm tarball 合约：必须包含全部核心二进制、Studio HTML、8 平台插件清单及 LICENSE，
 * 且禁止误打包 dist/release/、.env 或 node_modules/。
 */
export function inspectMemloomTarball(entries = [], sizeBytes = 0) {
  const clean = entries.map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
  const set = new Set(clean);
  const missing = REQUIRED_TARBALL_ENTRIES.filter((req) => !set.has(req));
  const forbidden = clean.filter(
    (item) =>
      item.startsWith("package/dist/release/") ||
      item === "package/.env" ||
      item.startsWith("package/.env.") ||
      item.startsWith("package/node_modules/"),
  );
  const sizeOk = sizeBytes === 0 || (sizeBytes > 0 && sizeBytes < MAX_TARBALL_BYTES);
  return {
    ok: missing.length === 0 && forbidden.length === 0 && sizeOk,
    missing,
    forbidden,
    sizeOk,
  };
}

/**
 * 校验独立平台插件 npm tarball（DSH / OpenCode / Magpie）：检查必备清单、入口脚本与 LICENSE，禁止夹带 .env 或 node_modules。
 */
export function inspectPlatformTarball(pkgSpec, entries = [], sizeBytes = 0) {
  const clean = entries.map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
  const set = new Set(clean);
  const required = Array.isArray(pkgSpec?.requiredEntries) ? pkgSpec.requiredEntries : [];
  const missing = required.filter((req) => !set.has(req));
  const forbidden = clean.filter(
    (item) =>
      item === "package/.env" ||
      item.startsWith("package/.env.") ||
      item.startsWith("package/node_modules/"),
  );
  const sizeOk = sizeBytes === 0 || (sizeBytes > 0 && sizeBytes < MAX_TARBALL_BYTES);
  return {
    ok: missing.length === 0 && forbidden.length === 0 && sizeOk,
    missing,
    forbidden,
    sizeOk,
  };
}

function listTarEntries(tgzPath) {
  const dir = dirname(tgzPath);
  const name = basename(tgzPath);
  const raw = execFileSync("tar", ["-tzf", name], {
    cwd: dir,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

function normalizeProxyUrl(rawVal, defaultScheme = "http") {
  const val = String(rawVal || "").trim();
  if (!val) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(val)) return val;
  return `${defaultScheme}://${val}`;
}

export function parseWindowsProxyServer(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { http: "", https: "" };
  if (trimmed.includes("=")) {
    const map = {};
    for (const part of trimmed.split(";")) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const k = part.slice(0, eq).trim().toLowerCase();
      const v = part.slice(eq + 1).trim();
      if (k && v) map[k] = v;
    }
    const http = normalizeProxyUrl(map.http || "", "http");
    const https = normalizeProxyUrl(map.https || "", "http");
    const socks = normalizeProxyUrl(map.socks || "", "socks5");
    const fallback = https || http || socks;
    return {
      http: http || fallback,
      https: https || fallback,
    };
  }
  const url = normalizeProxyUrl(trimmed, "http");
  return { http: url, https: url };
}

let cachedAutoNetworkEnv;

export function resolveNetworkEnv(baseEnv = process.env, explicitProxy = "") {
  const cleanExplicit = String(explicitProxy || "").trim();
  if (cleanExplicit) {
    const parsed = parseWindowsProxyServer(cleanExplicit);
    const http = parsed.http || parsed.https;
    const https = parsed.https || parsed.http;
    return https || http
      ? { ...baseEnv, HTTP_PROXY: http, HTTPS_PROXY: https, http_proxy: http, https_proxy: https }
      : baseEnv;
  }

  if (baseEnv.HTTPS_PROXY || baseEnv.https_proxy || baseEnv.HTTP_PROXY || baseEnv.http_proxy) {
    return baseEnv;
  }

  const isDefaultEnv = baseEnv === process.env;
  if (isDefaultEnv && cachedAutoNetworkEnv) {
    return cachedAutoNetworkEnv;
  }

  let resolved = baseEnv;
  if (process.platform === "win32") {
    const reg = spawnSync(
      "reg",
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings"],
      { encoding: "utf8", windowsHide: true },
    );
    if (reg.status === 0 && reg.stdout) {
      const enabled = /ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(reg.stdout);
      const serverMatch = /ProxyServer\s+REG_SZ\s+(.+)/i.exec(reg.stdout);
      if (enabled && serverMatch?.[1]) {
        const parsed = parseWindowsProxyServer(serverMatch[1]);
        const http = parsed.http || parsed.https;
        const https = parsed.https || parsed.http;
        if (http || https) {
          console.log(`✓ 自动继承 Windows 系统代理: ${https || http}`);
          resolved = {
            ...baseEnv,
            HTTP_PROXY: http,
            HTTPS_PROXY: https,
            http_proxy: http,
            https_proxy: https,
          };
        }
      }
    }
  }

  if (isDefaultEnv) {
    cachedAutoNetworkEnv = resolved;
  }
  return resolved;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function runCmd(cmd, args, { cwd = REPO_ROOT, env = process.env, inherit = true, shell = false, allowFail = false } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    env,
    stdio: inherit ? "inherit" : "pipe",
    encoding: "utf8",
    shell,
    windowsHide: !inherit,
  });
  if (res.status !== 0 && !allowFail) {
    const detail = res.stderr ? `\n${String(res.stderr).trim()}` : "";
    throw new Error(`命令执行失败: ${cmd} ${args.join(" ")} (exit=${res.status})${detail}`);
  }
  return res;
}

function npmCmd(args, opts = {}) {
  return runCmd("npm", args, { ...opts, shell: process.platform === "win32" });
}

function readNpmDebugLogTail(logsDir, maxChars = 16384) {
  try {
    const files = readdirSync(logsDir)
      .filter((f) => f.endsWith(".log"))
      .sort()
      .reverse();
    if (!files.length) return "";
    const raw = readFileSync(join(logsDir, files[0]), "utf8");
    return raw.length > maxChars ? raw.slice(-maxChars) : raw;
  } catch {
    return "";
  }
}

/**
 * 以全继承 TTY（stdio: "inherit"）运行 npm publish，确保 2FA 浏览器交互授权正常弹出；
 * 同时通过隔离的 npm_config_logs_dir 读取失败日志，精准区分瞬时网络错误与鉴权错误。
 */
function runNpmPublishInteractive(args, { cwd = REPO_ROOT, env = process.env } = {}) {
  const logsDir = mkdtempSync(join(tmpdir(), "memloom-npm-pub-"));
  try {
    const res = spawnSync("npm", args, {
      cwd,
      env: {
        ...env,
        npm_config_logs_dir: logsDir,
        npm_config_logs_max: "5",
      },
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (res.status === 0) {
      return { status: 0, output: "" };
    }
    const logText = readNpmDebugLogTail(logsDir);
    const errLines = logText
      .split(/\r?\n/)
      .filter((l) => /\berror\b/i.test(l) || /ECONNRESET|ETIMEDOUT|EOTP|EPUBLISHCONFLICT|socket hang up/i.test(l))
      .slice(-8)
      .join("\n");
    const detail = errLines ? `\n${errLines}` : "";
    const err = new Error(`命令执行失败: npm ${args.join(" ")} (exit=${res.status})${detail}`);
    err.exitCode = res.status;
    err.output = logText;
    throw err;
  } finally {
    rmSync(logsDir, { recursive: true, force: true });
  }
}

const TRANSIENT_NPM_NETWORK_PATTERNS = [
  /\bECONNRESET\b/i,
  /\bETIMEDOUT\b/i,
  /\bECONNREFUSED\b/i,
  /\bEAI_AGAIN\b/i,
  /\bENOTFOUND\b/i,
  /\bEPIPE\b/i,
  /socket hang up/i,
  /network timeout/i,
  /network request to .+ failed/i,
  /fetch failed/i,
  /client network socket disconnected/i,
  /\b(?:502|503|504)\b.*(?:bad gateway|service unavailable|gateway timeout)/i,
  /\bE50[234]\b/i,
];

export function isTransientNpmNetworkError(errOrText) {
  const text =
    typeof errOrText === "string"
      ? errOrText
      : [errOrText?.code, errOrText?.message, errOrText?.output, errOrText?.stderr]
          .filter(Boolean)
          .join("\n");
  if (!text) return false;
  return TRANSIENT_NPM_NETWORK_PATTERNS.some((re) => re.test(text));
}

function isAlreadyPublishedConflictError(errOrText) {
  const text =
    typeof errOrText === "string"
      ? errOrText
      : [errOrText?.code, errOrText?.message, errOrText?.output, errOrText?.stderr]
          .filter(Boolean)
          .join("\n");
  return /cannot publish over the previously published versions|EPUBLISHCONFLICT/i.test(text);
}

async function fetchWithProxy(url, netEnv = process.env, fetcher = fetch) {
  const proxyUrl = netEnv?.HTTPS_PROXY || netEnv?.https_proxy || netEnv?.HTTP_PROXY || netEnv?.http_proxy || "";
  const init = { signal: AbortSignal.timeout(10000) };
  if (proxyUrl && fetcher === fetch) {
    try {
      const { ProxyAgent } = await import("undici");
      init.dispatcher = new ProxyAgent(proxyUrl);
    } catch {
      // Fall back to default fetch when undici is unavailable
    }
  }
  return await fetcher(url, init);
}

function getDirtyLines(root = REPO_ROOT) {
  const st = runCmd("git", ["status", "--porcelain"], { cwd: root, inherit: false });
  return String(st.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
}

function assertCleanWorktree(root = REPO_ROOT) {
  const lines = getDirtyLines(root);
  if (!lines.length) return;
  const shown = lines.slice(0, 12).map((l) => `  ${l}`);
  if (lines.length > 12) shown.push(`  … 另有 ${lines.length - 12} 个`);
  throw new Error(
    `当前工作区有未提交改动，请先 git commit（或传 --allow-dirty / 使用 --mode pack）：\n${shown.join("\n")}`,
  );
}

function runVerification(root = REPO_ROOT, testScope = "core") {
  console.log("\n==> [1/4] TypeScript 类型检查 (npm run typecheck)...");
  npmCmd(["run", "typecheck"], { cwd: root });

  console.log("\n==> [2/4] 构建核心引擎、Preact Studio 与 8 平台插件包 (npm run build)...");
  npmCmd(["run", "build"], { cwd: root });

  if (testScope === "none") {
    console.log("\n==> [3/4] 跳过测试 (--test-scope none / --skip-tests)");
    return;
  }

  if (testScope === "full") {
    console.log("\n==> [3/4] 运行全量测试套件 (npm test)...");
    npmCmd(["test"], { cwd: root });
    return;
  }

  console.log("\n==> [3/4] 编译并运行核心发版测试集 (v5.2–v5.6 + scripts/release.test.mjs)...");
  npmCmd(["run", "build:test"], { cwd: root });
  const existingFiles = CORE_TEST_FILES.filter((rel) => existsSync(join(root, rel)));
  runCmd(process.execPath, ["--test", ...existingFiles], { cwd: root });
}

function packNpmTarball(root = REPO_ROOT, destDir) {
  mkdirSync(destDir, { recursive: true });
  const res = npmCmd(["pack", "--json", "--pack-destination", destDir], { cwd: root, inherit: false });
  const parsed = JSON.parse(String(res.stdout || "[]").trim());
  const info = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!info?.filename) {
    throw new Error(`npm pack 未返回 tarball 文件名: ${res.stdout}`);
  }
  const tgzPath = join(destDir, info.filename);
  const entries = listTarEntries(tgzPath);
  const check = inspectMemloomTarball(entries, info.size || 0);
  if (!check.ok) {
    throw new Error(
      `npm tarball 合约校验失败: missing=[${check.missing.join(", ")}], forbidden=[${check.forbidden.join(", ")}], sizeOk=${check.sizeOk}`,
    );
  }
  return { name: PKG_NAME, path: tgzPath, filename: info.filename, size: info.size || 0 };
}

function packPlatformTarballs(root = REPO_ROOT, destDir) {
  mkdirSync(destDir, { recursive: true });
  const results = [];
  for (const spec of PLATFORM_NPM_PACKAGES) {
    const pkgDir = join(root, spec.dir);
    const pkgJsonPath = join(pkgDir, "package.json");
    if (!existsSync(pkgJsonPath)) {
      throw new Error(`缺少已构建平台包目录 '${pkgDir}'，请先运行 npm run build。`);
    }
    const pkgMeta = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
    if (pkgMeta.name !== spec.name) {
      throw new Error(`平台包名不匹配 (${spec.dir}): 期望 ${spec.name}，实际 ${pkgMeta.name}`);
    }
    const res = npmCmd(["pack", "--json", "--pack-destination", destDir], { cwd: pkgDir, inherit: false });
    const parsed = JSON.parse(String(res.stdout || "[]").trim());
    const info = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!info?.filename) {
      throw new Error(`npm pack (${spec.name}) 未返回 tarball 文件名: ${res.stdout}`);
    }
    const tgzPath = join(destDir, info.filename);
    const entries = listTarEntries(tgzPath);
    const check = inspectPlatformTarball(spec, entries, info.size || 0);
    if (!check.ok) {
      throw new Error(
        `平台包 tarball 合约校验失败 (${spec.name}): missing=[${check.missing.join(", ")}], forbidden=[${check.forbidden.join(", ")}], sizeOk=${check.sizeOk}`,
      );
    }
    results.push({ id: spec.id, name: spec.name, path: tgzPath, filename: info.filename, size: info.size || 0 });
  }
  return results;
}

export function ensureNpmAuth(registry, netEnv = resolveNetworkEnv(), deps = {}) {
  const effectiveEnv = netEnv || resolveNetworkEnv();
  const runNpm = deps.runNpm || ((args, opts) => npmCmd(args, opts));
  const isTTY = deps.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  console.log(`\n==> [npm] 检查 ${registry} 登录态（绕开只读镜像）...`);
  const check = runNpm(["whoami", `--registry=${registry}`], { env: effectiveEnv, inherit: false, allowFail: true });
  if (check.status === 0 && check.stdout?.trim()) {
    const who = check.stdout.trim();
    console.log(`✓ 已授权 npm 账号: ${who}`);
    return who;
  }
  if (!isTTY) {
    throw new Error(
      `当前未登录 ${registry} 且处于非交互终端。请在本机终端运行 .\\release.cmd / .\\release.ps1 完成浏览器一键授权。`,
    );
  }
  console.log("当前未登录 npmjs，即将打开浏览器 Web 授权登录（在浏览器点确认即可）：");
  runNpm(["login", "--auth-type=web", `--registry=${registry}`], { env: effectiveEnv, inherit: true });
  const verify = runNpm(["whoami", `--registry=${registry}`], { env: effectiveEnv, inherit: false });
  const user = String(verify.stdout || "").trim();
  console.log(`✓ npm 授权成功: ${user}`);
  return user;
}

export async function isAlreadyOnNpm(pkgName, version, registry, netEnv = resolveNetworkEnv(), deps = {}) {
  const effectiveEnv = netEnv || resolveNetworkEnv();
  const base = registry.replace(/\/+$/, "");
  const url = `${base}/${encodeURIComponent(pkgName)}/${encodeURIComponent(version)}`;
  const fetcher = deps.fetcher || fetch;
  try {
    const res = await fetchWithProxy(url, effectiveEnv, fetcher);
    if (res.status === 200) return true;
    if (res.status === 404) return false;
  } catch {
    // Fall back to npm view with inherited proxy env when fetch fails or proxy agent is unavailable
  }
  if (deps.fetcher && !deps.runNpm) {
    return false;
  }
  try {
    const runNpm = deps.runNpm || ((args, opts) => npmCmd(args, opts));
    const view = runNpm(["view", `${pkgName}@${version}`, "version", `--registry=${registry}`], {
      env: effectiveEnv,
      inherit: false,
      allowFail: true,
    });
    return view?.status === 0 && String(view.stdout || "").trim() === String(version).trim();
  } catch {
    return false;
  }
}

async function verifyPublishedOnRegistry(pkgName, version, registry, netEnv = resolveNetworkEnv(), deps = {}) {
  const checkPublished =
    deps.checkPublished || ((name, ver, reg, env) => isAlreadyOnNpm(name, ver, reg, env));
  const sleepFn = deps.sleepFn || sleep;
  const waitMs = deps.verifyDelayMs ?? 2000;
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (await checkPublished(pkgName, version, registry, netEnv)) {
      return true;
    }
    if (attempt < 3 && waitMs > 0) await sleepFn(waitMs);
  }
  return false;
}

export async function publishTarball(
  pkgName,
  version,
  tgzPath,
  opts,
  netEnv = resolveNetworkEnv(process.env, opts?.proxy),
  deps = {},
) {
  const effectiveEnv = netEnv || resolveNetworkEnv(process.env, opts?.proxy);
  const checkPublished =
    deps.checkPublished || ((name, ver, reg, env) => isAlreadyOnNpm(name, ver, reg, env));
  const execPublish =
    deps.execPublish ||
    ((args, env) => runNpmPublishInteractive(args, { env }));
  const sleepFn = deps.sleepFn || sleep;
  const isTTY = deps.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const maxRetries = Number.isInteger(opts?.publishRetries) && opts.publishRetries >= 0 ? opts.publishRetries : 3;
  const retryDelayMs =
    Number.isFinite(opts?.retryDelayMs) && opts.retryDelayMs >= 0 ? opts.retryDelayMs : 2500;

  if (await checkPublished(pkgName, version, opts.registry, effectiveEnv)) {
    console.log(`- 跳过 ${pkgName}@${version}：npmjs 上已存在该版本`);
    return { published: false, skipped: true, attempts: 0 };
  }
  const args = ["publish", tgzPath, "--access", "public", `--registry=${opts.registry}`];
  if (opts.otp) args.push(`--otp=${opts.otp}`);
  if (opts.dryRun) {
    console.log(`[dry-run] 将执行: npm ${args.join(" ")}`);
    return { published: false, dryRun: true, attempts: 0 };
  }
  if (!opts.otp && isTTY) {
    console.log("提示：若账号开启了两步验证，终端弹出授权链接后按一次回车，在浏览器中点确认即可自动完成发布。");
  }

  let attempts = 0;
  let recovered = false;
  for (let retry = 0; retry <= maxRetries; retry++) {
    if (retry > 0) {
      if (await checkPublished(pkgName, version, opts.registry, effectiveEnv)) {
        console.log(`✓ 幂等校验命中：${pkgName}@${version} 已在 ${opts.registry} 上线，跳过第 ${retry}/${maxRetries} 次重试`);
        recovered = true;
        break;
      }
      console.log(`==> [npm] 第 ${retry}/${maxRetries} 次重试发布 ${pkgName}@${version} (${basename(tgzPath)})...`);
    } else {
      console.log(`==> [npm] 发布 ${pkgName}@${version} (${basename(tgzPath)})...`);
    }

    attempts += 1;
    try {
      await execPublish(args, effectiveEnv);
      break;
    } catch (err) {
      if (
        isAlreadyPublishedConflictError(err) ||
        (await checkPublished(pkgName, version, opts.registry, effectiveEnv))
      ) {
        console.log(`✓ 幂等校验命中：${pkgName}@${version} 已在 ${opts.registry} 上线（无需重试）`);
        recovered = true;
        break;
      }
      if (isTransientNpmNetworkError(err) && retry < maxRetries) {
        const waitMs = retryDelayMs * (retry + 1);
        console.warn(
          `⚠ npm publish 遇到瞬时网络错误（第 ${retry + 1}/${maxRetries} 次重试将在 ${(waitMs / 1000).toFixed(1)}s 后执行）: ${err?.message || err}`,
        );
        if (waitMs > 0) await sleepFn(waitMs);
        continue;
      }
      if (!isTTY) {
        throw new Error(
          `${err.message}\n提示：非交互终端下 2FA 无法弹出浏览器确认，请在本机终端运行 .\\release.cmd / .\\release.ps1 或传入 --otp <6位验证码>。`,
        );
      }
      throw err;
    }
  }

  const confirmed = recovered || (await verifyPublishedOnRegistry(pkgName, version, opts.registry, effectiveEnv, deps));
  console.log(
    confirmed
      ? `✓ 已在 ${opts.registry} 验证上线: ${pkgName}@${version}`
      : `✓ 已提交发布 ${pkgName}@${version}（CDN 同步可能有数秒延迟）`,
  );
  console.log(`  npx -y ${pkgName} install-plugin all`);
  console.log(`  npm install -g ${pkgName}`);
  return { published: true, ...(recovered ? { recovered: true } : {}), attempts };
}

function ensureGhAuth(netEnv = process.env) {
  const ghCheck = runCmd("gh", ["--version"], { env: netEnv, inherit: false, allowFail: true });
  if (ghCheck.status !== 0) {
    throw new Error("未检测到 gh CLI（GitHub CLI），请先安装 gh 或移除 --direct-gh 改由 GitHub Actions 自动发版。");
  }
  const status = runCmd("gh", ["auth", "status"], { env: netEnv, inherit: false, allowFail: true });
  if (status.status === 0) return;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("gh CLI 尚未登录且当前为非交互终端，请先在本机运行 `gh auth login --web`。");
  }
  console.log("当前 gh CLI 未登录，即将启动浏览器授权登录...");
  runCmd("gh", ["auth", "login", "--web"], { env: netEnv, inherit: true });
}

function getCommitSha(ref, root = REPO_ROOT) {
  const res = runCmd("git", ["rev-parse", "--verify", "--quiet", ref], {
    cwd: root,
    inherit: false,
    allowFail: true,
  });
  return res.status === 0 ? String(res.stdout || "").trim() : "";
}

async function triggerGithubRelease(tag, opts, releaseAssets = [], root = REPO_ROOT, netEnv = process.env) {
  const headSha = getCommitSha("HEAD", root);
  const localTagSha = getCommitSha(`refs/tags/${tag}^{commit}`, root);
  const remoteOut = runCmd("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`, `refs/tags/${tag}^{}`], {
    cwd: root,
    env: netEnv,
    inherit: false,
    allowFail: true,
  });
  const remoteLines = String(remoteOut.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const remoteTagSha = remoteLines.length ? remoteLines[remoteLines.length - 1].split(/\s+/)[0] : "";
  const tagExistsOnOlderCommit =
    (localTagSha && headSha && localTagSha !== headSha) ||
    (remoteTagSha && headSha && remoteTagSha !== headSha);

  if (tagExistsOnOlderCommit && !opts.retag) {
    throw new Error(
      `标签 ${tag} 已存在且指向旧提交 (${(remoteTagSha || localTagSha).slice(0, 7)} ≠ HEAD ${headSha.slice(0, 7)})。\n` +
        `建议递增版本号：--version patch（或 --version 5.0.1），或显式传 --retag 将 ${tag} 移动到当前 HEAD。`,
    );
  }

  if (opts.dryRun) {
    console.log(`[dry-run] 将执行 git push origin main`);
    if (opts.retag && (localTagSha || remoteTagSha)) {
      console.log(`[dry-run] 将重置标签 ${tag} -> HEAD 并强推 origin ${tag}`);
    } else if (!localTagSha) {
      console.log(`[dry-run] 将创建并推送标签 ${tag} -> GitHub Actions (.github/workflows/release.yml)`);
    } else {
      console.log(`[dry-run] 将推送标签 ${tag} -> GitHub Actions (.github/workflows/release.yml)`);
    }
    if (opts.directGh) {
      console.log(`[dry-run] 将直接通过 gh release 上传 ${releaseAssets.length} 个本地 Release 资产到 ${tag}`);
    }
    return;
  }

  console.log(`\n==> [GitHub 轨] 推送 main 与标签 ${tag}...`);
  runCmd("git", ["push", "origin", "main"], { cwd: root, env: netEnv });

  if (opts.retag) {
    if (localTagSha) runCmd("git", ["tag", "-d", tag], { cwd: root, allowFail: true });
    if (remoteTagSha) runCmd("git", ["push", "origin", `:refs/tags/${tag}`], { cwd: root, env: netEnv, allowFail: true });
    runCmd("git", ["tag", tag], { cwd: root });
    runCmd("git", ["push", "origin", tag], { cwd: root, env: netEnv });
  } else {
    if (!localTagSha) runCmd("git", ["tag", tag], { cwd: root });
    if (remoteTagSha !== headSha) runCmd("git", ["push", "origin", tag], { cwd: root, env: netEnv });
  }

  console.log(`✓ GitHub Actions 工作流: https://github.com/${GITHUB_REPO}/actions/workflows/release.yml`);
  console.log(`  Release 页面: https://github.com/${GITHUB_REPO}/releases/tag/${tag}`);

  if (opts.directGh) {
    ensureGhAuth(netEnv);
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const existing = runCmd("gh", ["release", "view", tag], {
          cwd: root,
          env: netEnv,
          inherit: false,
          allowFail: true,
        });
        if (existing.status === 0) {
          console.log(`==> [gh] 更新已有 Release ${tag} 资产...`);
          runCmd("gh", ["release", "upload", tag, ...releaseAssets, "--clobber"], { cwd: root, env: netEnv });
        } else {
          console.log(`==> [gh] 创建 Release ${tag} 并上传 ${releaseAssets.length} 个离线资产...`);
          runCmd("gh", ["release", "create", tag, ...releaseAssets, "--title", `Memloom ${tag}`, "--generate-notes"], {
            cwd: root,
            env: netEnv,
          });
        }
        console.log(`✓ GitHub Release ${tag} 资产已就绪！`);
        return;
      } catch (err) {
        if (attempt >= maxAttempts) throw err;
        const waitMs = 2500 * attempt;
        console.warn(`⚠ gh release 第 ${attempt}/${maxAttempts} 次失败，${waitMs / 1000}s 后重试: ${err.message}`);
        await sleep(waitMs);
      }
    }
  }

  if (opts.waitCi) {
    const ghCheck = runCmd("gh", ["--version"], { env: netEnv, inherit: false, allowFail: true });
    if (ghCheck.status !== 0) {
      throw new Error(
        "R12 防线：split/github 发版默认等待 CI，但未检测到可用的 gh CLI。请先安装并 `gh auth login`，或显式使用 `--no-wait-ci` 应急跳过。",
      );
    }
    await sleep(3000);
    const listRes = runCmd(
      "gh",
      ["run", "list", "--workflow=release.yml", "--limit=5", "--json", "databaseId,headBranch,url"],
      { cwd: root, env: netEnv, inherit: false, allowFail: true },
    );
    if (listRes.status === 0 && listRes.stdout) {
      const runs = JSON.parse(listRes.stdout);
      const match = runs.find((r) => r.headBranch === tag) || runs[0];
      if (match?.databaseId) {
        console.log(`==> [CI] 等待 Release 工作流完成 (#${match.databaseId}): ${match.url}`);
        runCmd("gh", ["run", "watch", String(match.databaseId), "--exit-status"], { cwd: root, env: netEnv });
      } else {
        throw new Error("R12 防线：未找到 Release 工作流运行记录，拒绝继续发布。");
      }
    } else {
      throw new Error("R12 防线：无法读取 Release 工作流运行状态，拒绝盲发。");
    }
  }
}

function resolveGithubToken(env = process.env) {
  const fromEnv = (env.GITHUB_TOKEN || env.GH_TOKEN || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const r = spawnSync("gh", ["auth", "token"], { encoding: "utf8", shell: false, stdio: ["ignore", "pipe", "ignore"] });
    if (r.status === 0 && r.stdout?.trim()) return r.stdout.trim();
  } catch {
    // gh CLI unavailable — fall back to unauthenticated request
  }
  return "";
}

/**
 * R12 发布资产核验：从 GitHub Release 拉取 SHA256SUMS.txt，逐项确认全部必需资产存在且摘要格式合法。
 * 缺项或 HTTP 404 立即阻断 npm 发布；仅 --skip-release-verify 可应急跳过。
 */
export async function verifyGithubReleaseAssets({
  version,
  tag = `v${version}`,
  fetchImpl = globalThis.fetch,
  token,
} = {}) {
  if (!version) throw new Error("verifyGithubReleaseAssets 需要 version");
  const api = `https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${encodeURIComponent(tag)}`;
  const ghToken = token !== undefined ? token : fetchImpl === globalThis.fetch ? resolveGithubToken() : "";
  const apiHeaders = {
    Accept: "application/vnd.github+json",
    "User-Agent": "memloom-release-verify",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(ghToken ? { Authorization: `Bearer ${ghToken}` } : {}),
  };
  const res = await fetchImpl(api, { headers: apiHeaders });
  if (res.status === 404) throw new Error(`GitHub Release ${tag} 尚不存在（HTTP 404），阻断 npm 发布`);
  if (!res.ok) throw new Error(`查询 GitHub Release ${tag} 失败: HTTP ${res.status}`);
  const data = await res.json();
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const names = new Set(assets.map((a) => String(a?.name || "")));
  const expected = REQUIRED_RELEASE_ASSETS.map((n) => n.replaceAll("{version}", version));
  const missing = expected.filter((n) => !names.has(n));
  if (missing.length) throw new Error(`GitHub Release ${tag} 缺少必需资产: ${missing.join(", ")}`);

  const sumsAsset = assets.find((a) => a?.name === "SHA256SUMS.txt");
  const sumsRes = await fetchImpl(sumsAsset.browser_download_url, {
    headers: { Accept: "application/octet-stream", "User-Agent": "memloom-release-verify" },
  });
  if (!sumsRes.ok) throw new Error(`拉取 SHA256SUMS.txt 失败: HTTP ${sumsRes.status}`);
  const sumsText = await sumsRes.text();
  const checksums = new Map(
    [...String(sumsText).matchAll(/^([0-9a-f]{64})\s+\*?(\S+)$/gim)].map((m) => [m[2], m[1].toLowerCase()]),
  );
  const badSums = expected
    .filter((n) => n.endsWith(".zip"))
    .filter((n) => !/^[0-9a-f]{64}$/.test(checksums.get(n) || ""));
  if (badSums.length) throw new Error(`SHA256SUMS.txt 缺少合法摘要: ${badSums.join(", ")}`);
  return { ok: true, tag, assets: names.size, required: expected.length, checksums: checksums.size };
}

async function runCheckMode(root = REPO_ROOT, opts) {
  console.log("=== Memloom 发版前体检 (check) ===");
  const versions = readRepoVersions(root);
  const sync = validateVersionSync(versions);
  console.log("版本号一致性:", sync.ok ? `✓ 全部一致 (${versions.root})` : `✗ 不一致: ${JSON.stringify(sync.mismatched)}`);

  const dirty = getDirtyLines(root);
  console.log("Git 工作区:", dirty.length === 0 ? "✓ 干净" : `⚠ 有 ${dirty.length} 项未提交改动`);

  const headSha = getCommitSha("HEAD", root);
  const tag = `v${versions.root}`;
  const tagSha = getCommitSha(`refs/tags/${tag}^{commit}`, root);
  if (!tagSha) {
    console.log(`标签状态: ${tag} 尚未创建（可直接发版）`);
  } else if (tagSha === headSha) {
    console.log(`标签状态: ✓ ${tag} 已指向当前 HEAD (${headSha.slice(0, 7)})`);
  } else {
    console.log(`标签状态: ⚠ ${tag} 指向旧提交 ${tagSha.slice(0, 7)}（当前 HEAD 为 ${headSha.slice(0, 7)}；发版需 --version patch 或 --retag）`);
  }

  const netEnv = resolveNetworkEnv(process.env, opts.proxy);
  const npmCheck = npmCmd(["whoami", `--registry=${opts.registry}`], { env: netEnv, inherit: false, allowFail: true });
  console.log(
    "npm 授权状态:",
    npmCheck.status === 0 && npmCheck.stdout?.trim()
      ? `✓ 已登录 (${npmCheck.stdout.trim()})`
      : "⚠ 未登录（运行 release.ps1 / release.cmd 时将自动拉起浏览器授权）",
  );

  const ghCheck = runCmd("gh", ["auth", "status"], { env: netEnv, inherit: false, allowFail: true });
  console.log("GitHub CLI:", ghCheck.status === 0 ? "✓ 已授权" : "⚠ 未授权或未安装（仅 --direct-gh / --wait-ci 需要）");

  const allPkgNames = [PKG_NAME, ...PLATFORM_NPM_PACKAGES.map((p) => p.name)];
  for (const name of allPkgNames) {
    const already = await isAlreadyOnNpm(name, versions.root, opts.registry, netEnv);
    console.log(`npm 线上状态 (${name}):`, already ? `${name}@${versions.root} 已存在` : `${name}@${versions.root} 尚未发布`);
  }

  console.log("==> [Docs] 文档健康门禁 docs:health ...");
  npmCmd(["run", "docs:health"], { cwd: root });
  console.log("文档健康门禁: ✓ 通过");

  npmCmd(["run", "typecheck"], { cwd: root });
  console.log("TypeScript 类型检查: ✓ 通过");

  return { ok: sync.ok, versions, dirtyCount: dirty.length, npmLoggedIn: npmCheck.status === 0 };
}

function printHelp() {
  console.log(`
Memloom 双轨发版与多平台离线分发工具（支持任意路径 / 绝对路径调用）

用法:
  node ${join(REPO_ROOT, "scripts", "release.mjs")} [选项]
  ${join(REPO_ROOT, "release.ps1")} [-Mode split|github|npm-only|pack|check] [-Version <x.y.z|patch|minor|major>] [-DryRun]
  或直接双击 release.cmd

模式 (--mode):
  split      (默认) 构建校验 + 浏览器授权发布至 npm + 推送 main & v<ver> 标签触发 GitHub Release（别名: ci）
  github     仅推送 main & v<ver> 标签产出 GitHub Release（9 平台离线 ZIP + .tgz + SHA256SUMS.txt + manifest.json）（别名: github-only）
  npm-only   仅构建校验并发布至 npm（浏览器授权），不推 Git / 不打标签（别名: local）
  pack       仅构建校验并生成 dist/release/*.zip + dist/release-npm/*.tgz，不推 Git、不发 npm
  check      只读发版前体检（版本一致性、Git 状态、标签对齐、npm/gh 登录态、typecheck）

常用选项:
  --version <ver|patch|minor|major>  同步全仓 8 处版本号并提交（如 5.0.1 或 patch）
  --test-scope <core|full|none>      测试范围（默认 core: v5.2-v5.6 + release.test.mjs）
  --skip-tests                       等价于 --test-scope none
  --direct-gh                        本地直接通过 gh release 创建/更新 Release 并上传离线包
  --retag                            若 v<ver> 已指向旧提交，强制移动到当前 HEAD
  --wait-ci                          等待 GitHub Actions release.yml 完成（split/github 默认开启）
  --no-wait-ci                       应急跳过 CI 等待（不推荐；缺 gh CLI 时默认拒绝盲发 npm）
  --skip-release-verify              应急跳过 SHA256SUMS.txt 全资产核验（不推荐）
  --dry-run                          全流程演练（不提交、不推 Git、不打标签、不发 npm）
  --skip-git                         跳过 git push / 打标签
  --allow-dirty                      允许工作区存在未提交改动
  --keep-dist                        保留临时 dist/release-npm/ 目录
  --otp <code6>                      npm 2FA 验证码（非交互终端备用；本机终端留空自动弹浏览器）
  --proxy <url>                      显式指定 HTTP/HTTPS 代理（未指定时在 Windows 自动继承系统代理）
  --registry <url>                   npm 发布仓库（默认 ${DEFAULT_REGISTRY}）
`.trim());
}

export async function runRelease(argv = process.argv.slice(2), root = REPO_ROOT) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return { ok: true, help: true };
  }

  if (opts.mode === "check") {
    return await runCheckMode(root, opts);
  }

  if (opts.mode !== "pack" && !opts.allowDirty && !opts.skipGit && !opts.dryRun) {
    assertCleanWorktree(root);
  }

  let versions = readRepoVersions(root);
  if (opts.version) {
    const nextVer = computeNextVersion(versions.root, opts.version);
    console.log(`==> [Version] 同步全仓 8 处版本号至 ${nextVer}...`);
    if (opts.dryRun) {
      console.log(`[dry-run] 将把 ${VERSION_FILES.join(", ")} 同步至 ${nextVer} 并更新 package-lock.json`);
      versions = { ...versions, root: nextVer };
    } else {
      versions = syncRepoVersions(nextVer, root);
      writePluginReadmes(root, { version: nextVer });
      npmCmd(["install", "--package-lock-only", "--no-audit", "--no-fund"], { cwd: root });
      if (!opts.skipGit) {
        const filesToCommit = [...VERSION_FILES.filter((f) => existsSync(join(root, f))), "package-lock.json"];
        runCmd("git", ["add", ...filesToCommit], { cwd: root });
        const hasStaged =
          runCmd("git", ["diff", "--cached", "--quiet"], { cwd: root, inherit: false, allowFail: true }).status !== 0;
        if (hasStaged) {
          runCmd(
            "git",
            ["-c", "user.name=hongmaple", "-c", "user.email=2496155694@qq.com", "commit", "-m", `chore(release): bump version to v${nextVer}`],
            { cwd: root },
          );
        }
      }
    }
  }

  const syncCheck = validateVersionSync(versions);
  if (!syncCheck.ok && !opts.dryRun) {
    throw new Error(
      `全仓版本号不一致: ${JSON.stringify(syncCheck.mismatched)} (root=${versions.root})。请传入 --version ${versions.root} 或 --version patch 自动对齐。`,
    );
  }

  if (!opts.dryRun) {
    console.log("==> [Docs] 文档健康门禁 docs:health ...");
    npmCmd(["run", "docs:health"], { cwd: root });
  }

  const version = versions.root;
  const tag = `v${version}`;
  console.log(`=== Memloom 发版 [${opts.mode}] version=${version}${opts.dryRun ? " (DRY-RUN)" : ""} ===`);

  runVerification(root, opts.testScope);

  console.log("\n==> [4/4] 打包 9 平台离线 ZIP（含 manifest.json 清单）与 4 个独立 npm tarball（核心 + DSH / OpenCode / Magpie）...");
  npmCmd(["run", "package:release"], { cwd: root });

  const npmReleaseDir = join(root, "dist", "release-npm");
  rmSync(npmReleaseDir, { recursive: true, force: true });
  const tgz = packNpmTarball(root, npmReleaseDir);
  console.log(`✓ 已打包主包 tarball -> ${tgz.path} (${(tgz.size / (1024 * 1024)).toFixed(2)} MiB)`);
  const platformTarballs = packPlatformTarballs(root, npmReleaseDir);
  for (const pt of platformTarballs) {
    console.log(`✓ 已打包平台包 tarball (${pt.name}) -> ${pt.path} (${(pt.size / (1024 * 1024)).toFixed(2)} MiB)`);
  }
  const allTarballs = [tgz, ...platformTarballs];

  const releaseZipsDir = join(root, "dist", "release");
  const releaseAssets = readdirSync(releaseZipsDir)
    .filter((n) => n.endsWith(".zip") || n === "SHA256SUMS.txt" || n === "manifest.json")
    .map((n) => join(releaseZipsDir, n));
  for (const tb of allTarballs) {
    releaseAssets.push(tb.path);
  }

  const needsNetwork = opts.mode === "split" || opts.mode === "npm-only" || (opts.mode === "github" && !opts.skipGit);
  const netEnv = needsNetwork ? resolveNetworkEnv(process.env, opts.proxy) : process.env;

  // R12：先推 Tag 触发 CI，核验 Release 资产齐备，最后才发 npm。
  if ((opts.mode === "split" || opts.mode === "github") && !opts.skipGit) {
    await triggerGithubRelease(tag, opts, releaseAssets, root, netEnv);
    if (!opts.dryRun && !opts.skipReleaseVerify) {
      const verified = await verifyGithubReleaseAssets({ version, tag });
      console.log(
        `✓ Release 资产核验通过: ${verified.required} 项必需资产 + ${verified.checksums} 条 SHA-256 摘要`,
      );
    } else if (opts.skipReleaseVerify) {
      console.log("⚠ 已显式 --skip-release-verify，跳过 Release 资产核验（应急通道）");
    }
  }

  if (opts.mode === "split" || opts.mode === "npm-only") {
    if (!opts.dryRun) ensureNpmAuth(opts.registry, netEnv);
    else console.log(`\n[dry-run] 将校验 ${opts.registry} 授权状态（未登录时自动打开浏览器登录）`);
    for (const tb of allTarballs) {
      await publishTarball(tb.name, version, tb.path, opts, netEnv);
    }
  }

  if (opts.mode !== "pack" && !opts.keepDist && !opts.dryRun) {
    rmSync(npmReleaseDir, { recursive: true, force: true });
  }

  console.log("\n=== 发版流程完成 ===");
  return {
    ok: true,
    mode: opts.mode,
    version,
    tag,
    tarball: tgz,
    platformTarballs,
    releaseAssetsCount: releaseAssets.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runRelease().catch((err) => {
    console.error("\n✗ 发版中断:", err?.message || err);
    process.exit(1);
  });
}

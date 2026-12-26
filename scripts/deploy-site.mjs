#!/usr/bin/env node
/**
 * Memloom 双托管站点部署（开源规范 R12 / 2.3）
 * - GitHub Pages：docs/ 零构建直出，默认触发 .github/workflows/pages.yml
 * - Cloudflare Pages：无 wrangler.* 配置时使用 cf CLI 管理资源，wrangler 直传静态目录；CI 固定 wrangler@4.160.0 避免版本漂移
 * - 自定义域名：Cloudflare --domain 绑定独立子域 subdomain（如 memloom.hongmaple.top）；GitHub Pages 镜像可选 --pages-domain（写 docs/CNAME）
 * - --dry-run 只输出计划；实发后对目标 URL 做 HTTPS 200 核验
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const GITHUB_REPO = "hongmaple0820/memloom";
const PAGES_WORKFLOW = "pages.yml";

export function parseArgs(argv) {
  const opts = {
    target: "github-pages",
    project: "memloom",
    domain: "",
    pagesDomain: "",
    dir: path.join(REPO_ROOT, "docs"),
    verifyUrl: "",
    dryRun: false,
    json: false,
    skipVerify: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--skip-verify") opts.skipVerify = true;
    else if (a === "--target" && argv[i + 1]) opts.target = String(argv[++i]).trim().toLowerCase();
    else if (a === "--project" && argv[i + 1]) opts.project = String(argv[++i]).trim();
    else if (a === "--domain" && argv[i + 1]) opts.domain = String(argv[++i]).trim();
    else if (a === "--pages-domain" && argv[i + 1]) opts.pagesDomain = String(argv[++i]).trim();
    else if (a === "--dir" && argv[i + 1]) opts.dir = path.resolve(argv[++i]);
    else if (a === "--verify-url" && argv[i + 1]) opts.verifyUrl = String(argv[++i]).trim();
    else throw new Error(`未知参数: ${a}`);
  }
  if (!["github-pages", "cloudflare", "both"].includes(opts.target)) {
    throw new Error(`无效 --target "${opts.target}"，允许值: github-pages | cloudflare | both`);
  }
  if (!opts.project) throw new Error("--project 不能为空");
  return opts;
}

export function detectCloudflareTool(root = REPO_ROOT) {
  const wranglerFiles = ["wrangler.toml", "wrangler.jsonc", "wrangler.json"];
  return wranglerFiles.some((f) => fs.existsSync(path.join(root, f))) ? "wrangler" : "cf";
}

export function buildDeployPlan(opts, root = REPO_ROOT) {
  const relDir = path.relative(root, opts.dir) || "docs";
  const index = path.join(opts.dir, "index.html");
  if (!fs.existsSync(index)) throw new Error(`发布目录缺少 index.html: ${index}`);

  const steps = [];
  const commands = [];
  const urls = [];
  const tools = [];
  const cloudflareTool = detectCloudflareTool(root);
  // 单独部署 GitHub Pages 时，--domain 即视为 Pages 自定义域名；双端时 --domain 专指 Cloudflare 主站。
  const pagesDomain = opts.pagesDomain || (opts.target === "github-pages" ? opts.domain : "");

  if (opts.target === "cloudflare" || opts.target === "both") {
    tools.push(cloudflareTool);
    const targetUrl = opts.verifyUrl || (opts.domain ? `https://${opts.domain}/` : `https://${opts.project}.pages.dev/`);
    urls.push(targetUrl);
    if (cloudflareTool === "cf") {
      // cf CLI 实测语法：静态目录仍需 wrangler 直传；域名绑定与 DNS 用 cf CLI。
      // wrangler v4 已移除 `pages domain add`，故统一走 cf 的 pages projects domains / dns records 子命令。
      steps.push(`[Cloudflare] 未检测到 Wrangler 配置，按规范选用 cf CLI 管理资源，wrangler 直传 ${relDir} -> ${opts.project}`);
      commands.push({ cmd: "npx", args: ["wrangler", "pages", "deploy", relDir, "--project-name", opts.project, "--branch=main"] });
      if (opts.domain) {
        steps.push(`[Cloudflare] 绑定自定义域名 ${opts.domain}（DNS CNAME Proxy On / SSL Full Strict）`);
        commands.push({ cmd: "cf", args: ["pages", "projects", "domains", "create", opts.project, "--name", opts.domain], allowAlreadyExists: true });
        const zone = opts.domain.split(".").slice(-2).join(".");
        const body = JSON.stringify({ type: "CNAME", name: opts.domain, content: `${opts.project}.pages.dev`, proxied: true, ttl: 1 });
        commands.push({ cmd: "cf", args: ["dns", "records", "create", "--zone", zone, "--body", body], allowAlreadyExists: true });
      }
    } else {
      steps.push(`[Cloudflare] 检测到 Wrangler 配置，使用 wrangler pages deploy ${relDir} --project-name=${opts.project}`);
      commands.push({ cmd: "npx", args: ["wrangler", "pages", "deploy", relDir, "--project-name", opts.project] });
      if (opts.domain) {
        // wrangler v4 无 pages domain add，回退到 cf CLI。
        steps.push(`[Cloudflare] 绑定自定义域名 ${opts.domain}（DNS CNAME Proxy On / SSL Full Strict）`);
        commands.push({ cmd: "cf", args: ["pages", "projects", "domains", "create", opts.project, "--name", opts.domain], allowAlreadyExists: true });
        const zone = opts.domain.split(".").slice(-2).join(".");
        const body = JSON.stringify({ type: "CNAME", name: opts.domain, content: `${opts.project}.pages.dev`, proxied: true, ttl: 1 });
        commands.push({ cmd: "cf", args: ["dns", "records", "create", "--zone", zone, "--body", body], allowAlreadyExists: true });
      }
    }
    steps.push(`[Cloudflare] HTTPS 200 核验: ${targetUrl}`);
  }

  if (opts.target === "github-pages" || opts.target === "both") {
    tools.push("gh");
    const mirrorUrl = opts.verifyUrl || (pagesDomain ? `https://${pagesDomain}/` : `https://hongmaple0820.github.io/memloom/`);
    urls.push(mirrorUrl);
    if (pagesDomain) steps.push(`[GitHub Pages] 写入 CNAME: ${pagesDomain}（Enforce HTTPS）`);
    steps.push(`[GitHub Pages] 触发工作流 ${PAGES_WORKFLOW}（发布 ${relDir}/）`);
    steps.push(`[GitHub Pages] HTTPS 200 核验: ${mirrorUrl}`);
    commands.push({ cmd: "gh", args: ["workflow", "run", PAGES_WORKFLOW, "--repo", GITHUB_REPO] });
  }

  return {
    ok: true,
    target: opts.target,
    tool: tools.join("+"),
    project: opts.project,
    domain: opts.domain || null,
    pagesDomain: pagesDomain || null,
    dir: relDir,
    dryRun: opts.dryRun,
    steps,
    commands,
    urls,
  };
}

const WIN_CMD_SHIMS = new Set(["npx", "npm", "cf", "wrangler"]);

/** Resolves Windows .cmd batch shims cleanly via ComSpec with shell: false (no ENOENT, no DEP0190). */
export function resolveExecSpec({ cmd, args }, platform = process.platform, env = process.env) {
  if (platform === "win32" && WIN_CMD_SHIMS.has(cmd.toLowerCase())) {
    return {
      file: env.ComSpec || "cmd.exe",
      args: ["/d", "/c", `${cmd}.cmd`, ...args],
      shell: false,
    };
  }
  return { file: cmd, args, shell: false };
}

const ALREADY_EXISTS_RE = /(?:\[?(?:8000018|81053|81057|81058)\]?|already\s+(?:added|exists?))/i;

/** Detects idempotent Cloudflare duplicate-domain / duplicate-DNS errors across CLI output. */
export function isAlreadyExistsOutput(text) {
  return ALREADY_EXISTS_RE.test(String(text || ""));
}

export function runCmd(command, execImpl = execFileSync) {
  const spec = resolveExecSpec(command);
  if (!command.allowAlreadyExists) {
    execImpl(spec.file, spec.args, { cwd: REPO_ROOT, stdio: "inherit", shell: spec.shell });
    return { skipped: false };
  }
  try {
    const out = execImpl(spec.file, spec.args, {
      cwd: REPO_ROOT,
      stdio: ["inherit", "pipe", "pipe"],
      encoding: "utf8",
      shell: spec.shell,
    });
    if (out) process.stdout.write(String(out));
    return { skipped: false };
  } catch (err) {
    const stdout = err && typeof err === "object" && "stdout" in err ? String(err.stdout || "") : "";
    const stderr = err && typeof err === "object" && "stderr" in err ? String(err.stderr || "") : "";
    const message = err instanceof Error ? err.message : String(err);
    if (isAlreadyExistsOutput(`${stdout}\n${stderr}\n${message}`)) {
      console.log(`[deploy-site] ✓ 已存在，跳过重复创建: ${command.cmd} ${command.args.slice(0, 4).join(" ")}`);
      return { skipped: true };
    }
    if (stdout) process.stderr.write(stdout);
    if (stderr) process.stderr.write(stderr);
    throw err;
  }
}

export async function verifyHttps200(url, fetchImpl = globalThis.fetch, attempts = 10) {
  let lastStatus = 0;
  for (let i = 1; i <= attempts; i++) {
    const res = await fetchImpl(url, { redirect: "follow" });
    lastStatus = res.status;
    if (res.ok) return { url, status: res.status, attempt: i };
    if (i < attempts) await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`站点核验失败 ${url}: HTTP ${lastStatus}（重试 ${attempts} 次）`);
}

export async function runDeploy(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(
      "用法: node scripts/deploy-site.mjs --target <github-pages|cloudflare|both> [--project memloom] [--domain <fqdn>] [--pages-domain <fqdn>] [--dir docs] [--verify-url <url>] [--dry-run] [--json] [--skip-verify]",
    );
    return { ok: true, help: true };
  }

  const plan = buildDeployPlan(opts);
  if (!opts.dryRun) {
    const syncScript = path.join(REPO_ROOT, "scripts", "sync-master-bundle.mjs");
    if (fs.existsSync(syncScript)) {
      try {
        runCmd({ cmd: process.execPath, args: [syncScript, "--data-dir=./docs/assets", "--qr-dir=./docs/assets"] });
      } catch (err) {
        console.warn("[deploy-site] master sync failed; continuing with bundled fallback:", err?.message || err);
      }
    }
    if (plan.pagesDomain) fs.writeFileSync(path.join(opts.dir, "CNAME"), `${plan.pagesDomain}\n`, "utf8");
    for (const command of plan.commands) runCmd(command);
    if (!opts.skipVerify) {
      for (const url of plan.urls) {
        const check = await verifyHttps200(url);
        plan.steps.push(`[verify] ${url} -> HTTP ${check.status} (attempt ${check.attempt})`);
      }
    }
  }

  const out = {
    ok: true,
    target: plan.target,
    tool: plan.tool,
    project: plan.project,
    domain: plan.domain,
    pagesDomain: plan.pagesDomain,
    dryRun: opts.dryRun,
    verified: !opts.dryRun && !opts.skipVerify,
    steps: plan.steps,
  };
  if (opts.json) {
    console.log(JSON.stringify(out, null, 2));
  } else {
    console.log(`\n=== Memloom 双托管部署 (${plan.target}${opts.dryRun ? " dry-run" : ""}) · tool=${plan.tool} ===`);
    for (const s of plan.steps) console.log(`- ${s}`);
    console.log();
  }
  return out;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runDeploy().catch((err) => {
    console.error(`[deploy-site] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}

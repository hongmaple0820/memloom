import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildDeployPlan,
  detectCloudflareTool,
  isAlreadyExistsOutput,
  parseArgs,
  REPO_ROOT,
  resolveExecSpec,
  runCmd,
} from "./deploy-site.mjs";

const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs");

test("deploy-site parses dual-host targets and rejects unknown values", () => {
  const defaults = parseArgs([]);
  assert.equal(defaults.target, "github-pages");
  assert.equal(defaults.project, "memloom");
  assert.equal(defaults.dryRun, false);

  const both = parseArgs(["--target", "both", "--domain", "docs.example.com", "--dry-run", "--json"]);
  assert.equal(both.target, "both");
  assert.equal(both.domain, "docs.example.com");
  assert.equal(both.dryRun, true);
  assert.equal(both.json, true);

  assert.throws(() => parseArgs(["--target", "vercel"]), /无效 --target/);
  assert.throws(() => parseArgs(["--unknown"]), /未知参数/);
});

test("cloudflare tool red line: cf CLI by default, wrangler only with config", () => {
  assert.equal(detectCloudflareTool(REPO_ROOT), "cf");
});

test("deploy plan covers GitHub Pages mirror and Cloudflare custom domain", () => {
  const both = buildDeployPlan({
    target: "both",
    project: "memloom",
    domain: "docs.example.com",
    pagesDomain: "",
    dir: DOCS_DIR,
    verifyUrl: "",
    dryRun: true,
    json: true,
    skipVerify: false,
  });
  assert.equal(both.tool, "cf+gh");
  assert.equal(both.domain, "docs.example.com");
  assert.equal(both.pagesDomain, null);
  assert.deepEqual(
    both.commands.map((c) => c.cmd),
    ["npx", "cf", "cf", "gh"],
  );
  // 实测工具链：wrangler v4 直传静态目录；cf CLI 绑定域名 + CNAME；域名按最后两段推导 zone。
  assert.deepEqual(both.commands[0].args, ["wrangler", "pages", "deploy", "docs", "--project-name", "memloom", "--branch=main"]);
  assert.deepEqual(both.commands[1].args, ["pages", "projects", "domains", "create", "memloom", "--name", "docs.example.com"]);
  assert.deepEqual(both.commands[2].args.slice(0, 4), ["dns", "records", "create", "--zone"]);
  assert.equal(both.commands[2].args[4], "example.com");
  assert.match(both.commands[2].args[6], /"name":"docs\.example\.com"/);
  assert.match(both.steps.join("\n"), /docs.example.com/);
  assert.match(both.steps.join("\n"), /github\.io\/memloom/);
  assert.equal(both.urls.length, 2);

  const pagesOnly = buildDeployPlan({
    target: "github-pages",
    project: "memloom",
    domain: "docs.example.com",
    pagesDomain: "",
    dir: DOCS_DIR,
    verifyUrl: "",
    dryRun: true,
    json: false,
    skipVerify: false,
  });
  assert.equal(pagesOnly.pagesDomain, "docs.example.com");
  assert.deepEqual(
    pagesOnly.commands.map((c) => c.cmd),
    ["gh"],
  );
});

test("resolveExecSpec wraps Windows .cmd shims safely without shell: true", () => {
  const winNpx = resolveExecSpec({ cmd: "npx", args: ["wrangler", "--version"] }, "win32", { ComSpec: "C:\\Windows\\System32\\cmd.exe" });
  assert.deepEqual(winNpx, {
    file: "C:\\Windows\\System32\\cmd.exe",
    args: ["/d", "/c", "npx.cmd", "wrangler", "--version"],
    shell: false,
  });

  const winCf = resolveExecSpec({ cmd: "cf", args: ["dns", "records"] }, "win32", {});
  assert.deepEqual(winCf, {
    file: "cmd.exe",
    args: ["/d", "/c", "cf.cmd", "dns", "records"],
    shell: false,
  });

  const winGh = resolveExecSpec({ cmd: "gh", args: ["workflow", "run"] }, "win32", {});
  assert.deepEqual(winGh, {
    file: "gh",
    args: ["workflow", "run"],
    shell: false,
  });

  const linuxNpx = resolveExecSpec({ cmd: "npx", args: ["wrangler"] }, "linux", {});
  assert.deepEqual(linuxNpx, { file: "npx", args: ["wrangler"], shell: false });
});

test("isAlreadyExistsOutput and runCmd skip duplicate Cloudflare domain/DNS errors idempotently", () => {
  assert.equal(isAlreadyExistsOutput("[8000018] You have already added this custom domain."), true);
  assert.equal(isAlreadyExistsOutput("APIError [81053]: An A, AAAA, or CNAME record with that host already exists."), true);
  assert.equal(isAlreadyExistsOutput("code: 81057 record already exists"), true);
  assert.equal(isAlreadyExistsOutput("401 Unauthorized [10000] Authentication error"), false);

  const dupDomainRes = runCmd(
    { cmd: "cf", args: ["pages", "projects", "domains", "create", "memloom", "--name", "memloom.hongmaple.top"], allowAlreadyExists: true },
    () => {
      const err = new Error("Command failed");
      err.stdout = "";
      err.stderr = "[8000018] You have already added this custom domain.";
      throw err;
    },
  );
  assert.deepEqual(dupDomainRes, { skipped: true });

  const dupDnsRes = runCmd(
    { cmd: "cf", args: ["dns", "records", "create", "--zone", "hongmaple.top", "--body", "{}"], allowAlreadyExists: true },
    () => {
      const err = new Error("Command failed");
      err.stdout = "[81057] Record already exists.";
      err.stderr = "";
      throw err;
    },
  );
  assert.deepEqual(dupDnsRes, { skipped: true });

  assert.throws(
    () =>
      runCmd(
        { cmd: "cf", args: ["pages", "projects", "domains", "create", "memloom", "--name", "memloom.hongmaple.top"], allowAlreadyExists: true },
        () => {
          const err = new Error("Command failed: 401 Unauthorized");
          err.stdout = "";
          err.stderr = "[10000] Authentication error";
          throw err;
        },
      ),
    /401 Unauthorized/,
  );

  const plan = buildDeployPlan({
    target: "both",
    project: "memloom",
    domain: "docs.example.com",
    pagesDomain: "",
    dir: DOCS_DIR,
    verifyUrl: "",
    dryRun: true,
    json: true,
    skipVerify: false,
  });
  assert.equal(plan.commands[1].allowAlreadyExists, true);
  assert.equal(plan.commands[2].allowAlreadyExists, true);
});

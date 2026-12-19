import assert from "node:assert/strict";
import test from "node:test";
import { buildDeployPlan, detectCloudflareTool, parseArgs, REPO_ROOT } from "./deploy-site.mjs";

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
    dir: "E:/project/maple/memloom/docs",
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
    dir: "E:/project/maple/memloom/docs",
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

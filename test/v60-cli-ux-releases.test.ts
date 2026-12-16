import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import {
  MEMLOOM_BRAND,
  MemloomEngine,
  createStyler,
  renderBrandBanner,
  renderBrandFooter,
  runInteractiveSetupWizard,
  runInteractiveUninstallFlow,
  runInteractiveUpdateFlow,
} from "../src/index.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

function collect(stream: PassThrough): () => string {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString("utf8");
  });
  return () => buf;
}

describe("Memloom v6.0: Roadmap/Changelog on the site & branded interactive CLI flows", () => {
  it("ships ROADMAP.md, CHANGELOG.md and matching website sections wired to docs/releases.js", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
    const html = fs.readFileSync(path.join(ROOT_DIR, "docs", "index.html"), "utf8");
    const siteJs = fs.readFileSync(path.join(ROOT_DIR, "docs", "site.js"), "utf8");
    const releasesJs = fs.readFileSync(path.join(ROOT_DIR, "docs", "releases.js"), "utf8");
    const changelog = fs.readFileSync(path.join(ROOT_DIR, "CHANGELOG.md"), "utf8");
    const roadmap = fs.readFileSync(path.join(ROOT_DIR, "ROADMAP.md"), "utf8");
    const readmeZh = fs.readFileSync(path.join(ROOT_DIR, "README.md"), "utf8");
    const readmeEn = fs.readFileSync(path.join(ROOT_DIR, ".github", "README.md"), "utf8");

    // 仓库根文档
    assert.ok(
      new RegExp(`^## ${pkg.version.replace(/\./g, "\\.")} - \\d{4}-\\d{2}-\\d{2}$`, "m").test(changelog),
      "CHANGELOG.md must contain the current package version heading (## <version> - YYYY-MM-DD)",
    );
    assert.ok(roadmap.includes(`v${pkg.version}`), "ROADMAP.md must state the current version");
    assert.ok(readmeZh.includes("CHANGELOG.md") && readmeZh.includes("ROADMAP.md") && readmeZh.includes("#changelog"));
    assert.ok(readmeEn.includes("CHANGELOG.md") && readmeEn.includes("ROADMAP.md") && readmeEn.includes("#roadmap"));

    // 官网章节与导航
    assert.ok(html.includes('id="roadmap"') && html.includes('id="changelog"'));
    assert.ok(html.includes('href="#roadmap"') && html.includes('href="#changelog"'));
    assert.ok(html.includes('src="./releases.js"'));
    assert.ok(html.includes('id="roadmapList"') && html.includes('id="changelogList"'));
    assert.ok(siteJs.includes("renderReleases"));
    assert.ok(siteJs.includes('document.getElementById("roadmapList")'));
    assert.ok(siteJs.includes('document.getElementById("changelogList")'));

    // i18n 两侧键集合相等，且包含新增板块所需键
    const enStart = siteJs.indexOf("    en: {");
    const zhStart = siteJs.indexOf("    zh: {");
    const stateStart = siteJs.indexOf("  var state = {");
    const keysOf = (block: string) => [...block.matchAll(/([A-Za-z][A-Za-z0-9_]*):\s*["']/g)].map((m) => m[1]);
    const enKeys = new Set(keysOf(siteJs.slice(enStart, zhStart)));
    const zhKeys = new Set(keysOf(siteJs.slice(zhStart, stateStart)));
    assert.deepEqual([...enKeys].filter((k) => !zhKeys.has(k)), []);
    assert.deepEqual([...zhKeys].filter((k) => !enKeys.has(k)), []);
    for (const key of ["navRoadmap", "navChangelog", "roadmapTitle", "changelogTitle", "rmNow", "clCurrent"]) {
      assert.ok(enKeys.has(key) && zhKeys.has(key), `missing i18n key ${key}`);
    }

    // 数据文件：语法可执行，版本号与 package.json 对齐，路线图三阶段齐全
    const data = new Function("window", `${releasesJs}; return window.MEMLOOM_RELEASES;`)({}) as {
      roadmap: Array<{ status: string; items: Array<{ zh: string; en: string }> }>;
      delivered: Array<{ titleZh: string; titleEn: string; noteZh: string; noteEn: string }>;
      changelog: Array<{ version: string; itemsZh: string[]; itemsEn: string[] }>;
    };
    assert.ok(Array.isArray(data.delivered) && data.delivered.length >= 2, "delivered roadmap entries must exist");
    for (const entry of data.delivered) {
      assert.ok(entry.titleZh && entry.titleEn && entry.noteZh && entry.noteEn, "delivered entries must be bilingual");
    }
    assert.ok(roadmap.includes("已交付") && roadmap.includes("Delivered"), "ROADMAP.md must carry a delivered section");
    assert.ok(data && Array.isArray(data.roadmap) && data.roadmap.length === 3);
    assert.deepEqual(data.roadmap.map((p) => p.status), ["now", "next", "later"]);
    for (const phase of data.roadmap) {
      assert.ok(phase.items.length > 0);
      for (const item of phase.items) assert.ok(item.zh.length > 0 && item.en.length > 0);
    }
    assert.equal(data.changelog[0]?.version, pkg.version, "latest changelog entry must match package.json");
    for (const entry of data.changelog) {
      assert.ok(entry.itemsZh.length > 0 && entry.itemsEn.length > 0);
    }
  });

  it("renders branded banners/footers with author, website and license, and degrades without ANSI colors", () => {
    const plainStyler = createStyler(new PassThrough() as unknown as NodeJS.WritableStream);
    assert.equal(plainStyler.enabled, false);

    const banner = renderBrandBanner({ lang: "zh", styler: plainStyler, version: "5.0.12" }).join("\n");
    assert.ok(banner.includes("Memloom v5.0.12"));
    assert.ok(banner.includes(MEMLOOM_BRAND.author));
    assert.ok(banner.includes("https://scale-os.hongmaple.top/"));
    assert.ok(banner.includes("Memloom Community License v2.0"));
    assert.ok(!/\x1b\[/.test(banner), "non-TTY output must not contain ANSI escapes");

    const enBanner = renderBrandBanner({ lang: "en", styler: plainStyler }).join("\n");
    assert.ok(enBanner.includes("Author") && enBanner.includes("Site"));

    const footer = renderBrandFooter("zh", plainStyler).join("\n");
    assert.ok(footer.includes("#changelog") && footer.includes("#roadmap"));
    assert.ok(footer.includes("GitHub"));
  });

  it("prints author署名, step headings and plan preview inside the interactive setup wizard", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v60-wizard-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });

      const input = new PassThrough();
      const output = new PassThrough();
      const read = collect(output);

      const wizardPromise = runInteractiveSetupWizard({
        input,
        output,
        homeDir: home,
        vaultHome: vault,
        lang: "zh",
        defaultWithHooks: true,
        defaultOpenStudio: false,
      });
      input.write("\n\ny\nn\n");
      input.end();
      const wiz = await wizardPromise;
      const rendered = read();

      assert.equal(wiz.cancelled, false);
      assert.ok(rendered.includes("鸿枫 (hongmaple)"), "wizard banner must show the author");
      assert.ok(rendered.includes("https://scale-os.hongmaple.top/"), "wizard banner must show the author website");
      assert.ok(rendered.includes("[1/4]") && rendered.includes("[2/4]") && rendered.includes("[3/4]") && rendered.includes("[4/4]"));
      assert.ok(rendered.includes("安装计划"), "wizard must print a plan preview before execution");
      assert.ok(rendered.includes("ZCode"), "plan preview must list the selected host");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs the interactive update flow: shows version comparison, asks to confirm, prints author footer", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v60-update-"));
    const engine = new MemloomEngine(path.join(tmp, "vault"), tmp);
    try {
      const fakeFetch = (async () =>
        ({
          ok: true,
          json: async () => ({ version: "9.9.9" }),
        }) as unknown as Response) as unknown as typeof fetch;

      const input = new PassThrough();
      const output = new PassThrough();
      const read = collect(output);
      const flowPromise = runInteractiveUpdateFlow({
        engine,
        lang: "zh",
        input,
        output,
        homeDir: tmp,
        fetcher: fakeFetch,
      });
      input.write("y\n");
      input.end();
      const res = await flowPromise;
      const rendered = read();

      assert.equal(res.updated, false);
      assert.ok(rendered.includes("鸿枫 (hongmaple)"));
      assert.ok(rendered.includes("当前版本"));
      assert.ok(rendered.includes("v9.9.9"), "must show the remote latest version");
      assert.ok(rendered.includes("是否立即执行更新"));
      assert.ok(rendered.includes("#changelog") && rendered.includes("#roadmap"));

      // 取消路径：不执行同步
      const cancelInput = new PassThrough();
      const cancelOut = new PassThrough();
      const readCancel = collect(cancelOut);
      const cancelPromise = runInteractiveUpdateFlow({
        engine,
        lang: "en",
        input: cancelInput,
        output: cancelOut,
        homeDir: tmp,
        fetcher: fakeFetch,
      });
      cancelInput.write("n\n");
      cancelInput.end();
      const cancelRes = await cancelPromise;
      assert.equal(cancelRes.updated, false);
      assert.ok(readCancel().includes("Update cancelled"));
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs the interactive uninstall flow: previews, keeps memory data by default and needs explicit confirm to purge", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v60-uninstall-"));
    const home = path.join(tmp, "home");
    const vault = path.join(tmp, "vault");
    fs.mkdirSync(home, { recursive: true });
    const engine = new MemloomEngine(vault, tmp);
    engine.runtime.add({ content: "keep this memory", project: "demo", sourceAgent: "test" });
    engine.queue.stop();

    try {
      // 1) 取消
      const cancelIn = new PassThrough();
      const cancelOut = new PassThrough();
      const readCancel = collect(cancelOut);
      const cancelPromise = runInteractiveUninstallFlow({
        engine,
        lang: "zh",
        input: cancelIn,
        output: cancelOut,
        homeDir: home,
      });
      cancelIn.write("n\n");
      cancelIn.end();
      const cancelRes = await cancelPromise;
      assert.equal(cancelRes.uninstalled, false);
      const cancelText = readCancel();
      assert.ok(cancelText.includes("鸿枫 (hongmaple)"));
      assert.ok(cancelText.includes("卸载预览"));
      assert.ok(cancelText.includes("默认保留的个人记忆数据"));
      assert.ok(cancelText.includes("已取消卸载"));

      // 2) 确认卸载但保留数据
      const keepIn = new PassThrough();
      const keepOut = new PassThrough();
      const readKeep = collect(keepOut);
      const keepPromise = runInteractiveUninstallFlow({
        engine,
        lang: "zh",
        input: keepIn,
        output: keepOut,
        homeDir: home,
      });
      keepIn.write("y\nn\n");
      keepIn.end();
      const keepRes = await keepPromise;
      assert.equal(keepRes.uninstalled, true);
      assert.equal(keepRes.purged, false);
      const keepText = readKeep();
      assert.ok(keepText.includes("卸载完成"));
      assert.ok(keepText.includes("已保留"));
      assert.ok(fs.existsSync(path.join(vault, "runtime")), "memory data must be preserved by default");
    } finally {
      engine.queue.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

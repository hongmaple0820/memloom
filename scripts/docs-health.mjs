import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DOC_SOURCES, REPO_ROOT, sha256 } from "./docs-pages.mjs";

const read = (root, rel) => readFileSync(join(root, rel), "utf8");
const exists = (root, rel) => existsSync(join(root, rel));

function evaluateGlobal(source, key) {
  const sandbox = {};
  return new Function("window", source + `\n;return window.${key};`)(sandbox);
}

/** i18n：两侧键集合必须完全相等，HTML 里所有 data-i18n* 引用都必须有键。 */
export function checkI18n(siteJs, html) {
  const issues = [];
  const enStart = siteJs.indexOf("    en: {");
  const zhStart = siteJs.indexOf("    zh: {");
  const end = siteJs.indexOf("  var state = {");
  if (enStart < 0 || zhStart < 0 || end < 0) return ["i18n dictionaries not found"];
  const keys = (block) => [...block.matchAll(/([A-Za-z][A-Za-z0-9_]*):\s*["']/g)].map((m) => m[1]);
  const en = new Set(keys(siteJs.slice(enStart, zhStart)));
  const zh = new Set(keys(siteJs.slice(zhStart, end)));
  for (const k of en) if (!zh.has(k)) issues.push(`onlyEn:${k}`);
  for (const k of zh) if (!en.has(k)) issues.push(`onlyZh:${k}`);
  const refs = [...new Set([...html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map((m) => m[1]))];
  for (const k of refs) if (!en.has(k) || !zh.has(k)) issues.push(`missing:${k}`);
  return issues;
}

/** DOM 契约：阅读器 / 留言 / 统计 / 教程 / FAQ / 数据脚本缺一不可。 */
export function checkDom(html) {
  const issues = [];
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dup.length) issues.push(`duplicate ids: ${[...new Set(dup)].join(",")}`);
  const required = [
    "nav", "learn", "learnSteps", "learnList", "faq", "faqList", "guestbook",
    "guestbookForm", "guestbookNick", "guestbookText", "guestbookSubmit",
    "guestbookRefresh", "guestbookList", "guestbookGithub", "sitePulse",
    "vercount_value_page_pv", "vercount_value_site_pv", "vercount_value_site_uv",
    "docReader", "docReaderBackdrop", "docReaderTitle", "docReaderSource",
    "docReaderGithub", "docReaderClose", "docReaderBody", "docNav",
    "roadmapList", "changelogList", "lightbox",
  ];
  for (const id of required) if (!ids.includes(id)) issues.push(`missing id:${id}`);
  for (const anchor of ["#learn", "#faq", "#guestbook", "#roadmap", "#changelog"]) {
    if (!html.includes(`href="${anchor}"`)) issues.push(`missing nav/footer anchor:${anchor}`);
  }
  for (const script of [
    "./releases.js", "./guides.js", "./docs-reader.js", "./docs-manifest.js",
    "./pages/tutorials.js", "./pages/faq.js", "./pages/readme.js", "./pages/roadmap.js",
    "./pages/changelog.js", "./pages/license.js", "./pages/release.js",
  ]) {
    if (!html.includes(`src="${script}"`)) issues.push(`missing script:${script}`);
  }
  if (!html.includes("data-open-doc=\"license\"")) issues.push("license button must open the in-site reader");
  return issues;
}

const SUBCOMMANDS = new Set(["save", "list", "read", "add", "done", "accept", "dismiss"]);

/** 命令契约：文档里的顶层命令必须在 CLI 注册表中真实存在。 */
export function checkCliCommands(texts, cliSource, engines) {
  const issues = [];
  const registered = new Set([...cliSource.matchAll(/case\s+"([a-z][a-z0-9-]*)":/g)].map((m) => m[1]));
  const expectedMajor = Number(String(engines?.node || "").match(/(\d+)/)?.[1] || 0);
  for (const [name, text] of Object.entries(texts)) {
    for (const line of String(text).split(/\r?\n/)) {
      for (const match of line.matchAll(/memloom\s+([a-z][a-z0-9-]*)/g)) {
        const context = (line.slice(0, match.index) + "memloom").trim().replace(/^`/, "");
        // 只检查真正的命令调用（`memloom …` / `npx … memloom …`），不把目录名或普通英文当命令。
        if (!(context === "memloom" || /^npx\s/.test(context) || /@hongmaple0820\/memloom$/.test(context))) continue;
        const command = match[1];
        if (SUBCOMMANDS.has(command) || registered.has(command)) continue;
        issues.push(`${name}: unregistered command memloom ${command}`);
      }
    }
    for (const m of String(text).matchAll(/Node(?:\.js)?\s*(?:>=|=>|v)?\s*(\d+)/gi)) {
      if (Number(m[1]) !== expectedMajor) issues.push(`${name}: Node ${m[1]} drift (engines=${engines?.node})`);
    }
  }
  return issues;
}

/** 教程四要素：每个真实场景都要有前置条件、命令、预期结果和注意事项。 */
export function checkTutorialStructure(markdown) {
  const issues = [];
  const sections = [...markdown.matchAll(/^## \d+\./gm)].length;
  if (sections < 4) issues.push(`tutorial scenarios: ${sections} < 4`);
  for (const marker of ["### 前置条件", "### 命令", "### 预期结果", "### 注意事项"]) {
    const count = markdown.split(marker).length - 1;
    if (count < sections) issues.push(`${marker}: ${count} < ${sections}`);
  }
  return issues;
}

export function checkGuides(guides, manifest) {
  const issues = [];
  const slugs = new Set((manifest.docs || []).map((d) => d.slug));
  const learn = guides.learn || [];
  const faq = guides.faq || [];
  if (learn.length < 4 || learn.length > 6) issues.push(`learn cards: ${learn.length}`);
  if (faq.length < 6) issues.push(`faq entries: ${faq.length} < 6`);
  for (const card of learn) {
    if (!card.titleZh || !card.titleEn || !card.summaryZh || !card.summaryEn) issues.push(`learn ${card.id}: missing bilingual text`);
    if (!slugs.has(card.docSlug)) issues.push(`learn ${card.id}: unknown docSlug ${card.docSlug}`);
    if (!Array.isArray(card.steps) || card.steps.length === 0) issues.push(`learn ${card.id}: no steps`);
    for (const step of card.steps || []) {
      if (!step.command || !step.labelZh || !step.labelEn) issues.push(`learn ${card.id}: incomplete step`);
    }
  }
  for (const item of faq) {
    if (!item.qZh || !item.qEn || !item.aZh || !item.aEn) issues.push("faq: missing bilingual question or answer");
  }
  return issues;
}

/** 发版同步硬门禁：版本号漂移、标题格式错误、README 漏链都在这里拦住。 */
export function checkReleaseSync(input) {
  const issues = [];
  const v = input.pkgVersion;
  const siteMatch = /VERSION_TAG\s*=\s*["']v?([^"']+)["']/.exec(input.siteJs || "");
  if (!siteMatch || siteMatch[1] !== v) issues.push(`site.js VERSION_TAG != ${v}`);
  if (input.releases?.current !== v) issues.push(`releases.js current != ${v}`);
  if (input.manifest?.version !== v) issues.push(`docs-manifest version != ${v}`);
  if (!input.releases?.changelog?.length || input.releases.changelog[0]?.version !== v) {
    issues.push(`releases.js latest changelog entry != ${v}`);
  }
  if (/^## \[\d/m.test(input.changelog || "")) issues.push("CHANGELOG.md must use '## <version> - YYYY-MM-DD' headings");
  const headings = [...String(input.changelog || "").matchAll(/^## (\d+\.\d+\.\d+) - \d{4}-\d{2}-\d{2}$/gm)].map((m) => m[1]);
  if (headings[0] !== v) issues.push(`CHANGELOG.md latest heading != ${v}`);
  if (!headings.length) issues.push("CHANGELOG.md has no extractable release notes");
  if (!String(input.roadmap || "").includes(`v${v}`)) issues.push(`ROADMAP.md missing v${v}`);
  if (!/^## 已交付/m.test(input.roadmap || "") || !/^### Delivered/m.test(input.roadmap || "")) {
    issues.push("ROADMAP.md missing delivered section");
  }
  const delivered = Array.isArray(input.releases?.delivered) ? input.releases.delivered : [];
  if (delivered.length === 0) issues.push("releases.js delivered entries missing");
  delivered.forEach((item, index) => {
    if (!item.titleZh || !item.titleEn || !item.noteZh || !item.noteEn) {
      issues.push(`releases.js delivered[${index}] missing bilingual text`);
    }
  });
  if (!String(input.siteJs || "").includes("rmDelivered")) issues.push("site.js missing delivered roadmap rendering");
  for (const [name, text] of [["README.md", input.readmeZh], [".github/README.md", input.readmeEn]]) {
    if (!String(text || "").includes(v)) issues.push(`${name} missing version ${v}`);
    if (!String(text || "").includes("TUTORIALS.md") || !String(text || "").includes("FAQ.md")) {
      issues.push(`${name} missing tutorial/FAQ links`);
    }
  }
  if (!/\sdata-version(?:="[^"]*")?/.test(String(input.html || ""))) issues.push("site has no [data-version] placeholder");
  if (!String(input.siteJs || "").includes("applyVersionPlaceholders")) issues.push("site.js missing version binding");
  return issues;
}

/** 清单哈希：改了仓库 md 却没重新生成 docs/pages 就必须失败。 */
export function checkManifestSync(root, manifest) {
  const issues = [];
  const known = new Set(DOC_SOURCES.map((d) => d.slug));
  for (const doc of manifest.docs || []) {
    const rel = DOC_SOURCES.find((d) => d.slug === doc.slug)?.path;
    if (!rel || !exists(root, rel)) {
      issues.push(`manifest ${doc.slug}: source missing`);
      continue;
    }
    const content = read(root, rel);
    if (sha256(content) !== doc.hash) issues.push(`manifest ${doc.slug}: content hash stale`);
    const pageRel = join("docs", "pages", `${doc.slug}.js`);
    if (!exists(root, pageRel)) {
      issues.push(`page ${doc.slug}: missing`);
      continue;
    }
    const page = evaluateGlobal(read(root, pageRel), `MEMLOOM_DOC_PAGES["${doc.slug}"]`);
    if (page !== content) issues.push(`page ${doc.slug}: content stale`);
  }
  const pagesDir = join(root, "docs", "pages");
  if (existsSync(pagesDir)) {
    for (const file of readdirSync(pagesDir)) {
      if (file.endsWith(".js") && !known.has(file.replace(/\.js$/, ""))) issues.push(`stale page:${file}`);
    }
  }
  return issues;
}

/** 留言与统计的静态契约；真实数据由浏览器端 GitHub API / Vercount 提供。 */
export function checkGuestbookAndStats(html, siteJs, guides) {
  const issues = [];
  for (const needle of ["[Guestbook]", "pull_request", "api.github.com/repos/hongmaple0820/memloom/issues", "window.open"]) {
    if (!siteJs.includes(needle)) issues.push(`guestbook logic missing:${needle}`);
  }
  for (const needle of ["https://events.vercount.one/js", "https://cn.vercount.one/js", "vercount_value_page_pv"]) {
    if (!siteJs.includes(needle)) issues.push(`pulse logic missing:${needle}`);
  }
  if (!html.includes("id=\"guestbookList\"") || !html.includes("id=\"sitePulse\"")) issues.push("guestbook/stats containers missing");
  if (!String(guides?.faq || []).length) issues.push("FAQ data empty");
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  for (const id of ["docNav", "docReaderBody", "guestbookError"]) if (!ids.includes(id)) issues.push(`missing id:${id}`);
  return issues;
}

export function runDocsHealth(root = REPO_ROOT) {
  const pkg = JSON.parse(read(root, "package.json"));
  const siteJs = read(root, "docs/site.js");
  const html = read(root, "docs/index.html");
  const releasesJs = read(root, "docs/releases.js");
  const guidesJs = read(root, "docs/guides.js");
  const manifestJs = read(root, "docs/docs-manifest.js");
  const releases = evaluateGlobal(releasesJs, "MEMLOOM_RELEASES");
  const guides = evaluateGlobal(guidesJs, "MEMLOOM_GUIDES");
  const manifest = evaluateGlobal(manifestJs, "MEMLOOM_DOCS");
  const docsTexts = Object.fromEntries(DOC_SOURCES.filter((d) => d.path.endsWith(".md")).map((d) => [d.path, read(root, d.path)]));
  docsTexts["docs/guides.js"] = guidesJs;

  const groups = [
    ["i18n-parity", checkI18n(siteJs, html)],
    ["dom-contract", checkDom(html)],
    ["cli-command-contract", checkCliCommands(docsTexts, read(root, "src/cli.ts"), pkg.engines)],
    ["tutorial-four-elements", checkTutorialStructure(read(root, "TUTORIALS.md"))],
    ["guides-data", checkGuides(guides, manifest)],
    ["site-release-sync", checkReleaseSync({
      pkgVersion: pkg.version, siteJs, releases, manifest, html,
      changelog: read(root, "CHANGELOG.md"), roadmap: read(root, "ROADMAP.md"),
      readmeZh: read(root, "README.md"), readmeEn: read(root, ".github/README.md"),
    })],
    ["docs-manifest-sync", checkManifestSync(root, manifest)],
    ["guestbook-stats-contract", checkGuestbookAndStats(html, siteJs, guides)],
  ];
  const checks = groups.map(([name, issues]) => ({ name, ok: issues.length === 0, issues }));
  return { ok: checks.every((c) => c.ok), checks };
}

if (process.argv[1] && process.argv[1].endsWith("docs-health.mjs")) {
  const result = runDocsHealth();
  for (const check of result.checks) {
    console.log(`${check.ok ? "✓" : "✗"} ${check.name}${check.ok ? "" : " → " + check.issues.join("; ")}`);
  }
  console.log(result.ok ? "✓ docs:health 全部通过" : "✗ docs:health 未通过");
  process.exitCode = result.ok ? 0 : 1;
}

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DOC_SOURCES, REPO_ROOT, SEARCH_EXCLUDED_SLUGS, SEARCH_PLATFORMS, indexMarkdown, normalizeEol, sha256 } from "./docs-pages.mjs";
import { PLUGIN_ASSETS, PLUGIN_README_PLATFORMS, renderPluginReadme, validatePluginReadmeDefinitions } from "./plugin-readme.mjs";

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
    "hudOnline", "hudStars", "mastStar", "heroStar", "starBandBtn", "starBandTitle",
    "vercount_value_site_pv", "vercount_value_site_uv",
    "docReader", "docReaderBackdrop", "docReaderTitle", "docReaderSource",
    "docReaderGithub", "docReaderClose", "docReaderBody", "docNav",
    "docSearch", "docSearchInput", "docSearchClear", "docSearchReset",
    "docSearchPlatforms", "docSearchVersions", "docSearchStatus", "docSearchResults",
    "roadmapList", "changelogList", "lightbox",
  ];
  for (const id of required) if (!ids.includes(id)) issues.push(`missing id:${id}`);
  for (const anchor of ["#learn", "#faq", "#guestbook", "#roadmap", "#changelog"]) {
    if (!html.includes(`href="${anchor}"`)) issues.push(`missing nav/footer anchor:${anchor}`);
  }
  for (const script of [
    "./releases.js", "./guides.js", "./docs-reader.js", "./docs-manifest.js", "./docs-search-index.js",
    "./pages/tutorials.js", "./pages/faq.js", "./pages/readme.js", "./pages/roadmap.js",
    "./pages/changelog.js", "./pages/license.js", "./pages/release.js",
  ]) {
    if (!html.includes(`src="${script}"`)) issues.push(`missing script:${script}`);
  }
  const searchScriptAt = html.indexOf('src="./docs-search-index.js"');
  const siteScriptAt = html.indexOf('src="./site.js"');
  if (searchScriptAt >= 0 && siteScriptAt >= 0 && searchScriptAt > siteScriptAt) {
    issues.push("docs-search-index.js must load before site.js");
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
    const content = normalizeEol(read(root, rel));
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

/** 检索索引：必须与清单版本 / 哈希 / 源文档实时重算结果完全一致，过期就失败。 */
export function checkSearchIndex(root, manifest, searchIndex, html, siteJs) {
  const issues = [];
  if (!searchIndex || typeof searchIndex !== "object") return ["search index missing or unreadable"];
  if (searchIndex.version !== manifest.version) issues.push(`search index version ${searchIndex.version} != ${manifest.version}`);

  const platforms = Array.isArray(searchIndex.platforms) ? searchIndex.platforms : [];
  const expectedPlatforms = SEARCH_PLATFORMS.map(({ id, label }) => ({ id, label }));
  if (JSON.stringify(platforms) !== JSON.stringify(expectedPlatforms)) {
    issues.push("search index platforms drifted from SEARCH_PLATFORMS");
  }

  const docs = Array.isArray(searchIndex.docs) ? searchIndex.docs : [];
  const expectedSlugs = (manifest.docs || []).map((d) => d.slug).filter((slug) => !SEARCH_EXCLUDED_SLUGS.has(slug));
  const actualSlugs = docs.map((d) => d.slug);
  if (JSON.stringify(actualSlugs) !== JSON.stringify(expectedSlugs)) {
    issues.push(`search index docs [${actualSlugs.join(",")}] != expected [${expectedSlugs.join(",")}]`);
  }
  for (const doc of docs) {
    if (SEARCH_EXCLUDED_SLUGS.has(doc.slug)) issues.push(`search index must exclude ${doc.slug}`);
    const manifestDoc = (manifest.docs || []).find((d) => d.slug === doc.slug);
    if (!manifestDoc) {
      issues.push(`search index unknown doc:${doc.slug}`);
      continue;
    }
    if (doc.hash !== manifestDoc.hash) issues.push(`search index ${doc.slug}: hash out of sync with manifest`);
    if (doc.titleZh !== manifestDoc.titleZh || doc.titleEn !== manifestDoc.titleEn) {
      issues.push(`search index ${doc.slug}: title out of sync with manifest`);
    }
    const source = DOC_SOURCES.find((d) => d.slug === doc.slug);
    if (!source || !exists(root, source.path)) {
      issues.push(`search index ${doc.slug}: source missing`);
      continue;
    }
    const sections = Array.isArray(doc.sections) ? doc.sections : [];
    if (sections.length === 0) issues.push(`search index ${doc.slug}: no sections`);
    const seen = new Set();
    for (const section of sections) {
      if (!section || typeof section.text !== "string" || !section.text.trim()) {
        issues.push(`search index ${doc.slug}: empty section text`);
        break;
      }
      if (!Number.isInteger(section.headingIndex) || section.headingIndex < 0) {
        issues.push(`search index ${doc.slug}: invalid headingIndex for "${section.heading}"`);
        break;
      }
      if (seen.has(section.headingIndex)) {
        issues.push(`search index ${doc.slug}: duplicate headingIndex ${section.headingIndex}`);
        break;
      }
      seen.add(section.headingIndex);
      if (!Array.isArray(section.platforms) || !Array.isArray(section.versions)) {
        issues.push(`search index ${doc.slug}: tags must be arrays`);
        break;
      }
    }
    const recomputed = indexMarkdown(read(root, source.path));
    if (JSON.stringify(recomputed) !== JSON.stringify(sections)) {
      issues.push(`search index ${doc.slug}: sections stale (run npm run docs:pages)`);
    }
  }
  if (!html.includes('src="./docs-search-index.js"')) issues.push("html missing docs-search-index.js script");
  if (!String(siteJs || "").includes("MEMLOOM_DOC_SEARCH")) issues.push("site.js does not read MEMLOOM_DOC_SEARCH");
  return issues;
}

/** 留言与统计的静态契约；真实数据由浏览器端 GitHub API / Vercount 提供。 */
export function checkGuestbookAndStats(html, siteJs, guides) {
  const issues = [];
  for (const needle of ["[Guestbook]", "pull_request", "api.github.com/repos/hongmaple0820/memloom/issues", "window.open"]) {
    if (!siteJs.includes(needle)) issues.push(`guestbook logic missing:${needle}`);
  }
  for (const needle of ["https://events.vercount.one/js", "https://cn.vercount.one/js", "vercount_value_site_uv"]) {
    if (!siteJs.includes(needle)) issues.push(`pulse logic missing:${needle}`);
  }
  // 在线人数与今日访客：主走第一方 Worker（initWorkerPresence + stats.hongmaple.top），失败回退 PubNub presence。
  for (const needle of [
    "initWorkerPresence",
    "stats.hongmaple.top",
    "hud-telemetry-today",
    "ps.pndsn.com/v2/presence/sub-key/demo/channel/",
    "occupancy",
    "initPresence",
    "\"heartbeat\"",
  ]) {
    if (!siteJs.includes(needle)) issues.push(`presence logic missing:${needle}`);
  }
  // GitHub Star 数：主读 shields.io 缓存 JSON，失败回落公开 GitHub API，不得写死。
  for (const needle of ["img.shields.io/github/stars/hongmaple0820/memloom.json", "api.github.com/repos/hongmaple0820/memloom", "stargazers_count", "initStars", "hudStars"]) {
    if (!siteJs.includes(needle)) issues.push(`star logic missing:${needle}`);
  }
  // 页面浏览量已从 HUD 移除，别再塞回来。
  if (html.includes('id="vercount_value_page_pv"')) issues.push("HUD 不再显示 PAGE VIEWS（vercount_value_page_pv 应删除）");
  // 计数器状态机必须自愈：数字晚到要能翻回可用态，切语言不能把脚注退回"不可用"。
  // counterHostTrusted：Vercount 按 host 聚合，共享域（github.io 等）上的读数不是本站的。
  for (const needle of ["pulseNoteText", "lateWatch", "syncPulseNote", "counterHostTrusted"]) {
    if (!siteJs.includes(needle)) issues.push(`pulse state machine missing:${needle}`);
  }
  if (!/function applyLang\s*\([\s\S]{0,4000}?syncPulseNote\(\)/.test(String(siteJs || ""))) {
    issues.push("applyLang 必须调用 syncPulseNote()，否则切语言会覆盖计数器脚注状态");
  }
  if (!html.includes("id=\"guestbookList\"") || !html.includes("id=\"sitePulse\"")) issues.push("guestbook/stats containers missing");

  // 统计属于 hero 的 HUD 读数（.spec-live），页脚不再重复一份。
  const pulseAt = html.indexOf('id="sitePulse"');
  if (!html.includes('class="spec-live"')) {
    issues.push("站点统计必须挂在 hero 的 .spec-live 仪表块里");
  }
  const footerAt = html.indexOf("<footer");
  const footerBlock = footerAt >= 0 ? html.slice(footerAt, html.indexOf("</footer>", footerAt)) : "";
  if (footerBlock.includes('id="sitePulse"')) {
    issues.push("站点统计已迁到 hero 的 HUD，页脚不要再放一份");
  }
  for (const id of ["hudOnline", "hudStars", "vercount_value_site_pv", "vercount_value_site_uv"]) {
    if (html.indexOf(`id="${id}"`) < pulseAt) issues.push(`${id} 必须收在 #sitePulse 里，作为一组读数`);
  }
  if (!String(guides?.faq || []).length) issues.push("FAQ data empty");
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  for (const id of ["docNav", "docReaderBody", "guestbookError"]) if (!ids.includes(id)) issues.push(`missing id:${id}`);
  return issues;
}

/** Star 引导：顶栏常驻 + Hero 主按钮 + 页脚前 CTA 区都必须指向仓库，且只显示实时读数。 */
export function checkStarAsk(html) {
  const issues = [];
  const anchors = {
    mastStar: /<a[^>]*\bid="mastStar"[^>]*>/,
    heroStar: /<a[^>]*\bid="heroStar"[^>]*>/,
    starBandBtn: /<a[^>]*\bid="starBandBtn"[^>]*>/,
  };
  for (const [id, re] of Object.entries(anchors)) {
    const m = re.exec(html);
    if (!m) { issues.push(`star CTA missing:${id}`); continue; }
    const tag = m[0];
    if (!/href="https:\/\/github\.com\/[^"]+\/memloom"/.test(tag)) issues.push(`star CTA ${id} must link to the repo`);
    if (!/target="_blank"/.test(tag) || !/rel="(?:noopener|noreferrer)[^"]*"/.test(tag)) {
      issues.push(`star CTA ${id} must open safely in a new tab`);
    }
    if (!/aria-label=/.test(tag) || !/data-i18n-aria-label=/.test(tag)) {
      issues.push(`star CTA ${id} needs a bilingual aria-label`);
    }
  }
  const counts = (html.match(/data-star-count/g) || []).length;
  if (counts < 3) issues.push(`star count placeholders must appear in masthead, hero and band (found ${counts})`);
  for (const m of html.matchAll(/<[^>]*data-star-count[^>]*>([^<]*)</g)) {
    const body = m[1].trim();
    if (body && !/^(?:&#8212;|&mdash;|—)$/.test(body)) {
      issues.push(`star count must start as a neutral dash, not a hardcoded number: ${body}`);
    }
  }
  if (!html.includes('id="starBandTitle"')) issues.push("star band section missing #starBandTitle");
  return issues;
}

/** 官网快速上到顶 / 快速下到底：固定悬浮、键盘可达、双语标签、减动效与打印降级。 */
export function checkQuickJump(html, siteJs, css) {
  const issues = [];
  for (const id of ["quickJump", "jumpTop", "jumpBottom"]) {
    if (!html.includes(`id="${id}"`)) issues.push(`missing quick jump id:${id}`);
  }
  for (const id of ["jumpTop", "jumpBottom"]) {
    const tag = new RegExp(`<button[^>]*id="${id}"[^>]*>`, "i").exec(html)?.[0] || "";
    if (!/type="button"/.test(tag)) issues.push(`quick jump ${id} must be type=button`);
    if (!/aria-label=/.test(tag) || !/data-i18n-aria-label=/.test(tag)) issues.push(`quick jump ${id} needs bilingual aria-label`);
    if (!/data-i18n-title=/.test(tag)) issues.push(`quick jump ${id} needs bilingual title`);
  }
  for (const key of ["jumpNav", "jumpTop", "jumpBottom", "jumpTopAria", "jumpBottomAria"]) {
    const count = (siteJs.match(new RegExp(`\\b${key}:\\s*["']`, "g")) || []).length;
    if (count < 2) issues.push(`quick jump i18n key missing in en/zh: ${key}`);
  }
  for (const needle of ["jumpTop", "jumpBottom", "scrollTo", "prefers-reduced-motion", "is-at-edge"]) {
    if (!siteJs.includes(needle)) issues.push(`quick jump behavior missing: ${needle}`);
  }
  if (!/\.quick-jump\s*\{[^}]*position:\s*fixed/s.test(css)) issues.push("quick jump must be fixed floating");
  const z = /\.quick-jump\s*\{[^}]*z-index:\s*(\d+)/s.exec(css);
  if (!z) issues.push("quick jump missing z-index");
  else if (Number(z[1]) >= 80) issues.push(`quick jump z-index ${z[1]} must stay below modal layers`);
  if (!css.includes(".quick-jump-btn.is-at-edge")) issues.push("quick jump edge dimming style missing");
  if (!/@media\s+print\s*\{[\s\S]*?\.quick-jump/.test(css)) issues.push("quick jump must hide when printing");
  if (!/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)[\s\S]*?scroll-behavior:\s*auto/.test(css)) {
    issues.push("reduced-motion scroll fallback missing");
  }
  return issues;
}

/** R12 双托管部署：GitHub Pages + Cloudflare/自定义域名 + Secrets + CI-First 发版防线。 */
export function validateDualDeployTexts({ deploySite, setupSecrets, cfWorkflow, releaseScript, releasePs1, pkg, pagesWorkflow }) {
  const issues = [];
  for (const [name, text] of Object.entries({ deploySite, setupSecrets, cfWorkflow, releaseScript, releasePs1, pagesWorkflow })) {
    if (!text) issues.push(`dual-deploy missing: ${name}`);
  }
  if (deploySite) {
    for (const needle of ['"github-pages"', '"cloudflare"', '"both"', "--dry-run", "--domain", "--pages-domain", "CNAME", "detectCloudflareTool", "cf", "wrangler", "verifyHttps200"]) {
      if (!deploySite.includes(needle)) issues.push(`deploy-site.mjs missing: ${needle}`);
    }
  }
  if (setupSecrets) {
    for (const needle of ["--dry-run", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "admin", "SealedBox"]) {
      if (!setupSecrets.includes(needle)) issues.push(`setup-secrets.mjs missing: ${needle}`);
    }
  }
  if (cfWorkflow) {
    if (!/wrangler-action@v[34]\b/.test(cfWorkflow)) issues.push("Cloudflare workflow missing wrangler-action");
    if (!cfWorkflow.includes("CLOUDFLARE_API_TOKEN") || !cfWorkflow.includes("CLOUDFLARE_ACCOUNT_ID")) {
      issues.push("Cloudflare workflow missing secrets");
    }
    if (!cfWorkflow.includes("pages deploy docs --project-name=memloom")) issues.push("Cloudflare workflow must deploy docs/");
    if (!cfWorkflow.includes("/pages/projects/")) issues.push("Cloudflare workflow missing idempotent custom domain REST API binding");
    if (!cfWorkflow.includes("exit 1")) issues.push("Cloudflare workflow must fail loudly without secrets");
  }
  if (releaseScript) {
    for (const needle of ["waitCi", "verifyGithubReleaseAssets", "SHA256SUMS.txt", "--no-wait-ci", "--skip-release-verify", "REQUIRED_RELEASE_ASSETS"]) {
      if (!releaseScript.includes(needle)) issues.push(`release.mjs missing R12 guard: ${needle}`);
    }
  }
  if (releasePs1) {
    for (const needle of ["NoWaitCi", "SkipReleaseVerify"]) {
      if (!releasePs1.includes(needle)) issues.push(`release.ps1 missing switch: ${needle}`);
    }
  }
  if (pkg) {
    for (const script of ["deploy:github", "deploy:cloudflare", "deploy:both", "deploy:dry", "secrets:dry"]) {
      if (!Object.prototype.hasOwnProperty.call(pkg.scripts || {}, script)) issues.push(`package.json missing script: ${script}`);
    }
  }
  return issues;
}

export function checkDualDeploy(root = REPO_ROOT) {
  const pkg = JSON.parse(read(root, "package.json"));
  const issues = validateDualDeployTexts({
    deploySite: read(root, "scripts/deploy-site.mjs"),
    setupSecrets: read(root, "scripts/setup-secrets.mjs"),
    cfWorkflow: read(root, ".github/workflows/deploy-cloudflare-pages.yml"),
    releaseScript: read(root, "scripts/release.mjs"),
    releasePs1: read(root, "release.ps1"),
    pagesWorkflow: read(root, ".github/workflows/pages.yml"),
    pkg,
  });
  for (const rel of ["deploy-site.ps1", "deploy-site.sh", "release-and-deploy.ps1", "release-and-deploy.cmd", "scripts/release-both.cmd", "scripts/setup-secrets.cmd", "scripts/setup-secrets.test.mjs", "scripts/deploy-site.test.mjs"]) {
    if (!exists(root, rel)) issues.push(`dual-deploy missing file: ${rel}`);
  }
  return issues;
}

/** 双托管站点入口：页脚 + 核心文档必须同时给出 Cloudflare 主站与 GitHub Pages 镜像，避免失联。 */
export const PRIMARY_SITE = "https://memloom.hongmaple.top/";
export const MIRROR_SITE = "https://hongmaple0820.github.io/memloom/";
const SITE_ENTRY_DOCS = [
  "README.md",
  ".github/README.md",
  ".github/README.zh-CN.md",
  "FAQ.md",
  "TUTORIALS.md",
  "ROADMAP.md",
  "CHANGELOG.md",
  "docs/RELEASE.md",
];
const SITE_ENTRY_I18N_KEYS = ["siteEntriesLabel", "sitePrimaryTag", "sitePrimaryLabel", "siteMirrorTag", "siteMirrorLabel"];

export function validateSiteEntries({ html, siteJs, guides, docs }) {
  const issues = [];
  for (const [name, text] of Object.entries(docs || {})) {
    if (!text) {
      issues.push(`site-entries missing doc: ${name}`);
      continue;
    }
    if (!text.includes(PRIMARY_SITE)) issues.push(`site-entries ${name} missing primary ${PRIMARY_SITE}`);
    if (!text.includes(MIRROR_SITE)) issues.push(`site-entries ${name} missing mirror ${MIRROR_SITE}`);
  }
  // 页脚站点块到版权行为止；不要再用统计块当下界（统计已迁去 hero 的 HUD）。
  const footerSites = /<div class="footer-sites[^"]*"[\s\S]*?(?=<p class="copyright|<\/footer>)/.exec(String(html || ""))?.[0] || "";
  if (!footerSites) issues.push("site-entries missing footer-sites block");
  if (!footerSites.includes(PRIMARY_SITE)) issues.push("site-entries footer missing primary URL");
  if (!footerSites.includes(MIRROR_SITE)) issues.push("site-entries footer missing mirror URL");
  if (!footerSites.includes('data-i18n-aria-label="siteEntriesLabel"')) {
    issues.push("site-entries footer needs bilingual aria-label");
  }
  for (const key of SITE_ENTRY_I18N_KEYS) {
    const count = (String(siteJs || "").match(new RegExp(`\\b${key}:\\s*["']`, "g")) || []).length;
    if (count < 2) issues.push(`site-entries i18n key missing in en/zh: ${key}`);
  }
  if (guides?.sitePrimary !== PRIMARY_SITE) issues.push("site-entries guides.sitePrimary drifted");
  if (guides?.siteMirror !== MIRROR_SITE) issues.push("site-entries guides.siteMirror drifted");
  return issues;
}

export function checkSiteEntries(root = REPO_ROOT) {
  const html = read(root, "docs/index.html");
  const siteJs = read(root, "docs/site.js");
  const guides = evaluateGlobal(read(root, "docs/guides.js"), "MEMLOOM_GUIDES");
  const docs = Object.fromEntries(SITE_ENTRY_DOCS.map((rel) => [rel, read(root, rel)]));
  return validateSiteEntries({ html, siteJs, guides, docs });
}

/** 平台插件包说明文档：双语齐全、图片可解析、作者/Star 引导完整，且与生成器逐字节同步。 */
export function checkPluginReadmes(root, pkg = JSON.parse(read(root, "package.json"))) {
  const issues = validatePluginReadmeDefinitions();
  const version = String(pkg.version || "");
  const manifestPaths = [
    "plugin/plugin.json",
    ".claude-plugin/plugin.json",
    ".codex-plugin/plugin.json",
    ".zcode-plugin/plugin.json",
    ".codebuddy-plugin/plugin.json",
  ];
  for (const rel of manifestPaths) {
    if (!exists(root, rel)) {
      issues.push(`manifest missing: ${rel}`);
      continue;
    }
    let data;
    try {
      data = JSON.parse(read(root, rel));
    } catch {
      issues.push(`manifest invalid JSON: ${rel}`);
      continue;
    }
    if (!JSON.stringify(data.author || "").includes("hongmaple")) {
      issues.push(`${rel}: missing author 鸿枫 (hongmaple)`);
    }
    if (!data.homepage || !data.repository) issues.push(`${rel}: missing homepage/repository metadata`);
  }
  for (const platform of PLUGIN_README_PLATFORMS) {
    const bundleDir = join(root, platform.bundleDir);
    if (!existsSync(bundleDir)) continue; // bundle not built yet in this checkout
    for (const asset of PLUGIN_ASSETS) {
      if (!existsSync(join(bundleDir, "assets", asset.name))) {
        issues.push(`${platform.id}: missing assets/${asset.name}`);
      }
    }
    for (const lang of ["en", "zh"]) {
      const fileName = lang === "en" ? "README.md" : "README.zh-CN.md";
      const rel = join(platform.bundleDir, fileName);
      if (!existsSync(join(root, rel))) {
        issues.push(`${platform.id}: missing ${fileName}`);
        continue;
      }
      const actual = read(root, rel);
      const expected = renderPluginReadme(platform, lang, { version });
      if (actual !== expected) {
        issues.push(`${platform.id}/${lang}: ${fileName} out of sync with scripts/plugin-readme.mjs (run npm run build)`);
      }
      if (!actual.includes(version)) issues.push(`${platform.id}/${lang}: version ${version} missing`);
      if (!actual.includes("README.zh-CN.md") && !actual.includes("](README.md)")) {
        issues.push(`${platform.id}/${lang}: language switcher missing`);
      }
      const images = [...actual.matchAll(/!\[[^\]]*\]\([^)]+\)/g)].length;
      if (images < 5) issues.push(`${platform.id}/${lang}: expected >= 5 images, got ${images}`);
      if (!actual.includes("⭐") || !actual.includes("https://github.com/hongmaple0820/memloom")) {
        issues.push(`${platform.id}/${lang}: gentle star CTA missing`);
      }
      for (const needle of ["鸿枫", "hongmaple", "https://scale-os.hongmaple.top/", "2496155694@qq.com"]) {
        if (!actual.includes(needle)) issues.push(`${platform.id}/${lang}: missing author info ${needle}`);
      }
    }
  }
  return issues;
}

/** 赞助商：顶部横幅、赞助区与 README 三处同源，且必须明示返佣关系与上榜原则。 */
export const PATRON_HTML_IDS = [
  "patronStrip", "patronStripLink", "patronStripName", "patronStripText",
  "patronStripDots", "patronStripClose", "patronWall", "patronPolicyList",
  "patronDisclosure", "patronStripRestore",
];
export const PATRON_I18N_KEYS = [
  "navPatrons", "patronStripK", "patronStripAria", "patronStripLinkAria",
  "patronStripMore", "patronStripCloseAria", "patronBadge", "patronsTitle",
  "patronsSub", "patronsRailV", "patronsRailNote", "patronPolicyTitle",
  "patronCtaBtn", "patronRestore", "patronVisit",
];
export const PATRON_SCRIPT_NEEDLES = [
  "MEMLOOM_SPONSORS", "renderPatronStrip", "renderPatronWall", "startPatronRotation",
  "stopPatronRotation", "memloom.patronStrip", "sponsored noopener",
  "(prefers-reduced-motion: reduce)",
];

export function validatePatrons({ html, siteJs, css, sponsors, docs }) {
  const issues = [];
  const h = String(html || "");
  const js = String(siteJs || "");
  const styles = String(css || "");

  if (!h.includes('id="patrons"')) issues.push("patrons section #patrons missing");
  for (const id of PATRON_HTML_IDS) if (!h.includes(`id="${id}"`)) issues.push(`patrons missing id:${id}`);
  if (!h.includes('href="#patrons"')) issues.push("patrons nav/footer entry missing");
  const sponsorsAt = h.indexOf('src="./sponsors.js"');
  const siteAt = h.indexOf('src="./site.js"');
  if (sponsorsAt < 0) issues.push("html missing sponsors.js");
  else if (siteAt >= 0 && sponsorsAt > siteAt) issues.push("sponsors.js must load before site.js");

  for (const needle of PATRON_SCRIPT_NEEDLES) {
    if (!js.includes(needle)) issues.push(`site.js missing patron behavior: ${needle}`);
  }
  for (const key of PATRON_I18N_KEYS) {
    const count = (js.match(new RegExp(`\\b${key}:\\s*["']`, "g")) || []).length;
    if (count < 2) issues.push(`patrons i18n key missing in en/zh: ${key}`);
  }
  for (const cls of [".patron-strip {", ".patron-strip-close {", ".patron-card {"]) {
    if (!styles.includes(cls)) issues.push(`site.css missing patron style: ${cls}`);
  }

  const patrons = sponsors && Array.isArray(sponsors.patrons) ? sponsors.patrons : [];
  if (!patrons.length) issues.push("sponsors.js declares no patrons");
  const disclosure = (sponsors && sponsors.disclosure) || {};
  // 可见披露文案应使用自然语言明示合作伙伴/赞助关系（实际链接 rel="sponsored noopener" 由 site.js 渲染契约校验）。
  if (!/(?:合作伙伴|赞助|推广|返佣|rel=["']sponsored["'])/i.test(String(disclosure.zh || ""))) {
    issues.push("sponsors.js disclosure.zh must disclose partnership or sponsorship clearly");
  }
  if (!/(?:partner|sponsor|affiliate|rel=["']sponsored["'])/i.test(String(disclosure.en || ""))) {
    issues.push("sponsors.js disclosure.en must disclose partnership or sponsorship clearly");
  }
  const principles = (sponsors && sponsors.principles) || {};
  for (const lang of ["zh", "en"]) {
    if (!Array.isArray(principles[lang]) || principles[lang].length < 3) {
      issues.push(`sponsors.js principles.${lang} needs >= 3 entries`);
    }
  }
  if (Array.isArray(principles.zh) && Array.isArray(principles.en) && principles.zh.length !== principles.en.length) {
    issues.push("sponsors.js principles zh/en length drift");
  }

  patrons.forEach((patron, index) => {
    const label = patron && patron.id ? patron.id : `patrons[${index}]`;
    if (!patron || !patron.id || !patron.name || !patron.monogram) {
      issues.push(`${label}: missing id/name/monogram`);
      return;
    }
    if (!/^https:\/\//.test(String(patron.url || ""))) issues.push(`${label}: url must be https`);
    if (!String(patron.domain || "")) issues.push(`${label}: missing domain label`);
    for (const lang of ["zh", "en"]) {
      if (!patron.tagline || !patron.tagline[lang]) issues.push(`${label}: missing tagline.${lang}`);
      if (!patron.note || !patron.note[lang]) issues.push(`${label}: missing note.${lang}`);
      if (!patron.cta || !patron.cta[lang]) issues.push(`${label}: missing cta.${lang}`);
      const points = patron.points && patron.points[lang];
      if (!Array.isArray(points) || points.length < 3) issues.push(`${label}: points.${lang} needs >= 3 entries`);
    }
    if (patron.points && Array.isArray(patron.points.zh) && Array.isArray(patron.points.en) &&
      patron.points.zh.length !== patron.points.en.length) {
      issues.push(`${label}: points zh/en length drift`);
    }
  });

  const first = patrons[0] || {};
  for (const [name, text] of Object.entries(docs || {})) {
    if (!text) {
      issues.push(`patrons missing doc: ${name}`);
      continue;
    }
    if (first.url && !text.includes(first.url)) issues.push(`patrons ${name} missing sponsor link`);
    if (!text.includes("#patrons")) issues.push(`patrons ${name} missing site section link`);
    if (first.name && !text.includes(first.name)) issues.push(`patrons ${name} missing sponsor name`);
    if (!/rel=["']sponsored["']|返佣|affiliate/i.test(text)) issues.push(`patrons ${name} must disclose the sponsored or affiliate link`);
  }
  return issues;
}

export function checkPatrons(root = REPO_ROOT) {
  return validatePatrons({
    html: read(root, "docs/index.html"),
    siteJs: read(root, "docs/site.js"),
    css: read(root, "docs/site.css"),
    sponsors: evaluateGlobal(read(root, "docs/sponsors.js"), "MEMLOOM_SPONSORS"),
    docs: {
      "README.md": read(root, "README.md"),
      ".github/README.md": read(root, ".github/README.md"),
    },
  });
}

/** 全局搜索：masthead 入口 + 弹层 DOM + 键盘/焦点契约 + 复用静态索引。 */
export const SITE_SEARCH_IDS = [
  "siteSearch", "siteSearchOpen", "siteSearchInput", "siteSearchResults", "siteSearchStatus",
  "siteSearchClose", "siteSearchClear", "siteSearchScopes", "siteSearchBackdrop", "siteSearchAdvanced",
];
export const SITE_SEARCH_I18N_KEYS = [
  "searchOpen", "searchOpenAria", "searchOpenShortcut", "searchGlobalLabel", "searchGlobalPlaceholder",
  "searchScopeAria", "searchScopeAll", "searchScopePage", "searchScopeDocs", "searchCloseAria",
  "searchKeysHint", "searchAdvanced", "searchSectionGroup", "searchDocsGroup", "searchIdleGlobal",
  "searchStatusGlobal", "searchNoHits",
];
export const SITE_SEARCH_SCRIPT_NEEDLES = [
  "sectionIndex", "collectSectionHits", "collectDocHits", "renderSiteSearch", "renderSiteSearchScopes",
  "openSiteSearch", "closeSiteSearch", "bindSiteSearch", "MEMLOOM_DOC_SEARCH",
  "aria-activedescendant", "e.ctrlKey", "e.metaKey", "key === \"k\"", "search-open",
];

export function validateSiteSearch({ html, siteJs, css }) {
  const issues = [];
  const h = String(html || "");
  const js = String(siteJs || "");
  const styles = String(css || "");

  if (!h.includes('aria-modal="true"')) issues.push("site-search dialog must declare aria-modal");
  if (!h.includes('role="combobox"')) issues.push("site-search input must use the combobox role");
  for (const id of SITE_SEARCH_IDS) if (!h.includes(`id="${id}"`)) issues.push(`site-search missing id:${id}`);

  const openTag = /<button[^>]*id="siteSearchOpen"[^>]*>/i.exec(h)?.[0] || "";
  if (!/aria-haspopup="dialog"/.test(openTag)) issues.push("site-search trigger must declare aria-haspopup=dialog");
  if (!/data-i18n-aria-label=/.test(openTag)) issues.push("site-search trigger needs a bilingual aria-label");
  if (!/data-i18n-title=/.test(openTag)) issues.push("site-search trigger needs a bilingual title (shortcut hint)");

  for (const needle of SITE_SEARCH_SCRIPT_NEEDLES) {
    if (!js.includes(needle)) issues.push(`site.js missing site-search behavior: ${needle}`);
  }
  for (const key of SITE_SEARCH_I18N_KEYS) {
    const count = (js.match(new RegExp(`\\b${key}:\\s*["']`, "g")) || []).length;
    if (count < 2) issues.push(`site-search i18n key missing in en/zh: ${key}`);
  }
  for (const cls of [".site-search {", ".site-search-dialog {", ".site-search-result {", "body.search-open"]) {
    if (!styles.includes(cls)) issues.push(`site.css missing site-search style: ${cls}`);
  }
  if (!/@media\s+print\s*\{[\s\S]*?\.site-search/.test(styles)) issues.push("site-search must stay hidden when printing");
  return issues;
}

export function checkSiteSearch(root = REPO_ROOT) {
  return validateSiteSearch({
    html: read(root, "docs/index.html"),
    siteJs: read(root, "docs/site.js"),
    css: read(root, "docs/site.css"),
  });
}

/* ------------------------------------------------------------------ */
/* 顶栏二级菜单：主栏只允许放高频入口，其余必须进 #navMenu 面板。          */
/* 之前 13 个链接排在一行，1400px 就截断；窄屏还直接看不到，所以把          */
/* "主栏条目数" 与 "面板是否收录全部锚点" 都写成契约。                     */
/* ------------------------------------------------------------------ */
export const NAV_PRIMARY_ANCHORS = [
  "#architecture", "#studio", "#features", "#install", "#agents", "#cli",
];
export const NAV_MENU_ANCHORS = [
  "#architecture", "#studio", "#features", "#install", "#agents", "#cli",
  "#learn", "#roadmap", "#changelog", "#license", "#patrons", "#community", "#faq", "#guestbook",
];

export function validateNavMenu({ html, siteJs, css }) {
  const issues = [];
  const barStart = html.indexOf('<nav class="nav"');
  const barEnd = html.indexOf("</nav>", barStart);
  const menuStart = html.indexOf('id="navMenu"');
  const menuEnd = html.indexOf('<div class="controls">', menuStart);
  if (barStart < 0 || barEnd < 0) return ["顶栏缺少 <nav class=\"nav\">"];
  if (menuStart < 0 || menuEnd < 0) return ["缺少 #navMenu 二级面板"];

  const bar = html.slice(barStart, barEnd);
  const menu = html.slice(menuStart, menuEnd);

  if (!html.includes('id="navMore"')) issues.push("missing id:navMore（二级菜单触发按钮）");
  if (!/aria-expanded="false"/.test(bar)) issues.push("navMore 必须声明初始 aria-expanded=\"false\"");
  if (!bar.includes('aria-controls="navMenu"')) issues.push("navMore 必须用 aria-controls 指向 navMenu");

  for (const anchor of NAV_PRIMARY_ANCHORS) {
    if (!bar.includes(`href="${anchor}"`)) issues.push(`主栏缺少高频入口 ${anchor}`);
  }
  const leaked = NAV_MENU_ANCHORS.filter((a) => !NAV_PRIMARY_ANCHORS.includes(a) && bar.includes(`href="${a}"`));
  if (leaked.length) {
    issues.push(`主栏又塞回了低频入口（会把顶栏挤爆）：${leaked.join(", ")} 请移入 #navMenu`);
  }
  for (const anchor of NAV_MENU_ANCHORS) {
    if (!menu.includes(`href="${anchor}"`)) issues.push(`二级菜单缺少 ${anchor}：面板必须是完整站点目录`);
  }
  if (!menu.includes('data-i18n-aria-label="navMenuAria"')) {
    issues.push("navMenu 需要双语的 aria-label（navMenuAria）");
  }

  for (const needle of ["navMore", "navMenu", "ArrowDown", "hashchange", "matchMedia"]) {
    if (!siteJs.includes(needle)) issues.push(`site.js 缺少二级菜单逻辑：${needle}`);
  }
  if (!siteJs.includes("bindNavMenu")) issues.push("boot() 未绑定 bindNavMenu");

  for (const selector of [".nav-more {", ".nav-menu {", ".nav-menu[hidden] {"]) {
    if (!css.includes(selector)) issues.push(`site.css 缺少 ${selector}`);
  }
  if (!/@media \(max-width: 1000px\)/.test(css)) {
    issues.push("缺少 1000px 折叠断点：窄屏必须整体收起为主栏按钮");
  }
  if (!/\.nav a \{ display: none; \}/.test(css)) {
    issues.push("1000px 以下必须隐藏主栏链接，只留 MENU 按钮");
  }
  if (!/@media print[\s\S]*\.nav-menu \{ display: none; \}/.test(css)) {
    issues.push("打印样式必须隐藏 .nav-menu");
  }

  return issues;
}

export function checkNavMenu(root = REPO_ROOT) {
  return validateNavMenu({
    html: read(root, "docs/index.html"),
    siteJs: read(root, "docs/site.js"),
    css: read(root, "docs/site.css"),
  });
}

/* ------------------------------------------------------------------ */
/* 缓存错配：HTML 每次回源、CSS/JS 却被 CDN 缓存 4 小时，就会出现         */
/* 「新 HTML + 旧样式」。曾经因此让顶栏搜索控件退化成一个大黑圆。          */
/* ------------------------------------------------------------------ */
export const STAMP_WORKFLOWS = [
  [".github/workflows/deploy-cloudflare-pages.yml", "Cloudflare Pages"],
  [".github/workflows/pages.yml", "GitHub Pages"],
];

export function validateCacheBusting({ headers, stampScript, workflows = {}, html }) {
  const issues = [];

  for (const rule of ["/*.html", "/*.css", "/*.js"]) {
    if (!headers.includes(rule)) {
      issues.push(`docs/_headers 缺少 ${rule} 的规则：文档类资源必须回源校验`);
    }
  }
  if (!/max-age=0/.test(headers)) {
    issues.push("docs/_headers 必须对 HTML/CSS/JS 声明 max-age=0，否则旧样式会在浏览器里存活");
  }
  if (!/must-revalidate/.test(headers)) {
    issues.push("docs/_headers 必须声明 must-revalidate，CDN 才能每次都回源确认");
  }
  if (!/\/screenshots\/\*/.test(headers)) {
    issues.push("docs/_headers 未给 /screenshots/* 长缓存：图片按文件名寻址，应保持 immutable");
  }

  if (!/createHash/.test(stampScript)) {
    issues.push("scripts/stamp-assets.mjs 必须按文件内容哈希生成戳记");
  }
  if (!/\?v=/.test(stampScript)) {
    issues.push("scripts/stamp-assets.mjs 必须把 ?v= 写进本地资源 URL");
  }

  for (const [rel, label] of STAMP_WORKFLOWS) {
    const body = workflows[rel];
    if (body === undefined) {
      issues.push(`缺少部署工作流 ${rel}`);
      continue;
    }
    if (!/node scripts\/stamp-assets\.mjs/.test(body)) {
      issues.push(`${label} 部署前没有执行 node scripts/stamp-assets.mjs：会继续踩缓存错配`);
    }
  }

  if (/\?v=[0-9a-f]{6,}/.test(html)) {
    issues.push("docs/index.html 不能提交 ?v= 戳记：戳记由部署步骤生成，否则门禁校验的不是线上那份文件");
  }
  if (!/class="ctl-icon"[^>]*width="12"[^>]*height="12"/.test(html)) {
    issues.push("顶栏搜索图标必须带 SVG 表现属性宽高：CSS 未加载时不能退化成大黑圆");
  }

  return issues;
}

export function checkCacheBusting(root = REPO_ROOT) {
  const workflows = {};
  for (const [rel] of STAMP_WORKFLOWS) {
    workflows[rel] = exists(root, rel) ? read(root, rel) : undefined;
  }
  return validateCacheBusting({
    headers: exists(root, "docs/_headers") ? read(root, "docs/_headers") : "",
    stampScript: exists(root, "scripts/stamp-assets.mjs") ? read(root, "scripts/stamp-assets.mjs") : "",
    workflows,
    html: read(root, "docs/index.html"),
  });
}

export function runDocsHealth(root = REPO_ROOT) {
  const pkg = JSON.parse(read(root, "package.json"));
  const siteJs = read(root, "docs/site.js");
  const html = read(root, "docs/index.html");
  const siteCss = read(root, "docs/site.css");
  const releasesJs = read(root, "docs/releases.js");
  const guidesJs = read(root, "docs/guides.js");
  const manifestJs = read(root, "docs/docs-manifest.js");
  const searchIndexJs = read(root, "docs/docs-search-index.js");
  const releases = evaluateGlobal(releasesJs, "MEMLOOM_RELEASES");
  const guides = evaluateGlobal(guidesJs, "MEMLOOM_GUIDES");
  const manifest = evaluateGlobal(manifestJs, "MEMLOOM_DOCS");
  const searchIndex = evaluateGlobal(searchIndexJs, "MEMLOOM_DOC_SEARCH");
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
    ["docs-search-index", checkSearchIndex(root, manifest, searchIndex, html, siteJs)],
    ["guestbook-stats-contract", checkGuestbookAndStats(html, siteJs, guides)],
    ["star-ask", checkStarAsk(html)],
    ["quick-jump", checkQuickJump(html, siteJs, siteCss)],
    ["site-entries", checkSiteEntries(root)],
    ["site-search", checkSiteSearch(root)],
    ["nav-menu", checkNavMenu(root)],
    ["cache-busting", checkCacheBusting(root)],
    ["patrons", checkPatrons(root)],
    ["dual-deploy", checkDualDeploy(root)],
    ["plugin-readmes", checkPluginReadmes(root, pkg)],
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

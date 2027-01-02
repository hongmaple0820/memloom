import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  checkCacheBusting,
  checkCliCommands,
  checkNavMenu,
  checkDom,
  checkDualDeploy,
  checkGuestbookAndStats,
  checkManifestSync,
  checkPatrons,
  checkPluginReadmes,
  checkQuickJump,
  checkReleaseSync,
  checkSearchIndex,
  checkSiteEntries,
  checkSiteSearch,
  checkStarAsk,
  runDocsHealth,
  validateDualDeployTexts,
  validateCacheBusting,
  validateNavMenu,
  validatePatrons,
  validateSiteEntries,
  validateSiteSearch,
  MIRROR_SITE,
  PRIMARY_SITE,
} from "./docs-health.mjs";
import { DOC_SOURCES, indexMarkdown, sha256 } from "./docs-pages.mjs";
import { PLUGIN_README_PLATFORMS, renderPluginReadme } from "./plugin-readme.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

function evalWindow(script) {
  const sandbox = {};
  new Function("window", script)(sandbox);
  return sandbox;
}

test("docs:health passes every contract against the current worktree", () => {
  const result = runDocsHealth(ROOT);
  assert.deepEqual(result.checks.filter((c) => !c.ok), [], "all docs health checks must pass");
});

test("dual-deploy gate requires GitHub Pages, Cloudflare custom domain, secrets and CI-first guards", () => {
  assert.deepEqual(checkDualDeploy(ROOT), []);
  const pkg = JSON.parse(read("package.json"));
  const base = {
    deploySite: read("scripts/deploy-site.mjs"),
    setupSecrets: read("scripts/setup-secrets.mjs"),
    cfWorkflow: read(".github/workflows/deploy-cloudflare-pages.yml"),
    releaseScript: read("scripts/release.mjs"),
    releasePs1: read("release.ps1"),
    pagesWorkflow: read(".github/workflows/pages.yml"),
    pkg,
  };
  assert.deepEqual(validateDualDeployTexts(base), []);
  assert.deepEqual(validateDualDeployTexts({ ...base, cfWorkflow: base.cfWorkflow.replace("wrangler-action@v3", "wrangler-action@v4") }), []);
  assert.ok(validateDualDeployTexts({ ...base, cfWorkflow: base.cfWorkflow.replace("wrangler-action@v3", "wrangler-action@v2") })
    .some((i) => i.includes("missing wrangler-action")));
  assert.ok(validateDualDeployTexts({ ...base, cfWorkflow: "" }).some((i) => i.includes("dual-deploy missing: cfWorkflow")));
  assert.ok(validateDualDeployTexts({ ...base, deploySite: base.deploySite.replaceAll("--pages-domain", "") })
    .some((i) => i.includes("--pages-domain")));
  assert.ok(validateDualDeployTexts({ ...base, releaseScript: base.releaseScript.replaceAll("verifyGithubReleaseAssets", "") })
    .some((i) => i.includes("verifyGithubReleaseAssets")));
});

test("site-entries gate lists both Cloudflare primary and GitHub Pages mirror in footer and docs", () => {
  assert.deepEqual(checkSiteEntries(ROOT), []);
  const base = {
    html: read("docs/index.html"),
    siteJs: read("docs/site.js"),
    guides: evalWindow(read("docs/guides.js")).MEMLOOM_GUIDES,
    docs: {
      "README.md": read("README.md"),
      ".github/README.md": read(".github/README.md"),
      "docs/RELEASE.md": read("docs/RELEASE.md"),
    },
  };
  assert.deepEqual(validateSiteEntries(base), []);
  assert.ok(validateSiteEntries({ ...base, docs: { ...base.docs, "README.md": "primary only" } })
    .some((i) => i.includes("README.md missing mirror")));
  assert.ok(validateSiteEntries({ ...base, html: base.html.replaceAll(MIRROR_SITE, "") })
    .some((i) => i.includes("footer missing mirror")));
  assert.ok(validateSiteEntries({ ...base, siteJs: base.siteJs.replace(/siteMirrorLabel:\s*["'][^"']*["'],?/g, "") })
    .some((i) => i.includes("i18n key missing in en/zh: siteMirrorLabel")));
  assert.ok(validateSiteEntries({ ...base, guides: { ...base.guides, sitePrimary: "https://example.com/" } })
    .some((i) => i.includes("guides.sitePrimary drifted")));
  assert.ok(validateSiteEntries({ ...base, guides: { ...base.guides, siteMirror: PRIMARY_SITE } })
    .some((i) => i.includes("guides.siteMirror drifted")));
});

test("patrons gate keeps the sponsor strip templated, disclosed and mirrored in both READMEs", () => {  assert.deepEqual(checkPatrons(ROOT), []);
  const sponsors = evalWindow(read("docs/sponsors.js")).MEMLOOM_SPONSORS;
  const base = {
    html: read("docs/index.html"),
    siteJs: read("docs/site.js"),
    css: read("docs/site.css"),
    sponsors,
    docs: {
      "README.md": read("README.md"),
      ".github/README.md": read(".github/README.md"),
    },
  };
  assert.deepEqual(validatePatrons(base), []);

  const clone = () => JSON.parse(JSON.stringify(sponsors));
  const noDisclosure = clone();
  noDisclosure.disclosure.zh = "感谢支持";
  assert.ok(validatePatrons({ ...base, sponsors: noDisclosure }).some((i) => i.includes("disclosure.zh")));

  const noEnDisclosure = clone();
  noEnDisclosure.disclosure.en = "Thanks for the support.";
  assert.ok(validatePatrons({ ...base, sponsors: noEnDisclosure }).some((i) => i.includes("disclosure.en")));

  const noMonogram = clone();
  delete noMonogram.patrons[0].monogram;
  assert.ok(validatePatrons({ ...base, sponsors: noMonogram }).some((i) => i.includes("missing id/name/monogram")));

  const insecure = clone();
  insecure.patrons[0].url = "http://example.com/";
  assert.ok(validatePatrons({ ...base, sponsors: insecure }).some((i) => i.includes("url must be https")));

  const thinPoints = clone();
  thinPoints.patrons[0].points.zh = thinPoints.patrons[0].points.zh.slice(0, 2);
  assert.ok(validatePatrons({ ...base, sponsors: thinPoints }).some((i) => i.includes("points.zh needs >= 3")));

  assert.ok(validatePatrons({ ...base, html: base.html.replaceAll('id="patronStripClose"', 'id="patronStripDismiss"') })
    .some((i) => i.includes("missing id:patronStripClose")));
  assert.ok(validatePatrons({ ...base, siteJs: base.siteJs.replaceAll("sponsored noopener", "") })
    .some((i) => i.includes("sponsored noopener")));
  assert.ok(validatePatrons({ ...base, css: base.css.replace(".patron-card {", ".sponsor-card {") })
    .some((i) => i.includes("missing patron style")));
  assert.ok(validatePatrons({ ...base, docs: { ...base.docs, "README.md": "no sponsor here" } })
    .some((i) => i.includes("README.md missing sponsor link")));
});

test("global site search gate keeps the palette, shortcuts and shared index wired", () => {
  assert.deepEqual(checkSiteSearch(ROOT), []);
  const base = {
    html: read("docs/index.html"),
    siteJs: read("docs/site.js"),
    css: read("docs/site.css"),
  };
  assert.deepEqual(validateSiteSearch(base), []);

  assert.ok(validateSiteSearch({ ...base, html: base.html.replace('id="siteSearchInput"', 'id="siteSearchField"') })
    .some((i) => i.includes("missing id:siteSearchInput")));
  assert.ok(validateSiteSearch({ ...base, html: base.html.replace('aria-haspopup="dialog"', '') })
    .some((i) => i.includes("aria-haspopup")));
  assert.ok(validateSiteSearch({ ...base, html: base.html.replace('role="combobox"', 'role="searchbox"') })
    .some((i) => i.includes("combobox")));
  assert.ok(validateSiteSearch({ ...base, siteJs: base.siteJs.replace('key === "k"', 'key === "f"') })
    .some((i) => i.includes('key === "k"')));
  assert.ok(validateSiteSearch({ ...base, siteJs: base.siteJs.replace(/searchNoHits:\s*["'][^"']*["'],?/g, "") })
    .some((i) => i.includes("i18n key missing in en/zh: searchNoHits")));
  assert.ok(validateSiteSearch({ ...base, css: base.css.replaceAll(".site-search-dialog {", ".site-search-panel {") })
    .some((i) => i.includes("missing site-search style")));
});

test("nav-menu gate keeps the masthead short and the panel a complete index", () => {
  assert.deepEqual(checkNavMenu(ROOT), []);
  const base = {
    html: read("docs/index.html"),
    siteJs: read("docs/site.js"),
    css: read("docs/site.css"),
  };
  assert.deepEqual(validateNavMenu(base), []);

  // 主栏塞回低频入口 → 视为回归（历史故障：13 个链接在 1400px 被截断）
  const crowded = base.html.replace(
    '<a href="#cli" data-i18n="navCli">CLI</a>',
    '<a href="#cli" data-i18n="navCli">CLI</a><a href="#learn" data-i18n="navLearn">Learn</a>',
  );
  assert.ok(validateNavMenu({ ...base, html: crowded }).some((i) => i.includes("挤爆")));

  assert.ok(validateNavMenu({ ...base, html: base.html.replace('id="navMore"', 'id="navOpen"') })
    .some((i) => i.includes("missing id:navMore")));
  assert.ok(validateNavMenu({ ...base, html: base.html.replace('aria-controls="navMenu"', "") })
    .some((i) => i.includes("aria-controls")));
  assert.ok(validateNavMenu({ ...base, html: base.html.replace('<a href="#patrons" data-i18n="navPatrons">Patrons</a>', "") })
    .some((i) => i.includes("#patrons")));
  assert.ok(validateNavMenu({ ...base, css: base.css.replace(".nav a { display: none; }", ".nav a { display: inline-flex; }") })
    .some((i) => i.includes("只留 MENU 按钮")));
  assert.ok(validateNavMenu({ ...base, siteJs: base.siteJs.replaceAll("bindNavMenu", "noopBind") })
    .some((i) => i.includes("bindNavMenu")));
});

test("cache-busting gate keeps assets revalidating and stamped at deploy time", () => {
  assert.deepEqual(checkCacheBusting(ROOT), []);
  const base = {
    headers: read("docs/_headers"),
    stampScript: read("scripts/stamp-assets.mjs"),
    workflows: {
      ".github/workflows/deploy-cloudflare-pages.yml": read(".github/workflows/deploy-cloudflare-pages.yml"),
      ".github/workflows/pages.yml": read(".github/workflows/pages.yml"),
    },
    html: read("docs/index.html"),
  };
  assert.deepEqual(validateCacheBusting(base), []);

  assert.ok(validateCacheBusting({ ...base, headers: base.headers.replace("/*.css", "/*.style") })
    .some((i) => i.includes("/*.css")));
  assert.ok(validateCacheBusting({ ...base, headers: base.headers.replaceAll("max-age=0", "max-age=14400") })
    .some((i) => i.includes("max-age=0")));
  assert.ok(validateCacheBusting({ ...base, stampScript: base.stampScript.replace(/createHash/g, "toString") })
    .some((i) => i.includes("内容哈希")));
  assert.ok(validateCacheBusting({
    ...base,
    workflows: {
      ...base.workflows,
      ".github/workflows/pages.yml": base.workflows[".github/workflows/pages.yml"].replace("node scripts/stamp-assets.mjs", "echo skipped"),
    },
  }).some((i) => i.includes("GitHub Pages")));
  assert.ok(validateCacheBusting({ ...base, html: base.html.replace('src="./site.js"', 'src="./site.js?v=deadbeef"') })
    .some((i) => i.includes("?v=")));
  assert.ok(validateCacheBusting({ ...base, html: base.html.replace('width="12" height="12" ', "") })
    .some((i) => i.includes("大黑圆")));
});

test("bilingual tutorials / FAQ have one source and point at real documents", () => {
  const tutorials = read("TUTORIALS.md");
  const faq = read("FAQ.md");
  const guides = evalWindow(read("docs/guides.js")).MEMLOOM_GUIDES;
  const manifest = evalWindow(read("docs/docs-manifest.js")).MEMLOOM_DOCS;
  const slugs = new Set(manifest.docs.map((d) => d.slug));

  assert.ok(tutorials.includes("Node.js >= 20"));
  for (const marker of ["### 前置条件", "### 命令", "### 预期结果", "### 注意事项"]) {
    assert.equal(tutorials.split(marker).length - 1, 4, `${marker} must appear in all four scenarios`);
  }
  assert.ok(faq.includes("### Q1.") && faq.includes("### Q12."));
  assert.ok(guides.learn.length >= 4 && guides.learn.length <= 6);
  assert.ok(guides.faq.length >= 6);
  for (const card of guides.learn) {
    assert.ok(slugs.has(card.docSlug), `${card.id} points to a real document`);
    assert.ok(card.steps.every((s) => s.command.length > 0));
  }
  for (const item of guides.faq) {
    assert.ok(item.qZh && item.qEn && item.aZh && item.aEn);
  }
});

test("Markdown reader escapes HTML, strips script URLs and rewrites document links", () => {
  const renderer = evalWindow(read("docs/docs-reader.js")).MEMLOOM_DOC_RENDERER;
  const rendered = renderer.renderMarkdown(
    '# Hello\n\n[bad](javascript:alert(1))\n\n<img src="x" onerror="alert(1)">\n\n```js\nconst a = "<b>";\n```\n\n[README](./README.md)\n',
    { slugForPath: (p) => (p === "README.md" ? "readme" : "") },
  );
  assert.ok(rendered.html.includes("<h1"));
  assert.ok(rendered.html.includes("#doc/readme"));
  assert.ok(rendered.html.includes("&lt;img"));
  assert.ok(!rendered.html.includes("<script"));
  assert.ok(!rendered.html.includes("javascript:"));
  assert.ok(!/<img\b/.test(rendered.html), "raw HTML must stay escaped");
  assert.ok(rendered.html.includes("&lt;b&gt;"));
  assert.equal(rendered.headings.length, 1);
});

test("negative checks fail on version drift, unregistered commands and stale manifests", () => {
  const pkg = JSON.parse(read("package.json"));
  const html = read("docs/index.html");
  const siteJs = read("docs/site.js");
  const releases = evalWindow(read("docs/releases.js")).MEMLOOM_RELEASES;
  const manifest = evalWindow(read("docs/docs-manifest.js")).MEMLOOM_DOCS;
  const baseInput = {
    pkgVersion: pkg.version,
    siteJs,
    releases,
    manifest,
    html,
    changelog: read("CHANGELOG.md"),
    roadmap: read("ROADMAP.md"),
    readmeZh: read("README.md"),
    readmeEn: read(".github/README.md"),
  };
  assert.deepEqual(checkReleaseSync(baseInput), []);
  assert.ok(checkReleaseSync({ ...baseInput, releases: { ...releases, current: "0.0.0" } })
    .some((issue) => issue.includes("releases.js current")));

  const cliSource = read("src/cli.ts");
  assert.deepEqual(checkCliCommands({ "TUTORIALS.md": read("TUTORIALS.md") }, cliSource, pkg.engines), []);
  assert.ok(checkCliCommands(
    { "TUTORIALS.md": "npx -y @hongmaple0820/memloom frobnicate --all" },
    cliSource,
    pkg.engines,
  ).some((issue) => issue.includes("unregistered command")));

  const brokenManifest = {
    ...manifest,
    docs: manifest.docs.map((d, i) => (i === 0 ? { ...d, hash: sha256("tampered") } : d)),
  };
  assert.ok(checkManifestSync(ROOT, brokenManifest).some((issue) => issue.includes("content hash stale")));
});

test("guestbook / Vercount contracts stay real and reject a missing fallback endpoint", () => {
  const html = read("docs/index.html");
  const siteJs = read("docs/site.js");
  const guides = evalWindow(read("docs/guides.js")).MEMLOOM_GUIDES;
  assert.deepEqual(checkGuestbookAndStats(html, siteJs, guides), []);
  assert.ok(checkGuestbookAndStats(html, siteJs.replace("https://cn.vercount.one/js", ""), guides)
    .some((issue) => issue.includes("cn.vercount.one")));
  // 统计属于 hero 的 HUD 仪表块，不许退回页脚或散落各处
  assert.ok(checkGuestbookAndStats(html.replace('class="spec-live"', 'class="site-pulse"'), siteJs, guides)
    .some((issue) => issue.includes("spec-live")));
  const duplicatedInFooter = html.replace("<p class=\"copyright", '<div id="sitePulse"></div><p class="copyright');
  assert.ok(checkGuestbookAndStats(duplicatedInFooter, siteJs, guides)
    .some((issue) => issue.includes("页脚不要再放一份")));
  assert.ok(html.includes('id="guestbookList"'));
  assert.ok(html.includes('id="vercount_value_site_uv"'));
  // 在线人数与今日访客：Worker 主路径 + PubNub 回退缺一不可，页面浏览量不许回流 HUD
  assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll("initWorkerPresence", "noop"), guides)
    .some((issue) => issue.includes("presence logic missing:initWorkerPresence")));
  assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll("stats.hongmaple.top", "example.invalid"), guides)
    .some((issue) => issue.includes("presence logic missing:stats.hongmaple.top")));
  assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll("occupancy", "noop"), guides)
    .some((issue) => issue.includes("presence logic missing:occupancy")));
  assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll("initPresence", "noop"), guides)
    .some((issue) => issue.includes("presence logic missing:initPresence")));
  assert.ok(checkGuestbookAndStats(html.replace('id="hudOnline"', 'id="hudOnlineGone"'), siteJs, guides)
    .some((issue) => issue.includes("hudOnline")));
  // GitHub Star：shields 主端点 / GitHub API 回退 / 初始化函数缺一不可，读数必须收在 HUD 里
  for (const needle of ["img.shields.io/github/stars/", "stargazers_count", "initStars"]) {
    assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll(needle, "noop"), guides)
      .some((issue) => issue.includes(`star logic missing:${needle}`)), `missing ${needle} must fail the gate`);
  }
  assert.ok(checkGuestbookAndStats(html.replace('id="hudStars"', 'id="hudStarsGone"'), siteJs, guides)
    .some((issue) => issue.includes("hudStars")));
  assert.ok(checkGuestbookAndStats(`${html}<span id="vercount_value_page_pv"></span>`, siteJs, guides)
    .some((issue) => issue.includes("PAGE VIEWS")));
  // 计数器状态机要自愈：数字晚到能翻回可用态，切语言不能把脚注改回"不可用"
  for (const needle of ["pulseNoteText", "lateWatch", "syncPulseNote", "counterHostTrusted"]) {
    assert.ok(checkGuestbookAndStats(html, siteJs.replaceAll(needle, "noop"), guides)
      .some((issue) => issue.includes(needle)), `missing ${needle} must fail the gate`);
  }
  const noResync = siteJs.replace("syncPulseNote();", "");
  assert.notEqual(noResync, siteJs);
  assert.ok(checkGuestbookAndStats(html, noResync, guides)
    .some((issue) => issue.includes("applyLang 必须调用 syncPulseNote()")));
  assert.equal(new Set(DOC_SOURCES.map((d) => d.slug)).size, DOC_SOURCES.length);
});

test("star ask gate requires masthead, hero and footer-band CTAs with live count placeholders", () => {
  const html = read("docs/index.html");
  assert.deepEqual(checkStarAsk(html), []);
  for (const id of ["mastStar", "heroStar", "starBandBtn"]) {
    assert.ok(checkStarAsk(html.replace(`id="${id}"`, `id="${id}Gone"`))
      .some((issue) => issue.includes(`star CTA missing:${id}`)), `missing ${id} must fail the gate`);
  }
  const noCounts = html.replaceAll("data-star-count", "data-x");
  assert.ok(checkStarAsk(noCounts).some((issue) => issue.includes("star count placeholders")));
  const hardcoded = html.replace(/(data-star-count[^>]*>)&#8212;/, "$19,999");
  assert.notEqual(hardcoded, html);
  assert.ok(checkStarAsk(hardcoded).some((issue) => issue.includes("neutral dash")));
  const wrongTarget = html.replace(/id="heroStar"([^>]*)href="[^"]*"/, 'id="heroStar"$1href="https://example.com/nope"');
  assert.ok(checkStarAsk(wrongTarget).some((issue) => issue.includes("must link to the repo")));
});

test("search indexer ignores code-fence hashes and keeps heading ordinals aligned with the reader", () => {
  const markdown = "# Title\n\nIntro.\n\n```bash\n# not a heading\nmemloom setup\n```\n\n## Install\n\nRun it.\n";
  const sections = indexMarkdown(markdown);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].heading, "Title");
  assert.equal(sections[0].headingIndex, 0);
  assert.ok(sections[0].text.includes("memloom setup"), "code body stays searchable");
  assert.equal(sections[1].heading, "Install");
  assert.equal(sections[1].headingIndex, 1);

  const renderer = evalWindow(read("docs/docs-reader.js")).MEMLOOM_DOC_RENDERER;
  for (const doc of DOC_SOURCES.filter((d) => d.path.endsWith(".md"))) {
    const content = read(doc.path);
    const rendered = renderer.renderMarkdown(content, {});
    assert.ok(rendered.html.includes('data-heading-index="0"'), `${doc.slug} headings carry data-heading-index`);
    for (const section of indexMarkdown(content)) {
      const heading = rendered.headings.find((h) => h.index === section.headingIndex);
      assert.ok(heading, `${doc.slug}: headingIndex ${section.headingIndex} (${section.heading}) resolves in the reader`);
    }
  }
});

test("search index contract fails on stale sections, hash drift and platform drift", () => {
  const html = read("docs/index.html");
  const siteJs = read("docs/site.js");
  const manifest = evalWindow(read("docs/docs-manifest.js")).MEMLOOM_DOCS;
  const searchIndex = evalWindow(read("docs/docs-search-index.js")).MEMLOOM_DOC_SEARCH;

  assert.deepEqual(checkSearchIndex(ROOT, manifest, searchIndex, html, siteJs), []);

  const stale = {
    ...searchIndex,
    docs: searchIndex.docs.map((doc, i) =>
      i === 0
        ? { ...doc, sections: doc.sections.map((s, j) => (j === 0 ? { ...s, text: "tampered" } : s)) }
        : doc),
  };
  assert.ok(checkSearchIndex(ROOT, manifest, stale, html, siteJs).some((issue) => issue.includes("sections stale")));

  const drifted = {
    ...searchIndex,
    docs: searchIndex.docs.map((doc, i) => (i === 0 ? { ...doc, hash: sha256("drifted") } : doc)),
  };
  assert.ok(checkSearchIndex(ROOT, manifest, drifted, html, siteJs).some((issue) => issue.includes("hash out of sync")));

  assert.ok(checkSearchIndex(ROOT, manifest, { ...searchIndex, version: "0.0.0" }, html, siteJs)
    .some((issue) => issue.includes("search index version")));
  assert.ok(checkSearchIndex(ROOT, manifest, { ...searchIndex, platforms: searchIndex.platforms.slice(1) }, html, siteJs)
    .some((issue) => issue.includes("platforms drifted")));

  const lateHtml = html
    .replace(/^\s*<script src="\.\/docs-search-index\.js"><\/script>\r?\n/m, "")
    .replace('<script src="./site.js"></script>', '<script src="./site.js"></script>\n  <script src="./docs-search-index.js"></script>');
  assert.ok(checkDom(lateHtml).some((issue) => issue.includes("must load before site.js")));
  assert.ok(checkDom(html.replace(/id="docSearchInput"/, 'id="docSearchInputBroken"'))
    .some((issue) => issue.includes("missing id:docSearchInput")));
});

test("quick jump top/bottom contract requires buttons, bilingual labels and print/reduced-motion fallbacks", () => {
  const html = read("docs/index.html");
  const siteJs = read("docs/site.js");
  const css = read("docs/site.css");
  assert.deepEqual(checkQuickJump(html, siteJs, css), []);
  assert.ok(checkQuickJump(html.replace(/id="jumpTop"/, 'id="jumpTopBroken"'), siteJs, css)
    .some((issue) => issue.includes("jumpTop")));
  assert.ok(checkQuickJump(html, siteJs, css.replace(".quick-jump {", ".quick-jump-broken {"))
    .some((issue) => issue.includes("fixed")));
});

test("platform plugin READMEs are bilingual, image-rich, attributed, and in sync", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(checkPluginReadmes(ROOT, pkg), []);
  const platform = PLUGIN_README_PLATFORMS[0];
  const en = renderPluginReadme(platform, "en", { version: pkg.version });
  const zh = renderPluginReadme(platform, "zh", { version: pkg.version });
  assert.notEqual(en, zh);
  for (const text of [en, zh]) {
    assert.ok(text.includes(pkg.version));
    assert.ok(text.includes("鸿枫 (hongmaple)"));
    assert.ok(text.includes("2496155694@qq.com"));
    assert.ok(text.includes("⭐"));
    assert.ok((text.match(/!\[[^\]]*\]\([^)]+\)/g) || []).length >= 5);
  }
  assert.ok(en.includes("README.zh-CN.md") && zh.includes("](README.md)"));
});

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** 发布目录里预渲染的文档清单；源文件永远留在仓库根，避免 file:// CORS 与 Pages 只发 docs/ 的问题。 */
export const DOC_SOURCES = [
  { slug: "tutorials", path: "TUTORIALS.md", titleZh: "教程", titleEn: "Tutorials" },
  { slug: "faq", path: "FAQ.md", titleZh: "常见问题", titleEn: "FAQ" },
  { slug: "readme", path: "README.md", titleZh: "项目说明", titleEn: "README" },
  { slug: "roadmap", path: "ROADMAP.md", titleZh: "更新路线图", titleEn: "Roadmap" },
  { slug: "changelog", path: "CHANGELOG.md", titleZh: "版本更新说明", titleEn: "Changelog" },
  { slug: "license", path: "LICENSE", titleZh: "开源协议", titleEn: "License" },
  { slug: "release", path: "docs/RELEASE.md", titleZh: "发版指南", titleEn: "Release guide" },
];

export function normalizeEol(text) {
  return String(text || "").replace(/\r\n/g, "\n");
}

export function sha256(text) {
  return createHash("sha256").update(normalizeEol(text), "utf8").digest("hex");
}

export function readPackageVersion(root = REPO_ROOT) {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
}

/** 站内检索只覆盖使用型文档；源码协议正文不参与检索，避免噪音与体积膨胀。 */
export const SEARCH_EXCLUDED_SLUGS = new Set(["license"]);

/** 平台筛选的单一数据源：标签随索引一起下发，前端不再重复维护。 */
export const SEARCH_PLATFORMS = [
  { id: "antigravity", label: "Google Antigravity", patterns: [/antigravity/i] },
  { id: "zcode", label: "ZCode (Z.ai)", patterns: [/zcode/i, /z\.ai/i] },
  { id: "dsh", label: "DeepSeek Harness (DSH)", patterns: [/deepseek\s+harness/i, /\bdsh\b/i] },
  { id: "magpie", label: "Magpie", patterns: [/magpie/i] },
  { id: "orca", label: "Orca", patterns: [/\borca\b/i] },
  { id: "claude", label: "Claude Code", patterns: [/claude\s+code/i, /claude-code/i, /\bclaude\b/i] },
  { id: "codex", label: "OpenAI Codex", patterns: [/codex/i] },
  { id: "opencode", label: "OpenCode", patterns: [/opencode/i] },
  { id: "codebuddy", label: "CodeBuddy", patterns: [/codebuddy/i] },
  { id: "workbuddy", label: "WorkBuddy", patterns: [/workbuddy/i] },
  { id: "gemini", label: "Gemini CLI", patterns: [/gemini/i] },
  { id: "cursor", label: "Cursor", patterns: [/\bcursor\b/i] },
  { id: "trae", label: "Trae", patterns: [/\btrae\b/i] },
];

const SEARCH_TEXT_LIMIT = 1600;

function markdownToPlain(markdown) {
  return String(markdown || "")
    .replace(/^\s*(```|~~~)[^\n]*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<((?:https?:\/\/)[^>]+)>/g, "$1")
    // 只清理已知 HTML 标签，保留 CLI 占位符（如 <dir> / <id>），它们对检索有用。
    .replace(/<\/?(?:p|div|span|img|a|br|hr|sub|sup|strong|em|b|i|u|s|table|thead|tbody|tr|td|th|details|summary|code|pre|kbd|blockquote|ul|ol|li|h[1-6])\b[^>]*>/gi, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ")
    .replace(/[*_~|]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function sectionTags(text) {
  const platforms = [];
  for (const platform of SEARCH_PLATFORMS) {
    if (platform.patterns.some((pattern) => pattern.test(text))) platforms.push(platform.id);
  }
  const versions = new Set();
  // 协议版本（License v2.0 / 许可协议 v2.0）不是产品版本，先剔除再识别。
  const versionText = text.replace(/(?:license|许可协议)\s*v?\d+(?:\.\d+)*/gi, " ");
  // 只认 `vX.Y...` 或完整三段 `X.Y.Z`，避免把 "Skill Market 2.0" 这类营销文案当版本号。
  for (const match of versionText.matchAll(/(?:^|[^0-9.a-z])(?:v(\d+\.\d+(?:\.\d+)?)|(\d+\.\d+\.\d+))(?![0-9.])/gi)) {
    versions.add(match[1] || match[2]);
  }
  return { platforms, versions: [...versions] };
}

/**
 * 把一篇 Markdown 拆成按标题分段的检索条目：标题 + 纯文本 + 平台/版本标签。
 * headingIndex 是该标题在全文（含 h5/h6 与代码围栏外）中的序号，与阅读器渲染出的标题一一对应，
 * 前端点击结果后用它精确定位到标题，不依赖容易重复的 slug。
 */
export function indexMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let heading = "";
  let headingIndex = -1;
  let ordinal = -1;
  let fence = "";
  let buffer = [];

  const flush = () => {
    const text = markdownToPlain(buffer.join("\n")).replace(/\s+/g, " ").trim().slice(0, SEARCH_TEXT_LIMIT);
    const head = heading.replace(/\s+/g, " ").trim();
    // 只有标题没有正文的段落（下面紧跟子标题）不产生可读摘要，直接跳过。
    if (text && headingIndex >= 0) {
      const tags = sectionTags(`${head} ${text}`);
      sections.push({ heading: head, headingIndex, text, platforms: tags.platforms, versions: tags.versions });
    }
    buffer = [];
  };

  for (const line of lines) {
    const fenceMatch = /^\s*(```|~~~)/.exec(line);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1];
      else if (line.trim().indexOf(fence) === 0) fence = "";
      // 围栏行本身保留，markdownToPlain 会去掉围栏符号但保留代码内容。
      if (headingIndex >= 0) buffer.push(line);
      continue;
    }
    if (fence) {
      if (headingIndex >= 0) buffer.push(line);
      continue;
    }
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) {
      ordinal += 1;
      const level = match[1].length;
      if (level <= 4) {
        flush();
        heading = markdownToPlain(match[2]);
        headingIndex = ordinal;
      } else if (headingIndex >= 0) {
        // h5/h6 不单独成段，正文归入最近的上级段落，但序号仍要消耗，保证与渲染器一致。
        buffer.push(match[2]);
      }
      continue;
    }
    if (headingIndex >= 0) buffer.push(line);
  }
  flush();
  return sections;
}

/** 与 docs/pages 同步生成的站内检索索引，写入独立 JS 文件供浏览器直接读取。 */
export function buildSearchIndex(root, docs) {
  const selected = docs.filter((doc) => !SEARCH_EXCLUDED_SLUGS.has(doc.slug));
  const index = {
    version: readPackageVersion(root),
    platforms: SEARCH_PLATFORMS.map(({ id, label }) => ({ id, label })),
    docs: selected.map((doc) => ({
      slug: doc.slug,
      hash: doc.hash,
      titleZh: doc.titleZh,
      titleEn: doc.titleEn,
      sections: indexMarkdown(doc.content),
    })),
  };
  writeFileSync(
    join(root, "docs", "docs-search-index.js"),
    "window.MEMLOOM_DOC_SEARCH = " + JSON.stringify(index, null, 2) + ";\n",
    "utf8",
  );
  return index;
}

/**
 * 生成清单与每篇文档的静态 JS 数据。不写入时间戳，保证相同输入生成完全相同产物。
 */
export function generateDocsPages(root = REPO_ROOT) {
  const pagesDir = join(root, "docs", "pages");
  mkdirSync(pagesDir, { recursive: true });

  const version = readPackageVersion(root);
  const pages = DOC_SOURCES.map((item) => {
    const absolute = join(root, item.path);
    if (!existsSync(absolute)) throw new Error(`文档源文件不存在: ${item.path}`);
    const content = normalizeEol(readFileSync(absolute, "utf8"));
    const hash = sha256(content);
    writeFileSync(
      join(pagesDir, `${item.slug}.js`),
      "window.MEMLOOM_DOC_PAGES = window.MEMLOOM_DOC_PAGES || {};\n" +
        `window.MEMLOOM_DOC_PAGES[${JSON.stringify(item.slug)}] = ${JSON.stringify(content)};\n`,
      "utf8",
    );
    return { ...item, hash, content };
  });
  const docs = pages.map(({ content, ...rest }) => rest);

  const wanted = new Set(DOC_SOURCES.map((d) => `${d.slug}.js`));
  for (const file of readdirSync(pagesDir)) {
    if (file.endsWith(".js") && !wanted.has(file)) {
      // 过期页面残留会让用户看到旧协议 / 旧文档，生成时直接清理。
      unlinkSync(join(pagesDir, file));
    }
  }

  writeFileSync(
    join(root, "docs", "docs-manifest.js"),
    "window.MEMLOOM_DOCS = " + JSON.stringify({ version, docs }, null, 2) + ";\n",
    "utf8",
  );
  const search = buildSearchIndex(root, pages);
  return { version, docs, search };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = generateDocsPages();
  console.log(`✓ 已预渲染 ${result.docs.length} 篇文档 (v${result.version})，检索索引包含 ${result.search.docs.length} 篇`);
}

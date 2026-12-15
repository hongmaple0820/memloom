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

export function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function readPackageVersion(root = REPO_ROOT) {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
}

/**
 * 生成清单与每篇文档的静态 JS 数据。不写入时间戳，保证相同输入生成完全相同产物。
 */
export function generateDocsPages(root = REPO_ROOT) {
  const pagesDir = join(root, "docs", "pages");
  mkdirSync(pagesDir, { recursive: true });

  const version = readPackageVersion(root);
  const docs = DOC_SOURCES.map((item) => {
    const absolute = join(root, item.path);
    if (!existsSync(absolute)) throw new Error(`文档源文件不存在: ${item.path}`);
    const content = readFileSync(absolute, "utf8");
    const hash = sha256(content);
    writeFileSync(
      join(pagesDir, `${item.slug}.js`),
      "window.MEMLOOM_DOC_PAGES = window.MEMLOOM_DOC_PAGES || {};\n" +
        `window.MEMLOOM_DOC_PAGES[${JSON.stringify(item.slug)}] = ${JSON.stringify(content)};\n`,
      "utf8",
    );
    return { ...item, hash };
  });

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
  return { version, docs };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = generateDocsPages();
  console.log(`✓ 已预渲染 ${result.docs.length} 篇文档 (v${result.version})`);
}

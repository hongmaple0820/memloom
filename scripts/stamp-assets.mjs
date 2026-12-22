#!/usr/bin/env node
/**
 * 给 docs/ 里的本地静态资源加内容戳记（cache busting）。
 *
 * 背景：站点是零构建的静态 HTML，`site.css` / `site.js` 这类文件名在每次发版时
 * 都不变，CDN 直接吃 `max-age` 缓存。曾经因此出现过「新 HTML + 旧 site.css」的
 * 错配——顶栏搜索控件拿不到样式，SVG 放大镜退化成大黑圆。
 *
 * 做法：部署前扫一遍 docs 下的 *.html，把 `href="./a.css"` / `src="./b.js"`
 * 改写成带 `?v=<文件内容前 8 位哈希>` 的形式。内容变 → URL 变 → 缓存自然失效；
 * 内容不变 → URL 不变 → 缓存继续命中。
 *
 * 只在 CI 部署步骤里执行，仓库里的 HTML 保持干净（不影响任何门禁的正则断言）。
 * 幂等：已有的 `?v=` 会被替换而不是叠加。
 *
 * 用法：node scripts/stamp-assets.mjs [--dry-run]
 */

import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const DOCS = path.join(ROOT, "docs");
const DRY_RUN = process.argv.includes("--dry-run");

/** 只戳本地相对资源；外链、data: 和不存在的文件一律放过。 */
const ATTR_RE = /(href|src)="\.\/([^"?#]+\.(?:css|js))(?:\?v=[0-9a-f]+)?"/g;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      files.push(...(await walk(full)));
    } else if (entry.name.endsWith(".html")) {
      files.push(full);
    }
  }
  return files;
}

async function hashOf(file) {
  try {
    const buf = await readFile(file);
    return createHash("sha256").update(buf).digest("hex").slice(0, 8);
  } catch (error) {
    return "";
  }
}

async function main() {
  const guard = await stat(DOCS).catch(() => null);
  if (!guard || !guard.isDirectory()) {
    console.error(`✗ 找不到 docs 目录：${DOCS}`);
    process.exit(1);
  }

  const pages = await walk(DOCS);
  let rewritten = 0;
  let stamped = 0;
  const missing = new Set();

  for (const page of pages) {
    const html = await readFile(page, "utf8");
    const rewrites = new Map();

    for (const match of html.matchAll(ATTR_RE)) {
      const [, , rel] = match;
      if (rewrites.has(rel)) continue;
      const abs = path.resolve(path.dirname(page), rel);
      const hash = await hashOf(abs);
      if (!hash) {
        missing.add(path.relative(ROOT, abs));
        continue;
      }
      rewrites.set(rel, hash);
    }

    if (!rewrites.size) continue;

    const next = html.replace(ATTR_RE, (whole, attr, rel) => {
      const hash = rewrites.get(rel);
      return hash ? `${attr}="./${rel}?v=${hash}"` : whole;
    });

    stamped += rewrites.size;
    if (next !== html) {
      rewritten += 1;
      if (!DRY_RUN) await writeFile(page, next);
      console.log(`  ${DRY_RUN ? "would stamp" : "stamped"} ${path.relative(ROOT, page)} (${rewrites.size} assets)`);
    }
  }

  if (missing.size) {
    console.warn(`⚠ 以下引用找不到对应文件，已跳过：\n    ${[...missing].join("\n    ")}`);
  }
  if (!rewritten) {
    console.log("✓ 所有本地资源戳记已是最新，无需改写");
    return;
  }
  console.log(`✓ ${DRY_RUN ? "预演" : "完成"}：${rewritten} 个 HTML、${stamped} 处资源引用${DRY_RUN ? "（未写盘）" : ""}`);
}

main().catch((error) => {
  console.error(`✗ 资源戳记失败：${error && error.message ? error.message : error}`);
  process.exit(1);
});

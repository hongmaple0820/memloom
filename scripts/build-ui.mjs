import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uiDir = path.join(rootDir, "ui");
const outDir = path.join(rootDir, "dist", "ui");

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function buildUi() {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const result = await esbuild.build({
    entryPoints: [path.join(uiDir, "src", "main.tsx")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    format: "iife",
    target: ["es2022"],
    platform: "browser",
    charset: "utf8",
    jsx: "automatic",
    jsxImportSource: "preact",
    write: false,
  });

  const rawJsCode = result.outputFiles[0]?.text;
  if (!rawJsCode) {
    throw new Error("esbuild produced empty workbench bundle");
  }
  // Escape invisible / zero-width / bidi Unicode chars (e.g. Zod v4 Persian locale U+200C ZWNJ)
  // so security scanners do not flag bundled UI artifacts as hidden text while keeping UTF-8 CJK intact.
  const jsCode = rawJsCode.replace(
    /[\u00AD\u034F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

  const cssCode = fs.readFileSync(path.join(uiDir, "workbench.css"), "utf8");
  const htmlTemplate = fs.readFileSync(path.join(uiDir, "workbench.html"), "utf8");
  const bootSplash = fs.readFileSync(path.join(uiDir, "boot-splash.html"), "utf8").trim();

  // Use function replacers so special $ sequences in minified JS are preserved literally
  const finalHtml = htmlTemplate
    .replace("<!--__MEMLOOM_BOOT__-->", () => bootSplash)
    .replace("/*__MEMLOOM_CSS__*/", () => cssCode)
    .replace("/*__MEMLOOM_JS__*/", () => jsCode);

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "workbench.html");
  fs.writeFileSync(outPath, finalHtml, "utf8");
  fs.writeFileSync(path.join(outDir, "workbench.css"), cssCode, "utf8");
  fs.writeFileSync(path.join(outDir, "workbench.js"), jsCode, "utf8");

  // Remove any stale sourcemaps and emit SHA-256 integrity manifest for tamper detection.
  for (const name of fs.readdirSync(outDir)) {
    if (name.endsWith(".map")) fs.unlinkSync(path.join(outDir, name));
  }
  const files = {};
  for (const fileName of ["workbench.html", "workbench.css", "workbench.js"]) {
    const buf = fs.readFileSync(path.join(outDir, fileName));
    files[fileName] = { bytes: buf.byteLength, sha256: sha256Hex(buf) };
  }
  const integrity = {
    version: pkg.version || "5.1.0",
    algorithm: "sha256",
    files,
  };
  fs.writeFileSync(path.join(outDir, "integrity.json"), `${JSON.stringify(integrity, null, 2)}\n`, "utf8");

  const kb = (Buffer.byteLength(finalHtml, "utf8") / 1024).toFixed(1);
  console.log(`Built MCP App bundle: ${outPath} (${kb} KiB) + integrity.json`);
}

buildUi().catch((err) => {
  console.error(err);
  process.exit(1);
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uiDir = path.join(rootDir, "ui");
const outDir = path.join(rootDir, "dist", "ui");

async function buildUi() {
  const result = await esbuild.build({
    entryPoints: [path.join(uiDir, "src", "main.tsx")],
    bundle: true,
    minify: true,
    format: "iife",
    target: ["es2022"],
    platform: "browser",
    charset: "utf8",
    jsx: "automatic",
    jsxImportSource: "preact",
    write: false,
  });

  const jsCode = result.outputFiles[0]?.text;
  if (!jsCode) {
    throw new Error("esbuild produced empty workbench bundle");
  }

  const cssCode = fs.readFileSync(path.join(uiDir, "workbench.css"), "utf8");
  const htmlTemplate = fs.readFileSync(path.join(uiDir, "workbench.html"), "utf8");

  // Use function replacers so special $ sequences in minified JS are preserved literally
  const finalHtml = htmlTemplate
    .replace("/*__MEMLOOM_CSS__*/", () => cssCode)
    .replace("/*__MEMLOOM_JS__*/", () => jsCode);

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "workbench.html");
  fs.writeFileSync(outPath, finalHtml, "utf8");
  fs.writeFileSync(path.join(outDir, "workbench.css"), cssCode, "utf8");
  fs.writeFileSync(path.join(outDir, "workbench.js"), jsCode, "utf8");

  const kb = (Buffer.byteLength(finalHtml, "utf8") / 1024).toFixed(1);
  console.log(`Built MCP App bundle: ${outPath} (${kb} KiB)`);
}

buildUi().catch((err) => {
  console.error(err);
  process.exit(1);
});

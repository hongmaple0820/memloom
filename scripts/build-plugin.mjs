import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { writePluginReadmes } from "./plugin-readme.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "dist", "plugin-bundle");
const binDir = path.join(outDir, "bin");
const uiOutDir = path.join(outDir, "ui");

function copyRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

/** 面板 HTML 模板：注入 shared boot splash，保证 magpie / orca 页与单文件 workbench 一致。 */
function writePanelHtml(templateRel, destPath) {
  const template = fs.readFileSync(path.join(rootDir, "ui", templateRel), "utf8");
  const bootSplash = fs.readFileSync(path.join(rootDir, "ui", "boot-splash.html"), "utf8").trim();
  const html = template.replace("<!--__MEMLOOM_BOOT__-->", () => bootSplash);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, html, "utf8");
}

const ESM_CJS_BANNER = `import { createRequire as __memloomCreateRequire } from "node:module";
const require = __memloomCreateRequire(import.meta.url);`;

async function buildPluginBundle() {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const version = pkgJson.version || "5.1.0";
  const BUILD_DEFINE = {
    __MEMLOOM_BUILD_VERSION__: JSON.stringify(version),
  };

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(uiOutDir, { recursive: true });

  // 1. Copy static plugin metadata, logo, rules, skills, and root LICENSE
  copyRecursive(path.join(rootDir, "plugin"), outDir);
  const rootLicense = path.join(rootDir, "LICENSE");
  if (fs.existsSync(rootLicense)) {
    fs.copyFileSync(rootLicense, path.join(outDir, "LICENSE"));
  }

  // 2. Copy built single-file Workbench UI HTML
  const builtHtml = path.join(rootDir, "dist", "ui", "workbench.html");
  if (!fs.existsSync(builtHtml)) {
    throw new Error(`Missing ${builtHtml}. Run build:ui first.`);
  }
  fs.copyFileSync(builtHtml, path.join(uiOutDir, "workbench.html"));

  // 3. Bundle self-contained MCP server binary (zero node_modules required at runtime)
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "mcp", "server.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(binDir, "memloom-mcp.mjs"),
  });

  // 4. Bundle lightweight self-contained Antigravity lifecycle hook runner
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "hooks", "antigravity.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(binDir, "memloom-hook.mjs"),
  });

  // 5. Write portable, self-contained mcp_config.json and hooks.json using ${PLUGIN_ROOT} & relative paths
  fs.writeFileSync(
    path.join(outDir, "mcp_config.json"),
    `${JSON.stringify(
      {
        mcpServers: {
          memloom: {
            command: "node",
            args: ["${PLUGIN_ROOT}/bin/memloom-mcp.mjs", "--agent", "antigravity"],
            env: {
              MEMLOOM_SOURCE_AGENT: "antigravity",
            },
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  fs.writeFileSync(
    path.join(outDir, "hooks.json"),
    `${JSON.stringify(
      {
        "memloom-lifecycle": {
          enabled: true,
          SessionStart: [
            {
              type: "command",
              command: "node ./bin/memloom-hook.mjs SessionStart",
              timeout: 15,
            },
          ],
          Stop: [
            {
              type: "command",
              command: "node ./bin/memloom-hook.mjs Stop",
              timeout: 15,
            },
          ],
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const mcpKb = (fs.statSync(path.join(binDir, "memloom-mcp.mjs")).size / 1024).toFixed(1);
  const hookKb = (fs.statSync(path.join(binDir, "memloom-hook.mjs")).size / 1024).toFixed(1);
  console.log(`Built self-contained plugin bundle: ${outDir} (mcp=${mcpKb} KiB, hook=${hookKb} KiB)`);

  const description =
    pkgJson.description ||
    "Zero-SQLite Cognitive & Procedural Memory OS with interactive workbench and multi-agent sync.";
  const pluginAuthor = pkgJson.author || { name: "鸿枫 (hongmaple)", url: "https://scale-os.hongmaple.top/" };
  const pluginHomepage = pkgJson.homepage || "https://hongmaple0820.github.io/memloom/";
  const pluginRepository = pkgJson.repository || { type: "git", url: "https://github.com/hongmaple0820/memloom.git" };
  const pluginLicense = "SEE LICENSE IN LICENSE";
  const skillsSrc = path.join(rootDir, "plugin", "skills");

  const writeJson = (filePath, value) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  };

  const seedRuntimeAssets = (destDir, includeHook = false) => {
    fs.rmSync(destDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(destDir, "bin"), { recursive: true });
    fs.mkdirSync(path.join(destDir, "ui"), { recursive: true });
    fs.copyFileSync(path.join(binDir, "memloom-mcp.mjs"), path.join(destDir, "bin", "memloom-mcp.mjs"));
    if (includeHook) {
      fs.copyFileSync(path.join(binDir, "memloom-hook.mjs"), path.join(destDir, "bin", "memloom-hook.mjs"));
    }
    fs.copyFileSync(builtHtml, path.join(destDir, "ui", "workbench.html"));
    if (fs.existsSync(rootLicense)) {
      fs.copyFileSync(rootLicense, path.join(destDir, "LICENSE"));
    }
    if (fs.existsSync(skillsSrc)) {
      copyRecursive(skillsSrc, path.join(destDir, "skills"));
    }
  };

  // 6. Emit ZCode native UI plugin bundle (.zcode-plugin/plugin.json + ui.surfaces)
  const zcodeOutDir = path.join(rootDir, "dist", "zcode-plugin");
  seedRuntimeAssets(zcodeOutDir, false);
  writeJson(path.join(zcodeOutDir, ".zcode-plugin", "plugin.json"), {
    name: "memloom",
    displayName: "Memloom",
    version,
    description,
    author: pluginAuthor,
    homepage: pluginHomepage,
    repository: pluginRepository,
    license: pluginLicense,
    skills: "skills",
    mcpServers: {
      memloom: {
        command: "node",
        args: ["bin/memloom-mcp.mjs", "--agent", "zcode"],
      },
    },
    ui: {
      surfaces: {
        workbench: {
          title: "Memloom Studio",
          server: "memloom",
          resourceUri: "ui://memloom/workbench.html",
        },
      },
    },
  });
  console.log(`Built ZCode plugin bundle: ${zcodeOutDir}`);

  // 7. Emit Claude Code plugin bundle (.claude-plugin/plugin.json + .mcp.json + hooks/hooks.json)
  const claudeOutDir = path.join(rootDir, "dist", "claude-plugin");
  seedRuntimeAssets(claudeOutDir, true);
  writeJson(path.join(claudeOutDir, ".claude-plugin", "plugin.json"), {
    name: "memloom",
    version,
    description,
    author: pluginAuthor,
    homepage: pluginHomepage,
    repository: pluginRepository,
    license: pluginLicense,
    skills: "skills",
  });
  writeJson(path.join(claudeOutDir, ".mcp.json"), {
    mcpServers: {
      memloom: {
        command: "node",
        args: ["${CLAUDE_PLUGIN_ROOT}/bin/memloom-mcp.mjs", "--agent", "claude-code"],
      },
    },
  });
  writeJson(path.join(claudeOutDir, "hooks", "hooks.json"), {
    hooks: {
      SessionStart: [
        {
          hooks: [
            {
              type: "command",
              command: 'node "${CLAUDE_PLUGIN_ROOT}/bin/memloom-hook.mjs" SessionStart --agent claude-code',
              timeout: 15,
            },
          ],
        },
      ],
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: 'node "${CLAUDE_PLUGIN_ROOT}/bin/memloom-hook.mjs" Stop --agent claude-code',
              timeout: 15,
            },
          ],
        },
      ],
    },
  });
  console.log(`Built Claude Code plugin bundle: ${claudeOutDir}`);

  // 8. Emit Codex plugin bundle (plugin.json + .codex-plugin/plugin.json + mcp.json)
  const codexOutDir = path.join(rootDir, "dist", "codex-plugin");
  seedRuntimeAssets(codexOutDir, false);
  const codexManifest = {
    name: "memloom",
    displayName: "Memloom",
    version,
    description,
    author: pluginAuthor,
    homepage: pluginHomepage,
    repository: pluginRepository,
    license: pluginLicense,
    skills: "skills",
    mcp: "mcp.json",
    extensions: {
      "com.openai": {
        displayName: "Memloom",
        category: "memory",
      },
    },
  };
  writeJson(path.join(codexOutDir, "plugin.json"), codexManifest);
  writeJson(path.join(codexOutDir, ".codex-plugin", "plugin.json"), codexManifest);
  writeJson(path.join(codexOutDir, "mcp.json"), {
    mcpServers: {
      memloom: {
        command: "node",
        args: ["bin/memloom-mcp.mjs", "--agent", "codex"],
      },
    },
  });
  console.log(`Built Codex plugin bundle: ${codexOutDir}`);

  // 9. Emit CodeBuddy / WorkBuddy plugin bundle (.codebuddy-plugin/plugin.json + .mcp.json + hooks/hooks.json)
  const codebuddyOutDir = path.join(rootDir, "dist", "codebuddy-plugin");
  seedRuntimeAssets(codebuddyOutDir, true);
  writeJson(path.join(codebuddyOutDir, ".codebuddy-plugin", "plugin.json"), {
    name: "memloom",
    displayName: "Memloom",
    version,
    description,
    author: pluginAuthor,
    homepage: pluginHomepage,
    repository: pluginRepository,
    license: pluginLicense,
    skills: "./skills",
    hooks: "./hooks/hooks.json",
    mcpServers: "./.mcp.json",
  });
  writeJson(path.join(codebuddyOutDir, ".mcp.json"), {
    mcpServers: {
      memloom: {
        command: "node",
        args: ["bin/memloom-mcp.mjs", "--agent", "codebuddy"],
      },
    },
  });
  writeJson(path.join(codebuddyOutDir, "hooks", "hooks.json"), {
    hooks: {
      SessionStart: [
        {
          hooks: [
            {
              type: "command",
              command: "node ./bin/memloom-hook.mjs SessionStart --agent codebuddy",
              timeout: 15,
            },
          ],
        },
      ],
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "node ./bin/memloom-hook.mjs Stop --agent codebuddy",
              timeout: 15,
            },
          ],
        },
      ],
    },
  });
  console.log(`Built CodeBuddy/WorkBuddy plugin bundle: ${codebuddyOutDir}`);

  const rootNotices = path.join(rootDir, "THIRD-PARTY-NOTICES.md");
  const sharedMeta = {
    license: "SEE LICENSE IN LICENSE",
    author: pkgJson.author || "鸿枫 (hongmaple)",
    publishConfig: { access: "public" },
    homepage: pkgJson.homepage || "https://hongmaple0820.github.io/memloom/",
    repository: pkgJson.repository || {
      type: "git",
      url: "https://github.com/hongmaple0820/memloom.git",
    },
    bugs: pkgJson.bugs || {
      url: "https://github.com/hongmaple0820/memloom/issues",
    },
  };

  // 10. Emit DSH Cordis bundle plugin (@hongmaple0820/dsh-memloom)
  const dshPkgName = "@hongmaple0820/dsh-memloom";
  const dshOutDir = path.join(rootDir, "dist", "dsh-plugin");
  fs.rmSync(dshOutDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dshOutDir, "lib"), { recursive: true });
  fs.mkdirSync(path.join(dshOutDir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(dshOutDir, "ui"), { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "dsh-bridge", "host.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*", "@deepseek-ai/cordis"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(dshOutDir, "lib", "index.js"),
  });
  const dshClientRes = await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "dsh-bridge", "client.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    write: false,
    platform: "browser",
    format: "cjs",
    target: ["es2022"],
    charset: "utf8",
    define: BUILD_DEFINE,
    external: ["react", "react-dom"],
  });
  const dshClientRaw = dshClientRes.outputFiles?.[0]?.text || "";
  const wrapDshClient = (moduleId) =>
    `window.__ModuleLoader__.load({\n  id: ${JSON.stringify(moduleId)},\n  factory: (require) => {\n    var module = { exports: {} };\n    var exports = module.exports;\n    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });\n${dshClientRaw}\n    return module.exports;\n  }\n});\n`;
  fs.writeFileSync(path.join(dshOutDir, "lib", "client.js"), wrapDshClient(dshPkgName), "utf8");

  // Emit root-package DSH bundle adapter (dist/dsh-root/) so installing @hongmaple0820/memloom directly in DSH works cleanly
  const rootPkgName = pkgJson.name || "@hongmaple0820/memloom";
  const dshRootDir = path.join(rootDir, "dist", "dsh-root");
  fs.rmSync(dshRootDir, { recursive: true, force: true });
  fs.mkdirSync(dshRootDir, { recursive: true });
  fs.writeFileSync(path.join(dshRootDir, "client.js"), wrapDshClient(rootPkgName), "utf8");
  fs.writeFileSync(
    path.join(dshRootDir, "cordis.patch.yml"),
    `- insert:\n    - id: memloom\n      name: '${rootPkgName}/dsh'\n`,
    "utf8",
  );

  fs.copyFileSync(path.join(binDir, "memloom-mcp.mjs"), path.join(dshOutDir, "bin", "memloom-mcp.mjs"));
  fs.copyFileSync(builtHtml, path.join(dshOutDir, "ui", "workbench.html"));
  if (fs.existsSync(rootLicense)) {
    fs.copyFileSync(rootLicense, path.join(dshOutDir, "LICENSE"));
  }
  if (fs.existsSync(rootNotices)) {
    fs.copyFileSync(rootNotices, path.join(dshOutDir, "THIRD-PARTY-NOTICES.md"));
  }
  writeJson(path.join(dshOutDir, "package.json"), {
    name: dshPkgName,
    version,
    description: "Memloom Cordis sidebar shell, RPC bridge & shared memory tools for DeepSeek Harness (100% shared vault across all Memloom agents).",
    ...sharedMeta,
    type: "module",
    keywords: ["deepseek-harness", "deepseek-harness-plugin", "dsh-plugin", "ai-agent", "memory", "memloom", "mnemon"],
    engines: {
      node: ">=20",
      dsh: ">=0.2.0-rc.2",
    },
    main: "./lib/index.js",
    exports: {
      ".": "./lib/index.js",
      "./client": "./lib/client.js",
      "./package.json": "./package.json",
      "./cordis.patch.yml": "./cordis.patch.yml",
    },
    files: ["lib", "bin", "ui", "assets", "cordis.patch.yml", "README.md", "README.zh-CN.md", "LICENSE", "THIRD-PARTY-NOTICES.md"],
    dsh: {
      bundle: {
        patch: "./cordis.patch.yml",
      },
      client: {
        inject: [
          "@deepseek-ai/dsh-client-connection",
          "@deepseek-ai/dsh-client-ui-layout",
          "@deepseek-ai/dsh-client-ui-sidebar",
        ],
        platform: "web",
      },
    },
    peerDependencies: {
      "@deepseek-ai/cordis": "^4.0.4",
      react: "^18.2.0 || ^19.0.0",
    },
    peerDependenciesMeta: {
      "@deepseek-ai/cordis": { optional: true },
      react: { optional: true },
    },
  });
  fs.writeFileSync(
    path.join(dshOutDir, "cordis.patch.yml"),
    `- insert:\n    - id: memloom\n      name: '${dshPkgName}'\n`,
    "utf8",
  );
  console.log(`Built DSH Cordis shell bundle (${dshPkgName}): ${dshOutDir}`);

  // 11. Emit OpenCode ESM plugin bundle (@hongmaple0820/opencode-memloom)
  const opencodePkgName = "@hongmaple0820/opencode-memloom";
  const opencodeOutDir = path.join(rootDir, "dist", "opencode-plugin");
  seedRuntimeAssets(opencodeOutDir, false);
  if (fs.existsSync(rootNotices)) {
    fs.copyFileSync(rootNotices, path.join(opencodeOutDir, "THIRD-PARTY-NOTICES.md"));
  }
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "opencode-magpie", "plugin.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(opencodeOutDir, "index.mjs"),
  });
  writeJson(path.join(opencodeOutDir, "package.json"), {
    name: opencodePkgName,
    version,
    description: "Memloom OpenCode plugin exposing shared memory tools, L0/L1 context injection, skills, and Browser Studio fallback.",
    ...sharedMeta,
    type: "module",
    main: "./index.mjs",
    exports: {
      ".": "./index.mjs",
      "./package.json": "./package.json",
    },
    files: ["index.mjs", "bin", "ui", "skills", "assets", "README.md", "README.zh-CN.md", "LICENSE", "THIRD-PARTY-NOTICES.md"],
    keywords: ["opencode", "opencode-plugin", "mcp", "memory", "memloom", "mnemon"],
    engines: { node: ">=20" },
  });
  console.log(`Built OpenCode plugin bundle (${opencodePkgName}): ${opencodeOutDir}`);

  // 12. Emit Magpie Page + Tools plugin bundle (@hongmaple0820/magpie-memloom)
  const magpiePkgName = "@hongmaple0820/magpie-memloom";
  const magpieOutDir = path.join(rootDir, "dist", "magpie-plugin");
  seedRuntimeAssets(magpieOutDir, false);
  if (fs.existsSync(rootNotices)) {
    fs.copyFileSync(rootNotices, path.join(magpieOutDir, "THIRD-PARTY-NOTICES.md"));
  }
  fs.copyFileSync(path.join(opencodeOutDir, "index.mjs"), path.join(magpieOutDir, "index.mjs"));
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "opencode-magpie", "magpie-hooks.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(magpieOutDir, "memloom.hooks.mjs"),
  });
  const magpiePageDir = path.join(magpieOutDir, "page");
  fs.mkdirSync(magpiePageDir, { recursive: true });
  writePanelHtml("magpie-page.html", path.join(magpiePageDir, "index.html"));
  fs.copyFileSync(path.join(rootDir, "dist", "ui", "workbench.css"), path.join(magpiePageDir, "style.css"));
  fs.copyFileSync(path.join(rootDir, "dist", "ui", "workbench.js"), path.join(magpiePageDir, "app.js"));
  fs.copyFileSync(path.join(rootDir, "ui", "magpie-icon.svg"), path.join(magpiePageDir, "icon.svg"));
  fs.writeFileSync(
    path.join(magpiePageDir, "live.js"),
    "globalThis.MemloomMagpieLive = null;\nglobalThis.MemloomMagpieDashboard = null;\nglobalThis.MemloomMagpieStudio = null;\n",
    "utf8",
  );
  writeJson(path.join(magpieOutDir, "package.json"), {
    name: magpiePkgName,
    version,
    description: "Memloom Cognitive & Procedural Memory page and shared tools plugin for Magpie (100% shared vault across all Memloom agents).",
    ...sharedMeta,
    type: "module",
    main: "./index.mjs",
    exports: {
      ".": "./index.mjs",
      "./package.json": "./package.json",
    },
    files: ["index.mjs", "memloom.hooks.mjs", "page", "bin", "ui", "skills", "assets", "README.md", "README.zh-CN.md", "LICENSE", "THIRD-PARTY-NOTICES.md"],
    keywords: ["magpie", "magpie-plugin", "magpie-page", "magpie-tools", "opencode-plugin", "memloom", "mnemon"],
    engines: {
      magpie: ">=0.1.1318",
      node: ">=20",
    },
    magpie: {
      page: {
        title: "Memloom Studio",
        titles: {
          zh: "Memloom 记忆台",
          "zh-TW": "Memloom 記憶台",
        },
        file: "page/index.html",
        icon: "page/icon.svg",
        service: {
          port: 19621,
          option: "studioPort",
        },
      },
      hooks: "./memloom.hooks.mjs",
      permissions: [],
      options: {
        lang: "auto",
        vaultHome: "",
        studioPort: 19621,
      },
    },
  });
  console.log(`Built Magpie plugin bundle (${magpiePkgName}): ${magpieOutDir}`);

  // 13. Emit Orca v2 native sidebar panel + trusted-worker plugin bundle (dist/orca-plugin)
  const orcaOutDir = path.join(rootDir, "dist", "orca-plugin");
  seedRuntimeAssets(orcaOutDir, false);
  if (fs.existsSync(rootNotices)) {
    fs.copyFileSync(rootNotices, path.join(orcaOutDir, "THIRD-PARTY-NOTICES.md"));
  }
  fs.mkdirSync(path.join(orcaOutDir, "worker"), { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "orca-bridge", "worker.ts")],
    bundle: true,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    drop: ["debugger"],
    platform: "node",
    format: "esm",
    target: ["node20"],
    charset: "utf8",
    external: ["node:*"],
    define: BUILD_DEFINE,
    banner: { js: ESM_CJS_BANNER },
    outfile: path.join(orcaOutDir, "worker", "main.mjs"),
  });
  const orcaPanelDir = path.join(orcaOutDir, "panel");
  fs.mkdirSync(orcaPanelDir, { recursive: true });
  writePanelHtml("orca-panel.html", path.join(orcaPanelDir, "index.html"));
  fs.copyFileSync(path.join(rootDir, "dist", "ui", "workbench.css"), path.join(orcaPanelDir, "style.css"));
  fs.copyFileSync(path.join(rootDir, "dist", "ui", "workbench.js"), path.join(orcaPanelDir, "app.js"));
  writeJson(path.join(orcaOutDir, "orca-plugin.json"), {
    $schema: "https://stablyai.github.io/orca/schemas/orca-plugin.v2.schema.json",
    manifestVersion: 2,
    id: "memloom",
    name: "Memloom",
    version,
    description,
    execution: "trusted-worker",
    pluginApi: 1,
    engines: {
      orca: ">=1.4.276",
    },
    main: "worker/main.mjs",
    skills: "skills",
    contributes: {
      panels: [
        {
          id: "studio",
          title: "Memloom Studio",
          entry: "panel/index.html",
          ui: "html",
        },
      ],
      mcpServers: [
        {
          name: "memloom",
          command: "npx",
          args: ["-y", "@hongmaple0820/memloom", "mcp", "--agent", "orca"],
        },
      ],
    },
    capabilities: [
      {
        kind: "workspace:read",
      },
    ],
  });
  console.log(`Built Orca plugin bundle: ${orcaOutDir}`);

  // 14. Emit bilingual, version-synced README.md + README.zh-CN.md and shared assets for every platform bundle
  const readmeBundles = writePluginReadmes(rootDir, { version });
  console.log(`Wrote bilingual READMEs + assets for ${readmeBundles.length} platform bundles: ${readmeBundles.join(", ")}`);
}

buildPluginBundle().catch((err) => {
  console.error(err);
  process.exit(1);
});

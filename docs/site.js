/* Memloom static site — zero dependencies, works from file:// */
(function () {
  "use strict";

  var REPO = "https://github.com/hongmaple0820/memloom";

  /* ------------------------------------------------------------------ */
  /* i18n                                                               */
  /* ------------------------------------------------------------------ */
  var I18N = {
    en: {
      navFeatures: "Features", navInstall: "Install", navAgents: "Agents",
      navCli: "CLI", navLicense: "License", navSponsor: "Sponsor",

      heroEyebrow: "Local-first · Zero-SQLite · 100% dsh-mnemon compatible",
      heroTitle: "Tiered cognitive &amp; procedural memory OS",
      heroLede: "Unify declarative, episodic and procedural memory in a pure-file vault — with a modular Preact Studio, a 12-agent switchboard and 8 self-contained platform plugin bundles.",
      heroCta: "Get started", heroGithub: "View on GitHub", heroSite: "Author website",
      statRuntime: "Runtime", statAgents: "AI agents", statBundles: "Plugin bundles", statSqlite: "SQLite databases",

      featuresTitle: "Core architecture",
      featuresSub: "Six building blocks that keep memory fast, portable and honest.",
      f1Title: "Pure-file vault",
      f1Body: "Zero SQLite. Reads and writes strict v1 <code>runtime/memories.json</code>, <code>USER.md</code> / <code>MEMORY.md</code> and frontmatter Markdown, with 1-click scope switching.",
      f2Title: "3-tier hybrid recall",
      f2Body: "Incremental BM25 + CJK bigrams + local vectors + wikilink spreading activation, with optional Ollama / OpenAI embeddings and pluggable remote providers.",
      f3Title: "Modular Preact Studio",
      f3Body: "Single-file CSP-clean Studio with a composable memory board, extension widgets, live SSE turn feed, bilingual i18n and light / dark / system themes.",
      f4Title: "Skill Market 2.0",
      f4Body: "Ledger, evals, 30-snapshot versioning and a non-regression gate, plus an open market with SHA-256 verification and multi-agent deployment.",
      f5Title: "Sync &amp; team packs",
      f5Body: "Base-ancestor 3-way merge over S3 SigV4, WebDAV, Git (plain or AES-256-GCM E2EE) and cloud folders, plus read-only <code>.mnemon/team/</code> packs.",
      f6Title: "Anti-Rot &amp; auto-update",
      f6Body: "Verifies paths, symbol anchors and Git churn, pauses stale projections, and keeps everything current through a configurable Auto-Update Center.",

      installTitle: "Interactive install",
      installSub: "Pick your host, copy the commands, and you are done.",
      installPick: "1. Choose your AI host",
      installOptions: "2. Options",
      optBuild: "Build before installing",
      optTest: "Run the test suite",
      optSetup: "Run one-click onboarding",
      codeTitle: "Terminal",
      copy: "Copy",
      installNote: "Native installers: <code>scripts/install.sh</code> (macOS / Linux) and <code>scripts/install.ps1</code> (Windows); prebuilt archives are attached to GitHub Releases.",

      agentsTitle: "12-agent ecosystem",
      agentsSub: "One memory vault, every coding agent you use.",
      thHost: "Host", thBundle: "Bundle / integration", thSurface: "UI surface &amp; capabilities",
      rowAnti: "Native MCP Apps embedded Studio + hooks + rules + skill",
      rowZ: "Native <code>.zcode-plugin/plugin.json</code> surfaces + MCP + hooks",
      rowDsh: "Cordis bridge + <code>srcDoc</code> iframe transport",
      rowMagpie: "Dual-tool ESM plugin + offline native page + MCP library",
      rowOpen: "ESM tools &amp; lifecycle plugin + MCP + browser Studio fallback",
      rowClaude: "<code>.claude-plugin</code> + hooks + MCP + browser Studio fallback",
      rowCodex: "MCP + hooks + browser Studio fallback",
      rowBuddy: "Hooks + MCP + browser Studio fallback",
      switchboard: "1-click Agent Switchboard",
      rowOthers: "Automated MCP / hook wiring + browser Studio fallback",

      cliTitle: "CLI reference",
      cliSub: "Everything is a command — and every command is copyable.",
      cliBuild: "Build &amp; test", cliSetup: "Onboarding", cliStudio: "Web Studio",
      cliScope: "Storage scope", cliPack: "Mnemon pack", cliAntiRot: "Anti-Rot scan",
      cliUpdate: "Auto update", cliUninstall: "Safe uninstall",

      licenseTitle: "Memloom Community License v1.0",
      licenseSub: "Noncommercial use is free. Commercial use needs a paid license from the author.",
      licFreeTitle: "✅ Free for noncommercial use",
      licFree1: "Study, research, experiments and personal projects",
      licFree2: "Classroom teaching and nonprofit organizations",
      licFree3: "Non-profit public demos, forks and modifications",
      licPaidTitle: "💼 Commercial use requires a license",
      licPaid1: "Selling, SaaS, paid hosting or bundling into paid products",
      licPaid2: "Ad or donation revenue sharing, paid training and client work",
      licPaid3: "Production deployment by any commercial organization",
      licAttr: "Mandatory attribution — keep the LICENSE file and credit the original author and upstream repository in at least two prominent places.",
      readLicense: "Read the full license",
      requestLicense: "Request a commercial license",

      sponsorTitle: "Support the project",
      sponsorSub: "Sponsorship is completely voluntary and never affects your rights under the noncommercial license.",
      sponsorWechat: "WeChat Pay", sponsorAlipay: "Alipay",
      contactEmail: "Email", contactSite: "Website", contactQq: "QQ group",
      qqNote: "The QQ group is for technical discussion only — for commercial licensing use email or the website.",

      faqTitle: "FAQ",
      faq1Q: "Does Memloom really avoid SQLite?",
      faq1A: "Yes. Everything lives in plain files: JSON indexes, Markdown notes with YAML frontmatter, and state folders. You can read, diff, back up and version the whole vault with ordinary tools.",
      faq2Q: "Can it coexist with dsh-mnemon?",
      faq2A: "It is designed for 100% compatibility. Memloom auto-mounts <code>~/.mnemon</code> when present and reads and writes the strict v1 runtime, documents and body formats while keeping its own state under <code>state/memloom/</code>.",
      faq3Q: "Do I need an API key?",
      faq3A: "No. Level-1 recall is fully local and key-free. Dense vectors and the background LLM worker are optional and work with a local Ollama instance or any OpenAI-compatible endpoint.",
      faq4Q: "How is the Studio displayed in my agent?",
      faq4A: "Hosts with embedded panel support render the Studio natively. Others automatically launch a detached singleton loopback Web Studio and return a browser URL.",
      faq5Q: "Can I use Memloom at work?",
      faq5A: "Commercial use requires a paid license. Email 2496155694@qq.com with your entity, use case, deployment model, expected revenue and license term.",

      footerNote: "Local-first tiered cognitive &amp; procedural memory OS. Built by 鸿枫 (hongmaple).",

      hints: {
        antigravity: "Installs the native MCP Apps bundle with embedded Studio, hooks, rules and skill.",
        zcode: "Installs the native ZCode plugin manifest with UI surfaces, MCP and hooks.",
        dsh: "Installs the Cordis bridge plugin used by DeepSeek Harness.",
        magpie: "Installs the dual-tool ESM plugin with an offline native page.",
        opencode: "Installs the OpenCode ESM tools and lifecycle plugin.",
        "claude-code": "Installs the Claude Code plugin with hooks and MCP.",
        codex: "Installs the Codex CLI MCP and hooks integration.",
        codebuddy: "Installs the WorkBuddy / CodeBuddy hooks and MCP integration."
      },
      hintDefault: "After installing, restart your host so it picks up the new MCP server."
    },

    zh: {
      navFeatures: "特性", navInstall: "安装", navAgents: "Agent 支持",
      navCli: "命令行", navLicense: "许可", navSponsor: "赞赏",

      heroEyebrow: "本地优先 · 零 SQLite · 100% 兼容 dsh-mnemon",
      heroTitle: "分层认知与程序性记忆 OS",
      heroLede: "在纯文件保险库中统一陈述性、情景与程序性记忆 —— 模块化 Preact Studio、12 个 Agent 切换台与 8 个自包含平台插件包。",
      heroCta: "开始安装", heroGithub: "在 GitHub 查看", heroSite: "作者官网",
      statRuntime: "运行环境", statAgents: "AI Agent", statBundles: "插件包", statSqlite: "SQLite 数据库",

      featuresTitle: "核心架构",
      featuresSub: "六个让记忆保持快速、可迁移且可信的构建模块。",
      f1Title: "纯文件保险库",
      f1Body: "零 SQLite。读写严格的 v1 <code>runtime/memories.json</code>、<code>USER.md</code> / <code>MEMORY.md</code> 与带 frontmatter 的 Markdown，并支持一键作用域切换。",
      f2Title: "三层混合召回",
      f2Body: "增量 BM25 + 中日韩二元组 + 本地向量 + wikilink 扩散激活，可选 Ollama / OpenAI 向量与可插拔远程提供方。",
      f3Title: "模块化 Preact Studio",
      f3Body: "单文件 CSP 干净的 Studio，含可组合记忆看板、扩展组件、实时 SSE 回合流、中英双语与亮/暗/跟随系统主题。",
      f4Title: "Skill Market 2.0",
      f4Body: "台账、评测、30 快照版本与非回归门控，并提供 SHA-256 校验与多 Agent 部署的开放技能市场。",
      f5Title: "云同步与团队包",
      f5Body: "基于基线祖先的三向合并，支持 S3 SigV4、WebDAV、Git（明文或 AES-256-GCM E2EE）与云文件夹，以及只读 <code>.mnemon/team/</code> 团队包。",
      f6Title: "Anti-Rot 与自动更新",
      f6Body: "校验路径、符号锚点与 Git 变更，暂停过期投影，并通过可配置的自动更新中心保持最新。",

      installTitle: "交互式安装",
      installSub: "选择你的宿主，复制命令即可完成。",
      installPick: "1. 选择 AI 宿主",
      installOptions: "2. 选项",
      optBuild: "安装前先构建",
      optTest: "运行测试套件",
      optSetup: "运行一键引导",
      codeTitle: "终端",
      copy: "复制",
      installNote: "原生安装脚本：<code>scripts/install.sh</code>（macOS / Linux）与 <code>scripts/install.ps1</code>（Windows）；预构建压缩包见 GitHub Releases。",

      agentsTitle: "12 Agent 生态",
      agentsSub: "一个记忆保险库，覆盖你使用的所有编程 Agent。",
      thHost: "宿主", thBundle: "插件包 / 集成", thSurface: "UI 界面与能力",
      rowAnti: "原生 MCP Apps 内嵌 Studio + Hooks + Rules + Skill",
      rowZ: "原生 <code>.zcode-plugin/plugin.json</code> 界面 + MCP + Hooks",
      rowDsh: "Cordis 桥 + <code>srcDoc</code> iframe 传输",
      rowMagpie: "双工具 ESM 插件 + 离线原生页 + MCP 库",
      rowOpen: "ESM 工具与生命周期插件 + MCP + 浏览器 Studio 降级",
      rowClaude: "<code>.claude-plugin</code> + Hooks + MCP + 浏览器 Studio 降级",
      rowCodex: "MCP + Hooks + 浏览器 Studio 降级",
      rowBuddy: "Hooks + MCP + 浏览器 Studio 降级",
      switchboard: "一键 Agent 切换台",
      rowOthers: "自动配置 MCP / Hook + 浏览器 Studio 降级",

      cliTitle: "命令行参考",
      cliSub: "一切皆命令 —— 每条命令都可一键复制。",
      cliBuild: "构建与测试", cliSetup: "一键引导", cliStudio: "Web Studio",
      cliScope: "存储作用域", cliPack: "Mnemon 包", cliAntiRot: "Anti-Rot 扫描",
      cliUpdate: "自动更新", cliUninstall: "安全卸载",

      licenseTitle: "Memloom 社区许可协议 v1.0",
      licenseSub: "非商业用途免费。商业用途需向作者取得付费授权。",
      licFreeTitle: "✅ 非商业用途免费",
      licFree1: "学习、研究、实验与个人项目",
      licFree2: "课堂教学与非营利组织",
      licFree3: "不盈利的公开演示、分支与修改",
      licPaidTitle: "💼 商业用途需授权",
      licPaid1: "售卖、SaaS、付费托管或打包进付费产品",
      licPaid2: "广告或打赏分成、收费培训与付费项目交付",
      licPaid3: "任何商业组织将其部署于生产环境",
      licAttr: "强制署名 —— 保留 LICENSE 文件，并在至少两处显著位置注明原作者与上游仓库。",
      readLicense: "阅读完整协议",
      requestLicense: "申请商业授权",

      sponsorTitle: "支持本项目",
      sponsorSub: "赞赏完全自愿，且绝不影响你在非商业许可下享有的任何权利。",
      sponsorWechat: "微信支付", sponsorAlipay: "支付宝",
      contactEmail: "邮箱", contactSite: "官网", contactQq: "QQ 群",
      qqNote: "QQ 群仅限技术交流 —— 商业授权请走邮箱或官网。",

      faqTitle: "常见问题",
      faq1Q: "Memloom 真的不用 SQLite 吗？",
      faq1A: "是的。一切都以纯文件保存：JSON 索引、带 YAML frontmatter 的 Markdown 笔记与状态目录。你可以用普通工具读取、对比、备份和版本化整个保险库。",
      faq2Q: "能与 dsh-mnemon 共存吗？",
      faq2A: "它专为 100% 兼容而设计。存在 <code>~/.mnemon</code> 时自动挂载，并读写严格的 v1 运行时、文档与正文格式，同时把自己的状态保存在 <code>state/memloom/</code> 下。",
      faq3Q: "需要 API Key 吗？",
      faq3A: "不需要。第一层召回完全本地且零密钥。稠密向量与后台 LLM Worker 是可选项，可使用本地 Ollama 或任意 OpenAI 兼容端点。",
      faq4Q: "Studio 在我的 Agent 里如何显示？",
      faq4A: "支持内嵌面板的宿主会原生渲染 Studio；其余宿主会自动启动单例回环 Web Studio 并返回浏览器地址。",
      faq5Q: "可以在公司里使用吗？",
      faq5A: "商业用途需要付费授权。请发送邮件至 2496155694@qq.com，说明使用主体、使用场景、部署形态、预期营收与授权期限。",

      footerNote: "本地优先的分层认知与程序性记忆 OS。由 鸿枫 (hongmaple) 构建。",

      hints: {
        antigravity: "安装原生 MCP Apps 插件包，含内嵌 Studio、Hooks、Rules 与 Skill。",
        zcode: "安装原生 ZCode 插件清单，含 UI 界面、MCP 与 Hooks。",
        dsh: "安装 DeepSeek Harness 使用的 Cordis 桥插件。",
        magpie: "安装双工具 ESM 插件，含离线原生页。",
        opencode: "安装 OpenCode ESM 工具与生命周期插件。",
        "claude-code": "安装 Claude Code 插件，含 Hooks 与 MCP。",
        codex: "安装 Codex CLI 的 MCP 与 Hooks 集成。",
        codebuddy: "安装 WorkBuddy / CodeBuddy 的 Hooks 与 MCP 集成。"
      },
      hintDefault: "安装完成后请重启宿主，以便加载新的 MCP 服务。"
    }
  };

  var state = {
    lang: "en",
    platform: "antigravity",
    opts: { build: true, test: true, setup: true }
  };

  function store(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* file:// or private mode */ }
  }
  function load(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ */
  /* Apply language                                                     */
  /* ------------------------------------------------------------------ */
  function applyLang(lang) {
    state.lang = lang === "zh" ? "zh" : "en";
    var dict = I18N[state.lang];
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (Object.prototype.hasOwnProperty.call(dict, key)) {
        nodes[i].innerHTML = dict[key];
      }
    }

    var langBtn = document.getElementById("langToggle");
    if (langBtn) langBtn.textContent = state.lang === "zh" ? "EN" : "中文";

    store("memloom.lang", state.lang);
    renderInstall();
  }

  /* ------------------------------------------------------------------ */
  /* Installer                                                          */
  /* ------------------------------------------------------------------ */
  function buildCommand() {
    var lines = [
      "git clone " + REPO + ".git",
      "cd memloom",
      "npm install"
    ];
    if (state.opts.build) lines.push("npm run build");
    if (state.opts.test) lines.push("npm test");
    if (state.opts.setup) lines.push("node dist/cli.js setup");
    lines.push("node dist/cli.js install-plugin " + state.platform);
    return lines.join("\n");
  }

  function renderInstall() {
    var codeEl = document.getElementById("installCode");
    if (!codeEl) return;
    codeEl.textContent = buildCommand();

    var hint = document.getElementById("installHint");
    if (hint) {
      var dict = I18N[state.lang];
      hint.textContent = (dict.hints && dict.hints[state.platform]) || dict.hintDefault;
    }
  }

  function bindInstaller() {
    var chips = document.querySelectorAll("#platformChips .chip");
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener("click", function () {
        for (var j = 0; j < chips.length; j++) chips[j].classList.remove("active");
        this.classList.add("active");
        state.platform = this.getAttribute("data-platform");
        renderInstall();
      });
    }

    function bindOpt(id, key) {
      var el = document.getElementById(id);
      if (!el) return;
      state.opts[key] = el.checked;
      el.addEventListener("change", function () {
        state.opts[key] = el.checked;
        renderInstall();
      });
    }
    bindOpt("optBuild", "build");
    bindOpt("optTest", "test");
    bindOpt("optSetup", "setup");
  }

  /* ------------------------------------------------------------------ */
  /* Copy                                                               */
  /* ------------------------------------------------------------------ */
  function copyText(text, button) {
    function done() {
      if (!button) return;
      var original = button.textContent;
      button.textContent = state.lang === "zh" ? "已复制" : "Copied";
      button.classList.add("copied");
      setTimeout(function () {
        button.textContent = original;
        button.classList.remove("copied");
      }, 1400);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(text, done); });
    } else {
      fallback(text, done);
    }
  }

  function fallback(text, done) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(area);
    done();
  }

  function bindCopy() {
    var installBtn = document.getElementById("copyInstall");
    if (installBtn) {
      installBtn.addEventListener("click", function () {
        var codeEl = document.getElementById("installCode");
        copyText(codeEl ? codeEl.textContent : "", installBtn);
      });
    }

    var buttons = document.querySelectorAll(".btn-copy[data-copy]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        copyText(this.getAttribute("data-copy"), this);
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                              */
  /* ------------------------------------------------------------------ */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme === "light" ? "light" : "dark");
    store("memloom.theme", theme);
  }

  function initTheme() {
    var saved = load("memloom.theme");
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      applyTheme("light");
    } else {
      applyTheme("dark");
    }

    var btn = document.getElementById("themeToggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var current = document.documentElement.getAttribute("data-theme");
        applyTheme(current === "light" ? "dark" : "light");
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */
  function boot() {
    initTheme();
    bindInstaller();
    bindCopy();

    var langBtn = document.getElementById("langToggle");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        applyLang(state.lang === "zh" ? "en" : "zh");
      });
    }

    var savedLang = load("memloom.lang");
    if (savedLang === "zh" || savedLang === "en") {
      applyLang(savedLang);
    } else {
      applyLang((navigator.language || "en").toLowerCase().indexOf("zh") === 0 ? "zh" : "en");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();

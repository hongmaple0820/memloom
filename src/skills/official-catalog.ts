import type { MarketSkillItem } from "./market.js";

export const OFFICIAL_REGISTRY_URL =
  "https://raw.githubusercontent.com/omdsh-dev/dsh-mnemon/main/plugins/dsh-mnemon-source-skills/market/official.json";

export const OFFICIAL_UPSTREAM_SKILLS: MarketSkillItem[] = [
  {
    "slug": "frontend-design",
    "title": "Frontend design",
    "titleZh": "前端设计",
    "description": "Gives new or reworked UI a deliberate visual direction: typography, color and layout choices instead of generic templates.",
    "descriptionZh": "为新界面或改版确定有辨识度的视觉方向：排版、配色与布局取舍，避免千篇一律的模板感。",
    "category": "design-ui",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/frontend-design",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "featured",
      "design-ui"
    ]
  },
  {
    "slug": "theme-factory",
    "title": "Theme factory",
    "titleZh": "主题工厂",
    "description": "Styles slides, docs, reports and landing pages with one of ten preset themes or a theme generated on the spot.",
    "descriptionZh": "用 10 套预设或现场生成的配色与字体主题，统一幻灯片、文档、报告和落地页的风格。",
    "category": "design-ui",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/theme-factory",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/theme-factory/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "design-ui"
    ]
  },
  {
    "slug": "brand-guidelines",
    "title": "Brand guidelines",
    "titleZh": "品牌规范",
    "description": "Applies a brand's colors and typography to an artifact; a template for writing your own brand skill.",
    "descriptionZh": "把一套品牌的颜色与字体规范应用到产物上；可作为编写自家品牌技能的范例。",
    "category": "design-ui",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/brand-guidelines",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/brand-guidelines/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "design-ui"
    ]
  },
  {
    "slug": "canvas-design",
    "title": "Canvas design",
    "titleZh": "海报与视觉设计",
    "description": "Creates posters and other visual pieces as PNG or PDF from a stated design philosophy.",
    "descriptionZh": "先确立设计理念，再输出海报、插画等 PNG/PDF 视觉作品。",
    "category": "design-ui",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/canvas-design",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/canvas-design/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "design-ui"
    ]
  },
  {
    "slug": "algorithmic-art",
    "title": "Algorithmic art",
    "titleZh": "算法艺术",
    "description": "Creates generative art with p5.js, seeded randomness and interactive parameters.",
    "descriptionZh": "用 p5.js 和可复现的随机种子创作生成艺术，并提供可交互调整的参数。",
    "category": "content-creation",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/algorithmic-art",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/algorithmic-art/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "slack-gif-creator",
    "title": "Slack GIF creator",
    "titleZh": "Slack 动图",
    "description": "Makes animated GIFs that fit Slack's size limits, with validation tools.",
    "descriptionZh": "按 Slack 的尺寸与体积限制制作动图，并自带校验工具。",
    "category": "content-creation",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/slack-gif-creator",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/slack-gif-creator/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "internal-comms",
    "title": "Internal comms",
    "titleZh": "内部沟通",
    "description": "Writes status reports, announcements, FAQs, incident write-ups and other internal communications in familiar formats.",
    "descriptionZh": "按团队常用格式撰写周报、通告、FAQ、事故复盘等内部沟通文稿。",
    "category": "docs-writing",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/internal-comms",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/internal-comms/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "docs-writing"
    ]
  },
  {
    "slug": "skill-creator",
    "title": "Skill creator",
    "titleZh": "技能创作",
    "description": "Creates, edits and evaluates skills, and tunes their descriptions so they trigger when they should.",
    "descriptionZh": "从零编写、修改和评测技能，并优化技能描述以便被正确触发。",
    "category": "development",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/skill-creator",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "featured",
      "development"
    ]
  },
  {
    "slug": "mcp-builder",
    "title": "MCP builder",
    "titleZh": "MCP 服务开发",
    "description": "Designs and builds high-quality MCP servers that give models well-shaped tools for external services.",
    "descriptionZh": "设计并实现高质量的 MCP 服务器，让模型通过精心设计的工具访问外部服务。",
    "category": "development",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/mcp-builder",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/mcp-builder/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "webapp-testing",
    "title": "Web app testing",
    "titleZh": "Web 应用测试",
    "description": "Drives local web apps with Playwright to verify behavior, debug the UI, capture screenshots and read browser logs.",
    "descriptionZh": "用 Playwright 驱动本地 Web 应用：验证功能、排查界面问题、截图与读取浏览器日志。",
    "category": "development",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/webapp-testing",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/webapp-testing/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "web-artifacts-builder",
    "title": "Web artifacts builder",
    "titleZh": "复杂网页产物",
    "description": "Builds multi-component, stateful HTML artifacts with React, Tailwind CSS and shadcn/ui.",
    "descriptionZh": "用 React、Tailwind 与 shadcn/ui 构建多组件、带状态的复杂 HTML 产物。",
    "category": "development",
    "author": "Anthropic",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/anthropics/skills",
    "repoFolder": "skills/web-artifacts-builder",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/anthropics/skills/main/skills/web-artifacts-builder/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "changelog-generator",
    "title": "Changelog generator",
    "titleZh": "更新日志生成",
    "description": "Turns git history into a categorized, user-facing changelog.",
    "descriptionZh": "分析 git 提交并归类，把技术提交改写成面向用户的更新日志。",
    "category": "docs-writing",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "changelog-generator",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/changelog-generator/SKILL.md",
    "tags": [
      "docs-writing"
    ]
  },
  {
    "slug": "content-research-writer",
    "title": "Content research writer",
    "titleZh": "研究型写作",
    "description": "Researches while you write: adds citations, sharpens hooks and outlines, and reviews each section.",
    "descriptionZh": "边研究边写作：补充引用、打磨开头与大纲，并逐节给出反馈。",
    "category": "docs-writing",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "content-research-writer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/content-research-writer/SKILL.md",
    "tags": [
      "docs-writing"
    ]
  },
  {
    "slug": "competitive-ads-extractor",
    "title": "Competitive ads extractor",
    "titleZh": "竞品广告分析",
    "description": "Collects competitors' ads from ad libraries and analyzes which messages and creative approaches work.",
    "descriptionZh": "从各广告库提取竞品广告，分析其中有效的信息点与创意手法。",
    "category": "research-analysis",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "competitive-ads-extractor",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/competitive-ads-extractor/SKILL.md",
    "tags": [
      "research-analysis"
    ]
  },
  {
    "slug": "lead-research-assistant",
    "title": "Lead research assistant",
    "titleZh": "潜在客户研究",
    "description": "Finds companies that fit your business and suggests concrete ways to reach them.",
    "descriptionZh": "分析你的业务，寻找匹配的目标公司并给出可执行的联系策略。",
    "category": "research-analysis",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "lead-research-assistant",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/lead-research-assistant/SKILL.md",
    "tags": [
      "research-analysis"
    ]
  },
  {
    "slug": "meeting-insights-analyzer",
    "title": "Meeting insights analyzer",
    "titleZh": "会议洞察",
    "description": "Analyzes meeting transcripts for communication patterns and gives concrete feedback.",
    "descriptionZh": "分析会议记录，找出沟通模式与可改进之处，给出具体反馈。",
    "category": "research-analysis",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "meeting-insights-analyzer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/meeting-insights-analyzer/SKILL.md",
    "tags": [
      "research-analysis"
    ]
  },
  {
    "slug": "domain-name-brainstormer",
    "title": "Domain name brainstormer",
    "titleZh": "域名构思",
    "description": "Brainstorms domain names for a project and checks availability across TLDs.",
    "descriptionZh": "为项目构思域名，并检查多个后缀的可用性。",
    "category": "productivity",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "domain-name-brainstormer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/domain-name-brainstormer/SKILL.md",
    "tags": [
      "productivity"
    ]
  },
  {
    "slug": "file-organizer",
    "title": "File organizer",
    "titleZh": "文件整理",
    "description": "Organizes files and folders by content: finds duplicates, proposes a better structure and cleans up.",
    "descriptionZh": "理解文件内容后整理目录：找出重复文件、提出更好的结构并自动清理。",
    "category": "productivity",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "file-organizer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/file-organizer/SKILL.md",
    "tags": [
      "productivity"
    ]
  },
  {
    "slug": "invoice-organizer",
    "title": "Invoice organizer",
    "titleZh": "发票整理",
    "description": "Reads messy invoices and receipts, extracts key fields, renames and files them for tax time.",
    "descriptionZh": "读取杂乱的发票与收据，提取关键信息、统一命名并分类归档，方便报税。",
    "category": "productivity",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "invoice-organizer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/invoice-organizer/SKILL.md",
    "tags": [
      "productivity"
    ]
  },
  {
    "slug": "image-enhancer",
    "title": "Image enhancer",
    "titleZh": "图片增强",
    "description": "Sharpens screenshots and other images for presentations and documentation.",
    "descriptionZh": "提升截图等图片的清晰度与锐度，用于演示和文档。",
    "category": "productivity",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "image-enhancer",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/image-enhancer/SKILL.md",
    "tags": [
      "productivity"
    ]
  },
  {
    "slug": "tailored-resume-generator",
    "title": "Tailored resume generator",
    "titleZh": "定制简历",
    "description": "Tailors a resume to a job description, highlighting the experience and skills that match.",
    "descriptionZh": "根据职位描述突出相关经历与技能，生成有针对性的简历。",
    "category": "productivity",
    "author": "Composio community",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/ComposioHQ/awesome-claude-skills",
    "repoFolder": "tailored-resume-generator",
    "repoRef": "master",
    "skillMdUrl": "https://raw.githubusercontent.com/ComposioHQ/awesome-claude-skills/master/tailored-resume-generator/SKILL.md",
    "tags": [
      "productivity"
    ]
  },
  {
    "slug": "baoyu-slide-deck",
    "title": "Slide deck",
    "titleZh": "幻灯片生成",
    "description": "Turns content into a styled outline, then generates each slide as an image.",
    "descriptionZh": "从内容生成带风格说明的大纲，再逐页生成幻灯片图片。",
    "category": "content-creation",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-slide-deck",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-slide-deck/SKILL.md",
    "license": "MIT",
    "tags": [
      "featured",
      "content-creation"
    ]
  },
  {
    "slug": "baoyu-xhs-images",
    "title": "Social image cards",
    "titleZh": "小红书图文",
    "description": "Breaks content into 1–10 illustrated info cards with many styles, layouts and palettes, sized for social platforms.",
    "descriptionZh": "把内容拆成 1–10 张卡通风格的信息卡片，多种风格、版式与配色可选，适合小红书等平台。",
    "category": "content-creation",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-xhs-images",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-xhs-images/SKILL.md",
    "license": "MIT",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "baoyu-article-illustrator",
    "title": "Article illustrator",
    "titleZh": "文章配图",
    "description": "Finds where an article needs visuals and generates illustrations by type, style and palette.",
    "descriptionZh": "分析文章结构，找出需要配图的位置，按类型、风格、配色三个维度生成插图。",
    "category": "content-creation",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-article-illustrator",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-article-illustrator/SKILL.md",
    "license": "MIT",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "baoyu-cover-image",
    "title": "Cover image",
    "titleZh": "文章封面",
    "description": "Generates article covers with a choice of palette, rendering style, text and mood, in several aspect ratios.",
    "descriptionZh": "为文章生成封面图，可选配色、渲染风格、文字与氛围，支持多种画幅。",
    "category": "content-creation",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-cover-image",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-cover-image/SKILL.md",
    "license": "MIT",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "baoyu-infographic",
    "title": "Infographic",
    "titleZh": "信息图",
    "description": "Recommends a layout and style for your content and generates a publication-ready infographic.",
    "descriptionZh": "分析内容并推荐版式与风格组合，生成可发布的信息图。",
    "category": "content-creation",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-infographic",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-infographic/SKILL.md",
    "license": "MIT",
    "tags": [
      "content-creation"
    ]
  },
  {
    "slug": "baoyu-translate",
    "title": "Article translation",
    "titleZh": "文章翻译",
    "description": "Translates and polishes articles between Chinese and English, keeping formatting and terminology consistent.",
    "descriptionZh": "中英文章翻译与精翻，保留格式与术语一致性。",
    "category": "docs-writing",
    "author": "Jim Liu (宝玉)",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/JimLiu/baoyu-skills",
    "repoFolder": "skills/baoyu-translate",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/JimLiu/baoyu-skills/main/skills/baoyu-translate/SKILL.md",
    "license": "MIT",
    "tags": [
      "docs-writing"
    ]
  },
  {
    "slug": "vercel-deploy",
    "title": "Vercel deploy",
    "titleZh": "Vercel 部署",
    "description": "Deploys apps and sites to Vercel and returns the link.",
    "descriptionZh": "把应用和网站部署到 Vercel，并返回访问链接。",
    "category": "devops",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/vercel-deploy",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/vercel-deploy/SKILL.md",
    "license": "MIT",
    "tags": [
      "devops"
    ]
  },
  {
    "slug": "netlify-deploy",
    "title": "Netlify deploy",
    "titleZh": "Netlify 部署",
    "description": "Deploys, hosts or links sites with the Netlify CLI, preview deploys included.",
    "descriptionZh": "用 Netlify CLI 部署、托管或关联站点，包括预览部署。",
    "category": "devops",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/netlify-deploy",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/netlify-deploy/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "devops"
    ]
  },
  {
    "slug": "cloudflare-deploy",
    "title": "Cloudflare deploy",
    "titleZh": "Cloudflare 部署",
    "description": "Deploys apps and infrastructure on Cloudflare Workers, Pages and related services.",
    "descriptionZh": "用 Workers、Pages 等 Cloudflare 服务部署应用与基础设施。",
    "category": "devops",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/cloudflare-deploy",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/cloudflare-deploy/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "devops"
    ]
  },
  {
    "slug": "render-deploy",
    "title": "Render deploy",
    "titleZh": "Render 部署",
    "description": "Analyzes a codebase, writes a render.yaml Blueprint and deploys it to Render.",
    "descriptionZh": "分析代码库生成 render.yaml 蓝图，把应用部署到 Render。",
    "category": "devops",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/render-deploy",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/render-deploy/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "devops"
    ]
  },
  {
    "slug": "gh-fix-ci",
    "title": "Fix CI",
    "titleZh": "修复 CI",
    "description": "Inspects failing GitHub Actions checks and logs with gh, explains the failure and drafts a fix.",
    "descriptionZh": "用 gh 查看失败的 GitHub Actions 检查与日志，总结原因并起草修复。",
    "category": "development",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/gh-fix-ci",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/gh-fix-ci/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "gh-address-comments",
    "title": "Address PR comments",
    "titleZh": "处理 PR 评论",
    "description": "Works through the review comments on the current branch's pull request.",
    "descriptionZh": "逐条处理当前分支 PR 上的评审意见。",
    "category": "development",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/gh-address-comments",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/gh-address-comments/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "playwright",
    "title": "Playwright",
    "titleZh": "浏览器自动化",
    "description": "Automates a real browser from the terminal: navigation, forms, screenshots, extraction and flow debugging.",
    "descriptionZh": "在终端里自动操作真实浏览器：导航、填表、截图、抓取数据与调试流程。",
    "category": "development",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/playwright",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/playwright/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "security-best-practices",
    "title": "Security best practices",
    "titleZh": "安全最佳实践",
    "description": "Reviews code against language- and framework-specific security practices and suggests fixes.",
    "descriptionZh": "按语言和框架审查代码的安全实践并给出改进建议。",
    "category": "development",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/security-best-practices",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/security-best-practices/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "development"
    ]
  },
  {
    "slug": "jupyter-notebook",
    "title": "Jupyter notebook",
    "titleZh": "Jupyter 笔记本",
    "description": "Creates and edits Jupyter notebooks for experiments, explorations and tutorials.",
    "descriptionZh": "为实验、探索或教程创建和编辑 Jupyter 笔记本。",
    "category": "research-analysis",
    "author": "OpenAI",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/openai/skills",
    "repoFolder": "skills/.curated/jupyter-notebook",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/openai/skills/main/skills/.curated/jupyter-notebook/SKILL.md",
    "license": "Apache-2.0",
    "tags": [
      "research-analysis"
    ]
  },
  {
    "slug": "copywriting",
    "title": "Copywriting",
    "titleZh": "营销文案",
    "description": "Writes or rewrites marketing copy for home, landing, pricing and feature pages.",
    "descriptionZh": "撰写或改写首页、落地页、定价页等营销文案。",
    "category": "marketing",
    "author": "Corey Haines",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/coreyhaines31/marketingskills",
    "repoFolder": "skills/copywriting",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/copywriting/SKILL.md",
    "license": "MIT",
    "tags": [
      "marketing"
    ]
  },
  {
    "slug": "seo-audit",
    "title": "SEO audit",
    "titleZh": "SEO 审查",
    "description": "Audits a site for technical SEO and ranking issues and lists fixes.",
    "descriptionZh": "审查网站的技术 SEO 与排名问题，给出改进清单。",
    "category": "marketing",
    "author": "Corey Haines",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/coreyhaines31/marketingskills",
    "repoFolder": "skills/seo-audit",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/seo-audit/SKILL.md",
    "license": "MIT",
    "tags": [
      "marketing"
    ]
  },
  {
    "slug": "launch",
    "title": "Launch",
    "titleZh": "产品发布",
    "description": "Plans product launches, feature announcements and release timing.",
    "descriptionZh": "规划产品发布、功能公告与上线节奏。",
    "category": "marketing",
    "author": "Corey Haines",
    "sourceId": "official",
    "sourceKind": "github",
    "repoOrUrl": "https://github.com/coreyhaines31/marketingskills",
    "repoFolder": "skills/launch",
    "repoRef": "main",
    "skillMdUrl": "https://raw.githubusercontent.com/coreyhaines31/marketingskills/main/skills/launch/SKILL.md",
    "license": "MIT",
    "tags": [
      "marketing"
    ]
  }
];

/* Sponsor registry — the single source for the top patron strip and the
   #patrons section on the site.

   House rules baked into this file:
   - only tools the maintainer actually uses are listed; nothing is invented;
   - every entry carries a real affiliate URL and the page states that plainly;
   - sponsorship never enters the product code, the license, or the roadmap. */
window.MEMLOOM_SPONSORS = {
  updated: "2026-12",
  contactEmail: "2496155694@qq.com",
  disclosure: {
    zh: "生态合作伙伴外链均按规范标注 rel=\"sponsored\"。我们只推荐实际在用的工具，合作不改变开源协议、路线图或技术选型。",
    en: "Ecosystem partner links carry rel=\"sponsored\". We only feature tools we actually use, and partnerships never affect our license, roadmap, or technical choices."
  },
  principles: {
    zh: [
      "只推荐实际在用的工具：未实际验证或不信任的产品不予展示。",
      "清晰标注生态合作关系，不接受「买断好评」，也不改写评测结论。",
      "生态合作不进入产品代码、不改开源协议，不影响任何默认推荐。"
    ],
    en: [
      "Only tools we actually use. Nothing gets listed without real-world use.",
      "Partnerships are clearly labeled. No paid reviews, no rewritten conclusions.",
      "Partnerships never enter the product code, the license, or any default recommendation."
    ]
  },
  patrons: [
    {
      id: "open-design",
      name: "OpenDesign",
      monogram: "OD",
      domain: "open-design.ai",
      url: "https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a",
      since: "2026-12",
      tagline: {
        zh: "把设计稿交给已经在用的编码 Agent",
        en: "Design work for the coding agent you already run"
      },
      note: {
        zh: "150+ 开源设计系统 · 本地桌面端 · Apache-2.0",
        en: "150+ design systems · local desktop app · Apache-2.0"
      },
      points: {
        zh: [
          "直接接 Claude Code、Codex、Cursor、Gemini 等 20+ 编码 Agent，不用换掉现有工作流。",
          "150+ 开源设计系统：品牌色、字体、间距一次带进每个原型、页面和 slides。",
          "生成后还能拖拽微调，导出 HTML / PDF / PNG，或把项目交回工程继续写。",
          "Apache-2.0 开源，桌面端免费；用本地 Agent 或自带 Key 就能起步，不登录也行。"
        ],
        en: [
          "Plugs into Claude Code, Codex, Cursor, Gemini and 20+ other coding agents — no workflow swap.",
          "150+ open-source design systems carry color, type and spacing into every prototype, page and deck.",
          "Keep editing after it generates: drag, resize, retype, then export HTML / PDF / PNG.",
          "Apache-2.0 and free on the desktop: start with a local agent or your own API key, no account."
        ]
      },
      cta: { zh: "打开 OpenDesign", en: "Open OpenDesign" }
    }
  ]
};

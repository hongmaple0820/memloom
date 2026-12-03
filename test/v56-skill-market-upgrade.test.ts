import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { MemloomEngine } from "../src/index.js";

describe("Memloom v5.6: Enriched Curated Market (48 Skills) & Full skills.sh Integration", () => {
  it("bundles 39 upstream skills alongside 9 curated skills across expanded bilingual categories", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v56-curated-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      const all = await engine.skills.market.searchMarket("");
      assert.ok(all.length >= 45, `Expected >=45 curated skills, got ${all.length}`);
      assert.ok(all.some((i) => i.slug === "frontend-design" && i.repoRef === "main" && i.skillMdUrl?.includes("anthropics/skills")));
      assert.ok(all.some((i) => i.slug === "security-audit-checklist"));
      assert.ok(all.some((i) => i.category === "devops"));
      assert.ok(all.some((i) => i.category === "content-creation"));
      assert.ok(all.some((i) => i.category === "docs-writing"));
      assert.ok(all.every((i) => Boolean(i.titleZh && i.descriptionZh)));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("parses live skills.sh schema, sorts by installs, downloads snapshot files & attaches audits", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v56-skillssh-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));
      const mockFetch = (async (input: string | URL) => {
        const url = String(input);
        if (url.startsWith("https://skills.sh/api/search?")) {
          return new Response(
            JSON.stringify({
              skills: [
                {
                  id: "open.feishu.cn/lark-event",
                  source: "open.feishu.cn",
                  skillId: "lark-event",
                  name: "lark-event",
                  installs: 9500,
                },
                {
                  id: "vercel-labs/agent-skills/vercel-react-best-practices",
                  source: "vercel-labs/agent-skills",
                  skillId: "vercel-react-best-practices",
                  name: "vercel-react-best-practices",
                  installs: 953224,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "https://skills.sh/api/download/vercel-labs/agent-skills/vercel-react-best-practices") {
          return new Response(
            JSON.stringify({
              files: [
                {
                  path: "SKILL.md",
                  contents: "---\nname: vercel-react-best-practices\ndescription: React & Next.js optimization rules.\n---\n\n# Vercel React Best Practices\n",
                },
                {
                  path: "references/rules.md",
                  contents: "# Rules\nAvoid waterfalls.\n",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "https://skills.sh/api/v1/skills/audit/vercel-labs/agent-skills/vercel-react-best-practices") {
          return new Response(
            JSON.stringify({
              audits: [{ provider: "skills-sh-sec", status: "pass", summary: "Clean skill package" }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("Not Found", { status: 404 });
      }) as typeof fetch;

      const hits = await engine.skills.market.searchMarket("react", { category: "design-ui", fetcher: mockFetch });
      const shHits = hits.filter((i) => i.sourceId === "skills-sh");
      assert.equal(shHits.length, 2);
      assert.equal(shHits[0]?.slug, "vercel-react-best-practices");
      assert.equal(shHits[0]?.origin, "vercel-labs/agent-skills");
      assert.equal(shHits[0]?.installs, 953224);
      assert.equal(shHits[1]?.origin, "open.feishu.cn");

      const preview = await engine.skills.previewMarketSkill(shHits[0]!, mockFetch);
      assert.ok(preview.skillMarkdown.includes("Vercel React Best Practices"));
      assert.equal(preview.extraFiles.length, 1);
      assert.equal(preview.extraFiles[0]?.relPath, "references/rules.md");
      assert.equal(preview.item.audits?.[0]?.auditor, "skills-sh-sec");
      assert.equal(preview.item.audits?.[0]?.verdict, "pass");
      assert.equal(preview.staticAudit.passed, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("refreshes official market cache from remote JSON and degrades gracefully offline", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v56-refresh-"));
    try {
      const engine = new MemloomEngine(path.join(tmp, "vault"));

      const okFetch = (async () =>
        new Response(
          JSON.stringify({
            version: 1,
            skills: [
              {
                name: "remote-fresh-skill",
                title: { en: "Remote Fresh Skill", "zh-CN": "远端最新技能" },
                description: { en: "Synced dynamically", "zh-CN": "从远端精选列表同步" },
                category: "devops",
                author: "Upstream",
                source: { type: "github", repo: "org/skills", ref: "main", path: "skills/remote-fresh-skill" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch;

      const synced = await engine.skills.market.refreshSourcesAsync("official", okFetch);
      assert.equal(synced.remoteSynced, true);
      assert.ok(synced.officialCount >= 10);

      const items = await engine.skills.market.searchMarket("remote-fresh-skill");
      assert.ok(items.some((i) => i.slug === "remote-fresh-skill" && i.titleZh === "远端最新技能"));

      const offlineFetch = (async () => {
        throw new Error("ENOTFOUND");
      }) as typeof fetch;
      const offline = await engine.skills.market.refreshSourcesAsync("official", offlineFetch);
      assert.equal(offline.remoteSynced, false);
      assert.ok(offline.officialCount >= 10);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

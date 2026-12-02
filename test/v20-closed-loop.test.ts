import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { handleSessionStart, handleStop } from "../src/hooks/antigravity.js";
import { MemloomEngine, SkillHubManager } from "../src/index.js";

describe("Memloom v2.0 Closed-Loop Cognitive & Procedural Memory OS", () => {
  it("enforces L0-L3 byte budgets with automatic L1->L2 overflow spillover while protecting pinned memories", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v20-tiers-"));
    try {
      const engine = new MemloomEngine(tmp);
      // Set a tight 260-byte L1 budget (note: settings enforces >= 1024 on public update, so test with 1024B and 4x 340B facts)
      engine.settings.update({
        writePolicy: "smart_gate",
        tiers: { l0BudgetBytes: 1024, l1BudgetBytes: 1024, l2BudgetBytes: 1024 * 1024, autoSleepConsolidate: true },
      });

      const pinnedRes = engine.smartWriteFact({
        content:
          "[PINNED] 核心支付网关上游 RPC 调用超时必须严格固定为 15 秒，禁止任何下游客户端自行放大重试窗口导致级联雪崩，所有超时参数均在 gateway.yaml 统一托管与灰度下发。",
        spaceId: "payments",
        tier: "L1",
        kind: "decision",
        pinned: true,
        importance: 0.95,
      });
      assert.equal(pinnedRes.action, "written");

      // Write 3 distinct unpinned L1 facts (>320 UTF-8 bytes each) so total exceeds 1024 UTF-8 bytes
      engine.smartWriteFact({
        content:
          "异步死信队列采用指数退避策略（初始间隔 500 毫秒、退避乘数 2.0、最大延迟上限 60 秒），连续失败满五次后转入人工复核告警通道并附带原始链路追踪标识。",
        spaceId: "payments",
        tier: "L1",
        kind: "fact",
        importance: 0.55,
      });
      engine.smartWriteFact({
        content:
          "每日日终清分对账批处理作业固定在凌晨 02:30 触发，优先读取只读备库快照游标分页扫描，严禁在白天交易高峰期执行全表聚合统计查询以免阻塞在线扣款事务。",
        spaceId: "payments",
        tier: "L1",
        kind: "fact",
        importance: 0.7,
      });
      engine.smartWriteFact({
        content:
          "收单流水幂等唯一约束由商户号、终端渠道号与外部请求流水号三元组联合哈希生成，在分布式缓存与关系型主库同时做双层防重校验，账期保留九十天。",
        spaceId: "payments",
        tier: "L1",
        kind: "decision",
        importance: 0.85,
      });
      engine.smartWriteFact({
        content:
          "跨境结算汇率锁价凭据统一采用椭圆曲线数字签名验签，有效期严格限制在三百秒以内，超时报价单直接拒绝撮合并返回标准重询价错误码。",
        spaceId: "payments",
        tier: "L1",
        kind: "decision",
        importance: 0.8,
      });
      engine.smartWriteFact({
        content:
          "风控规则热更新通过只读配置中心长轮询订阅下发，单节点内存快照切换必须保证原子性且在十毫秒内完成语法树预编译校验，失败自动回退上一版。",
        spaceId: "payments",
        tier: "L1",
        kind: "fact",
        importance: 0.6,
      });

      const l1 = engine.runtime.list({ spaceId: "payments", tier: "L1" });
      const l2 = engine.runtime.list({ spaceId: "payments", tier: "L2" });
      const stats = engine.compiler.getTierStats("payments");

      assert.ok(stats.l1UsedBytes <= 1024, `Expected L1 bytes <= 1024, got ${stats.l1UsedBytes}`);
      assert.ok(l1.some((f) => f.pinned), "Pinned L1 memory must never be evicted");
      assert.ok(l2.length >= 1, "Overflowing unpinned L1 memory must automatically spill down to L2");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("routes low-confidence and overlapping revisions into Smart Gate Inbox, and isolates muted legacy spaces from recall", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v20-gate-"));
    try {
      const engine = new MemloomEngine(tmp);

      // 1. High-confidence write goes straight to L1
      const w1 = engine.smartWriteFact({
        content: "生产环境核心关系型数据库统一采用 PostgreSQL 17 主从架构并开启逻辑复制",
        spaceId: "core-api",
        tier: "L1",
        kind: "decision",
        confidence: 0.92,
      });
      assert.equal(w1.action, "written");

      // 2. Partially overlapping / potentially conflicting revision is intercepted by Smart Gate into Inbox
      const conflict = engine.smartWriteFact({
        content: "生产环境核心关系型数据库统一采用 MySQL 8.4 主从架构并开启逻辑复制",
        spaceId: "core-api",
        tier: "L1",
        kind: "decision",
        confidence: 0.88,
      });
      assert.equal(conflict.action, "queued_inbox");
      assert.equal(conflict.reason, "potential_conflict");

      // 3. Low-confidence extraction is also intercepted into Inbox
      const lowConf = engine.smartWriteFact({
        content: "也许以后可以考虑尝试引入 ClickHouse 做离线日志分析",
        spaceId: "core-api",
        tier: "L1",
        confidence: 0.62,
      });
      assert.equal(lowConf.action, "queued_inbox");
      assert.equal(lowConf.reason, "low_confidence");

      // 4. Legacy Space isolation & Recall Switch
      engine.runtime.add({
        content: "Legacy Mnemon secret keyword XYZZY_OLD_PLUGIN_DATA",
        domain: "old-proj",
        sourceAgent: "dsh-mnemon",
        tags: ["imported:mnemon"],
      });
      engine.docs.upsert({
        title: "Old Mnemon Note XYZZY_OLD_PLUGIN_DATA",
        body: "Historical note imported from dsh-mnemon.",
        project: "old-proj",
        sourceAgent: "dsh-mnemon",
        tags: ["imported:mnemon"],
      });
      engine.search.rebuildIndex();

      const iso = engine.isolateLegacyData();
      assert.equal(iso.spaceId, "legacy-dsh");
      assert.equal(iso.factsMoved, 1);
      assert.equal(iso.notesMoved, 1);

      // While legacy-dsh recallEnabled === false, search & compileView must NOT leak legacy data!
      const mutedHits = engine.search.search("XYZZY_OLD_PLUGIN_DATA");
      assert.equal(mutedHits.length, 0, "Muted legacy space must be excluded from active hybrid recall");

      // Toggle recallEnabled ON -> immediately searchable!
      engine.spaces.setRecall("legacy-dsh", true);
      const enabledHits = engine.search.search("XYZZY_OLD_PLUGIN_DATA");
      assert.ok(enabledHits.length >= 1, "Re-enabled space must immediately participate in recall");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("completes the full loop: Cold-Start Repo Bootstrap -> Hooks Capture -> Sleep Digest -> Procedural SKILL.md Crystallization", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v20-full-loop-"));
    try {
      const vaultDir = path.join(tmp, "vault");
      const fakeHome = path.join(tmp, "home");
      const repoDir = path.join(tmp, "demo-service");

      fs.mkdirSync(path.join(repoDir, "src", "auth"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, "src", "billing"), { recursive: true });
      fs.writeFileSync(
        path.join(repoDir, "package.json"),
        JSON.stringify({
          name: "demo-service",
          description: "High-throughput billing & auth microservice",
          engines: { node: ">=22.0.0" },
          scripts: { build: "tsc -p tsconfig.json", test: "node --test" },
          dependencies: { "@modelcontextprotocol/sdk": "^1.0.0" },
          devDependencies: { typescript: "^5.8.0" },
        }),
        "utf8",
      );
      fs.writeFileSync(path.join(repoDir, "README.md"), "# Demo Service\n\nHandles OAuth2 tokens and Stripe webhooks.\n", "utf8");
      fs.writeFileSync(path.join(repoDir, "AGENTS.md"), "- Always validate webhook HMAC signatures before parsing JSON.\n", "utf8");
      fs.writeFileSync(path.join(repoDir, "src", "auth", "verify.ts"), "export const verify = true;\n", "utf8");
      fs.writeFileSync(path.join(repoDir, "src", "billing", "invoice.ts"), "export const invoice = true;\n", "utf8");

      const engine = new MemloomEngine(vaultDir);

      // 1. SessionStart hook automatically cold-start bootstraps unseeded repo & injects tiered prompt!
      const startOut = handleSessionStart({ workspacePaths: [repoDir], lastUserInput: "Check auth module" }, engine);
      const injected = JSON.stringify(startOut);
      assert.ok(injected.includes("Memloom Tiered Context"), "SessionStart must inject tiered context after auto-bootstrap");
      assert.ok(injected.includes("demo-service"));

      const entities = engine.extractEntities({ spaceId: "demo-service" });
      assert.ok(entities.some((e) => e.name === "src/auth" && e.kind === "module"));
      assert.ok(entities.some((e) => e.name === "TypeScript" && e.kind === "tech"));

      // 2. Stop hook parses full JSONL transcript, captures L0 guardrail + decisions + touched files
      const transcriptPath = path.join(tmp, "transcript.jsonl");
      const lines = [
        JSON.stringify({ type: "USER_INPUT", content: "记住：以后严禁在日志里打印原始 JWT 令牌，必须只打印后 4 位指纹。" }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          content: "踩坑：根因是 src/auth/verify.ts 未校验时钟偏移导致偶发 401。架构决策：统一允许 30 秒时钟容差。",
        }),
      ];
      fs.writeFileSync(transcriptPath, `${lines.join("\n")}\n`, "utf8");

      handleStop(
        {
          conversationId: "conv-loop-1",
          workspacePaths: [repoDir],
          transcriptPath,
          terminationReason: "NO_TOOL_CALL",
        },
        engine,
      );

      const l0 = engine.runtime.list({ tier: "L0" });
      assert.ok(l0.some((f) => f.kind === "guardrail" && f.content.includes("JWT")), "Stop hook must capture L0 guardrail");

      // Add 2 more facts in demo-service so >= 4 active facts trigger Sleep Digest synthesis
      engine.runtime.add({
        content: "踩坑：Stripe 回调必须使用原始 Buffer 验签，经过 JSON.parse 重序列化会导致签名失效。",
        domain: "demo-service",
        spaceId: "demo-service",
        tier: "L1",
        kind: "pitfall",
      });
      engine.runtime.add({
        content: "架构决策：账单幂等表主键采用 event_id 并保留 30 天 TTL。",
        domain: "demo-service",
        spaceId: "demo-service",
        tier: "L1",
        kind: "decision",
      });

      // 3. Sleep-Time Consolidation synthesizes a [Cognitive Digest] L2 Note
      const sleepRep = engine.runSleepConsolidation({ dryRun: false });
      assert.ok(sleepRep.synthesizedDigestNotes.length >= 1, "Sleep consolidation must synthesize digest note from >=4 facts");

      // 4. Crystallize space memories into a cross-agent SKILL.md and deploy to sandboxed Antigravity & .agents roots!
      const skillMgr = new SkillHubManager(vaultDir, engine.settings, fakeHome);
      const candidates = skillMgr.listEvolutionCandidates(engine.docs, engine.runtime, engine.spaces);
      assert.ok(candidates.some((c) => c.spaceId === "demo-service"));

      const cryst = skillMgr.crystallizeFromSpace("demo-service", engine.docs, engine.runtime, {
        deployTargets: ["antigravity", "agents"],
      });
      assert.equal(cryst.skill.slug, "demo-service-playbook");
      assert.ok(cryst.skill.rawMarkdown.includes("Stripe"));
      assert.equal(cryst.deployed.length, 2);
      assert.ok(fs.existsSync(path.join(fakeHome, ".gemini", "config", "skills", "demo-service-playbook", "SKILL.md")));

      // Non-destructive enable/disable toggle
      const toggledOff = skillMgr.toggleSkill(cryst.skill.id, false);
      assert.equal(toggledOff?.enabled, false);
      const toggledOn = skillMgr.toggleSkill(cryst.skill.id, true);
      assert.equal(toggledOn?.enabled, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

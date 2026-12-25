import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { normalizeProjectKey } from "../src/config.js";
import type {
  DshHostContext,
  DshPreStepDecision,
  DshPreStepMessage,
  DshPreStepPayload,
} from "../src/dsh-bridge/dsh-types.js";
import { registerDshPerTurnRecall } from "../src/dsh-bridge/host.js";
import { MemloomEngine } from "../src/index.js";

type PreStepHandler = (
  payload: DshPreStepPayload,
  next: () => Promise<DshPreStepDecision>,
) => Promise<DshPreStepDecision>;

function createFakeCtx() {
  const listeners = new Map<string, Array<(...args: any[]) => unknown>>();
  const ctx: DshHostContext = {
    on(event, listener) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return () => {
        listeners.set(event, (listeners.get(event) ?? []).filter((l) => l !== listener));
      };
    },
    get() {
      return undefined;
    },
  };
  return {
    ctx,
    listeners,
    preStepHandler(): PreStepHandler {
      const list = listeners.get("agent/pre-step") ?? [];
      assert.equal(list.length, 1, "应恰好注册一个 agent/pre-step 监听器");
      return list[0] as unknown as PreStepHandler;
    },
  };
}

function userMessages(text: string): DshPreStepMessage[] {
  return [{ id: "u1", role: "user", content: [{ type: "text", text }], source: { kind: "user" } }];
}

function injectedText(message: DshPreStepMessage): string {
  return (message.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

describe("Memloom v7.2 P0: DSH agent/pre-step per-turn recall", () => {
  it("registers agent/pre-step and appends a bounded memloom recall message after downstream enter", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v72-recall-"));
    try {
      const vault = path.join(tmp, "vault");
      const workspace = path.join(tmp, "zebra-cache");
      fs.mkdirSync(workspace, { recursive: true });
      const engine = new MemloomEngine(vault);
      engine.runtime.add({
        content: "Zebra 缓存失效策略：写入后主动删除 L1 键，防止脏读。",
        project: normalizeProjectKey(workspace),
        tier: "L1",
        kind: "decision",
      });

      const fake = createFakeCtx();
      const dispose = registerDshPerTurnRecall(fake.ctx, engine, { workspacePath: workspace, charBudget: 800 });
      assert.ok(fake.listeners.has("agent/pre-step"), "必须注册 agent/pre-step 监听器");
      const handler = fake.preStepHandler();

      const original = userMessages("请回忆 Zebra 缓存失效策略");
      const decision = await handler(
        { agent: { id: "s1" }, messages: original, signal: undefined },
        async () => ({ kind: "enter", messages: original }),
      );

      assert.equal(decision.kind, "enter");
      if (decision.kind !== "enter") return;
      assert.equal(decision.messages.length, original.length + 1);
      assert.deepEqual(decision.messages.slice(0, original.length), original);
      const injected = decision.messages[decision.messages.length - 1]!;
      assert.equal(injected.role, "user");
      assert.equal(injected.source?.kind, "memloom");
      assert.equal(injected.source?.form, "recall");
      assert.ok(typeof injected.id === "string" && injected.id.length > 0);
      const text = injectedText(injected);
      assert.ok(text.startsWith("## Memloom recall (auto)\n"));
      assert.ok(text.includes("Zebra 缓存失效策略"), "注入内容应包含命中的记忆");
      assert.ok(text.length <= "## Memloom recall (auto)\n".length + 800, "注入正文必须受 charBudget 限制");

      const audits = engine.audit
        .list(20)
        .filter((r) => r.channel === "dsh-native" && r.operation === "compile_view");
      assert.equal(audits.length, 1);
      assert.equal(audits[0]!.sessionId, "s1");
      assert.equal(audits[0]!.sourceAgent, "deepseek-harness");
      assert.ok((audits[0]!.hitCount ?? 0) >= 1);

      dispose();
      assert.equal((fake.listeners.get("agent/pre-step") ?? []).length, 0, "disposer 应移除监听器");
      dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("returns downstream reject untouched", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v72-reject-"));
    try {
      const vault = path.join(tmp, "vault");
      const workspace = path.join(tmp, "zebra-cache");
      fs.mkdirSync(workspace, { recursive: true });
      const engine = new MemloomEngine(vault);
      engine.runtime.add({
        content: "Zebra 缓存失效策略：写入后主动删除 L1 键。",
        project: normalizeProjectKey(workspace),
        tier: "L1",
        kind: "decision",
      });
      const fake = createFakeCtx();
      const dispose = registerDshPerTurnRecall(fake.ctx, engine, { workspacePath: workspace });
      const handler = fake.preStepHandler();

      let nextCalls = 0;
      const result = await handler(
        { agent: { id: "s1" }, messages: userMessages("Zebra 缓存"), signal: undefined },
        async () => {
          nextCalls += 1;
          return { kind: "reject" };
        },
      );
      assert.equal(nextCalls, 1);
      assert.equal(result.kind, "reject");
      assert.deepEqual(result, { kind: "reject" });
      dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("does not inject when there are no hits or no user query", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v72-nohit-"));
    try {
      const vault = path.join(tmp, "vault");
      const workspace = path.join(tmp, "empty-project");
      fs.mkdirSync(workspace, { recursive: true });
      const engine = new MemloomEngine(vault);
      const fake = createFakeCtx();
      const dispose = registerDshPerTurnRecall(fake.ctx, engine, { workspacePath: workspace });
      const handler = fake.preStepHandler();

      const original = userMessages("这个仓库里完全没有任何匹配的记忆");
      const noHit = await handler(
        { agent: { id: "s2" }, messages: original, signal: undefined },
        async () => ({ kind: "enter", messages: original }),
      );
      assert.equal(noHit.kind, "enter");
      if (noHit.kind === "enter") {
        assert.equal(noHit.messages.length, original.length);
        assert.deepEqual(noHit.messages, original);
      }

      let nextCalls = 0;
      const empty = await handler(
        { agent: { id: "s2" }, messages: [], signal: undefined },
        async () => {
          nextCalls += 1;
          return { kind: "enter", messages: [] };
        },
      );
      assert.equal(nextCalls, 1);
      assert.deepEqual(empty, { kind: "enter", messages: [] });
      dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps next working and called once when compileView throws", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v72-throw-"));
    try {
      const vault = path.join(tmp, "vault");
      const workspace = path.join(tmp, "boom-project");
      fs.mkdirSync(workspace, { recursive: true });
      const engine = new MemloomEngine(vault);
      engine.compileView = (() => {
        throw new Error("compile boom");
      }) as typeof engine.compileView;

      const fake = createFakeCtx();
      const dispose = registerDshPerTurnRecall(fake.ctx, engine, { workspacePath: workspace });
      const handler = fake.preStepHandler();
      const original = userMessages("触发编译异常的查询");
      let nextCalls = 0;
      const result = await handler(
        { agent: { id: "s3" }, messages: original, signal: undefined },
        async () => {
          nextCalls += 1;
          return { kind: "enter", messages: original };
        },
      );
      assert.equal(nextCalls, 1, "compileView 抛错时 next 必须且只能调用一次");
      assert.equal(result.kind, "enter");
      if (result.kind === "enter") {
        assert.equal(result.messages, original);
      }
      dispose();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

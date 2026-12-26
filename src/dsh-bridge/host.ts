import crypto from "node:crypto";
import { MemloomEngine } from "../index.js";
import { normalizeProjectKey } from "../config.js";
import { createMemloomDispatcher, loadWorkbenchHtml, TOOLS, type MemloomToolDispatcher } from "../mcp/dispatcher.js";
import { extractByLocalRulesWithTrace } from "../engine/extractor.js";
import { ensureStudioServer, normalizeStudioTab } from "../web/studio-launcher.js";
import { injectDshBridgeMeta } from "./bridge-core.js";
import {
  DSH_MEMLOOM_CHANNEL,
  type DshBridgeConfig,
  type DshHostContext,
  type DshPreStepDecision,
  type DshPreStepMessage,
  type DshPreStepPayload,
  type DshToolsService,
  type HostConnectionHandle,
} from "./dsh-types.js";

export const name = "dsh-memloom";
export const inject: string[] = [];

const DSH_NATIVE_TOOL_NAMES = new Set([
  "memloom_status",
  "memloom_compile_view",
  "memloom_search",
  "memloom_remember",
  "memloom_inbox_add",
  "memloom_task_upsert",
  "memloom_handoff_save",
  "memloom_open_workbench",
]);

export interface RegisteredDshMemloomRpc {
  token: string;
  dispose(): void;
}

export interface RegisteredDshMemloomTools {
  registered: string[];
  dispose(): void;
}

/**
 * 注册 DSH Host Cordis RPC 处理器（`/memloom-studio`）：
 * - `html`：返回注入了 Bridge 令牌的最新版单文件 Memloom Studio HTML
 * - `tool`：直接复用 `MemloomToolDispatcher` 执行全部 Memloom 工具
 * - `open-browser`：兜底在系统默认浏览器打开完整独立 Web Studio
 */
export function registerDshMemloomRpc(
  connection: HostConnectionHandle,
  options?: {
    vaultHome?: string;
    workspacePath?: string;
    dispatcher?: MemloomToolDispatcher;
  },
): RegisteredDshMemloomRpc {
  const ownDispatcher = !options?.dispatcher;
  const dispatcher =
    options?.dispatcher ??
    createMemloomDispatcher({
      vaultHome: options?.vaultHome,
      workspacePath: options?.workspacePath,
      defaultSourceAgent: "deepseek-harness",
      defaultChannel: "dsh-rpc",
      exposeAppOnlyTools: true,
    });
  if (ownDispatcher) {
    dispatcher.getEngine().queue.startAutoSync();
  }

  const token = crypto.randomBytes(24).toString("hex");
  const unhandle = connection.rpc.handle(DSH_MEMLOOM_CHANNEL, async (endpoint, rawPayload) => {
    const payload =
      rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
        ? (rawPayload as Record<string, unknown>)
        : {};

    try {
      switch (endpoint) {
        case "html": {
          const baseHtml = loadWorkbenchHtml();
          return {
            ok: true,
            value: {
              html: injectDshBridgeMeta(baseHtml, token),
              token,
              version: "5.0.0",
            },
          };
        }

        case "tool": {
          const toolName = typeof payload.name === "string" ? payload.name.trim() : "";
          if (!toolName) {
            return {
              ok: false,
              error: { code: "bad-request", message: "Missing Memloom tool name", details: {} },
            };
          }
          const toolArgs =
            payload.arguments && typeof payload.arguments === "object" && !Array.isArray(payload.arguments)
              ? (payload.arguments as Record<string, unknown>)
              : {};
          const res = await dispatcher.callTool(toolName, toolArgs);
          return {
            ok: true,
            value: {
              ok: !res.isError,
              structuredContent: res.structuredContent,
              content: res.content,
            },
          };
        }

        case "open-browser": {
          const studio = await ensureStudioServer({
            vaultHome: dispatcher.getEngine().paths.home,
            workspacePath: options?.workspacePath,
            tab: normalizeStudioTab(typeof payload.tab === "string" ? payload.tab : undefined),
            openBrowser: payload.openBrowser !== false,
          });
          return {
            ok: true,
            value: {
              targetUrl: studio.targetUrl,
              url: studio.url,
              port: studio.port,
              pid: studio.pid,
              reused: studio.reused,
              browserOpened: studio.browserOpened,
            },
          };
        }

        default:
          return {
            ok: false,
            error: { code: "not-found", message: `Unknown Memloom DSH RPC endpoint: ${endpoint}`, details: {} },
          };
      }
    } catch (err) {
      return {
        ok: false,
        error: { code: "internal-error", message: String(err), details: {} },
      };
    }
  });

  return {
    token,
    dispose(): void {
      if (typeof unhandle === "function") {
        try {
          (unhandle as () => void)();
        } catch {
          // ignore
        }
      }
      if (ownDispatcher) {
        dispatcher.getEngine().queue.stop();
      }
    },
  };
}

/**
 * 向 DSH 原生工具注册表注册 Memloom 核心记忆工具，直接复用共享 `MemloomToolDispatcher` 与跨 Agent 存储库。
 */
export function registerDshMemloomTools(
  tools: DshToolsService,
  options?: {
    vaultHome?: string;
    workspacePath?: string;
    dispatcher?: MemloomToolDispatcher;
  },
): RegisteredDshMemloomTools {
  const ownDispatcher = !options?.dispatcher;
  const dispatcher =
    options?.dispatcher ??
    createMemloomDispatcher({
      vaultHome: options?.vaultHome,
      workspacePath: options?.workspacePath,
      defaultSourceAgent: "deepseek-harness",
      defaultChannel: "dsh-native",
      exposeAppOnlyTools: false,
    });

  const disposers: Array<() => void> = [];
  const registered: string[] = [];

  for (const spec of TOOLS) {
    if (!DSH_NATIVE_TOOL_NAMES.has(spec.name)) continue;
    try {
      const stop = tools.register({
        name: spec.name,
        description: spec.description || spec.name,
        parameters: (spec.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>,
        output: {
          schema: { type: "string", description: "Memloom tool output." },
          render(_args, value) {
            return [{ type: "text", text: String(value ?? "") }];
          },
        },
        async execute(rawArgs) {
          const args =
            rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
              ? { ...rawArgs }
              : {};
          if (spec.name === "memloom_open_workbench" && args.mode === undefined) {
            args.mode = "browser";
          }
          const res = await dispatcher.callTool(spec.name, args);
          const text = res.content.map((c) => c.text).filter(Boolean).join("\n");
          if (res.structuredContent && !text) {
            return JSON.stringify(res.structuredContent, null, 2);
          }
          return text || "OK";
        },
      });
      registered.push(spec.name);
      if (typeof stop === "function") {
        disposers.push(stop as () => void);
      }
    } catch {
      // Non-blocking: ignore duplicate tool name if user also configured MCP or another provider
    }
  }

  return {
    registered,
    dispose(): void {
      for (const stop of disposers.splice(0)) {
        try {
          stop();
        } catch {
          // ignore
        }
      }
      if (ownDispatcher) {
        dispatcher.getEngine().queue.stop();
      }
    },
  };
}

const PRE_STEP_RECALL_QUERY_LIMIT = 500;
const PRE_STEP_RECALL_DEFAULT_BUDGET = 800;

export interface DshPerTurnRecallOptions {
  workspacePath?: string;
  charBudget?: number;
}

/** 从 DSH 工作目录服务解析 Agent 当前工作目录；服务缺失或 ensure 失败时回退到配置路径。 */
async function resolveDshWorkspace(
  ctx: DshHostContext,
  agent: DshPreStepPayload["agent"],
  signal: AbortSignal | undefined,
  fallback?: string,
): Promise<string | undefined> {
  try {
    const service = ctx.get?.("workingDirectory") as
      | { ensure?: (agent: unknown, signal?: AbortSignal) => unknown }
      | undefined;
    if (typeof service?.ensure === "function") {
      const resolved = await service.ensure(agent, signal);
      if (typeof resolved === "string" && resolved.trim()) return resolved;
    }
  } catch {
    // 会话未就绪或步骤已取消时 ensure 会抛错，此时回退静态配置避免阻断模型步骤
  }
  return fallback;
}

/**
 * 通过 DSH `agent/pre-step` waterfall 实现轮内自动召回：
 * 每一步前用最后一条用户消息查询 Memloom，并把有界召回上下文追加为 recall 消息（不改 DSH 内核）。
 * 返回幂等 disposer；宿主不支持该事件或监听器注册失败时为 no-op。
 */
export function registerDshPerTurnRecall(
  ctx: DshHostContext,
  engine: MemloomEngine,
  options?: DshPerTurnRecallOptions,
): () => void {
  if (typeof ctx.on !== "function") return () => {};

  const charBudget = options?.charBudget ?? PRE_STEP_RECALL_DEFAULT_BUDGET;

  const buildRecallMessage = async (payload: DshPreStepPayload): Promise<DshPreStepMessage | undefined> => {
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (messages.length === 0) return undefined;

    const last = messages[messages.length - 1];
    const query = (Array.isArray(last?.content) ? last.content : [])
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text as string)
      .join(" ")
      .trim()
      .slice(0, PRE_STEP_RECALL_QUERY_LIMIT);
    if (!query) return undefined;

    const agent = payload.agent;
    const sessionId = String(agent?.id ?? agent?.session?.id ?? "");
    const workspace = await resolveDshWorkspace(ctx, agent, payload.signal, options?.workspacePath);
    const project = workspace ? normalizeProjectKey(workspace) : undefined;

    // 先声明为局部变量再传入：p0-core 正在为 CompileViewOptions 增加 recallReason，
    // 变量形式不触发“多余属性”检查，同时保留契约字段，待类型落地后自动受检。
    const viewOptions = {
      project,
      workspacePath: workspace,
      sessionId,
      query,
      recallReason: "turn",
      charBudget,
      maxRuntime: 3,
      maxTasks: 0,
      maxDocs: 1,
      maxSessions: 0,
    };
    const view = engine.compileView(viewOptions);
    const markdown = view.renderedMarkdown.trim();
    const hitCount = view.runtimeFacts.length + view.relevantDocs.length;
    // 编译器在零命中时仍会渲染固定标题与自动捕获引导语，这里只注入真正有召回内容的结果，避免污染提示词
    if (!markdown || hitCount === 0) return undefined;

    engine.audit.record({
      operation: "compile_view",
      targetSpace: project || "personal",
      summary: `Per-turn recall (pre-step) injected ${view.runtimeFacts.length} facts & ${view.relevantDocs.length} docs`,
      hitCount,
      hitIds: [...view.runtimeFacts.map((f) => f.id), ...view.relevantDocs.map((d) => d.id)],
      sourceAgent: "deepseek-harness",
      sessionId,
      channel: "dsh-native",
      ok: true,
    });

    return {
      id: crypto.randomUUID(),
      role: "user",
      content: [{ type: "text", text: `## Memloom recall (auto)\n${markdown.slice(0, charBudget)}` }],
      source: { kind: "memloom", form: "recall" },
    };
  };

  const handler = async (
    payload: DshPreStepPayload,
    next: () => Promise<DshPreStepDecision>,
  ): Promise<DshPreStepDecision> => {
    let ours: DshPreStepMessage | undefined;
    try {
      ours = await buildRecallMessage(payload);
    } catch {
      // 召回只是增强而非门禁：编译/审计异常只丢弃本次注入，下游 next 必须照常执行且只执行一次
      ours = undefined;
    }
    const downstream = await next();
    if (!ours || downstream.kind !== "enter") return downstream;
    return { ...downstream, messages: [...downstream.messages, ours] };
  };

  let disposeListener: (() => void) | undefined;
  try {
    const registered = ctx.on("agent/pre-step", handler);
    if (typeof registered === "function") disposeListener = registered as () => void;
  } catch {
    // 旧宿主可能不认识该事件名；注册失败时保持 no-op，插件其余能力不受影响
    return () => {};
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    try {
      disposeListener?.();
    } catch {
      // Cordis 可能已随插件卸载自动清理监听器，重复释放忽略即可
    }
  };
}

/**
 * 通过 DSH `agent/post-step` 捕获本轮高信号决策/踩坑并经 Smart Gate 写入共享库。
 * 使用消息 ID 去重防止重复捕获；宿主不支持该事件时安全降级为 no-op。
 */
export function registerDshPostStepCapture(
  ctx: DshHostContext,
  engine: MemloomEngine,
  options?: DshPerTurnRecallOptions,
): () => void {
  if (typeof ctx.on !== "function") return () => {};
  const seenMsgIds = new Set<string>();

  const handler = async (payload: DshPreStepPayload): Promise<void> => {
    try {
      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      if (messages.length === 0) return;
      const last = messages[messages.length - 1];
      const msgKey = String(last?.id || "");
      if (msgKey && seenMsgIds.has(msgKey)) return;
      const text = (Array.isArray(last?.content) ? last.content : [])
        .filter((b) => b?.type === "text" && typeof b.text === "string")
        .map((b) => b.text as string)
        .join(" ")
        .trim();
      if (!text || text.length < 16) return;
      const role = String(last?.role || "").toLowerCase().includes("user") ? "user" : "assistant";
      const workspace = await resolveDshWorkspace(ctx, payload.agent, payload.signal, options?.workspacePath);
      const project = workspace ? normalizeProjectKey(workspace) : "personal";
      const trace = extractByLocalRulesWithTrace(text, project, "deepseek-harness", { role });
      if (trace.candidates.length === 0) return;
      if (msgKey) {
        if (seenMsgIds.size > 512) seenMsgIds.clear();
        seenMsgIds.add(msgKey);
      }
      for (const cand of trace.candidates) {
        if (cand.kind === "task") {
          engine.inbox.addCandidate(cand);
        } else {
          engine.smartWriteFact({
            content: cand.content,
            domain: project,
            spaceId: project,
            tier: "L1",
            kind: cand.factKind ?? "fact",
            confidence: cand.confidence ?? 0.78,
            sourceAgent: "deepseek-harness",
            channel: "dsh-native",
          });
        }
      }
    } catch (err) {
      engine.diagnostics.warn("dsh-bridge", "agent/post-step capture failed", String(err));
    }
  };

  let disposeListener: (() => void) | undefined;
  try {
    const reg = ctx.on("agent/post-step", handler);
    if (typeof reg === "function") disposeListener = reg as () => void;
  } catch {
    return () => {};
  }
  return () => {
    try {
      disposeListener?.();
    } catch {
      // ignore double dispose
    }
  };
}

/**
 * Cordis 后端入口：挂载 `/memloom-studio` RPC 桥接与核心记忆工具，并在插件卸载时自动清理队列与句柄。
 */
export function apply(ctx: DshHostContext, config?: DshBridgeConfig): void {
  const sharedEngine = new MemloomEngine(config?.vaultHome, config?.workspacePath);
  const rpcDispatcher = createMemloomDispatcher({
    engine: sharedEngine,
    workspacePath: config?.workspacePath,
    defaultSourceAgent: "deepseek-harness",
    defaultChannel: "dsh-rpc",
    exposeAppOnlyTools: true,
  });
  const nativeToolsDispatcher = createMemloomDispatcher({
    engine: sharedEngine,
    workspacePath: config?.workspacePath,
    defaultSourceAgent: "deepseek-harness",
    defaultChannel: "dsh-native",
    exposeAppOnlyTools: false,
  });
  sharedEngine.queue.startAutoSync();
  ctx.on?.("dispose", () => {
    sharedEngine.queue.stop();
  });

  if (config?.perTurnRecall !== false) {
    const disposeRecall = registerDshPerTurnRecall(ctx, sharedEngine, {
      workspacePath: config?.workspacePath,
    });
    // 显式挂到 dispose：即便宿主不会自动回收监听器，卸载时也不会泄漏 pre-step 回调
    ctx.on?.("dispose", disposeRecall);
    const disposePostStep = registerDshPostStepCapture(ctx, sharedEngine, {
      workspacePath: config?.workspacePath,
    });
    ctx.on?.("dispose", disposePostStep);
  }

  const attachConnection = (connection: HostConnectionHandle | undefined, targetCtx: DshHostContext) => {
    if (!connection) return;
    const reg = registerDshMemloomRpc(connection, {
      vaultHome: config?.vaultHome,
      workspacePath: config?.workspacePath,
      dispatcher: rpcDispatcher,
    });
    targetCtx.on?.("dispose", () => reg.dispose());
  };

  if (typeof ctx.inject === "function") {
    ctx.inject(["connection", "webServer"], (webCtx) => {
      const webServer = webCtx.get?.("webServer") ?? webCtx.webServer;
      const scopedCtx =
        webServer !== undefined && typeof webCtx.extend === "function"
          ? webCtx.extend({ webServer })
          : webCtx;
      attachConnection(scopedCtx.connection ?? webCtx.connection, webCtx);
    });
  } else if (ctx.connection) {
    attachConnection(ctx.connection, ctx);
  }

  if (config?.registerTools !== false) {
    const attachTools = (tools: DshToolsService | undefined, targetCtx: DshHostContext) => {
      if (!tools || typeof tools.register !== "function") return;
      const reg = registerDshMemloomTools(tools, {
        vaultHome: config?.vaultHome,
        workspacePath: config?.workspacePath,
        dispatcher: nativeToolsDispatcher,
      });
      targetCtx.on?.("dispose", () => reg.dispose());
    };

    if (typeof ctx.inject === "function") {
      ctx.inject(["tools"], (toolsCtx) => {
        attachTools(toolsCtx.tools, toolsCtx);
      });
    } else if (ctx.tools) {
      attachTools(ctx.tools, ctx);
    }
  }
}

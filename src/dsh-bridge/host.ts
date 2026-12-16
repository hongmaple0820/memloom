import crypto from "node:crypto";
import { MemloomEngine } from "../index.js";
import { createMemloomDispatcher, loadWorkbenchHtml, TOOLS, type MemloomToolDispatcher } from "../mcp/dispatcher.js";
import { ensureStudioServer, normalizeStudioTab } from "../web/studio-launcher.js";
import { injectDshBridgeMeta } from "./bridge-core.js";
import {
  DSH_MEMLOOM_CHANNEL,
  type DshBridgeConfig,
  type DshHostContext,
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

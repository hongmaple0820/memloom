import crypto from "node:crypto";
import { createMemloomDispatcher, loadWorkbenchHtml, type MemloomToolDispatcher } from "../mcp/dispatcher.js";
import { ensureStudioServer, normalizeStudioTab } from "../web/studio-launcher.js";
import { injectDshBridgeMeta } from "./bridge-core.js";
import {
  DSH_MEMLOOM_CHANNEL,
  type DshBridgeConfig,
  type DshHostContext,
  type HostConnectionHandle,
} from "./dsh-types.js";

export const name = "dsh-memloom-bridge";
export const inject = { optional: ["connection"] };

export interface RegisteredDshMemloomRpc {
  token: string;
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
              error: { code: "bad-request", message: "Missing Memloom tool name" },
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
            error: { code: "not-found", message: `Unknown Memloom DSH RPC endpoint: ${endpoint}` },
          };
      }
    } catch (err) {
      return {
        ok: false,
        error: { code: "internal-error", message: String(err) },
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
 * Cordis 后端入口：挂载 `/memloom-studio` RPC 桥接并在插件卸载时自动清理队列与句柄。
 */
export function apply(ctx: DshHostContext, config?: DshBridgeConfig): void {
  const attach = (connection: HostConnectionHandle | undefined) => {
    if (!connection) return;
    const reg = registerDshMemloomRpc(connection, {
      vaultHome: config?.vaultHome,
      workspacePath: config?.workspacePath,
    });
    ctx.on?.("dispose", () => reg.dispose());
  };

  if (ctx.connection) {
    attach(ctx.connection);
    return;
  }

  ctx.inject?.(["connection"], (injectedCtx) => {
    attach(injectedCtx.connection);
  });
}

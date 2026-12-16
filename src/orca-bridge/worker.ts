import fs from "node:fs";
import { createMemloomDispatcher, type MemloomToolDispatcher } from "../mcp/dispatcher.js";

export interface OrcaHostPanelRpcPayload {
  name?: string;
  arguments?: Record<string, unknown>;
}

export interface OrcaPluginApi {
  panels?: {
    handle?(
      method: string,
      handler: (payload: unknown) => Promise<unknown> | unknown,
    ): (() => void) | void;
    post?(event: string, payload?: unknown): void;
  };
  host?: {
    call?(method: string, params?: Record<string, unknown>): Promise<unknown>;
  };
  on?(event: string, handler: (payload: unknown) => void): (() => void) | void;
  env?: {
    vaultHome?: string;
    workspacePath?: string;
  };
}

export interface OrcaBridgeRuntime {
  dispatcher: MemloomToolDispatcher;
  broadcastUpdate(reason: string): void;
  resolveWorkspaceContext(): Promise<Record<string, unknown>>;
  dispose(): Promise<void>;
}

const READ_ONLY_TOOLS = new Set([
  "memloom_open_workbench",
  "memloom_status",
  "memloom_compile_view",
  "memloom_search",
  "memloom_read_doc",
  "memloom_task_list",
  "memloom_agents_detect",
  "memloom_app_dashboard",
  "memloom_app_graph",
  "memloom_app_fact_lineage",
  "memloom_app_doc_get",
  "memloom_app_session_get",
]);

/**
 * 创建 Orca Trusted-Worker 与 Native Panel 之间的安全 RPC 运行时，
 * 直接复用共享记忆库与 Memloom Dispatcher，无需在受限 CSP 下发起本地 HTTP 请求。
 */
export function createOrcaBridgeRuntime(
  orca: OrcaPluginApi,
  options?: {
    vaultHome?: string;
    workspacePath?: string;
  },
): OrcaBridgeRuntime {
  const vaultHome = options?.vaultHome ?? orca.env?.vaultHome ?? process.env.MEMLOOM_HOME;
  const workspacePath = options?.workspacePath ?? orca.env?.workspacePath;
  const dispatcher = createMemloomDispatcher({
    vaultHome,
    workspacePath,
    defaultSourceAgent: "orca",
    defaultChannel: "orca-panel",
    exposeAppOnlyTools: true,
  });

  const cleanups: Array<() => void> = [];
  const watchers: fs.FSWatcher[] = [];
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const broadcastUpdate = (reason: string) => {
    if (disposed) return;
    try {
      orca.panels?.post?.("memloom.update", { reason, ts: Date.now() });
    } catch {
      // Ignore panel delivery errors when sidebar panel is closed
    }
  };

  const scheduleFsUpdate = (reason: string) => {
    if (disposed) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      broadcastUpdate(reason);
    }, 200);
    debounceTimer.unref?.();
  };

  const resolveWorkspaceContext = async (): Promise<Record<string, unknown>> => {
    if (typeof orca.host?.call === "function") {
      try {
        const res = await orca.host.call("workspace.readContext", {});
        if (res && typeof res === "object") {
          return {
            ...(workspacePath ? { workspacePath } : {}),
            ...(res as Record<string, unknown>),
          };
        }
      } catch {
        // Host context call unsupported or unavailable
      }
    }
    return workspacePath ? { workspacePath } : {};
  };

  if (typeof orca.panels?.handle === "function") {
    const unhandleTool = orca.panels.handle("memloom.tool", async (rawPayload: unknown) => {
      const payload = (rawPayload && typeof rawPayload === "object" ? rawPayload : {}) as OrcaHostPanelRpcPayload;
      const name = typeof payload.name === "string" ? payload.name.trim() : "";
      if (!name) {
        return {
          ok: false,
          error: "Missing Memloom tool name",
        };
      }
      const args =
        payload.arguments && typeof payload.arguments === "object" && !Array.isArray(payload.arguments)
          ? payload.arguments
          : {};
      try {
        const result = await dispatcher.callTool(name, args);
        if (!result.isError && !READ_ONLY_TOOLS.has(name)) {
          broadcastUpdate(`tool:${name}`);
        }
        return {
          ok: !result.isError,
          structuredContent: result.structuredContent,
          content: result.content,
          ...(result.isError ? { error: result.content?.[0]?.text || "Memloom tool failed" } : {}),
        };
      } catch (err) {
        return {
          ok: false,
          error: String(err instanceof Error ? err.message : err),
        };
      }
    });
    if (typeof unhandleTool === "function") cleanups.push(unhandleTool);

    const unhandleContext = orca.panels.handle("memloom.context", async () => resolveWorkspaceContext());
    if (typeof unhandleContext === "function") cleanups.push(unhandleContext);
  }

  try {
    const paths = dispatcher.getEngine().paths;
    for (const dir of [paths.memloomStateDir, paths.runtimeDir, paths.documentsDir]) {
      if (fs.existsSync(dir)) {
        const watcher = fs.watch(dir, () => scheduleFsUpdate("fs-watch"));
        watchers.push(watcher);
      }
    }
  } catch {
    // Fallback cleanly when fs.watch is unavailable
  }

  const dispose = async (): Promise<void> => {
    if (disposed) return;
    disposed = true;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // ignore handler cleanup error
      }
    }
    for (const w of watchers) {
      try {
        w.close();
      } catch {
        // ignore watcher close error
      }
    }
    dispatcher.getEngine().queue.stop();
  };

  return {
    dispatcher,
    broadcastUpdate,
    resolveWorkspaceContext,
    dispose,
  };
}

let activeRuntime: OrcaBridgeRuntime | null = null;

export default async function activate(orca: OrcaPluginApi): Promise<void> {
  if (activeRuntime) {
    await activeRuntime.dispose();
    activeRuntime = null;
  }
  activeRuntime = createOrcaBridgeRuntime(orca);
}

export async function deactivate(): Promise<void> {
  if (activeRuntime) {
    await activeRuntime.dispose();
    activeRuntime = null;
  }
}

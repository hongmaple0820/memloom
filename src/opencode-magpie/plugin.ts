import { createMemloomDispatcher } from "../mcp/dispatcher.js";
import { normalizeProjectKey } from "../config.js";
import { extractByLocalRulesWithTrace } from "../engine/extractor.js";

export interface OpenCodeMagpieToolDef {
  description: string;
  args: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export interface OpenCodeMagpiePluginContext {
  directory?: string;
  worktree?: string;
}

export interface MemloomDualPluginInstance {
  tool: Record<string, OpenCodeMagpieToolDef>;
  "experimental.chat.system.transform": (
    input: Record<string, unknown>,
    output: { system: string[] },
  ) => Promise<void>;
  event: (payload: { event?: { type?: string; properties?: Record<string, unknown> } }) => Promise<void>;
}

/**
 * 构建兼容 OpenCode 与 Magpie Tools（`/mcp/magpie/tools`）的统一 Memloom ESM 插件实例：
 * - 暴露核心记忆检索、写入、上下文编译与 Studio 启动工具；
 * - 支持在对话 system transform 时注入当前工作区 L0/L1 约束与上下文；
 * - 在 `memloom_open_workbench` 被调用且未显式指定 `embedded` 时默认以独立浏览器 Studio 呈现。
 */
export function createMemloomPlugin(options?: {
  vaultHome?: string;
  workspacePath?: string;
}): MemloomDualPluginInstance {
  const dispatcher = createMemloomDispatcher({
    vaultHome: options?.vaultHome,
    workspacePath: options?.workspacePath,
  });

  const execTool = async (name: string, rawArgs: Record<string, unknown> = {}): Promise<string> => {
    const args =
      name === "memloom_open_workbench" && rawArgs.mode === undefined
        ? { ...rawArgs, mode: "browser" }
        : rawArgs;
    const res = await dispatcher.callTool(name, args);
    const text = res.content.map((c) => c.text).filter(Boolean).join("\n");
    if (res.structuredContent && !text) {
      return JSON.stringify(res.structuredContent, null, 2);
    }
    return text || "OK";
  };

  const makeTool = (
    name: string,
    description: string,
    properties: Record<string, unknown>,
    required?: string[],
  ): OpenCodeMagpieToolDef => ({
    description,
    args: {
      type: "object",
      properties,
      ...(required?.length ? { required } : {}),
    },
    execute: (args) => execTool(name, args ?? {}),
  });

  return {
    tool: {
      memloom_status: makeTool(
        "memloom_status",
        "Inspect Memloom vault storage scope, memory tiers, tasks, sessions, and agent status.",
        {},
      ),
      memloom_compile_view: makeTool(
        "memloom_compile_view",
        "Compile bounded L0/L1/L2 memory context for the active workspace or topic.",
        {
          project: { type: "string", description: "Project or domain name" },
          workspacePath: { type: "string", description: "Workspace path" },
          query: { type: "string", description: "Optional focus query" },
          charBudget: { type: "number", description: "Max rendered characters" },
        },
      ),
      memloom_search: makeTool(
        "memloom_search",
        "Hybrid BM25 + vector + graph search across Memloom facts, notes, inbox, tasks, and sessions.",
        {
          query: { type: "string", description: "Search query text" },
          project: { type: "string", description: "Optional project filter" },
          limit: { type: "number", description: "Max hits (default 10)" },
        },
        ["query"],
      ),
      memloom_remember: makeTool(
        "memloom_remember",
        "Persist a durable preference, decision, guardrail, architecture note, or pitfall.",
        {
          content: { type: "string", description: "Memory statement to remember" },
          tier: { type: "string", description: "L0, L1, or L2" },
          kind: { type: "string", description: "preference | guardrail | decision | pitfall | note | pattern" },
          project: { type: "string", description: "Target space or project" },
        },
        ["content"],
      ),
      memloom_inbox_add: makeTool(
        "memloom_inbox_add",
        "Queue a candidate memory observation into Memloom Inbox for review.",
        {
          content: { type: "string", description: "Candidate memory text" },
          project: { type: "string" },
        },
        ["content"],
      ),
      memloom_task_upsert: makeTool(
        "memloom_task_upsert",
        "Create or update a cross-agent tracked task in Memloom.",
        {
          id: { type: "string" },
          title: { type: "string" },
          status: { type: "string", description: "todo | in_progress | blocked | done" },
          priority: { type: "string", description: "low | medium | high | urgent" },
        },
      ),
      memloom_handoff_save: makeTool(
        "memloom_handoff_save",
        "Save a structured cross-agent session checkpoint and next steps.",
        {
          summary: { type: "string" },
          project: { type: "string" },
          decisions: { type: "array", items: { type: "string" } },
          openItems: { type: "array", items: { type: "string" } },
        },
        ["summary"],
      ),
      memloom_open_workbench: makeTool(
        "memloom_open_workbench",
        "Open Memloom Studio Web Workbench in the user's browser and return a clickable local URL.",
        {
          tab: {
            type: "string",
            description: "composition | tiers | spaces | vault | inspector | skills | timeline | sync",
          },
          openBrowser: { type: "boolean" },
        },
      ),
    },
    async "experimental.chat.system.transform"(_input, output) {
      try {
        const eng = dispatcher.getEngine();
        const ws = options?.workspacePath;
        const proj = ws ? normalizeProjectKey(ws) : undefined;
        const view = eng.compileView({
          project: proj,
          workspacePath: ws,
          charBudget: 3200,
          maxRuntime: 6,
          maxTasks: 4,
          maxDocs: 3,
          maxSessions: 1,
        });
        if (view.renderedMarkdown && Array.isArray(output?.system)) {
          output.system.push(`[Memloom Memory Context]\n${view.renderedMarkdown}`);
          eng.audit.record({
            operation: "compile_view",
            targetSpace: proj || "personal",
            summary: `Injected ${view.runtimeFacts.length} facts & ${view.relevantDocs.length} docs via system transform`,
            hitCount: view.runtimeFacts.length + view.relevantDocs.length,
            hitIds: [...view.runtimeFacts.map((f) => f.id), ...view.relevantDocs.map((d) => d.id)],
            sourceAgent: "opencode",
            channel: "mcp",
            ok: true,
          });
        }
      } catch (err) {
        try {
          dispatcher.getEngine().diagnostics.warn("opencode-plugin", "system.transform failed", String(err));
        } catch {
          // non-blocking
        }
      }
    },
    async event(payload) {
      const ev = payload?.event;
      if (!ev || ev.type !== "session.idle") return;
      const props = (ev.properties && typeof ev.properties === "object" ? ev.properties : {}) as Record<string, unknown>;
      const summary = typeof props.summary === "string" ? props.summary.trim() : "";
      const lastUser = typeof props.lastUserMessage === "string" ? props.lastUserMessage.trim() : "";
      const rawMessages = Array.isArray(props.messages) ? props.messages : [];
      const userParts: string[] = lastUser ? [lastUser] : [];
      const assistantParts: string[] = [];
      for (const msg of rawMessages.slice(-12)) {
        if (!msg || typeof msg !== "object") continue;
        const m = msg as { role?: unknown; content?: unknown; text?: unknown };
        const txt = typeof m.content === "string" ? m.content : typeof m.text === "string" ? m.text : "";
        if (!txt.trim()) continue;
        if (String(m.role || "").toLowerCase().includes("user")) userParts.push(txt.trim());
        else assistantParts.push(txt.trim());
      }
      if (!summary && userParts.length === 0 && assistantParts.length === 0) return;

      const eng = dispatcher.getEngine();
      const proj = options?.workspacePath ? normalizeProjectKey(options.workspacePath) : "personal";
      let capturedStructured = 0;
      try {
        const userTrace = userParts.length > 0
          ? extractByLocalRulesWithTrace(userParts.join("\n"), proj, "opencode", { role: "user" })
          : { candidates: [], blocked: [] };
        const assistantTrace = assistantParts.length > 0
          ? extractByLocalRulesWithTrace(assistantParts.join("\n"), proj, "opencode", { role: "assistant" })
          : { candidates: [], blocked: [] };
        for (const cand of [...userTrace.candidates, ...assistantTrace.candidates]) {
          if (cand.kind === "task") {
            eng.inbox.addCandidate(cand);
          } else {
            eng.smartWriteFact({
              content: cand.content,
              domain: proj,
              spaceId: proj,
              tier: "L1",
              kind: cand.factKind ?? "fact",
              confidence: cand.confidence ?? 0.78,
              sourceAgent: "opencode",
              channel: "mcp",
            });
          }
          capturedStructured++;
        }
        if (summary && capturedStructured === 0) {
          await dispatcher.callTool("memloom_inbox_add", { content: summary });
        }
      } catch (err) {
        try {
          eng.diagnostics.warn("opencode-plugin", "session.idle capture failed", String(err));
        } catch {
          // non-blocking idle capture
        }
      }
    },
  };
}

/**
 * OpenCode & Magpie Tools 约定异步插件入口。
 */
export async function MemloomPlugin(
  ctx?: OpenCodeMagpiePluginContext,
): Promise<MemloomDualPluginInstance> {
  return createMemloomPlugin({
    workspacePath: ctx?.worktree || ctx?.directory,
  });
}

export default MemloomPlugin;

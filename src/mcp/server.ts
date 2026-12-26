#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import {
  buildDashboardPayload,
  createMemloomDispatcher,
  loadWorkbenchHtml,
  MCP_APP_MIME,
  WORKBENCH_RESOURCE_URI,
} from "./dispatcher.js";
import { startStudioServer } from "../web/studio-server.js";
import { normalizeSourceAgent } from "../web/studio-launcher.js";

export { buildDashboardPayload, loadWorkbenchHtml };

function readArgValue(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) {
    return argv[idx + 1];
  }
  const eq = argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : undefined;
}

/**
 * 以独立后台守护进程方式运行单实例 Web Studio（空闲超期自动释放，防止 MCP 退出后浏览器断连）。
 */
export async function runStudioDaemon(argv: string[]): Promise<void> {
  const vaultHome = readArgValue(argv, "--home");
  const workspacePath = readArgValue(argv, "--workspace");
  const portRaw = Number(readArgValue(argv, "--port"));
  const idleRaw = Number(readArgValue(argv, "--idle-ms"));
  const srv = await startStudioServer({
    port: Number.isFinite(portRaw) && portRaw >= 0 ? portRaw : 0,
    vaultHome,
    workspacePath,
    idleTimeoutMs: Number.isFinite(idleRaw) && idleRaw > 0 ? idleRaw : 30 * 60 * 1000,
    registerSession: true,
    onIdleShutdown: () => {
      process.exit(0);
    },
  });
  const shutdown = () => {
    void srv.close().then(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

export async function startMcpServer(argv: string[] = process.argv.slice(2)): Promise<void> {
  let server!: Server;
  let workbenchResourceRead = false;
  const explicitHostAgent =
    normalizeSourceAgent(readArgValue(argv, "--agent")) ??
    normalizeSourceAgent(process.env.MEMLOOM_SOURCE_AGENT);

  const dispatcher = createMemloomDispatcher({
    defaultChannel: "mcp",
    defaultSourceAgent: explicitHostAgent,
    getSourceAgent: () => explicitHostAgent ?? normalizeSourceAgent(server?.getClientVersion()?.name),
    getHostUiContext: () => ({
      clientCapabilities: server.getClientCapabilities() as Record<string, unknown> | undefined,
      clientInfo: server.getClientVersion(),
      workbenchResourceRead,
    }),
  });
  dispatcher.getEngine().queue.startAutoSync();
  if (process.env.NODE_ENV !== "test" && process.env.MEMLOOM_DISABLE_AUTO_SYNC !== "1") {
    dispatcher.getEngine().queue.startAutoSleep(async () => {
      const eng = dispatcher.getEngine();
      const r = await eng.sleep.runSleepCycleAsync({ llm: eng.llm, reviewLedger: eng.reviewLedger });
      return {
        detail: `spilled:${r.spilledL1ToL2},digests:${r.synthesizedDigestNotes.length},l3:${r.archivedL2FactsToL3 ?? 0}`,
      };
    });
  }

  server = new Server(
    { name: "memloom", version: "5.0.0" },
    { capabilities: { tools: {}, resources: {} } },
  );

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: WORKBENCH_RESOURCE_URI,
        name: "Memloom Cognitive Graph Studio",
        description:
          "Interactive Star-Graph, Fact Lineage Diff, Inbox, Domains, Timeline, Multi-Agent Switchboard & Encrypted Cloud Sync.",
        mimeType: MCP_APP_MIME,
        _meta: { ui: { prefersBorder: false } },
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    if (request.params.uri !== WORKBENCH_RESOURCE_URI) {
      throw new Error(`Unknown resource URI: ${request.params.uri}`);
    }
    workbenchResourceRead = true;
    return {
      contents: [
        {
          uri: WORKBENCH_RESOURCE_URI,
          mimeType: MCP_APP_MIME,
          text: loadWorkbenchHtml(),
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    };
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: dispatcher.listTools() }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const res = await dispatcher.callTool(
      request.params.name,
      (request.params.arguments ?? {}) as Record<string, unknown>,
    );
    return {
      isError: res.isError,
      content: res.content,
      ...(res.structuredContent ? { structuredContent: res.structuredContent } : {}),
    };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const entryArg = process.argv[1]?.replace(/\\/g, "/") ?? "";
const isMain = entryArg.endsWith("/mcp/server.js") || entryArg.endsWith("/memloom-mcp.mjs");
if (isMain) {
  const runner = process.argv.includes("--studio-daemon")
    ? runStudioDaemon(process.argv.slice(2))
    : startMcpServer();
  runner.catch((err) => {
    process.stderr.write(`memloom-mcp fatal: ${String(err)}\n`);
    process.exit(1);
  });
}

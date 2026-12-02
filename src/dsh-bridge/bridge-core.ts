import { DSH_MEMLOOM_CHANNEL, type ClientConnectionHandle } from "./dsh-types.js";

export interface DshBridgeMessageRequest {
  type: "memloom-dsh-rpc";
  id: string;
  token: string;
  name: string;
  arguments?: Record<string, unknown>;
}

/**
 * 向单文件 `workbench.html` 注入 DSH Bridge 元信息与一次性令牌，启用安全 postMessage RPC 通道。
 */
export function injectDshBridgeMeta(baseHtml: string, bridgeToken: string): string {
  const safeToken = bridgeToken.replace(/[^a-zA-Z0-9_-]/g, "");
  const metaTags = `<meta name="memloom-dsh-bridge" content="1" /><meta name="memloom-dsh-token" content="${safeToken}" />`;
  return baseHtml.includes("</head>") ? baseHtml.replace("</head>", `${metaTags}\n</head>`) : `${metaTags}\n${baseHtml}`;
}

/**
 * 创建浏览端 iframe `postMessage` 到 DSH Cordis RPC 的安全转发处理器，校验令牌后转发 `tool` 调用并回传响应。
 */
export function createDshBridgeMessageHandler(
  connection: ClientConnectionHandle,
  expectedToken: string,
  postReply: (msg: Record<string, unknown>) => void,
): (rawData: unknown) => Promise<void> {
  return async (rawData: unknown): Promise<void> => {
    if (!rawData || typeof rawData !== "object") return;
    const msg = rawData as Partial<DshBridgeMessageRequest>;
    if (msg.type !== "memloom-dsh-rpc") return;
    if (!expectedToken || msg.token !== expectedToken) return;
    if (typeof msg.id !== "string" || !msg.id) return;
    if (typeof msg.name !== "string" || !msg.name) {
      postReply({
        type: "memloom-dsh-rpc-res",
        id: msg.id,
        ok: false,
        error: "Missing Memloom tool name",
      });
      return;
    }

    try {
      const rpcRes = await connection.rpc.call(DSH_MEMLOOM_CHANNEL, "tool", {
        name: msg.name,
        arguments: msg.arguments ?? {},
      });
      if (!rpcRes.ok) {
        postReply({
          type: "memloom-dsh-rpc-res",
          id: msg.id,
          ok: false,
          error: rpcRes.error?.message || "DSH RPC call failed",
        });
        return;
      }
      const val = (rpcRes.value && typeof rpcRes.value === "object" ? rpcRes.value : {}) as {
        ok?: boolean;
        structuredContent?: Record<string, unknown>;
        content?: Array<{ type: string; text?: string }>;
        error?: string;
      };
      postReply({
        type: "memloom-dsh-rpc-res",
        id: msg.id,
        ok: val.ok !== false,
        structuredContent: val.structuredContent,
        content: val.content,
        ...(val.error ? { error: val.error } : {}),
      });
    } catch (err) {
      postReply({
        type: "memloom-dsh-rpc-res",
        id: msg.id,
        ok: false,
        error: String(err),
      });
    }
  };
}

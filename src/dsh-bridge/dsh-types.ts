export const DSH_MEMLOOM_CHANNEL = "/memloom-studio";
export const DSH_MEMLOOM_PANEL_ID = "memloom";

export type RpcError = {
  code?: string;
  message: string;
  details?: unknown;
};

export type RpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; error: RpcError };

export type HostRpcHandler = (
  endpoint: string,
  payload: unknown,
  signal?: AbortSignal,
) => Promise<RpcResult<unknown>>;

export interface HostConnectionHandle {
  rpc: {
    handle(channel: string, handler: HostRpcHandler): (() => void) | unknown;
  };
}

export interface ClientConnectionHandle {
  rpc: {
    call(
      channel: string,
      endpoint: string,
      payload?: unknown,
      signal?: AbortSignal,
    ): Promise<RpcResult<unknown>>;
  };
}

export interface DshBridgeConfig {
  vaultHome?: string;
  workspacePath?: string;
  registerTools?: boolean;
  /** 是否通过 `agent/pre-step` 注入轮内自动召回（默认开启，显式传 false 关闭）。 */
  perTurnRecall?: boolean;
}

export interface DshToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  output?: {
    schema?: Record<string, unknown>;
    render?: (args: Record<string, unknown>, value: unknown) => Array<{ type: "text"; text: string }>;
  };
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export interface DshToolsService {
  register(tool: DshToolDefinition): (() => void) | unknown;
  get?(name: string, scope?: unknown): unknown;
}

/** DSH `agent/pre-step` 消息中 Memloom 召回需要的字段子集（不耦合 DSH 内部类型）。 */
export interface DshPreStepMessage {
  id?: string;
  role?: string;
  content?: Array<{ type?: string; text?: string } & Record<string, unknown>>;
  source?: { kind?: string; form?: string } & Record<string, unknown>;
}

export interface DshPreStepPayload {
  agent?: { id?: string; session?: { id?: string } };
  messages?: DshPreStepMessage[];
  turn?: number;
  step?: number;
  signal?: AbortSignal;
}

export type DshPreStepDecision =
  | { kind: "reject" }
  | { kind: "enter"; messages: DshPreStepMessage[]; startsRequestSeries?: true };

export interface DshHostContext {
  connection?: HostConnectionHandle;
  tools?: DshToolsService;
  webServer?: unknown;
  get?(name: string): unknown;
  extend?(props: Record<string, unknown>): DshHostContext;
  inject?(deps: string[], callback: (ctx: DshHostContext) => unknown): unknown;
  effect?(callback: () => unknown, label?: string): unknown;
  // Cordis 事件总线：除 dispose 外还要监听 agent/pre-step 等 waterfall 事件，因此放宽事件名与监听器签名
  on?(event: string, listener: (...args: any[]) => unknown): unknown;
}

export interface DshClientContext {
  connection: ClientConnectionHandle;
  slots: {
    inject(slotName: string, fn: () => () => void): () => void;
    register(meta: Record<string, unknown>, comp: unknown): () => void;
  };
  layout?: {
    selectPanel?(id: string | null): void;
  };
}

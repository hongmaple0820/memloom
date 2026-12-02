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
}

export interface DshHostContext {
  connection?: HostConnectionHandle;
  inject?(deps: string[], callback: (ctx: DshHostContext) => unknown): unknown;
  on?(event: "dispose", listener: () => void): unknown;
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

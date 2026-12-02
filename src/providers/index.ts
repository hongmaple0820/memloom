import { atomicWriteJsonSync, readJsonSafe } from "../config.js";
import type { ProviderSecretStoreFile } from "../engine/embedding-provider.js";
import type { VaultPaths } from "../types.js";

export type RemoteProviderId = "memloom-native" | "mem0" | "openviking" | "hindsight" | "supermemory";

export interface ProviderCapabilities {
  search: boolean;
  remember: boolean;
  forget: boolean;
  graph: boolean;
  kind: "local" | "remote";
}

export interface ProviderDescriptor {
  id: RemoteProviderId;
  label: string;
  summary: string;
  defaultEndpoint?: string;
  capabilities: ProviderCapabilities;
}

export interface ProviderConnectionView {
  providerId: RemoteProviderId;
  label: string;
  summary: string;
  enabled: boolean;
  configured: boolean;
  endpoint: string;
  apiKeyConfigured: boolean;
  account?: string;
  user?: string;
  targetUri?: string;
  capabilities: ProviderCapabilities;
}

export interface RemoteMemoryHit {
  id: string;
  content: string;
  score: number;
  spaceId: string;
  providerId: RemoteProviderId;
  createdAt?: string;
}

export const PROVIDER_CATALOG: ProviderDescriptor[] = [
  {
    id: "memloom-native",
    label: "Memloom Pure-File Native",
    summary: "Zero-SQLite, zero-CLI local JSONL + 4-type graph space storage compatible with dsh-mnemon.",
    capabilities: { search: true, remember: true, forget: true, graph: true, kind: "local" },
  },
  {
    id: "mem0",
    label: "Mem0",
    summary: "Managed or self-hosted Mem0 v1 HTTP memory API adapter.",
    defaultEndpoint: "https://api.mem0.ai/v1",
    capabilities: { search: true, remember: true, forget: true, graph: false, kind: "remote" },
  },
  {
    id: "openviking",
    label: "OpenViking",
    summary: "Hierarchical context & URI-scoped memory provider HTTP adapter.",
    defaultEndpoint: "http://127.0.0.1:1933",
    capabilities: { search: true, remember: true, forget: true, graph: false, kind: "remote" },
  },
  {
    id: "hindsight",
    label: "Hindsight",
    summary: "Agent coding bank & reflective memory HTTP adapter.",
    defaultEndpoint: "http://127.0.0.1:8888",
    capabilities: { search: true, remember: true, forget: false, graph: true, kind: "remote" },
  },
  {
    id: "supermemory",
    label: "Supermemory",
    summary: "Cloud semantic knowledge & memory container v3 HTTP adapter.",
    defaultEndpoint: "https://api.supermemory.ai/v3",
    capabilities: { search: true, remember: true, forget: true, graph: false, kind: "remote" },
  },
];

/**
 * Level-3 Pluggable Memory Space Provider Registry & HTTP Adapters.
 * Stores provider credentials safely in `state/memory-providers.json` (`0600`) with empty-input secret preservation.
 */
export class MemoryProviderRegistry {
  constructor(private readonly paths: VaultPaths) {}

  private readStore(): ProviderSecretStoreFile {
    return readJsonSafe<ProviderSecretStoreFile>(this.paths.providersConfigPath, { version: 1, providers: {} });
  }

  listProviders(): ProviderConnectionView[] {
    const store = this.readStore();
    return PROVIDER_CATALOG.map((desc) => {
      if (desc.id === "memloom-native") {
        return {
          providerId: desc.id,
          label: desc.label,
          summary: desc.summary,
          enabled: true,
          configured: true,
          endpoint: this.paths.dataDir,
          apiKeyConfigured: false,
          capabilities: desc.capabilities,
        };
      }
      const saved = store.providers?.[desc.id];
      const endpoint = saved?.endpoint || desc.defaultEndpoint || "";
      const apiKeyConfigured = Boolean(saved?.apiKey);
      return {
        providerId: desc.id,
        label: desc.label,
        summary: desc.summary,
        enabled: Boolean(saved?.enabled),
        configured: Boolean(endpoint && (apiKeyConfigured || endpoint.includes("127.0.0.1") || endpoint.includes("localhost"))),
        endpoint,
        apiKeyConfigured,
        account: saved?.account,
        user: saved?.user,
        targetUri: saved?.targetUri,
        capabilities: desc.capabilities,
      };
    });
  }

  /**
   * Updates provider connection settings. Leaving `apiKey` empty preserves any previously saved secret;
   * pass `clearApiKey: true` explicitly to remove a saved secret (matching dsh-mnemon's safe credential rule).
   */
  updateProvider(input: {
    providerId: Exclude<RemoteProviderId, "memloom-native">;
    enabled?: boolean;
    endpoint?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    account?: string;
    user?: string;
    targetUri?: string;
  }): ProviderConnectionView {
    const store = this.readStore();
    store.providers ??= {};
    const prev = store.providers[input.providerId] ?? {};
    const nextKey = input.clearApiKey
      ? undefined
      : input.apiKey && input.apiKey.trim() !== ""
        ? input.apiKey.trim()
        : prev.apiKey;

    store.providers[input.providerId] = {
      ...prev,
      enabled: input.enabled ?? prev.enabled ?? true,
      endpoint: input.endpoint !== undefined ? input.endpoint.trim().replace(/\/+$/, "") : prev.endpoint,
      apiKey: nextKey,
      account: input.account ?? prev.account,
      user: input.user ?? prev.user,
      targetUri: input.targetUri ?? prev.targetUri,
    };

    atomicWriteJsonSync(this.paths.providersConfigPath, store, 0o600);
    return this.listProviders().find((p) => p.providerId === input.providerId)!;
  }

  async searchRemote(
    providerId: RemoteProviderId,
    spaceId: string,
    query: string,
    limit = 6,
    fetcher: typeof fetch = fetch,
  ): Promise<RemoteMemoryHit[]> {
    if (providerId === "memloom-native") return [];
    const store = this.readStore();
    const cfg = store.providers?.[providerId];
    const desc = PROVIDER_CATALOG.find((d) => d.id === providerId);
    const endpoint = (cfg?.endpoint || desc?.defaultEndpoint || "").replace(/\/+$/, "");
    if (!cfg?.enabled || !endpoint) return [];

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) {
      headers.Authorization = providerId === "mem0" ? `Token ${cfg.apiKey}` : `Bearer ${cfg.apiKey}`;
      headers["X-API-Key"] = cfg.apiKey;
    }

    const signal = AbortSignal.timeout(8_000);
    try {
      let url = `${endpoint}/search`;
      let body: Record<string, unknown> = { query, limit, space_id: spaceId };

      if (providerId === "mem0") {
        url = `${endpoint}/memories/search/`;
        body = { query, user_id: cfg.user || spaceId, top_k: limit };
      } else if (providerId === "openviking") {
        url = `${endpoint}/api/v1/search/find`;
        body = { query, target_uri: cfg.targetUri || `viking://memories/${spaceId}`, limit };
      } else if (providerId === "hindsight") {
        url = `${endpoint}/v1/default/banks/${encodeURIComponent(spaceId)}/memories/recall`;
        body = { query, budget: "mid", max_tokens: 2048 };
      } else if (providerId === "supermemory") {
        url = `${endpoint}/search`;
        body = { q: query, containerTags: [spaceId], limit };
      }

      const res = await fetcher(url, { method: "POST", headers, body: JSON.stringify(body), signal });
      if (!res.ok) return [];
      const data = (await res.json()) as Record<string, unknown>;
      const list = (
        Array.isArray(data.results)
          ? data.results
          : Array.isArray(data.memories)
            ? data.memories
            : Array.isArray(data.items)
              ? data.items
              : Array.isArray(data)
                ? data
                : []
      ) as Array<Record<string, unknown>>;

      return list.slice(0, limit).flatMap((item, idx) => {
        const content = String(item.memory || item.content || item.text || item.chunk || "").trim();
        if (!content) return [];
        const rawScore = typeof item.score === "number" ? item.score : Math.max(0.3, 0.9 - idx * 0.08);
        return [
          {
            id: String(item.id || `${providerId}-${idx}`),
            content,
            score: Math.max(0, Math.min(1, rawScore)),
            spaceId,
            providerId,
            createdAt: typeof item.created_at === "string" ? item.created_at : undefined,
          },
        ];
      });
    } catch {
      return [];
    }
  }

  async rememberRemote(
    providerId: RemoteProviderId,
    spaceId: string,
    content: string,
    fetcher: typeof fetch = fetch,
  ): Promise<{ ok: boolean; remoteId?: string; error?: string }> {
    if (providerId === "memloom-native") return { ok: true };
    const store = this.readStore();
    const cfg = store.providers?.[providerId];
    const desc = PROVIDER_CATALOG.find((d) => d.id === providerId);
    const endpoint = (cfg?.endpoint || desc?.defaultEndpoint || "").replace(/\/+$/, "");
    if (!cfg?.enabled || !endpoint) {
      return { ok: false, error: `Provider ${providerId} is not enabled or configured.` };
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) {
      headers.Authorization = providerId === "mem0" ? `Token ${cfg.apiKey}` : `Bearer ${cfg.apiKey}`;
      headers["X-API-Key"] = cfg.apiKey;
    }

    const signal = AbortSignal.timeout(8_000);
    try {
      let url = `${endpoint}/memories`;
      let body: Record<string, unknown> = { content, space_id: spaceId };

      if (providerId === "mem0") {
        url = `${endpoint}/memories/`;
        body = { messages: [{ role: "user", content }], user_id: cfg.user || spaceId };
      } else if (providerId === "openviking") {
        url = `${endpoint}/api/v1/resources`;
        body = { content, target_uri: cfg.targetUri || `viking://memories/${spaceId}` };
      } else if (providerId === "hindsight") {
        url = `${endpoint}/v1/default/banks/${encodeURIComponent(spaceId)}/memories`;
        body = { items: [{ content }] };
      } else if (providerId === "supermemory") {
        url = `${endpoint}/memories`;
        body = { content, containerTags: [spaceId] };
      }

      const res = await fetcher(url, { method: "POST", headers, body: JSON.stringify(body), signal });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: true, remoteId: typeof data.id === "string" ? data.id : undefined };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }
}

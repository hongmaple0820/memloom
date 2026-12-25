import { DEFAULT_SETTINGS } from "../store/settings.js";

export interface DetectLocalEmbeddingOptions {
  endpoint?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface LocalEmbeddingDetection {
  available: boolean;
  provider: "ollama" | "none";
  endpoint: string;
  model?: string;
  reason: string;
}

const DEFAULT_TIMEOUT_MS = 800;

/**
 * 从 Ollama /api/tags 返回的模型名里挑一个可用的嵌入模型。
 * 优先 nomic-embed-text（默认型号最稳），其次任意名字含 embed 的模型；纯函数，便于单测。
 */
export function pickOllamaEmbeddingModel(names: string[]): string | undefined {
  const cleaned = names.map((name) => name.trim()).filter((name) => name.length > 0);
  const lower = (name: string) => name.toLowerCase();

  // 无 tag 或 :latest 优先：这是 Ollama 本地默认拉取时最常见的名字
  const preferred = cleaned.find((name) => {
    const lowered = lower(name);
    return lowered === "nomic-embed-text" || lowered === "nomic-embed-text:latest";
  });
  if (preferred) return preferred;

  // 其他 nomic-embed-text 变体（如 :v1.5 或带 registry 前缀）
  const nomicVariant = cleaned.find((name) => lower(name).includes("nomic-embed-text"));
  if (nomicVariant) return nomicVariant;

  // 兜底：任意名字含 embed 的模型
  return cleaned.find((name) => lower(name).includes("embed"));
}

/**
 * 探测本机 Ollama 是否提供嵌入模型。
 * 任何错误/超时都折叠为 available:false，setup 不能因为没装 Ollama 而失败。
 */
export async function detectLocalEmbedding(
  options: DetectLocalEmbeddingOptions = {},
): Promise<LocalEmbeddingDetection> {
  const endpoint = (options.endpoint?.trim() || DEFAULT_SETTINGS.embedding.endpoint).replace(/\/+$/, "");
  const timeoutMs =
    typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;

  const unavailable = (reason: string): LocalEmbeddingDetection => ({
    available: false,
    provider: "none",
    endpoint,
    reason,
  });

  try {
    const res = await fetchImpl(`${endpoint}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return unavailable(`http ${res.status}`);

    const data: unknown = await res.json();
    const rawModels =
      typeof data === "object" && data !== null && Array.isArray((data as { models?: unknown }).models)
        ? (data as { models: unknown[] }).models
        : [];
    const names = rawModels
      .map((entry) => {
        if (typeof entry !== "object" || entry === null) return "";
        const record = entry as { name?: unknown; model?: unknown };
        if (typeof record.name === "string") return record.name;
        if (typeof record.model === "string") return record.model;
        return "";
      })
      .filter((name) => name.trim().length > 0);

    const model = pickOllamaEmbeddingModel(names);
    if (!model) {
      return unavailable(names.length === 0 ? "no models reported by /api/tags" : "no embedding model found");
    }
    return {
      available: true,
      provider: "ollama",
      endpoint,
      model,
      reason: `detected embedding model ${model}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return unavailable(message || "request failed");
  }
}

import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync, atomicWriteJsonSync, readJsonSafe, slugify } from "../config.js";
import type { EmbeddingSettingsConfig, VaultPaths } from "../types.js";
import { cosineSimilarity } from "./vectors.js";

export interface ProviderSecretStoreFile {
  version: 1;
  embeddingApiKey?: string;
  providers?: Record<
    string,
    {
      enabled?: boolean;
      endpoint?: string;
      apiKey?: string;
      account?: string;
      user?: string;
      targetUri?: string;
      extra?: Record<string, string | number | boolean>;
    }
  >;
}

interface DenseEmbeddingRow {
  hash: string;
  dim: number;
  vecBase64: string;
  updatedAt: string;
}

function encodeFloat32Base64(vec: Float32Array): string {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString("base64");
}

function decodeFloat32Base64(b64: string): Float32Array {
  const buf = Buffer.from(b64, "base64");
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return new Float32Array(copy.buffer);
}

function l2Normalize(raw: number[]): Float32Array {
  const arr = new Float32Array(raw.length);
  let sq = 0;
  for (let i = 0; i < raw.length; i++) {
    const v = Number(raw[i]) || 0;
    arr[i] = v;
    sq += v * v;
  }
  if (sq > 1e-9) {
    const inv = 1 / Math.sqrt(sq);
    for (let i = 0; i < arr.length; i++) arr[i] *= inv;
  }
  return arr;
}

/**
 * Optional Level-2 Dense Semantic Embedding Provider (Ollama / OpenAI-compatible `/embeddings`).
 * - Credentials isolated in `state/memory-providers.json` (`0600`) — never leaked to UI or Pack exports
 * - Async background backfill stored in `state/memloom/embeddings/<provider>-<model>.jsonl`
 * - Gracefully degrades to zero-config local 256-dim feature hashing whenever unconfigured or offline
 */
export class DenseEmbeddingEngine {
  private memCache = new Map<string, Float32Array>();
  private loadedModelKey = "";

  constructor(private readonly paths: VaultPaths) {}

  readSecretStore(): ProviderSecretStoreFile {
    return readJsonSafe<ProviderSecretStoreFile>(this.paths.providersConfigPath, { version: 1, providers: {} });
  }

  saveEmbeddingApiKey(apiKey: string | null): void {
    const current = this.readSecretStore();
    if (apiKey === null) {
      delete current.embeddingApiKey;
    } else if (apiKey.trim() !== "") {
      current.embeddingApiKey = apiKey.trim();
    }
    atomicWriteJsonSync(this.paths.providersConfigPath, current, 0o600);
  }

  hasConfiguredApiKey(cfg: EmbeddingSettingsConfig): boolean {
    if (cfg.apiKeyEnvVar && process.env[cfg.apiKeyEnvVar]?.trim()) return true;
    return Boolean(this.readSecretStore().embeddingApiKey);
  }

  private resolveApiKey(cfg: EmbeddingSettingsConfig): string | undefined {
    const fromEnv = cfg.apiKeyEnvVar ? process.env[cfg.apiKeyEnvVar]?.trim() : undefined;
    if (fromEnv) return fromEnv;
    return this.readSecretStore().embeddingApiKey;
  }

  private cacheFilePath(cfg: EmbeddingSettingsConfig): string {
    const key = slugify(`${cfg.provider}-${cfg.model || "default"}`, 64);
    return path.join(this.paths.embeddingsDir, `${key}.jsonl`);
  }

  private ensureCacheLoaded(cfg: EmbeddingSettingsConfig): void {
    if (cfg.provider === "none") return;
    const modelKey = `${cfg.provider}:${cfg.model}`;
    if (this.loadedModelKey === modelKey) return;
    this.memCache.clear();
    this.loadedModelKey = modelKey;

    const p = this.cacheFilePath(cfg);
    if (!fs.existsSync(p)) return;
    try {
      const lines = fs.readFileSync(p, "utf8").split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const row = JSON.parse(line) as DenseEmbeddingRow;
        if (row.hash && row.vecBase64) {
          this.memCache.set(row.hash, decodeFloat32Base64(row.vecBase64));
        }
      }
    } catch {
      // ignore corrupted line
    }
  }

  getCachedVector(cfg: EmbeddingSettingsConfig, contentHash: string): Float32Array | null {
    if (cfg.provider === "none") return null;
    this.ensureCacheLoaded(cfg);
    return this.memCache.get(contentHash) ?? null;
  }

  async embedSingle(
    cfg: EmbeddingSettingsConfig,
    text: string,
    fetcher: typeof fetch = fetch,
  ): Promise<Float32Array | null> {
    if (cfg.provider === "none" || !cfg.endpoint.trim() || !cfg.model.trim()) return null;
    const cleanEndpoint = cfg.endpoint.trim().replace(/\/+$/, "");
    const signal = AbortSignal.timeout(8_000);

    try {
      if (cfg.provider === "ollama") {
        const res = await fetcher(`${cleanEndpoint}/api/embed`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: cfg.model.trim(), input: text.slice(0, 6000) }),
          signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { embeddings?: number[][]; embedding?: number[] };
        const raw = data.embeddings?.[0] ?? data.embedding;
        return Array.isArray(raw) && raw.length > 0 ? l2Normalize(raw) : null;
      }

      const apiKey = this.resolveApiKey(cfg);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const url = cleanEndpoint.endsWith("/embeddings") ? cleanEndpoint : `${cleanEndpoint}/embeddings`;
      const res = await fetcher(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: cfg.model.trim(), input: text.slice(0, 6000) }),
        signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
      const raw = data.data?.[0]?.embedding;
      return Array.isArray(raw) && raw.length > 0 ? l2Normalize(raw) : null;
    } catch {
      return null;
    }
  }

  /**
   * Background backfill for un-embedded items (`state/memloom/embeddings/<model>.jsonl`).
   */
  async backfill(
    cfg: EmbeddingSettingsConfig,
    items: Array<{ contentHash: string; text: string }>,
    fetcher: typeof fetch = fetch,
  ): Promise<{ embedded: number; skipped: number; failed: number }> {
    if (cfg.provider === "none") return { embedded: 0, skipped: items.length, failed: 0 };
    this.ensureCacheLoaded(cfg);

    let embedded = 0;
    let skipped = 0;
    let failed = 0;
    const newRows: DenseEmbeddingRow[] = [];

    for (const item of items) {
      if (this.memCache.has(item.contentHash)) {
        skipped++;
        continue;
      }
      const vec = await this.embedSingle(cfg, item.text, fetcher);
      if (!vec) {
        failed++;
        continue;
      }
      this.memCache.set(item.contentHash, vec);
      newRows.push({
        hash: item.contentHash,
        dim: vec.length,
        vecBase64: encodeFloat32Base64(vec),
        updatedAt: new Date().toISOString(),
      });
      embedded++;
    }

    if (newRows.length > 0) {
      const filePath = this.cacheFilePath(cfg);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8").trimEnd() : "";
      const appended = newRows.map((r) => JSON.stringify(r)).join("\n");
      atomicWriteFileSync(filePath, existing ? `${existing}\n${appended}\n` : `${appended}\n`);
    }

    return { embedded, skipped, failed };
  }

  scoreAgainstCached(queryVec: Float32Array, cfg: EmbeddingSettingsConfig, contentHash: string): number | null {
    const target = this.getCachedVector(cfg, contentHash);
    if (!target || target.length !== queryVec.length) return null;
    return Math.max(0, cosineSimilarity(queryVec, target));
  }
}

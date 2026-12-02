import { normalizeProjectKey } from "../config.js";
import type { AddInboxCandidateInput } from "../store/inbox.js";
import { lexicalSearchTokens } from "../store/search.js";
import { SettingsStore } from "../store/settings.js";
import { CredentialsStore } from "../sync/credentials.js";
import type { FactKind, LlmWorkerConfig, RuntimeMemoryEntry } from "../types.js";
import { buildShinglesHelper, jaccardSimilarity } from "./consolidator.js";

export interface DetectedConflictItem {
  existingId: string;
  existingContent: string;
  severity: "high" | "medium";
  reason: string;
  suggestedMergedContent: string;
}

export interface LlmWorkerStatusView {
  provider: LlmWorkerConfig["provider"];
  endpoint: string;
  model: string;
  configured: boolean;
  apiKeyConfigured: boolean;
  features: LlmWorkerConfig["features"];
}

function isLocalhostEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "::1";
  } catch {
    return false;
  }
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

const POLARITY_PAIRS: Array<[RegExp, RegExp]> = [
  [/\b(?:always|must|enable|use|prefer)\b|始终|必须|采用|开启|使用/i, /\b(?:never|forbid|disable|avoid|deprecated|do not)\b|严禁|禁止|不要|禁用|放弃|弃用/i],
  [/\bsqlite\b/i, /\bzero[- ]?sqlite\b|去\s*sqlite|不用\s*sqlite/i],
  [/\bsync(?:hronous)?\b|同步/i, /\basync(?:hronous)?\b|异步/i],
  [/\bport\s*:?\s*3\d{3}\b/i, /\bport\s*:?\s*[4-9]\d{3}\b/i],
];

/**
 * Unified Optional Background Small-LLM Worker (Memloom v4.0):
 * - Supports local Ollama (no API key needed) & any OpenAI-compatible `/chat/completions` endpoint
 * - Powers Semantic Distill, Contradiction Detection -> Review Ledger, Sleep Markdown Synthesis,
 *   and Automated Skill Drafting + Judge Backtest
 * - Zero-config degradation: every caller automatically falls back to deterministic local algorithms
 */
export class BackgroundLlmWorker {
  constructor(
    private readonly settings: SettingsStore,
    private readonly credentials: CredentialsStore,
  ) {}

  resolveEffectiveConfig(): { cfg: LlmWorkerConfig; apiKey?: string } {
    const all = this.settings.get();
    const cfg = all.llmWorker;
    const fromCreds = this.credentials.get().llmApiKey?.trim();
    const fromEnv = cfg.apiKeyEnvVar ? process.env[cfg.apiKeyEnvVar]?.trim() : undefined;
    return { cfg, apiKey: fromCreds || fromEnv || undefined };
  }

  hasApiKey(): boolean {
    const { apiKey } = this.resolveEffectiveConfig();
    return Boolean(apiKey);
  }

  isConfigured(feature?: keyof LlmWorkerConfig["features"]): boolean {
    const { cfg, apiKey } = this.resolveEffectiveConfig();
    if (cfg.provider === "none") return false;
    if (!cfg.endpoint.trim() || !cfg.model.trim()) return false;
    if (feature && !cfg.features[feature]) return false;
    if (cfg.provider === "ollama") return true;
    return Boolean(apiKey) || isLocalhostEndpoint(cfg.endpoint);
  }

  getStatusView(): LlmWorkerStatusView {
    const { cfg } = this.resolveEffectiveConfig();
    return {
      provider: cfg.provider,
      endpoint: cfg.endpoint,
      model: cfg.model,
      configured: this.isConfigured(),
      apiKeyConfigured: this.hasApiKey(),
      features: cfg.features,
    };
  }

  async chatCompletion(
    systemPrompt: string,
    userPrompt: string,
    options?: { jsonMode?: boolean; temperature?: number; fetcher?: typeof fetch },
  ): Promise<string | null> {
    if (!this.isConfigured()) return null;
    const { cfg, apiKey } = this.resolveEffectiveConfig();
    const fetcher = options?.fetcher ?? fetch;
    const base = cfg.endpoint.trim().replace(/\/+$/, "");
    const url = base.endsWith("/chat/completions")
      ? base
      : base.endsWith("/v1")
        ? `${base}/chat/completions`
        : `${base}/v1/chat/completions`;

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const body: Record<string, unknown> = {
      model: cfg.model.trim(),
      temperature: options?.temperature ?? 0.1,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };
    if (options?.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    try {
      const res = await fetcher(url, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(Math.max(2000, cfg.timeoutMs || 20_000)),
        body: JSON.stringify(body),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content;
      return typeof content === "string" && content.trim() ? content.trim() : null;
    } catch {
      return null;
    }
  }

  async chatJson<T>(systemPrompt: string, userPrompt: string, fetcher?: typeof fetch): Promise<T | null> {
    const raw = await this.chatCompletion(systemPrompt, userPrompt, { jsonMode: true, fetcher });
    if (!raw) return null;
    try {
      return JSON.parse(stripJsonCodeFences(raw)) as T;
    } catch {
      return null;
    }
  }

  async testConnection(fetcher?: typeof fetch): Promise<{
    ok: boolean;
    provider: string;
    model: string;
    latencyMs: number;
    detail: string;
  }> {
    const { cfg } = this.resolveEffectiveConfig();
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: cfg.provider,
        model: cfg.model,
        latencyMs: 0,
        detail: "Background LLM worker not configured (set provider, endpoint, and model).",
      };
    }
    const t0 = Date.now();
    const res = await this.chatJson<{ pong?: boolean }>(
      'Reply strictly as JSON: {"pong":true}',
      "ping",
      fetcher,
    );
    const latencyMs = Date.now() - t0;
    if (res && typeof res === "object") {
      return {
        ok: true,
        provider: cfg.provider,
        model: cfg.model,
        latencyMs,
        detail: `Connected to ${cfg.provider} (${cfg.model}) in ${latencyMs}ms`,
      };
    }
    return {
      ok: false,
      provider: cfg.provider,
      model: cfg.model,
      latencyMs,
      detail: `Failed to reach ${cfg.endpoint} (${cfg.model})`,
    };
  }

  async extractSemanticMemories(
    text: string,
    domain = "personal",
    sourceAgent = "memloom-llm",
    fetcher?: typeof fetch,
  ): Promise<AddInboxCandidateInput[] | null> {
    if (!this.isConfigured("semanticDistill")) return null;
    const parsed = await this.chatJson<{ items?: Array<Record<string, unknown>> }>(
      [
        "Extract implicit architectural decisions, root causes, troubleshooting pitfalls, durable user preferences, guardrails, or follow-up tasks.",
        'Return JSON: {"items":[{"kind":"fact"|"task","factKind":"preference"|"decision"|"pitfall"|"guardrail"|"fact","title":"...","content":"...","confidence":0.85,"reason":"..."}]}.',
        "Do NOT rely on explicit keywords; infer insights from problem->fix transitions. Ignore ephemeral greetings.",
      ].join(" "),
      text.slice(0, 9000),
      fetcher,
    );
    if (!parsed || !Array.isArray(parsed.items)) return null;
    const normDomain = normalizeProjectKey(domain);
    const validKinds = new Set<FactKind>(["fact", "preference", "decision", "pitfall", "guardrail", "goal", "contact"]);
    return parsed.items
      .filter((i) => typeof i.content === "string" && i.content.trim().length >= 8)
      .slice(0, 8)
      .map((i) => ({
        kind: i.kind === "task" ? ("task" as const) : ("fact" as const),
        factKind: validKinds.has(i.factKind as FactKind) ? (i.factKind as FactKind) : "fact",
        title: String(i.title || i.content).trim().slice(0, 68),
        content: String(i.content).trim(),
        domain: normDomain,
        confidence: typeof i.confidence === "number" ? Math.max(0.1, Math.min(1, i.confidence)) : 0.85,
        reason: String(i.reason || "Semantically distilled by Background LLM"),
        sourceAgent,
      }));
  }

  /**
   * Deterministic zero-config polarity + subject overlap conflict detector.
   */
  detectContradictionsLocal(subjectContent: string, peers: RuntimeMemoryEntry[]): DetectedConflictItem[] {
    const out: DetectedConflictItem[] = [];
    const normTokens = (s: string) =>
      lexicalSearchTokens(s, 32).map((t) => t.replace(/^[.,;:!?'"`]+|[.,;:!?'"`]+$/g, "")).filter((t) => t.length >= 2);
    const subjTokens = new Set(normTokens(subjectContent));
    const subjShingles = buildShinglesHelper(subjectContent);
    if (subjTokens.size < 2) return out;

    for (const p of peers) {
      if (p.validity !== "active") continue;
      if (p.content.trim() === subjectContent.trim()) continue;
      const peerTokens = normTokens(p.content);
      const sharedTokens = peerTokens.filter((t) => subjTokens.has(t));
      const jaccard = jaccardSimilarity(subjShingles, buildShinglesHelper(p.content));

      let oppositePolarity = false;
      for (const [posRe, negRe] of POLARITY_PAIRS) {
        const aPos = posRe.test(subjectContent);
        const aNeg = negRe.test(subjectContent);
        const bPos = posRe.test(p.content);
        const bNeg = negRe.test(p.content);
        if ((aPos && !aNeg && bNeg) || (aNeg && bPos && !bNeg) || (aPos && bNeg) || (aNeg && bPos)) {
          oppositePolarity = true;
          break;
        }
      }

      const significantOverlap = sharedTokens.length >= 2 || sharedTokens.some((t) => t.length >= 5);
      if ((oppositePolarity && significantOverlap) || jaccard >= 0.52) {
        out.push({
          existingId: p.id,
          existingContent: p.content,
          severity: oppositePolarity ? "high" : "medium",
          reason: oppositePolarity
            ? `Opposing rule polarity detected on shared topic (${sharedTokens.slice(0, 3).join(", ")})`
            : `High semantic overlap (${Math.round(jaccard * 100)}%) — candidate for consolidation`,
          suggestedMergedContent: subjectContent,
        });
      }
    }
    return out;
  }

  async detectContradictions(
    facts: RuntimeMemoryEntry[],
    fetcher?: typeof fetch,
  ): Promise<DetectedConflictItem[]> {
    const active = facts.filter((f) => f.validity === "active");
    if (active.length < 2) return [];

    if (this.isConfigured("contradictionCheck")) {
      const compact = active.slice(0, 30).map((f) => ({
        id: f.id,
        kind: f.kind,
        content: f.content.slice(0, 260),
      }));
      const parsed = await this.chatJson<{
        conflicts?: Array<{
          olderId?: string;
          reason?: string;
          severity?: "high" | "medium";
          mergedContent?: string;
        }>;
      }>(
        [
          "Inspect these project memory facts and detect any mutually contradictory or superseded statements (e.g. changing ports, switching storage engines, reversing conventions).",
          'Return JSON: {"conflicts":[{"olderId":"<id to supersede>","severity":"high"|"medium","reason":"...","mergedContent":"<clean authoritative statement>"}]}.',
          "If no real contradiction exists, return {\"conflicts\":[]}.",
        ].join(" "),
        JSON.stringify({ facts: compact }),
        fetcher,
      );

      if (parsed && Array.isArray(parsed.conflicts)) {
        const byId = new Map(active.map((f) => [f.id, f]));
        const llmConflicts: DetectedConflictItem[] = [];
        for (const c of parsed.conflicts) {
          const old = c.olderId ? byId.get(c.olderId) : undefined;
          if (!old || !c.mergedContent?.trim()) continue;
          llmConflicts.push({
            existingId: old.id,
            existingContent: old.content,
            severity: c.severity === "high" ? "high" : "medium",
            reason: c.reason?.trim() || "Semantic contradiction detected by Background LLM",
            suggestedMergedContent: c.mergedContent.trim(),
          });
        }
        return llmConflicts;
      }
    }

    // Local zero-config pairwise fallback (compare newest vs older facts)
    const sorted = [...active].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const seen = new Set<string>();
    const results: DetectedConflictItem[] = [];
    for (let i = 0; i < Math.min(sorted.length, 15); i++) {
      const newer = sorted[i];
      const olderPeers = sorted.slice(i + 1);
      for (const hit of this.detectContradictionsLocal(newer.content, olderPeers)) {
        if (seen.has(hit.existingId)) continue;
        seen.add(hit.existingId);
        results.push(hit);
      }
    }
    return results;
  }

  async synthesizeDigestMarkdown(
    spaceId: string,
    facts: RuntimeMemoryEntry[],
    fetcher?: typeof fetch,
  ): Promise<string | null> {
    if (!this.isConfigured("sleepSynthesis") || facts.length === 0) return null;
    const raw = await this.chatCompletion(
      [
        "Synthesize these atomic engineering memories into a cohesive, concise Markdown architecture & conventions digest.",
        "Group by topic (Architecture Decisions, Coding Conventions, Known Pitfalls), preserve exact file paths/symbols, and output Markdown only.",
      ].join(" "),
      JSON.stringify({
        spaceId,
        facts: facts.slice(0, 35).map((f) => ({ kind: f.kind, content: f.content, anchors: f.anchors })),
      }),
      { jsonMode: false, temperature: 0.2, fetcher },
    );
    return raw ? stripJsonCodeFences(raw) : null;
  }

  async draftSkillUpdate(
    slug: string,
    currentMarkdown: string,
    summary: string,
    evidenceSnippets: string[],
    fetcher?: typeof fetch,
  ): Promise<string | null> {
    if (!this.isConfigured()) return null;
    const raw = await this.chatCompletion(
      [
        "Update the given SKILL.md document cleanly to incorporate the new verified improvement and evidence without deleting existing valid guardrails or frontmatter.",
        "Return the complete updated SKILL.md Markdown only.",
      ].join(" "),
      JSON.stringify({
        skillSlug: slug,
        improvementSummary: summary,
        evidence: evidenceSnippets.slice(0, 8),
        currentMarkdown: currentMarkdown.slice(0, 12000),
      }),
      { jsonMode: false, temperature: 0.15, fetcher },
    );
    if (!raw) return null;
    const cleaned = stripJsonCodeFences(raw);
    return Buffer.byteLength(cleaned, "utf8") <= 60 * 1024 ? cleaned : cleaned.slice(0, 60 * 1024);
  }
}

import { normalizeProjectKey } from "../config.js";
import type { AddInboxCandidateInput, InboxStore } from "../store/inbox.js";
import { SettingsStore } from "../store/settings.js";
import { CredentialsStore } from "../sync/credentials.js";
import type { FactKind } from "../types.js";
import type { BackgroundLlmWorker } from "./llm-worker.js";

export interface ExtractionReport {
  modeUsed: "rules" | "llm";
  queuedCount: number;
  candidates: Array<{ id: string; kind: string; title: string }>;
}

const RULE_PATTERNS: Array<{ regex: RegExp; kind: "fact" | "task"; factKind?: FactKind; reason: string }> = [
  {
    regex: /(?:偏好|习惯|喜欢用|倾向于|以后都用|i prefer|always use|never use|my preference is)[:： ]*(.{4,240})/i,
    kind: "fact",
    factKind: "preference",
    reason: "Detected durable personal/workflow preference",
  },
  {
    regex: /(?:最终决定|架构决策|确定采用|技术选型为|统一采用|decided to|decision:|architecture choice:|standardized on)[:： ]*(.{4,260})/i,
    kind: "fact",
    factKind: "decision",
    reason: "Detected explicit decision record",
  },
  {
    regex: /(?:踩坑|根因是|原因是.*导致|注意不要|严禁|避免再次|pitfall:|gotcha:|root cause was|caused by.*fixed by|workaround is)[:： ]*(.{4,280})/i,
    kind: "fact",
    factKind: "pitfall",
    reason: "Detected high-value troubleshooting pitfall or causal fix",
  },
  {
    regex: /(?:(?:下一步待办|后续需要|待办)[:： ]*|(?:\bTODO\b|Next step)[:： ]+)(.{4,180})/i,
    kind: "task",
    reason: "Detected actionable follow-up task",
  },
];

export function extractByLocalRules(text: string, domain = "personal", sourceAgent = "memloom"): AddInboxCandidateInput[] {
  const out: AddInboxCandidateInput[] = [];
  const seen = new Set<string>();
  const sentences = text
    .split(/\r?\n|(?<=[。！？；])\s*|(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && s.length <= 400);

  for (const line of sentences) {
    for (const rule of RULE_PATTERNS) {
      const m = line.match(rule.regex);
      if (!m) continue;
      const clean = line.replace(/^[-*•\d.)\s]+/, "").trim();
      const normKey = clean.toLowerCase();
      if (seen.has(normKey)) break;
      seen.add(normKey);

      out.push({
        kind: rule.kind,
        factKind: rule.factKind,
        title: clean.slice(0, 68),
        content: clean,
        domain: normalizeProjectKey(domain),
        confidence: 0.82,
        reason: rule.reason,
        sourceAgent,
      });
      break;
    }
  }
  return out.slice(0, 8);
}

/**
 * Dual-Mode Memory Distiller:
 * - Uses optional user-configured OpenAI-compatible `/chat/completions` endpoint when enabled & credentialed
 * - Gracefully falls back to deterministic zero-cost bilingual rule extraction
 */
export async function distillTextToInbox(
  text: string,
  inbox: InboxStore,
  settings: SettingsStore,
  creds: CredentialsStore,
  options?: { domain?: string; sourceAgent?: string; llm?: BackgroundLlmWorker; fetcher?: typeof fetch },
): Promise<ExtractionReport> {
  const domain = normalizeProjectKey(options?.domain);
  const sourceAgent = options?.sourceAgent || "memloom-distiller";

  let extracted: AddInboxCandidateInput[] = [];
  let modeUsed: "rules" | "llm" = "rules";

  // 1. Prefer unified Background LLM Worker when configured & semanticDistill is enabled
  if (options?.llm?.isConfigured("semanticDistill")) {
    const llmItems = await options.llm.extractSemanticMemories(text, domain, sourceAgent, options.fetcher);
    if (llmItems !== null) {
      extracted = llmItems;
      modeUsed = "llm";
    }
  }

  // 2. Fallback to legacy extractor config if explicitly configured
  if (modeUsed === "rules") {
    const cfg = settings.get().extractor;
    const apiKey = creds.get().llmApiKey || (cfg.apiKeyEnvVar ? process.env[cfg.apiKeyEnvVar] : undefined);
    const fetcher = options?.fetcher ?? fetch;
    if (cfg.mode === "llm" && cfg.baseUrl?.trim() && cfg.model?.trim() && apiKey) {
      try {
        const endpoint = `${cfg.baseUrl.trim().replace(/\/+$/, "")}/chat/completions`;
        const res = await fetcher(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: cfg.model.trim(),
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  'Extract durable personal preferences, decisions, pitfalls, or follow-up tasks as JSON: {"items":[{"kind":"fact"|"task","factKind":"preference"|"decision"|"pitfall"|"fact","title":"...","content":"...","confidence":0.85,"reason":"..."}]}. Ignore ephemeral chit-chat.',
              },
              { role: "user", content: text.slice(0, 8000) },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const rawJson = data.choices?.[0]?.message?.content || "{}";
          const parsed = JSON.parse(rawJson) as { items?: Array<Record<string, unknown>> };
          if (Array.isArray(parsed.items)) {
            modeUsed = "llm";
            extracted = parsed.items
              .filter((i) => typeof i.content === "string" && i.content.trim().length >= 8)
              .slice(0, 8)
              .map((i) => ({
                kind: i.kind === "task" ? "task" : "fact",
                factKind:
                  i.factKind === "preference" || i.factKind === "decision" || i.factKind === "pitfall"
                    ? i.factKind
                    : "fact",
                title: String(i.title || i.content).slice(0, 68),
                content: String(i.content).trim(),
                domain,
                confidence: typeof i.confidence === "number" ? i.confidence : 0.85,
                reason: String(i.reason || "Distilled via LLM"),
                sourceAgent,
              }));
          }
        }
      } catch {
        // Fallback to local rules transparently
      }
    }
  }

  if (modeUsed === "rules") {
    extracted = extractByLocalRules(text, domain, sourceAgent);
  }

  const saved = extracted.map((c) => {
    const rec = inbox.addCandidate(c);
    return { id: rec.id, kind: rec.kind, title: rec.title };
  });

  return {
    modeUsed,
    queuedCount: saved.length,
    candidates: saved,
  };
}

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

const AI_NARRATION_RE =
  /(?:你要是愿意|跟我说说你自己|我记下来[，,]?\s*以后就记得了|你说过的重要偏好我会记下来|在开始任何编辑.*之前|i(?:'ll| will) remember that|tell me about yourself)/i;

const QUESTION_NOISE_RE =
  /(?:[?？]\s*$|为什么|为啥|怎么回事|请问|能不能|是否.*呢|why does|why is|how do i|can you tell me)/i;

const EXPLICIT_IMPERATIVE_OVERRIDE_RE =
  /(?:^(?:记住|以后都|始终|严禁|禁止|约定|偏好)[:：]|^(?:remember|always|never)\s*[:：])/i;

/**
 * Smart Gate 2.0 noise filter: blocks AI onboarding greetings, Markdown table fragments,
 * fenced code blocks, and interrogative troubleshooting questions from polluting L0/L1/Inbox.
 */
export function isNoisyMemoryText(
  text: string,
  options?: { role?: "user" | "assistant"; forPreferenceOrGuardrail?: boolean },
): boolean {
  const clean = (text || "").trim();
  if (clean.length < 10) return true;
  if (/^NO_REPLY$/i.test(clean)) return true;
  if (/^```/.test(clean)) return true;
  // Reject Markdown table rows (`| col | col |`)
  if (/^\|.*\|/.test(clean) || (clean.match(/\|/g)?.length ?? 0) >= 2) return true;
  // Reject AI self-narration / onboarding boilerplate
  if (AI_NARRATION_RE.test(clean)) return true;
  // Reject questions/troubleshooting complaints (especially for L0 preferences/guardrails)
  if (!EXPLICIT_IMPERATIVE_OVERRIDE_RE.test(clean)) {
    if (options?.forPreferenceOrGuardrail && QUESTION_NOISE_RE.test(clean)) return true;
    if (options?.role === "user" && /[?？]\s*$/.test(clean)) return true;
  }
  return false;
}

export function extractByLocalRules(
  text: string,
  domain = "personal",
  sourceAgent = "memloom",
  options?: { role?: "user" | "assistant" },
): AddInboxCandidateInput[] {
  const out: AddInboxCandidateInput[] = [];
  const seen = new Set<string>();
  const sentences = text
    .split(/\r?\n|(?<=[。！？；])\s*|(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && s.length <= 400);

  for (const line of sentences) {
    for (const rule of RULE_PATTERNS) {
      // Preferences must come strictly from user intent, never assistant chatter
      if (options?.role === "assistant" && rule.factKind === "preference") continue;
      const m = line.match(rule.regex);
      if (!m) continue;
      const clean = line.replace(/^[-*•\d.)\s]+/, "").trim();
      if (
        isNoisyMemoryText(clean, {
          role: options?.role,
          forPreferenceOrGuardrail: rule.factKind === "preference",
        })
      ) {
        break;
      }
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

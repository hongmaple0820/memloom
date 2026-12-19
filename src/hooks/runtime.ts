import fs from "node:fs";
import type { MemloomEngine } from "../index.js";
import { normalizeProjectKey } from "../config.js";
import { isInternalOrEphemeralWorkspace } from "../engine/bootstrap.js";
import {
  diagnoseNoiseText,
  extractByLocalRulesWithTrace,
  type BlockedMemoryCandidate,
} from "../engine/extractor.js";
import { lexicalSearchTokens } from "../store/search.js";

export type HookAgentId = "antigravity" | "claude-code" | "codex" | "cursor" | "gemini-cli" | "codebuddy" | "workbuddy";

export interface UniversalHookInput {
  conversationId?: string;
  conversation_id?: string;
  session_id?: string;
  workspacePaths?: string[];
  workspace_roots?: string[];
  transcriptPath?: string;
  transcript_path?: string;
  artifactDirectoryPath?: string;
  modelName?: string;
  lastUserInput?: string;
  prompt?: string;
  user_prompt?: string;
  hookEventName?: string;
  hook_event_name?: string;
  cwd?: string;
  isSubagent?: boolean;
  parentConversationId?: string;
  terminationReason?: string;
  continuationActive?: boolean;
  stop_hook_active?: boolean;
}

export interface ParsedTranscriptDigest {
  userSnippets: string[];
  assistantSnippets: string[];
  touchedFiles: string[];
}

const CORRECTION_INTENT_RE =
  /(?:不对|错了|不是这样|过时了|不要按之前|别再用|已经改了|早就不是|actually no|that's wrong|that is wrong|outdated|stop using|no longer use)/i;

export function normalizeHookAgentId(raw?: string): HookAgentId {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "claude" || clean === "claude-code") return "claude-code";
  if (clean === "codex" || clean === "openai-codex") return "codex";
  if (clean === "codebuddy") return "codebuddy";
  if (clean === "workbuddy") return "workbuddy";
  if (clean === "cursor") return "cursor";
  if (clean === "gemini" || clean === "gemini-cli") return "gemini-cli";
  return "antigravity";
}

export function resolveHookWorkspace(payload: UniversalHookInput): string | undefined {
  if (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0]) {
    return payload.workspacePaths[0];
  }
  if (Array.isArray(payload.workspace_roots) && payload.workspace_roots[0]) {
    return payload.workspace_roots[0];
  }
  if (payload.cwd) return payload.cwd;
  return undefined;
}

function extractTextFromMessageContent(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const rec = part as Record<string, unknown>;
          if (typeof rec.text === "string") return rec.text;
          if (typeof rec.content === "string") return rec.content;
        }
        return "";
      })
      .filter(Boolean)
      .join(" ");
  }
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.content === "string" || Array.isArray(rec.content)) {
      return extractTextFromMessageContent(rec.content);
    }
    if (typeof rec.text === "string") return rec.text;
  }
  return "";
}

export function parseTranscriptDigest(transcriptPath?: string): ParsedTranscriptDigest {
  const userSnippets: string[] = [];
  const assistantSnippets: string[] = [];
  const touchedFiles = new Set<string>();

  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return { userSnippets, assistantSnippets, touchedFiles: [] };
  }

  try {
    const raw = fs.readFileSync(transcriptPath, "utf8");
    const lines = raw.split(/\r?\n/).filter(Boolean).slice(-40);
    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        const content =
          extractTextFromMessageContent(obj.content) ||
          extractTextFromMessageContent(obj.message) ||
          extractTextFromMessageContent(obj.text);
        const type = String(obj.type || obj.role || "").toLowerCase();
        if (type.includes("user") && content) {
          const cleaned = content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (cleaned) userSnippets.push(cleaned.slice(0, 500));
        } else if ((type.includes("planner") || type.includes("assistant") || type.includes("model")) && content) {
          assistantSnippets.push(content.slice(0, 700));
        }
        const fileMatches =
          content.match(/\b(?:src|ui|scripts|test|plugin|docs)\/[a-zA-Z0-9_./-]+\.[a-z]{2,5}\b/g) ?? [];
        for (const fm of fileMatches.slice(0, 12)) touchedFiles.add(fm);
      } catch {
        // ignore non-JSON line
      }
    }
  } catch {
    // ignore unreadable transcript
  }

  return {
    userSnippets: userSnippets.slice(-3),
    assistantSnippets: assistantSnippets.slice(-2),
    touchedFiles: Array.from(touchedFiles).slice(0, 12),
  };
}

export function formatSessionStartResponse(agent: HookAgentId, markdown: string): Record<string, unknown> {
  switch (agent) {
    case "claude-code":
    case "codex":
    case "gemini-cli":
    case "codebuddy":
    case "workbuddy":
      return {
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: markdown,
        },
      };
    case "cursor":
      return {
        additional_context: markdown,
      };
    case "antigravity":
    default:
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: markdown,
            },
          },
        ],
      };
  }
}

export function runSessionStart(
  agent: HookAgentId,
  payload: UniversalHookInput,
  engine: MemloomEngine,
): Record<string, unknown> {
  const workspace = resolveHookWorkspace(payload);
  const project = workspace ? normalizeProjectKey(workspace) : undefined;
  const convId = payload.conversationId || payload.conversation_id || payload.session_id;
  const isSubagent = Boolean(payload.isSubagent || payload.parentConversationId);
  const query = payload.lastUserInput || payload.prompt || payload.user_prompt;

  // 1. Cold-start auto-seed if opening a recognizable unseeded project repository
  if (workspace && project && engine.bootstrapper.hasRecognizableProject(workspace)) {
    const sp = engine.spaces.get(project);
    if (!sp?.autoSeededAt) {
      try {
        engine.bootstrapWorkspace(workspace);
      } catch {
        // non-blocking
      }
    }
  }

  // 2. Fast Code-Grounded Anti-Rot scan (anchors, symbols, git churn) before projecting L1 context
  if (workspace && fs.existsSync(workspace)) {
    try {
      engine.antiRot.scanWorkspace(workspace);
    } catch {
      // non-blocking
    }
  }

  const budget = Math.min(5500, engine.settings.get().contextBudgetChars);
  const view = engine.compileView({
    project,
    workspacePath: workspace,
    sessionId: convId,
    isSubagent,
    query,
    charBudget: budget,
    maxRuntime: 7,
    maxTasks: 6,
    maxDocs: 4,
    maxSessions: 2,
  });

  const hasContent =
    view.activeTasks.length > 0 ||
    view.latestSessions.length > 0 ||
    view.relevantDocs.length > 0 ||
    view.runtimeFacts.length > 0 ||
    (view.driftedExcludedCount ?? 0) > 0 ||
    (view.teamFactsCount ?? 0) > 0 ||
    (view.teamDocsCount ?? 0) > 0;

  if (!hasContent || !view.renderedMarkdown.trim()) {
    return {};
  }

  engine.audit.record({
    operation: "compile_view",
    targetSpace: project || "personal",
    summary: `Injected ${view.runtimeFacts.length} resident facts & ${view.relevantDocs.length} cover docs${view.snapshotFrozen ? " (frozen cache hit)" : ""}`,
    hitCount: view.runtimeFacts.length + view.relevantDocs.length,
    hitIds: [...view.runtimeFacts.map((f) => f.id), ...view.relevantDocs.map((d) => d.id)],
    sourceAgent: agent,
    sessionId: convId,
    channel: "hook",
    ok: true,
  });

  return formatSessionStartResponse(agent, view.renderedMarkdown);
}

function detectAndApplyCorrectionFeedback(
  agent: HookAgentId,
  convId: string | undefined,
  lastUser: string,
  engine: MemloomEngine,
): void {
  if (!lastUser || !CORRECTION_INTENT_RE.test(lastUser)) return;
  const userTokens = lexicalSearchTokens(lastUser, 24);
  if (userTokens.length === 0) return;

  const recentViews = engine.audit.list(20).filter((r) => {
    if (r.operation !== "compile_view" || !r.hitIds?.length) return false;
    if (convId && r.sessionId) return r.sessionId === convId;
    return r.sourceAgent === agent;
  });
  const latest = recentViews[0];
  if (!latest?.hitIds?.length) return;

  const tokenSet = new Set(userTokens);
  for (const hitId of latest.hitIds) {
    const fact = engine.runtime.get(hitId);
    if (fact) {
      const factTokens = lexicalSearchTokens(fact.content, 24);
      const overlap = factTokens.filter((tok) => tokenSet.has(tok)).length;
      if (overlap >= 2) {
        engine.recordMemoryFeedback("fact", fact.id, lastUser.slice(0, 200));
      }
      continue;
    }
    const doc = engine.docs.get(hitId);
    if (doc) {
      const docTokens = lexicalSearchTokens(`${doc.title} ${doc.description}`, 24);
      const overlap = docTokens.filter((tok) => tokenSet.has(tok)).length;
      if (overlap >= 2) {
        engine.recordMemoryFeedback("note", doc.id, lastUser.slice(0, 200));
      }
    }
  }
}

export function runSessionStop(
  agent: HookAgentId,
  payload: UniversalHookInput,
  engine: MemloomEngine,
): Record<string, unknown> {
  if (payload.continuationActive || payload.stop_hook_active) return {};
  if (payload.terminationReason && payload.terminationReason !== "NO_TOOL_CALL") return {};

  const workspace = resolveHookWorkspace(payload);
  const project = workspace ? normalizeProjectKey(workspace) : "personal";
  const convId = payload.conversationId || payload.conversation_id || payload.session_id;
  const tPath = payload.transcriptPath || payload.transcript_path;
  const digest = parseTranscriptDigest(tPath);

  const lastUser = (payload.lastUserInput || payload.prompt || payload.user_prompt || digest.userSnippets.at(-1) || "").trim();
  if (!convId && !lastUser && digest.assistantSnippets.length === 0) return {};

  // Recall negative feedback detection: downgrade injected facts contradicted by user correction
  try {
    detectAndApplyCorrectionFeedback(agent, convId, lastUser, engine);
  } catch {
    // non-blocking
  }

  if (isInternalOrEphemeralWorkspace(workspace)) return {};

  const userTrace = lastUser
    ? extractByLocalRulesWithTrace(lastUser, project, agent, { role: "user" })
    : { candidates: [], blocked: [] };
  const assistantCorpus = digest.assistantSnippets.filter(Boolean).join("\n");
  const assistantTrace = assistantCorpus
    ? extractByLocalRulesWithTrace(assistantCorpus, project, agent, { role: "assistant" })
    : { candidates: [], blocked: [] };
  const seenCand = new Set<string>();
  const candidates = [...userTrace.candidates, ...assistantTrace.candidates].filter((c) => {
    const key = c.content.toLowerCase();
    if (seenCand.has(key)) return false;
    seenCand.add(key);
    return true;
  });
  const seenBlocked = new Set<string>();
  const blockedItems: BlockedMemoryCandidate[] = [];
  const pushBlocked = (item: BlockedMemoryCandidate) => {
    const key = item.text.toLowerCase();
    if (seenBlocked.has(key)) return;
    seenBlocked.add(key);
    blockedItems.push(item);
  };
  for (const b of [...userTrace.blocked, ...assistantTrace.blocked]) {
    pushBlocked(b);
  }

  // Detect explicit user guardrails / negative-memory corrections (high confidence -> L0/L1 via Smart Gate)
  let capturedExplicitLastUser = false;
  const hasExplicitTrigger =
    lastUser.length >= 10 &&
    lastUser.length <= 420 &&
    /(?:记住|以后都|始终|千万不要|不要再|严禁|约定|偏好|remember that|always prefer|never use|do not ever|my preference)/i.test(
      lastUser,
    );
  if (hasExplicitTrigger) {
    const explicitNoise = diagnoseNoiseText(lastUser, { role: "user", forPreferenceOrGuardrail: true });
    if (explicitNoise.noisy) {
      pushBlocked({
        text: lastUser.slice(0, 120),
        reason: explicitNoise.reason!,
        detail: explicitNoise.detail!,
        matchedRule: "explicit_guardrail",
      });
    } else {
      capturedExplicitLastUser = true;
      const isGuardrail = /(?:千万不要|不要再|严禁|禁止|never use|do not ever)/i.test(lastUser);
      const isPref = /(?:记住|以后|始终|偏好|习惯|喜欢|remember that|always|preference|prefer)/i.test(lastUser);
      engine.smartWriteFact({
        content: lastUser,
        domain: isGuardrail || isPref ? "personal" : project,
        spaceId: isGuardrail || isPref ? "personal" : project,
        tier: isGuardrail || isPref ? "L0" : "L1",
        kind: isGuardrail ? "guardrail" : isPref ? "preference" : "decision",
        confidence: 0.88,
        anchors: digest.touchedFiles,
        sourceAgent: agent,
        sourceSessionId: convId,
        channel: "hook",
      });
    }
  }

  if (blockedItems.length > 0) {
    const uniqueReasons = Array.from(new Set(blockedItems.map((b) => b.reason)));
    engine.audit.record({
      operation: "noise_blocked",
      targetSpace: project,
      blockedCount: blockedItems.length,
      blockedReason: uniqueReasons.join(", "),
      blockedSamples: blockedItems.slice(0, 4).map((b) => ({
        reason: b.reason,
        preview: b.text.slice(0, 90),
      })),
      summary: `Smart Gate 2.0 blocked ${blockedItems.length} noisy candidate(s) (${uniqueReasons.join(", ")})`,
      sourceAgent: agent,
      sessionId: convId,
      channel: "hook",
      ok: true,
    });
  }

  // Route structured extracted decisions / pitfalls / tasks through Smart Write Gate
  const decisionsSummary: string[] = [];
  const openItemsSummary: string[] = [];

  for (const cand of candidates) {
    if (capturedExplicitLastUser && lastUser.includes(cand.content)) continue;
    if (cand.kind === "task") {
      openItemsSummary.push(cand.title);
      engine.inbox.addCandidate({
        ...cand,
        sourceSessionId: convId,
      });
    } else {
      decisionsSummary.push(cand.title);
      engine.smartWriteFact({
        content: cand.content,
        domain: project,
        spaceId: project,
        tier: "L1",
        kind: cand.factKind ?? "fact",
        confidence: cand.confidence ?? 0.76,
        anchors: digest.touchedFiles,
        sourceAgent: agent,
        sourceSessionId: convId,
        channel: "hook",
      });
    }
  }

  const summaryText =
    digest.assistantSnippets.at(-1)?.replace(/\s+/g, " ").slice(0, 260) ||
    (lastUser ? `Last user request: ${lastUser.replace(/\s+/g, " ").slice(0, 260)}` : "Session checkpoint");

  engine.sessions.save({
    externalSessionId: convId ? `${agent}:${convId}` : undefined,
    title: (lastUser.split(/\r?\n/)[0] || `Session (${project})`).slice(0, 72),
    project,
    workspacePath: workspace,
    sourceAgent: agent,
    summary: summaryText,
    decisions: decisionsSummary.slice(0, 5),
    openItems: openItemsSummary.slice(0, 5),
    touchedFiles: digest.touchedFiles,
    recentTurns: [
      ...(lastUser ? [{ role: "user" as const, text: lastUser.slice(0, 600) }] : []),
      ...(digest.assistantSnippets.at(-1)
        ? [{ role: "assistant" as const, text: digest.assistantSnippets.at(-1)!.slice(0, 600) }]
        : []),
    ],
  });

  return {};
}

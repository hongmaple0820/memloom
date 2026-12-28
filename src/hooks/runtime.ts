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
import type { MemoryReceipt } from "../types.js";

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
  /** 窗口内实际读取的非空行数（上限 600） */
  coverageLines?: number;
  segments?: TranscriptSegmentDigest[];
}

export interface TranscriptSnippetHighlight {
  role: "user" | "assistant";
  text: string;
}

export interface TranscriptSegmentDigest {
  index: number;
  /** 1-based 行号，相对于本次读取的尾部窗口（最多 600 行） */
  startLine: number;
  endLine: number;
  hasSubstantiveContent: boolean;
  userCount: number;
  assistantCount: number;
  /** 段内关键词锚点：即使该段摘要被尾部上限挤出，也能保留早段关键词 */
  keywords: string[];
  /** 被摘要上限挤出、但值得进入 Stop 规则抽取的早段高信号摘要 */
  highlights: TranscriptSnippetHighlight[];
}

const CORRECTION_INTENT_RE =
  /(?:不对|错了|不是这样|过时了|不要按之前|别再用|已经改了|早就不是|actually no|that's wrong|that is wrong|outdated|stop using|no longer use)/i;

const TRANSCRIPT_WINDOW_LINES = 600;
const TRANSCRIPT_SEGMENT_LINES = 40;
const MAX_USER_SNIPPETS = 12;
const MAX_ASSISTANT_SNIPPETS = 6;
const MAX_TOUCHED_FILES = 12;
const MAX_SEGMENT_KEYWORDS = 24;
const MAX_SEGMENT_HIGHLIGHTS = 4;
const MIN_SUBSTANTIVE_CHARS = 8;
const MAX_SEGMENT_TOKEN_CHARS = 4000;
const TOUCHED_FILE_RE = /\b(?:src|ui|scripts|test|plugin|docs)\/[a-zA-Z0-9_./-]+\.[a-z]{2,5}\b/g;
// 与 extractor 规则同向的轻量信号：只用于在摘要被上限挤出时挑出值得保留的早段句子
const DURABLE_SIGNAL_RE =
  /(?:最终决定|架构决策|确定采用|技术选型|统一采用|偏好|习惯|喜欢用|倾向于|以后都用|踩坑|根因|严禁|避免再次|待办|后续需要|下一步|TODO|Next step|decided to|decision:|architecture choice|standardized on|pitfall|gotcha|root cause|always use|never use|prefer)/i;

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

interface TranscriptSnippetRecord {
  role: "user" | "assistant";
  text: string;
  segmentIndex: number;
  segmentOffset: number;
}

export function parseTranscriptDigest(transcriptPath?: string): ParsedTranscriptDigest {
  const empty: ParsedTranscriptDigest = {
    userSnippets: [],
    assistantSnippets: [],
    touchedFiles: [],
    coverageLines: 0,
    segments: [],
  };
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return empty;

  let lines: string[];
  try {
    // 只 split 一次，后续分段扫描复用同一数组，避免长 transcript 上重复全文切分
    lines = fs.readFileSync(transcriptPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-TRANSCRIPT_WINDOW_LINES);
  } catch {
    return empty;
  }

  const allSnippets: TranscriptSnippetRecord[] = [];
  const touchedSeen = new Set<string>();
  const touchedOrder: string[] = [];
  const segments: TranscriptSegmentDigest[] = [];

  for (let segStart = 0; segStart < lines.length; segStart += TRANSCRIPT_SEGMENT_LINES) {
    const segEnd = Math.min(segStart + TRANSCRIPT_SEGMENT_LINES, lines.length);
    const segmentIndex = segments.length;
    let userCount = 0;
    let assistantCount = 0;
    let hasSubstantiveContent = false;
    const segmentTexts: string[] = [];

    for (let i = segStart; i < segEnd; i++) {
      const line = lines[i]!;
      let obj: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(line);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        obj = parsed as Record<string, unknown>;
      } catch {
        continue; // 坏行忽略：半截写入或非 JSON 的 transcript 行不应拖垮整轮摘要
      }

      const content =
        extractTextFromMessageContent(obj.content) ||
        extractTextFromMessageContent(obj.message) ||
        extractTextFromMessageContent(obj.text);
      const type = String(obj.type || obj.role || "").toLowerCase();
      if (type.includes("user") && content) {
        const cleaned = content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (cleaned) {
          const snippet = cleaned.slice(0, 500);
          userCount++;
          if (cleaned.length >= MIN_SUBSTANTIVE_CHARS) hasSubstantiveContent = true;
          allSnippets.push({ role: "user", text: snippet, segmentIndex, segmentOffset: i - segStart });
          segmentTexts.push(snippet);
        }
      } else if ((type.includes("planner") || type.includes("assistant") || type.includes("model")) && content) {
        assistantCount++;
        if (content.trim().length >= MIN_SUBSTANTIVE_CHARS) hasSubstantiveContent = true;
        const snippet = content.slice(0, 700);
        allSnippets.push({ role: "assistant", text: snippet, segmentIndex, segmentOffset: i - segStart });
        segmentTexts.push(snippet);
      }

      // touchedFiles 从全部解析内容（含 tool/system 行）汇总，与旧行为保持一致
      const fileMatches = content.match(TOUCHED_FILE_RE) ?? [];
      for (const fm of fileMatches.slice(0, MAX_TOUCHED_FILES)) {
        if (!touchedSeen.has(fm)) {
          touchedSeen.add(fm);
          touchedOrder.push(fm);
        }
      }
    }

    segments.push({
      index: segmentIndex,
      startLine: segStart + 1,
      endLine: segEnd,
      hasSubstantiveContent,
      userCount,
      assistantCount,
      keywords: lexicalSearchTokens(segmentTexts.join(" ").slice(0, MAX_SEGMENT_TOKEN_CHARS), MAX_SEGMENT_KEYWORDS),
      highlights: [],
    });
  }

  const userAll = allSnippets.filter((s) => s.role === "user");
  const assistantAll = allSnippets.filter((s) => s.role === "assistant");
  const retainedUsers = userAll.slice(-MAX_USER_SNIPPETS);
  const retainedAssistants = assistantAll.slice(-MAX_ASSISTANT_SNIPPETS);
  const retained = new Set<TranscriptSnippetRecord>([...retainedUsers, ...retainedAssistants]);

  // 被尾部上限挤出的早段摘要不能直接丢弃：按段挑出高信号句子随 digest 带给 Stop 规则抽取
  const displacedBySegment = new Map<number, TranscriptSnippetRecord[]>();
  for (const snip of allSnippets) {
    if (retained.has(snip) || snip.text.trim().length < MIN_SUBSTANTIVE_CHARS) continue;
    const bucket = displacedBySegment.get(snip.segmentIndex) ?? [];
    bucket.push(snip);
    displacedBySegment.set(snip.segmentIndex, bucket);
  }
  for (const [segIndex, bucket] of displacedBySegment) {
    const segment = segments[segIndex];
    if (!segment) continue;
    segment.highlights = bucket
      .map((snip) => ({
        snip,
        score: (DURABLE_SIGNAL_RE.test(snip.text) ? 2 : 0) + (snip.text.length >= 40 ? 1 : 0),
      }))
      .sort((a, b) => b.score - a.score || a.snip.segmentOffset - b.snip.segmentOffset)
      .slice(0, MAX_SEGMENT_HIGHLIGHTS)
      .sort((a, b) => a.snip.segmentOffset - b.snip.segmentOffset)
      .map(({ snip }) => ({ role: snip.role, text: snip.text }));
  }

  return {
    userSnippets: retainedUsers.map((s) => s.text),
    assistantSnippets: retainedAssistants.map((s) => s.text),
    touchedFiles: touchedOrder.slice(-MAX_TOUCHED_FILES),
    coverageLines: lines.length,
    segments,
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
    recallReason: isSubagent ? "hook-subagent-session-start" : "hook-session-start",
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

const COMPILE_VIEW_AUDIT_LOOKBACK = 100;

function findLatestCompileView(
  agent: HookAgentId,
  convId: string | undefined,
  engine: MemloomEngine,
): MemoryReceipt | undefined {
  const recentViews = engine.audit.list(COMPILE_VIEW_AUDIT_LOOKBACK).filter((r) => {
    if (r.operation !== "compile_view" || !r.hitIds?.length) return false;
    // Bind strictly by sessionId when convId is present to avoid cross-session attribution.
    if (convId) return r.sessionId === convId;
    return !r.sessionId && r.sourceAgent === agent;
  });
  return recentViews[0];
}

function detectAndApplyCorrectionFeedback(
  lastUser: string,
  latestView: MemoryReceipt | undefined,
  engine: MemloomEngine,
): void {
  if (!lastUser || !CORRECTION_INTENT_RE.test(lastUser)) return;
  const userTokens = lexicalSearchTokens(lastUser, 24);
  if (userTokens.length === 0) return;
  if (!latestView?.hitIds?.length) return;

  const tokenSet = new Set(userTokens);
  for (const hitId of latestView.hitIds) {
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

const ADOPTION_TOKEN_OVERLAP = 3;
const ADOPTION_EVIDENCE = "cited-in-assistant-output";
const ADOPTION_RECORD_TOKEN_LIMIT = 400;
const ADOPTION_ASSISTANT_TOKEN_LIMIT = 6000;

/**
 * 正向采纳闭环：assistant 输出引用了本轮 compile_view 注入的记忆才记采纳。
 * 用户本轮在纠正时跳过，避免与负反馈互相抵消。
 */
function hasAnchorOrPathCitation(
  anchors: string[] | undefined,
  normalizedAssistant: string,
  assistantTokens: Set<string>,
  recordTokens: string[],
): boolean {
  if (!anchors?.length) return false;
  const hasTokenOverlap = recordTokens.some((tok) => assistantTokens.has(tok));
  for (const rawAnchor of anchors) {
    const cleaned = (rawAnchor || "").trim();
    if (!cleaned) continue;
    const hashIdx = cleaned.indexOf("#");
    const rawPath = (hashIdx >= 0 ? cleaned.slice(0, hashIdx) : cleaned)
      .replace(/\\/g, "/")
      .replace(/^\.\//, "")
      .trim()
      .toLowerCase();
    const symbol = (hashIdx >= 0 ? cleaned.slice(hashIdx + 1) : "").trim().toLowerCase();

    const pathCited =
      rawPath.length >= 6 && (rawPath.includes("/") || rawPath.includes(".")) && normalizedAssistant.includes(rawPath);
    if (pathCited) return true;
    if (symbol.length >= 4 && normalizedAssistant.includes(symbol) && hasTokenOverlap) {
      return true;
    }
  }
  return false;
}

function detectAndApplyAdoptionFeedback(
  latestView: MemoryReceipt | undefined,
  digest: ParsedTranscriptDigest,
  isCorrectionRound: boolean,
  convId: string | undefined,
  engine: MemloomEngine,
): void {
  if (isCorrectionRound || !latestView) return;
  const hitIds = latestView.hitIds ?? [];
  if (hitIds.length === 0) return;
  const assistantCorpus = digest.assistantSnippets.filter(Boolean).join("\n").trim();
  if (!assistantCorpus) return;

  const assistantTokens = new Set(lexicalSearchTokens(assistantCorpus, ADOPTION_ASSISTANT_TOKEN_LIMIT));
  if (assistantTokens.size === 0) return;
  const normalizedAssistant = assistantCorpus.toLowerCase();

  const alreadyAdopted = new Set<string>();
  for (const receipt of engine.audit.list(COMPILE_VIEW_AUDIT_LOOKBACK)) {
    if (receipt.operation !== "memory_adoption") continue;
    if (receipt.recordId !== latestView.id) continue;
    for (const id of receipt.hitIds ?? []) alreadyAdopted.add(id);
  }

  const newlyAdopted: string[] = [];
  const seen = new Set<string>();

  for (const hitId of hitIds) {
    if (!hitId || seen.has(hitId) || alreadyAdopted.has(hitId)) continue;
    seen.add(hitId);

    const fact = engine.runtime.get(hitId);
    if (fact) {
      const factTokens = lexicalSearchTokens(fact.content, ADOPTION_RECORD_TOKEN_LIMIT);
      let overlap = 0;
      for (const tok of factTokens) {
        if (assistantTokens.has(tok)) overlap++;
        if (overlap >= ADOPTION_TOKEN_OVERLAP) break;
      }
      const cited =
        overlap >= ADOPTION_TOKEN_OVERLAP ||
        hasAnchorOrPathCitation(fact.anchors, normalizedAssistant, assistantTokens, factTokens);
      if (cited) {
        newlyAdopted.push(hitId);
      }
      continue;
    }

    const doc = engine.docs.get(hitId);
    if (!doc) continue;
    const title = (doc.title || "").trim();
    const titleCited = title.length >= 4 && normalizedAssistant.includes(title.toLowerCase());
    let cited = titleCited;
    if (!cited) {
      const docTokens = lexicalSearchTokens(`${doc.title} ${doc.description}`, ADOPTION_RECORD_TOKEN_LIMIT);
      let overlap = 0;
      for (const tok of docTokens) {
        if (assistantTokens.has(tok)) overlap++;
        if (overlap >= ADOPTION_TOKEN_OVERLAP) break;
      }
      cited =
        overlap >= ADOPTION_TOKEN_OVERLAP ||
        hasAnchorOrPathCitation(doc.sourcePaths, normalizedAssistant, assistantTokens, docTokens);
    }
    if (cited) {
      newlyAdopted.push(hitId);
    }
  }

  if (newlyAdopted.length > 0) {
    engine.recordMemoryAdoption(newlyAdopted, ADOPTION_EVIDENCE, {
      sessionId: convId,
      channel: "hook",
      compileViewId: latestView.id,
    });
  }
}

/**
 * 汇总某一角色的规则抽取语料：被挤出尾部的早段高信号摘要在前（保持时间顺序），
 * 再接尾部保留的摘要；lastUser 作为引导项去重后拼入，避免与 transcript 重复。
 */
function buildRuleCorpus(
  digest: ParsedTranscriptDigest,
  role: "user" | "assistant",
  tailSnippets: string[],
  leading?: string,
): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  const push = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    parts.push(trimmed);
  };

  if (leading) push(leading);
  for (const seg of digest.segments ?? []) {
    for (const hl of seg.highlights) {
      if (hl.role === role) push(hl.text);
    }
  }
  for (const snippet of tailSnippets) push(snippet);
  return parts.join("\n");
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

  // 同一轮 Stop 先快照最近一次 compile_view 命中：后续反馈/写审计不能把这次命中挤出 20 条窗口
  const latestCompileView = findLatestCompileView(agent, convId, engine);
  const isCorrectionRound = Boolean(lastUser) && CORRECTION_INTENT_RE.test(lastUser);

  // Recall negative feedback detection: downgrade injected facts contradicted by user correction
  try {
    detectAndApplyCorrectionFeedback(lastUser, latestCompileView, engine);
  } catch {
    // non-blocking
  }

  // 正向采纳反馈：assistant 引用本轮注入的记忆才算采纳；纠正轮次不计
  try {
    detectAndApplyAdoptionFeedback(latestCompileView, digest, isCorrectionRound, convId, engine);
  } catch {
    // non-blocking
  }

  if (isInternalOrEphemeralWorkspace(workspace)) return {};

  // 规则抽取改用跨段的合并语料：早期被挤出尾部窗口的决策经 highlights 进入语料
  const userCorpus = buildRuleCorpus(digest, "user", digest.userSnippets, lastUser);
  const userTrace = userCorpus
    ? extractByLocalRulesWithTrace(userCorpus, project, agent, { role: "user" })
    : { candidates: [], blocked: [] };
  const assistantCorpus = buildRuleCorpus(digest, "assistant", digest.assistantSnippets);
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

  // Trigger lightweight auto-sleep consolidation on Stop when enabled & past 6h cooldown.
  // Require a larger backlog on a brand-new vault (no lastSleepAt) so initial sessions stay snappy.
  try {
    const cfg = engine.settings.get();
    const lastMs = cfg.lastSleepAt ? Date.parse(cfg.lastSleepAt) : 0;
    const hasSleptBefore = Number.isFinite(lastMs) && lastMs > 0;
    const cooledDown = !hasSleptBefore || Date.now() - lastMs >= 6 * 60 * 60 * 1000;
    const minFacts = hasSleptBefore ? 8 : 16;
    if (cfg.tiers.autoSleepConsolidate !== false && cooledDown && engine.runtime.list({ validity: "active" }).length >= minFacts) {
      engine.sleep.runSleepCycle({ dryRun: false });
    }
  } catch {
    // non-blocking
  }

  return {};
}

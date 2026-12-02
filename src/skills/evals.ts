import path from "node:path";
import { atomicWriteJsonSync, nowIso, readJsonSafe, slugify } from "../config.js";
import { withFileLockSync } from "../store/file-lock.js";
import { ulid } from "../store/ulid.js";

export interface EvalCheckItem {
  id: string;
  description: string;
  severity: "must" | "should";
  requiredTerms?: string[];
}

export interface EvalCase {
  id: string;
  skillSlug: string;
  title: string;
  prompt: string;
  context?: string;
  requiresImage?: boolean;
  enabled: boolean;
  checks: EvalCheckItem[];
  createdAt: string;
}

export interface CaseCheckJudgment {
  checkId: string;
  baselinePassed: boolean;
  candidatePassed: boolean;
}

export interface EvalCaseRunResult {
  caseId: string;
  title: string;
  skippedImage?: boolean;
  baselinePassed: boolean;
  candidatePassed: boolean;
  baselineScore: number;
  candidateScore: number;
  mustRegressed: boolean;
  notes?: string;
}

export interface BacktestRun {
  id: string;
  skillSlug: string;
  draftId?: string;
  executedBy: "host-agent" | "background-llm" | "rubric-matcher";
  baselineScore: number;
  candidateScore: number;
  delta: number;
  mustRegressed: boolean;
  passedGate: boolean;
  caseResults: EvalCaseRunResult[];
  createdAt: string;
}

interface EvalsStoreFile {
  version: 1;
  cases: Record<string, EvalCase[]>;
  runs: Record<string, BacktestRun[]>;
}

/**
 * Deterministic dsh-mnemon-compatible Eval & Backtest Scoring Engine (`skills/evals.json`):
 * - `must` checks carry 2x weight, `should` checks carry 1x weight
 * - Image-dependent cases (`requiresImage: true`) are skipped (`skippedImage: true`) and excluded from scoring
 * - Non-Regression Gate (`passedGate`): zero `must` check regressions AND `candidateScore >= baselineScore`
 */
export class SkillEvalEngine {
  readonly evalsPath: string;
  readonly lockPath: string;

  constructor(skillsMetaRoot: string) {
    this.evalsPath = path.join(skillsMetaRoot, "evals.json");
    this.lockPath = path.join(skillsMetaRoot, ".skills.lock");
  }

  private readStore(): EvalsStoreFile {
    const raw = readJsonSafe<Partial<EvalsStoreFile>>(this.evalsPath, {});
    return {
      version: 1,
      cases: raw.cases && typeof raw.cases === "object" ? raw.cases : {},
      runs: raw.runs && typeof raw.runs === "object" ? raw.runs : {},
    };
  }

  private writeStore(store: EvalsStoreFile): void {
    atomicWriteJsonSync(this.evalsPath, store);
  }

  listCases(slugInput: string): EvalCase[] {
    const slug = slugify(slugInput);
    return this.readStore().cases[slug] ?? [];
  }

  listRuns(slugInput: string): BacktestRun[] {
    const slug = slugify(slugInput);
    return this.readStore().runs[slug] ?? [];
  }

  upsertCase(input: {
    id?: string;
    skillSlug: string;
    title: string;
    prompt: string;
    context?: string;
    requiresImage?: boolean;
    enabled?: boolean;
    checks: Array<{ id?: string; description: string; severity?: "must" | "should"; requiredTerms?: string[] }>;
  }): EvalCase {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const slug = slugify(input.skillSlug);
      const list = store.cases[slug] ?? [];
      const id = input.id || ulid();

      const checks: EvalCheckItem[] = input.checks.map((c, idx) => ({
        id: c.id || `chk-${idx + 1}`,
        description: c.description.trim(),
        severity: c.severity === "should" ? "should" : "must",
        ...(c.requiredTerms?.length ? { requiredTerms: c.requiredTerms } : {}),
      }));

      const record: EvalCase = {
        id,
        skillSlug: slug,
        title: input.title.trim(),
        prompt: input.prompt.trim(),
        context: input.context?.trim(),
        requiresImage: Boolean(input.requiresImage),
        enabled: input.enabled !== false,
        checks,
        createdAt: nowIso(),
      };

      const existingIdx = list.findIndex((x) => x.id === id);
      if (existingIdx >= 0) list[existingIdx] = record;
      else list.unshift(record);

      // Retain max 40 cases per skill
      store.cases[slug] = list.slice(0, 40);
      this.writeStore(store);
      return record;
    });
  }

  /**
   * 删除指定技能下的某个评测用例。
   */
  deleteCase(slugInput: string, caseId: string): boolean {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const slug = slugify(slugInput);
      const list = store.cases[slug] ?? [];
      const next = list.filter((c) => c.id !== caseId);
      if (next.length === list.length) return false;
      store.cases[slug] = next;
      this.writeStore(store);
      return true;
    });
  }

  /**
   * Scores a Baseline vs Candidate backtest from structured check judgments (Engine A: Host Agent MCP / Engine B: Background LLM)
   * or deterministic rubric coverage against `SKILL.md` instructions.
   */
  recordBacktestRun(input: {
    skillSlug: string;
    draftId?: string;
    executedBy?: BacktestRun["executedBy"];
    baselineMarkdown: string;
    candidateMarkdown: string;
    judgmentsByCase?: Record<string, CaseCheckJudgment[]>;
  }): BacktestRun {
    return withFileLockSync(this.lockPath, () => {
      const store = this.readStore();
      const slug = slugify(input.skillSlug);
      const enabledCases = (store.cases[slug] ?? []).filter((c) => c.enabled);

      const caseResults: EvalCaseRunResult[] = [];
      let totalBasePoints = 0;
      let totalCandPoints = 0;
      let totalMaxPoints = 0;
      let anyMustRegressed = false;

      const baseLower = input.baselineMarkdown.toLowerCase();
      const candLower = input.candidateMarkdown.toLowerCase();

      for (const c of enabledCases) {
        if (c.requiresImage) {
          caseResults.push({
            caseId: c.id,
            title: c.title,
            skippedImage: true,
            baselinePassed: false,
            candidatePassed: false,
            baselineScore: 0,
            candidateScore: 0,
            mustRegressed: false,
            notes: "Skipped: case requires image input",
          });
          continue;
        }

        const caseJudgments = input.judgmentsByCase?.[c.id];
        let caseMax = 0;
        let basePts = 0;
        let candPts = 0;
        let baseAllMust = true;
        let candAllMust = true;
        let caseMustRegressed = false;

        for (const chk of c.checks) {
          const weight = chk.severity === "must" ? 2 : 1;
          caseMax += weight;

          const explicit = caseJudgments?.find((j) => j.checkId === chk.id);
          let bPass = false;
          let cPass = false;

          if (explicit) {
            bPass = explicit.baselinePassed;
            cPass = explicit.candidatePassed;
          } else {
            // Deterministic rubric term matching when explicit LLM judgments are omitted
            const terms =
              chk.requiredTerms && chk.requiredTerms.length > 0
                ? chk.requiredTerms.map((t) => t.toLowerCase())
                : (chk.description.toLowerCase().match(/[a-z0-9_.-]{3,}|[\u4e00-\u9fff]{2,}/g) ?? []).slice(0, 4);
            const needed = Math.max(1, Math.ceil(terms.length * 0.6));
            bPass = terms.length > 0 && terms.filter((t) => baseLower.includes(t)).length >= needed;
            cPass = terms.length > 0 && terms.filter((t) => candLower.includes(t)).length >= needed;
          }

          if (bPass) basePts += weight;
          else if (chk.severity === "must") baseAllMust = false;

          if (cPass) candPts += weight;
          else if (chk.severity === "must") candAllMust = false;

          if (chk.severity === "must" && bPass && !cPass) {
            caseMustRegressed = true;
            anyMustRegressed = true;
          }
        }

        const bScore = caseMax > 0 ? Math.round((basePts / caseMax) * 100) : 100;
        const cScore = caseMax > 0 ? Math.round((candPts / caseMax) * 100) : 100;
        totalBasePoints += basePts;
        totalCandPoints += candPts;
        totalMaxPoints += caseMax;

        caseResults.push({
          caseId: c.id,
          title: c.title,
          baselinePassed: baseAllMust && bScore >= 60,
          candidatePassed: candAllMust && cScore >= 60,
          baselineScore: bScore,
          candidateScore: cScore,
          mustRegressed: caseMustRegressed,
        });
      }

      const baselineScore = totalMaxPoints > 0 ? Math.round((totalBasePoints / totalMaxPoints) * 100) : 0;
      const candidateScore = totalMaxPoints > 0 ? Math.round((totalCandPoints / totalMaxPoints) * 100) : 0;
      const delta = candidateScore - baselineScore;
      const passedGate = !anyMustRegressed && candidateScore >= baselineScore;

      const run: BacktestRun = {
        id: ulid(),
        skillSlug: slug,
        draftId: input.draftId,
        executedBy: input.executedBy ?? (input.judgmentsByCase ? "host-agent" : "rubric-matcher"),
        baselineScore,
        candidateScore,
        delta,
        mustRegressed: anyMustRegressed,
        passedGate,
        caseResults,
        createdAt: nowIso(),
      };

      const runs = store.runs[slug] ?? [];
      runs.unshift(run);
      store.runs[slug] = runs.slice(0, 20);
      this.writeStore(store);
      return run;
    });
  }

  /**
   * Optional Engine B: Background OpenAI-compatible / Ollama Judge Runner for autonomous idle review & backtest.
   */
  async runBackgroundLlmBacktest(params: {
    skillSlug: string;
    draftId?: string;
    baselineMarkdown: string;
    candidateMarkdown: string;
    endpoint: string;
    model: string;
    apiKey?: string;
    fetcher?: typeof fetch;
  }): Promise<BacktestRun> {
    const fetcher = params.fetcher ?? fetch;
    const cases = this.listCases(params.skillSlug).filter((c) => c.enabled && !c.requiresImage);
    const judgmentsByCase: Record<string, CaseCheckJudgment[]> = {};

    if (cases.length > 0 && params.endpoint.trim() && params.model.trim()) {
      const url = `${params.endpoint.trim().replace(/\/+$/, "")}/chat/completions`;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

      for (const c of cases.slice(0, 8)) {
        try {
          const res = await fetcher(url, {
            method: "POST",
            headers,
            signal: AbortSignal.timeout(15_000),
            body: JSON.stringify({
              model: params.model.trim(),
              temperature: 0,
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "system",
                  content:
                    'Compare Baseline SKILL.md vs Candidate SKILL.md for the given user task and checks. Return JSON: {"judgments":[{"checkId":"...","baselinePassed":true|false,"candidatePassed":true|false}]}',
                },
                {
                  role: "user",
                  content: JSON.stringify({
                    task: c.prompt,
                    checks: c.checks,
                    baseline: params.baselineMarkdown.slice(0, 8000),
                    candidate: params.candidateMarkdown.slice(0, 8000),
                  }),
                },
              ],
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
            const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
              judgments?: CaseCheckJudgment[];
            };
            if (Array.isArray(parsed.judgments)) {
              judgmentsByCase[c.id] = parsed.judgments;
            }
          }
        } catch {
          // Falls back cleanly to rubric term check for any failed call
        }
      }
    }

    return this.recordBacktestRun({
      skillSlug: params.skillSlug,
      draftId: params.draftId,
      executedBy: Object.keys(judgmentsByCase).length > 0 ? "background-llm" : "rubric-matcher",
      baselineMarkdown: params.baselineMarkdown,
      candidateMarkdown: params.candidateMarkdown,
      judgmentsByCase: Object.keys(judgmentsByCase).length > 0 ? judgmentsByCase : undefined,
    });
  }
}

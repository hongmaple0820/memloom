import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { distillTextToInbox, MemloomEngine } from "../src/index.js";

function createMockFetch(handler: (url: string, body: Record<string, unknown>) => { status?: number; json: unknown }): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const rawBody = typeof init?.body === "string" ? init.body : "{}";
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const out = handler(url, parsed);
    const status = out.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => out.json,
      text: async () => JSON.stringify(out.json),
    } as Response;
  }) as typeof fetch;
}

describe("Memloom v4.0 M3: Unified Optional Background LLM Worker", () => {
  it("supports zero-key local Ollama testing, semantic distill, and transparent HTTP 500 fallback to rules", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-llm1-"));
    try {
      const engine = new MemloomEngine(tmp);
      engine.settings.update({
        llmWorker: {
          provider: "ollama",
          endpoint: "http://127.0.0.1:11434/v1",
          model: "qwen2.5:7b",
          features: { semanticDistill: true, contradictionCheck: true, sleepSynthesis: true, skillBacktest: true },
        },
      });
      assert.equal(engine.llm.isConfigured(), true, "Ollama provider must work with zero API key");

      const okFetch = createMockFetch((_url, body) => {
        const msgs = body.messages as Array<{ content: string }>;
        if (msgs[1]?.content === "ping") {
          return { json: { choices: [{ message: { content: JSON.stringify({ pong: true }) } }] } };
        }
        return {
          json: {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    items: [
                      {
                        kind: "fact",
                        factKind: "pitfall",
                        title: "Increase Redis timeout on large hash scans",
                        content: "Use HSCAN cursor loops instead of HGETALL on large Redis keys to avoid event-loop stalls.",
                        confidence: 0.91,
                        reason: "Inferred root cause without keyword trigger",
                      },
                    ],
                  }),
                },
              },
            ],
          },
        };
      });

      const ping = await engine.llm.testConnection(okFetch);
      assert.equal(ping.ok, true);
      assert.equal(ping.provider, "ollama");

      // Text WITHOUT explicit keywords ("决定/踩坑/偏好") still extracts semantically via LLM
      const llmRep = await distillTextToInbox(
        "Switching from HGETALL to HSCAN cursor pagination immediately stopped our API latency spikes.",
        engine.inbox,
        engine.settings,
        engine.sync.credentials,
        { domain: "backend", llm: engine.llm, fetcher: okFetch },
      );
      assert.equal(llmRep.modeUsed, "llm");
      assert.equal(llmRep.queuedCount, 1);

      // Graceful degradation on HTTP 500 back to local bilingual rule patterns
      const errFetch = createMockFetch(() => ({ status: 500, json: { error: "offline" } }));
      const fallbackRep = await distillTextToInbox(
        "最终决定：使用 PostgreSQL 分区表存储历史流水日志。",
        engine.inbox,
        engine.settings,
        engine.sync.credentials,
        { domain: "backend", llm: engine.llm, fetcher: errFetch },
      );
      assert.equal(fallbackRep.modeUsed, "rules");
      assert.equal(fallbackRep.queuedCount, 1);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs Contradiction Detection -> Review Ledger, LLM Sleep Synthesis, and AI Skill Auto-Draft + Backtest", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v40-llm2-"));
    try {
      const engine = new MemloomEngine(tmp);

      // 1. Seed conflicting facts + cluster of 4 facts for Sleep Synthesis
      const oldFact = engine.smartWriteFact({
        content: "Always store local search index in SQLite WAL database files.",
        domain: "core-api",
        spaceId: "core-api",
        tier: "L1",
        kind: "decision",
      }).entry!;

      engine.smartWriteFact({
        content: "Never use SQLite files; zero-SQLite pure-file JSON caches are strictly required.",
        domain: "core-api",
        spaceId: "core-api",
        tier: "L1",
        kind: "decision",
      });
      engine.smartWriteFact({
        content: "Always bind standalone studio server to 127.0.0.1 loopback only.",
        domain: "core-api",
        spaceId: "core-api",
        tier: "L1",
        kind: "decision",
      });
      engine.smartWriteFact({
        content: "Redact API secrets before persisting records or turn trajectories.",
        domain: "core-api",
        spaceId: "core-api",
        tier: "L1",
        kind: "guardrail",
      });

      // Zero-config local contradiction fallback first
      const localConf = await engine.detectContradictions("core-api");
      assert.ok(localConf.conflicts.length >= 1);
      assert.ok(localConf.planId);
      // Must NOT mutate live fact automatically
      assert.equal(engine.runtime.get(oldFact.id)?.validity, "active");

      // Seed skill suggestion + eval case
      engine.skills.saveSkill({
        slug: "deploy-flow",
        name: "deploy-flow",
        description: "Safe deployment steps",
        body: "---\nname: deploy-flow\n---\n\n# Deploy\n1. Run tests.\n",
      });
      const sug = engine.skills.ledger.addOrUpdateSuggestion({
        action: "improve",
        targetSkillSlug: "deploy-flow",
        summary: "Verify typecheck before running tests",
        reason: "Recurring build break caught in trajectory",
        confidence: 0.9,
        evidence: [],
      });
      engine.skills.evals.upsertCase({
        skillSlug: "deploy-flow",
        title: "Typecheck pre-flight check",
        prompt: "Prepare release build",
        checks: [{ id: "c1", description: "Must run typecheck and tests", severity: "must" }],
      });

      // Enable mock LLM worker
      engine.settings.update({
        llmWorker: {
          provider: "ollama",
          endpoint: "http://127.0.0.1:11434/v1",
          model: "llama3.2",
        },
      });

      const mockFetch = createMockFetch((_url, body) => {
        const sys = String((body.messages as Array<{ content: string }>)[0]?.content || "");
        if (sys.includes("contradictory")) {
          return {
            json: {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      conflicts: [
                        {
                          olderId: oldFact.id,
                          severity: "high",
                          reason: "Replaced SQLite storage with zero-SQLite pure-file architecture",
                          mergedContent: "Zero-SQLite pure-file storage is mandatory across all modules.",
                        },
                      ],
                    }),
                  },
                },
              ],
            },
          };
        }
        if (sys.includes("Synthesize these atomic engineering memories")) {
          return {
            json: {
              choices: [
                {
                  message: {
                    content: "# Core API Engineering Digest\n\n## Architecture Decisions\n- Zero-SQLite pure-file storage\n",
                  },
                },
              ],
            },
          };
        }
        if (sys.includes("Update the given SKILL.md")) {
          return {
            json: {
              choices: [
                {
                  message: {
                    content: "---\nname: deploy-flow\n---\n\n# Deploy\n1. Run `npm run typecheck`.\n2. Run tests.\n",
                  },
                },
              ],
            },
          };
        }
        // Eval judge response
        return {
          json: {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    judgments: [{ checkId: "c1", baselinePassed: false, candidatePassed: true }],
                  }),
                },
              },
            ],
          },
        };
      });

      // Async Sleep Synthesis + Contradiction Check
      const sleepRep = await engine.runSleepConsolidationAsync({ dryRun: false, fetcher: mockFetch });
      assert.equal(sleepRep.llmSynthesizedCount, 1);
      assert.equal(sleepRep.contradictionPlansCreated, 1);
      assert.ok(sleepRep.synthesizedDigestNotes.some((d) => d.spaceId === "core-api"));

      // Auto-draft Skill + LLM-as-a-Judge Backtest
      const draftRes = await engine.autoDraftSkillFromSuggestion(sug.id, { fetcher: mockFetch });
      assert.equal(draftRes.usedLlm, true);
      assert.ok(draftRes.draft.proposedMarkdown.includes("typecheck"));
      assert.equal(draftRes.backtestRun?.executedBy, "background-llm");
      assert.equal(draftRes.backtestRun?.candidateScore, 100);
      assert.equal(draftRes.backtestRun?.passedGate, true);
      engine.queue.stop();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

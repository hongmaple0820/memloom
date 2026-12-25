import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runRecallBenchmark } from "../src/index.js";

const EXPECTED_CATEGORIES = [
  "information-extraction",
  "multi-session-reasoning",
  "temporal-reasoning",
  "knowledge-update",
  "abstention",
] as const;

describe("Memloom v7.0 P0: Expanded Recall Benchmark (M7)", () => {
  it(
    "covers >=200 queries across LongMemEval five abilities with stable snapshot freeze",
    { timeout: 60_000 },
    async () => {
      const report = await runRecallBenchmark();

      assert.ok(report.totalQueries >= 200, `Expected totalQueries >= 200, got ${report.totalQueries}`);
      assert.equal(report.totalQueries, report.positiveQueries + report.negativeQueries);
      assert.ok(report.corpusSize >= 60, `Expected expanded corpus >= 60, got ${report.corpusSize}`);

      for (const category of EXPECTED_CATEGORIES) {
        const metrics = report.byCategory[category];
        assert.ok(metrics, `Missing byCategory entry: ${category}`);
        assert.ok(metrics.queries >= 25, `Category ${category} should have at least 25 queries, got ${metrics.queries}`);
      }

      assert.ok(
        report.metrics.strictV1.precisionAt3 >= 0.6,
        `Expected strictV1 precisionAt3 >= 0.6, got ${report.metrics.strictV1.precisionAt3}`,
      );
      assert.ok(
        report.metrics.strictV1.mrr >= 0.6,
        `Expected strictV1 mrr >= 0.6, got ${report.metrics.strictV1.mrr}`,
      );
      assert.ok(
        report.metrics.strictV1.recallAt5 >= 0.6,
        `Expected strictV1 recallAt5 >= 0.6, got ${report.metrics.strictV1.recallAt5}`,
      );

      assert.ok(
        report.multipleEvidenceHitRate >= 0.6,
        `Expected multipleEvidenceHitRate >= 0.6, got ${report.multipleEvidenceHitRate}`,
      );
      assert.ok(
        report.abstentionAccuracy >= 0.6,
        `Expected abstentionAccuracy >= 0.6, got ${report.abstentionAccuracy}`,
      );
      assert.ok(
        report.updateAccuracy >= 0.6,
        `Expected updateAccuracy >= 0.6, got ${report.updateAccuracy}`,
      );
      assert.equal(report.snapshotFreezeStable, true);
    },
  );
});

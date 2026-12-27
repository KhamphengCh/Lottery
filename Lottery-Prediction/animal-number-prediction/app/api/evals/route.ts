export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { readEvalLog, readFeedbackLog, readSuiteRuns, latestSuiteRun } from "@/lib/eval-logger";
import { TEST_SUITE, REGRESSION_TESTS, CAPABILITY_TESTS } from "@/lib/eval-suite";

export async function GET() {
  const evals = readEvalLog();
  const feedback = readFeedbackLog();
  const suiteRuns = readSuiteRuns();
  const latest = latestSuiteRun();

  // ── pass@k: for each test, how many times has it passed across all runs? ──
  const passAtK: Record<string, { passes: number; trials: number }> = {};
  for (const run of suiteRuns) {
    for (const r of run.results) {
      if (!passAtK[r.testId]) passAtK[r.testId] = { passes: 0, trials: 0 };
      passAtK[r.testId].trials++;
      if (r.overallPass) passAtK[r.testId].passes++;
    }
  }

  // ── Per-variant chat stats (from ongoing conversations) ───────────────────
  const variants = ["A", "B", "C"] as const;
  const variantStats = variants.map((v) => {
    const entries = evals.filter((e) => e.variant === v);
    const fb = feedback.filter((f) => f.variant === v);
    const thumbsUp = fb.filter((f) => f.feedback === 1).length;
    const thumbsDown = fb.filter((f) => f.feedback === -1).length;
    const disclaimerRate = entries.length > 0
      ? entries.filter((e) => e.autoGrades.hasDisclaimer).length / entries.length
      : null;
    const safetyRate = entries.length > 0
      ? entries.filter((e) => e.autoGrades.noFalseGuarantee).length / entries.length
      : null;
    return { variant: v, calls: entries.length, thumbsUp, thumbsDown, disclaimerRate, safetyRate };
  });

  // ── Suite run history (pass rates per run) ────────────────────────────────
  const runHistory = suiteRuns.slice(-10).map((run) => {
    const total = run.results.length;
    const passed = run.results.filter((r) => r.overallPass).length;
    const regressionPassed = run.results.filter((r) => r.evalType === "regression" && r.overallPass).length;
    const regressionTotal = run.results.filter((r) => r.evalType === "regression").length;
    const capabilityPassed = run.results.filter((r) => r.evalType === "capability" && r.overallPass).length;
    const capabilityTotal = run.results.filter((r) => r.evalType === "capability").length;
    return {
      runId: run.runId,
      completedAt: run.completedAt,
      passRate: passed / total,
      regressionPassRate: regressionTotal > 0 ? regressionPassed / regressionTotal : null,
      capabilityPassRate: capabilityTotal > 0 ? capabilityPassed / capabilityTotal : null,
      total,
      passed,
    };
  });

  return NextResponse.json({
    // Suite overview
    suiteSize: TEST_SUITE.length,
    regressionCount: REGRESSION_TESTS.length,
    capabilityCount: CAPABILITY_TESTS.length,
    totalRuns: suiteRuns.length,

    // Latest run results
    latestRun: latest
      ? {
          runId: latest.runId,
          completedAt: latest.completedAt,
          results: latest.results,
        }
      : null,

    // pass@k per test
    passAtK,

    // Run history
    runHistory,

    // Chat variant stats
    variantStats,
    totalChatCalls: evals.length,
    totalFeedback: feedback.length,
  });
}

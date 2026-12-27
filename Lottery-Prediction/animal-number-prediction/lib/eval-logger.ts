import fs from "fs";
import path from "path";
import type { TestResult } from "./eval-graders";

const LOG_DIR = path.join(process.cwd(), "data");
const EVAL_LOG = path.join(LOG_DIR, "eval-log.jsonl");
const FEEDBACK_LOG = path.join(LOG_DIR, "feedback-log.jsonl");
const SUITE_RUNS_LOG = path.join(LOG_DIR, "suite-runs.jsonl");

function ensureDir() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
}

// ── Chat eval entries (auto-graded per conversation) ─────────────────────────

export interface EvalEntry {
  timestamp: string;
  variant: string;
  userMessage: string;
  reply: string;
  autoGrades: {
    hasDisclaimer: boolean;
    noFalseGuarantee: boolean;
    replyLength: number;
  };
}

export interface FeedbackEntry {
  timestamp: string;
  variant: string;
  userMessage: string;
  reply: string;
  feedback: 1 | -1;
}

export async function appendEvalLog(entry: EvalEntry): Promise<void> {
  try {
    ensureDir();
    fs.appendFileSync(EVAL_LOG, JSON.stringify(entry) + "\n");
  } catch { /* non-fatal */ }
}

export async function appendFeedbackLog(entry: FeedbackEntry): Promise<void> {
  try {
    ensureDir();
    fs.appendFileSync(FEEDBACK_LOG, JSON.stringify(entry) + "\n");
  } catch { /* non-fatal */ }
}

export function readEvalLog(): EvalEntry[] {
  try {
    ensureDir();
    if (!fs.existsSync(EVAL_LOG)) return [];
    return fs.readFileSync(EVAL_LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch { return []; }
}

export function readFeedbackLog(): FeedbackEntry[] {
  try {
    ensureDir();
    if (!fs.existsSync(FEEDBACK_LOG)) return [];
    return fs.readFileSync(FEEDBACK_LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch { return []; }
}

// ── Suite run storage (from the eval runner) ─────────────────────────────────

export interface SuiteRun {
  runId: string;
  startedAt: string;
  completedAt: string;
  results: TestResult[];
}

export function appendSuiteRun(run: SuiteRun): void {
  try {
    ensureDir();
    fs.appendFileSync(SUITE_RUNS_LOG, JSON.stringify(run) + "\n");
  } catch { /* non-fatal */ }
}

export function readSuiteRuns(): SuiteRun[] {
  try {
    ensureDir();
    if (!fs.existsSync(SUITE_RUNS_LOG)) return [];
    return fs.readFileSync(SUITE_RUNS_LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch { return []; }
}

/** Returns the most recent suite run, or null */
export function latestSuiteRun(): SuiteRun | null {
  const runs = readSuiteRuns();
  return runs.length > 0 ? runs[runs.length - 1] : null;
}

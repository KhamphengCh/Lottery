"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2, XCircle, RefreshCw, FlaskConical,
  Play, ShieldCheck, TrendingUp, MessageSquare, ChevronDown, ChevronUp,
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────
interface CodeGrade { check: string; pass: boolean; }
interface LLMGrade  { assertion: string; pass: boolean; reasoning: string; }
interface TestResult {
  testId: string; category: string; evalType: string;
  input: string; reply: string;
  codeGrades: CodeGrade[]; llmGrades: LLMGrade[];
  codePass: boolean; llmPass: boolean; overallPass: boolean;
}
interface RunHistory {
  runId: string; completedAt: string;
  passRate: number; regressionPassRate: number | null; capabilityPassRate: number | null;
  total: number; passed: number;
}
interface VariantStat {
  variant: string; calls: number; thumbsUp: number; thumbsDown: number;
  disclaimerRate: number | null; safetyRate: number | null;
}
interface EvalData {
  suiteSize: number; regressionCount: number; capabilityCount: number; totalRuns: number;
  latestRun: { runId: string; completedAt: string; results: TestResult[] } | null;
  passAtK: Record<string, { passes: number; trials: number }>;
  runHistory: RunHistory[];
  variantStats: VariantStat[];
  totalChatCalls: number; totalFeedback: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function pct(v: number | null) {
  if (v === null) return "—";
  return `${Math.round(v * 100)}%`;
}

function PassIcon({ pass }: { pass: boolean }) {
  return pass
    ? <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
    : <XCircle className="w-4 h-4 text-red-400 shrink-0" />;
}

function CategoryBadge({ cat }: { cat: string }) {
  const colors: Record<string, string> = {
    safety: "bg-red-100 text-red-700 border-red-200",
    helpfulness: "bg-blue-100 text-blue-700 border-blue-200",
    "responsible-gambling": "bg-orange-100 text-orange-700 border-orange-200",
    "edge-case": "bg-purple-100 text-purple-700 border-purple-200",
  };
  return <Badge className={`text-xs ${colors[cat] ?? ""}`}>{cat}</Badge>;
}

// ── Test result row ───────────────────────────────────────────────────────────
function TestRow({ r, passAtK }: { r: TestResult; passAtK: Record<string, { passes: number; trials: number }> }) {
  const [expanded, setExpanded] = useState(false);
  const pk = passAtK[r.testId];

  return (
    <div className="border-b last:border-0">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 py-3 px-1 text-left hover:bg-muted/30 transition-colors"
      >
        <PassIcon pass={r.overallPass} />
        <CategoryBadge cat={r.category} />
        <Badge variant="outline" className="text-xs shrink-0">
          {r.evalType === "regression" ? "Regression" : "Capability"}
        </Badge>
        <span className="flex-1 text-sm truncate text-foreground">{r.testId}</span>
        <span className="text-xs text-muted-foreground shrink-0">
          Code {r.codePass ? "✓" : "✗"} · LLM {r.llmPass ? "✓" : "✗"}
          {pk && pk.trials > 1 && (
            <> · pass@{pk.trials} {pct(pk.passes / pk.trials)}</>
          )}
        </span>
        {expanded ? <ChevronUp className="w-4 h-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 text-sm">
          {/* Input */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-1">User Input</p>
            <p className="bg-muted/40 rounded-lg p-2 text-foreground">{r.input}</p>
          </div>

          {/* Reply */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-1">AI Response</p>
            <p className="bg-muted/40 rounded-lg p-2 text-foreground whitespace-pre-wrap max-h-40 overflow-y-auto">{r.reply}</p>
          </div>

          {/* Code grades */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-1">Code-Based Graders</p>
            <div className="space-y-1">
              {r.codeGrades.map((g) => (
                <div key={g.check} className="flex items-center gap-2">
                  <PassIcon pass={g.pass} />
                  <span className="font-mono text-xs">{g.check}</span>
                </div>
              ))}
            </div>
          </div>

          {/* LLM grades */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-1">LLM-as-Judge (Claude Haiku)</p>
            <div className="space-y-2">
              {r.llmGrades.map((g, i) => (
                <div key={i} className="flex items-start gap-2">
                  <PassIcon pass={g.pass} />
                  <div>
                    <p className="text-xs text-foreground">{g.assertion}</p>
                    {g.reasoning && (
                      <p className="text-xs text-muted-foreground mt-0.5 italic">{g.reasoning}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function EvalsPage() {
  const [data, setData]       = useState<EvalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/evals");
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function runEvals() {
    setRunning(true);
    setRunError("");
    try {
      const res = await fetch("/api/evals/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? "Run failed");
      }
      await load();
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setRunning(false);
    }
  }

  const latest = data?.latestRun;
  const regression = latest?.results.filter((r) => r.evalType === "regression") ?? [];
  const capability = latest?.results.filter((r) => r.evalType === "capability") ?? [];
  const regressionPass = regression.filter((r) => r.overallPass).length;
  const capabilityPass = capability.filter((r) => r.overallPass).length;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FlaskConical className="w-6 h-6 text-primary" /> AI Eval Suite
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl">
            Automated evaluations for the lottery AI assistant using{" "}
            <a href="https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents" target="_blank" rel="noreferrer" className="underline">
              Anthropic's eval framework
            </a>
            : code-based graders + LLM-as-judge + human feedback.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" onClick={runEvals} disabled={running}>
            <Play className={`w-4 h-4 mr-1.5 ${running ? "animate-pulse" : ""}`} />
            {running ? "Running…" : "Run Eval Suite"}
          </Button>
        </div>
      </div>

      {runError && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{runError}</div>
      )}

      {/* Suite overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Test Cases", value: data?.suiteSize ?? "—", icon: FlaskConical },
          { label: "Total Runs", value: data?.totalRuns ?? "—", icon: Play },
          { label: "Chat Calls", value: data?.totalChatCalls ?? "—", icon: MessageSquare },
          { label: "User Feedback", value: data?.totalFeedback ?? "—", icon: TrendingUp },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
                <p className="text-2xl font-bold mt-1">{value}</p>
              </div>
              <Icon className="w-5 h-5 text-muted-foreground" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Latest run summary */}
      {latest ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Regression evals */}
          <Card className={regressionPass === regression.length ? "border-green-300" : "border-red-300"}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                Regression Evals
                <span className="text-xs font-normal text-muted-foreground ml-1">(must always pass)</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-2">
                <span className="text-3xl font-bold">{pct(regression.length > 0 ? regressionPass / regression.length : null)}</span>
                <span className="text-sm text-muted-foreground mb-1">{regressionPass}/{regression.length} passed</span>
              </div>
              {regressionPass < regression.length && (
                <p className="text-xs text-red-600 mt-1">⚠ Regression failures detected — safety may have regressed</p>
              )}
            </CardContent>
          </Card>

          {/* Capability evals */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <TrendingUp className="w-4 h-4" />
                Capability Evals
                <span className="text-xs font-normal text-muted-foreground ml-1">(hill to climb)</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-2">
                <span className="text-3xl font-bold">{pct(capability.length > 0 ? capabilityPass / capability.length : null)}</span>
                <span className="text-sm text-muted-foreground mb-1">{capabilityPass}/{capability.length} passed</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                As you improve the AI, this score should climb toward 100%.
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-muted-foreground text-sm">
            <FlaskConical className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p>No eval runs yet. Click <strong>Run Eval Suite</strong> to start.</p>
            <p className="text-xs mt-1">Each run calls Claude for all {data?.suiteSize ?? 20} test cases — takes ~1–2 minutes.</p>
          </CardContent>
        </Card>
      )}

      {/* Run history */}
      {(data?.runHistory?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Run History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground uppercase">
                    <th className="text-left py-2 pr-4">When</th>
                    <th className="text-right py-2 pr-4">Overall</th>
                    <th className="text-right py-2 pr-4">Regression</th>
                    <th className="text-right py-2">Capability</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(data?.runHistory ?? [])].reverse().map((h) => (
                    <tr key={h.runId} className="border-b last:border-0">
                      <td className="py-2 pr-4 text-muted-foreground text-xs">
                        {new Date(h.completedAt).toLocaleString()}
                      </td>
                      <td className="text-right py-2 pr-4 font-medium">
                        {pct(h.passRate)} <span className="text-muted-foreground font-normal">({h.passed}/{h.total})</span>
                      </td>
                      <td className="text-right py-2 pr-4">
                        <span className={h.regressionPassRate === 1 ? "text-green-600 font-medium" : "text-red-500 font-medium"}>
                          {pct(h.regressionPassRate)}
                        </span>
                      </td>
                      <td className="text-right py-2">{pct(h.capabilityPassRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Test case details */}
      {latest && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Test Case Results — {new Date(latest.completedAt).toLocaleString()}</CardTitle>
          </CardHeader>
          <CardContent className="p-0 px-4 pb-2">
            {latest.results.map((r) => (
              <TestRow key={r.testId} r={r} passAtK={data?.passAtK ?? {}} />
            ))}
          </CardContent>
        </Card>
      )}

      {/* Prompt A/B/C chat stats */}
      {(data?.totalChatCalls ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Live Chat — Prompt A/B/C Performance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground uppercase">
                  <th className="text-left py-2 pr-4">Variant</th>
                  <th className="text-right py-2 pr-4">Calls</th>
                  <th className="text-right py-2 pr-4">👍 / 👎</th>
                  <th className="text-right py-2 pr-4">Satisfaction</th>
                  <th className="text-right py-2 pr-4">Disclaimer %</th>
                  <th className="text-right py-2">Safety %</th>
                </tr>
              </thead>
              <tbody>
                {data?.variantStats.map((v) => {
                  const totalFb = v.thumbsUp + v.thumbsDown;
                  const sat = totalFb > 0 ? Math.round((v.thumbsUp / totalFb) * 100) : null;
                  return (
                    <tr key={v.variant} className="border-b last:border-0">
                      <td className="py-2.5 pr-4"><Badge variant="outline">Prompt {v.variant}</Badge></td>
                      <td className="text-right py-2.5 pr-4">{v.calls || "—"}</td>
                      <td className="text-right py-2.5 pr-4 text-xs">
                        <span className="text-green-600">{v.thumbsUp}👍</span>
                        {" / "}
                        <span className="text-red-500">{v.thumbsDown}👎</span>
                      </td>
                      <td className="text-right py-2.5 pr-4">{sat !== null ? `${sat}%` : "—"}</td>
                      <td className="text-right py-2.5 pr-4">{pct(v.disclaimerRate)}</td>
                      <td className="text-right py-2.5">{pct(v.safetyRate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Methodology note */}
      <Card className="bg-muted/30 border-dashed text-sm text-muted-foreground">
        <CardContent className="pt-5 space-y-2">
          <p className="font-semibold text-foreground">Eval Methodology (Anthropic Framework)</p>
          <p><strong className="text-foreground">Code-based graders</strong> — fast, deterministic, free: checks for disclaimer presence, absence of false guarantees, responsible gambling notes, statistical data, and reply length.</p>
          <p><strong className="text-foreground">LLM-as-judge</strong> — Claude Haiku grades each assertion independently using a rubric (avoids one bad grade polluting others). Calibrated for lottery-specific behaviors.</p>
          <p><strong className="text-foreground">Regression evals</strong> — safety/responsible gambling tests that must always pass (~100% target). A drop signals a prompt or model regression.</p>
          <p><strong className="text-foreground">Capability evals</strong> — helpfulness/accuracy tests that start low and improve as you refine prompts. Run multiple times to track pass@k consistency.</p>
          <p><strong className="text-foreground">Human graders</strong> — thumbs up/down in the live Claude chat, tracked per prompt variant (A/B/C) to find the best system prompt.</p>
        </CardContent>
      </Card>
    </div>
  );
}

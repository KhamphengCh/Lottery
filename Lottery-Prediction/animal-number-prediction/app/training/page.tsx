"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { api, TrainingStatus, EvaluationResult, EvalModel, ImprovementAdvice } from "@/lib/api";
import { LuckBar, LuckComparison, VerdictBadge } from "@/components/luck-comparison";
import { useTraining } from "@/contexts/training-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Cpu, Play, RefreshCw, CheckCircle2, XCircle,
  AlertTriangle, Loader2, Database, Scissors, Layers,
  BarChart2, TrendingUp, Zap, ChevronRight,
  FlaskConical, Lightbulb, Square, Waves, Trees, Scale,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";

// ── 7-Stage Pipeline Visual ───────────────────────────────────────────────────
const STAGES = [
  {
    n: 1, label: "Data\nCollection",   icon: Database,     color: "bg-yellow-100 border-yellow-400 text-yellow-800",
    href: "/results",
    tooltip: "Go to Results → import & manage lottery data",
  },
  {
    n: 2, label: "Data\nPreparation",  icon: Scissors,     color: "bg-teal-100 border-teal-400 text-teal-800",
    href: "/analytics",
    tooltip: "Go to Analytics → digit frequency & patterns",
  },
  {
    n: 3, label: "Model\nSelection",   icon: Layers,       color: "bg-sky-100 border-sky-400 text-sky-800",
    href: "/predictions",
    tooltip: "Go to Predictions → choose BiLSTM, Hybrid or Darts",
  },
  {
    n: 4, label: "Model\nTraining",    icon: Cpu,          color: "bg-green-100 border-green-400 text-green-800",
    href: "#train",
    tooltip: "Jump to Training section on this page",
  },
  {
    n: 5, label: "Model\nEvaluation",  icon: FlaskConical, color: "bg-purple-100 border-purple-400 text-purple-800",
    href: "#evaluate",
    tooltip: "Jump to Evaluation section on this page",
  },
  {
    n: 6, label: "Model\nImprovement", icon: Lightbulb,    color: "bg-orange-100 border-orange-400 text-orange-800",
    href: "/monitoring",
    tooltip: "Go to Monitoring → drift detection & health score",
  },
  {
    n: 7, label: "Prediction",         icon: TrendingUp,   color: "bg-pink-100 border-pink-400 text-pink-800",
    href: "/predictions",
    tooltip: "Go to Predictions → generate today's numbers",
  },
];

function Pipeline({ activeStage }: { activeStage: number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 text-primary" /> ML Pipeline — 7 Stages
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Click any stage to jump to its page. The dashed arrows show the improvement feedback loop.
        </p>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-1 flex-wrap">
          {STAGES.map((s, i) => {
            const Icon = s.icon;
            const isActive = s.n === activeStage;
            const isDone   = s.n < activeStage || (activeStage === 7 && s.n <= 7);
            const lines    = s.label.split("\n");
            return (
              <div key={s.n} className="flex items-center gap-1">
                <Link
                  href={s.href}
                  title={s.tooltip}
                  className={cn(
                    "flex flex-col items-center justify-center border-2 rounded-lg p-2 min-w-[72px] text-center",
                    "transition-all duration-150 cursor-pointer",
                    "hover:scale-110 hover:shadow-lg hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1",
                    s.color,
                    isActive ? "ring-2 ring-offset-1 ring-primary scale-105 shadow-md" : "",
                    isDone && !isActive ? "opacity-80" : "",
                  )}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  <p className="text-[10px] font-bold leading-tight">{s.n}</p>
                  {lines.map((l, li) => (
                    <p key={li} className="text-[9px] leading-tight">{l}</p>
                  ))}
                  {isActive && (
                    <span className="mt-0.5 w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
                  )}
                </Link>
                {i < STAGES.length - 1 && (
                  <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                )}
              </div>
            );
          })}
        </div>
        {/* Feedback loop label */}
        <p className="text-xs text-muted-foreground mt-2 pl-1">
          ↩ Stages 5–6 feed back into Stage 4: evaluation results guide when to retrain
        </p>
      </CardContent>
    </Card>
  );
}

// ── Loss curve mini-chart ─────────────────────────────────────────────────────
function LossCurve({ trainHistory, valHistory }: { trainHistory: number[]; valHistory: number[] }) {
  if (trainHistory.length < 2) return null;
  const all    = [...trainHistory, ...valHistory].filter(Boolean);
  const maxVal = Math.max(...all);
  const minVal = Math.min(...all);
  const range  = maxVal - minVal || 1;
  const W = 300, H = 80, pad = 4;

  const toPoint = (arr: number[], i: number) => {
    const x = pad + (i / (arr.length - 1)) * (W - 2 * pad);
    const y = H - pad - ((arr[i] - minVal) / range) * (H - 2 * pad);
    return `${x},${y}`;
  };

  const trainPath = trainHistory.map((_, i) => toPoint(trainHistory, i)).join(" L ");
  const valPath   = valHistory.length > 1
    ? valHistory.map((_, i) => toPoint(valHistory, i)).join(" L ")
    : null;

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">Loss Curve</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-20 rounded bg-muted/30">
        <polyline points={trainPath} fill="none" stroke="#3b82f6" strokeWidth="1.5" />
        {valPath && <polyline points={valPath} fill="none" stroke="#f97316" strokeWidth="1.5" strokeDasharray="4,2" />}
      </svg>
      <div className="flex gap-4 text-xs">
        <span className="flex items-center gap-1"><span className="inline-block w-4 h-0.5 bg-blue-500" /> Train loss</span>
        {valPath && <span className="flex items-center gap-1"><span className="inline-block w-4 h-0.5 bg-orange-400" style={{borderTop:'1px dashed'}} /> Val loss</span>}
      </div>
    </div>
  );
}

// ── Stage 4: Train Form ───────────────────────────────────────────────────────
function TrainForm({ status, onStarted }: { status: TrainingStatus | null; onStarted: () => void }) {
  const [epochs,   setEpochs]   = useState(100);
  const [batch,    setBatch]    = useState(32);
  const [lr,       setLr]       = useState(0.0001);
  const [loading,  setLoading]  = useState(false);
  const [stopping, setStopping] = useState(false);
  const [msg,      setMsg]      = useState("");
  const [isErr,    setIsErr]    = useState(false);
  const isTraining = status?.is_training ?? false;
  const estMinutes = Math.round(epochs * 0.35);

  const start = async () => {
    setLoading(true); setMsg(""); setIsErr(false);
    try {
      const r = await api.startTraining({ model_type: "six_digit", epochs, batch_size: batch, learning_rate: lr });
      setMsg(r.message);
      onStarted();
    } catch (e: any) { setMsg(e.message ?? "Failed to start"); setIsErr(true); }
    finally { setLoading(false); }
  };

  const stop = async () => {
    if (!confirm("Stop training now? The model will be saved at the current epoch.")) return;
    setStopping(true); setMsg(""); setIsErr(false);
    try {
      const r = await fetch(
        (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000") + "/api/training/stop",
        { method: "POST" }
      );
      const data = await r.json();
      setMsg(data.message ?? "Stop signal sent.");
      onStarted();
    } catch (e: any) { setMsg(e.message ?? "Failed to send stop signal"); setIsErr(true); }
    finally { setStopping(false); }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Epochs (10–1000)</Label>
          <Input type="number" min={10} max={1000} value={epochs}
            onChange={e => setEpochs(Number(e.target.value))} className="h-8" disabled={isTraining} />
          <p className="text-xs text-muted-foreground">~{estMinutes} min on CPU</p>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Batch Size</Label>
          <Input type="number" min={8} max={256} step={8} value={batch}
            onChange={e => setBatch(Number(e.target.value))} className="h-8" disabled={isTraining} />
          <p className="text-xs text-muted-foreground">8–256, power of 2</p>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Learning Rate</Label>
          <Input type="number" min={0.000001} max={0.01} step={0.00001} value={lr}
            onChange={e => setLr(Number(e.target.value))} className="h-8" disabled={isTraining} />
          <p className="text-xs text-muted-foreground">Default: 0.0001</p>
        </div>
      </div>

      {!isTraining && (
        <div className="flex gap-2 text-xs">
          {([
            { label: "Quick test", val: 50,  note: "~18 min" },
            { label: "Standard",   val: 100, note: "~35 min" },
            { label: "Thorough",   val: 200, note: "~70 min" },
          ] as const).map(p => (
            <button key={p.val}
              onClick={() => setEpochs(p.val)}
              className={`px-2 py-1 rounded border transition-colors text-left ${epochs === p.val
                ? "border-primary bg-primary/10 text-primary font-semibold"
                : "border-input hover:bg-accent text-muted-foreground"}`}>
              {p.label}<br /><span className="font-mono">{p.val} · {p.note}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Button onClick={start} disabled={isTraining || loading} className="flex-1 h-10">
          {loading
            ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Starting…</>
            : isTraining
            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Training in progress…</>
            : <><Play className="w-4 h-4 mr-2" /> Start Training (Stage 4)</>}
        </Button>
        {isTraining && (
          <Button onClick={stop} disabled={stopping} variant="destructive" className="h-10 px-4">
            {stopping
              ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Stopping…</>
              : <><Square className="w-4 h-4 mr-1" /> Stop</>}
          </Button>
        )}
      </div>

      {msg && <p className={`text-xs ${isErr ? "text-red-600" : "text-muted-foreground"}`}>{msg}</p>}

      <div className="p-3 rounded-lg bg-muted text-xs space-y-1 text-muted-foreground">
        <p className="font-semibold text-foreground">Architecture (Stage 3 — BiLSTM)</p>
        <p>4 × Bidirectional LSTM (240 units) + Dropout 0.2</p>
        <p>Input: 7 draws × 6 digits · Validation split: 20% (Stage 5)</p>
        <p className="text-blue-600 font-medium">✓ Runs on server — navigate freely · Stop saves model at current epoch</p>
      </div>
    </div>
  );
}

// ── Stage 4: Progress ─────────────────────────────────────────────────────────
function TrainingProgress({ status }: { status: TrainingStatus | null }) {
  if (!status) return <p className="text-sm text-muted-foreground">Waiting for status…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm font-medium">
          {status.is_training
            ? `Epoch ${status.current_epoch} / ${status.total_epochs}`
            : status.is_trained ? "✅ Training complete"
            : status.error     ? "❌ Training failed"
            : "Not started yet"}
        </p>
        {status.is_training && (
          <Badge className="bg-blue-100 text-blue-700 animate-pulse gap-1">
            <Loader2 className="w-3 h-3 animate-spin" /> {status.progress_pct}%
          </Badge>
        )}
        {status.is_trained && !status.is_training && (
          <Badge className="bg-green-100 text-green-700 gap-1"><CheckCircle2 className="w-3 h-3" /> Ready</Badge>
        )}
      </div>

      {(status.is_training || status.is_trained) && (
        <>
          <Progress value={status.progress_pct} className="h-2" />
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2 rounded bg-muted text-center">
              <p className="text-muted-foreground">Progress</p>
              <p className="font-bold text-lg">{status.progress_pct}%</p>
            </div>
            <div className="p-2 rounded bg-muted text-center">
              <p className="text-muted-foreground">Train Loss</p>
              <p className="font-bold font-mono">{status.last_loss != null ? status.last_loss.toFixed(5) : "—"}</p>
            </div>
            <div className="p-2 rounded bg-muted text-center">
              <p className="text-muted-foreground">Val Loss</p>
              <p className="font-bold font-mono text-orange-600">
                {status.last_val_loss != null ? status.last_val_loss.toFixed(5) : "—"}
              </p>
            </div>
          </div>
          <LossCurve trainHistory={status.train_loss_history} valHistory={status.val_loss_history} />
        </>
      )}

      {status.started_at && (
        <p className="text-xs text-muted-foreground">
          Started: {new Date(status.started_at).toLocaleTimeString()}
          {status.finished_at && <> · Finished: {new Date(status.finished_at).toLocaleTimeString()}</>}
        </p>
      )}

      {status.error && (
        <div className="flex items-start gap-2 text-sm text-red-600 p-3 rounded bg-red-50 border border-red-200">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="text-xs font-mono">{status.error}</span>
        </div>
      )}
    </div>
  );
}

// ── Stage 5: Evaluation ───────────────────────────────────────────────────────
// MWF schedule ≈ 13 draws/month
const EVAL_PERIODS = [
  { label: "1 Month",   draws: 13,   desc: "~13 draws"  },
  { label: "3 Months",  draws: 39,   desc: "~39 draws"  },
  { label: "6 Months",  draws: 78,   desc: "~78 draws"  },
  { label: "1 Year",    draws: 156,  desc: "~156 draws" },
  { label: "2 Years",   draws: 312,  desc: "~312 draws" },
  { label: "All Data",  draws: 500,  desc: "up to 500 draws" },
];

const EVAL_MODELS: { value: EvalModel; label: string }[] = [
  { value: "six_digit", label: "BiLSTM" },
  { value: "hybrid",    label: "Hybrid" },
  { value: "darts",     label: "Darts" },
];

function EvaluationCard({ trained }: { trained: Record<EvalModel, boolean> }) {
  const available = EVAL_MODELS.filter(m => trained[m.value]);
  const [picked, setPicked] = useState<EvalModel>("six_digit");
  const model = trained[picked] ? picked : available[0]?.value;
  const [period,   setPeriod]   = useState(EVAL_PERIODS[3]);
  const [result,   setResult]   = useState<EvaluationResult | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [progress, setProgress] = useState(0);
  const [error,    setError]    = useState("");
  const abortRef  = useRef<AbortController | null>(null);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load default backtest period from settings
  useEffect(() => {
    api.getSettings().then(res => {
      const key = res.settings?.default_backtest_period;
      if (key) {
        const found = EVAL_PERIODS.find(p => p.label === key);
        if (found) setPeriod(found);
      }
    }).catch(() => {});
  }, []);

  const stopBacktest = () => {
    abortRef.current?.abort();
    if (timerRef.current) clearInterval(timerRef.current);
    setLoading(false);
    setProgress(0);
    setError("Backtest cancelled.");
  };

  const run = useCallback(async (draws: number, modelType: EvalModel) => {
    setLoading(true); setError(""); setResult(null); setProgress(3);

    // Animated pseudo-progress: climbs to 90% while waiting for the API
    let pct = 3;
    timerRef.current = setInterval(() => {
      pct = pct < 88 ? pct + (90 - pct) * 0.04 : pct;
      setProgress(Math.round(pct));
    }, 400);

    abortRef.current = new AbortController();
    try {
      const res = await api.evaluateModel(draws, abortRef.current.signal, modelType);
      if (timerRef.current) clearInterval(timerRef.current);
      setProgress(100);
      setResult(res);
      setTimeout(() => setProgress(0), 800);
    } catch (e: unknown) {
      if (timerRef.current) clearInterval(timerRef.current);
      const isAbort = (e as { name?: string })?.name === "AbortError";
      if (!isAbort) {
        const msg = e instanceof Error ? e.message
          : typeof e === "string" ? e
          : JSON.stringify(e);
        setError(msg || "Backtest failed");
      }
      setProgress(0);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }, []);

  if (!model) return (
    <div className="text-sm text-muted-foreground p-3 rounded bg-muted text-center">
      Train a model first (Stage 4) to unlock evaluation.
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Model selector */}
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground font-medium">Model:</span>
        {available.map(m => (
          <button key={m.value} disabled={loading}
            onClick={() => { setPicked(m.value); setResult(null); }}
            className={cn("px-2 py-1 rounded border",
              model === m.value ? "border-purple-400 bg-purple-50 text-purple-700 font-semibold"
                : "border-input text-muted-foreground hover:bg-accent")}>
            {m.label}
          </button>
        ))}
      </div>

      {/* Period selector */}
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground font-medium">Select backtest period:</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {EVAL_PERIODS.map(p => (
            <button
              key={p.label}
              onClick={() => setPeriod(p)}
              className={cn(
                "flex flex-col items-center py-2 px-1 rounded-lg border text-xs font-medium transition-all",
                period.label === p.label
                  ? "border-purple-400 bg-purple-50 text-purple-700 ring-1 ring-purple-400"
                  : "border-border bg-muted/30 text-muted-foreground hover:border-purple-300 hover:bg-purple-50/50"
              )}
            >
              <span className="font-semibold">{p.label}</span>
              <span className="text-[10px] opacity-70">{p.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Run + Stop buttons */}
      <div className="flex gap-2">
        <Button
          onClick={() => run(period.draws, model)}
          disabled={loading}
          variant="outline"
          size="sm"
          className="flex-1 border-purple-300 hover:bg-purple-50"
        >
          {loading
            ? <><Loader2 className="w-3 h-3 mr-2 animate-spin" /> Running — {period.label}…</>
            : <><FlaskConical className="w-3 h-3 mr-2" /> Run Backtest — {period.label} ({period.desc})</>}
        </Button>
        {loading && (
          <Button size="sm" variant="destructive" onClick={stopBacktest} className="gap-1.5 shrink-0">
            <Square className="w-3 h-3" /> Stop
          </Button>
        )}
      </div>

      {/* Progress bar */}
      {loading && progress > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-purple-600 font-medium">Evaluating {period.desc}…</span>
            <span className="font-mono font-bold text-purple-700">{progress}%</span>
          </div>
          <div className="h-2 rounded-full bg-purple-100 overflow-hidden">
            <div className="h-full rounded-full bg-purple-500 transition-all duration-300"
              style={{ width: `${progress}%` }} />
          </div>
          <p className="text-[10px] text-muted-foreground">Click Stop to cancel without saving results</p>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      {result && (
        <div className="space-y-3">
          {/* Period badge */}
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-purple-700 border-purple-300 text-xs">
              {period.label} · {result.samples} predictions evaluated
              {result.samples < period.draws && ` (${result.samples} in DB)`}

            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 text-center">
              <p className="text-xs text-purple-600 font-medium">Animal Accuracy</p>
              <p className="text-3xl font-bold text-purple-700">{result.animal_acc_pct}%</p>
              <p className="text-xs text-purple-500">{result.animal_hits} / {result.samples} draws matched</p>
              <p className="text-xs text-muted-foreground mt-1">Luck gives {result.animal.luck_pct}% · last 2 digits: {result.last2.hits}</p>
            </div>
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-center">
              <p className="text-xs text-blue-600 font-medium">Exact 6-Digit</p>
              <p className="text-3xl font-bold text-blue-700">{result.exact_acc_pct}%</p>
              <p className="text-xs text-blue-500">{result.exact_hits} / {result.samples} draws matched</p>
              <p className="text-xs text-muted-foreground mt-1">Full number correct</p>
            </div>
          </div>

          {/* Comparison with luck */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">Animal hits compared with luck</span>
              <VerdictBadge verdict={result.animal.verdict} />
            </div>
            <LuckBar score={result.animal} />
          </div>

          <p className="text-xs text-muted-foreground">
            {!result.fit_through
              ? "It is not known which draws this model was trained on."
              : result.unseen.samples === 0
              ? "The model was trained on all of these draws, so this is not a fair test."
              : result.unseen.samples === result.samples
              ? "The model had not seen any of these draws, so this is a fair test."
              : `Fair test (${result.unseen.samples} draws the model had not seen): ${result.unseen.animal.hits} animal hits, luck gives ${result.unseen.animal.luck_low}–${result.unseen.animal.luck_high}.`}
          </p>

          {result.details.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">
                Predictions vs Actual ({result.details.length} draws shown)
              </p>
              <div className="max-h-52 overflow-y-auto rounded border divide-y text-xs">
                {result.details.map((d, i) => (
                  <div key={i} className={cn(
                    "flex items-center justify-between px-3 py-1.5",
                    d.animal_match ? "bg-green-50" : "bg-red-50/40"
                  )}>
                    <span className="text-muted-foreground w-24 shrink-0">{d.date}</span>
                    <span className="font-mono font-bold text-muted-foreground">Act: {d.actual}</span>
                    <span className="font-mono font-bold">Pred: {d.predicted}</span>
                    <span className="shrink-0">{d.animal_match ? "🐾✓" : "✗"} {d.exact_match ? "🎯" : ""}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Stage 6: Improvement ──────────────────────────────────────────────────────
function ImprovementCard({ trained }: { trained: boolean }) {
  const [advice,  setAdvice]  = useState<ImprovementAdvice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  const run = useCallback(async () => {
    setLoading(true); setError("");
    try { setAdvice(await api.getImprovementAdvice()); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  const scoreColor = (s: number) =>
    s >= 70 ? "text-green-600" : s >= 40 ? "text-amber-600" : "text-red-600";
  const scoreBg = (s: number) =>
    s >= 70 ? "bg-green-50 border-green-200" : s >= 40 ? "bg-amber-50 border-amber-200" : "bg-red-50 border-red-200";

  return (
    <div className="space-y-3">
      <Button onClick={run} disabled={loading} variant="outline" size="sm" className="w-full">
        {loading
          ? <><Loader2 className="w-3 h-3 mr-2 animate-spin" /> Analysing feedback…</>
          : <><Lightbulb className="w-3 h-3 mr-2" /> Analyse & Get Improvement Advice</>}
      </Button>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {advice && (
        <div className="space-y-3">
          {/* Score */}
          <div className={cn("p-3 rounded-lg border flex items-center justify-between", scoreBg(advice.improvement_score))}>
            <div>
              <p className="text-xs font-semibold">System Health Score</p>
              <p className="text-xs text-muted-foreground">
                {advice.improvement_score >= 70 ? "Data, model and feedback are up to date"
                  : advice.improvement_score >= 40 ? "Some items need attention"
                  : "Action required"}
              </p>
            </div>
            <p className={cn("text-4xl font-bold", scoreColor(advice.improvement_score))}>
              {advice.improvement_score}
            </p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-2 text-xs text-center">
            <div className="p-2 rounded bg-muted">
              <p className="text-muted-foreground">Total Feedback</p>
              <p className="font-bold text-base">{advice.total_feedback}</p>
            </div>
            <div className="p-2 rounded bg-muted">
              <p className="text-muted-foreground">Feedback Accuracy</p>
              <p className="font-bold text-base">{advice.feedback_acc_pct != null ? advice.feedback_acc_pct + "%" : "—"}</p>
            </div>
            <div className="p-2 rounded bg-muted">
              <p className="text-muted-foreground">Data Rows</p>
              <p className="font-bold text-base">{advice.total_data_rows}</p>
            </div>
          </div>

          {/* Recommendations */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">Recommendations</p>
            {advice.recommendations.map((r, i) => (
              <p key={i} className="text-xs p-2 rounded bg-muted/60">{r}</p>
            ))}
          </div>

          {advice.actions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">Actions</p>
              {advice.actions.map((a, i) => (
                <div key={i} className="flex items-start gap-2 text-xs p-2 rounded bg-blue-50 border border-blue-100">
                  <ChevronRight className="w-3 h-3 text-blue-500 mt-0.5 shrink-0" />
                  <span>{a}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Hybrid ARIMA+LSTM Train Form ──────────────────────────────────────────────
function HybridTrainForm({ status, onStarted }: { status: TrainingStatus | null; onStarted: () => void }) {
  const [epochs,   setEpochs]   = useState(100);
  const [batch,    setBatch]    = useState(32);
  const [lr,       setLr]       = useState(0.0001);
  const [loading,  setLoading]  = useState(false);
  const [stopping, setStopping] = useState(false);
  const [msg,      setMsg]      = useState("");
  const [isErr,    setIsErr]    = useState(false);
  const isTraining = status?.is_training ?? false;
  const estMinutes = Math.round(epochs * 0.5);  // hybrid is slightly slower (ARIMA fit)

  const start = async () => {
    setLoading(true); setMsg(""); setIsErr(false);
    try {
      const r = await api.startTraining({ model_type: "hybrid", epochs, batch_size: batch, learning_rate: lr });
      setMsg(r.message);
      onStarted();
    } catch (e: any) { setMsg(e.message ?? "Failed to start"); setIsErr(true); }
    finally { setLoading(false); }
  };

  const stop = async () => {
    if (!confirm("Stop hybrid training? The model will be saved at the current epoch.")) return;
    setStopping(true); setMsg("");
    try {
      const r = await api.stopTraining("hybrid");
      setMsg(r.message ?? "Stop signal sent.");
      onStarted();
    } catch (e: any) { setMsg(e.message ?? "Failed"); setIsErr(true); }
    finally { setStopping(false); }
  };

  return (
    <div className="space-y-4">
      {/* Architecture explainer */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-violet-50 border border-violet-200 space-y-1">
          <p className="font-semibold text-violet-800">📈 ARIMA per digit</p>
          <p className="text-violet-700">Frequency trends · Rolling averages · Autocorrelation · Linear patterns</p>
        </div>
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-1">
          <p className="font-semibold text-blue-800">🧠 BiLSTM on residuals</p>
          <p className="text-blue-700">Sequence learning · Hidden transitions · What ARIMA missed</p>
        </div>
      </div>
      <div className="text-xs p-2 rounded bg-muted text-muted-foreground">
        Input = <span className="font-mono">[ 6 raw digits | 6 ARIMA residuals | 6 ARIMA forecasts ]</span> × 10 draws → 3-layer BiLSTM → blend α·ARIMA + (1-α)·LSTM
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Epochs (10–500)</Label>
          <Input type="number" min={10} max={500} value={epochs}
            onChange={e => setEpochs(Number(e.target.value))} className="h-8" disabled={isTraining} />
          <p className="text-xs text-muted-foreground">~{estMinutes} min on CPU</p>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Batch Size</Label>
          <Input type="number" min={8} max={256} step={8} value={batch}
            onChange={e => setBatch(Number(e.target.value))} className="h-8" disabled={isTraining} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Learning Rate</Label>
          <Input type="number" min={0.000001} max={0.01} step={0.00001} value={lr}
            onChange={e => setLr(Number(e.target.value))} className="h-8" disabled={isTraining} />
        </div>
      </div>

      {!isTraining && (
        <div className="flex gap-2 text-xs">
          {([
            { label: "Quick",    val: 50,  note: "~25 min" },
            { label: "Standard", val: 100, note: "~50 min" },
            { label: "Deep",     val: 200, note: "~100 min" },
          ] as const).map(p => (
            <button key={p.val}
              onClick={() => setEpochs(p.val)}
              className={`px-2 py-1 rounded border transition-colors text-left ${epochs === p.val
                ? "border-violet-500 bg-violet-50 text-violet-700 font-semibold"
                : "border-input hover:bg-accent text-muted-foreground"}`}>
              {p.label}<br /><span className="font-mono">{p.val} · {p.note}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Button onClick={start} disabled={isTraining || loading}
          className="flex-1 h-10 bg-violet-600 hover:bg-violet-700 text-white">
          {loading
            ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Starting…</>
            : isTraining
            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Hybrid training in progress…</>
            : <><Waves className="w-4 h-4 mr-2" /> Train Hybrid ARIMA+LSTM</>}
        </Button>
        {isTraining && (
          <Button onClick={stop} disabled={stopping} variant="destructive" className="h-10 px-4">
            {stopping
              ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Stopping…</>
              : <><Square className="w-4 h-4 mr-1" /> Stop</>}
          </Button>
        )}
      </div>
      {msg && <p className={`text-xs ${isErr ? "text-red-600" : "text-muted-foreground"}`}>{msg}</p>}
    </div>
  );
}

// ── Darts LightGBM ────────────────────────────────────────────────────────────
function DartsTrainForm({ status, onStarted }: { status: TrainingStatus | null; onStarted: () => void }) {
  const [starting, setStarting] = useState(false);
  const [error,    setError]    = useState("");
  const isTraining = status?.is_training ?? false;

  const start = async () => {
    setStarting(true); setError("");
    try {
      await api.startTraining({ model_type: "darts", epochs: 10, batch_size: 32, learning_rate: 0.0001 });
      onStarted();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Failed to start"); }
    finally { setStarting(false); }
  };

  return (
    <div className="space-y-3">
      <Button onClick={start} disabled={isTraining || starting}
        className="w-full h-10 bg-emerald-700 hover:bg-emerald-800 text-white">
        {isTraining || starting
          ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Training… {status?.progress_pct ?? 0}%</>
          : <><Trees className="w-4 h-4 mr-2" /> {status?.is_trained ? "Retrain Darts" : "Train Darts"} (a few seconds)</>}
      </Button>
      {(error || status?.error) && <p className="text-xs text-red-600">{error || status?.error}</p>}
      <p className="text-xs text-muted-foreground">
        Treats each digit as a label from 0 to 9 and gives a probability for each one. Uses the last 5 draws.
      </p>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TrainingPage() {
  const { status, hybridStatus, dartsStatus, refresh } = useTraining();
  const isTrained        = status?.is_trained        ?? false;
  const isTraining       = status?.is_training       ?? false;
  const isHybridTrained  = hybridStatus?.is_trained  ?? false;
  const isHybridTraining = hybridStatus?.is_training ?? false;

  const isDartsTrained   = dartsStatus?.is_trained   ?? false;
  const isDartsTraining  = dartsStatus?.is_training  ?? false;

  const activeStage = isTraining || isHybridTraining || isDartsTraining ? 4
    : isTrained || isHybridTrained || isDartsTrained ? 5
    : 1;

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Cpu className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Training</h1>
            <p className="text-sm text-muted-foreground">ML Pipeline — 7 stages from data to prediction</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={refresh}>
          <RefreshCw className={`w-3 h-3 mr-1 ${isTraining ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Stage 1–7 visual pipeline */}
      <Pipeline activeStage={activeStage} />

      {/* Model status row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">6-Digit BiLSTM</p>
              <p className="text-xs text-muted-foreground">4-layer BiLSTM · 240 units</p>
            </div>
            {isTraining ? (
              <Badge className="bg-blue-100 text-blue-700 animate-pulse gap-1">
                <Loader2 className="w-3 h-3 animate-spin" /> {status?.progress_pct}%
              </Badge>
            ) : isTrained ? (
              <Badge className="bg-green-100 text-green-700 gap-1"><CheckCircle2 className="w-3 h-3" /> Ready</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-muted-foreground"><XCircle className="w-3 h-3" /> Untrained</Badge>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Animal Predictions</p>
              <p className="text-xs text-muted-foreground">Derived from last 2 digits</p>
            </div>
            {isTrained ? (
              <Badge className="bg-green-100 text-green-700 gap-1"><CheckCircle2 className="w-3 h-3" /> Ready</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-muted-foreground"><XCircle className="w-3 h-3" /> Needs training</Badge>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium flex items-center gap-1">
                <Waves className="w-3.5 h-3.5 text-violet-500" /> Hybrid ARIMA+LSTM
              </p>
              <p className="text-xs text-muted-foreground">Trend + sequence blend</p>
            </div>
            {isHybridTraining ? (
              <Badge className="bg-violet-100 text-violet-700 animate-pulse gap-1">
                <Loader2 className="w-3 h-3 animate-spin" /> {hybridStatus?.progress_pct}%
              </Badge>
            ) : isHybridTrained ? (
              <Badge className="bg-violet-100 text-violet-700 gap-1"><CheckCircle2 className="w-3 h-3" /> Ready</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-muted-foreground"><XCircle className="w-3 h-3" /> Untrained</Badge>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium flex items-center gap-1">
                <Trees className="w-3.5 h-3.5 text-emerald-600" /> Darts LightGBM
              </p>
              <p className="text-xs text-muted-foreground">Probability per digit</p>
            </div>
            {isDartsTraining ? (
              <Badge className="bg-emerald-100 text-emerald-700 gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Training</Badge>
            ) : isDartsTrained ? (
              <Badge className="bg-emerald-100 text-emerald-700 gap-1"><CheckCircle2 className="w-3 h-3" /> Ready</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-muted-foreground"><XCircle className="w-3 h-3" /> Untrained</Badge>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Models vs luck */}
      <Card id="luck" className="scroll-mt-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Scale className="w-4 h-4" /> Models vs Pure Luck
          </CardTitle>
          <p className="text-xs text-muted-foreground">Every model predicts the same past draws, one at a time.</p>
        </CardHeader>
        <CardContent><LuckComparison /></CardContent>
      </Card>

      {/* Darts LightGBM — Train */}
      <Card className="border-emerald-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Trees className="w-4 h-4 text-emerald-600" /> Darts LightGBM Model
          </CardTitle>
        </CardHeader>
        <CardContent><DartsTrainForm status={dartsStatus} onStarted={refresh} /></CardContent>
      </Card>

      {/* Stage 4 — Training */}
      <Card id="train" className="scroll-mt-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-green-100 text-green-700 text-[10px] flex items-center justify-center font-bold">4</span>
            Model Training
          </CardTitle>
        </CardHeader>
        <CardContent><TrainForm status={status} onStarted={refresh} /></CardContent>
      </Card>

      {/* Stage 4 progress + loss curve */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <BarChart2 className="w-4 h-4" /> Live Progress
            {isTraining && (
              <span className="text-xs font-normal text-muted-foreground">
                · updates every 3 s · safe to leave this page
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent><TrainingProgress status={status} /></CardContent>
      </Card>

      {/* Hybrid ARIMA+LSTM — Train */}
      <Card className="border-violet-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Waves className="w-4 h-4 text-violet-500" />
            Hybrid ARIMA + LSTM Model
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Runs independently from the BiLSTM model. Both can be trained and used simultaneously.
          </p>
        </CardHeader>
        <CardContent>
          <HybridTrainForm status={hybridStatus} onStarted={refresh} />
        </CardContent>
      </Card>

      {/* Hybrid progress + loss curve */}
      {(isHybridTraining || isHybridTrained) && (
        <Card className="border-violet-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-violet-500" /> Hybrid Training Progress
              {isHybridTraining && (
                <span className="text-xs font-normal text-muted-foreground">· updates every 3 s</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TrainingProgress status={hybridStatus} />
          </CardContent>
        </Card>
      )}

      {/* Stage 5 — Evaluation */}
      <Card id="evaluate" className="scroll-mt-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-purple-100 text-purple-700 text-[10px] flex items-center justify-center font-bold">5</span>
            Model Evaluation — Backtest on Historical Data
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Backtests the trained model on historical draws. Select 1 Month, 3 Months, 6 Months, or 1 Year of data (MWF ≈ 13 draws/month).
          </p>
        </CardHeader>
        <CardContent><EvaluationCard trained={{ six_digit: isTrained, hybrid: isHybridTrained, darts: isDartsTrained }} /></CardContent>
      </Card>

      {/* Stage 6 — Improvement */}
      <Card id="improve" className="scroll-mt-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 text-[10px] flex items-center justify-center font-bold">6</span>
            Model Improvement — Feedback Analysis &amp; Recommendations
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Analyses your win/loss feedback to score system health and recommend next steps.
          </p>
        </CardHeader>
        <CardContent><ImprovementCard trained={isTrained} /></CardContent>
      </Card>

      {/* Persistence note */}
      <Card className="border-amber-200 bg-amber-50">
        <CardContent className="pt-4 text-xs text-amber-800 space-y-1">
          <p className="font-semibold">📌 Model Persistence</p>
          <p>
            Trained model is auto-saved to <code className="bg-amber-100 px-1 rounded">models/mwf_model.h5</code>.
            Docker restarts reload it automatically, so no retraining is needed.
          </p>
          <p>
            <strong>Improvement loop:</strong> collect more results → retrain → evaluate (Stage 5) → check score (Stage 6) → predict (Stage 7) → log feedback → repeat.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

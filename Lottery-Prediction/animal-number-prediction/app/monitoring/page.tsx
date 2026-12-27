"use client";

import { useState, useCallback, useEffect } from "react";
import {
  api,
  DriftReport, ChecklistResponse, AccuracyTrendResponse, FineTuneResponse,
} from "@/lib/api";
import { useTraining } from "@/contexts/training-context";

// ── helpers ───────────────────────────────────────────────────────────────────

const fmt = (n: number) => n.toLocaleString();

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pass:    "bg-green-100  text-green-800  border-green-200",
    warn:    "bg-yellow-100 text-yellow-800 border-yellow-200",
    fail:    "bg-red-100    text-red-800    border-red-200",
    unknown: "bg-gray-100   text-gray-600   border-gray-200",
    healthy: "bg-green-100  text-green-800  border-green-200",
    warning: "bg-yellow-100 text-yellow-800 border-yellow-200",
    critical:"bg-red-100    text-red-800    border-red-200",
  };
  const icons: Record<string, string> = {
    pass:"✓", warn:"⚠", fail:"✗", unknown:"?",
    healthy:"✓", warning:"⚠", critical:"✗",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${map[status] ?? map.unknown}`}>
      {icons[status] ?? "?"} {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function Card({ title, children, action }: {
  title: string; children: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-base">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function Btn({ onClick, loading, disabled, children, variant = "primary" }: {
  onClick: () => void; loading?: boolean; disabled?: boolean;
  children: React.ReactNode; variant?: "primary" | "ghost" | "warn";
}) {
  const base = "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50";
  const styles = {
    primary: "bg-primary text-primary-foreground hover:bg-primary/90",
    ghost:   "border border-input hover:bg-accent text-foreground",
    warn:    "bg-orange-500 text-white hover:bg-orange-600",
  };
  return (
    <button onClick={onClick} disabled={disabled || loading} className={`${base} ${styles[variant]}`}>
      {loading ? "…" : children}
    </button>
  );
}

// ── Accuracy mini-chart (SVG) ─────────────────────────────────────────────────

function AccuracyChart({ points, luck }: { points: AccuracyTrendResponse["points"]; luck: number }) {
  if (!points.length) return <p className="text-xs text-muted-foreground">No data</p>;
  const W = 560; const H = 90; const PAD = 8;
  const xs = points.map((_, i) => PAD + (i / Math.max(points.length - 1, 1)) * (W - PAD * 2));
  const top = Math.max(20, ...points.map(p => p.rolling_animal_acc));
  const ys = points.map(p => PAD + (1 - p.rolling_animal_acc / top) * (H - PAD * 2));
  const path = xs.map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  const area = path + ` L${xs[xs.length-1].toFixed(1)},${(H-PAD).toFixed(1)} L${xs[0].toFixed(1)},${(H-PAD).toFixed(1)} Z`;

  // What pure luck gives
  const refY = PAD + (1 - luck / top) * (H - PAD * 2);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-24 rounded overflow-hidden">
      <defs>
        <linearGradient id="acc-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="var(--primary)" stopOpacity="0.25" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {/* Luck line */}
      <line x1={PAD} y1={refY} x2={W-PAD} y2={refY}
            stroke="var(--destructive)" strokeWidth="1" strokeDasharray="4 3" opacity="0.5" />
      <text x={W-PAD-2} y={refY-3} fontSize="8" fill="var(--destructive)" textAnchor="end" opacity="0.7">luck {luck}%</text>
      {/* Area fill */}
      <path d={area} fill="url(#acc-fill)" />
      {/* Line */}
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
      {/* Dots for hits/misses */}
      {points.map((p, i) => (
        <circle key={i} cx={xs[i]} cy={ys[i]} r="3"
          fill={p.animal_match ? "var(--primary)" : "var(--destructive)"}
          opacity="0.8" />
      ))}
    </svg>
  );
}

// ── Drift bar ─────────────────────────────────────────────────────────────────

function DriftBar({ score, drifted }: { score: number; drifted: boolean }) {
  // score is p-value (0=most drift, 1=no drift) or Evidently score
  const pct = Math.round((1 - Math.min(score, 1)) * 100);
  const color = drifted ? "bg-red-500" : score < 0.3 ? "bg-yellow-400" : "bg-green-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-muted rounded-full h-2">
        <div className={`${color} h-2 rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs w-8 text-right text-muted-foreground">{score.toFixed(2)}</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function MonitoringPage() {
  const { isTraining, refresh: refreshTraining } = useTraining();

  const [checklist, setChecklist] = useState<ChecklistResponse | null>(null);
  const [drift, setDrift]         = useState<DriftReport | null>(null);
  const [trend, setTrend]         = useState<AccuracyTrendResponse | null>(null);
  const [ftResult, setFtResult]   = useState<FineTuneResponse | null>(null);

  const [loadingChecklist, setLoadingChecklist] = useState(false);
  const [loadingDrift,     setLoadingDrift]     = useState(false);
  const [loadingTrend,     setLoadingTrend]     = useState(false);
  const [loadingFt,        setLoadingFt]        = useState(false);

  const [errChecklist, setErrChecklist] = useState("");
  const [errDrift,     setErrDrift]     = useState("");
  const [errTrend,     setErrTrend]     = useState("");
  const [errFt,        setErrFt]        = useState("");

  const [ftEpochs, setFtEpochs] = useState(50);
  const [trendDraws, setTrendDraws] = useState(60);
  const [driftN, setDriftN]     = useState(30);

  // auto-load checklist on mount
  const fetchChecklist = useCallback(async () => {
    setLoadingChecklist(true); setErrChecklist("");
    try { setChecklist(await api.getChecklist()); }
    catch (e: unknown) { setErrChecklist(e instanceof Error ? e.message : String(e)); }
    finally { setLoadingChecklist(false); }
  }, []);

  const fetchDrift = useCallback(async () => {
    setLoadingDrift(true); setErrDrift("");
    try { setDrift(await api.getDriftReport(driftN)); }
    catch (e: unknown) { setErrDrift(e instanceof Error ? e.message : String(e)); }
    finally { setLoadingDrift(false); }
  }, [driftN]);

  const fetchTrend = useCallback(async () => {
    setLoadingTrend(true); setErrTrend("");
    try { setTrend(await api.getAccuracyTrend(trendDraws)); }
    catch (e: unknown) { setErrTrend(e instanceof Error ? e.message : String(e)); }
    finally { setLoadingTrend(false); }
  }, [trendDraws]);

  const runFineTune = useCallback(async () => {
    setLoadingFt(true); setErrFt(""); setFtResult(null);
    try {
      const r = await api.startFineTune({ epochs: ftEpochs, learning_rate: 0.00001 });
      setFtResult(r);
      refreshTraining();
    }
    catch (e: unknown) { setErrFt(e instanceof Error ? e.message : String(e)); }
    finally { setLoadingFt(false); }
  }, [ftEpochs, refreshTraining]);

  useEffect(() => { fetchChecklist(); }, [fetchChecklist]);

  // ── Overall status banner ─────────────────────────────────────────────────
  const overallColor = {
    healthy:  "bg-green-50  border-green-200  text-green-800",
    warning:  "bg-yellow-50 border-yellow-200 text-yellow-800",
    critical: "bg-red-50    border-red-200    text-red-800",
  }[checklist?.overall ?? "healthy"] ?? "";

  const overallIcon = { healthy:"🟢", warning:"🟡", critical:"🔴" }[checklist?.overall ?? "healthy"];

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Model Monitoring</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Post-deployment drift detection, accuracy trends, and incremental learning
        </p>
      </div>

      {/* Overall health banner */}
      {checklist && (
        <div className={`rounded-xl border p-4 ${overallColor}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <span>{overallIcon}</span>
              <span>System Health: {checklist.overall.charAt(0).toUpperCase() + checklist.overall.slice(1)}</span>
            </div>
            <span className="text-xs opacity-70">
              {new Date(checklist.generated_at).toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {/* Grid: checklist + fine-tune */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* Weekly Checklist — 2/3 width */}
        <div className="lg:col-span-2">
          <Card
            title="📋 Weekly Monitoring Checklist"
            action={<Btn onClick={fetchChecklist} loading={loadingChecklist} variant="ghost">Refresh</Btn>}
          >
            {errChecklist && <p className="text-xs text-destructive mb-3">{errChecklist}</p>}
            {!checklist && !loadingChecklist && (
              <p className="text-sm text-muted-foreground">Loading checklist…</p>
            )}
            {loadingChecklist && (
              <div className="space-y-3">
                {[1,2,3,4,5].map(i => (
                  <div key={i} className="h-10 bg-muted rounded animate-pulse" />
                ))}
              </div>
            )}
            {checklist && !loadingChecklist && (
              <div className="space-y-2">
                {checklist.items.map(item => (
                  <div key={item.id}
                    className="flex items-start gap-3 p-3 rounded-lg border bg-muted/30">
                    <div className="mt-0.5"><StatusBadge status={item.status} /></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">{item.label}</p>
                        {item.value && (
                          <span className="text-xs font-mono text-muted-foreground shrink-0">{item.value}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Incremental Fine-Tune — 1/3 width */}
        <div>
          <Card title="⚡ Incremental Fine-Tune">
            <p className="text-xs text-muted-foreground mb-4">
              Adapts the existing model to recent draws at a very low learning rate
              (0.00001) — preserves history, no full retrain needed.
            </p>

            <div className="space-y-3 mb-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Epochs: {ftEpochs}</label>
                <input type="range" min={10} max={200} step={10} value={ftEpochs}
                  onChange={e => setFtEpochs(Number(e.target.value))}
                  className="w-full mt-1 accent-primary" />
                <div className="flex justify-between text-xs text-muted-foreground mt-0.5">
                  <span>10 (fast)</span><span>200 (thorough)</span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground p-2 bg-muted rounded">
                Learning rate: <span className="font-mono font-semibold">0.00001</span>
                <br />Est. time: ~{Math.round(ftEpochs * 0.3)} min
              </div>
            </div>

            {errFt && <p className="text-xs text-destructive mb-2">{errFt}</p>}

            {ftResult && (
              <div className="mb-3 p-2 bg-green-50 border border-green-200 rounded text-xs text-green-800">
                ✓ {ftResult.message}
              </div>
            )}

            {isTraining && (
              <div className="mb-3 p-2 bg-blue-50 border border-blue-200 rounded text-xs text-blue-800">
                ⏳ Training in progress — check Training page for progress
              </div>
            )}

            <Btn onClick={runFineTune} loading={loadingFt} disabled={isTraining} variant="warn">
              {isTraining ? "Training…" : "▶ Start Fine-Tune"}
            </Btn>

            <p className="text-xs text-muted-foreground mt-2">
              Monitor progress on the <a href="/training" className="underline">Training page</a>.
            </p>
          </Card>
        </div>
      </div>

      {/* Drift Report */}
      <Card
        title="🔬 Data Drift Report (Evidently AI)"
        action={
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">
              Compare last
              <select value={driftN} onChange={e => setDriftN(Number(e.target.value))}
                className="mx-1 border rounded px-1 py-0.5 text-xs bg-background">
                {[15,20,30,45,60].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              draws vs baseline
            </label>
            <Btn onClick={fetchDrift} loading={loadingDrift} variant="ghost">Run Report</Btn>
          </div>
        }
      >
        {errDrift && <p className="text-xs text-destructive mb-3">{errDrift}</p>}

        {!drift && !loadingDrift && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            <p className="text-2xl mb-2">📊</p>
            <p>Click "Run Report" to compare the latest {driftN} draws against the full training baseline.</p>
            <p className="text-xs mt-1 opacity-70">Uses Evidently AI when installed, scipy KS-test as fallback.</p>
          </div>
        )}

        {loadingDrift && (
          <div className="space-y-2">
            {[1,2,3,4,5,6].map(i => (
              <div key={i} className="h-8 bg-muted rounded animate-pulse" />
            ))}
          </div>
        )}

        {drift && !loadingDrift && (
          <div className="space-y-4">
            {/* Summary row */}
            <div className="flex flex-wrap gap-4 p-3 bg-muted/40 rounded-lg">
              <div className="text-center">
                <p className="text-lg font-bold">{drift.drifted_features}/{drift.total_features}</p>
                <p className="text-xs text-muted-foreground">Features drifted</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold">{fmt(drift.reference_rows)}</p>
                <p className="text-xs text-muted-foreground">Baseline draws</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold">{drift.current_rows}</p>
                <p className="text-xs text-muted-foreground">Recent draws</p>
              </div>
              <div className="text-center">
                <StatusBadge status={drift.dataset_drift ? "fail" : "pass"} />
                <p className="text-xs text-muted-foreground mt-1">Dataset drift</p>
              </div>
              <div className="text-center">
                <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                  {drift.evidently_available ? "Evidently AI" : "scipy KS-test"}
                </span>
                <p className="text-xs text-muted-foreground mt-1">Engine</p>
              </div>
            </div>

            {/* Recommendation */}
            <div className={`p-3 rounded-lg border text-sm ${
              drift.dataset_drift
                ? "bg-red-50 border-red-200 text-red-800"
                : drift.drifted_features === 1
                  ? "bg-yellow-50 border-yellow-200 text-yellow-800"
                  : "bg-green-50 border-green-200 text-green-800"
            }`}>
              💡 {drift.recommendation}
            </div>

            {/* Per-feature table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="pb-2 pr-4">Digit position</th>
                    <th className="pb-2 pr-4">Baseline mean</th>
                    <th className="pb-2 pr-4">Recent mean</th>
                    <th className="pb-2 pr-4">Shift</th>
                    <th className="pb-2 w-40">Drift intensity</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {drift.features.map(f => (
                    <tr key={f.feature} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-mono font-semibold">
                        Digit {f.position} <span className="font-normal text-muted-foreground text-xs">(pos {f.position})</span>
                      </td>
                      <td className="py-2 pr-4">{f.reference_mean.toFixed(2)}</td>
                      <td className="py-2 pr-4">{f.current_mean.toFixed(2)}</td>
                      <td className={`py-2 pr-4 font-mono text-xs ${
                        Math.abs(f.current_mean - f.reference_mean) > 1
                          ? "text-red-600" : "text-muted-foreground"
                      }`}>
                        {f.current_mean >= f.reference_mean ? "+" : ""}
                        {(f.current_mean - f.reference_mean).toFixed(2)}
                      </td>
                      <td className="py-2 pr-4 w-40">
                        <DriftBar score={f.drift_score} drifted={f.drifted} />
                      </td>
                      <td className="py-2">
                        <StatusBadge status={f.drifted ? "fail" : "pass"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* Accuracy Trend */}
      <Card
        title="📈 Rolling Accuracy Trend"
        action={
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">
              Last
              <select value={trendDraws} onChange={e => setTrendDraws(Number(e.target.value))}
                className="mx-1 border rounded px-1 py-0.5 text-xs bg-background">
                {[30,45,60,90].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              draws
            </label>
            <Btn onClick={fetchTrend} loading={loadingTrend} variant="ghost">Load Trend</Btn>
          </div>
        }
      >
        {errTrend && <p className="text-xs text-destructive mb-3">{errTrend}</p>}

        {!trend && !loadingTrend && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            <p className="text-2xl mb-2">📉</p>
            <p>Click "Load Trend" to see rolling animal-match accuracy across recent draws.</p>
          </div>
        )}

        {loadingTrend && <div className="h-24 bg-muted rounded animate-pulse" />}

        {trend && !loadingTrend && (
          <div className="space-y-4">
            {/* Summary */}
            <div className="flex gap-6">
              <div>
                <p className="text-2xl font-bold">{trend.overall_animal_acc}%</p>
                <p className="text-xs text-muted-foreground">Animal accuracy (luck: {trend.luck_animal_acc}%)</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{trend.total_draws}</p>
                <p className="text-xs text-muted-foreground">Draws analysed</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{trend.window}</p>
                <p className="text-xs text-muted-foreground">Rolling window</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {trend.points.filter(p => p.animal_match).length}
                </p>
                <p className="text-xs text-muted-foreground">Animal hits</p>
              </div>
            </div>

            <AccuracyChart points={trend.points} luck={trend.luck_animal_acc} />

            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-primary inline-block" /> Animal hit
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-destructive inline-block" /> Miss
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 border-t-2 border-dashed border-destructive inline-block" /> What luck gives ({trend.luck_animal_acc}%)
              </span>
            </div>

            {/* Last 10 draws table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-1 pr-3">#</th>
                    <th className="pb-1 pr-3">Date</th>
                    <th className="pb-1 pr-3">Result</th>
                    <th className="pb-1 pr-3">Animal match</th>
                    <th className="pb-1">Rolling acc</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.points.slice(-10).reverse().map((p, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1 pr-3 text-muted-foreground">{p.draw_index}</td>
                      <td className="py-1 pr-3 font-mono">{p.draw_date ?? "—"}</td>
                      <td className="py-1 pr-3 font-mono font-semibold">{p.lottery_result}</td>
                      <td className="py-1 pr-3">
                        {p.animal_match
                          ? <span className="text-green-600 font-semibold">✓ Hit</span>
                          : <span className="text-red-500">✗ Miss</span>}
                      </td>
                      <td className="py-1">
                        <div className="flex items-center gap-2">
                          <div className="w-20 bg-muted rounded-full h-1.5">
                            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${p.rolling_animal_acc}%` }} />
                          </div>
                          <span>{p.rolling_animal_acc}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* How-to reference */}
      <Card title="📖 Scheduled Retraining Reference">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          {[
            { trigger: "Monthly (first draw of month)", action: "Export DB → CSV, retrain 300 epochs, evaluate backtest", icon: "📅" },
            { trigger: "Health score < 60", action: "Add missing draws, load a model, or save more results", icon: "🔴" },
            { trigger: "Drift on 2+ digit features", action: "Retrain + investigate pattern shift", icon: "📊" },
            { trigger: "A run of misses", action: "Normal: a 2-digit pick misses 99 times out of 100", icon: "🎲" },
          ].map((row, i) => (
            <div key={i} className="p-3 border rounded-lg bg-muted/30">
              <div className="flex items-start gap-2">
                <span className="text-lg">{row.icon}</span>
                <div>
                  <p className="font-semibold text-xs text-muted-foreground">{row.trigger}</p>
                  <p className="mt-0.5">{row.action}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 p-3 bg-muted rounded-lg text-xs text-muted-foreground font-mono">
          # Trigger retraining via API:<br />
          curl -X POST http://localhost:8000/api/training/start \<br />
          &nbsp;&nbsp;-H "Content-Type: application/json" \<br />
          &nbsp;&nbsp;-d '{`{"model_type":"six_digit","epochs":300,"batch_size":32,"learning_rate":0.0001}`}'
        </div>
      </Card>

    </div>
  );
}

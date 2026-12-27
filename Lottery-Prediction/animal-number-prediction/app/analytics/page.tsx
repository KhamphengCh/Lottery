"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList,
  LineChart, Line, Legend,
} from "recharts";
import {
  api, AnalyticsFrequencyResponse, AnalyticsHotColdResponse,
  AnalyticsHistoryResponse, FeedbackStats, PredictionRecord,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  BarChart2, Flame, Snowflake, RefreshCw, Target, TrendingUp, TrendingDown,
  AlertTriangle, X, Check, ChevronDown, ChevronRight, Brain, Waves, Trees,
} from "lucide-react";
import { getAnimalByNumber } from "@/lib/animal-data";

// ── Helpers ───────────────────────────────────────────────────────────────────
function computeMatches(pred: string, actual: string) {
  const p = pred.padStart(6, "0"), a = actual.padStart(6, "0");
  return {
    "2N": p.slice(-2) === a.slice(-2),
    "3N": p.slice(-3) === a.slice(-3),
    "4N": p.slice(-4) === a.slice(-4),
    "5N": p.slice(-5) === a.slice(-5),
    "6N": p === a,
  };
}

// ── Drill-down panel (anchored to click position) ────────────────────────────
type DrawEntry = AnalyticsHistoryResponse["draws"][number];

function DrillPanel({
  title, draws, origin, onClose,
}: {
  title: string;
  draws: DrawEntry[];
  origin: { x: number; y: number };
  onClose: () => void;
}) {
  const PANEL_W = 380;
  const PANEL_H = 420;
  const PAD     = 12;

  // Clamp panel within viewport — clamp both min and max
  const left = Math.max(PAD, Math.min(origin.x + 12, window.innerWidth  - PANEL_W - PAD));
  const top  = Math.max(PAD, Math.min(origin.y - 20, window.innerHeight - PANEL_H - PAD));

  return (
    <>
      {/* Invisible backdrop — click outside to close */}
      <div className="fixed inset-0 z-40" onClick={onClose} />

      {/* Floating panel anchored to click */}
      <div
        className="fixed z-50 flex flex-col rounded-2xl border bg-background shadow-2xl overflow-hidden"
        style={{
          left,
          top,
          width: PANEL_W,
          maxHeight: PANEL_H,
          animation: "scale-in 0.15s ease both",
          transformOrigin: "top left",
        }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b bg-muted/30">
          <p className="font-semibold text-sm leading-tight pr-2">{title}</p>
          <button onClick={onClose}
            className="text-muted-foreground hover:text-foreground rounded-lg p-1 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto divide-y flex-1">
          {draws.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No draws found</p>
          )}
          {draws.map((d, i) => {
            const animal = getAnimalByNumber(d.last_two_digits);
            return (
              <div key={i} className="flex items-center gap-3 px-4 py-2 hover:bg-muted/40 transition-colors">
                <span className="text-xs text-muted-foreground w-20 shrink-0 font-mono">{d.draw_date}</span>
                <span className="text-xs text-muted-foreground w-8 shrink-0">{d.day?.slice(0,3)}</span>
                <span className="font-mono font-bold text-primary flex-1">{d.lottery_result}</span>
                {animal && (
                  <span className="flex items-center gap-1 shrink-0">
                    <img src={`/animals/${animal.id}.png`} alt={animal.name}
                      className="w-5 h-5 object-contain"
                      onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    <span className="text-xs text-muted-foreground">{animal.name}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-4 py-1.5 border-t bg-muted/20 text-xs text-muted-foreground">
          {draws.length} draw{draws.length !== 1 ? "s" : ""}
        </div>
      </div>
    </>
  );
}

// ── Digit frequency bar chart ─────────────────────────────────────────────────
function FrequencyChart({
  data, draws, onDigitClick,
}: {
  data: AnalyticsFrequencyResponse;
  draws: DrawEntry[];
  onDigitClick: (e: MouseEvent, digit: number, matchingDraws: DrawEntry[], mode: "last" | "all") => void;
}) {
  const [mode, setMode] = useState<"last" | "all">("last");

  const lastDigitData = Array.from({ length: 10 }, (_, d) => ({
    digit: String(d), digitNum: d,
    count: data.digit_frequencies.filter(f => f.digit === d && f.position === 5).reduce((s, f) => s + f.count, 0),
  }));
  const allPositionData = Array.from({ length: 10 }, (_, d) => ({
    digit: String(d), digitNum: d,
    count: data.digit_frequencies.filter(f => f.digit === d).reduce((s, f) => s + f.count, 0),
  }));

  const totals = mode === "last" ? lastDigitData : allPositionData;
  const max = Math.max(...totals.map(t => t.count), 1);

  const handleClick = (item: { digitNum: number }, _: unknown, e: MouseEvent) => {
    const matching = mode === "last"
      ? draws.filter(d => d.lottery_result.slice(-1) === String(item.digitNum))
      : draws.filter(d => d.lottery_result.includes(String(item.digitNum)));
    onDigitClick(e, item.digitNum, matching, mode);
  };

  // Colour scale: darker = more frequent
  const getColor = (count: number) => {
    const ratio = count / max;
    if (ratio >= 0.85) return "#f472b6";   // hot pink — highest
    if (ratio >= 0.65) return "#fb923c";   // orange
    if (ratio >= 0.45) return "#facc15";   // yellow
    return "var(--color-chart-2)";          // default blue
  };

  return (
    <div className="space-y-3">
      {/* Mode toggle */}
      <div className="flex gap-1.5">
        {([["last", "Last Digit (6th)"], ["all", "All Positions"]] as const).map(([m, lbl]) => (
          <button key={m} onClick={() => setMode(m)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-all font-medium ${
              mode === m
                ? "bg-primary text-primary-foreground border-primary"
                : "border-input text-muted-foreground hover:bg-muted"
            }`}>
            {lbl}
          </button>
        ))}
      </div>

      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={totals} margin={{ top: 20, right: 4, left: -10, bottom: 0 }}
          style={{ cursor: "pointer" }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="digit" tick={{ fontSize: 13, fontWeight: 600 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip
            formatter={(v) => [`${v} draws`, mode === "last" ? "Last digit count" : "Count (all pos)"]}
            contentStyle={{ fontSize: 12, borderRadius: 8 }} />
          <Bar dataKey="count" radius={[5, 5, 0, 0]} onClick={handleClick}>
            <LabelList dataKey="count" position="top"
              style={{ fontSize: 11, fontWeight: 700, fill: "var(--foreground)" }} />
            {totals.map(t => (
              <Cell key={t.digit} fill={getColor(t.count)} opacity={0.9} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <p className="text-[11px] text-muted-foreground text-center">
        {mode === "last"
          ? "Frequency of the last digit (0–9) across all draw results — click a bar to drill down"
          : "Total appearances of each digit across all 6 positions — click a bar to drill down"}
      </p>
    </div>
  );
}

// ── History line chart ────────────────────────────────────────────────────────
function HistoryChart({ data }: { data: AnalyticsHistoryResponse }) {
  const chartData = [...data.draws].reverse().slice(-60).map(d => ({
    date: d.draw_date,
    result: Number(d.lottery_result),
    last2: d.last_two_digits,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={chartData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis dataKey="date" tick={{ fontSize: 9 }} tickFormatter={v => v.slice(5)} />
        <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} domain={[0, 99]} />
        <Tooltip labelFormatter={v => `Date: ${v}`} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line yAxisId="left"  type="monotone" dataKey="result" stroke="var(--color-chart-1)" dot={false} name="Full result" strokeWidth={1.5} />
        <Line yAxisId="right" type="monotone" dataKey="last2"  stroke="var(--color-chart-2)" dot={false} name="Last 2 digits" strokeWidth={1.5} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ── Hot / Cold grid with click drill-down ─────────────────────────────────────
function HotColdGrid({
  data, draws, onNumberClick,
}: {
  data: AnalyticsHotColdResponse;
  draws: DrawEntry[];
  onNumberClick: (e: React.MouseEvent, num: string, matchingDraws: DrawEntry[]) => void;
}) {
  const handleClick = (e: React.MouseEvent, num: string) => {
    const matching = draws.filter(d => String(d.last_two_digits).padStart(2, "0") === num.padStart(2, "0"));
    onNumberClick(e, num, matching);
  };

  return (
    <div className="grid grid-cols-2 gap-4">
      <div>
        <p className="text-xs font-semibold text-red-600 mb-2 flex items-center gap-1">
          <Flame className="w-3 h-3" /> Hot Numbers
        </p>
        <div className="space-y-1">
          {data.hot_numbers.slice(0, 8).map(n => {
            const animal = getAnimalByNumber(parseInt(n.value, 10));
            return (
              <button key={n.value} onClick={e => handleClick(e, n.value)}
                className="w-full flex items-center justify-between text-sm px-2 py-1.5 rounded bg-red-50 border border-red-100 hover:bg-red-100 hover:border-red-300 transition-all group">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold text-red-700">{n.value}</span>
                  {animal && <span className="text-xs text-muted-foreground">{animal.name}</span>}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{n.count}×</span>
                  <ChevronRight className="w-3 h-3 text-red-300 group-hover:text-red-500 transition-colors" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold text-blue-600 mb-2 flex items-center gap-1">
          <Snowflake className="w-3 h-3" /> Cold Numbers
        </p>
        <div className="space-y-1">
          {data.cold_numbers.slice(0, 8).map(n => {
            const animal = getAnimalByNumber(parseInt(n.value, 10));
            return (
              <button key={n.value} onClick={e => handleClick(e, n.value)}
                className="w-full flex items-center justify-between text-sm px-2 py-1.5 rounded bg-blue-50 border border-blue-100 hover:bg-blue-100 hover:border-blue-300 transition-all group">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold text-blue-700">{n.value}</span>
                  {animal && <span className="text-xs text-muted-foreground">{animal.name}</span>}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{n.count}×</span>
                  <ChevronRight className="w-3 h-3 text-blue-300 group-hover:text-blue-500 transition-colors" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Per-model accuracy panel ──────────────────────────────────────────────────
interface ModelAccuracy {
  modelType: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  predictions: PredictionRecord[];
  events: Array<{
    predDate: string;
    predicted: string;
    actual: string;
    matches: Record<string, boolean>;
    hitCount: number;
    animal?: { name: string; id: number } | null;
  }>;
  totals: { total: number; hit2N: number; hit3N: number; hit4N: number; hit5N: number; hit6N: number };
}

function ModelAccuracyCard({ model }: { model: ModelAccuracy }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);

  const { totals } = model;
  const rate2N = totals.total > 0 ? (totals.hit2N / totals.total * 100) : 0;

  const accentColor = model.modelType === "darts"
    ? { bg: "bg-emerald-50", border: "border-emerald-200", text: "text-emerald-700", badge: "bg-emerald-100 text-emerald-700" }
    : model.modelType === "hybrid"
    ? { bg: "bg-violet-50", border: "border-violet-200", text: "text-violet-700", badge: "bg-violet-100 text-violet-700" }
    : { bg: "bg-blue-50",   border: "border-blue-200",   text: "text-blue-700",   badge: "bg-blue-100 text-blue-700" };

  return (
    <div className={`rounded-xl border ${accentColor.border} overflow-hidden`}>
      {/* Header */}
      <button
        className={`w-full flex items-center justify-between px-4 py-3 ${accentColor.bg} hover:brightness-95 transition-all`}
        onClick={() => setOpen(o => !o)}>
        <div className="flex items-center gap-2.5">
          {model.icon}
          <div className="text-left">
            <p className={`text-sm font-semibold ${accentColor.text}`}>{model.label}</p>
            <p className="text-xs text-muted-foreground">{totals.total} predictions evaluated</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* 2N hit rate */}
          <div className="text-right">
            <p className={`text-lg font-bold ${accentColor.text}`}>{rate2N.toFixed(1)}%</p>
            <p className="text-[10px] text-muted-foreground">Animal match (2N)</p>
          </div>
          {/* Hit counts */}
          <div className="flex gap-1.5">
            {[["2N", totals.hit2N], ["3N", totals.hit3N], ["4N", totals.hit4N], ["5N", totals.hit5N], ["6N", totals.hit6N]].map(([lbl, cnt]) => (
              <div key={lbl} className="text-center">
                <p className={`text-xs font-bold ${accentColor.text}`}>{cnt}</p>
                <p className="text-[9px] text-muted-foreground">{lbl}</p>
              </div>
            ))}
          </div>
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {/* Accuracy bars */}
      {open && (
        <div className="px-4 py-3 space-y-3">
          {/* Accuracy breakdown */}
          <div className="grid grid-cols-5 gap-2">
            {[
              { lbl: "2N (Animal)", val: totals.hit2N, total: totals.total, color: "bg-green-500" },
              { lbl: "3N",          val: totals.hit3N, total: totals.total, color: "bg-emerald-500" },
              { lbl: "4N",          val: totals.hit4N, total: totals.total, color: "bg-teal-500" },
              { lbl: "5N",          val: totals.hit5N, total: totals.total, color: "bg-cyan-500" },
              { lbl: "6N (Exact)",  val: totals.hit6N, total: totals.total, color: "bg-indigo-500" },
            ].map(({ lbl, val, total, color }) => (
              <div key={lbl} className="text-center p-2 rounded-lg bg-muted/40 border">
                <p className="text-xs font-bold">{val}</p>
                <p className="text-[9px] text-muted-foreground mb-1">{lbl}</p>
                <div className="h-1 rounded-full bg-muted overflow-hidden">
                  <div className={`h-full rounded-full ${color}`}
                    style={{ width: total > 0 ? `${val / total * 100}%` : "0%" }} />
                </div>
                <p className="text-[9px] text-muted-foreground mt-0.5">
                  {total > 0 ? (val / total * 100).toFixed(1) : "0"}%
                </p>
              </div>
            ))}
          </div>

          {/* Events list */}
          <div>
            <button
              onClick={() => setExpanded(e => !e)}
              className="text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors">
              {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              {expanded ? "Hide" : "Show"} prediction events ({model.events.length})
            </button>

            {expanded && (
              <div className="mt-2 rounded-xl border overflow-hidden">
                {/* Table header */}
                <div className="grid grid-cols-[90px_1fr_1fr_auto] gap-2 px-3 py-1.5 bg-muted/40 text-[10px] font-semibold text-muted-foreground uppercase tracking-wide border-b">
                  <span>Date</span>
                  <span>Predicted</span>
                  <span>Actual</span>
                  <span>Match</span>
                </div>
                <div className="divide-y max-h-72 overflow-y-auto">
                  {model.events.map((ev, i) => (
                    <div key={i}
                      className={`grid grid-cols-[90px_1fr_1fr_auto] gap-2 px-3 py-2 items-center text-sm transition-colors ${ev.hitCount > 0 ? "bg-green-50/60 hover:bg-green-50" : "hover:bg-muted/30"}`}>
                      <span className="font-mono text-xs text-muted-foreground">{ev.predDate.slice(0, 10)}</span>
                      <div>
                        <span className="font-mono font-semibold text-xs">
                          <span className="text-foreground">{ev.predicted.slice(0, 4)}</span>
                          <span className={ev.matches["2N"] ? "text-green-600 font-bold" : "text-primary"}>{ev.predicted.slice(4)}</span>
                        </span>
                        {ev.animal && (
                          <p className="text-[10px] text-muted-foreground">{ev.animal.name}</p>
                        )}
                      </div>
                      <span className="font-mono font-semibold text-xs text-amber-700">{ev.actual}</span>
                      <div className="flex gap-1 flex-wrap justify-end">
                        {(Object.entries(ev.matches) as [string, boolean][]).map(([lbl, hit]) =>
                          hit ? (
                            <span key={lbl} className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-green-100 text-green-700 border border-green-300">
                              <Check className="w-2.5 h-2.5" />{lbl}
                            </span>
                          ) : (
                            <span key={lbl} className="text-[9px] px-1.5 py-0.5 rounded text-muted-foreground/50">{lbl}</span>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                  {model.events.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      No evaluated predictions yet — generate predictions and record results to see accuracy here.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Day patterns ──────────────────────────────────────────────────────────────
function DayPatterns({ patterns }: { patterns: Array<{ day: string; total_draws: number; avg_result: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={patterns} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis dataKey="day" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip />
        <Bar dataKey="total_draws" fill="var(--color-chart-2)" radius={[4, 4, 0, 0]} name="Draws" />
      </BarChart>
    </ResponsiveContainer>
  );
}

// ── Overall feedback summary ──────────────────────────────────────────────────
function FeedbackSummary({ stats }: { stats: FeedbackStats }) {
  const accuracy = stats.accuracy_rate * 100;
  const accuracyColor = accuracy >= 50 ? "text-green-600" : accuracy >= 25 ? "text-amber-600" : "text-red-600";
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-muted-foreground">Overall accuracy (from feedback)</span>
          <span className={`font-bold ${accuracyColor}`}>{accuracy.toFixed(1)}%</span>
        </div>
        <Progress value={accuracy} className="h-2" />
      </div>
      <div className="grid grid-cols-4 gap-2 text-center text-xs">
        {[
          { label: "Exact", val: stats.exact_matches,  bg: "bg-green-50 border-green-100", text: "text-green-700" },
          { label: "Animal", val: stats.animal_matches, bg: "bg-blue-50 border-blue-100",   text: "text-blue-700" },
          { label: "Nearly", val: stats.partial_matches,bg: "bg-amber-50 border-amber-100", text: "text-amber-700" },
          { label: "Misses", val: stats.misses,         bg: "bg-red-50 border-red-100",     text: "text-red-700" },
        ].map(({ label, val, bg, text }) => (
          <div key={label} className={`p-2 rounded-lg border ${bg}`}>
            <p className={`font-bold text-lg ${text}`}>{val}</p>
            <p className={`text-[11px] ${text}`}>{label}</p>
          </div>
        ))}
      </div>
      {stats.total_feedbacks === 0 && (
        <p className="text-xs text-muted-foreground text-center py-2">
          No feedback submitted yet. Enter results on the Predictions page after each draw.
        </p>
      )}
    </div>
  );
}

// ── Animal frequency chart ────────────────────────────────────────────────────
function AnimalFrequencyChart({
  draws,
  onAnimalClick,
}: {
  draws: DrawEntry[];
  onAnimalClick: (e: React.MouseEvent, name: string, matching: DrawEntry[]) => void;
}) {
  // Group by animal name (multiple last_two_digits values map to the same animal)
  const animalMap: Record<string, { name: string; laoName: string; count: number; animalId: number }> = {};
  draws.forEach(d => {
    const animal = getAnimalByNumber(d.last_two_digits);
    const key = animal?.name ?? `#${d.last_two_digits}`;
    if (!animalMap[key]) {
      animalMap[key] = { name: key, laoName: animal?.laoName ?? "", count: 0, animalId: animal?.id ?? d.last_two_digits };
    }
    animalMap[key].count++;
  });

  const data = Object.values(animalMap)
    .sort((a, b) => b.count - a.count);

  const max = Math.max(...data.map(d => d.count), 1);

  const getColor = (count: number) => {
    const r = count / max;
    if (r >= 0.85) return "#f472b6";
    if (r >= 0.65) return "#fb923c";
    if (r >= 0.45) return "#facc15";
    return "var(--color-chart-2)";
  };

  // Custom tooltip showing animal name + count
  type AnimalEntry = { name: string; laoName: string; count: number; animalId: number };
  const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: Array<{ payload: AnimalEntry }> }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="bg-background border rounded-lg shadow-lg px-3 py-2 text-xs">
        <p className="font-semibold">{d.name}</p>
        {d.laoName && <p className="text-muted-foreground" style={{ fontFamily: "Phetsarath OT, Noto Sans Lao, sans-serif" }}>{d.laoName}</p>}
        <p className="text-primary font-bold mt-0.5">{d.count} draws</p>
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Flame className="w-4 h-4 text-orange-500" /> Animal Frequency
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          How often each animal (last 2 digits) has appeared — click a bar to drill down to its draw dates
        </p>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 18, right: 4, left: -10, bottom: 60 }}
            style={{ cursor: "pointer" }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10 }}
              angle={-45}
              textAnchor="end"
              interval={0}
            />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}
              onClick={(item: typeof data[number], _: unknown, e: React.MouseEvent) => {
                const matching = draws.filter(d => {
                  const a = getAnimalByNumber(d.last_two_digits);
                  return (a?.name ?? `#${d.last_two_digits}`) === item.name;
                });
                onAnimalClick(e, item.name, matching);
              }}>
              <LabelList dataKey="count" position="top"
                style={{ fontSize: 10, fontWeight: 700, fill: "var(--foreground)" }} />
              {data.map((entry, i) => (
                <Cell key={i} fill={getColor(entry.count)} opacity={0.9} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

// ── Markov Chain Analysis ─────────────────────────────────────────────────────
type MarkovMode = "last_digit" | "last_2_digits" | "animal";

function buildTransitionMatrix(
  draws: DrawEntry[],
  getState: (d: DrawEntry) => string,
  labels: string[]
): number[][] {
  // draws come newest-first → reverse to chronological
  const chrono = [...draws].reverse();
  const idx = Object.fromEntries(labels.map((l, i) => [l, i]));
  const n = labels.length;
  const counts = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < chrono.length - 1; i++) {
    const from = idx[getState(chrono[i])];
    const to   = idx[getState(chrono[i + 1])];
    if (from !== undefined && to !== undefined) counts[from][to]++;
  }
  // Normalise rows to probabilities
  return counts.map(row => {
    const total = row.reduce((s, v) => s + v, 0);
    return row.map(v => (total > 0 ? v / total : 0));
  });
}

function MarkovHeatmap({
  matrix, labels, onCellClick,
}: {
  matrix: number[][];
  labels: string[];
  onCellClick?: (e: MouseEvent, from: string, to: string, prob: number) => void;
}) {
  const n = labels.length;
  const cellSize = n <= 10 ? 44 : 28;
  const fontSize = n <= 10 ? 11 : 9;

  // pink → green colour scale for probability
  const probColor = (p: number) => {
    if (p === 0) return "var(--color-muted)";
    if (p >= 0.35) return "#22c55e";
    if (p >= 0.20) return "#86efac";
    if (p >= 0.12) return "#fde68a";
    if (p >= 0.06) return "#fb923c";
    return "#fca5a5";
  };

  const bg = "var(--color-background, #fff)";

  return (
    <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: 520 }}>
      <table style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
        <thead>
          <tr>
            {/* Sticky corner */}
            <th style={{ position: "sticky", top: 0, left: 0, zIndex: 30, width: cellSize + 4, minWidth: cellSize + 4, background: bg, borderBottom: "2px solid var(--color-border, #e2e8f0)", borderRight: "2px solid var(--color-border, #e2e8f0)" }} />
            {labels.map(l => (
              <th key={l} style={{ position: "sticky", top: 0, zIndex: 20, width: cellSize, minWidth: cellSize, textAlign: "center", fontSize, fontWeight: 700, color: "var(--muted-foreground)", paddingBlock: 5, background: bg, borderBottom: "2px solid var(--color-border, #e2e8f0)" }}>
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={i}>
              {/* Sticky row label */}
              <td style={{ position: "sticky", left: 0, zIndex: 10, width: cellSize + 4, minWidth: cellSize + 4, textAlign: "right", paddingRight: 6, fontSize, fontWeight: 700, color: "var(--muted-foreground)", background: bg, borderRight: "2px solid var(--color-border, #e2e8f0)" }}>
                {labels[i]}
              </td>
              {row.map((p, j) => (
                <td key={j}
                  title={`${labels[i]} → ${labels[j]}: ${(p * 100).toFixed(1)}%`}
                  onClick={e => onCellClick?.(e as unknown as MouseEvent, labels[i], labels[j], p)}
                  style={{ width: cellSize, height: cellSize, background: probColor(p), border: "1px solid rgba(255,255,255,0.25)", textAlign: "center", verticalAlign: "middle", fontSize: fontSize - 1, fontWeight: 600, cursor: onCellClick ? "pointer" : "default", color: p >= 0.20 ? "#166534" : p >= 0.06 ? "#92400e" : "#374151", transition: "opacity 0.15s" }}
                  onMouseEnter={e => (e.currentTarget.style.opacity = "0.7")}
                  onMouseLeave={e => (e.currentTarget.style.opacity = "1")}
                >
                  {p > 0 ? `${(p * 100).toFixed(0)}` : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-muted-foreground mt-2 text-center">
        Row = current · Column = next · Value = % · Click to drill down
      </p>
    </div>
  );
}

function AnimalTransitionTable({
  draws, onDrillDown,
}: {
  draws: DrawEntry[];
  onDrillDown: (e: React.MouseEvent, title: string, filtered: DrawEntry[]) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const chrono = [...draws].reverse();

  // Build animal → next animal counts
  const transMap: Record<string, Record<string, number>> = {};
  for (let i = 0; i < chrono.length - 1; i++) {
    const from = chrono[i].animal_name   || `#${chrono[i].last_two_digits}`;
    const to   = chrono[i+1].animal_name || `#${chrono[i+1].last_two_digits}`;
    if (!transMap[from]) transMap[from] = {};
    transMap[from][to] = (transMap[from][to] ?? 0) + 1;
  }

  // Unique animal names sorted by total appearances
  const animals = Object.keys(transMap).sort((a, b) =>
    Object.values(transMap[b]).reduce((s, v) => s + v, 0) -
    Object.values(transMap[a]).reduce((s, v) => s + v, 0)
  );

  const top5 = (from: string) => {
    const counts = transMap[from] ?? {};
    const total  = Object.values(counts).reduce((s, v) => s + v, 0);
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, cnt]) => ({ name, cnt, pct: total > 0 ? cnt / total * 100 : 0 }));
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground mb-2">
        Click an animal to see its top 5 most likely successors
      </p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {animals.map(a => {
          const animalObj = getAnimalByNumber(
            draws.find(d => (d.animal_name || `#${d.last_two_digits}`) === a)?.last_two_digits ?? 0
          );
          return (
            <button key={a}
              onClick={() => setSelected(selected === a ? null : a)}
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg border transition-all ${
                selected === a
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-input text-muted-foreground hover:bg-muted"
              }`}>
              {animalObj && (
                <img src={`/animals/${animalObj.id}.png`} alt={a}
                  className="w-4 h-4 object-contain"
                  onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
              )}
              {a}
            </button>
          );
        })}
      </div>

      {selected && (() => {
        const rows = top5(selected);
        const animalObj = getAnimalByNumber(
          draws.find(d => (d.animal_name || `#${d.last_two_digits}`) === selected)?.last_two_digits ?? 0
        );
        return (
          <div className="rounded-xl border overflow-hidden">
            <div className="px-4 py-2.5 bg-muted/40 flex items-center gap-2">
              {animalObj && (
                <img src={`/animals/${animalObj.id}.png`} alt={selected}
                  className="w-6 h-6 object-contain"
                  onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
              )}
              <span className="font-semibold text-sm">After <span className="text-primary">{selected}</span>, the most likely next animals:</span>
            </div>
            <div className="divide-y">
              {rows.map((r, i) => {
                const nextAnimal = getAnimalByNumber(
                  draws.find(d => (d.animal_name || `#${d.last_two_digits}`) === r.name)?.last_two_digits ?? 0
                );
                return (
                  <button key={r.name}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors text-left"
                    onClick={e => {
                      const matching = chrono.filter((d, idx) =>
                        idx < chrono.length - 1 &&
                        (d.animal_name || `#${d.last_two_digits}`) === selected &&
                        ((chrono[idx+1]?.animal_name || `#${chrono[idx+1]?.last_two_digits}`) === r.name)
                      );
                      onDrillDown(e, `${selected} → ${r.name} transitions (${matching.length})`, matching);
                    }}>
                    <span className="text-muted-foreground text-sm font-mono w-4">#{i+1}</span>
                    {nextAnimal && (
                      <img src={`/animals/${nextAnimal.id}.png`} alt={r.name}
                        className="w-7 h-7 object-contain"
                        onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    )}
                    <span className="flex-1 font-medium text-sm">{r.name}</span>
                    <div className="flex items-center gap-3">
                      <div className="w-24 h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.min(100, r.pct)}%` }} />
                      </div>
                      <span className="text-xs font-bold text-primary w-10 text-right">{r.pct.toFixed(1)}%</span>
                      <span className="text-xs text-muted-foreground w-12 text-right">{r.cnt}× seen</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ── Markov prediction summary ─────────────────────────────────────────────────
function MarkovPredictionSummary({
  predictions, digitMatrix, digitLabels, last2Labels, last2Matrix, draws,
}: {
  predictions: PredictionRecord[];
  digitMatrix: number[][];
  digitLabels: string[];
  last2Labels: string[];
  last2Matrix: number[][];
  draws: DrawEntry[];
}) {
  // Take the 5 most recent predictions (newest first)
  const recent = [...predictions]
    .sort((a, b) => new Date(b.prediction_date ?? 0).getTime() - new Date(a.prediction_date ?? 0).getTime())
    .slice(0, 5);

  if (recent.length === 0) return (
    <p className="text-xs text-muted-foreground italic">No predictions found. Generate predictions first.</p>
  );

  // Top-N suggestions from a matrix row
  const topSuggestions = (matrix: number[][], labels: string[], fromLabel: string, n = 3) => {
    const idx = labels.indexOf(fromLabel);
    if (idx === -1 || !matrix[idx]) return [];
    return matrix[idx]
      .map((prob, j) => ({ label: labels[j], prob }))
      .filter(x => x.prob > 0)
      .sort((a, b) => b.prob - a.prob)
      .slice(0, n);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        Last 5 Predictions — Markov Next-State Suggestion
      </p>
      <div className="rounded-xl border overflow-hidden divide-y">
        {/* Header */}
        <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-3 px-4 py-2 bg-muted/30 text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="w-16">Date</span>
          <span>Prediction</span>
          <span>Last-digit next</span>
          <span>Animal next</span>
        </div>

        {recent.map((p, i) => {
          const val      = p.predicted_value ?? "";
          const last2Raw = parseInt(val.slice(-2) || "0", 10);
          const lastDigit = val.slice(-1);
          const last2Str  = String(last2Raw).padStart(2, "0");
          const animal    = getAnimalByNumber(last2Raw);
          const isHybrid  = p.prediction_type === "hybrid";

          // Markov suggestions
          const digitSuggestions = digitMatrix.length > 0
            ? topSuggestions(digitMatrix, digitLabels, lastDigit, 3) : [];
          const last2Suggestions = last2Matrix.length > 0
            ? topSuggestions(last2Matrix, last2Labels, last2Str, 3) : [];

          const dateStr = p.prediction_date
            ? new Date(p.prediction_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
            : "—";

          return (
            <div key={p.id} className={`grid grid-cols-[auto_1fr_1fr_1fr] gap-3 px-4 py-3 text-sm items-start ${i === 0 ? "bg-primary/3" : "hover:bg-muted/20"}`}>
              {/* Date + model badge */}
              <div className="w-16 shrink-0">
                <p className="text-xs font-mono text-muted-foreground">{dateStr}</p>
                <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold mt-0.5 inline-block ${
                  p.prediction_type === "darts" ? "bg-emerald-100 text-emerald-700" : isHybrid ? "bg-violet-100 text-violet-700" : "bg-blue-100 text-blue-700"}`}>
                  {p.prediction_type === "darts" ? "DA" : isHybrid ? "HY" : "BL"}
                </span>
              </div>

              {/* Prediction number + animal */}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {animal && (
                    <img src={`/animals/${animal.id}.png`} alt={animal.name}
                      className="w-5 h-5 object-contain shrink-0"
                      onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  )}
                  <span className="font-mono font-bold text-sm">
                    <span className="text-muted-foreground">{val.slice(0, 4)}</span>
                    <span className="text-primary font-bold">{val.slice(4)}</span>
                  </span>
                </div>
                {animal && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">{animal.name}</p>
                )}
              </div>

              {/* Last-digit next states */}
              <div className="space-y-0.5">
                {digitSuggestions.length > 0 ? digitSuggestions.map(s => (
                  <div key={s.label} className="flex items-center gap-1.5">
                    <div className="w-12 h-1.5 rounded-full bg-muted overflow-hidden flex-shrink-0">
                      <div className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, s.prob * 100 * 4)}%` }} />
                    </div>
                    <span className="text-[11px] font-mono font-bold text-primary">{s.label}</span>
                    <span className="text-[10px] text-muted-foreground">{(s.prob * 100).toFixed(0)}%</span>
                  </div>
                )) : <span className="text-[10px] text-muted-foreground">—</span>}
              </div>

              {/* Last-2-digit (animal) next states */}
              <div className="space-y-0.5">
                {last2Suggestions.length > 0 ? last2Suggestions.map(s => {
                  const nextAnimal = getAnimalByNumber(parseInt(s.label, 10));
                  return (
                    <div key={s.label} className="flex items-center gap-1.5">
                      {nextAnimal && (
                        <img src={`/animals/${nextAnimal.id}.png`} alt={nextAnimal.name}
                          className="w-4 h-4 object-contain shrink-0"
                          onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      )}
                      <span className="text-[10px] font-mono text-muted-foreground">{s.label}</span>
                      <span className="text-[10px] text-primary font-semibold">{(s.prob * 100).toFixed(0)}%</span>
                    </div>
                  );
                }) : <span className="text-[10px] text-muted-foreground">—</span>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground">
        Suggestions are based on historical transition probabilities — not guarantees.
      </p>
    </div>
  );
}

function MarkovAnalysis({
  draws, predictions, defaultMode, onDrillDown,
}: {
  draws: DrawEntry[];
  predictions: PredictionRecord[];
  defaultMode: MarkovMode;
  onDrillDown: (e: React.MouseEvent | MouseEvent, title: string, draws: DrawEntry[]) => void;
}) {
  const [mode, setMode] = useState<MarkovMode>(defaultMode);

  // Last digit labels
  const digitLabels = ["0","1","2","3","4","5","6","7","8","9"];
  const digitMatrix = useMemo(() =>
    draws.length > 1
      ? buildTransitionMatrix(draws, d => d.lottery_result.slice(-1), digitLabels)
      : [],
  [draws]);

  // Last 2 digits labels (only those that appear)
  const last2Labels = useMemo(() => {
    const seen = new Set(draws.map(d => String(d.last_two_digits).padStart(2, "0")));
    return [...seen].sort();
  }, [draws]);
  const last2Matrix = useMemo(() =>
    draws.length > 1
      ? buildTransitionMatrix(draws, d => String(d.last_two_digits).padStart(2, "0"), last2Labels)
      : [],
  [draws, last2Labels]);

  const MODES: { id: MarkovMode; label: string; desc: string }[] = [
    { id: "last_digit",   label: "Last Digit",   desc: "10×10 transition heatmap (0–9)" },
    { id: "last_2_digits",label: "Last 2 Digits", desc: `${last2Labels.length}×${last2Labels.length} animal numbers` },
    { id: "animal",       label: "Animal",        desc: "Top-5 successors per animal" },
  ];

  if (draws.length < 2) return (
    <p className="text-sm text-muted-foreground text-center py-4">Not enough draws to compute transitions.</p>
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-primary" /> Markov Chain Analysis
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Transition probabilities — given the current draw's ending, what digit / animal is most likely next?
          Based on {draws.length} draws.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Mode selector */}
        <div className="flex gap-2 flex-wrap">
          {MODES.map(m => (
            <button key={m.id} onClick={() => setMode(m.id)}
              className={`flex flex-col items-start px-3 py-2 rounded-xl border text-left transition-all ${
                mode === m.id
                  ? "bg-primary/5 border-primary text-primary"
                  : "border-input text-muted-foreground hover:bg-muted"
              }`}>
              <span className="text-xs font-semibold">{m.label}</span>
              <span className="text-[10px] opacity-70">{m.desc}</span>
            </button>
          ))}
        </div>

        {/* Legend */}
        {mode !== "animal" && (
          <div className="flex items-center gap-3 flex-wrap text-[10px]">
            <span className="text-muted-foreground font-medium">Probability:</span>
            {[
              { color: "#fca5a5", label: "<6%" },
              { color: "#fb923c", label: "6–12%" },
              { color: "#fde68a", label: "12–20%" },
              { color: "#86efac", label: "20–35%" },
              { color: "#22c55e", label: "≥35%" },
            ].map(({ color, label }) => (
              <span key={label} className="flex items-center gap-1">
                <span className="w-4 h-4 rounded inline-block" style={{ background: color }} />
                {label}
              </span>
            ))}
          </div>
        )}

        {/* Heatmap / table */}
        {mode === "last_digit" && digitMatrix.length > 0 && (
          <MarkovHeatmap
            matrix={digitMatrix}
            labels={digitLabels}
            onCellClick={(ev, from, to, prob) => {
              const chrono = [...draws].reverse();
              // Collect "to" draws — the draws that FOLLOWED a "from" draw
              const toDraws = chrono.filter((_, i) =>
                i > 0 &&
                chrono[i-1].lottery_result.slice(-1) === from &&
                chrono[i].lottery_result.slice(-1) === to
              );
              // Fallback: show all draws ending in "to" if no transitions found
              const result = toDraws.length > 0 ? toDraws : chrono.filter(d => d.lottery_result.slice(-1) === to);
              onDrillDown(ev, `After digit ${from} → next digit ${to} (${(prob*100).toFixed(1)}%) — ${toDraws.length} occurrences`, result);
            }}
          />
        )}

        {mode === "last_2_digits" && last2Matrix.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Hover a cell for exact %. Click to see draws where that transition occurred.
            </p>
            <MarkovHeatmap
              matrix={last2Matrix}
              labels={last2Labels}
              onCellClick={(ev, from, to, prob) => {
                const chrono = [...draws].reverse();
                // Show "to" draws — draws that came after a "from" draw
                const toDraws = chrono.filter((_, i) =>
                  i > 0 &&
                  String(chrono[i-1].last_two_digits).padStart(2,"0") === from &&
                  String(chrono[i].last_two_digits).padStart(2,"0") === to
                );
                const result = toDraws.length > 0 ? toDraws : chrono.filter(d => String(d.last_two_digits).padStart(2,"0") === to);
                onDrillDown(ev, `After ${from} → next ${to} (${(prob*100).toFixed(1)}%) — ${toDraws.length} occurrences`, result);
              }}
            />
          </div>
        )}

        {mode === "animal" && (
          <AnimalTransitionTable draws={draws} onDrillDown={onDrillDown} />
        )}

        {/* ── Prediction summary ── */}
        {(digitMatrix.length > 0 || last2Matrix.length > 0) && (
          <div className="pt-3 border-t">
            <MarkovPredictionSummary
              predictions={predictions}
              digitMatrix={digitMatrix}
              digitLabels={digitLabels}
              last2Labels={last2Labels}
              last2Matrix={last2Matrix}
              draws={draws}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AnalyticsPage() {
  const [freq,     setFreq]     = useState<AnalyticsFrequencyResponse | null>(null);
  const [hotCold,  setHotCold]  = useState<AnalyticsHotColdResponse | null>(null);
  const [history,  setHistory]  = useState<AnalyticsHistoryResponse | null>(null);
  const [feedback, setFeedback] = useState<FeedbackStats | null>(null);
  const [bilstmPreds, setBilstmPreds] = useState<PredictionRecord[]>([]);
  const [hybridPreds, setHybridPreds] = useState<PredictionRecord[]>([]);
  const [dartsPreds,  setDartsPreds]  = useState<PredictionRecord[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [days,            setDays]            = useState(365);
  const [defaultMarkov,   setDefaultMarkov]   = useState<MarkovMode>("last_digit");
  const [error,           setError]           = useState("");

  // Drill-down state
  const [drill, setDrill] = useState<{ title: string; draws: DrawEntry[]; origin: { x: number; y: number } } | null>(null);

  const openDrill = (e: React.MouseEvent | MouseEvent, title: string, draws: DrawEntry[]) => {
    setDrill({ title, draws, origin: { x: e.clientX + 12, y: e.clientY - 20 } });
  };

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const effectiveDays = days === 0 ? 36500 : days;   // 36500 = ~100 years = "All"
    const historyLimit  = days === 0 ? 1000 : 500;
    const [f, hc, h, fb, bp, hp, dp] = await Promise.allSettled([
      api.getAnalyticsFrequency(effectiveDays),
      api.getAnalyticsHotCold(effectiveDays),
      api.getAnalyticsHistory(historyLimit, effectiveDays),
      api.getFeedbackStats(),
      api.getPredictions("six_digit", 500),
      api.getPredictions("hybrid", 500),
      api.getPredictions("darts", 500),
    ]);
    if (f.status  === "fulfilled") setFreq(f.value);
    if (hc.status === "fulfilled") setHotCold(hc.value);
    if (h.status  === "fulfilled") setHistory(h.value);
    if (fb.status === "fulfilled") setFeedback(fb.value);
    if (bp.status === "fulfilled") setBilstmPreds(bp.value.predictions);
    if (hp.status === "fulfilled") setHybridPreds(hp.value.predictions);
    if (dp.status === "fulfilled") setDartsPreds(dp.value.predictions);

    // Show error only if core analytics failed
    const coreErrors = [f, hc, h].filter(r => r.status === "rejected");
    if (coreErrors.length > 0) {
      const reason = (coreErrors[0] as PromiseRejectedResult).reason;
      setError(reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "Failed to load analytics");
    }
    setLoading(false);
  }, [days]);

  // Load defaults from settings on first mount
  useEffect(() => {
    api.getSettings().then(res => {
      const s = res.settings ?? {};
      if (s.default_analytics_days !== undefined) setDays(Number(s.default_analytics_days));
      if (s.default_markov_mode) setDefaultMarkov(s.default_markov_mode as MarkovMode);
    }).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  // Build date → actual result map from history
  const resultMap = useMemo(() => {
    const map: Record<string, string> = {};
    (history?.draws ?? []).forEach(d => { map[d.draw_date] = d.lottery_result; });
    return map;
  }, [history]);

  // Build per-model accuracy from predictions + history
  const buildModelAccuracy = useCallback((preds: PredictionRecord[], modelType: string, label: string, icon: React.ReactNode, color: string): ModelAccuracy => {
    const events: ModelAccuracy["events"] = [];
    const totals = { total: 0, hit2N: 0, hit3N: 0, hit4N: 0, hit5N: 0, hit6N: 0 };

    preds.forEach(p => {
      const predDate = p.prediction_date ? new Date(p.prediction_date).toISOString().slice(0, 10) : null;
      if (!predDate || !p.predicted_value || p.predicted_value.length < 6) return;

      // Find the actual result for the NEXT draw after this prediction date
      const drawDates = Object.keys(resultMap).sort();
      const nextDraw = drawDates.find(d => d >= predDate);
      if (!nextDraw) return;

      const actual = resultMap[nextDraw];
      const matches = computeMatches(p.predicted_value, actual);
      const hitCount = Object.values(matches).filter(Boolean).length;
      const animal = getAnimalByNumber(parseInt(p.predicted_value.slice(-2), 10));

      totals.total++;
      if (matches["2N"]) totals.hit2N++;
      if (matches["3N"]) totals.hit3N++;
      if (matches["4N"]) totals.hit4N++;
      if (matches["5N"]) totals.hit5N++;
      if (matches["6N"]) totals.hit6N++;

      events.push({ predDate: p.prediction_date, predicted: p.predicted_value, actual, matches, hitCount, animal });
    });

    // Sort events: hits first
    events.sort((a, b) => b.hitCount - a.hitCount);

    return { modelType, label, icon, color, predictions: preds, events, totals };
  }, [resultMap]);

  const bilstmAccuracy = useMemo(() =>
    buildModelAccuracy(bilstmPreds, "six_digit", "BiLSTM Model",
      <Brain className="w-4 h-4 text-blue-600" />, "blue"),
  [bilstmPreds, buildModelAccuracy]);

  const hybridAccuracy = useMemo(() =>
    buildModelAccuracy(hybridPreds, "hybrid", "Hybrid ARIMA+LSTM",
      <Waves className="w-4 h-4 text-violet-600" />, "violet"),
  [hybridPreds, buildModelAccuracy]);

  const dartsAccuracy = useMemo(() =>
    buildModelAccuracy(dartsPreds, "darts", "Darts LightGBM",
      <Trees className="w-4 h-4 text-emerald-600" />, "emerald"),
  [dartsPreds, buildModelAccuracy]);

  const draws = history?.draws ?? [];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <BarChart2 className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Analytics</h1>
            <p className="text-sm text-muted-foreground">Pattern analysis · Hot/cold · Per-model accuracy</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 flex-wrap">
            {([
              [90,  "3 mo"],
              [180, "6 mo"],
              [365, "1 yr"],
              [730, "2 yr"],
              [0,   "All"],
            ] as [number, string][]).map(([d, lbl]) => (
              <button key={d} onClick={() => setDays(d)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-all font-medium ${
                  days === d
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "border-input text-muted-foreground hover:bg-muted"
                }`}>
                {lbl}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
          <RefreshCw className="w-5 h-5 animate-spin" /><span>Loading analytics…</span>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Row 1: frequency + hot/cold */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Digit Frequency</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Click any bar to see all draws containing that digit
                </p>
              </CardHeader>
              <CardContent>
                {freq
                  ? <FrequencyChart data={freq} draws={draws}
                      onDigitClick={(e, d, matching, mode) => openDrill(e,
                        mode === "last" ? `Last digit = ${d} — ${matching.length} draws` : `Digit ${d} in any position — ${matching.length} draws`,
                        matching)} />
                  : <p className="text-xs text-muted-foreground">No data</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Flame className="w-4 h-4 text-red-500" /> Hot &amp;
                  <Snowflake className="w-4 h-4 text-blue-500" /> Cold Last-2 Digits
                </CardTitle>
                <p className="text-xs text-muted-foreground">Click any number to see its draw history</p>
              </CardHeader>
              <CardContent>
                {hotCold
                  ? <HotColdGrid data={hotCold} draws={draws}
                      onNumberClick={(e, num, matching) => {
                        const animal = getAnimalByNumber(parseInt(num, 10));
                        openDrill(e, `Last-2 = ${num}${animal ? ` (${animal.name})` : ""} — ${matching.length} draws`, matching);
                      }} />
                  : <p className="text-xs text-muted-foreground">No data</p>}
              </CardContent>
            </Card>
          </div>

          {/* Row 2: history chart */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">Result History</CardTitle>
                {history && <Badge variant="secondary" className="text-xs">{history.total} draws</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">Full lottery result (left) and last-2-digit animal number (right) over time</p>
            </CardHeader>
            <CardContent>
              {history ? <HistoryChart data={history} /> : <p className="text-xs text-muted-foreground">No data</p>}
            </CardContent>
          </Card>

          {/* Row 3: day patterns — derived from draws */}
          {(() => {
            if (!history?.draws?.length) return null;
            const dayMap: Record<string, number> = {};
            history.draws.forEach(d => { dayMap[d.day] = (dayMap[d.day] ?? 0) + 1; });
            const patterns = Object.entries(dayMap).map(([day, total_draws]) => ({ day, total_draws, avg_result: 0 }));
            if (!patterns.length) return null;
            return (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">Draws per Weekday</CardTitle>
                  <p className="text-xs text-muted-foreground">How many results fall on each day of the week</p>
                </CardHeader>
                <CardContent><DayPatterns patterns={patterns} /></CardContent>
              </Card>
            );
          })()}

          {/* Row 3b: Animal frequency */}
          {history?.draws?.length ? (
            <AnimalFrequencyChart draws={history.draws}
              onAnimalClick={(e, name, matching) => openDrill(e, `${name} — ${matching.length} draws`, matching)} />
          ) : null}

          {/* Row 3c: Markov Chain */}
          {history?.draws?.length ? (
            <MarkovAnalysis
              draws={history.draws}
              predictions={[...bilstmPreds, ...hybridPreds, ...dartsPreds]}
              defaultMode={defaultMarkov}
              onDrillDown={(e, title, matching) => openDrill(e, title, matching)}
            />
          ) : null}

          {/* Row 4: Per-model prediction accuracy */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Target className="w-4 h-4" /> Prediction Accuracy — By Model
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Auto-computed by matching each prediction against the next recorded draw result.
                Click a model to expand hit rates and drill into individual prediction events.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <ModelAccuracyCard model={bilstmAccuracy} />
              <ModelAccuracyCard model={hybridAccuracy} />
              <ModelAccuracyCard model={dartsAccuracy} />
              {feedback && (
                <div className="pt-3 border-t space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Manual feedback summary</p>
                  <FeedbackSummary stats={feedback} />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Drill-down panel */}
      {drill && (
        <DrillPanel title={drill.title} draws={drill.draws} origin={drill.origin} onClose={() => setDrill(null)} />
      )}
    </div>
  );
}

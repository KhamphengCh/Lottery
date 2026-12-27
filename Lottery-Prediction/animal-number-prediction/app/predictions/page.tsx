"use client";

import { useState, useEffect, useCallback, useRef } from "react";

// ── Module-level cache (survives navigation, cleared on hard refresh) ─────────
const _cache: {
  dbStats:      import("@/lib/api").ResultStatsResponse | null;
  bilstmStatus: import("@/lib/api").TrainingStatus      | null;
  hybridStatus: import("@/lib/api").TrainingStatus      | null;
  dartsStatus:  import("@/lib/api").TrainingStatus      | null;
  evaluation:   import("@/lib/api").EvaluationResult    | null;
  improvement:  import("@/lib/api").ImprovementAdvice   | null;
  loadedAt:     number;
} = { dbStats: null, bilstmStatus: null, hybridStatus: null, dartsStatus: null, evaluation: null, improvement: null, loadedAt: 0 };

// Cache TTL: 5 minutes — re-fetch if stale
const CACHE_TTL_MS = 5 * 60 * 1000;
import {
  api,
  GeneratePredictionResponse, SixDigitPrediction,
  PredictionRecord, ResearchResponse,
  ResultStatsResponse, TrainingStatus, EvaluationResult, ImprovementAdvice,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LuckBar, VerdictBadge } from "@/components/luck-comparison";
import { PredictionHistoryCard } from "@/components/prediction-history-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  TrendingUp, RefreshCw, CheckCircle2, Lock, Clock,
  Globe, ExternalLink, ShieldCheck, ShieldAlert, ShieldX,
  ChevronDown, ChevronRight, ClipboardList, History, Zap, Waves, Brain,
  Database, Wrench, FlaskConical, Lightbulb, Target,
  AlertTriangle, XCircle, ArrowRight, BarChart3, Cpu, Trees,
} from "lucide-react";
import { getAnimalByNumber } from "@/lib/animal-data";

// ── Constants ─────────────────────────────────────────────────────────────────
const RESULT_HOUR   = 20;
const RESULT_MINUTE = 30;
const LAO_OFFSET    = 7;

// ── Result gate (8:30 PM Laos time = UTC+7) ───────────────────────────────────
function useResultsAvailable() {
  const [available, setAvailable] = useState(false);
  const [countdown, setCountdown] = useState("");

  useEffect(() => {
    const check = () => {
      const now  = new Date();
      const utc  = now.getTime() + now.getTimezoneOffset() * 60_000;
      const lao  = new Date(utc + LAO_OFFSET * 3_600_000);
      const h    = lao.getHours();
      const m    = lao.getMinutes();
      const open = h > RESULT_HOUR || (h === RESULT_HOUR && m >= RESULT_MINUTE);
      setAvailable(open);
      if (!open) {
        const todayUnlock = new Date(lao);
        todayUnlock.setHours(RESULT_HOUR, RESULT_MINUTE, 0, 0);
        const diffMs = todayUnlock.getTime() - lao.getTime();
        const diffH  = Math.floor(diffMs / 3_600_000);
        const diffM  = Math.floor((diffMs % 3_600_000) / 60_000);
        const diffS  = Math.floor((diffMs % 60_000) / 1_000);
        setCountdown(`${diffH}h ${diffM}m ${diffS}s`);
      }
    };
    check();
    const id = setInterval(check, 1_000);
    return () => clearInterval(id);
  }, []);

  return { available, countdown };
}

// ── Shared remembered amount ──────────────────────────────────────────────────
let _rememberedAmount = 10_000;

// ── Send to Play Log widget ───────────────────────────────────────────────────
function SendToPlayLog({
  numbersPlayed, playType, playDate,
}: { numbersPlayed: string; playType: "animal" | "six_digit"; playDate?: string }) {
  const [editing, setEditing] = useState(false);
  const [amount,  setAmount]  = useState(String(_rememberedAmount));
  const [loading, setLoading] = useState(false);
  const [done,    setDone]    = useState(false);
  const [err,     setErr]     = useState("");

  const save = async (lak: number) => {
    if (!lak || lak <= 0) { setErr("Amount must be > 0"); return; }
    setLoading(true); setErr("");
    try {
      await api.logPlay({ numbers_played: numbersPlayed, play_type: playType, amount_lak: lak, play_date: playDate });
      _rememberedAmount = lak;
      setDone(true); setEditing(false);
    } catch (e: unknown) { setErr(e instanceof Error ? e.message : "Failed to save"); }
    finally { setLoading(false); }
  };

  if (done) return (
    <span className="text-xs text-green-600 font-medium flex items-center gap-1 shrink-0">
      <CheckCircle2 className="w-3 h-3" /> Logged
    </span>
  );
  if (editing) return (
    <div className="flex items-center gap-1 shrink-0">
      <Input autoFocus value={amount}
        onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
        onKeyDown={e => { if (e.key === "Enter") save(Number(amount)); if (e.key === "Escape") setEditing(false); }}
        className="h-6 w-24 text-xs font-mono" placeholder="LAK" />
      <Button size="sm" className="h-6 text-xs px-2" onClick={() => save(Number(amount))} disabled={loading || !amount}>
        {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Save"}
      </Button>
      <button className="text-muted-foreground hover:text-foreground text-xs px-1" onClick={() => setEditing(false)}>✕</button>
      {err && <span className="text-xs text-red-500 ml-1">{err}</span>}
    </div>
  );

  const fmt = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(0)}K` : String(n);
  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1 rounded-r-none border-r-0"
        onClick={() => save(_rememberedAmount)} disabled={loading}
        title={`Save ${_rememberedAmount.toLocaleString()} LAK to Play Log`}>
        {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <><ClipboardList className="w-3 h-3" /> {fmt(_rememberedAmount)} LAK</>}
      </Button>
      <Button size="sm" variant="outline" className="h-6 text-xs px-1.5 rounded-l-none"
        onClick={() => { setAmount(String(_rememberedAmount)); setEditing(true); }} title="Change amount">✎</Button>
      {err && <span className="text-xs text-red-500 ml-1">{err}</span>}
    </div>
  );
}

// ── Bulk "Send All to Play Log" ──────────────────────────────────────────────
function BulkSendToPlayLog({
  bilstmPreds,
  hybridPreds,
}: {
  bilstmPreds?: SixDigitPrediction[];
  hybridPreds?: SixDigitPrediction[];
}) {
  const [step, setStep] = useState<"idle" | "confirm" | "sending" | "done">("idle");
  const [amount, setAmount] = useState(String(_rememberedAmount));
  const [results, setResults] = useState<{ number: string; ok: boolean }[]>([]);
  const [err, setErr] = useState("");

  const allPreds: { number: string; playType: "animal" | "six_digit" }[] = [
    ...(bilstmPreds ?? []).map(p => ({
      number: String(parseInt(p.predicted_number.slice(-2), 10)).padStart(2, "0"),
      playType: "animal" as const,
    })),
    ...(hybridPreds ?? []).map(p => ({
      number: String(parseInt(p.predicted_number.slice(-2), 10)).padStart(2, "0"),
      playType: "animal" as const,
    })),
  ];

  const today = new Date().toISOString().split("T")[0];
  const lak = Number(amount);
  const total = allPreds.length * lak;

  const sendAll = async () => {
    if (!lak || lak <= 0) { setErr("Amount must be > 0"); return; }
    setStep("sending"); setErr(""); setResults([]);
    _rememberedAmount = lak;
    const out: { number: string; ok: boolean }[] = [];
    for (const pred of allPreds) {
      try {
        await api.logPlay({
          numbers_played: pred.number,
          play_type: pred.playType,
          amount_lak: lak,
          play_date: today,
          note: "Bulk from Predictions",
        });
        out.push({ number: pred.number, ok: true });
      } catch {
        out.push({ number: pred.number, ok: false });
      }
    }
    setResults(out);
    setStep("done");
  };

  if (allPreds.length === 0) return null;

  if (step === "done") {
    const passed = results.filter(r => r.ok).length;
    return (
      <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>
          {passed}/{results.length} predictions logged to Play Log
          {passed < results.length && ` (${results.length - passed} failed)`}
        </span>
        <button className="ml-auto text-xs underline text-green-700" onClick={() => { setStep("idle"); setResults([]); }}>
          Reset
        </button>
      </div>
    );
  }

  if (step === "confirm" || step === "sending") {
    return (
      <div className="px-4 py-3 rounded-xl border bg-primary/5 border-primary/20 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-primary" />
          Log all {allPreds.length} predictions to Play Log
        </p>
        <div className="flex items-end gap-3 flex-wrap">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Amount per play (LAK)</label>
            <Input
              value={amount}
              onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
              className="h-8 w-32 font-mono text-sm"
              placeholder="LAK"
              disabled={step === "sending"}
            />
          </div>
          <div className="pb-0.5">
            <p className="text-xs text-muted-foreground">Total spend</p>
            <p className="text-base font-bold">{lak > 0 ? `${total.toLocaleString()} LAK` : "—"}</p>
          </div>
        </div>
        <div className="text-xs text-muted-foreground space-y-0.5">
          {allPreds.map((p, i) => (
            <span key={i} className="inline-block font-mono mr-2">{p.number}</span>
          ))}
        </div>
        {err && <p className="text-xs text-red-500">{err}</p>}
        <div className="flex gap-2">
          <Button size="sm" onClick={sendAll} disabled={step === "sending" || !amount}>
            {step === "sending"
              ? <><RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Logging…</>
              : <><CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Confirm — Log All</>}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setStep("idle")} disabled={step === "sending"}>Cancel</Button>
        </div>
      </div>
    );
  }

  // idle
  return (
    <Button
      variant="outline"
      className="w-full gap-2 border-primary/30 text-primary hover:bg-primary/5"
      onClick={() => setStep("confirm")}
    >
      <ClipboardList className="w-4 h-4" />
      Send All {allPreds.length} Predictions to Play Log
    </Button>
  );
}

// ── Auto-feedback badge (shown on each card when officialResult is known) ─────
function FeedbackBadge({ outcome }: { outcome: "exact" | "nearly" | "failed" }) {
  if (outcome === "exact")   return <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-semibold">✅ Exact</span>;
  if (outcome === "nearly")  return <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">⚠️ Animal Match</span>;
  return                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">❌ Failed</span>;
}

const WEEKDAY_NAMES_PRED = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

// ── Auto-evaluate section (one input → confirm → save to DB + bulk feedback) ──
function AutoEvaluateSection({
  bilstmPreds, bilstmIds, hybridPreds, hybridIds, onDone,
}: {
  bilstmPreds?: SixDigitPrediction[];
  bilstmIds?:   number[];
  hybridPreds?: SixDigitPrediction[];
  hybridIds?:   number[];
  onDone: (result: string) => void;
}) {
  const [result,  setResult]  = useState("");
  const [date,    setDate]    = useState(new Date().toISOString().split("T")[0]);
  const [source,  setSource]  = useState("manual");
  const [step,    setStep]    = useState<"form" | "confirm">("form");
  const [loading, setLoading] = useState(false);
  const [sent,    setSent]    = useState(false);
  const [error,   setError]   = useState("");
  const { available, countdown } = useResultsAvailable();

  const autoOutcome = (pred: string, actual: string): "exact" | "nearly" | "failed" => {
    if (pred === actual)                      return "exact";
    if (pred.slice(-2) === actual.slice(-2))  return "nearly";
    return "failed";
  };

  const confirm = () => {
    if (result.length < 6) { setError("Enter full 6-digit result"); return; }
    setError(""); setStep("confirm");
  };

  const submitAll = async () => {
    setLoading(true); setError("");
    try {
      // Parse date into year/month/date/day fields (same as AddResultForm)
      const d = new Date(date + "T00:00:00");
      await api.addResult({
        year:           d.getFullYear(),
        month:          d.getMonth() + 1,
        date:           d.getDate(),
        day:            WEEKDAY_NAMES_PRED[d.getDay()],
        lottery_result: result.padStart(6, "0"),
        source,
      });

      // Bulk-submit feedback for all predictions
      const allPreds: { id: number; pred: string }[] = [
        ...(bilstmPreds ?? []).map((p, i) => ({ id: bilstmIds?.[i] ?? 0, pred: p.predicted_number })),
        ...(hybridPreds ?? []).map((p, i) => ({ id: hybridIds?.[i]  ?? 0, pred: p.predicted_number })),
      ].filter(p => p.id > 0);

      await Promise.allSettled(
        allPreds.map(p =>
          api.submitFeedback({
            prediction_id: p.id,
            actual_result:  result,
            actual_date:    date,
            feedback_type:  autoOutcome(p.pred, result),
          })
        )
      );
      setSent(true);
      onDone(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save");
      setStep("form");
    } finally {
      setLoading(false);
    }
  };

  if (sent) return (
    <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-sm font-medium">
      <CheckCircle2 className="w-4 h-4 shrink-0" />
      Result saved &amp; feedback recorded for all predictions · Official result: <span className="font-mono font-bold">{result}</span>
    </div>
  );

  if (step === "confirm") return (
    <div className="px-4 py-3 rounded-xl border bg-amber-50 border-amber-200 space-y-3">
      <p className="text-sm font-semibold text-amber-800 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4" /> Confirm before saving
      </p>
      <p className="text-sm text-amber-700">
        <span className="font-medium">{date}</span>
        {" · "}
        <span className="font-mono font-bold text-base">{result.padStart(6,"0")}</span>
        {" · "}
        <span>{source}</span>
      </p>
      <p className="text-xs text-amber-600">Verify with the official source before saving. This will also auto-evaluate all open predictions.</p>
      <div className="flex gap-2">
        <Button onClick={submitAll} disabled={loading} size="sm" className="bg-green-600 hover:bg-green-700 text-white">
          {loading ? <><RefreshCw className="w-3.5 h-3.5 mr-1 animate-spin" /> Saving…</> : <><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Confirm &amp; Save</>}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setStep("form")} disabled={loading}>Back</Button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );

  return (
    <div className="px-4 py-3 rounded-xl border bg-muted/30 space-y-3">
      <p className="text-sm font-semibold flex items-center gap-2">
        <Target className="w-4 h-4 text-primary" /> Enter official result — saves to DB &amp; evaluates all predictions
      </p>
      {!available ? (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted text-muted-foreground text-xs">
          <Lock className="w-3 h-3 shrink-0" />
          <span>Results available at <strong>8:30 PM Laos time</strong>. Unlocks in <strong className="text-foreground tabular-nums">{countdown}</strong></span>
          <Clock className="w-3 h-3 shrink-0 ml-auto" />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[140px]">
            <label className="text-xs text-muted-foreground mb-1 block">Official result (6 digits)</label>
            <Input
              value={result}
              onChange={e => setResult(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="e.g. 234567"
              className="h-9 font-mono text-base tracking-widest"
              maxLength={6}
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Date</label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-9 text-xs w-36" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Source</label>
            <select value={source} onChange={e => setSource(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs">
              <option value="manual">Manual (confirmed)</option>
              <option value="official">Official website</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </div>
          <Button onClick={confirm} disabled={result.length < 6} className="h-9 px-5 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 mr-2" /> Review &amp; Save
          </Button>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Saves result to database · Exact match → ✅ · Last 2 digits match → ⚠️ Animal Match · No match → ❌ Failed
      </p>
    </div>
  );
}

// ── Combined prediction card ──────────────────────────────────────────────────
function CombinedCard({ pred, savedId, officialResult }: { pred: SixDigitPrediction; savedId?: number; officialResult?: string }) {
  const lastTwo    = parseInt(pred.predicted_number.slice(-2), 10);
  const animalData = getAnimalByNumber(lastTwo);
  const [imgErr, setImgErr] = useState(false);
  const prefix = pred.predicted_number.slice(0, 4);
  const suffix = pred.predicted_number.slice(4);
  const today  = new Date().toISOString().split("T")[0];

  const autoOutcome = officialResult && officialResult.length === 6
    ? (pred.predicted_number === officialResult ? "exact"
      : pred.predicted_number.slice(-2) === officialResult.slice(-2) ? "nearly"
      : "failed") as "exact" | "nearly" | "failed"
    : null;

  return (
    <Card className="overflow-hidden">
      <CardContent className="pt-4">
        <div className="flex items-start gap-4">
          <div className="flex flex-col items-center shrink-0">
            <div className="w-24 h-24 rounded-xl bg-muted overflow-hidden flex items-center justify-center">
              {animalData && !imgErr ? (
                <img src={`/animals/${animalData.id}.png`} alt={animalData.name}
                  className="w-full h-full object-cover" onError={() => setImgErr(true)} />
              ) : (
                <span className="text-4xl">{animalData?.emoji ?? "🎲"}</span>
              )}
            </div>
            <span className="text-[10px] text-muted-foreground mt-1">#{pred.rank}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-mono font-bold text-3xl tracking-[0.22em] leading-none">
              <span className="text-foreground">{prefix}</span>
              <span className="text-primary bg-primary/10 rounded px-0.5">{suffix}</span>
            </p>
            {animalData && (
              <>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="font-semibold text-base">{animalData.name}</span>
                  <span className="text-muted-foreground text-sm" style={{ fontFamily: "Phetsarath OT, Noto Sans Lao, sans-serif" }}>
                    {animalData.laoName}
                  </span>
                </div>
                <div className="flex gap-1 mt-1.5 flex-wrap">
                  {animalData.numbers.map(n => (
                    <span key={n} className={`text-xs font-mono px-1.5 py-0.5 rounded ${n === lastTwo ? "bg-primary text-primary-foreground font-bold" : "bg-muted text-muted-foreground"}`}>
                      {String(n).padStart(2, "0")}
                    </span>
                  ))}
                </div>
              </>
            )}
            <div className="mt-3 flex items-center gap-3 flex-wrap">
              <SendToPlayLog numbersPlayed={String(lastTwo).padStart(2, "0")} playType="animal" playDate={today} />
              {autoOutcome && <FeedbackBadge outcome={autoOutcome} />}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Match badge helpers ───────────────────────────────────────────────────────
function MatchBadge({ label, hit }: { label: string; hit: boolean }) {
  return hit
    ? <span className="inline-flex items-center justify-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-100 text-green-700 border border-green-300">{label} ✓</span>
    : <span className="inline-flex items-center justify-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-400 border border-red-200">{label} ✗</span>;
}

function MatchRow({ pred, actual }: { pred: string; actual: string }) {
  const p = pred.padStart(6, "0");
  const a = actual.padStart(6, "0");
  const hits = {
    "2N": p.slice(-2) === a.slice(-2),
    "3N": p.slice(-3) === a.slice(-3),
    "4N": p.slice(-4) === a.slice(-4),
    "5N": p.slice(-5) === a.slice(-5),
    "6N": p === a,
  };
  return (
    <div className="flex items-center gap-1 flex-wrap mt-1">
      <span className="text-[10px] text-muted-foreground mr-0.5">vs</span>
      <span className="font-mono text-[11px] font-semibold text-amber-700 mr-1">{a}</span>
      {(Object.entries(hits) as [string, boolean][]).map(([label, hit]) => (
        <MatchBadge key={label} label={label} hit={hit} />
      ))}
    </div>
  );
}

// ── Prediction History ────────────────────────────────────────────────────────
function PredictionHistory() {
  const [data,        setData]        = useState<PredictionRecord[]>([]);
  // date string (en-CA) → actual lottery_result
  const [resultMap,   setResultMap]   = useState<Record<string, string>>({});
  const [loading,     setLoading]     = useState(false);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [filterDate,  setFilterDate]  = useState("");
  const [limit,       setLimit]       = useState(100);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r1, r2, r3, r4] = await Promise.allSettled([
        api.getPredictions("six_digit", limit),
        api.getPredictions("hybrid",    limit),
        api.getResults(5000),
        api.getPredictions("darts",     limit),
      ]);

      // Merge predictions
      const preds = [
        ...(r1.status === "fulfilled" ? r1.value.predictions : []),
        ...(r2.status === "fulfilled" ? r2.value.predictions : []),
        ...(r4.status === "fulfilled" ? r4.value.predictions : []),
      ].sort((a, b) => new Date(b.prediction_date ?? 0).getTime() - new Date(a.prediction_date ?? 0).getTime());
      setData(preds);

      // Build date → result map from actual draw history
      if (r3.status === "fulfilled") {
        const map: Record<string, string> = {};
        r3.value.results.forEach(r => {
          const key = r.year + "-"
            + String(r.month).padStart(2, "0") + "-"
            + String(r.date).padStart(2, "0");
          map[key] = r.lottery_result;
        });
        setResultMap(map);
      }
    } catch (e: unknown) { alert(e instanceof Error ? e.message : "Error"); }
    finally { setLoading(false); }
  }, [limit]);

  useEffect(() => { load(); }, [load]);

  const grouped: Record<string, PredictionRecord[]> = {};
  data.forEach(p => {
    const d = p.prediction_date ? new Date(p.prediction_date).toLocaleDateString("en-CA") : "unknown";
    if (!grouped[d]) grouped[d] = [];
    grouped[d].push(p);
  });

  const dates = Object.keys(grouped)
    .sort((a, b) => b.localeCompare(a))
    .filter(d => !filterDate || d === filterDate);

  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", year: "numeric", month: "short", day: "numeric" }); }
    catch { return iso; }
  };

  // Count how many predictions hit at least 2N on a given date
  const hitCount = (preds: PredictionRecord[], actual: string) =>
    preds.filter(p => p.predicted_value?.length >= 2 && p.predicted_value.slice(-2) === actual.slice(-2)).length;

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Label className="text-xs whitespace-nowrap">Jump to date</Label>
          <Input type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} className="h-8 w-40 text-xs" />
          {filterDate && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setFilterDate("")}>Clear</Button>}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <select value={limit} onChange={e => setLimit(Number(e.target.value))} className="h-8 border rounded px-2 text-xs bg-background">
            <option value={50}>Last 50</option>
            <option value={100}>Last 100</option>
            <option value={200}>Last 200</option>
          </select>
          <Button size="sm" variant="outline" onClick={load} disabled={loading} className="h-8 text-xs">
            <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {data.length} predictions across {Object.keys(grouped).length} days ·
        Predictions are auto-compared against the recorded result for that date.
        <span className="ml-1 text-amber-600 font-medium">Add the result first in the Results page if the date shows no comparison.</span>
      </p>

      {dates.length === 0 && (
        <p className="text-sm text-muted-foreground py-8 text-center">
          {loading ? "Loading…" : filterDate ? "No predictions on this date" : "No predictions found"}
        </p>
      )}

      {dates.map(date => {
        const preds  = grouped[date];
        const actual = resultMap[date];
        return (
          <PredictionHistoryCard
            key={date}
            date={date}
            predictions={preds.map((p, i) => ({
              id:              p.id,
              rank:            i + 1,
              predictedNumber: p.predicted_value ?? "",
              predictionType:  p.prediction_type,
              confidence:      undefined,
            }))}
            actualResult={actual}
          />
        );
      })}
    </div>
  );
}

// ── Community Intelligence panel ──────────────────────────────────────────────
function TrustBadge({ trust }: { trust: "high" | "medium" | "low" }) {
  if (trust === "high")   return <ShieldCheck  className="w-4 h-4 text-green-600" />;
  if (trust === "medium") return <ShieldAlert  className="w-4 h-4 text-yellow-500" />;
  return                         <ShieldX      className="w-4 h-4 text-red-500" />;
}

function CommunityPanel() {
  const [data,    setData]    = useState<ResearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [date,    setDate]    = useState(new Date().toISOString().split("T")[0]);

  const search = async () => {
    setLoading(true);
    try { setData(await api.searchResults(date)); }
    catch (e: unknown) { alert(e instanceof Error ? e.message : "Error"); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <Globe className="w-4 h-4 text-muted-foreground" />
        <p className="text-sm text-muted-foreground flex-1">Search official sources and community channels for today's result</p>
        <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-8 w-40 text-xs" />
        <Button size="sm" onClick={search} disabled={loading} className="h-8 text-xs">
          {loading ? <RefreshCw className="w-3 h-3 animate-spin mr-1" /> : <Globe className="w-3 h-3 mr-1" />} Search
        </Button>
      </div>
      {data && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {data.results.length} results · Provider: {data.provider} · {new Date(data.searched_at).toLocaleTimeString()}
          </p>
          {data.warning && (
            <div className="p-2 bg-yellow-50 border border-yellow-200 rounded text-xs text-yellow-800">⚠ {data.warning}</div>
          )}
          {data.results.length === 0 && (
            <p className="text-sm text-muted-foreground py-4 text-center">No results found. Try a different date or check your research settings.</p>
          )}
          {data.results.map((r, i) => (
            <div key={i} className="p-3 border rounded-lg space-y-1">
              <div className="flex items-start gap-2">
                <TrustBadge trust={r.trust} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{r.title}</p>
                  <p className="text-xs text-muted-foreground">{r.snippet}</p>
                </div>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground">
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="flex gap-2">
                <Badge variant="secondary" className="text-[10px]">{r.source}</Badge>
                <Badge variant={r.trust === "high" ? "default" : "outline"} className="text-[10px]">{r.trust} trust</Badge>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Model column header ───────────────────────────────────────────────────────
function ModelHeader({ icon, label, sublabel, color, count }: {
  icon: React.ReactNode; label: string; sublabel: string; color: string; count?: number;
}) {
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${color} mb-3`}>
      {icon}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{sublabel}</p>
      </div>
      {count !== undefined && (
        <span className="text-xs font-mono bg-background/60 px-1.5 py-0.5 rounded">
          {count} pred{count !== 1 ? "s" : ""}
        </span>
      )}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Pipeline stage helpers
// ═════════════════════════════════════════════════════════════════════════════

type StageStatus = "ok" | "warn" | "error" | "loading" | "idle";

// Stage colors — matching the pipeline diagram palette
const STAGE_PALETTE = [
  { bg: "bg-amber-50",  border: "border-amber-200",  badge: "bg-amber-100 text-amber-800 border-amber-300",  dot: "bg-amber-500"  }, // 1
  { bg: "bg-cyan-50",   border: "border-cyan-200",   badge: "bg-cyan-100 text-cyan-800 border-cyan-300",     dot: "bg-cyan-500"   }, // 2
  { bg: "bg-teal-50",   border: "border-teal-200",   badge: "bg-teal-100 text-teal-800 border-teal-300",     dot: "bg-teal-500"   }, // 3
  { bg: "bg-green-50",  border: "border-green-200",  badge: "bg-green-100 text-green-800 border-green-300",  dot: "bg-green-500"  }, // 4
  { bg: "bg-purple-50", border: "border-purple-200", badge: "bg-purple-100 text-purple-800 border-purple-300", dot: "bg-purple-500" }, // 5
  { bg: "bg-orange-50", border: "border-orange-200", badge: "bg-orange-100 text-orange-800 border-orange-300", dot: "bg-orange-500" }, // 6
  { bg: "bg-pink-50",   border: "border-pink-200",   badge: "bg-pink-100 text-pink-800 border-pink-300",     dot: "bg-pink-500"   }, // 7
];

function StatusIcon({ status, size = "sm" }: { status: StageStatus; size?: "sm" | "md" }) {
  const cls = size === "md" ? "w-5 h-5" : "w-4 h-4";
  if (status === "ok")      return <CheckCircle2 className={`${cls} text-green-500 shrink-0`} />;
  if (status === "warn")    return <AlertTriangle className={`${cls} text-amber-500 shrink-0`} />;
  if (status === "error")   return <XCircle      className={`${cls} text-red-500 shrink-0`} />;
  if (status === "loading") return <RefreshCw    className={`${cls} text-blue-400 animate-spin shrink-0`} />;
  return <div className={`${size === "md" ? "w-5 h-5" : "w-4 h-4"} rounded-full border-2 border-muted-foreground/30 shrink-0`} />;
}

// Collapsible pipeline stage card
function StageCard({ n, title, icon, status, summary, children, defaultOpen = false }: {
  n: number; title: string; icon: React.ReactNode; status: StageStatus;
  summary?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const p = STAGE_PALETTE[n - 1];

  return (
    <div className={`rounded-xl border ${p.border} overflow-hidden`}>
      {/* Header row */}
      <button
        onClick={() => setOpen(!open)}
        className={`w-full flex items-center gap-3 px-4 py-3 ${p.bg} hover:brightness-95 transition-all text-left`}
      >
        {/* Number badge */}
        <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border text-xs font-bold shrink-0 ${p.badge}`}>
          {n}
        </span>
        {/* Icon */}
        <span className="shrink-0 text-muted-foreground">{icon}</span>
        {/* Title */}
        <span className="font-semibold text-sm flex-1">{title}</span>
        {/* Summary (collapsed view) */}
        {!open && summary && <span className="text-xs text-muted-foreground hidden sm:block">{summary}</span>}
        {/* Status + chevron */}
        <StatusIcon status={status} />
        {open
          ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
      </button>

      {/* Body */}
      {open && (
        <div className="px-4 pb-4 pt-3 bg-background">
          {children}
        </div>
      )}
    </div>
  );
}

// Mini pipeline progress bar — each stage is clickable
const MINI_BAR_META = [
  { label: "Data\nCollect",  href: "/results",      title: "Results — import & manage lottery data" },
  { label: "Data\nPrep",     href: "/analytics",    title: "Analytics — digit frequency & patterns" },
  { label: "Model\nSelect",  href: "/predictions",  title: "Predictions — choose model (this page)" },
  { label: "Model\nTrain",   href: "/training",     title: "Training — train a model" },
  { label: "Evaluate",       href: "/training",     title: "Training — backtest evaluation section" },
  { label: "Improve",        href: "/monitoring",   title: "Monitoring — drift & health score" },
  { label: "Predict",        href: "/predictions",  title: "Predictions — generate today's numbers" },
];

function PipelineMiniBar({ stages }: { stages: { label: string; status: StageStatus }[] }) {
  return (
    <div className="flex items-center gap-0 w-full overflow-x-auto pb-1">
      {stages.map((s, i) => {
        const p    = STAGE_PALETTE[i];
        const meta = MINI_BAR_META[i];
        return (
          <div key={i} className="flex items-center shrink-0">
            <a
              href={meta.href}
              title={meta.title}
              className={`flex flex-col items-center gap-1 px-2 py-1.5 rounded-lg border ${p.border} ${p.bg} min-w-[60px]
                cursor-pointer transition-all duration-150 hover:scale-110 hover:shadow-md hover:brightness-95
                focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1`}
            >
              <span className={`inline-flex w-5 h-5 rounded items-center justify-center text-[10px] font-bold ${p.badge}`}>{i + 1}</span>
              <StatusIcon status={s.status} size="sm" />
              <span className="text-[9px] text-center text-muted-foreground leading-tight whitespace-pre-line">{meta.label}</span>
            </a>
            {i < stages.length - 1 && (
              <ArrowRight className="w-3 h-3 text-muted-foreground/40 mx-0.5 shrink-0" />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// Main page
// ═════════════════════════════════════════════════════════════════════════════

type ModelChoice = "both" | "bilstm" | "hybrid" | "darts";

export default function PredictionsPage() {
  // ── Prediction form state — defaults loaded from settings ─────────────────
  const [count,        setCount]        = useState(5);
  const [variation,    setVariation]    = useState(0.1);

  const [modelChoice,  setModelChoice]  = useState<ModelChoice>("hybrid");

  // Load defaults from settings on mount
  useEffect(() => {
    api.getSettings().then(res => {
      const s = res.settings ?? {};
      if (s.default_variation)   setVariation(Number(s.default_variation));
      if (s.default_pred_count)  setCount(Number(s.default_pred_count));
      if (s.default_model)       setModelChoice(s.default_model as ModelChoice);
    }).catch(() => {});
  }, []);
  const [loading,      setLoading]      = useState(false);
  const [bilstmResult, setBilstmResult] = useState<GeneratePredictionResponse | null>(null);
  const [hybridResult, setHybridResult] = useState<GeneratePredictionResponse | null>(null);
  const [dartsResult,  setDartsResult]  = useState<GeneratePredictionResponse | null>(null);
  const [dartsError,   setDartsError]   = useState("");
  const [bilstmError,  setBilstmError]  = useState("");
  const [hybridError,  setHybridError]  = useState("");
  const [tab,          setTab]          = useState("pipeline");
  const [officialResult, setOfficialResult] = useState("");

  // ── Pipeline data ─────────────────────────────────────────────────────────
  const [pipeLoading,  setPipeLoading]  = useState(true);
  const [dbStats,      setDbStats]      = useState<ResultStatsResponse | null>(null);
  const [bilstmStatus, setBilstmStatus] = useState<TrainingStatus | null>(null);
  const [hybridStatus, setHybridStatus] = useState<TrainingStatus | null>(null);
  const [dartsStatus,  setDartsStatus]  = useState<TrainingStatus | null>(null);
  const [evaluation,   setEvaluation]   = useState<EvaluationResult | null>(null);
  const [improvement,  setImprovement]  = useState<ImprovementAdvice | null>(null);

  const loadPipelineData = useCallback(async (force = false) => {
    // Serve from cache if fresh enough
    const cacheAge = Date.now() - _cache.loadedAt;
    if (!force && cacheAge < CACHE_TTL_MS && _cache.dbStats) {
      setDbStats(_cache.dbStats);
      setBilstmStatus(_cache.bilstmStatus);
      setHybridStatus(_cache.hybridStatus);
      setDartsStatus(_cache.dartsStatus);
      setEvaluation(_cache.evaluation);
      setImprovement(_cache.improvement);
      setPipeLoading(false);
      return;
    }

    setPipeLoading(true);
    const [stats, modelInfo, evalR, impR] = await Promise.allSettled([
      api.getResultStats(3650),
      api.getModelInfo(),
      api.evaluateModel(),
      api.getImprovementAdvice(),
    ]);
    if (stats.status     === "fulfilled") { setDbStats(stats.value);          _cache.dbStats     = stats.value; }
    if (modelInfo.status === "fulfilled") {
      setBilstmStatus(modelInfo.value.six_digit);    _cache.bilstmStatus = modelInfo.value.six_digit;
      setHybridStatus(modelInfo.value.hybrid ?? null); _cache.hybridStatus = modelInfo.value.hybrid ?? null;
      setDartsStatus(modelInfo.value.darts ?? null);   _cache.dartsStatus  = modelInfo.value.darts ?? null;
    }
    if (evalR.status     === "fulfilled") { setEvaluation(evalR.value);       _cache.evaluation  = evalR.value; }
    if (impR.status      === "fulfilled") { setImprovement(impR.value);       _cache.improvement = impR.value; }
    _cache.loadedAt = Date.now();
    setPipeLoading(false);
  }, []);

  useEffect(() => { loadPipelineData(); }, [loadPipelineData]);

  // ── Derived stage statuses ────────────────────────────────────────────────
  const s1: StageStatus = pipeLoading ? "loading" : !dbStats ? "error" : dbStats.total_results < 50 ? "warn" : "ok";
  const s2: StageStatus = s1 === "ok" ? "ok" : s1 === "loading" ? "loading" : "warn";
  const s3: StageStatus = "ok"; // model is set via Settings
  // s4: check only the model(s) selected in settings
  const s4: StageStatus = pipeLoading ? "loading"
    : modelChoice === "darts"
      ? (dartsStatus?.is_trained ? "ok" : "error")
    : modelChoice === "bilstm"
      ? (bilstmStatus?.is_trained ? "ok" : "error")
    : modelChoice === "hybrid"
      ? (hybridStatus?.is_trained ? "ok" : bilstmStatus?.is_trained ? "warn" : "error")
    : /* both */
      (!bilstmStatus?.is_trained && !hybridStatus?.is_trained) ? "error"
      : (bilstmStatus?.is_trained && hybridStatus?.is_trained) ? "ok"
      : "warn";
  // Stage 5 — Evaluate: idle if no evaluation data or 0 samples (no draws to test yet)
  const s5: StageStatus = pipeLoading ? "loading"
    : !evaluation || evaluation.samples === 0 ? "idle"
    : evaluation.animal.verdict === "below_luck" ? "warn"
    : "ok";   // the same as luck is the normal result for a random draw

  // Stage 6 — Improve: idle if no feedback submitted yet (not an error — user just hasn't rated yet)
  const s6: StageStatus = pipeLoading ? "loading"
    : !improvement || improvement.total_feedback === 0 ? "idle"
    : improvement.improvement_score >= 60 ? "ok"
    : improvement.improvement_score >= 30 ? "warn"
    : "error";

  // Stage 7 — Predict: ok once predictions generated this session, warn if ready-to-generate, idle otherwise
  const s7: StageStatus = (bilstmResult || hybridResult || dartsResult) ? "ok"
    : s4 === "ok" || s4 === "warn" ? "warn"
    : "idle";

  const stageStatuses = [s1, s2, s3, s4, s5, s6, s7];

  // ── Generate predictions ──────────────────────────────────────────────────
  const generate = async () => {
    setLoading(true);
    setBilstmResult(null); setHybridResult(null); setDartsResult(null);
    setBilstmError("");    setHybridError("");    setDartsError("");
    setOfficialResult("");

    const calls: Promise<GeneratePredictionResponse>[] = [];
    if (modelChoice === "both" || modelChoice === "bilstm")
      calls.push(api.generatePredictions({ model_type: "six_digit", count, variation, save_to_db: true }));
    if (modelChoice === "both" || modelChoice === "hybrid")
      calls.push(api.generatePredictions({ model_type: "hybrid",    count, variation, save_to_db: true }));

    if (modelChoice === "darts")
      calls.push(api.generatePredictions({ model_type: "darts",     count, variation, save_to_db: true }));

    if (modelChoice === "darts") {
      const [r] = await Promise.allSettled(calls);
      if (r.status === "fulfilled") setDartsResult(r.value);
      else setDartsError((r.reason as Error)?.message ?? "Darts not trained");
    } else if (modelChoice === "both") {
      const [bilstm, hybrid] = await Promise.allSettled(calls);
      if (bilstm.status === "fulfilled") setBilstmResult(bilstm.value);
      else setBilstmError((bilstm.reason as Error)?.message ?? "BiLSTM failed");
      if (hybrid.status === "fulfilled") setHybridResult(hybrid.value);
      else setHybridError((hybrid.reason as Error)?.message ?? "Hybrid not trained");
    } else if (modelChoice === "bilstm") {
      const [r] = await Promise.allSettled(calls);
      if (r.status === "fulfilled") setBilstmResult(r.value);
      else setBilstmError((r.reason as Error)?.message ?? "BiLSTM failed");
    } else {
      const [r] = await Promise.allSettled(calls);
      if (r.status === "fulfilled") setHybridResult(r.value);
      else setHybridError((r.reason as Error)?.message ?? "Hybrid not trained");
    }

    setLoading(false);
  };

  const hasAnyResult = bilstmResult || hybridResult || dartsResult;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      {/* Page header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <TrendingUp className="w-6 h-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Predictions</h1>
            <p className="text-sm text-muted-foreground">Follow the 7-stage ML pipeline to generate informed predictions</p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => loadPipelineData(true)} disabled={pipeLoading} className="h-8 text-xs">
          <RefreshCw className={`w-3 h-3 mr-1 ${pipeLoading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="pipeline" className="gap-1.5">
            <Zap className="w-3.5 h-3.5" /> Pipeline
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="w-3.5 h-3.5" /> History
          </TabsTrigger>
          <TabsTrigger value="research" className="gap-1.5">
            <Globe className="w-3.5 h-3.5" /> Research
          </TabsTrigger>
        </TabsList>

        {/* ── Pipeline tab ──────────────────────────────────────────────────── */}
        <TabsContent value="pipeline" className="space-y-3 mt-4">

          {/* Mini progress bar */}
          <PipelineMiniBar stages={stageStatuses.map(status => ({ label: "", status }))} />

          {/* ── Stage 1 — Data Collection ─────────────────────────────────── */}
          <StageCard n={1} title="Data Collection" icon={<Database className="w-4 h-4" />} status={s1}
            summary={dbStats ? `${dbStats.total_results.toLocaleString()} records` : "—"}
            defaultOpen={s1 !== "ok"}>
            <div className="space-y-3">
              {dbStats ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Total Draws",    value: dbStats.total_results.toLocaleString() },
                    { label: "Years Covered",  value: String(dbStats.years_covered) },
                    { label: "Earliest Draw",  value: dbStats.earliest_date ?? "—" },
                    { label: "Latest Draw",    value: dbStats.latest_date   ?? "—" },
                  ].map(({ label, value }) => (
                    <div key={label} className="p-3 rounded-lg bg-muted/40 border">
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
                      <p className="text-sm font-semibold mt-0.5 font-mono">{value}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{pipeLoading ? "Loading data stats…" : "Could not load database stats."}</p>
              )}
              {dbStats && dbStats.total_results < 50 && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Only {dbStats.total_results} records found. Import more data from the Results page for better predictions.</span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Historical lottery draw data is stored in PostgreSQL. Each draw (MWF) is a 6-digit result.
                Go to <strong>Results</strong> to import CSV data or fetch the latest draw.
              </p>
            </div>
          </StageCard>

          {/* ── Stage 2 — Data Preparation ────────────────────────────────── */}
          <StageCard n={2} title="Data Preparation" icon={<Wrench className="w-4 h-4" />} status={s2}
            summary={dbStats ? `${dbStats.years_covered}yr window · MWF schedule` : "—"}
            defaultOpen={false}>
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: "Schedule",       value: "Mon / Wed / Fri", sub: "~13 draws/month" },
                  { label: "Feature Window", value: "7 draws",         sub: "BiLSTM look-back" },
                  { label: "Normalization",  value: "MinMax scaler",   sub: "Digit-by-digit 0–9" },
                ].map(({ label, value, sub }) => (
                  <div key={label} className="p-3 rounded-lg bg-muted/40 border">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
                    <p className="text-sm font-semibold mt-0.5">{value}</p>
                    <p className="text-[10px] text-muted-foreground">{sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Data is cleaned, deduplicated, and split into sliding windows of 7 consecutive draws.
                Each 6-digit number is decomposed digit-by-digit and scaled to [0, 1].
                The train/validation split uses 80 / 20 chronological ordering.
              </p>
            </div>
          </StageCard>

          {/* ── Stage 3 — Model Selection (set in Settings) ───────────────── */}
          <StageCard n={3} title="Model Selection" icon={<Cpu className="w-4 h-4" />} status={s3}
            summary={modelChoice === "both" ? "BiLSTM + Hybrid" : modelChoice === "darts" ? "Darts only" : modelChoice === "bilstm" ? "BiLSTM only" : "Hybrid only"}
            defaultOpen={false}>
            <div className="space-y-3">
              {/* Active model badge */}
              <div className="flex items-center gap-3 p-3 rounded-xl border bg-muted/20">
                {modelChoice === "darts"
                  ? <Trees className="w-5 h-5 text-emerald-600 shrink-0" />
                  : modelChoice === "hybrid"
                  ? <Waves className="w-5 h-5 text-violet-600 shrink-0" />
                  : modelChoice === "bilstm"
                    ? <Brain className="w-5 h-5 text-blue-600 shrink-0" />
                    : <><Brain className="w-4 h-4 text-blue-500" /><Waves className="w-4 h-4 text-violet-500" /></>}
                <div className="flex-1">
                  <p className="text-sm font-semibold">
                    {modelChoice === "both" ? "Both Models (BiLSTM + Hybrid)"
                    : modelChoice === "darts" ? "Darts LightGBM"
                    : modelChoice === "bilstm" ? "BiLSTM"
                    : "Hybrid ARIMA+LSTM"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {modelChoice === "darts"
                      ? "Probability for each digit, from the last 5 draws"
                      : modelChoice === "hybrid"
                      ? "ARIMA frequency trends + LSTM residual corrections"
                      : modelChoice === "bilstm"
                        ? "4-layer bidirectional LSTM, 7-draw window"
                        : "Both models generated side-by-side for comparison"}
                  </p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              </div>

              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                Model selection is configured in{" "}
                <a href="/settings" className="text-primary underline font-medium">Settings → Prediction Defaults</a>.
                Stages 4–7 follow this selection.
              </p>
            </div>
          </StageCard>

          {/* ── Stage 4 — Model Training ──────────────────────────────────── */}
          <StageCard n={4} title="Model Training" icon={<BarChart3 className="w-4 h-4" />} status={s4}
            summary={
              modelChoice === "darts"
                ? (dartsStatus?.is_trained ? "Darts ready" : "Darts not trained")
              : modelChoice === "hybrid"
                ? (hybridStatus?.is_trained ? "Hybrid ready" : bilstmStatus?.is_trained ? "BiLSTM ready (Hybrid not trained)" : "Not trained")
              : modelChoice === "bilstm"
                ? (bilstmStatus?.is_trained ? "BiLSTM ready" : "Not trained")
              : bilstmStatus?.is_trained && hybridStatus?.is_trained ? "Both models ready"
              : bilstmStatus?.is_trained ? "BiLSTM ready · Hybrid not trained"
              : "Not trained"
            }
            defaultOpen={s4 !== "ok"}>
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* BiLSTM status */}
                <div className="p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-center gap-2 mb-2">
                    <Brain className="w-4 h-4 text-blue-500" />
                    <span className="font-semibold text-sm">BiLSTM</span>
                    {pipeLoading
                      ? <Badge variant="secondary" className="text-[10px] ml-auto">…</Badge>
                      : bilstmStatus?.is_trained
                        ? <Badge className="text-[10px] ml-auto bg-green-500">Ready</Badge>
                        : bilstmStatus?.is_training
                          ? <Badge className="text-[10px] ml-auto bg-blue-500">Training…</Badge>
                          : <Badge variant="destructive" className="text-[10px] ml-auto">Not trained</Badge>}
                  </div>
                  {bilstmStatus?.finished_at && (
                    <p className="text-xs text-muted-foreground">
                      Last trained: {new Date(bilstmStatus.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  )}
                  {bilstmStatus?.is_training && (
                    <div className="mt-2">
                      <div className="flex justify-between text-xs mb-1">
                        <span>Epoch {bilstmStatus.current_epoch}/{bilstmStatus.total_epochs}</span>
                        <span>{bilstmStatus.progress_pct.toFixed(0)}%</span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${bilstmStatus.progress_pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Hybrid status */}
                <div className="p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-center gap-2 mb-2">
                    <Waves className="w-4 h-4 text-violet-500" />
                    <span className="font-semibold text-sm">Hybrid ARIMA+LSTM</span>
                    {pipeLoading
                      ? <Badge variant="secondary" className="text-[10px] ml-auto">…</Badge>
                      : hybridStatus?.is_trained
                        ? <Badge className="text-[10px] ml-auto bg-green-500">Ready</Badge>
                        : hybridStatus?.is_training
                          ? <Badge className="text-[10px] ml-auto bg-violet-500">Training…</Badge>
                          : <Badge variant="secondary" className="text-[10px] ml-auto">Not trained</Badge>}
                  </div>
                  {hybridStatus?.finished_at && (
                    <p className="text-xs text-muted-foreground">
                      Last trained: {new Date(hybridStatus.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  )}
                  {!hybridStatus?.is_trained && !hybridStatus?.is_training && (
                    <p className="text-xs text-muted-foreground mt-1">Optional — train from the Training page.</p>
                  )}
                </div>

                {/* Darts status */}
                <div className="p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-center gap-2 mb-2">
                    <Trees className="w-4 h-4 text-emerald-600" />
                    <span className="font-semibold text-sm">Darts</span>
                    {pipeLoading
                      ? <Badge variant="secondary" className="text-[10px] ml-auto">…</Badge>
                      : dartsStatus?.is_trained
                        ? <Badge className="text-[10px] ml-auto bg-green-500">Ready</Badge>
                        : <Badge variant="secondary" className="text-[10px] ml-auto">Not trained</Badge>}
                  </div>
                  {!dartsStatus?.is_trained && (
                    <p className="text-xs text-muted-foreground mt-1">Trains in seconds on the Training page.</p>
                  )}
                </div>
              </div>

              {s4 !== "ok" && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    At least one selected model is not trained.{" "}
                    <a href="/training" className="underline font-semibold">Go to Training →</a>
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Models are trained on historical draw data using a 7-draw sliding window. Training takes 5–10 min
                (300 epochs). Once trained, model weights are persisted in <code className="bg-muted px-1 rounded">models/</code> and
                auto-loaded on restart — no retraining needed unless you want to improve.
              </p>
            </div>
          </StageCard>

          {/* ── Stage 5 — Model Evaluation ────────────────────────────────── */}
          <StageCard n={5} title="Model Evaluation" icon={<FlaskConical className="w-4 h-4" />} status={s5}
            summary={
              evaluation
                ? `BiLSTM animal: ${evaluation.animal_acc_pct.toFixed(1)}% · luck: ${evaluation.animal.luck_pct.toFixed(1)}%`
                : "Run evaluation to see metrics"
            }
            defaultOpen={s5 === "warn"}>
            <div className="space-y-3">
              {evaluation ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: "Animal Accuracy", value: `${evaluation.animal_acc_pct.toFixed(1)}%`, color: "text-foreground", sub: `luck gives ${evaluation.animal.luck_pct.toFixed(1)}%` },
                      { label: "Exact Match",      value: `${evaluation.exact_acc_pct.toFixed(2)}%`,  color: "text-foreground", sub: "all 6 digits" },
                      { label: "Animal Hits",      value: `${evaluation.animal_hits}`,                color: "text-foreground", sub: `of ${evaluation.samples} draws` },
                      { label: "Samples Tested",   value: `${evaluation.samples}`,                   color: "text-foreground", sub: "recent draws" },
                    ].map(({ label, value, color, sub }) => (
                      <div key={label} className="p-3 rounded-lg bg-muted/40 border">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
                        <p className={`text-lg font-bold mt-0.5 ${color}`}>{value}</p>
                        <p className="text-[10px] text-muted-foreground">{sub}</p>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">Animal hits compared with luck</span>
                      <VerdictBadge verdict={evaluation.animal.verdict} />
                    </div>
                    <LuckBar score={evaluation.animal} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    BiLSTM on the last {evaluation.samples} draws. The{" "}
                    <a href="/training#luck" className="text-primary underline">Training page</a>{" "}
                    compares every model over more draws.
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {pipeLoading ? "Loading evaluation data…" : "Evaluation data unavailable. Train the model first, then evaluation will populate automatically."}
                </p>
              )}
            </div>
          </StageCard>

          {/* ── Stage 6 — Model Improvement ───────────────────────────────── */}
          <StageCard n={6} title="Model Improvement" icon={<Lightbulb className="w-4 h-4" />} status={s6}
            summary={
              improvement
                ? `Health score: ${improvement.improvement_score}/100`
                : "No improvement data yet"
            }
            defaultOpen={s6 === "warn" || s6 === "error"}>
            <div className="space-y-3">
              {improvement ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: "Health Score",    value: `${improvement.improvement_score}/100`, color: improvement.improvement_score >= 70 ? "text-green-600" : improvement.improvement_score >= 40 ? "text-amber-600" : "text-red-600" },
                      { label: "Total Feedback",  value: `${improvement.total_feedback}`,        color: "text-foreground" },
                      { label: "Overall Acc",     value: improvement.feedback_acc_pct !== null ? `${improvement.feedback_acc_pct.toFixed(1)}%` : "—", color: "text-foreground" },
                      { label: "Recent Acc",      value: improvement.recent_acc_pct   !== null ? `${improvement.recent_acc_pct.toFixed(1)}%`   : "—", color: improvement.recent_acc_pct !== null && improvement.feedback_acc_pct !== null && improvement.recent_acc_pct > improvement.feedback_acc_pct ? "text-green-600" : "text-amber-600" },
                    ].map(({ label, value, color }) => (
                      <div key={label} className="p-3 rounded-lg bg-muted/40 border">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
                        <p className={`text-lg font-bold mt-0.5 ${color}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                  {/* Health bar */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-muted-foreground">System health (data, model and feedback)</span>
                      <span className="font-semibold">{improvement.improvement_score}/100</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${improvement.improvement_score >= 70 ? "bg-green-500" : improvement.improvement_score >= 40 ? "bg-amber-500" : "bg-red-500"}`}
                        style={{ width: `${improvement.improvement_score}%` }}
                      />
                    </div>
                  </div>
                  {improvement.improvement_score < 60 && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 text-xs">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Health score is below 60.{" "}
                        <a href="/training#improve" className="underline font-semibold">See what needs attention →</a>
                      </span>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    The health score checks that draws are recent, a model is loaded and results are being saved.
                    It does not depend on winning predictions.
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {pipeLoading ? "Loading improvement data…" : "No feedback data yet. After generating predictions, submit feedback after each draw result to populate this stage."}
                </p>
              )}
            </div>
          </StageCard>

          {/* ── Stage 7 — Prediction ──────────────────────────────────────── */}
          <StageCard n={7} title="Prediction — Generate" icon={<Target className="w-4 h-4" />} status={s7}
            summary={hasAnyResult ? `${(dartsResult?.six_digit_predictions?.length ?? 0) + (bilstmResult?.six_digit_predictions?.length ?? 0) + (hybridResult?.six_digit_predictions?.length ?? 0)} predictions generated` : "Ready to generate"}
            defaultOpen={true}>
            <div className="space-y-5">
              {/* Config row */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs">Predictions per model (1–10)</Label>
                  <Input type="number" min={1} max={10} value={count}
                    onChange={e => setCount(Math.min(10, Math.max(1, Number(e.target.value))))}
                    className="h-8" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Variation (0 = deterministic · 0.3 = diverse)</Label>
                  <Input type="number" min={0} max={1} step={0.05} value={variation}
                    onChange={e => setVariation(Number(e.target.value))} className="h-8" />
                </div>
              </div>

              {/* Generate button */}
              <Button onClick={generate} disabled={loading} className="w-full" size="lg">
                {loading
                  ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Generating from {modelChoice === "both" ? "both models" : modelChoice === "darts" ? "Darts" : modelChoice === "bilstm" ? "BiLSTM" : "Hybrid"}…</>
                  : <><Zap className="w-4 h-4 mr-2" /> Generate Predictions
                    {modelChoice === "both" ? " — BiLSTM & Hybrid" : modelChoice === "darts" ? " — Darts" : modelChoice === "bilstm" ? " — BiLSTM" : " — Hybrid"}</>}
              </Button>

              {dartsError && <p className="text-xs text-destructive">{dartsError}</p>}

              {/* Readiness checks */}
              {!hasAnyResult && !loading && (
                <div className="space-y-1.5">
                  {[
                    { label: "Data available",   ok: s1 === "ok" },
                    { label: "Model(s) trained",  ok: s4 === "ok" || s4 === "warn" },
                    { label: "Model selected",    ok: true },
                  ].map(({ label, ok }) => (
                    <div key={label} className="flex items-center gap-2 text-xs">
                      {ok
                        ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                        : <XCircle      className="w-3.5 h-3.5 text-red-400" />}
                      <span className={ok ? "text-foreground" : "text-muted-foreground"}>{label}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Bulk send all predictions to Play Log ────────────────── */}
              {hasAnyResult && (
                <BulkSendToPlayLog
                  bilstmPreds={(dartsResult ?? bilstmResult)?.six_digit_predictions}
                  hybridPreds={hybridResult?.six_digit_predictions}
                />
              )}

              {/* ── Official result entry — evaluate all at once ──────────── */}
              {hasAnyResult && (
                <AutoEvaluateSection
                  bilstmPreds={(dartsResult ?? bilstmResult)?.six_digit_predictions}
                  bilstmIds={(dartsResult ?? bilstmResult)?.saved_ids}
                  hybridPreds={hybridResult?.six_digit_predictions}
                  hybridIds={hybridResult?.saved_ids}
                  onDone={setOfficialResult}
                />
              )}

              {/* ── Results side-by-side ──────────────────────────────────── */}
              {hasAnyResult && (
                <div className={`grid gap-4 ${modelChoice === "both" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
                  {/* BiLSTM column */}
                  {(modelChoice === "both" || modelChoice === "bilstm") && (
                    <div>
                      <ModelHeader
                        icon={<Brain className="w-4 h-4 text-blue-600" />}
                        label="BiLSTM Model"
                        sublabel="4-layer bidirectional LSTM · sequence learning"
                        color="border-blue-200 bg-blue-50/40"
                        count={bilstmResult?.six_digit_predictions?.length}
                      />
                      {bilstmError && <p className="text-xs text-destructive px-1 mb-2">{bilstmError}</p>}
                      {bilstmResult?.six_digit_predictions?.map((pred, i) => (
                        <div key={i} className="mb-3">
                          <CombinedCard pred={pred} savedId={bilstmResult.saved_ids?.[i]} officialResult={officialResult} />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Darts column */}
                  {modelChoice === "darts" && (
                    <div>
                      <ModelHeader
                        icon={<Trees className="w-4 h-4 text-emerald-600" />}
                        label="Darts LightGBM"
                        sublabel="Most likely numbers first · variation is not used"
                        color="border-emerald-200 bg-emerald-50/40"
                        count={dartsResult?.six_digit_predictions?.length}
                      />
                      {dartsResult?.six_digit_predictions?.map((pred, i) => (
                        <div key={i} className="mb-3">
                          <CombinedCard pred={pred} savedId={dartsResult.saved_ids?.[i]} officialResult={officialResult} />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Hybrid column */}
                  {(modelChoice === "both" || modelChoice === "hybrid") && (
                    <div>
                      <ModelHeader
                        icon={<Waves className="w-4 h-4 text-violet-600" />}
                        label="Hybrid ARIMA+LSTM"
                        sublabel="ARIMA frequency trends · LSTM residual corrections"
                        color="border-violet-200 bg-violet-50/40"
                        count={hybridResult?.six_digit_predictions?.length}
                      />
                      {hybridError && (
                        <div className="text-xs text-muted-foreground px-3 py-4 border border-dashed border-violet-200 rounded-lg text-center">
                          <Waves className="w-5 h-5 text-violet-300 mx-auto mb-1" />
                          {hybridError}
                        </div>
                      )}
                      {hybridResult?.six_digit_predictions?.map((pred, i) => (
                        <div key={i} className="mb-3">
                          <CombinedCard pred={pred} savedId={hybridResult.saved_ids?.[i]} officialResult={officialResult} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {hasAnyResult && (
                <p className="text-xs text-muted-foreground text-center">
                  Predictions saved to DB ·{" "}
                  <button onClick={() => setTab("history")} className="text-primary underline">
                    View full history →
                  </button>
                </p>
              )}
            </div>
          </StageCard>
        </TabsContent>

        {/* ── History tab ───────────────────────────────────────────────────── */}
        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <History className="w-4 h-4" /> Prediction History by Day
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PredictionHistory />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Research tab ──────────────────────────────────────────────────── */}
        <TabsContent value="research" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Globe className="w-4 h-4" /> Community Intelligence
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CommunityPanel />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

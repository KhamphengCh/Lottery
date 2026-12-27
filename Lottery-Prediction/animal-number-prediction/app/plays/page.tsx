"use client";

import { useEffect, useState, useCallback } from "react";
import { api, PlayRecord, PlaySummary } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  ClipboardList, Plus, RefreshCw, Trash2, Calendar,
  CheckCircle2, XCircle, Clock, ChevronDown, ChevronRight,
  Search, X, Zap,
} from "lucide-react";
import { getAnimalByNumber } from "@/lib/animal-data";
import { LotteryResult } from "@/lib/api";

// ── Auto-compare helper ───────────────────────────────────────────────────────
function autoOutcome(play: PlayRecord, actual: string): "win" | "lose" {
  const played = play.numbers_played.trim().padStart(2, "0");
  if (play.play_type === "six_digit") {
    return play.numbers_played.trim() === actual ? "win" : "lose";
  }
  // animal (2-digit): match last 2 digits of result
  return actual.slice(-2) === played.slice(-2) ? "win" : "lose";
}

// ── Outcome badge ─────────────────────────────────────────────────────────────
function OutcomeBadge({ outcome }: { outcome: string }) {
  if (outcome === "win")
    return <Badge className="bg-green-100 text-green-700 border-green-200 gap-1 text-xs"><CheckCircle2 className="w-3 h-3" /> Win</Badge>;
  if (outcome === "lose")
    return <Badge className="bg-red-100 text-red-700 border-red-200 gap-1 text-xs"><XCircle className="w-3 h-3" /> Lose</Badge>;
  return <Badge variant="outline" className="gap-1 text-xs text-muted-foreground"><Clock className="w-3 h-3" /> Pending</Badge>;
}

// ── Log a new play ────────────────────────────────────────────────────────────
function LogPlayForm({ onSaved }: { onSaved: () => void }) {
  const today = new Date().toISOString().split("T")[0];
  const [date,    setDate]    = useState(today);
  const [type,    setType]    = useState<"animal" | "six_digit">("animal");
  const [numbers, setNumbers] = useState("");
  const [amount,  setAmount]  = useState("");
  const [note,    setNote]    = useState("");
  const [loading, setLoading] = useState(false);
  const [msg,     setMsg]     = useState("");

  const submit = async () => {
    if (!numbers.trim()) { setMsg("Enter the numbers you played"); return; }
    const n = parseFloat(amount);
    if (!n || n <= 0) { setMsg("Enter a valid amount"); return; }
    setLoading(true); setMsg("");
    try {
      await api.logPlay({
        play_date: date, play_type: type,
        numbers_played: numbers.trim(),
        amount_lak: n * 1000,
        note: note || undefined,
      });
      setMsg("Saved!");
      setNumbers(""); setAmount(""); setNote("");
      onSaved();
    } catch (e: unknown) { setMsg(e instanceof Error ? e.message : "Error"); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Date Played</Label>
          <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-8" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Type</Label>
          <select className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={type} onChange={e => setType(e.target.value as "animal" | "six_digit")}>
            <option value="animal">Animal (2-digit)</option>
            <option value="six_digit">6-Digit</option>
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">
          Numbers Played
          <span className="text-muted-foreground ml-1 font-normal text-[11px]">
            {type === "animal" ? "(e.g. 12 or 07, 34)" : "(e.g. 123456)"}
          </span>
        </Label>
        <Input value={numbers} onChange={e => setNumbers(e.target.value)}
          placeholder={type === "animal" ? "07" : "123456"} className="h-8 font-mono" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">
            Amount Spent
            <span className="text-muted-foreground font-normal ml-1 text-[11px]">(x 1,000 LAK)</span>
          </Label>
          <Input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)}
            placeholder="e.g. 10" className="h-8" />
          {amount && parseFloat(amount) > 0 && (
            <p className="text-xs text-primary font-medium">
              = {(parseFloat(amount) * 1000).toLocaleString()} LAK
            </p>
          )}
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Note (optional)</Label>
          <Input value={note} onChange={e => setNote(e.target.value)}
            placeholder="e.g. Monday bet" className="h-8" />
        </div>
      </div>

      <Button onClick={submit} disabled={loading} className="w-full">
        {loading
          ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
          : <><Plus className="w-4 h-4 mr-2" /> Log This Play</>}
      </Button>
      {msg && (
        <p className={`text-xs font-medium ${msg === "Saved!" ? "text-green-600" : "text-red-600"}`}>
          {msg === "Saved!" ? "Saved!" : msg}
        </p>
      )}
    </div>
  );
}

// ── Update result inline ──────────────────────────────────────────────────────
function UpdateResultRow({ play, actualResult, onUpdated }: {
  play: PlayRecord;
  actualResult?: string;   // from DB for that date
  onUpdated: () => void;
}) {
  const [open,     setOpen]     = useState(false);
  const [result,   setResult]   = useState(play.actual_result ?? actualResult ?? "");
  const [outcome,  setOutcome]  = useState<"win"|"lose"|"pending">(
    (play.outcome as "win"|"lose"|"pending") || "pending"
  );
  const [winnings, setWinnings] = useState(
    play.winnings_lak ? String(play.winnings_lak / 1000) : ""
  );
  const [loading, setLoading] = useState(false);

  // Auto-resolve: result is known from DB but play is still pending
  const canAutoResolve = actualResult && play.outcome === "pending";
  const detectedOutcome = actualResult ? autoOutcome(play, actualResult) : null;

  const save = async () => {
    setLoading(true);
    try {
      await api.updatePlay(play.id, {
        actual_result: result || undefined,
        outcome,
        winnings_lak: winnings ? parseFloat(winnings) * 1000 : 0,
      });
      setOpen(false);
      onUpdated();
    } catch (e: unknown) { alert(e instanceof Error ? e.message : "Error"); }
    finally { setLoading(false); }
  };


  if (!open) return (
    <div className="flex items-center gap-2 mt-1 flex-wrap">
      {canAutoResolve && detectedOutcome && (
        <span className="text-[10px] text-muted-foreground">
          Result: <span className="font-mono font-semibold text-foreground">{actualResult}</span>
          {" · "}
          <span className={detectedOutcome === "win" ? "text-green-600 font-semibold" : "text-red-600 font-semibold"}>
            {detectedOutcome === "win" ? "Win ✓" : "Lose ✗"}
          </span>
        </span>
      )}
      <Button variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={() => setOpen(true)}>
        {play.outcome === "pending" && !canAutoResolve ? "Enter result" : "Edit"}
      </Button>
    </div>
  );

  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      <Input value={result} onChange={e => setResult(e.target.value)}
        placeholder="Actual result" className="h-7 w-28 text-xs font-mono" />
      <select className="h-7 text-xs border border-input rounded px-1 bg-background"
        value={outcome} onChange={e => setOutcome(e.target.value as "win"|"lose"|"pending")}>
        <option value="pending">Pending</option>
        <option value="win">Win</option>
        <option value="lose">Lose</option>
      </select>
      {outcome === "win" && (
        <div className="flex flex-col gap-0.5">
          <Input value={winnings} onChange={e => setWinnings(e.target.value)}
            placeholder="Winnings (x1k)" type="number" className="h-7 w-28 text-xs" />
          {winnings && parseFloat(winnings) > 0 && (
            <span className="text-xs text-green-600 font-medium">
              = {(parseFloat(winnings) * 1000).toLocaleString()} LAK
            </span>
          )}
        </div>
      )}
      <Button size="sm" className="h-7 text-xs" onClick={save} disabled={loading}>Save</Button>
      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOpen(false)}>Cancel</Button>
    </div>
  );
}

// ── Single play card ──────────────────────────────────────────────────────────
function PlayCard({ play, actualResult, onUpdated, onDelete, deleting }: {
  play: PlayRecord;
  actualResult?: string;
  onUpdated: () => void;
  onDelete: (id: number) => void;
  deleting: boolean;
}) {
  const num    = parseInt(play.numbers_played.split(",")[0].trim().slice(-2), 10);
  const animal = play.play_type === "animal" ? getAnimalByNumber(num) : null;

  // Use auto-detected outcome if play is still pending but result is known
  const displayOutcome = (play.outcome === "pending" && actualResult)
    ? autoOutcome(play, actualResult)
    : play.outcome;

  return (
    <div className="p-3 rounded-lg border bg-card space-y-1">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-xs shrink-0">
              {play.play_type === "animal" ? "Animal" : "6-Digit"}
            </Badge>
            {animal && <span className="text-lg">{animal.emoji}</span>}
            <span className="font-mono font-bold text-primary text-base tracking-wider">
              {play.numbers_played}
            </span>
            {animal && (
              <span className="text-xs text-muted-foreground">{animal.name}</span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap text-sm">
            <span className="text-muted-foreground">
              -{play.amount_lak.toLocaleString()} LAK
            </span>
            {(play.actual_result || actualResult) && (
              <span className="text-muted-foreground">
                Result: <span className="font-mono font-semibold text-foreground">{play.actual_result || actualResult}</span>
              </span>
            )}
            {play.outcome === "win" && play.winnings_lak > 0 && (
              <span className="font-bold text-green-600">
                +{play.winnings_lak.toLocaleString()} LAK
              </span>
            )}
            {play.note && (
              <span className="text-xs text-muted-foreground italic">"{play.note}"</span>
            )}
          </div>
          <UpdateResultRow play={play} actualResult={actualResult} onUpdated={onUpdated} />
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <OutcomeBadge outcome={displayOutcome} />
          <Button
            variant="ghost" size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-red-500"
            disabled={deleting}
            onClick={() => onDelete(play.id)}
          >
            <Trash2 className="w-3 h-3" />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Summary stat box ──────────────────────────────────────────────────────────
function StatBox({ label, value, sub, positive }: {
  label: string; value: string; sub?: string; positive?: boolean;
}) {
  const color = positive === true ? "text-green-600"
    : positive === false ? "text-red-600"
    : "text-foreground";
  return (
    <div className="p-3 rounded-lg bg-muted text-center">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-bold mt-0.5 ${color}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PlaysPage() {
  const [plays,       setPlays]       = useState<PlayRecord[]>([]);
  const [summary,     setSummary]     = useState<PlaySummary | null>(null);
  const [total,       setTotal]       = useState(0);
  const [loading,     setLoading]     = useState(true);
  const [deleting,    setDeleting]    = useState<number | null>(null);
  const [resultMap,   setResultMap]   = useState<Record<string, string>>({});   // date → lottery_result
  const [resolving,   setResolving]   = useState(false);
  // Filters
  const [outcome,     setOutcome]     = useState<"all"|"pending"|"win"|"lose">("all");
  const [dateFilter,  setDateFilter]  = useState("");   // exact date YYYY-MM-DD
  const [dateFrom,    setDateFrom]    = useState("");
  const [dateTo,      setDateTo]      = useState("");
  const [showRange,   setShowRange]   = useState(false);
  // UI
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const oc        = outcome === "all" ? undefined : outcome;
      const exactDate = dateFilter || undefined;
      const from      = !dateFilter && dateFrom ? dateFrom : undefined;
      const to        = !dateFilter && dateTo   ? dateTo   : undefined;
      const [r, s, lr] = await Promise.allSettled([
        api.getPlays(500, oc, exactDate, from, to),
        api.getPlaySummary(30),
        api.getResults(5000),
      ]);
      if (r.status  === "fulfilled") { setPlays(r.value.plays); setTotal(r.value.total); }
      if (s.status  === "fulfilled") setSummary(s.value);
      if (lr.status === "fulfilled") {
        const map: Record<string, string> = {};
        lr.value.results.forEach((res: LotteryResult) => {
          const key = res.year + "-" + String(res.month).padStart(2,"0") + "-" + String(res.date).padStart(2,"0");
          map[key] = res.lottery_result;
        });
        setResultMap(map);
      }
      if (r.status === "fulfilled" && r.value.plays.length > 0) {
        setExpandedDay(r.value.plays[0].play_date.slice(0, 10));
      }
    } catch { /* api may be offline */ }
    finally { setLoading(false); }
  }, [outcome, dateFilter, dateFrom, dateTo]);

  // Bulk-resolve all pending plays that have a matching result
  const bulkAutoResolve = async () => {
    const pending = plays.filter(p => p.outcome === "pending");
    const resolvable = pending.filter(p => {
      const date = p.play_date?.slice(0, 10);
      return date && resultMap[date];
    });
    if (resolvable.length === 0) { alert("No pending plays with a recorded result to resolve."); return; }
    if (!confirm(`Auto-resolve ${resolvable.length} pending play${resolvable.length !== 1 ? "s" : ""} based on recorded results?`)) return;
    setResolving(true);
    await Promise.allSettled(resolvable.map(p => {
      const actual = resultMap[p.play_date.slice(0, 10)];
      return api.updatePlay(p.id, {
        actual_result: actual,
        outcome: autoOutcome(p, actual),
        winnings_lak: 0,
      });
    }));
    setResolving(false);
    load();
  };

  useEffect(() => { load(); }, [load]);

  const deletePlay = async (id: number) => {
    if (!confirm("Delete this play record?")) return;
    setDeleting(id);
    try { await api.deletePlay(id); load(); }
    catch (e: unknown) { alert(e instanceof Error ? e.message : "Error"); }
    finally { setDeleting(null); }
  };

  const clearFilters = () => {
    setDateFilter(""); setDateFrom(""); setDateTo(""); setOutcome("all");
  };

  // Group by date
  const grouped: Record<string, PlayRecord[]> = {};
  plays.forEach(p => {
    const d = p.play_date?.slice(0, 10) ?? "unknown";
    if (!grouped[d]) grouped[d] = [];
    grouped[d].push(p);
  });
  const dates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  const hasFilter = !!(dateFilter || dateFrom || dateTo || outcome !== "all");

  const fmtDate = (iso: string) => {
    try {
      return new Date(iso + "T00:00:00").toLocaleDateString("en-GB", {
        weekday: "long", year: "numeric", month: "long", day: "numeric",
      });
    } catch { return iso; }
  };

  const dayStats = (preds: PlayRecord[]) => {
    const spent = preds.reduce((s, p) => s + p.amount_lak, 0);
    const won   = preds.filter(p => p.outcome === "win")
                       .reduce((s, p) => s + (p.winnings_lak || 0), 0);
    const wins  = preds.filter(p => p.outcome === "win").length;
    return { spent, won, wins, net: won - spent };
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ClipboardList className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Play Log</h1>
            <p className="text-sm text-muted-foreground">
              Track your bets — numbers, cost, date, and result
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {plays.some(p => p.outcome === "pending" && resultMap[p.play_date?.slice(0,10)]) && (
            <Button size="sm" onClick={bulkAutoResolve} disabled={resolving}
              className="gap-1.5 bg-green-600 hover:bg-green-700 text-white">
              {resolving
                ? <><RefreshCw className="w-3 h-3 animate-spin" /> Resolving…</>
                : <><Zap className="w-3 h-3" /> Auto-Resolve All</>}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* 30-day summary strip */}
      {summary && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Last 30 Days Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <StatBox label="Total Plays"
                value={String(summary.total_plays)} />
              <StatBox label="Total Spent"
                value={`${summary.total_spent_lak.toLocaleString()} LAK`} />
              <StatBox label="Total Won"
                value={`${summary.total_won_lak.toLocaleString()} LAK`}
                positive={summary.total_won_lak > 0} />
              <StatBox label="Net P&L"
                value={`${summary.net_profit_lak >= 0 ? "+" : ""}${summary.net_profit_lak.toLocaleString()} LAK`}
                positive={summary.net_profit_lak >= 0} />
              <StatBox label="Win Rate"
                value={`${summary.win_rate_pct}%`}
                sub={`${summary.wins}W ${summary.losses}L ${summary.pending} pending`}
                positive={summary.win_rate_pct >= 50 ? true
                  : summary.total_plays === 0 ? undefined : false} />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* ── Log form ─────────────────────────────────────────────────── */}
        <Card className="lg:col-span-1 h-fit">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4" /> Log a Play
            </CardTitle>
          </CardHeader>
          <CardContent>
            <LogPlayForm onSaved={load} />
          </CardContent>
        </Card>

        {/* ── History ──────────────────────────────────────────────────── */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3 space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                Play History
                {total > 0 && (
                  <span className="ml-1 text-muted-foreground font-normal">
                    ({total} record{total !== 1 ? "s" : ""})
                  </span>
                )}
              </CardTitle>
              {hasFilter && (
                <button onClick={clearFilters}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <X className="w-3 h-3" /> Clear filters
                </button>
              )}
            </div>

            {/* Outcome chips */}
            <div className="flex gap-1 flex-wrap">
              {(["all", "pending", "win", "lose"] as const).map(f => (
                <button key={f} onClick={() => setOutcome(f)}
                  className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                    outcome === f
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-input text-muted-foreground hover:bg-muted"
                  }`}>
                  {f === "all" ? "All" : f === "pending" ? "Pending" : f === "win" ? "Wins" : "Losses"}
                </button>
              ))}
            </div>

            {/* Date filter */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {/* Calendar — jump to exact date */}
                <div className="flex items-center gap-1.5 border rounded-lg px-2.5 h-8 bg-background hover:bg-muted/50 transition-colors">
                  <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <input
                    type="date"
                    value={dateFilter}
                    onChange={e => {
                      setDateFilter(e.target.value);
                      setDateFrom(""); setDateTo("");
                    }}
                    className="h-7 text-xs bg-transparent border-none outline-none w-32 cursor-pointer"
                    title="Jump to a specific date"
                  />
                  {dateFilter && (
                    <button onClick={() => setDateFilter("")}
                      className="text-muted-foreground hover:text-foreground ml-1">
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Date range toggle */}
                <button
                  onClick={() => setShowRange(v => !v)}
                  className={`text-xs px-3 h-8 rounded-lg border transition-colors ${
                    showRange
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-input text-muted-foreground hover:bg-muted"
                  }`}>
                  Date Range
                </button>
              </div>

              {/* Range inputs */}
              {showRange && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground">From</span>
                  <input
                    type="date" value={dateFrom}
                    onChange={e => { setDateFrom(e.target.value); setDateFilter(""); }}
                    className="h-8 text-xs border rounded-lg px-2 bg-background"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <input
                    type="date" value={dateTo}
                    onChange={e => { setDateTo(e.target.value); setDateFilter(""); }}
                    className="h-8 text-xs border rounded-lg px-2 bg-background"
                  />
                  <Button size="sm" className="h-8 text-xs gap-1" onClick={load}>
                    <Search className="w-3 h-3" /> Search
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground text-sm gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" /> Loading...
              </div>
            ) : dates.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-muted-foreground text-sm">No plays found</p>
                {hasFilter && (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    <X className="w-3 h-3 mr-1" /> Clear filters
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {dates.map(date => {
                  const dayPlays = grouped[date];
                  const isOpen   = expandedDay === date;
                  const stats    = dayStats(dayPlays);

                  return (
                    <div key={date} className="border rounded-xl overflow-hidden">
                      {/* Day header — click to expand/collapse */}
                      <button
                        className="w-full flex items-center justify-between px-4 py-2.5 bg-muted/40 hover:bg-muted/70 transition-colors text-left"
                        onClick={() => setExpandedDay(isOpen ? null : date)}>
                        <div className="flex items-center gap-2">
                          {isOpen
                            ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                            : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                          <div>
                            <p className="font-semibold text-sm">{fmtDate(date)}</p>
                            <p className="text-xs text-muted-foreground">
                              {dayPlays.length} play{dayPlays.length !== 1 ? "s" : ""}
                              {" "}&middot; -{stats.spent.toLocaleString()} LAK
                              {stats.won > 0 && (
                                <span className="text-green-600 ml-1">
                                  +{stats.won.toLocaleString()} LAK won
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        {/* Right — net P&L chip */}
                        <div className="flex items-center gap-1.5">
                          {stats.wins > 0 && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
                              {stats.wins} win{stats.wins !== 1 ? "s" : ""}
                            </span>
                          )}
                          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                            stats.net > 0 ? "bg-green-50 text-green-700"
                            : stats.net < 0 ? "bg-red-50 text-red-700"
                            : "bg-muted text-muted-foreground"
                          }`}>
                            {stats.net >= 0 ? "+" : ""}{stats.net.toLocaleString()} LAK
                          </span>
                        </div>
                      </button>

                      {/* Expanded rows */}
                      {isOpen && (
                        <div className="p-3 space-y-2">
                          {dayPlays.map(p => (
                            <PlayCard
                              key={p.id}
                              play={p}
                              actualResult={resultMap[date]}
                              onUpdated={load}
                              onDelete={deletePlay}
                              deleting={deleting === p.id}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Discipline reminder */}
      <Card className="border-amber-200 bg-amber-50">
        <CardContent className="pt-4 text-xs text-amber-800 space-y-1">
          <p className="font-semibold">Analyst Discipline Rules</p>
          <p>Record your play <strong>before</strong> the draw. Do not edit history after the fact.</p>
          <p>Enter the actual result as soon as it is officially confirmed at 20:30 Laos time.</p>
          <p>Budget limit: <strong>1,000,000 LAK / month</strong>. Track every kip spent here.</p>
        </CardContent>
      </Card>
    </div>
  );
}

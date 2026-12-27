"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { api, BudgetStatus, BudgetHistoryEntry, WinRecord } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Wallet, Trophy, RefreshCw, Plus } from "lucide-react";

const LIMIT = 1_000_000;

// ── Status colour helpers ─────────────────────────────────────────────────────
const statusColor = (s: string) =>
  s === "exceeded" ? "text-red-600" : s === "warning" ? "text-amber-600" : "text-green-600";
const statusBg = (s: string) =>
  s === "exceeded" ? "bg-red-500" : s === "warning" ? "bg-amber-500" : "bg-green-500";

// ── Record spend form ─────────────────────────────────────────────────────────
function SpendForm({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [note,   setNote]   = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg]         = useState("");

  const submit = async () => {
    const n = parseFloat(amount);
    if (!n || n <= 0) { setMsg("Enter a valid amount"); return; }
    setLoading(true); setMsg("");
    try {
      const r = await api.recordSpend({ amount_lak: n, note: note || undefined });
      setMsg(r.message); setAmount(""); setNote("");
      onDone();
    } catch (e: any) { setMsg(e.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-3">
      {msg && <p className="text-xs font-medium text-green-600">{msg}</p>}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Amount (LAK)</Label>
          <Input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 50000" className="h-8" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Note (optional)</Label>
          <Input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Monday bet" className="h-8" />
        </div>
      </div>
      <Button onClick={submit} disabled={loading} size="sm" className="w-full">
        {loading ? "Saving…" : <><Plus className="w-3 h-3 mr-1" /> Record Spend</>}
      </Button>
    </div>
  );
}

// ── I WIN form ────────────────────────────────────────────────────────────────
function IWinForm({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [note,   setNote]   = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg]         = useState("");
  const [confetti, setConfetti] = useState(false);

  const submit = async () => {
    const n = parseFloat(amount);
    if (!n || n <= 0) { setMsg("Enter the amount won"); return; }
    setLoading(true); setMsg("");
    try {
      const r = await api.recordWin({ amount_won_lak: n, note: note || undefined });
      setMsg(r.message); setAmount(""); setNote("");
      setConfetti(true); setTimeout(() => setConfetti(false), 4000);
      onDone();
    } catch (e: any) { setMsg(e.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-3">
      {confetti && (
        <div className="p-4 rounded-lg bg-green-50 border border-green-200 text-center animate-pulse">
          <p className="text-2xl">🎉🎊🏆</p>
          <p className="text-green-700 font-bold mt-1">CONGRATULATIONS! Record your win and stay disciplined!</p>
        </div>
      )}
      {msg && !confetti && <p className="text-xs font-medium text-green-600">{msg}</p>}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Amount Won (LAK)</Label>
          <Input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 500000" className="h-8" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Note (optional)</Label>
          <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Which prediction?" className="h-8" />
        </div>
      </div>
      <Button onClick={submit} disabled={loading} size="sm"
        className="w-full bg-green-600 hover:bg-green-700 text-white font-bold text-base h-10">
        {loading ? "Saving…" : "🎉 I WIN — Record It!"}
      </Button>
    </div>
  );
}

// ── History bar chart ─────────────────────────────────────────────────────────
function HistoryChart({ data }: { data: BudgetHistoryEntry[] }) {
  const chartData = [...data].reverse();
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={chartData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
        <Tooltip formatter={(v: number) => [`${v.toLocaleString()} LAK`]} />
        <ReferenceLine y={LIMIT} stroke="red" strokeDasharray="4 2" label={{ value: "Limit", fontSize: 10, fill: "red" }} />
        <Bar dataKey="total_lak" name="Spent (LAK)" fill="var(--color-chart-1)" radius={[4,4,0,0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function BudgetPage() {
  const [status,  setStatus]  = useState<BudgetStatus | null>(null);
  const [history, setHistory] = useState<BudgetHistoryEntry[]>([]);
  const [wins,    setWins]    = useState<WinRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [s, h, w] = await Promise.all([
        api.getBudgetStatus(),
        api.getBudgetHistory(6),
        api.getWins(10),
      ]);
      setStatus(s); setHistory(h.history); setWins(w.wins);
    } catch { /* api down */ }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Wallet className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Budget</h1>
            <p className="text-sm text-muted-foreground">Monthly investment tracker — limit: 1,000,000 LAK</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Budget gauge */}
      {status && (
        <Card className="border-2">
          <CardContent className="pt-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">{status.month}</p>
                <p className={`text-3xl font-bold mt-1 ${statusColor(status.status)}`}>
                  {status.spent_lak.toLocaleString()} LAK
                </p>
                <p className="text-sm text-muted-foreground">of 1,000,000 LAK limit</p>
              </div>
              <Badge className={`${statusColor(status.status)} text-base px-4 py-1.5 border`} variant="outline">
                {status.status.toUpperCase()}
              </Badge>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{status.usage_pct.toFixed(1)}% used</span>
                <span>Remaining: <strong className="text-foreground">{status.remaining_lak.toLocaleString()} LAK</strong></span>
              </div>
              <div className="relative h-4 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${statusBg(status.status)}`}
                  style={{ width: `${Math.min(status.usage_pct, 100)}%` }}
                />
              </div>
            </div>

            {status.status === "exceeded" && (
              <p className="text-sm text-red-600 font-medium">⚠️ Budget exceeded. Stop investing this month and review your strategy.</p>
            )}
            {status.status === "warning" && (
              <p className="text-sm text-amber-600">⚡ Approaching your limit. Be disciplined with remaining funds.</p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Record spend */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2"><Plus className="w-4 h-4" /> Record Investment</CardTitle>
          </CardHeader>
          <CardContent><SpendForm onDone={load} /></CardContent>
        </Card>

        {/* I WIN */}
        <Card className="border-2 border-green-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-green-700"><Trophy className="w-4 h-4" /> I WIN!</CardTitle>
          </CardHeader>
          <CardContent><IWinForm onDone={load} /></CardContent>
        </Card>
      </div>

      {/* Monthly history chart */}
      {history.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Monthly Spending History</CardTitle>
          </CardHeader>
          <CardContent>
            <HistoryChart data={history} />
          </CardContent>
        </Card>
      )}

      {/* This month's records */}
      {status && status.records.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">This Month's Entries ({status.records.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y max-h-52 overflow-y-auto">
              {status.records.map(r => (
                <div key={r.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-muted-foreground">{r.record_date}</span>
                  <span>{r.note || "—"}</span>
                  <span className="font-semibold">{r.amount_lak.toLocaleString()} LAK</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Win history */}
      {wins.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2"><Trophy className="w-4 h-4 text-yellow-500" /> Win History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y">
              {wins.map(w => (
                <div key={w.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-muted-foreground">{w.win_date}</span>
                  <span>{w.note || "—"}</span>
                  <span className="font-bold text-green-600">+{w.amount_won_lak.toLocaleString()} LAK</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

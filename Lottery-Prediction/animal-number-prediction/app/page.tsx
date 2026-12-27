"use client";

import { useEffect, useState } from "react";
import { api, HealthResponse, BudgetStatus, ModelInfoResponse, LotteryResult } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  TrendingUp, Database, Wallet, Cpu,
  CheckCircle2, XCircle, AlertTriangle, Dice6,
} from "lucide-react";
import Link from "next/link";

function StatCard({
  title, value, sub, icon: Icon, color = "text-foreground",
}: {
  title: string; value: string | number; sub?: string;
  icon: React.ElementType; color?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between pt-5">
        <div>
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{title}</p>
          <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        <div className="p-2 rounded-lg bg-muted">
          <Icon className="w-5 h-5 text-muted-foreground" />
        </div>
      </CardContent>
    </Card>
  );
}

function ModelBadge({ trained, label }: { trained: boolean; label: string }) {
  return (
    <div className="flex items-center justify-between py-2 border-b last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      {trained ? (
        <Badge className="bg-green-100 text-green-700 border-green-200 gap-1">
          <CheckCircle2 className="w-3 h-3" /> Ready
        </Badge>
      ) : (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <XCircle className="w-3 h-3" /> Not trained
        </Badge>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [health, setHealth]   = useState<HealthResponse | null>(null);
  const [models, setModels]   = useState<ModelInfoResponse | null>(null);
  const [budget, setBudget]   = useState<BudgetStatus | null>(null);
  const [recent, setRecent]   = useState<LotteryResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [h, m, b, r] = await Promise.all([
          api.health(),
          api.getModelInfo(),
          api.getBudgetStatus(),
          api.getResults(5),
        ]);
        setHealth(h); setModels(m); setBudget(b); setRecent(r.results);
        setApiDown(false);
      } catch {
        setApiDown(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const budgetColor =
    budget?.status === "exceeded" ? "text-red-600"
    : budget?.status === "warning" ? "text-amber-600"
    : "text-green-600";

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <Dice6 className="w-8 h-8 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Lao Lottery AI Prediction Platform</p>
        </div>
      </div>

      {!loading && apiDown && (
        <div className="flex items-center gap-2 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Cannot reach the FastAPI backend. Make sure it is running: <code className="font-mono">docker-compose up -d api</code></span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="DB Connected" value={health?.db ? "Online" : "Offline"} icon={Database} color={health?.db ? "text-green-600" : "text-red-500"} sub={loading ? "checking…" : undefined} />
        <StatCard title="6-Digit Model" value={models?.six_digit.is_trained ? "Ready" : models?.six_digit.is_training ? "Training…" : "Untrained"} icon={Cpu} color={models?.six_digit.is_trained ? "text-green-600" : "text-muted-foreground"} />
        <StatCard title="Animal Model" value={models?.animal.is_trained ? "Ready" : models?.animal.is_training ? "Training…" : "Untrained"} icon={TrendingUp} color={models?.animal.is_trained ? "text-green-600" : "text-muted-foreground"} />
        <StatCard title="Budget Used" value={budget ? `${budget.usage_pct.toFixed(1)}%` : "—"} sub={budget ? `${budget.spent_lak.toLocaleString()} / 1,000,000 LAK` : undefined} icon={Wallet} color={budgetColor} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><Wallet className="w-4 h-4" /> Monthly Budget</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {budget ? (
              <>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{budget.month}</span>
                  <span className={budgetColor}>{budget.status.toUpperCase()}</span>
                </div>
                <Progress value={Math.min(budget.usage_pct, 100)} className="h-3" />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Spent: <strong>{budget.spent_lak.toLocaleString()} LAK</strong></span>
                  <span className="text-muted-foreground">Left: <strong>{budget.remaining_lak.toLocaleString()} LAK</strong></span>
                </div>
                <Link href="/budget" className="block text-center text-xs text-primary hover:underline mt-1">View budget details →</Link>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{loading ? "Loading…" : "Unavailable"}</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><Cpu className="w-4 h-4" /> Model Status</CardTitle></CardHeader>
          <CardContent>
            {models ? (
              <div className="space-y-1">
                <ModelBadge trained={models.six_digit.is_trained} label="6-Digit BiLSTM" />
                <ModelBadge trained={models.animal.is_trained} label="Animal BiLSTM" />
                {(!models.six_digit.is_trained || !models.animal.is_trained) && (
                  <Link href="/training" className="block text-xs text-primary hover:underline mt-2">Go to Training →</Link>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{loading ? "Loading…" : "Unavailable"}</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Quick Actions</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {[
              { href: "/predictions", label: "🔮 Generate Predictions" },
              { href: "/results",     label: "➕ Add Today's Result" },
              { href: "/calendar",    label: "📅 Browse Draw Calendar" },
              { href: "/analytics",   label: "📊 View Analytics" },
              { href: "/budget",      label: "🎉 Record a Win" },
              { href: "/training",    label: "🤖 Train Models" },
            ].map(({ href, label }) => (
              <Link key={href} href={href} className="block w-full text-left text-sm px-3 py-2 rounded-md bg-muted hover:bg-accent transition-colors">
                {label}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2"><Database className="w-4 h-4" /> Recent Draws</CardTitle>
          <Link href="/results" className="text-xs text-primary hover:underline">View all →</Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No draws yet. <Link href="/results" className="text-primary hover:underline">Import your CSV →</Link></p>
          ) : (
            <div className="divide-y">
              {recent.map((r) => (
                <div key={r.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-muted-foreground">{r.year}-{String(r.month).padStart(2,"0")}-{String(r.date).padStart(2,"0")} ({r.day})</span>
                  <span className="font-mono font-bold text-lg tracking-widest">{r.lottery_result}</span>
                  <Badge variant="outline" className="text-xs">{r.source}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

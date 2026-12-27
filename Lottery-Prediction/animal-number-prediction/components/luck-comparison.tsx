"use client";

import { useState } from "react";
import { api, LuckScore, ModelComparison } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Scale } from "lucide-react";

const VERDICTS: Record<LuckScore["verdict"], { label: string; className: string }> = {
  same_as_luck: { label: "Same as luck",   className: "bg-slate-100 text-slate-700" },
  above_luck:   { label: "Above luck",     className: "bg-green-100 text-green-700" },
  below_luck:   { label: "Below luck",     className: "bg-amber-100 text-amber-800" },
  no_data:      { label: "No unseen draws", className: "bg-slate-100 text-slate-500" },
};

export function VerdictBadge({ verdict }: { verdict: LuckScore["verdict"] }) {
  const v = VERDICTS[verdict];
  return <Badge className={v.className}>{v.label}</Badge>;
}

/** Hits drawn on top of the range that pure luck normally gives. */
export function LuckBar({ score }: { score: LuckScore }) {
  const max = Math.max(score.luck_high * 1.6, score.hits * 1.2, 1);
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
  return (
    <div>
      <div className="relative h-3 rounded-full bg-muted" role="img"
        aria-label={`${score.hits} hits. Luck normally gives ${score.luck_low} to ${score.luck_high}.`}>
        <div className="absolute inset-y-0 rounded-full bg-slate-300"
          style={{ left: pct(score.luck_low), width: `calc(${pct(score.luck_high)} - ${pct(score.luck_low)})` }} />
        <div className="absolute -inset-y-0.5 w-1 -ml-0.5 rounded bg-purple-700" style={{ left: pct(score.hits) }} />
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        {score.hits} hits in {score.samples} draws · luck normally gives {score.luck_low}–{score.luck_high} (grey)
      </p>
    </div>
  );
}

export function LuckComparison() {
  const [draws, setDraws]     = useState(300);
  const [data, setData]       = useState<ModelComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  const run = async () => {
    setLoading(true); setError("");
    try { setData(await api.compareModels(draws)); }
    catch (e: unknown) { setError(e instanceof Error ? e.message : "Comparison failed"); }
    finally { setLoading(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <select value={draws} onChange={e => setDraws(Number(e.target.value))} disabled={loading}
          aria-label="Number of draws to test" className="border rounded-md px-2 text-sm bg-background">
          {[100, 200, 300, 500].map(n => <option key={n} value={n}>Last {n} draws</option>)}
        </select>
        <Button onClick={run} disabled={loading} variant="outline" size="sm" className="flex-1">
          {loading
            ? <><Loader2 className="w-3 h-3 mr-2 animate-spin" /> Testing all models…</>
            : <><Scale className="w-3 h-3 mr-2" /> Compare all models with luck</>}
        </Button>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {data && (
        <>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2">Model</th>
                  <th className="px-3 py-2 text-right">Last 2 digits</th>
                  <th className="px-3 py-2 text-right">Animal</th>
                  <th className="px-3 py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b bg-slate-50 font-medium text-slate-700">
                  <td className="px-3 py-2">Pure luck (normal range)</td>
                  <td className="px-3 py-2 text-right tabular-nums">{data.luck.last2.luck_low}–{data.luck.last2.luck_high}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{data.luck.animal.luck_low}–{data.luck.animal.luck_high}</td>
                  <td className="px-3 py-2 text-xs">Baseline</td>
                </tr>
                {data.models.map(m => {
                  const verdict = [m.animal, m.last2].find(s => s.verdict !== "same_as_luck")?.verdict ?? "same_as_luck";
                  return (
                    <tr key={m.model} className="border-b last:border-0">
                      <td className="px-3 py-2">
                        {m.model}
                        {m.note && <span className="block text-xs text-muted-foreground">{m.note}</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{m.last2.hits}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{m.animal.hits}</td>
                      <td className="px-3 py-2"><VerdictBadge verdict={verdict} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.errors.map(e => <p key={e} className="text-xs text-red-600">{e}</p>)}
          <p className="text-xs text-muted-foreground">
            Correct predictions out of {data.samples} draws, {data.from_date} to {data.to_date}. A result above
            luck should be confirmed on new draws before you believe it.
          </p>
        </>
      )}
    </div>
  );
}

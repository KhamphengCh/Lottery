"use client";

import { useState } from "react";
import { Trophy, Star, ChevronDown, ChevronRight, Check, X } from "lucide-react";
import { getAnimalByNumber } from "@/lib/animal-data";

// ── Types ─────────────────────────────────────────────────────────────────────
export interface PredictionEntry {
  id: number;
  rank: number;
  predictedNumber: string;
  predictionType: string;
  confidence?: number;
}

interface PredictionHistoryCardProps {
  date: string;
  predictions: PredictionEntry[];
  actualResult?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function computeMatches(pred: string, actual: string) {
  const p = pred.padStart(6, "0");
  const a = actual.padStart(6, "0");
  return {
    "2N": p.slice(-2) === a.slice(-2),
    "3N": p.slice(-3) === a.slice(-3),
    "4N": p.slice(-4) === a.slice(-4),
    "5N": p.slice(-5) === a.slice(-5),
    "6N": p === a,
  };
}

function fmtDate(iso: string) {
  try { return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }
  catch { return iso; }
}

// ── Inline match pills ────────────────────────────────────────────────────────
function MatchPills({ matches }: { matches: Record<string, boolean> }) {
  return (
    <div className="flex gap-1 flex-wrap">
      {(Object.entries(matches) as [string, boolean][]).map(([lbl, hit]) =>
        hit ? (
          <span key={lbl} className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded"
            style={{ background: "rgba(255,215,0,0.25)", border: "1px solid rgba(255,215,0,0.5)", color: "#fde68a" }}>
            <Check className="w-2.5 h-2.5" />{lbl}
          </span>
        ) : (
          <span key={lbl} className="text-[10px] px-1.5 py-0.5 rounded"
            style={{ color: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.08)" }}>
            {lbl}
          </span>
        )
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export function PredictionHistoryCard({ date, predictions, actualResult }: PredictionHistoryCardProps) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // Pre-compute matches for all predictions
  const withMatches = predictions.map(p => {
    const m = actualResult && p.predictedNumber?.length >= 6
      ? computeMatches(p.predictedNumber, actualResult)
      : null;
    const hitCount = m ? Object.values(m).filter(Boolean).length : 0;
    return { ...p, matches: m, hitCount, anyHit: hitCount > 0 };
  });

  const hits     = withMatches.filter(p => p.anyHit);
  const misses   = withMatches.filter(p => !p.anyHit);
  const hitCount = hits.length;
  const total    = predictions.length;

  // Show hits first, then misses (truncated unless expanded)
  const sorted   = [...hits, ...misses];
  const displayed = showAll ? sorted : sorted.slice(0, hitCount > 0 ? hitCount + 3 : 5);
  const hasMore   = sorted.length > displayed.length;

  return (
    <div className="rounded-xl overflow-hidden"
      style={{ background: "linear-gradient(135deg, #0a5c2e 0%, #0d7a3e 50%, #0a5c2e 100%)", border: "1px solid rgba(255,215,0,0.15)" }}>

      {/* ── Collapsed header ── */}
      <button className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:brightness-110"
        onClick={() => setOpen(o => !o)}>
        {open
          ? <ChevronDown className="w-4 h-4 flex-shrink-0" style={{ color: "rgba(255,215,0,0.6)" }} />
          : <ChevronRight className="w-4 h-4 flex-shrink-0" style={{ color: "rgba(255,215,0,0.6)" }} />}

        {/* Date */}
        <span className="font-medium text-sm text-white flex-1">{fmtDate(date)}</span>

        {/* Summary stats */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xs" style={{ color: "rgba(255,255,255,0.45)" }}>
            {total} pred{total !== 1 ? "s" : ""}
          </span>

          {actualResult && (
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded"
              style={{ background: "rgba(255,215,0,0.15)", border: "1px solid rgba(255,215,0,0.35)", color: "#fde047" }}>
              {actualResult.padStart(6, "0")}
            </span>
          )}

          {actualResult ? (
            hitCount > 0 ? (
              <span className="flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: "rgba(255,215,0,0.25)", border: "1px solid rgba(255,215,0,0.5)", color: "#fde68a" }}>
                <Star className="w-3 h-3" />{hitCount} hit{hitCount !== 1 ? "s" : ""}
              </span>
            ) : (
              <span className="text-xs px-2.5 py-0.5 rounded-full"
                style={{ background: "rgba(0,0,0,0.25)", color: "rgba(255,255,255,0.3)" }}>
                No hits
              </span>
            )
          ) : (
            <span className="text-xs italic" style={{ color: "rgba(255,255,255,0.25)" }}>No result</span>
          )}
        </div>
      </button>

      {/* ── Expanded body ── */}
      {open && (
        <div style={{ borderTop: "1px solid rgba(255,215,0,0.12)" }}>

          {/* Official result bar */}
          {actualResult && (
            <div className="flex items-center gap-2 px-4 py-2"
              style={{ background: "rgba(255,215,0,0.08)", borderBottom: "1px solid rgba(255,215,0,0.12)" }}>
              <Trophy className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "#fbbf24" }} />
              <span className="text-[11px] uppercase tracking-widest" style={{ color: "rgba(255,215,0,0.55)" }}>Official</span>
              <span className="font-mono font-bold text-base tracking-[0.25em] ml-1"
                style={{ color: "#fde047" }}>{actualResult.padStart(6, "0")}</span>
              <span className="ml-auto text-[11px]" style={{ color: "rgba(255,255,255,0.4)" }}>
                {total} predictions · <span style={{ color: hitCount > 0 ? "#fde68a" : "rgba(255,255,255,0.3)" }}>
                  {hitCount} hit{hitCount !== 1 ? "s" : ""}
                </span>
              </span>
            </div>
          )}

          {/* Prediction rows */}
          <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
            {displayed.map((p, i) => {
              const animal   = getAnimalByNumber(parseInt((p.predictedNumber ?? "").slice(-2) || "0", 10));
              const isHybrid = p.predictionType === "hybrid";
              const val      = p.predictedNumber ?? "";

              return (
                <div key={p.id}
                  className="flex items-center gap-2 px-4 py-2"
                  style={{
                    background: p.anyHit ? "rgba(255,215,0,0.08)" : "transparent",
                    borderLeft: p.anyHit ? "2px solid rgba(255,215,0,0.5)" : "2px solid transparent",
                  }}>

                  {/* Rank */}
                  <span className="text-[10px] w-4 text-right flex-shrink-0" style={{ color: "rgba(255,255,255,0.25)" }}>
                    {i + 1}
                  </span>

                  {/* Animal thumbnail */}
                  {animal ? (
                    <img src={`/animals/${animal.id}.png`} alt={animal.name}
                      className="w-6 h-6 object-contain rounded flex-shrink-0 opacity-90"
                      onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  ) : (
                    <span className="w-6 h-6 flex-shrink-0 text-center text-sm leading-6">🎲</span>
                  )}

                  {/* Prediction number */}
                  <span className="font-mono font-bold text-sm tracking-wider flex-shrink-0">
                    <span style={{ color: "rgba(255,255,255,0.75)" }}>{val.slice(0, 4)}</span>
                    <span style={{
                      color: p.matches?.["6N"] ? "#fde047" : p.anyHit ? "#86efac" : "rgba(255,255,255,0.55)",
                    }}>{val.slice(4)}</span>
                  </span>

                  {/* Model pill */}
                  <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                    style={p.predictionType === "darts"
                      ? { background: "rgba(52,211,153,0.15)", color: "#6ee7b7" }
                      : isHybrid
                      ? { background: "rgba(232,121,249,0.15)", color: "#f0abfc" }
                      : { background: "rgba(56,189,248,0.15)", color: "#7dd3fc" }}>
                    {p.predictionType === "darts" ? "DA" : isHybrid ? "HY" : "BL"}
                  </span>

                  {/* Match pills or animal name */}
                  <div className="flex-1 min-w-0">
                    {p.matches
                      ? <MatchPills matches={p.matches} />
                      : <span className="text-[11px]" style={{ color: "rgba(255,255,255,0.3)" }}>
                          {animal ? animal.name : "—"}
                        </span>
                    }
                  </div>

                  {/* Hit star */}
                  {p.anyHit && (
                    <Star className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "#fbbf24" }} />
                  )}
                </div>
              );
            })}
          </div>

          {/* Show more / less */}
          {(hasMore || showAll) && (
            <button
              onClick={() => setShowAll(v => !v)}
              className="w-full py-2 text-[11px] transition-colors hover:brightness-110"
              style={{ color: "rgba(255,215,0,0.55)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              {showAll ? `Show less` : `Show all ${total} predictions`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

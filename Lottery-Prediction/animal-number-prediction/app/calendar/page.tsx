"use client";

import { useEffect, useState, useMemo } from "react";
import { api, LotteryResult } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RefreshCw, CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { getAnimalByNumber } from "@/lib/animal-data";

function toKey(year: number, month: number, date: number) {
  return year + "-" + String(month).padStart(2,"0") + "-" + String(date).padStart(2,"0");
}
function toDateKey(d: Date) {
  return toKey(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export default function CalendarPage() {
  const [results, setResults]   = useState<LotteryResult[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState("");
  const [month, setMonth]       = useState<Date>(new Date());
  const [selected, setSelected] = useState<Date | undefined>();
  const [imgErr, setImgErr]     = useState(false);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const r = await api.getResults(1000);
      setResults(r.results);
    } catch (e: any) {
      setError(e.message ?? "Failed to load");
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const resultMap = useMemo(() => {
    const m: Record<string, LotteryResult> = {};
    results.forEach(r => { m[toKey(r.year, r.month, r.date)] = r; });
    return m;
  }, [results]);

  const drawDates = useMemo(
    () => Object.keys(resultMap).map(k => new Date(k + "T00:00:00")),
    [resultMap],
  );

  const selectedResult = selected ? resultMap[toDateKey(selected)] : null;
  const animal = selectedResult
    ? getAnimalByNumber(parseInt(selectedResult.lottery_result.slice(-2), 10))
    : null;

  const monthStr = month.getFullYear() + "-" + String(month.getMonth()+1).padStart(2,"0");
  const monthDraws = results
    .filter(r => r.year + "-" + String(r.month).padStart(2,"0") === monthStr)
    .sort((a, b) => a.date - b.date);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <CalendarDays className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Draw Calendar</h1>
            <p className="text-sm text-muted-foreground">
              {loading ? "Loading..." : results.length + " draws recorded — click any green day"}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={"w-3 h-3 mr-1 " + (loading ? "animate-spin" : "")} /> Refresh
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          Error: {error}
        </div>
      )}

      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Calendar */}
            <div className="lg:col-span-2 space-y-3">
              {loading ? (
                <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
                  Loading calendar...
                </div>
              ) : (
                <Calendar
                  mode="single"
                  selected={selected}
                  onSelect={d => { setSelected(d); setImgErr(false); }}
                  month={month}
                  onMonthChange={setMonth}
                  modifiers={{ draw: drawDates }}
                  modifiersClassNames={{
                    draw: "!bg-green-100 !text-green-800 font-semibold rounded-md dark:!bg-green-900 dark:!text-green-200",
                  }}
                  className="w-full [&_.rdp-months]:w-full [&_.rdp-month]:w-full [&_.rdp-table]:w-full"
                />
              )}
              <div className="flex items-center gap-4 text-xs text-muted-foreground px-1">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded bg-green-100 border border-green-300" />
                  Draw recorded
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded bg-primary" />
                  Selected
                </span>
              </div>
            </div>

            {/* Right panel */}
            <div className="space-y-4">
              {/* Selected date detail */}
              <div className="rounded-lg border p-3 space-y-3 min-h-24">
                <p className="text-xs font-semibold text-muted-foreground">
                  {selected
                    ? selected.toLocaleDateString("en-US", { weekday:"long", year:"numeric", month:"long", day:"numeric" })
                    : "Select a date on the calendar"}
                </p>

                {!selected && (
                  <p className="text-sm text-muted-foreground">
                    Click any <span className="text-green-700 font-medium">green</span> day to see its result.
                  </p>
                )}
                {selected && !selectedResult && (
                  <p className="text-sm text-muted-foreground">No draw recorded for this date.</p>
                )}
                {selectedResult && (
                  <div className="space-y-3">
                    <div className="text-center py-3 bg-muted rounded-lg">
                      <p className="text-xs text-muted-foreground mb-1">Lottery Result</p>
                      <p className="font-mono font-bold text-4xl tracking-widest text-primary">
                        {selectedResult.lottery_result}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">{selectedResult.day}</p>
                    </div>
                    {animal && (
                      <div className="flex items-center gap-3 p-2 rounded-lg bg-muted/50">
                        {!imgErr ? (
                          <img
                            src={"/animals/" + animal.id + ".png"}
                            alt={animal.name}
                            className="w-14 h-14 object-contain rounded"
                            onError={() => setImgErr(true)}
                          />
                        ) : (
                          <div className="w-14 h-14 rounded bg-muted flex items-center justify-center text-2xl">🐾</div>
                        )}
                        <div>
                          <p className="font-semibold text-sm">{animal.name}</p>
                          <p className="text-xs text-muted-foreground">{animal.laoName}</p>
                          <p className="text-xs text-muted-foreground">
                            #{animal.id} · last 2: <span className="font-mono font-bold">{selectedResult.lottery_result.slice(-2)}</span>
                          </p>
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">Source: {selectedResult.source}</p>
                  </div>
                )}
              </div>

              {/* Month list */}
              {monthDraws.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground px-1">
                    {month.toLocaleString("en-US", { month:"long", year:"numeric" })} — {monthDraws.length} draws
                  </p>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {monthDraws.map(r => {
                      const a = getAnimalByNumber(parseInt(r.lottery_result.slice(-2), 10));
                      return (
                        <div key={r.id}
                          className="flex items-center justify-between px-2 py-1.5 rounded-md bg-muted/50 text-xs cursor-pointer hover:bg-muted"
                          onClick={() => {
                            setImgErr(false);
                            setSelected(new Date(r.year + "-" + String(r.month).padStart(2,"0") + "-" + String(r.date).padStart(2,"0") + "T00:00:00"));
                          }}
                        >
                          <span className="text-muted-foreground w-12">{r.day.slice(0,3)} {r.date}</span>
                          <span className="font-mono font-bold text-primary">{r.lottery_result}</span>
                          <span>{a ? (a.emoji + " " + a.name) : "?"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

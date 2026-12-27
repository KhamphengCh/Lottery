"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { api, LotteryResult } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Database, Plus, Globe, RefreshCw,
  CheckCircle2, AlertTriangle, CalendarIcon, CalendarDays,
  ChevronDown, ChevronUp, Pencil, Trash2, X, Save, Download, Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getAnimalByNumber } from "@/lib/animal-data";
import { buildXlsx, downloadBlob } from "@/lib/xlsx-export";
import { parseResultsFile, type ImportRow } from "@/lib/xlsx-import";

const WEEKDAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

function dateToFormFields(d: Date) {
  return { year: d.getFullYear(), month: d.getMonth() + 1, date: d.getDate(), day: WEEKDAY_NAMES[d.getDay()] };
}
function toKey(year: number, month: number, date: number) {
  return year + "-" + String(month).padStart(2,"0") + "-" + String(date).padStart(2,"0");
}
function toDateKey(d: Date) {
  return toKey(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// ── AddResultForm ────────────────────────────────────────────────────────────
function AddResultForm({ onAdded }: { onAdded: () => void }) {
  const today = new Date();
  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [calOpen, setCalOpen] = useState(false);
  const [form, setForm] = useState({ ...dateToFormFields(today), lottery_result: "", source: "manual" });
  const [step, setStep] = useState<"form"|"confirm">("form");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const set = (k: string, v: string | number) => setForm(f => ({ ...f, [k]: v }));

  const pickDate = (d: Date | undefined) => {
    if (!d) return;
    setSelectedDate(d);
    setForm(f => ({ ...f, ...dateToFormFields(d) }));
    setCalOpen(false);
  };

  const confirm = () => {
    const val = form.lottery_result.trim().replace(/\D/g, "");
    if (val.length < 1 || val.length > 6) { setError("Result must be 1–6 digits (numbers only)"); return; }
    setForm(f => ({ ...f, lottery_result: val }));
    setError(""); setStep("confirm");
  };

  const submit = async () => {
    setLoading(true); setError("");
    try {
      await api.addResult({ ...form, lottery_result: String(form.lottery_result).padStart(6,"0") });
      setSuccess("Result saved! Predictions auto-scored.");
      setStep("form");
      setForm(f => ({ ...f, lottery_result: "" }));
      onAdded();
    } catch (e: any) { setError(e.message); setStep("form"); }
    finally { setLoading(false); }
  };

  if (step === "confirm") return (
    <div className="space-y-3">
      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
        <p className="text-sm font-semibold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> Confirm before saving
        </p>
        <p className="text-sm text-amber-700 mt-1">
          <span className="font-medium">{form.year}-{String(form.month).padStart(2,"0")}-{String(form.date).padStart(2,"0")} ({form.day})</span>
          {" · "}
          <span className="font-mono font-bold text-base">{String(form.lottery_result).padStart(6,"0")}</span>
        </p>
        <p className="text-xs text-amber-600 mt-1">Verify with the official source before saving.</p>
      </div>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={loading} size="sm" className="bg-green-600 hover:bg-green-700 text-white">
          {loading ? "Saving..." : <><CheckCircle2 className="w-4 h-4 mr-1" />Confirm &amp; Save</>}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setStep("form")}>Back</Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {success && <p className="text-xs text-green-600 font-medium">✓ {success}</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1 min-w-48">
          <Label className="text-xs">Draw Date</Label>
          <Popover open={calOpen} onOpenChange={setCalOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-8 text-sm font-normal justify-start gap-2">
                <CalendarIcon className="w-3.5 h-3.5 text-muted-foreground" />
                {form.year}-{String(form.month).padStart(2,"0")}-{String(form.date).padStart(2,"0")} ({form.day})
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={selectedDate} onSelect={pickDate} initialFocus />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-1 w-36">
          <Label className="text-xs">Result (6 digits)</Label>
          <Input
            value={form.lottery_result}
            inputMode="numeric"
            onChange={e => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              set("lottery_result", digits);
            }}
            placeholder="123456"
            className="h-8 font-mono"
          />
        </div>
        <div className="space-y-1 w-40">
          <Label className="text-xs">Source</Label>
          <select className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={form.source} onChange={e => set("source", e.target.value)}>
            <option value="manual">Manual (confirmed)</option>
            <option value="official">Official website</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </div>
        <Button onClick={confirm} size="sm" className="h-8">
          <Plus className="w-4 h-4 mr-1" /> Add Result
        </Button>
      </div>
    </div>
  );
}

// ── FetchLatest — scrape mthai.com ───────────────────────────────────────────
type FetchedResult = {
  result: string; year: number; month: number; date: number;
  day: string; source: string; fetched_at: string;
};

function FetchLatest({ onDone }: { onDone: () => void }) {
  const [loading, setLoading]   = useState(false);
  const [saving,  setSaving]    = useState(false);
  const [fetched, setFetched]   = useState<FetchedResult | null>(null);
  const [msg,     setMsg]       = useState("");
  const [err,     setErr]       = useState("");

  const doFetch = async () => {
    setLoading(true); setErr(""); setMsg(""); setFetched(null);
    try {
      const data = await api.fetchLatestResult();
      setFetched(data);
    } catch (e: any) {
      setErr(e.message ?? "Failed to fetch from mthai.com");
    } finally {
      setLoading(false);
    }
  };

  const doSave = async () => {
    if (!fetched) return;
    setSaving(true); setMsg("");
    try {
      const res = await api.addResult({
        year:           fetched.year,
        month:          fetched.month,
        date:           fetched.date,
        day:            fetched.day,
        lottery_result: fetched.result,
        source:         "mthai",
      });
      setMsg("✓ " + (res.message ?? "Saved"));
      setFetched(null);
      onDone();
    } catch (e: any) {
      setMsg("Error: " + (e.message ?? "Failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Button
        variant="outline" size="sm" className="h-8"
        onClick={doFetch} disabled={loading}
      >
        {loading
          ? <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
          : <Globe className="w-3 h-3 mr-1" />}
        Fetch Latest
      </Button>

      {fetched && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-3 py-1.5">
          <span className="font-mono font-bold text-green-900 text-base tracking-widest">
            {fetched.result}
          </span>
          <span className="text-xs text-green-700">
            {fetched.year}-{String(fetched.month).padStart(2,"0")}-{String(fetched.date).padStart(2,"0")}
            &nbsp;({fetched.day})
          </span>
          <Button
            size="sm" className="h-6 text-xs px-2"
            onClick={doSave} disabled={saving}
          >
            {saving ? "Saving…" : "Save to DB"}
          </Button>
          <button
            className="text-muted-foreground hover:text-red-500 text-xs leading-none"
            onClick={() => setFetched(null)}
          >✕</button>
        </div>
      )}

      {err && <span className="text-xs text-red-600">{err}</span>}
      {msg && <span className="text-xs text-green-700">{msg}</span>}
    </div>
  );
}

// ── Inline edit row ──────────────────────────────────────────────────────────
function EditRow({
  r, onSave, onCancel,
}: {
  r: LotteryResult;
  onSave: (id: number, lottery_result: string, source: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [result, setResult] = useState(r.lottery_result);
  const [source, setSource] = useState(r.source ?? "manual");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    if (!result.match(/^\d{6}$/)) { setErr("Must be exactly 6 digits"); return; }
    setLoading(true); setErr("");
    try { await onSave(r.id, result, source); }
    catch (e: any) { setErr(e.message ?? "Failed"); setLoading(false); }
  };

  return (
    <tr className="bg-blue-50/60 border-b border-blue-200">
      <td className="py-2 pr-4 font-mono text-xs text-muted-foreground">
        {r.year}-{String(r.month).padStart(2,"0")}-{String(r.date).padStart(2,"0")}
      </td>
      <td className="py-2 pr-4 text-xs">{r.day}</td>
      <td className="py-2 pr-3">
        <div className="flex flex-col gap-1">
          <Input
            value={result}
            maxLength={6}
            onChange={e => setResult(e.target.value.replace(/\D/g,""))}
            className="h-7 w-28 font-mono text-sm font-bold"
            autoFocus
          />
          {err && <p className="text-xs text-red-500">{err}</p>}
        </div>
      </td>
      <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{result.padStart(6,"0").slice(-5)}</td>
      <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{result.padStart(6,"0").slice(-4)}</td>
      <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{result.padStart(6,"0").slice(-3)}</td>
      <td className="py-2 pr-4 font-mono text-xs font-semibold">{result.padStart(6,"0").slice(-2)}</td>
      <td className="py-2 pr-3 text-xs">
        {(() => {
          const a = getAnimalByNumber(parseInt(result.slice(-2) || "0", 10));
          return a ? <span className="text-muted-foreground">{a.emoji} {a.name}</span> : <span className="text-muted-foreground">—</span>;
        })()}
      </td>
      <td className="py-2 pr-3">
        <select
          className="h-7 rounded-md border border-input bg-background px-2 text-xs"
          value={source} onChange={e => setSource(e.target.value)}
        >
          <option value="manual">manual</option>
          <option value="official">official</option>
          <option value="whatsapp">whatsapp</option>
          <option value="csv_import">csv_import</option>
        </select>
      </td>
      <td className="py-2">
        <div className="flex items-center gap-1">
          <Button size="sm" className="h-7 px-2 bg-green-600 hover:bg-green-700 text-white text-xs" onClick={save} disabled={loading}>
            {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <><Save className="w-3 h-3 mr-1" />Save</>}
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onCancel} disabled={loading}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

// ── Delete confirmation row ──────────────────────────────────────────────────
function DeleteRow({
  r, onConfirm, onCancel,
}: {
  r: LotteryResult;
  onConfirm: (id: number) => Promise<void>;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);

  const go = async () => {
    setLoading(true);
    try { await onConfirm(r.id); }
    catch { setLoading(false); }
  };

  return (
    <tr className="bg-red-50/60 border-b border-red-200">
      <td colSpan={10} className="py-3 px-3">
        <div className="flex items-center gap-3 flex-wrap">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
          <span className="text-sm text-red-700 font-medium">
            Delete{" "}
            <span className="font-mono font-bold">{r.lottery_result}</span>
            {" "}on {r.year}-{String(r.month).padStart(2,"0")}-{String(r.date).padStart(2,"0")} ({r.day})?
          </span>
          <span className="text-xs text-red-500">This cannot be undone.</span>
          <div className="flex gap-2 ml-auto">
            <Button size="sm" className="h-7 px-3 bg-red-600 hover:bg-red-700 text-white text-xs" onClick={go} disabled={loading}>
              {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <><Trash2 className="w-3 h-3 mr-1" />Yes, Delete</>}
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-3 text-xs" onClick={onCancel} disabled={loading}>
              Cancel
            </Button>
          </div>
        </div>
      </td>
    </tr>
  );
}

// ── DrawCalendar ─────────────────────────────────────────────────────────────
function DrawCalendar({ results }: { results: LotteryResult[] }) {
  const [month, setMonth] = useState<Date>(new Date());
  const [selected, setSelected] = useState<Date | undefined>();
  const [imgErr, setImgErr] = useState(false);

  const resultMap = useMemo(() => {
    const m: Record<string, LotteryResult> = {};
    results.forEach(r => { m[toKey(r.year, r.month, r.date)] = r; });
    return m;
  }, [results]);

  const drawDates = useMemo(() => Object.keys(resultMap).map(k => new Date(k + "T00:00:00")), [resultMap]);
  const selectedResult = selected ? resultMap[toDateKey(selected)] : null;
  const monthStr = month.getFullYear() + "-" + String(month.getMonth()+1).padStart(2,"0");
  const monthDraws = results
    .filter(r => r.year + "-" + String(r.month).padStart(2,"0") === monthStr)
    .sort((a,b) => a.date - b.date);
  const animal = selectedResult ? getAnimalByNumber(parseInt(selectedResult.lottery_result.slice(-2), 10)) : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-primary" /> Draw Calendar
        </CardTitle>
        <p className="text-xs text-muted-foreground">Green days have a recorded result — click any day to inspect it</p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <Calendar
              mode="single" selected={selected}
              onSelect={d => { setSelected(d); setImgErr(false); }}
              month={month} onMonthChange={setMonth}
              modifiers={{ draw: drawDates }}
              modifiersClassNames={{ draw: "!bg-green-100 !text-green-800 font-semibold rounded-md" }}
              className="w-full [&_.rdp-months]:w-full [&_.rdp-month]:w-full [&_.rdp-table]:w-full"
            />
            <div className="flex items-center gap-4 text-xs text-muted-foreground px-1">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rounded bg-green-100 border border-green-300" /> Draw recorded
              </span>
            </div>
          </div>
          <div className="space-y-4">
            <div className="rounded-lg border p-3 space-y-3 min-h-24">
              <p className="text-xs font-semibold text-muted-foreground">
                {selected ? selected.toLocaleDateString("en-US", { weekday:"long", year:"numeric", month:"long", day:"numeric" }) : "Select a date on the calendar"}
              </p>
              {!selected && <p className="text-sm text-muted-foreground">Click any green day to see its draw result.</p>}
              {selected && !selectedResult && <p className="text-sm text-muted-foreground">No draw recorded for this date.</p>}
              {selectedResult && (
                <div className="space-y-3">
                  <div className="text-center py-3 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Lottery Result</p>
                    <p className="font-mono font-bold text-4xl tracking-widest text-primary">{selectedResult.lottery_result}</p>
                    <p className="text-xs text-muted-foreground mt-1">{selectedResult.day}</p>
                  </div>
                  {animal && (
                    <div className="flex items-center gap-3 p-2 rounded-lg bg-muted/50">
                      {!imgErr
                        ? <img src={"/animals/" + animal.id + ".png"} alt={animal.name} className="w-14 h-14 object-contain rounded" onError={() => setImgErr(true)} />
                        : <div className="w-14 h-14 rounded bg-muted flex items-center justify-center text-2xl">🐾</div>
                      }
                      <div>
                        <p className="font-semibold text-sm">{animal.name}</p>
                        <p className="text-xs text-muted-foreground">{animal.laoName}</p>
                        <p className="text-xs text-muted-foreground">Last 2: <span className="font-mono font-bold">{selectedResult.lottery_result.slice(-2)}</span></p>
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">Source: {selectedResult.source}</p>
                </div>
              )}
            </div>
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
                        onClick={() => { setImgErr(false); setSelected(new Date(r.year + "-" + String(r.month).padStart(2,"0") + "-" + String(r.date).padStart(2,"0") + "T00:00:00")); }}>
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
  );
}

// ── Import from Excel / CSV ──────────────────────────────────────────────────
function ImportResults({ existing, onDone }: { existing: LotteryResult[]; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy]         = useState(false);
  const [error, setError]       = useState("");
  const [fileName, setFileName] = useState("");
  const [toAdd, setToAdd]       = useState<ImportRow[]>([]);
  const [conflicts, setConflicts] = useState<{ row: ImportRow; id: number; old: string; overwrite: boolean }[]>([]);
  const [same, setSame]         = useState(0);
  const [skipped, setSkipped]   = useState<string[]>([]);
  const [open, setOpen]         = useState(false);
  const [progress, setProgress] = useState("");
  const [summary, setSummary]   = useState("");

  const reset = () => { setOpen(false); setToAdd([]); setConflicts([]); setSame(0); setSkipped([]); setError(""); setProgress(""); };

  const onFile = async (file?: File) => {
    if (!file) return;
    reset(); setSummary(""); setBusy(true); setFileName(file.name);
    try {
      const { rows, skipped } = await parseResultsFile(file);
      const byDate = new Map(existing.map(r => [toKey(r.year, r.month, r.date), r]));
      const add: ImportRow[] = []; const conf: typeof conflicts = []; let s = 0;
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(row.date)) { skipped.push("Duplicate date in file: " + row.date); continue; }
        seen.add(row.date);
        const cur = byDate.get(row.date);
        if (!cur) add.push(row);
        else if (String(cur.lottery_result).padStart(6, "0") === row.result) s++;
        else conf.push({ row, id: cur.id, old: String(cur.lottery_result).padStart(6, "0"), overwrite: false });
      }
      setToAdd(add); setConflicts(conf); setSame(s); setSkipped(skipped); setOpen(true);
    } catch (e: any) { setError(e.message ?? "Could not read file"); setOpen(true); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const apply = async () => {
    setBusy(true); setError("");
    let added = 0, updated = 0, failed = 0;
    const ow = conflicts.filter(c => c.overwrite);
    const total = toAdd.length + ow.length;
    let n = 0;
    for (const row of toAdd) {
      setProgress(`Saving ${++n}/${total}…`);
      const d = new Date(row.date + "T00:00:00");
      try {
        await api.addResult({ year: d.getFullYear(), month: d.getMonth() + 1, date: d.getDate(),
          day: WEEKDAY_NAMES[d.getDay()], lottery_result: row.result, source: row.source || "import" });
        added++;
      } catch { failed++; }
    }
    for (const c of ow) {
      setProgress(`Saving ${++n}/${total}…`);
      try { await api.updateResult(c.id, { lottery_result: c.row.result, source: c.row.source || "import" }); updated++; }
      catch { failed++; }
    }
    setBusy(false); setProgress("");
    setSummary(`Imported: ${added} added, ${updated} updated${failed ? `, ${failed} failed` : ""}.`);
    reset(); onDone();
  };

  return (
    <>
      <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      <Button variant="outline" size="sm" className="h-8" disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy && !open ? <RefreshCw className="w-3 h-3 mr-1 animate-spin" /> : <Upload className="w-3 h-3 mr-1" />} Import
      </Button>
      {summary && <span className="text-xs text-green-600 font-medium">✓ {summary}</span>}

      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl border shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 border-b">
              <p className="font-semibold text-sm flex items-center gap-2"><Upload className="w-4 h-4" /> Import preview — {fileName}</p>
              <button onClick={reset} disabled={busy}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-sm">
              {error ? <p className="text-red-600">{error}</p> : (
                <>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-3 rounded-lg border bg-green-50"><p className="text-xl font-bold text-green-700">{toAdd.length}</p><p className="text-xs text-muted-foreground">New draws to add</p></div>
                    <div className="p-3 rounded-lg border bg-amber-50"><p className="text-xl font-bold text-amber-700">{conflicts.length}</p><p className="text-xs text-muted-foreground">Different from DB</p></div>
                    <div className="p-3 rounded-lg border"><p className="text-xl font-bold">{same}</p><p className="text-xs text-muted-foreground">Already identical</p></div>
                  </div>

                  {toAdd.length > 0 && (
                    <div>
                      <p className="font-medium mb-1">New draws (first 10)</p>
                      <div className="font-mono text-xs space-y-0.5">
                        {toAdd.slice(0, 10).map(r => <div key={r.date}>{r.date} · {r.result}</div>)}
                        {toAdd.length > 10 && <div className="text-muted-foreground">… and {toAdd.length - 10} more</div>}
                      </div>
                    </div>
                  )}

                  {conflicts.length > 0 && (
                    <div>
                      <p className="font-medium mb-1">Different values — tick to overwrite the database value</p>
                      <div className="space-y-1">
                        {conflicts.map((c, i) => (
                          <label key={c.id} className="flex items-center gap-2 font-mono text-xs p-1.5 rounded border cursor-pointer">
                            <input type="checkbox" checked={c.overwrite}
                              onChange={e => setConflicts(cs => cs.map((x, j) => j === i ? { ...x, overwrite: e.target.checked } : x))} />
                            {c.row.date} · DB <span className="text-red-600">{c.old}</span> → file <span className="text-green-700">{c.row.result}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {skipped.length > 0 && (
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">{skipped.length} rows skipped (no valid date/result)</summary>
                      <div className="mt-1 space-y-0.5">{skipped.slice(0, 30).map((s, i) => <div key={i}>{s}</div>)}</div>
                    </details>
                  )}
                  <p className="text-xs text-muted-foreground">Nothing is deleted. Existing draws are only changed where you tick the box.</p>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 px-5 py-3 border-t">
              {!error && (
                <Button size="sm" onClick={apply} disabled={busy || (toAdd.length === 0 && !conflicts.some(c => c.overwrite))}
                  className="bg-green-600 hover:bg-green-700 text-white">
                  {busy ? <><RefreshCw className="w-3 h-3 mr-1 animate-spin" />{progress || "Saving…"}</>
                        : <><CheckCircle2 className="w-3.5 h-3.5 mr-1" />Import {toAdd.length + conflicts.filter(c => c.overwrite).length} rows</>}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={reset} disabled={busy}>{error ? "Close" : "Cancel"}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Main Results page ────────────────────────────────────────────────────────
export default function ResultsPage() {
  const [results, setResults] = useState<LotteryResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  // row-level UI state
  const [editingId, setEditingId]   = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [rowMsg, setRowMsg]         = useState<{ id: number; text: string; ok: boolean } | null>(null);
  const [page, setPage]             = useState(0);

  const PAGE_SIZE = 500;

  const load = async () => {
    setLoading(true); setError("");
    try {
      const r = await api.getResults(5000);
      setResults(r.results);
      setTotal(r.total);
    } catch (e: any) {
      setError(e.message ?? "Failed to load results");
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const filtered = results.filter(r =>
    !search ||
    r.lottery_result.includes(search) ||
    String(r.year).includes(search) ||
    r.day.toLowerCase().includes(search.toLowerCase()) ||
    (r.month_name ?? "").toLowerCase().includes(search.toLowerCase())
  );

  // Reset to page 0 whenever search changes
  useEffect(() => { setPage(0); }, [search]);

  const totalPages   = Math.ceil(filtered.length / PAGE_SIZE);
  const pageRows     = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pageStart    = page * PAGE_SIZE + 1;
  const pageEnd      = Math.min((page + 1) * PAGE_SIZE, filtered.length);

  const exportExcel = () => {
    const sorted = [...results].sort((a, b) =>
      toKey(a.year, a.month, a.date).localeCompare(toKey(b.year, b.month, b.date))
    );
    const rows: (string | number)[][] = [
      ["Date", "Year", "Month", "Day of Month", "Weekday", "Result (6 digits)", "Last 2 digits", "Source"],
      ...sorted.map(r => [
        toKey(r.year, r.month, r.date), r.year, r.month, r.date, r.day,
        String(r.lottery_result).padStart(6, "0"),
        String(r.lottery_result).padStart(6, "0").slice(-2),
        r.source,
      ]),
    ];
    downloadBlob(buildXlsx(rows, "Lao Lottery Results"), "Lao_Lottery_Results_" + toDateKey(new Date()) + ".xlsx");
  };

  const handleSave = async (id: number, lottery_result: string, source: string) => {
    await api.updateResult(id, { lottery_result, source });
    setEditingId(null);
    setRowMsg({ id, text: "Updated", ok: true });
    setTimeout(() => setRowMsg(null), 2500);
    await load();
  };

  const handleDelete = async (id: number) => {
    await api.deleteResult(id);
    setDeletingId(null);
    await load();
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Database className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Results</h1>
            <p className="text-sm text-muted-foreground">
              {loading ? "Loading..." : total + " draw results recorded"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <FetchLatest onDone={load} />
          <Button variant="outline" size="sm" className="h-8" onClick={() => { setShowForm(f => !f); setEditingId(null); setDeletingId(null); }}>
            <Plus className="w-3 h-3 mr-1" />
            {showForm ? "Hide Form" : "Add Result"}
            {showForm ? <ChevronUp className="w-3 h-3 ml-1" /> : <ChevronDown className="w-3 h-3 ml-1" />}
          </Button>
          <ImportResults existing={results} onDone={load} />
          <Button variant="outline" size="sm" className="h-8" onClick={exportExcel}disabled={loading || results.length === 0}>
            <Download className="w-3 h-3 mr-1" /> Export Excel
          </Button>
          <Button variant="outline" size="sm" className="h-8" onClick={load} disabled={loading}>
            <RefreshCw className={"w-3 h-3 mr-1 " + (loading ? "animate-spin" : "")} /> Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">Error: {error}</div>
      )}

      {/* Collapsible Add Form */}
      {showForm && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add Draw Result
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AddResultForm onAdded={() => { load(); setShowForm(false); }} />
          </CardContent>
        </Card>
      )}

      {/* Full-width Draw History table */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-sm font-semibold">Draw History</CardTitle>
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search result, day, month..."
              className="h-8 w-52 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground py-10 text-center">Loading results...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-10 text-center">
              {search ? "No results match your search." : "No results recorded yet."}
            </p>
          ) : (
            <>
              <div className="max-h-[560px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-background z-10 border-b">
                    <tr className="text-muted-foreground text-xs">
                      <th className="text-left py-2 pr-4 font-medium">Date</th>
                      <th className="text-left py-2 pr-4 font-medium">Day</th>
                      <th className="text-left py-2 pr-4 font-medium">Result</th>
                      <th className="text-left py-2 pr-3 font-medium">5N</th>
                      <th className="text-left py-2 pr-3 font-medium">4N</th>
                      <th className="text-left py-2 pr-3 font-medium">3N</th>
                      <th className="text-left py-2 pr-4 font-medium">2N</th>
                      <th className="text-left py-2 pr-4 font-medium">Animal</th>
                      <th className="text-left py-2 pr-3 font-medium">Source</th>
                      <th className="text-left py-2 font-medium w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pageRows.map(r => {
                      if (editingId === r.id) {
                        return (
                          <EditRow
                            key={r.id}
                            r={r}
                            onSave={handleSave}
                            onCancel={() => setEditingId(null)}
                          />
                        );
                      }
                      if (deletingId === r.id) {
                        return (
                          <DeleteRow
                            key={r.id}
                            r={r}
                            onConfirm={handleDelete}
                            onCancel={() => setDeletingId(null)}
                          />
                        );
                      }
                      const a = getAnimalByNumber(parseInt(r.lottery_result.slice(-2), 10));
                      const flash = rowMsg?.id === r.id;
                      return (
                        <tr key={r.id} className={cn("transition-colors", flash ? "bg-green-50" : "hover:bg-muted/40")}>
                          <td className="py-2 pr-4 font-mono text-xs text-muted-foreground">
                            {r.year}-{String(r.month).padStart(2,"0")}-{String(r.date).padStart(2,"0")}
                          </td>
                          <td className="py-2 pr-4 text-xs">{r.day}</td>
                          <td className="py-2 pr-4">
                            <span className="font-mono font-bold text-primary text-base tracking-widest">
                              {r.lottery_result}
                            </span>
                            {flash && <span className="ml-2 text-xs text-green-600 font-medium">{rowMsg?.text}</span>}
                          </td>
                          <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{r.lottery_result.slice(-5)}</td>
                          <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{r.lottery_result.slice(-4)}</td>
                          <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{r.lottery_result.slice(-3)}</td>
                          <td className="py-2 pr-4 font-mono text-xs font-semibold text-foreground">{r.lottery_result.slice(-2)}</td>
                          <td className="py-2 pr-4 text-xs">
                            {a ? (
                              <span>{a.emoji} {a.name}<span className="text-muted-foreground">/{a.laoName}</span></span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <Badge variant="outline" className="text-xs py-0 px-1.5">{r.source}</Badge>
                          </td>
                          <td className="py-2">
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                title="Edit this result"
                                onClick={() => { setEditingId(r.id); setDeletingId(null); }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50"
                                title="Delete this result"
                                onClick={() => { setDeletingId(r.id); setEditingId(null); }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Pagination controls */}
              {filtered.length > PAGE_SIZE && (
                <div className="flex items-center justify-between mt-3 pt-3 border-t">
                  <p className="text-xs text-muted-foreground">
                    Showing <span className="font-medium">{pageStart}–{pageEnd}</span> of{" "}
                    <span className="font-medium">{filtered.length}</span> results
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline" size="sm" className="h-7 px-3 text-xs"
                      onClick={() => setPage(p => Math.max(0, p - 1))}
                      disabled={page === 0}
                    >
                      ← Prev
                    </Button>
                    <span className="text-xs text-muted-foreground px-1">
                      Page {page + 1} / {totalPages}
                    </span>
                    <Button
                      variant="outline" size="sm" className="h-7 px-3 text-xs"
                      onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                      disabled={page >= totalPages - 1}
                    >
                      Next →
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Calendar below */}
      {!loading && results.length > 0 && <DrawCalendar results={results} />}
    </div>
  );
}

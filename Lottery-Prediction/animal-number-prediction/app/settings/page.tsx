"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { api, BackupStatus, RestoreReport } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Settings2, Globe, Save, RefreshCw,
  AlertTriangle, CheckCircle2, BookOpen,
  Download, Upload, Database, HardDrive, ShieldCheck,
} from "lucide-react";

// ── General Settings card ─────────────────────────────────────────────────────
function GeneralSettings({ settings, onChange }: {
  settings: Record<string, string>;
  onChange: (k: string, v: string) => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Settings2 className="w-4 h-4" /> General
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <Label className="text-xs">Monthly Budget Limit (LAK)</Label>
          <Input
            type="number"
            value={settings.monthly_budget_lak ?? "1000000"}
            onChange={e => onChange("monthly_budget_lak", e.target.value)}
            className="h-8 font-mono"
          />
          <p className="text-xs text-muted-foreground">Maximum investment per month. Triggers a warning when exceeded.</p>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Lottery Result Time (Laos, HH:MM)</Label>
          <Input
            type="text"
            value={settings.result_time_lao ?? "20:30"}
            onChange={e => onChange("result_time_lao", e.target.value)}
            className="h-8 font-mono w-32"
            placeholder="20:30"
          />
          <p className="text-xs text-muted-foreground">Results are announced at this time (UTC+7). Feedback unlocks after this.</p>
        </div>

        {/* ── Prediction defaults ── */}
        <div className="pt-2 border-t">
          <p className="text-xs font-semibold mb-3 text-muted-foreground uppercase tracking-wide">Prediction Defaults</p>

          {/* Model selection */}
          <div className="space-y-1 mb-4">
            <Label className="text-xs">Default Model</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([
                { val: "hybrid",  label: "Hybrid",        sub: "ARIMA + LSTM",        color: "rgba(168,85,247,0.25)", border: "rgba(168,85,247,0.5)", text: "#a855f7" },
                { val: "bilstm",  label: "BiLSTM",        sub: "4-layer BiLSTM",      color: "rgba(59,130,246,0.2)",  border: "rgba(59,130,246,0.5)",  text: "#3b82f6" },
                { val: "both",    label: "Both",          sub: "Side-by-side",        color: "rgba(99,102,241,0.15)", border: "rgba(99,102,241,0.4)",  text: "#6366f1" },
                { val: "darts",   label: "Darts",         sub: "LightGBM",            color: "rgba(16,185,129,0.15)", border: "rgba(16,185,129,0.5)",  text: "#059669" },
              ] as const).map(({ val, label, sub, color, border, text }) => (
                <button key={val}
                  onClick={() => onChange("default_model", val)}
                  className="flex flex-col items-start px-3 py-2.5 rounded-xl border text-left transition-all duration-150"
                  style={(settings.default_model ?? "hybrid") === val
                    ? { background: color, border: `1px solid ${border}`, color: text }
                    : { border: "1px solid var(--border)", color: "var(--muted-foreground)" }}>
                  <span className="text-xs font-bold">{label}</span>
                  <span className="text-[10px] opacity-70">{sub}</span>
                  {(settings.default_model ?? "hybrid") === val && (
                    <span className="text-[9px] font-semibold mt-0.5 opacity-80">✓ Active</span>
                  )}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Controls Stages 3–7 in the Predictions pipeline. No model beats luck in testing.</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Default Variation</Label>
              <div className="flex gap-2">
                {["0.0", "0.1", "0.2", "0.3"].map(v => (
                  <button
                    key={v}
                    onClick={() => onChange("default_variation", v)}
                    className={`px-3 py-1.5 text-xs rounded-lg border font-mono transition-all duration-150 ${
                      (settings.default_variation ?? "0.1") === v
                        ? "text-white border-transparent"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                    style={(settings.default_variation ?? "0.1") === v ? {
                      background: "linear-gradient(135deg, #f472b6, #e879f9)",
                      boxShadow: "0 2px 8px rgba(244,114,182,0.35)",
                    } : {}}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">0 = deterministic · 0.3 = diverse. Applied on the Predictions page.</p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Default Backtest Period</Label>
              <div className="flex gap-2 flex-wrap">
                {["1 Month", "3 Months", "6 Months", "1 Year", "2 Years", "All Data"].map(v => (
                  <button
                    key={v}
                    onClick={() => onChange("default_backtest_period", v)}
                    className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-150 ${
                      (settings.default_backtest_period ?? "1 Year") === v
                        ? "text-white border-transparent"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                    style={(settings.default_backtest_period ?? "1 Year") === v ? {
                      background: "linear-gradient(135deg, #a855f7, #6366f1)",
                      boxShadow: "0 2px 8px rgba(168,85,247,0.35)",
                    } : {}}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Default period selected when opening the Training — Model Evaluation section.</p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Default Prediction Count</Label>
              <div className="flex gap-2">
                {["3", "5", "7", "10"].map(v => (
                  <button
                    key={v}
                    onClick={() => onChange("default_pred_count", v)}
                    className={`px-3 py-1.5 text-xs rounded-lg border font-mono transition-all duration-150 ${
                      (settings.default_pred_count ?? "5") === v
                        ? "text-white border-transparent"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                    style={(settings.default_pred_count ?? "5") === v ? {
                      background: "linear-gradient(135deg, #f472b6, #e879f9)",
                      boxShadow: "0 2px 8px rgba(244,114,182,0.35)",
                    } : {}}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Number of predictions generated per model per session.</p>
            </div>
          </div>
        </div>

        {/* ── Analytics defaults ── */}
        <div className="pt-2 border-t">
          <p className="text-xs font-semibold mb-3 text-muted-foreground uppercase tracking-wide">Analytics Defaults</p>
          <div className="space-y-1">
            <Label className="text-xs">Default Time Filter</Label>
            <div className="flex gap-2 flex-wrap">
              {[["90", "3 months"], ["180", "6 months"], ["365", "1 year"], ["730", "2 years"], ["0", "All"]].map(([val, lbl]) => (
                <button
                  key={val}
                  onClick={() => onChange("default_analytics_days", val)}
                  className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-150 ${
                    (settings.default_analytics_days ?? "365") === val
                      ? "text-white border-transparent"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                  style={(settings.default_analytics_days ?? "365") === val ? {
                    background: "linear-gradient(135deg, #f472b6, #e879f9)",
                    boxShadow: "0 2px 8px rgba(244,114,182,0.35)",
                  } : {}}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Default time range shown when opening the Analytics page.</p>
          </div>
          <div className="space-y-1 mt-3">
            <Label className="text-xs">Default Markov Chain Mode</Label>
            <div className="flex gap-2 flex-wrap">
              {([
                ["last_digit",    "Last Digit",    "10×10 heatmap (0–9)"],
                ["last_2_digits", "Last 2 Digits", "Animal number matrix"],
                ["animal",        "Animal",        "Top-5 successors"],
              ] as const).map(([val, lbl, desc]) => (
                <button
                  key={val}
                  onClick={() => onChange("default_markov_mode", val)}
                  className={`flex flex-col items-start px-3 py-2 rounded-xl border text-left transition-all duration-150 ${
                    (settings.default_markov_mode ?? "last_digit") === val
                      ? "border-transparent text-white"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                  style={(settings.default_markov_mode ?? "last_digit") === val ? {
                    background: "linear-gradient(135deg, #f472b6, #e879f9)",
                    boxShadow: "0 2px 8px rgba(244,114,182,0.35)",
                  } : {}}
                >
                  <span className="text-xs font-semibold">{lbl}</span>
                  <span className="text-[10px] opacity-70">{desc}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Default view when opening the Markov Chain section in Analytics.</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Internet Research settings card ──────────────────────────────────────────
function ResearchSettings({ settings, onChange }: {
  settings: Record<string, string>;
  onChange: (k: string, v: string) => void;
}) {
  const enabled = settings.research_enabled === "true";
  const provider = settings.research_provider ?? "duckduckgo";

  const SOURCES = [
    { key: "source_official",  label: "Official Lottery Sites", icon: "🏛️", trust: "High" },
    { key: "source_news",      label: "News Websites",          icon: "📰", trust: "Medium" },
    { key: "source_facebook",  label: "Facebook Public Pages",  icon: "📘", trust: "Low" },
    { key: "source_telegram",  label: "Telegram Channels",      icon: "✈️", trust: "Low" },
    { key: "source_community", label: "Community Forums",       icon: "💬", trust: "Low" },
  ];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Globe className="w-4 h-4" /> Internet Research
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Powers the Community Intelligence panel on the Predictions page — hot numbers, tips &amp; trending discussions.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Master toggle */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium">Enable Internet Research</p>
            <p className="text-xs text-muted-foreground">Fetch real-time lottery tips from public sources</p>
          </div>
          <Switch
            checked={enabled}
            onCheckedChange={v => onChange("research_enabled", String(v))}
          />
        </div>

        {enabled && (
          <>
            {/* Search provider */}
            <div className="space-y-1">
              <Label className="text-xs">Search Provider</Label>
              <div className="flex gap-2">
                {["duckduckgo", "serpapi"].map(p => (
                  <button
                    key={p}
                    onClick={() => onChange("research_provider", p)}
                    className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                      provider === p
                        ? "bg-primary text-primary-foreground border-primary"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {p === "duckduckgo" ? "DuckDuckGo (free)" : "SerpAPI (paid)"}
                  </button>
                ))}
              </div>
              {provider === "serpapi" && (
                <div className="space-y-1 mt-2">
                  <Label className="text-xs">SerpAPI Key</Label>
                  <Input
                    type="password"
                    value={settings.serpapi_key ?? ""}
                    onChange={e => onChange("serpapi_key", e.target.value)}
                    placeholder="your_serpapi_key_here"
                    className="h-8 font-mono text-xs"
                  />
                  <p className="text-xs text-muted-foreground">
                    Get a free key at{" "}
                    <a href="https://serpapi.com" target="_blank" rel="noreferrer" className="text-primary underline">
                      serpapi.com
                    </a>{" "}
                    (100 free searches/month).
                  </p>
                </div>
              )}
            </div>

            {/* Source toggles */}
            <div className="space-y-2">
              <Label className="text-xs">Sources to Search</Label>
              {SOURCES.map(({ key, label, icon, trust }) => (
                <div key={key} className="flex items-center justify-between py-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{icon}</span>
                    <div>
                      <p className="text-xs">{label}</p>
                      <p className="text-[10px] text-muted-foreground">Trust: {trust}</p>
                    </div>
                  </div>
                  <Switch
                    checked={settings[key] !== "false"}
                    onCheckedChange={v => onChange(key, String(v))}
                  />
                </div>
              ))}
            </div>

            {/* How it works */}
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-800 space-y-1">
              <p className="font-semibold flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> How it works</p>
              <p>Before each draw, the system searches enabled sources for recent Lao lottery discussions.
              Results are deduplicated and scored by source trust level, then shown in the Community Intelligence panel.</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Backup & Restore card ─────────────────────────────────────────────────────
function BackupCard() {
  const [status,      setStatus]      = useState<BackupStatus | null>(null);
  const [statusErr,   setStatusErr]   = useState("");
  const [downloading, setDownloading] = useState(false);
  const [restoring,   setRestoring]   = useState(false);
  const [report,      setReport]      = useState<RestoreReport | null>(null);
  const [restoreErr,  setRestoreErr]  = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.getBackupStatus()
      .then(setStatus)
      .catch(e => setStatusErr(e.message ?? "Could not load backup status"));
  }, []);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const blob = await api.downloadBackup();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      const ts   = new Date().toISOString().slice(0, 10);
      a.href     = url;
      a.download = `lottery-backup-${ts}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Download failed";
      setStatusErr(msg);
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setRestoreErr("");
    setReport(null);
    try {
      const r = await api.restoreBackup(file);
      setReport(r);
      api.getBackupStatus().then(setStatus).catch(() => {});
    } catch (err: unknown) {
      setRestoreErr(err instanceof Error ? err.message : "Restore failed");
    } finally {
      setRestoring(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const totalRows = status
    ? Object.values(status.tables).reduce<number>((s, v) => s + (v ?? 0), 0)
    : 0;
  const modelCount = status
    ? Object.values(status.models).filter(Boolean).length
    : 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-blue-500" /> Backup &amp; Restore
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Download a ZIP of all lottery results, budget records, play log,
          settings, and trained model files. Run this before rebuilding Docker.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">

        {/* Current status summary */}
        {statusErr ? (
          <div className="flex items-center gap-2 text-xs text-amber-700 p-2 rounded bg-amber-50 border border-amber-100">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {statusErr}
          </div>
        ) : status ? (
          <div className="grid grid-cols-2 gap-3">
            {/* DB rows */}
            <div className="p-3 rounded-lg bg-muted space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-primary" /> Database
              </p>
              {Object.entries(status.tables).map(([tbl, cnt]) => (
                <div key={tbl} className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground capitalize">{tbl.replace(/_/g, " ")}</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5">
                    {cnt === null ? "—" : cnt.toLocaleString()}
                  </Badge>
                </div>
              ))}
              <div className="border-t pt-1 flex items-center justify-between text-xs font-semibold">
                <span>Total rows</span>
                <span className="text-primary">{totalRows.toLocaleString()}</span>
              </div>
            </div>

            {/* Model files */}
            <div className="p-3 rounded-lg bg-muted space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-primary" /> Model Files
              </p>
              {Object.entries(status.models).map(([fname, info]) => (
                <div key={fname} className="text-xs space-y-0.5">
                  <div className="flex items-center gap-1">
                    {info
                      ? <CheckCircle2 className="w-3 h-3 text-green-600 shrink-0" />
                      : <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />}
                    <span className="font-mono">{fname}</span>
                  </div>
                  {info && (
                    <p className="text-muted-foreground pl-4">
                      {info.size_kb} KB · {new Date(info.modified).toLocaleDateString()}
                    </p>
                  )}
                  {!info && <p className="text-amber-600 pl-4">Not found — train first</p>}
                </div>
              ))}
              <div className="border-t pt-1 text-xs text-muted-foreground">
                {modelCount} of {Object.keys(status.models).length} files ready
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Loading backup status…</p>
        )}

        {/* What is backed up */}
        <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-800 space-y-1">
          <p className="font-semibold flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Backup includes</p>
          <p>• Lottery draw results (all years)</p>
          <p>• Budget records &amp; win entries</p>
          <p>• Play log &amp; prediction history</p>
          <p>• App settings &amp; feedback data</p>
          <p>• Trained AI model weights &amp; scaler</p>
        </div>

        {/* Download */}
        <div className="space-y-2">
          <Button onClick={handleDownload} disabled={downloading} className="w-full">
            {downloading
              ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Creating backup…</>
              : <><Download className="w-4 h-4 mr-2" /> Download Backup (.zip)</>}
          </Button>
          <p className="text-[10px] text-muted-foreground text-center">
            Run this before <code className="bg-muted px-1 rounded">docker-compose build --no-cache api</code>
          </p>
        </div>

        {/* Restore */}
        <div className="space-y-2 border-t pt-4">
          <p className="text-xs font-semibold">Restore from backup</p>
          <p className="text-xs text-muted-foreground">
            Upload a <code className="bg-muted px-1 rounded">.zip</code> backup file.
            Existing rows are kept — missing rows are re-inserted. Safe to run on a live database.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            variant="outline"
            onClick={() => fileRef.current?.click()}
            disabled={restoring}
            className="w-full"
          >
            {restoring
              ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Restoring…</>
              : <><Upload className="w-4 h-4 mr-2" /> Upload &amp; Restore (.zip)</>}
          </Button>

          {restoreErr && (
            <div className="flex items-start gap-2 text-xs text-red-700 p-2 rounded bg-red-50 border border-red-200">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {restoreErr}
            </div>
          )}

          {report && (
            <div className="space-y-2 p-3 rounded-lg bg-green-50 border border-green-200 text-xs text-green-900">
              <p className="font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Restore complete
              </p>
              {report.backup_created_at && (
                <p className="text-muted-foreground">
                  Backup created: {new Date(report.backup_created_at).toLocaleString()}
                </p>
              )}
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                <span>Rows added:</span>
                <span className="font-mono font-bold">{report.sql_statements_applied}</span>
                <span>Already there:</span>
                <span className="font-mono">{report.sql_statements_skipped}</span>
                <span>Rows that failed:</span>
                <span className="font-mono">{report.rows_failed}</span>
                <span>Model files restored:</span>
                <span className="font-mono">{report.models_restored.join(", ") || "none"}</span>
                {report.model_reloaded !== undefined && (
                  <>
                    <span>Model hot-reloaded:</span>
                    <span>{report.model_reloaded ? "✅ yes" : "⚠️ no"}</span>
                  </>
                )}
              </div>
              {report.warnings.length > 0 && (
                <div className="border-t pt-1 text-amber-800">
                  {report.warnings.slice(0, 5).map((w, i) => <p key={i}>{w}</p>)}
                  {report.warnings.length > 5 && <p>…and {report.warnings.length - 5} more</p>}
                </div>
              )}
              {report.tables_restored && Object.keys(report.tables_restored).length > 0 && (
                <div className="border-t pt-1">
                  <p className="font-medium mb-0.5">Rows in database after restore:</p>
                  {Object.entries(report.tables_restored).map(([t, n]) => (
                    <div key={t} className="flex justify-between">
                      <span className="text-muted-foreground capitalize">{t.replace(/_/g, " ")}</span>
                      <span className="font-mono">{n?.toLocaleString() ?? "—"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Main Settings Page ────────────────────────────────────────────────────────
export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);
  const [saved,    setSaved]    = useState(false);
  const [error,    setError]    = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getSettings();
      setSettings(res.settings ?? {});
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleChange = useCallback((k: string, v: string) => {
    setSettings(prev => ({ ...prev, [k]: v }));
    setSaved(false);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api.updateSettings(settings);
      setSettings(res.settings ?? settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Settings</h1>
          <p className="text-sm text-muted-foreground">Configure your prediction system preferences</p>
        </div>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Saved
            </span>
          )}
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Reload
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || loading}>
            {saving
              ? <><RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Saving…</>
              : <><Save className="w-3.5 h-3.5 mr-1.5" /> Save Changes</>}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 p-3 rounded-lg bg-red-50 border border-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
          <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Loading settings…
        </div>
      ) : (
        <div className="space-y-5">
          <GeneralSettings  settings={settings} onChange={handleChange} />
          <ResearchSettings settings={settings} onChange={handleChange} />
          <BackupCard />
        </div>
      )}
    </div>
  );
}

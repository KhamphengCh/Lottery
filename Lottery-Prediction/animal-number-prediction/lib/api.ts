/**
 * Typed API client for the Lao Lottery FastAPI backend.
 * Base URL is configured via NEXT_PUBLIC_API_URL (.env.local).
 */

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── Generic fetch helper ──────────────────────────────────────────────────────

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    // FastAPI validation errors return detail as an array; stringify safely
    const detail = err.detail;
    const msg = typeof detail === "string"
      ? detail
      : Array.isArray(detail)
        ? detail.map((d: { msg?: string; loc?: string[] }) => `${d.loc?.join(".")}: ${d.msg}`).join("; ")
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

// ── Types (mirrors Pydantic schemas) ─────────────────────────────────────────

export interface LotteryResult {
  id: number;
  year: number;
  month: number;
  month_name: string | null;
  date: number;
  day: string;
  lottery_result: string;
  source: string;
  created_at: string | null;
}

export interface ResultsListResponse {
  total: number;
  results: LotteryResult[];
}

export interface ResultStatsResponse {
  total_results: number;
  earliest_date: string | null;
  latest_date: string | null;
  years_covered: number;
}

export interface SixDigitPrediction {
  rank: number;
  predicted_number: string;
  digits: number[];
  variation_used: number;
}

export interface AnimalPrediction {
  rank: number;
  last_two_digits: number;
  last_two_display: string;
  animal_id: number;
  animal_name: string;
  animal_thai_name: string;
  variation_used: number;
}

export interface GeneratePredictionResponse {
  model_type: string;
  generated_at: string;
  six_digit_predictions?: SixDigitPrediction[];
  animal_predictions?: AnimalPrediction[];
  saved_ids?: number[];
}

export interface PredictionRecord {
  id: number;
  prediction_date: string;
  prediction_type: string;
  predicted_value: string;
  animal_id: number | null;
  animal_name: string | null;
  variation_used: number | null;
  model_version: string | null;
}

export interface TrainingStatus {
  model_type: string;
  is_training: boolean;
  is_trained: boolean;
  progress_pct: number;
  current_epoch: number;
  total_epochs: number;
  last_loss: number | null;
  last_val_loss: number | null;
  train_loss_history: number[];
  val_loss_history: number[];
  eval_animal_acc: number | null;
  eval_exact_acc: number | null;
  eval_samples: number;
  eval_animal_luck: number | null;
  eval_verdict: LuckScore["verdict"] | null;
  improvement_score: number | null;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface ModelInfoResponse {
  six_digit: TrainingStatus;
  animal: TrainingStatus;
  hybrid?: TrainingStatus;
  darts?: TrainingStatus;
}

/** Prediction hits next to what pure luck gives for the same number of draws. */
export interface LuckScore {
  hits: number;
  samples: number;
  acc_pct: number;
  luck_pct: number;
  luck_hits: number;
  luck_low: number;
  luck_high: number;
  verdict: "same_as_luck" | "above_luck" | "below_luck" | "no_data";
}

type LuckRange = Pick<LuckScore, "luck_pct" | "luck_hits" | "luck_low" | "luck_high">;

export interface ModelComparison {
  samples: number;
  from_date: string;
  to_date: string;
  luck: { animal: LuckRange; last2: LuckRange };
  models: Array<{ model: string; animal: LuckScore; last2: LuckScore; note: string }>;
  errors: string[];
}

export type EvalModel = "six_digit" | "hybrid" | "darts";

export interface EvaluationResult {
  stage: number;
  label: string;
  samples: number;
  animal_acc_pct: number;
  exact_acc_pct: number;
  animal_hits: number;
  exact_hits: number;
  animal: LuckScore;
  last2: LuckScore;
  unseen: { samples: number; animal: LuckScore; last2: LuckScore };
  fit_through: string | null;
  details: Array<{
    date: string;
    actual: string;
    predicted: string;
    animal_match: boolean;
    last2_match: boolean;
    exact_match: boolean;
  }>;
}

export interface ImprovementAdvice {
  stage: number;
  label: string;
  improvement_score: number;
  total_feedback: number;
  feedback_acc_pct: number | null;
  recent_acc_pct: number | null;
  total_data_rows: number;
  latest_draw: string | null;
  recommendations: string[];
  actions: string[];
}

export interface FeedbackStats {
  total_feedbacks: number;
  exact_matches: number;
  animal_matches: number;
  partial_matches: number;
  misses: number;
  accuracy_rate: number;
  current_learning_rate: number;
}

export interface BudgetRecord {
  id: number;
  amount_lak: number;
  note: string | null;
  record_date: string;
  created_at: string;
}

export interface BudgetStatus {
  month: string;
  monthly_limit_lak: number;
  spent_lak: number;
  remaining_lak: number;
  usage_pct: number;
  status: "safe" | "warning" | "exceeded";
  records: BudgetRecord[];
}

export interface BudgetHistoryEntry {
  month: string;
  total_lak: number;
  limit_lak: number;
  usage_pct: number;
  num_entries: number;
}

export interface WinRecord {
  id: number;
  prediction_id: number | null;
  amount_won_lak: number;
  note: string | null;
  win_date: string;
  created_at: string;
}

export interface AnalyticsHistoryResponse {
  total: number;
  draws: Array<{
    year: number; month: number; date: number; day: string;
    lottery_result: string; draw_date: string;
    last_two_digits: number; last_two_display: string;
    animal_id: number; animal_name: string; animal_thai: string;
  }>;
}

export interface DigitFrequency {
  digit: number;
  position: number;
  count: number;
  frequency_pct: number;
}

export interface AnalyticsFrequencyResponse {
  period_days: number;
  total_draws: number;
  digit_frequencies: DigitFrequency[];
}

export interface HotColdNumber {
  value: string;
  count: number;
  last_seen: string | null;
  status: "hot" | "warm" | "cold";
}

export interface AnalyticsHotColdResponse {
  period_days: number;
  hot_numbers: HotColdNumber[];
  cold_numbers: HotColdNumber[];
  hot_animals: Array<{ animal_id: number; animal_name: string; animal_thai: string; count: number }>;
  cold_animals: Array<{ animal_id: number; animal_name: string; animal_thai: string; count: number }>;
}

export interface HealthResponse {
  ok: boolean;
  db: boolean;
  six_digit_model: boolean;
  animal_model: boolean;
}

export interface PlayRecord {
  id:             number;
  play_date:      string;
  play_type:      "animal" | "six_digit";
  numbers_played: string;
  amount_lak:     number;
  actual_result:  string | null;
  outcome:        "win" | "lose" | "pending";
  winnings_lak:   number;
  note:           string | null;
  created_at:     string;
}

export interface PlaySummary {
  period_days:     number;
  total_plays:     number;
  total_spent_lak: number;
  total_won_lak:   number;
  net_profit_lak:  number;
  wins:            number;
  losses:          number;
  pending:         number;
  win_rate_pct:    number;
  roi_pct:         number;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  query: string;
  trust: "high" | "medium" | "low";
}

export interface ResearchResponse {
  searched_at: string;
  date_queried: string | null;
  provider: string;
  queries: string[];
  results: SearchResult[];
  warning: string | null;
}

export interface ResearchStatus {
  enabled: boolean;
  provider: string;
  api_key_set: boolean;
  sources: {
    official: boolean;
    facebook: boolean;
    telegram: boolean;
    news: boolean;
    community: boolean;
  };
}

export interface BackupStatus {
  tables: Record<string, number | null>;
  models: Record<string, { size_kb: number; modified: string } | null>;
}

export interface RestoreReport {
  backup_created_at?: string;
  sql_statements_applied: number;
  sql_statements_skipped: number;
  rows_failed: number;
  tables_restored: Record<string, number>;
  models_restored: string[];
  model_reloaded?: boolean;
  warnings: string[];
}

// ── Monitoring types ──────────────────────────────────────────────────────────

export interface FeatureDrift {
  feature: string;
  position: number;
  reference_mean: number;
  current_mean: number;
  drift_score: number;
  drifted: boolean;
}

export interface DriftReport {
  generated_at: string;
  reference_rows: number;
  current_rows: number;
  dataset_drift: boolean;
  drifted_features: number;
  total_features: number;
  features: FeatureDrift[];
  recommendation: string;
  evidently_available: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | "unknown";
  value: string | null;
  detail: string;
}

export interface ChecklistResponse {
  generated_at: string;
  overall: "healthy" | "warning" | "critical";
  items: ChecklistItem[];
}

export interface AccuracyPoint {
  draw_index: number;
  draw_date: string | null;
  lottery_result: string;
  animal_match: boolean;
  rolling_animal_acc: number;
}

export interface AccuracyTrendResponse {
  window: number;
  total_draws: number;
  overall_animal_acc: number;
  luck_animal_acc: number;
  verdict: LuckScore["verdict"];
  points: AccuracyPoint[];
}

export interface FineTuneResponse {
  message: string;
  epochs: number;
  learning_rate: number;
  started_at: string;
}

// ── API methods ───────────────────────────────────────────────────────────────

export const api = {

  // ── Health ──────────────────────────────────────────────────────────────────
  health: () => request<HealthResponse>("/health"),

  // ── Results ─────────────────────────────────────────────────────────────────
  getResults: (limit = 100, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (startDate) params.set("start_date", startDate);
    if (endDate)   params.set("end_date",   endDate);
    return request<ResultsListResponse>(`/api/results?${params}`);
  },
  getResultStats: (days = 365) =>
    request<ResultStatsResponse>(`/api/results/stats?days=${days}`),
  addResult: (body: {
    year: number; month: number; date: number;
    day: string; lottery_result: string; source?: string;
  }) => request<{ message: string }>("/api/results", { method: "POST", body: JSON.stringify(body) }),
  updateResult: (id: number, body: { lottery_result?: string; source?: string; day?: string }) =>
    request<{ message: string }>(`/api/results/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteResult: (id: number) =>
    request<{ message: string }>(`/api/results/${id}`, { method: "DELETE" }),
  fetchLatestResult: () =>
    request<{ result: string; year: number; month: number; date: number; day: string; source: string; fetched_at: string }>("/api/results/fetch-latest"),

  // ── Predictions ─────────────────────────────────────────────────────────────
  generatePredictions: (body: {
    model_type: "six_digit" | "animal" | "hybrid" | "darts";
    count: number;
    variation: number;
    save_to_db: boolean;
  }) => request<GeneratePredictionResponse>("/api/predictions/generate", {
    method: "POST", body: JSON.stringify(body),
  }),
  getPredictions: (modelType?: string, limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (modelType) params.set("model_type", modelType);
    return request<{ total: number; predictions: PredictionRecord[] }>(`/api/predictions?${params}`);
  },
  deletePrediction: (id: number) =>
    request<{ message: string }>(`/api/predictions/${id}`, { method: "DELETE" }),

  // ── Training ─────────────────────────────────────────────────────────────────
  startTraining: (body: {
    model_type: "six_digit" | "animal" | "hybrid" | "darts";
    epochs: number;
    batch_size: number;
    learning_rate: number;
  }) => request<{ message: string }>("/api/training/start", {
    method: "POST", body: JSON.stringify(body),
  }),
  stopTraining: (modelType: "six_digit" | "hybrid" = "six_digit") =>
    request<{ message: string }>(`/api/training/stop?model_type=${modelType}`, { method: "POST" }),
  getTrainingStatus: (modelType: "six_digit" | "animal" | "hybrid" | "darts" = "six_digit") =>
    request<TrainingStatus>(`/api/training/status?model_type=${modelType}`),
  getModelInfo: () =>
    request<ModelInfoResponse>("/api/training/model-info"),
  evaluateModel: (draws = 30, signal?: AbortSignal, modelType: EvalModel = "six_digit") =>
    request<EvaluationResult>(`/api/training/evaluate?draws=${draws}&model_type=${modelType}`, { signal }),
  compareModels: (draws = 300) =>
    request<ModelComparison>(`/api/training/compare?draws=${draws}`),
  getImprovementAdvice: () =>
    request<ImprovementAdvice>("/api/training/improvement"),

  // ── Feedback ─────────────────────────────────────────────────────────────────
  submitFeedback: (body: {
    prediction_id: number;
    feedback_type: "exact" | "nearly" | "failed" | "miss";
    actual_result?: string;
    notes?: string;
  }) => request<{ message: string }>("/api/feedback", {
    method: "POST", body: JSON.stringify(body),
  }),
  getFeedbackStats: () =>
    request<FeedbackStats>("/api/feedback/stats"),

  // ── Analytics ────────────────────────────────────────────────────────────────
  getAnalyticsHistory: (limit = 50, days?: number) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (days) params.set("days", String(days));
    return request<AnalyticsHistoryResponse>(`/api/analytics/history?${params}`);
  },
  getFrequency: (days = 365, position?: number) => {
    const params = new URLSearchParams({ days: String(days) });
    if (position != null) params.set("position", String(position));
    return request<AnalyticsFrequencyResponse>(`/api/analytics/frequency?${params}`);
  },
  getAnalyticsFrequency: (days = 365) =>
    request<AnalyticsFrequencyResponse>(`/api/analytics/frequency?days=${days}`),
  getHotCold: (days = 90) =>
    request<AnalyticsHotColdResponse>(`/api/analytics/hot-cold?days=${days}`),
  getAnalyticsHotCold: (days = 90) =>
    request<AnalyticsHotColdResponse>(`/api/analytics/hot-cold?days=${days}`),

  // ── Budget ───────────────────────────────────────────────────────────────────
  getBudgetStatus: (month?: string) => {
    const params = new URLSearchParams();
    if (month) params.set("month", month);
    return request<BudgetStatus>(`/api/budget/status?${params}`);
  },
  recordSpend: (body: { amount_lak: number; note?: string; record_date?: string }) =>
    request<{ message: string }>("/api/budget/record", {
      method: "POST", body: JSON.stringify(body),
    }),
  getBudgetHistory: (months = 12) =>
    request<{ months: BudgetHistoryEntry[] }>(`/api/budget/history?months=${months}`),
  recordWin: (body: { amount_won_lak: number; note?: string; win_date?: string; prediction_id?: number }) =>
    request<{ message: string }>("/api/budget/win", {
      method: "POST", body: JSON.stringify(body),
    }),
  getWins: (limit = 50) =>
    request<{ total: number; wins: WinRecord[] }>(`/api/budget/wins?limit=${limit}`),

  // ── Play Log ─────────────────────────────────────────────────────────────────
  logPlay: (body: {
    play_date?: string;
    play_type?: "animal" | "six_digit";
    numbers_played: string;
    amount_lak: number;
    note?: string;
  }) => request<{ message: string; id: number }>("/api/plays", {
    method: "POST", body: JSON.stringify(body),
  }),
  getPlays: (limit = 200, outcome?: string, playDate?: string, dateFrom?: string, dateTo?: string) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (outcome)  params.set("outcome",   outcome);
    if (playDate) params.set("play_date", playDate);
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo)   params.set("date_to",   dateTo);
    return request<{ total: number; plays: PlayRecord[] }>(`/api/plays?${params}`);
  },
  updatePlay: (id: number, body: Partial<Pick<PlayRecord,
    "actual_result" | "outcome" | "winnings_lak" | "note" | "numbers_played" | "amount_lak"
  >>) => request<{ message: string }>(`/api/plays/${id}`, {
    method: "PUT", body: JSON.stringify(body),
  }),
  deletePlay: (id: number) =>
    request<{ message: string }>(`/api/plays/${id}`, { method: "DELETE" }),
  getPlaySummary: (days = 30) =>
    request<PlaySummary>(`/api/plays/summary?days=${days}`),

  // ── Backup / Restore ─────────────────────────────────────────────────────────
  getBackupStatus: () =>
    request<BackupStatus>("/api/backup/status"),
  downloadBackup: async (): Promise<Blob> => {
    const res = await fetch(`${BASE}/api/backup/download`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail ?? `HTTP ${res.status}`);
    }
    return res.blob();
  },
  restoreBackup: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return fetch(`${BASE}/api/backup/restore`, { method: "POST", body: form })
      .then(r => r.ok ? r.json() : r.json().then((e: { detail?: string }) => { throw new Error(e.detail ?? "Restore failed"); })) as Promise<RestoreReport>;
  },

  // ── Settings ─────────────────────────────────────────────────────────────────
  getSettings: () =>
    request<{ settings: Record<string, string> }>("/api/settings"),
  updateSettings: (settings: Record<string, string>) =>
    request<{ settings: Record<string, string> }>("/api/settings", {
      method: "PUT", body: JSON.stringify({ settings }),
    }),

  // ── Research ─────────────────────────────────────────────────────────────────
  searchResults: (date?: string, customQuery?: string, maxResults = 5) =>
    request<ResearchResponse>("/api/research/search", {
      method: "POST",
      body: JSON.stringify({
        date: date ?? null,
        custom_query: customQuery ?? null,
        max_results: maxResults,
      }),
    }),
  getResearchStatus: () =>
    request<ResearchStatus>("/api/research/status"),

  // ── Monitoring ───────────────────────────────────────────────────────────────
  getDriftReport: (currentN = 30) =>
    request<DriftReport>(`/api/monitoring/drift?current_n=${currentN}`),
  getChecklist: () =>
    request<ChecklistResponse>("/api/monitoring/checklist"),
  getAccuracyTrend: (draws = 60, window = 10) =>
    request<AccuracyTrendResponse>(`/api/monitoring/accuracy-trend?draws=${draws}&window=${window}`),
  startFineTune: (body: { epochs?: number; learning_rate?: number }) =>
    request<FineTuneResponse>("/api/monitoring/fine-tune", {
      method: "POST", body: JSON.stringify(body),
    }),
};

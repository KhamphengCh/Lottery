"use client";

/**
 * Global training context — lives at the root layout level so polling
 * continues regardless of which page the user is on.
 *
 * Training itself runs as a daemon thread on the FastAPI server, so
 * navigating away never interrupts it. This context just keeps the
 * UI in sync with what the server is doing.
 */

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { api, TrainingStatus } from "@/lib/api";

interface TrainingContextValue {
  status: TrainingStatus | null;        // BiLSTM (six_digit)
  hybridStatus: TrainingStatus | null;  // ARIMA+LSTM hybrid
  dartsStatus: TrainingStatus | null;   // Darts LightGBM
  isTraining: boolean;
  refresh: () => void;
}

const TrainingContext = createContext<TrainingContextValue>({
  status: null,
  hybridStatus: null,
  dartsStatus: null,
  isTraining: false,
  refresh: () => {},
});

export function useTraining() {
  return useContext(TrainingContext);
}

const POLL_ACTIVE_MS  = 3_000;   // poll every 3 s while training
const POLL_IDLE_MS    = 30_000;  // poll every 30 s when idle (to pick up restarts)

export function TrainingProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus]           = useState<TrainingStatus | null>(null);
  const [hybridStatus, setHybridStatus] = useState<TrainingStatus | null>(null);
  const [dartsStatus, setDartsStatus]   = useState<TrainingStatus | null>(null);
  const intervalRef                   = useRef<ReturnType<typeof setInterval> | null>(null);
  const isTraining                    = (status?.is_training ?? false) || (hybridStatus?.is_training ?? false) || (dartsStatus?.is_training ?? false);

  const fetchStatus = useCallback(async () => {
    try {
      const info = await api.getModelInfo();
      setStatus(info.six_digit);
      if (info.darts) setDartsStatus(info.darts);
      if (info.hybrid) setHybridStatus(info.hybrid);
      // Also poll hybrid directly in case getModelInfo doesn't include it yet
      else {
        try {
          const hs = await api.getTrainingStatus("hybrid");
          setHybridStatus(hs);
        } catch { /* ignore */ }
      }
    } catch {
      // API might be starting up — silently ignore
    }
  }, []);

  // Restart the polling interval whenever training state flips
  useEffect(() => {
    // Clear any existing interval
    if (intervalRef.current) clearInterval(intervalRef.current);

    // Immediate fetch on mount or when state changes
    fetchStatus();

    const delay = isTraining ? POLL_ACTIVE_MS : POLL_IDLE_MS;
    intervalRef.current = setInterval(fetchStatus, delay);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isTraining, fetchStatus]);

  return (
    <TrainingContext.Provider value={{ status, hybridStatus, dartsStatus, isTraining, refresh: fetchStatus }}>
      {children}
    </TrainingContext.Provider>
  );
}

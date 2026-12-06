import { useCallback, useEffect, useState } from 'react';

interface StopwatchPersistedState {
  isEnabled: boolean;
  isRunning: boolean;
  startedAtMs: number | null;
  accumulatedMs: number;
}

const STORAGE_KEY = 'ambar_stopwatch_state_v1';

const DEFAULT_STATE: StopwatchPersistedState = {
  isEnabled: false,
  isRunning: false,
  startedAtMs: null,
  accumulatedMs: 0,
};

function readInitialState(): StopwatchPersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StopwatchPersistedState>;
    return {
      isEnabled: Boolean(parsed.isEnabled),
      isRunning: Boolean(parsed.isRunning),
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function useStopwatch() {
  const [state, setState] = useState<StopwatchPersistedState>(readInitialState);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    if (!state.isRunning) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [state.isRunning]);

  const elapsedMs =
    state.accumulatedMs + (state.isRunning && state.startedAtMs !== null ? Math.max(0, nowMs - state.startedAtMs) : 0);
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const elapsedHoursExact = elapsedSeconds / 3600;
  const elapsedHours =
    elapsedSeconds > 0 ? Math.max(0.01, Math.round(elapsedHoursExact * 100) / 100) : 0;

  const toggleEnabled = useCallback(() => {
    setState((prev) => ({ ...prev, isEnabled: !prev.isEnabled }));
  }, []);

  const setEnabled = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, isEnabled: enabled }));
  }, []);

  const start = useCallback(() => {
    setNowMs(Date.now());
    setState((prev) => {
      if (prev.isRunning) return prev;
      return {
        ...prev,
        isEnabled: true,
        isRunning: true,
        startedAtMs: Date.now(),
      };
    });
  }, []);

  const pause = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (!prev.isRunning) return prev;
      const extra = prev.startedAtMs !== null ? Math.max(0, now - prev.startedAtMs) : 0;
      return {
        ...prev,
        isRunning: false,
        startedAtMs: null,
        accumulatedMs: prev.accumulatedMs + extra,
      };
    });
  }, []);

  const reset = useCallback(() => {
    setNowMs(Date.now());
    setState((prev) => ({
      ...prev,
      isRunning: false,
      startedAtMs: null,
      accumulatedMs: 0,
    }));
  }, []);

  return {
    isEnabled: state.isEnabled,
    isRunning: state.isRunning,
    elapsedSeconds,
    elapsedHours,
    elapsedHoursExact,
    toggleEnabled,
    setEnabled,
    start,
    pause,
    reset,
  };
}

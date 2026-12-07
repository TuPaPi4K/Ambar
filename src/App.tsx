import { useCallback, useEffect, useState } from 'react';
import { AjustesIAView } from './components/AjustesIAView.tsx';
import { AppShell } from './components/AppShell.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { ExportarView } from './components/ExportarView.tsx';
import { GrabarView } from './components/GrabarView.tsx';
import { HistorialView } from './components/HistorialView.tsx';
import {
  fetchAuthStatus,
  fetchEntries,
  fetchSettings,
  logoutSession,
  saveSettings,
  setUnauthorizedListener,
} from './lib/api.ts';
import { useStopwatch } from './hooks/useStopwatch.ts';
import type { AISettings, InternshipStats, LogEntry, NavTab } from './types.ts';

const OFFLINE_CACHE_KEY = 'ambar:offline-cache:v1';
const DRAFT_STORAGE_KEY = 'ambar:grabar-draft:v1';

const DEFAULT_SETTINGS: AISettings = {
  mode: 'tecnico',
  saveRawTranscript: true,
  detectTechnologies: true,
  customPrompt:
    'Redacta en español técnico claro, evita anglicismos innecesarios y resalta siempre el aprendizaje práctico del día.',
  goalHours: 240,
  trackHours: true,
  studentName: '',
  companyName: '',
  theme: 'light',
};

const DEFAULT_STATS: InternshipStats = {
  totalHours: 0,
  totalDays: 0,
  goalHours: 240,
  percentage: 0,
};

function getInitialTab(): NavTab {
  const hash = window.location.hash.replace('#', '') as NavTab;
  if (['grabar', 'historial', 'exportar', 'ajustes-ia'].includes(hash)) {
    return hash;
  }
  return 'grabar';
}

function readOfflineSnapshot(): {
  entries: LogEntry[];
  stats: InternshipStats;
  settings: AISettings;
} | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<{
      entries: LogEntry[];
      stats: InternshipStats;
      settings: AISettings;
    }>;
    if (!Array.isArray(parsed.entries) || !parsed.stats || !parsed.settings) return null;
    return {
      entries: parsed.entries,
      stats: parsed.stats,
      settings: parsed.settings,
    };
  } catch {
    return null;
  }
}

function writeOfflineSnapshot(entries: LogEntry[], stats: InternshipStats, settings: AISettings): void {
  try {
    window.localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify({ entries, stats, settings }));
  } catch {
    // Ignore storage quota errors
  }
}

function clearOfflineSnapshot(): void {
  try {
    window.localStorage.removeItem(OFFLINE_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [authState, setAuthState] = useState<'checking' | 'locked' | 'unlocked'>('checking');
  const [authEnabled, setAuthEnabled] = useState(false);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [stats, setStats] = useState<InternshipStats>(DEFAULT_STATS);
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const stopwatch = useStopwatch();

  const applyThemeClass = useCallback((theme: 'dark' | 'light') => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#1B110C' : '#FFF8F6');
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [entriesRes, settingsRes] = await Promise.all([fetchEntries(), fetchSettings()]);
      setEntries(entriesRes.entries);
      setStats(entriesRes.stats);
      setSettings(settingsRes.settings);
      applyThemeClass(settingsRes.settings.theme);
      writeOfflineSnapshot(entriesRes.entries, entriesRes.stats, settingsRes.settings);
    } catch (err) {
      console.error('Error initializing Ambar:', err);
      const cached = readOfflineSnapshot();
      if (cached) {
        setEntries(cached.entries);
        setStats(cached.stats);
        setSettings(cached.settings);
        applyThemeClass(cached.settings.theme);
      }
    } finally {
      setIsLoading(false);
    }
  }, [applyThemeClass]);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getInitialTab());
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    setUnauthorizedListener(() => {
      clearOfflineSnapshot();
      setAuthEnabled(true);
      setAuthState('locked');
    });
    return () => setUnauthorizedListener(null);
  }, []);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthEnabled(status.authRequired);
        if (status.authRequired && !status.authenticated) {
          clearOfflineSnapshot();
          setAuthState('locked');
          setIsLoading(false);
          return;
        }
        setAuthState('unlocked');
        void loadWorkspaceData();
      })
      .catch(() => {
        if (!active) return;
        // Fallback offline when backend is unreachable
        const cached = readOfflineSnapshot();
        if (cached) {
          setEntries(cached.entries);
          setStats(cached.stats);
          setSettings(cached.settings);
          applyThemeClass(cached.settings.theme);
        }
        setAuthState('unlocked');
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyThemeClass, loadWorkspaceData]);

  useEffect(() => {
    if (authState === 'unlocked' && !isLoading) {
      writeOfflineSnapshot(entries, stats, settings);
    }
  }, [authState, isLoading, entries, stats, settings]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    window.location.hash = tab;
  };

  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    applyThemeClass(nextTheme);
    try {
      const res = await saveSettings({ theme: nextTheme });
      setSettings(res.settings);
    } catch {
      // Keep UI responsive even if network is offline
    }
  };

  const handleToggleTrackHours = async () => {
    const nextTrack = !settings.trackHours;
    setSettings((prev) => ({ ...prev, trackHours: nextTrack }));
    try {
      const res = await saveSettings({ trackHours: nextTrack });
      setSettings(res.settings);
      setStats(res.stats);
    } catch {
      // Keep UI responsive even if network is offline
    }
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // Ignore network error on logout
    }
    clearOfflineSnapshot();
    setEntries([]);
    setStats(DEFAULT_STATS);
    setAuthState('locked');
  };

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-gutter-lg">
        <div className="flex items-center gap-gutter-sm text-on-surface-variant font-body text-body-md">
          <span className="material-symbols-outlined text-[20px] text-primary animate-spin" aria-hidden="true">
            progress_activity
          </span>
          <span>Cargando Ambar...</span>
        </div>
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <AuthGate
        onAuthenticated={() => {
          setAuthState('unlocked');
          void loadWorkspaceData();
        }}
      />
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      stats={stats}
      trackHours={settings.trackHours}
      onToggleTrackHours={handleToggleTrackHours}
      stopwatchRunning={stopwatch.isRunning}
      stopwatchSeconds={stopwatch.elapsedSeconds}
      stopwatchHoursExact={stopwatch.elapsedHoursExact}
      onStartStopwatch={stopwatch.start}
      onPauseStopwatch={stopwatch.pause}
      onResetStopwatch={stopwatch.reset}
      theme={settings.theme}
      onToggleTheme={handleToggleTheme}
      isOffline={isOffline}
      authEnabled={authEnabled}
      onLogout={handleLogout}
    >
      <div className={activeTab === 'grabar' ? 'flex flex-col gap-gutter-lg' : 'hidden'}>
        <GrabarView
          trackHours={settings.trackHours}
          onToggleTrackHours={handleToggleTrackHours}
          stopwatch={stopwatch}
          resetSignal={resetSignal}
          onEntrySaved={(entry, nextStats) => {
            setEntries((prev) => [entry, ...prev]);
            setStats(nextStats);
          }}
          onGoToHistory={() => handleSelectTab('historial')}
        />
      </div>

      {activeTab === 'historial' && (
        <HistorialView
          entries={entries}
          stats={stats}
          trackHours={settings.trackHours}
          isLoading={isLoading}
          onEntryUpdated={(updated, nextStats) => {
            setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
            setStats(nextStats);
          }}
          onEntryDeleted={(id, nextStats) => {
            setEntries((prev) => prev.filter((e) => e.id !== id));
            setStats(nextStats);
          }}
          onGoToRecord={() => handleSelectTab('grabar')}
        />
      )}

      {activeTab === 'exportar' && <ExportarView entries={entries} settings={settings} />}

      {activeTab === 'ajustes-ia' && (
        <AjustesIAView
          settings={settings}
          onSettingsSaved={(saved, nextStats) => {
            setSettings(saved);
            setStats(nextStats);
            applyThemeClass(saved.theme);
          }}
          onAllEntriesCleared={(nextStats) => {
            setEntries([]);
            setStats(nextStats);
            stopwatch.reset();
            try {
              window.localStorage.removeItem(DRAFT_STORAGE_KEY);
              window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
            } catch {
              // Ignore storage errors
            }
            setResetSignal((n) => n + 1);
          }}
        />
      )}
    </AppShell>
  );
}

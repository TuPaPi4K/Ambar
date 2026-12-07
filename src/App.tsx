import { useCallback, useEffect, useState } from 'react';
import { AjustesIAView } from './components/AjustesIAView.tsx';
import { AppShell } from './components/AppShell.tsx';
import { ExportarView } from './components/ExportarView.tsx';
import { GrabarView } from './components/GrabarView.tsx';
import { HistorialView } from './components/HistorialView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { UsuariosView } from './components/UsuariosView.tsx';
import {
  fetchAuthStatus,
  fetchEntries,
  fetchSettings,
  logoutSession,
  saveSettings,
  setAuthToken,
  setUnauthorizedHandler,
} from './lib/api.ts';
import { useStopwatch } from './hooks/useStopwatch.ts';
import type { AISettings, AuthUser, InternshipStats, LogEntry, NavTab } from './types.ts';

const THEME_STORAGE_KEY = 'ambar:theme';
const OFFLINE_CACHE_KEY = 'ambar:offline-cache:v1';
const DRAFT_STORAGE_KEY = 'ambar:grabar-draft:v1';

function readStoredTheme(): 'dark' | 'light' {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function clearOfflineSnapshot(): void {
  try {
    window.localStorage.removeItem(OFFLINE_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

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
  theme: readStoredTheme(),
};

const DEFAULT_STATS: InternshipStats = {
  totalHours: 0,
  totalDays: 0,
  goalHours: 240,
  percentage: 0,
};

function getInitialTab(): NavTab {
  const hash = window.location.hash.replace('#', '') as NavTab;
  if (['grabar', 'historial', 'exportar', 'ajustes-ia', 'usuarios'].includes(hash)) {
    return hash;
  }
  return 'grabar';
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));

  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [stats, setStats] = useState<InternshipStats>(DEFAULT_STATS);
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const stopwatch = useStopwatch();
  const { reset: resetStopwatch } = stopwatch;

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
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    applyThemeClass(settings.theme);
  }, [applyThemeClass, settings.theme]);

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

  const clearClientSessionState = useCallback(() => {
    setAuthToken('');
    setCurrentUser(null);
    setEntries([]);
    setStats(DEFAULT_STATS);
    setActiveTab('grabar');
    if (window.location.hash && window.location.hash !== '#grabar') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    resetStopwatch();
    clearOfflineSnapshot();
    try {
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [resetStopwatch]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearClientSessionState();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearClientSessionState]);

  const refreshAuthStatus = useCallback(() => {
    setIsCheckingAuth(true);
    fetchAuthStatus()
      .then((res) => {
        setNeedsSetup(res.needsSetup);
      })
      .catch(() => {
        setNeedsSetup(false);
      })
      .finally(() => {
        setIsCheckingAuth(false);
      });
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role !== 'admin' && activeTab === 'usuarios') {
      setActiveTab('grabar');
      window.location.hash = 'grabar';
    }
  }, [activeTab, currentUser]);

  const loadUserWorkspace = useCallback(async () => {
    setIsLoading(true);
    try {
      const [entriesRes, settingsRes] = await Promise.all([fetchEntries(), fetchSettings()]);
      setEntries(entriesRes.entries);
      setStats(entriesRes.stats);
      setSettings(settingsRes.settings);
      applyThemeClass(settingsRes.settings.theme);
    } catch (err) {
      console.error('Error initializing Ambar:', err);
    } finally {
      setIsLoading(false);
    }
  }, [applyThemeClass]);

  const handleAuthenticated = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setNeedsSetup(false);
    if (user.role !== 'admin' && activeTab === 'usuarios') {
      setActiveTab('grabar');
      window.location.hash = 'grabar';
    }
    void loadUserWorkspace();
  };

  const handleLogout = async () => {
    await logoutSession();
    clearClientSessionState();
    refreshAuthStatus();
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'usuarios' && currentUser?.role !== 'admin') return;
    setActiveTab(tab);
    window.location.hash = tab;
  };

  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    applyThemeClass(nextTheme);
    if (!currentUser) return;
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

  if (!currentUser) {
    return (
      <LoginView
        needsSetup={needsSetup}
        isCheckingStatus={isCheckingAuth}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <AppShell
      currentUser={currentUser}
      onLogout={handleLogout}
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

      {activeTab === 'usuarios' && currentUser.role === 'admin' && <UsuariosView currentUser={currentUser} />}
    </AppShell>
  );
}

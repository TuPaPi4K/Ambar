import { useCallback, useEffect, useState } from 'react';
import { AjustesIAView } from './components/AjustesIAView.tsx';
import { AppShell } from './components/AppShell.tsx';
import { ExportarView } from './components/ExportarView.tsx';
import { GrabarView } from './components/GrabarView.tsx';
import { HistorialView } from './components/HistorialView.tsx';
import { fetchEntries, fetchSettings, saveSettings } from './lib/api.ts';
import { useStopwatch } from './hooks/useStopwatch.ts';
import type { AISettings, InternshipStats, LogEntry, NavTab } from './types.ts';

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

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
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

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getInitialTab());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchEntries(), fetchSettings()])
      .then(([entriesRes, settingsRes]) => {
        if (!active) return;
        setEntries(entriesRes.entries);
        setStats(entriesRes.stats);
        setSettings(settingsRes.settings);
        applyThemeClass(settingsRes.settings.theme);
      })
      .catch((err) => {
        console.error('Error initializing Ambar:', err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyThemeClass]);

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
              window.sessionStorage.removeItem('ambar:grabar-draft:v1');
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

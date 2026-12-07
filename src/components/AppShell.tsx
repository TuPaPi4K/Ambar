import React from 'react';
import { formatHoursCompact, formatStopwatch } from '../lib/format.ts';
import type { AuthUser, InternshipStats, NavTab } from '../types.ts';

interface AppShellProps {
  currentUser: AuthUser;
  onLogout: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  stats: InternshipStats;
  trackHours: boolean;
  onToggleTrackHours: () => void;
  stopwatchRunning: boolean;
  stopwatchSeconds: number;
  stopwatchHoursExact: number;
  onStartStopwatch: () => void;
  onPauseStopwatch: () => void;
  onResetStopwatch: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  isOffline?: boolean;
  children: React.ReactNode;
}

const BASE_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: string;
}> = [
  { id: 'grabar', label: 'Grabar jornada', mobileLabel: 'Grabar', icon: 'mic' },
  { id: 'historial', label: 'Historial', mobileLabel: 'Historial', icon: 'history' },
  { id: 'exportar', label: 'Exportar .md', mobileLabel: 'Exportar', icon: 'markdown' },
  { id: 'ajustes-ia', label: 'Ajustes IA', mobileLabel: 'IA', icon: 'tune' },
];

const ADMIN_NAV_ITEM = {
  id: 'usuarios' as NavTab,
  label: 'Usuarios',
  mobileLabel: 'Usuarios',
  icon: 'group',
};

export const AppShell: React.FC<AppShellProps> = ({
  currentUser,
  onLogout,
  activeTab,
  onSelectTab,
  stats,
  trackHours,
  onToggleTrackHours,
  stopwatchRunning,
  stopwatchSeconds,
  stopwatchHoursExact,
  onStartStopwatch,
  onPauseStopwatch,
  onResetStopwatch,
  theme,
  onToggleTheme,
  isOffline = false,
  children,
}) => {
  const liveTotalHours = stats.totalHours + (trackHours ? stopwatchHoursExact : 0);
  const livePercentage =
    stats.goalHours > 0 ? Math.min(100, Math.round((liveTotalHours / stats.goalHours) * 100)) : 0;
  const navItems = currentUser.role === 'admin' ? [...BASE_NAV_ITEMS, ADMIN_NAV_ITEM] : BASE_NAV_ITEMS;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface print:block print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex w-[248px] shrink-0 min-h-screen lg:sticky lg:top-0 lg:h-screen bg-surface-container-low border-r border-outline-variant p-gutter-lg flex-col justify-between">
        <div className="flex flex-col gap-gutter-xl">
          {/* Brand */}
          <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="w-[36px] h-[36px] rounded-xl bg-gradient-to-br from-[#D97706] to-[#903F00] shadow-xs flex items-center justify-center shrink-0">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 2.5L19 9.5L12 21.5L5 9.5L12 2.5Z" fill="#FFF1EB" fillOpacity="0.96" />
                  <path d="M12 2.5L19 9.5H12V2.5Z" fill="#FDBA96" fillOpacity="0.6" />
                </svg>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-headline text-headline-md text-on-surface leading-none whitespace-nowrap">Ambar</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors duration-state-change ease-state-change shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {theme === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Navegación principal" className="flex flex-col gap-gutter-xs">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-full transition-colors duration-state-change ease-state-change whitespace-nowrap text-left min-h-[40px] ${
                    isActive
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[20px] shrink-0 ${isActive ? 'material-symbols-filled' : ''}`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span className="font-label text-label-lg whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Stack: Integrated Time/Goal Counter + User Session */}
        <div className="flex flex-col gap-gutter-sm">
          <div className="p-gutter-md rounded-lg bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-sm">
            <button
              type="button"
              role="switch"
              aria-checked={trackHours}
              onClick={onToggleTrackHours}
              title={trackHours ? 'Desactivar control de horas' : 'Activar control de horas'}
              className="w-full flex items-center justify-between gap-gutter-xs text-left group"
            >
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface group-hover:text-primary transition-colors">
                <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
                  {trackHours ? 'schedule' : 'timer_off'}
                </span>
                <span>{trackHours ? 'Horas activas' : 'Sin horas'}</span>
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  trackHours ? 'bg-primary' : 'bg-surface-container-high border border-outline-variant'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                    trackHours
                      ? 'translate-x-[18px] bg-on-primary'
                      : 'translate-x-[3px] bg-on-surface-variant'
                  }`}
                />
              </span>
            </button>

            {trackHours ? (
              <>
                <div className="flex items-baseline justify-between gap-gutter-sm">
                  <span className="font-mono text-headline-md text-primary tabular-nums whitespace-nowrap">
                    {formatHoursCompact(liveTotalHours)} h
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                    de {stats.goalHours} h ({livePercentage}%)
                  </span>
                </div>
                <div
                  className="w-full h-2 rounded-full bg-surface-container-low overflow-hidden"
                  role="progressbar"
                  aria-valuenow={liveTotalHours}
                  aria-valuemin={0}
                  aria-valuemax={stats.goalHours}
                  aria-label="Progreso de horas de pasantía"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-surface-enter"
                    style={{ width: `${livePercentage}%` }}
                  />
                </div>

                <div className="pt-gutter-xs border-t border-outline-variant flex items-center justify-between gap-gutter-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        stopwatchRunning ? 'bg-amber-glow animate-pulse' : 'bg-outline-variant'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                      {formatStopwatch(stopwatchSeconds)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={stopwatchRunning ? onPauseStopwatch : onStartStopwatch}
                      title={stopwatchRunning ? 'Pausar cronómetro' : 'Iniciar jornada en vivo'}
                      aria-label={stopwatchRunning ? 'Pausar cronómetro' : 'Iniciar jornada en vivo'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[11px] transition-colors ${
                        stopwatchRunning
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'bg-primary text-on-primary hover:bg-primary-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        {stopwatchRunning ? 'pause' : 'play_arrow'}
                      </span>
                      <span>{stopwatchRunning ? 'Pausar' : 'Iniciar'}</span>
                    </button>

                    {stopwatchSeconds > 0 && (
                      <button
                        type="button"
                        onClick={onResetStopwatch}
                        title="Reiniciar cronómetro"
                        aria-label="Reiniciar cronómetro"
                        className="w-6 h-6 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-surface-container-low transition-colors"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          restart_alt
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : null}

            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
              {stats.totalDays} {stats.totalDays === 1 ? 'día registrado' : 'días registrados'}
            </span>
          </div>

          <div className="px-gutter-md py-gutter-sm rounded-lg bg-surface-container-lowest border border-outline-variant flex items-center justify-between gap-gutter-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">
                {currentUser.role === 'admin' ? 'shield_person' : 'person'}
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-label text-label-sm text-on-surface truncate">{currentUser.username}</span>
                <span className="font-mono text-[11px] text-on-surface-variant leading-tight">
                  {currentUser.role === 'admin' ? 'admin' : 'usuario'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-surface-container transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden px-gutter-md py-3 bg-surface border-b border-outline-variant flex items-center justify-between gap-gutter-sm sticky top-0 z-20">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-[32px] h-[32px] rounded-lg bg-gradient-to-br from-[#D97706] to-[#903F00] shadow-xs flex items-center justify-center shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2.5L19 9.5L12 21.5L5 9.5L12 2.5Z" fill="#FFF1EB" fillOpacity="0.96" />
              <path d="M12 2.5L19 9.5H12V2.5Z" fill="#FDBA96" fillOpacity="0.6" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="font-headline text-headline-md text-on-surface leading-none whitespace-nowrap">Ambar</span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-xs">
          {trackHours && (
            <button
              type="button"
              onClick={stopwatchRunning ? onPauseStopwatch : onStartStopwatch}
              title={stopwatchRunning ? 'Pausar tiempo en vivo' : 'Iniciar tiempo en vivo'}
              aria-label={stopwatchRunning ? 'Pausar tiempo en vivo' : 'Iniciar tiempo en vivo'}
              className={`px-gutter-sm py-gutter-xs rounded-full flex items-center gap-1 font-mono text-mono-sm tabular-nums transition-colors ${
                stopwatchRunning
                  ? 'bg-secondary-container text-on-secondary-container border border-primary'
                  : 'bg-primary text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                {stopwatchRunning ? 'pause' : 'play_arrow'}
              </span>
              <span>{stopwatchSeconds > 0 || stopwatchRunning ? formatStopwatch(stopwatchSeconds) : 'Iniciar'}</span>
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={trackHours}
            onClick={onToggleTrackHours}
            title={trackHours ? 'Horas activas (toca para ocultar)' : 'Sin horas (toca para activar)'}
            className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant hover:border-primary flex items-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
              {trackHours ? 'schedule' : 'timer_off'}
            </span>
            {trackHours ? (
              <span className="flex items-baseline gap-1">
                <span className="font-mono text-mono-sm text-primary tabular-nums">
                  {formatHoursCompact(liveTotalHours)}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  / {stats.goalHours} h
                </span>
              </span>
            ) : (
              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {stats.totalDays} {stats.totalDays === 1 ? 'día' : 'días'}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-gutter-md pt-gutter-lg pb-[88px] lg:p-gutter-xl lg:pb-gutter-xl flex justify-center print:p-0 print:block">
        <div className="w-full max-w-[1040px] flex flex-col gap-gutter-lg print:max-w-none">
          {isOffline && (
            <div
              role="status"
              className="no-print px-gutter-md py-gutter-xs rounded-lg bg-surface-container-low border border-outline-variant flex items-center gap-gutter-xs text-body-sm text-on-surface-variant"
            >
              <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">
                cloud_off
              </span>
              <span>
                Modo sin conexión: puedes consultar los registros en caché y editar tu borrador, pero guardar o usar IA requiere conexión con el servidor.
              </span>
            </div>
          )}
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegación móvil"
        className={`no-print lg:hidden fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest border-t border-outline-variant px-gutter-sm py-1.5 grid gap-gutter-xs ${
          navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] rounded-md transition-colors duration-state-change ${
                isActive ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${isActive ? 'material-symbols-filled' : ''}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="font-label text-[11px] leading-tight font-medium">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

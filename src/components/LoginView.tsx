import React, { useState } from 'react';
import { loginWithPassword, setupInitialAdmin } from '../lib/api.ts';
import type { AuthUser } from '../types.ts';

interface LoginViewProps {
  needsSetup: boolean;
  isCheckingStatus: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  needsSetup,
  isCheckingStatus,
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErrorMsg(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMsg('Ingresa usuario y contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = needsSetup
        ? await setupInitialAdmin(trimmedUser, password)
        : await loginWithPassword(trimmedUser, password);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-surface text-on-surface flex items-center justify-center p-gutter-lg relative overflow-hidden">
      {/* Subtle warm ambient illumination */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(640px circle at 50% 34%, rgba(217, 119, 6, 0.14), transparent 70%)'
              : 'radial-gradient(680px circle at 50% 34%, rgba(217, 119, 6, 0.11), transparent 72%)',
        }}
      />

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
        title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
        className="absolute top-gutter-lg right-gutter-lg z-10 w-10 h-10 rounded-full bg-surface-container-lowest/80 border border-outline-variant/80 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:border-outline transition-colors duration-state-change ease-state-change"
      >
        <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
          {theme === 'dark' ? 'light_mode' : 'dark_mode'}
        </span>
      </button>

      <main className="relative z-10 w-full max-w-[392px] flex flex-col items-center gap-gutter-lg">
        {/* Brand lockup: large Ambar centered directly above the boxes */}
        <div className="flex flex-col items-center gap-3 select-none">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#D97706] to-[#903F00] shadow-[0_10px_28px_-6px_rgba(144,63,0,0.45)] dark:shadow-[0_10px_28px_-6px_rgba(217,119,6,0.35)] flex items-center justify-center ring-1 ring-white/20">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2.5L19 9.5L12 21.5L5 9.5L12 2.5Z" fill="#FFF8F6" fillOpacity="0.96" />
              <path d="M12 2.5L19 9.5H12V2.5Z" fill="#FDBA96" fillOpacity="0.65" />
              <path d="M12 9.5L19 9.5L12 21.5V9.5Z" fill="#903F00" fillOpacity="0.22" />
            </svg>
          </div>
          <h1 className="font-display text-[56px] sm:text-[64px] leading-none tracking-[-0.025em] text-on-surface text-center">
            Ambar
          </h1>
        </div>

        {/* Minimalist two-field login box */}
        <form
          onSubmit={handleSubmit}
          className="relative w-full p-7 sm:p-8 rounded-2xl bg-surface-container-lowest/95 backdrop-blur-sm border border-outline-variant/85 shadow-[0_24px_56px_-22px_rgba(144,63,0,0.18)] dark:shadow-[0_28px_64px_-20px_rgba(0,0,0,0.72)] flex flex-col gap-5 overflow-hidden"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-amber-glow/55 to-transparent"
          />

          <label className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant">Usuario</span>
            <div className="relative flex items-center group">
              <span
                className="material-symbols-outlined text-[18px] text-on-surface-variant/75 group-focus-within:text-primary transition-colors pointer-events-none absolute left-3.5"
                aria-hidden="true"
              >
                person
              </span>
              <input
                type="text"
                autoComplete="username"
                autoFocus
                value={username}
                disabled={isCheckingStatus || isSubmitting}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 min-h-[46px] rounded-xl bg-surface border border-outline-variant text-on-surface font-body text-body-md transition-colors duration-state-change focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none disabled:opacity-60"
              />
            </div>
          </label>

          <label className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant">Contraseña</span>
            <div className="relative flex items-center group">
              <span
                className="material-symbols-outlined text-[18px] text-on-surface-variant/75 group-focus-within:text-primary transition-colors pointer-events-none absolute left-3.5"
                aria-hidden="true"
              >
                lock
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={password}
                disabled={isCheckingStatus || isSubmitting}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-11 py-2.5 min-h-[46px] rounded-xl bg-surface border border-outline-variant text-on-surface font-body text-body-md transition-colors duration-state-change focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-error-container/85 border border-error/25 text-on-error-container text-body-sm flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">
                error
              </span>
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isCheckingStatus || isSubmitting}
            className="w-full mt-1 px-gutter-lg py-3 min-h-[46px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg whitespace-nowrap"
          >
            {isCheckingStatus ? 'Cargando...' : isSubmitting ? 'Validando...' : 'Entrar'}
          </button>
        </form>
      </main>
    </div>
  );
};

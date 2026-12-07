import React, { useState } from 'react';
import { loginWithToken } from '../lib/api.ts';

interface AuthGateProps {
  onAuthenticated: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!token.trim()) {
      setError('Ingresa tu clave de acceso.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await loginWithToken(token.trim());
      setToken('');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo verificar la clave.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-gutter-lg">
      <div className="w-full max-w-md p-gutter-xl rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-lg">
        <header className="flex items-center gap-gutter-md">
          <div className="w-11 h-11 rounded-md bg-primary flex items-center justify-center shrink-0">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2.5L19 9.5L12 21.5L5 9.5L12 2.5Z" fill="#FFF1EB" fillOpacity="0.95" />
              <path d="M12 2.5L19 9.5H12V2.5Z" fill="#D97706" fillOpacity="0.55" />
            </svg>
          </div>
          <div className="flex flex-col gap-0.5">
            <h1 className="font-display text-headline-lg text-on-surface leading-tight">Ambar</h1>
            <p className="font-body text-body-sm text-on-surface-variant">
              Bitácora protegida con clave de acceso
            </p>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-on-surface-variant">Clave o PIN de acceso</span>
            <div className="relative flex items-center">
              <input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoFocus
                autoComplete="current-password"
                placeholder="Ingresa la clave configurada en .env"
                className="w-full pl-gutter-md pr-11 py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Ocultar clave' : 'Mostrar clave'}
                className="absolute right-2 w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {showToken ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>

          {error && (
            <div
              role="alert"
              className="p-gutter-sm rounded-md bg-error-container text-on-error-container text-body-sm flex items-center gap-gutter-xs"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              lock_open
            </span>
            <span>{isSubmitting ? 'Verificando...' : 'Desbloquear bitácora'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};


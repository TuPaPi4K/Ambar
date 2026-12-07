import React, { useEffect, useState } from 'react';
import { createUser, deleteUser, fetchUsers, updateUser } from '../lib/api.ts';
import { formatDateEs } from '../lib/format.ts';
import type { AuthUser, UserRole } from '../types.ts';

interface UsuariosViewProps {
  currentUser: AuthUser;
}

export const UsuariosView: React.FC<UsuariosViewProps> = ({ currentUser }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('usuario');
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [mutatingId, setMutatingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchUsers()
      .then((res) => {
        if (active) setUsers(res.users);
      })
      .catch((err) => {
        if (active) setListError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreateUser = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    setFormNotice(null);

    if (!username.trim() || !password) {
      setFormError('Completa el usuario y la contraseña.');
      return;
    }

    setIsCreating(true);
    try {
      const res = await createUser({
        username: username.trim(),
        password,
        role,
      });
      setUsers((prev) => [...prev, res.user]);
      setUsername('');
      setPassword('');
      setRole('usuario');
      setFormNotice(`Usuario "${res.user.username}" creado.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleRole = async (target: AuthUser) => {
    const nextRole: UserRole = target.role === 'admin' ? 'usuario' : 'admin';
    setMutatingId(target.id);
    setListError(null);
    try {
      const res = await updateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo actualizar el rol.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleDeleteUser = async (targetId: number) => {
    setMutatingId(targetId);
    setListError(null);
    try {
      await deleteUser(targetId);
      setUsers((prev) => prev.filter((u) => u.id !== targetId));
      setConfirmDeleteId(null);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setMutatingId(null);
    }
  };

  const adminCount = users.filter((u) => u.role === 'admin').length;

  return (
    <>
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            Usuarios
          </h1>
          <p className="font-body text-body-sm lg:text-body-md text-on-surface-variant">
            Crea cuentas con rol de administrador o usuario para acceder a Ambar.
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
          <span className="text-on-surface font-medium">
            {users.length} {users.length === 1 ? 'cuenta' : 'cuentas'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {adminCount} {adminCount === 1 ? 'admin' : 'admins'}
          </span>
        </div>
      </header>

      <div className="grid grid-cols-12 gap-gutter-lg items-start">
        <section aria-label="Crear usuario" className="col-span-12 lg:col-span-5">
          <form
            onSubmit={handleCreateUser}
            className="p-gutter-lg rounded-2xl bg-surface-container-lowest border border-outline-variant shadow-[0_12px_32px_-20px_rgba(144,63,0,0.16)] dark:shadow-[0_16px_36px_-20px_rgba(0,0,0,0.65)] flex flex-col gap-gutter-md"
          >
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-headline-md text-on-surface">Crear usuario</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Asigna credenciales y nivel de acceso.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Usuario</span>
              <div className="relative flex items-center group">
                <span
                  className="material-symbols-outlined text-[18px] text-on-surface-variant/75 group-focus-within:text-primary transition-colors pointer-events-none absolute left-3"
                  aria-hidden="true"
                >
                  person
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ej. pasante01"
                  className="w-full pl-10 pr-3.5 py-2.5 min-h-[44px] rounded-xl bg-surface border border-outline-variant text-on-surface font-body text-body-sm transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Contraseña</span>
              <div className="relative flex items-center group">
                <span
                  className="material-symbols-outlined text-[18px] text-on-surface-variant/75 group-focus-within:text-primary transition-colors pointer-events-none absolute left-3"
                  aria-hidden="true"
                >
                  lock
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full pl-10 pr-10 py-2.5 min-h-[44px] rounded-xl bg-surface border border-outline-variant text-on-surface font-body text-body-sm transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Rol</span>
              <div
                className="p-1 rounded-xl bg-surface border border-outline-variant grid grid-cols-2 gap-1"
                role="radiogroup"
                aria-label="Rol del usuario"
              >
                {(['usuario', 'admin'] as UserRole[]).map((option) => {
                  const selected = role === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRole(option)}
                      className={`px-gutter-md py-2 min-h-[38px] rounded-lg font-label text-label-sm transition-all whitespace-nowrap ${
                        selected
                          ? 'bg-secondary-container text-on-secondary-container shadow-xs'
                          : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low/60'
                      }`}
                    >
                      {option === 'admin' ? 'Admin' : 'Usuario'}
                    </button>
                  );
                })}
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-error-container/85 border border-error/25 text-on-error-container text-body-sm flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">
                  error
                </span>
                <span>{formError}</span>
              </div>
            )}

            {formNotice && (
              <div role="status" className="flex items-center gap-1.5 text-body-sm text-primary">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check_circle
                </span>
                <span>{formNotice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="w-full px-gutter-lg py-2.5 min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors duration-state-change font-label text-label-lg whitespace-nowrap"
            >
              {isCreating ? 'Creando...' : 'Crear usuario'}
            </button>
          </form>
        </section>

        <section aria-label="Usuarios registrados" className="col-span-12 lg:col-span-7 flex flex-col gap-gutter-sm">
          {listError && (
            <div role="alert" className="p-gutter-md rounded-xl bg-error-container text-on-error-container text-body-sm">
              {listError}
            </div>
          )}

          {isLoading ? (
            <div className="h-44 rounded-2xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
          ) : (
            <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant overflow-hidden divide-y divide-outline-variant/65">
              <div className="px-gutter-lg py-3.5 bg-surface-container-low/45 flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface">Cuentas activas</h2>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {users.length} {users.length === 1 ? 'registro' : 'registros'}
                </span>
              </div>

              {users.map((user) => {
                const isSelf = user.id === currentUser.id;
                const isBusy = mutatingId === user.id;
                return (
                  <article
                    key={user.id}
                    className="px-gutter-lg py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm hover:bg-surface-container-low/40 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          user.role === 'admin'
                            ? 'bg-secondary-container/45 border-primary/25 text-primary'
                            : 'bg-surface border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                          {user.role === 'admin' ? 'shield_person' : 'person'}
                        </span>
                      </div>
                      <div className="flex flex-col min-w-0 gap-0.5">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-title text-title-md text-on-surface truncate">
                            {user.username}
                          </span>
                          {isSelf && (
                            <span className="font-label text-label-sm text-primary">Tú</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-mono-sm text-on-surface-variant tabular-nums">
                          <span className={user.role === 'admin' ? 'text-primary font-medium' : ''}>
                            {user.role === 'admin' ? 'Administrador' : 'Usuario'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Creado el {formatDateEs(user.createdAt.slice(0, 10))}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-gutter-xs shrink-0">
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleRole(user)}
                            className="px-gutter-md py-1.5 min-h-[36px] rounded-full bg-surface border border-outline-variant text-on-surface hover:border-primary hover:text-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            {user.role === 'admin' ? 'Pasar a usuario' : 'Hacer admin'}
                          </button>

                          {confirmDeleteId === user.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteUser(user.id)}
                                className="px-gutter-sm py-1.5 min-h-[36px] rounded-full bg-error text-on-error font-label text-label-sm whitespace-nowrap"
                              >
                                Eliminar
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-gutter-sm py-1.5 min-h-[36px] rounded-full bg-surface-container text-on-surface font-label text-label-sm whitespace-nowrap"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(user.id)}
                              aria-label={`Eliminar usuario ${user.username}`}
                              className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error-container/30 transition-colors shrink-0"
                            >
                              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
};

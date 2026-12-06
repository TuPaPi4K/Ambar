import React, { useMemo, useState } from 'react';
import { deleteLogEntry, updateLogEntry } from '../lib/api.ts';
import { formatDateEs } from '../lib/format.ts';
import type { InternshipStats, LogEntry } from '../types.ts';

interface HistorialViewProps {
  entries: LogEntry[];
  stats: InternshipStats;
  trackHours: boolean;
  isLoading: boolean;
  onEntryUpdated: (entry: LogEntry, stats: InternshipStats) => void;
  onEntryDeleted: (id: number, stats: InternshipStats) => void;
  onGoToRecord: () => void;
}

export const HistorialView: React.FC<HistorialViewProps> = ({
  entries,
  stats,
  trackHours,
  isLoading,
  onEntryUpdated,
  onEntryDeleted,
  onGoToRecord,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTech, setActiveTech] = useState('all');
  const [selectedEntry, setSelectedEntry] = useState<LogEntry | null>(null);

  // Modal edit states
  const [isEditingModal, setIsEditingModal] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editHours, setEditHours] = useState(6);
  const [editActivitiesText, setEditActivitiesText] = useState('');
  const [editTechsText, setEditTechsText] = useState('');
  const [editLearning, setEditLearning] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const availableTechs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      for (const tech of entry.technologies) {
        counts.set(tech, (counts.get(tech) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const matchesTech =
        activeTech === 'all' ||
        entry.technologies.some((t) => t.toLowerCase() === activeTech.toLowerCase());
      if (!matchesTech) return false;
      if (!q) return true;
      const haystack = [
        entry.title,
        entry.keyLearning,
        entry.rawTranscript,
        ...entry.activities,
        ...entry.technologies,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, searchQuery, activeTech]);

  const openEntryModal = (entry: LogEntry) => {
    setSelectedEntry(entry);
    setEditTitle(entry.title);
    setEditDate(entry.entryDate);
    setEditHours(entry.hours);
    setEditActivitiesText(entry.activities.join('\n'));
    setEditTechsText(entry.technologies.join(', '));
    setEditLearning(entry.keyLearning);
    setIsEditingModal(false);
    setConfirmDelete(false);
    setModalError(null);
  };

  const closeModal = () => {
    setSelectedEntry(null);
    setIsEditingModal(false);
    setConfirmDelete(false);
    setModalError(null);
  };

  const handleSaveEdit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selectedEntry) return;
    if (!editTitle.trim()) {
      setModalError('El título no puede estar vacío.');
      return;
    }

    setIsMutating(true);
    setModalError(null);
    try {
      const activities = editActivitiesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const technologies = editTechsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const { entry, stats: nextStats } = await updateLogEntry(selectedEntry.id, {
        title: editTitle.trim(),
        entryDate: editDate,
        hours: Math.max(0, Number(editHours) || 0),
        activities,
        technologies,
        keyLearning: editLearning.trim(),
      });
      onEntryUpdated(entry, nextStats);
      setSelectedEntry(entry);
      setIsEditingModal(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'No se pudo actualizar la entrada.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedEntry) return;
    setIsMutating(true);
    setModalError(null);
    try {
      const { stats: nextStats } = await deleteLogEntry(selectedEntry.id);
      onEntryDeleted(selectedEntry.id, nextStats);
      closeModal();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <>
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            Historial de entradas
          </h1>
          <p className="hidden lg:block font-body text-body-md text-on-surface-variant">
            Consulta tus jornadas estructuradas por fecha, tecnología y aprendizaje clave.
          </p>
          <p className="lg:hidden font-body text-body-sm text-on-surface-variant">
            {stats.totalDays} {stats.totalDays === 1 ? 'día registrado' : 'días registrados'} en tu pasantía
          </p>
        </div>

        <div className="hidden lg:flex px-gutter-md py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant items-center gap-gutter-sm shrink-0">
          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
            library_books
          </span>
          <span className="font-mono text-mono-sm text-on-surface tabular-nums">
            {filteredEntries.length} {filteredEntries.length === 1 ? 'registro mostrado' : 'registros mostrados'}
          </span>
        </div>
      </header>

      {/* Search & Technology Filter Bar */}
      <section aria-label="Filtros del historial" className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-gutter-sm md:gap-gutter-md">
        <label className="relative flex items-center w-full md:w-[320px]">
          <span
            aria-hidden="true"
            className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-gutter-md pointer-events-none"
          >
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por título o actividad..."
            className="w-full pl-11 pr-gutter-md py-gutter-sm rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-body text-body-sm placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filtrar por tecnología">
          <button
            type="button"
            aria-pressed={activeTech === 'all'}
            onClick={() => setActiveTech('all')}
            className={`inline-flex items-center px-gutter-md py-gutter-xs min-h-[36px] rounded-full transition-colors duration-state-change whitespace-nowrap ${
              activeTech === 'all'
                ? 'bg-primary text-on-primary'
                : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            <span className="font-label text-label-sm">Todas</span>
          </button>
          {availableTechs.map((tech) => {
            const selected = activeTech === tech;
            return (
              <button
                key={tech}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveTech(selected ? 'all' : tech)}
                className={`inline-flex items-center px-gutter-md py-gutter-xs min-h-[36px] rounded-full transition-colors duration-state-change whitespace-nowrap ${
                  selected
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <span className="font-mono text-mono-sm">{tech}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Entries Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-56 rounded-xl bg-surface-container-lowest border border-outline-variant p-gutter-lg animate-pulse"
            />
          ))}
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-gutter-xl rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col items-center text-center gap-gutter-md">
          <span className="material-symbols-outlined text-[40px] text-primary" aria-hidden="true">
            history_edu
          </span>
          <div className="flex flex-col gap-gutter-xs max-w-md">
            <h2 className="font-headline text-headline-md text-on-surface">
              {entries.length === 0 ? 'Aún no hay jornadas guardadas' : 'Sin coincidencias para este filtro'}
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {entries.length === 0
                ? 'Graba tu primera nota de voz y Gemini generará tu ficha técnica estructurada.'
                : 'Prueba limpiando la búsqueda o seleccionando otra tecnología.'}
            </p>
          </div>
          {entries.length === 0 ? (
            <button
              type="button"
              onClick={onGoToRecord}
              className="px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-lg"
            >
              Grabar primera jornada
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveTech('all');
              }}
              className="px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-lg"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <section aria-label="Lista de bitácoras" className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
          {filteredEntries.map((entry) => (
            <article
              key={entry.id}
              onClick={() => openEntryModal(entry)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openEntryModal(entry);
                }
              }}
              className="cursor-pointer h-full flex flex-col justify-between gap-gutter-md p-gutter-md lg:p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant hover:bg-surface-container-low transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <div className="flex flex-col gap-gutter-md">
                <header className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {formatDateEs(entry.entryDate)}
                    </span>
                    <h2 className="font-title text-title-md lg:font-headline lg:text-headline-md text-on-surface text-balance">
                      {entry.title}
                    </h2>
                  </div>
                  {trackHours && (
                    <span className="px-gutter-sm py-gutter-xs rounded-md bg-surface-container-low font-mono text-mono-sm text-primary tabular-nums shrink-0">
                      {entry.hours.toFixed(1)} h
                    </span>
                  )}
                </header>

                <p className="font-body text-body-sm text-on-surface-variant text-pretty line-clamp-2">
                  {entry.activities[0] || entry.rawTranscript}
                </p>

                {entry.technologies.length > 0 && (
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    {entry.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-mono text-mono-sm"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant flex items-start gap-gutter-xs">
                <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">
                  lightbulb
                </span>
                <p className="font-body text-body-sm text-on-surface text-pretty">{entry.keyLearning}</p>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Detail / Edit Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end lg:items-center justify-center p-0 lg:p-gutter-lg"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="entry-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-xl lg:rounded-xl bg-surface-container-lowest border border-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
          >
            <header className="flex items-start justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-mono text-mono-sm text-primary tabular-nums">
                  {formatDateEs(selectedEntry.entryDate)}
                  {trackHours ? ` · ${selectedEntry.hours.toFixed(1)} h` : ''}
                </span>
                <h2 id="entry-modal-title" className="font-headline text-headline-md text-on-surface text-balance">
                  {isEditingModal ? 'Editar registro' : selectedEntry.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar detalle"
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {modalError && (
              <div role="alert" className="p-gutter-sm rounded-md bg-error-container text-on-error-container text-body-sm">
                {modalError}
              </div>
            )}

            {isEditingModal ? (
              <form onSubmit={handleSaveEdit} className="flex flex-col gap-gutter-md">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                  <label className="md:col-span-2 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-variant">Título</span>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface text-body-sm focus:border-primary focus:outline-none"
                    />
                  </label>
                  <div className={`grid gap-gutter-xs ${trackHours ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-variant">Fecha</span>
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
                      />
                    </label>
                    {trackHours && (
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-on-surface-variant">Horas</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          max="24"
                          value={editHours}
                          onChange={(e) => setEditHours(Math.max(0, Number(e.target.value) || 0))}
                          className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
                        />
                      </label>
                    )}
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    Actividades (una por línea)
                  </span>
                  <textarea
                    rows={4}
                    value={editActivitiesText}
                    onChange={(e) => setEditActivitiesText(e.target.value)}
                    className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-on-surface text-body-sm focus:border-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    Tecnologías (separadas por coma)
                  </span>
                  <input
                    type="text"
                    value={editTechsText}
                    onChange={(e) => setEditTechsText(e.target.value)}
                    className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">Aprendizaje clave</span>
                  <textarea
                    rows={2}
                    value={editLearning}
                    onChange={(e) => setEditLearning(e.target.value)}
                    className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-on-surface text-body-sm focus:border-primary focus:outline-none"
                  />
                </label>

                <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
                  <button
                    type="button"
                    onClick={() => setIsEditingModal(false)}
                    className="px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isMutating}
                    className="px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
                  >
                    {isMutating ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-on-surface-variant">Actividades técnicas</span>
                  <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface list-disc pl-gutter-md">
                    {selectedEntry.activities.map((act, idx) => (
                      <li key={idx}>{act}</li>
                    ))}
                  </ul>
                </div>

                {selectedEntry.technologies.length > 0 && (
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    {selectedEntry.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-mono text-mono-sm"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}

                <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex items-start gap-gutter-xs">
                  <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">
                    lightbulb
                  </span>
                  <p className="font-body text-body-sm text-on-surface text-pretty">{selectedEntry.keyLearning}</p>
                </div>

                {selectedEntry.rawTranscript && (
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-variant">Transcripción original</span>
                    <p className="p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant italic">
                      "{selectedEntry.rawTranscript}"
                    </p>
                  </div>
                )}

                <footer className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
                  {confirmDelete ? (
                    <div className="flex items-center gap-gutter-xs">
                      <span className="font-label text-label-sm text-error">¿Eliminar esta entrada?</span>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={handleDelete}
                        className="px-gutter-md py-1.5 rounded-full bg-error text-on-error font-label text-label-sm"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-gutter-md py-1.5 rounded-full bg-surface-container text-on-surface font-label text-label-sm"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm min-h-[44px] rounded-full text-error hover:bg-error-container/30 font-label text-label-lg transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                      <span>Eliminar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsEditingModal(true)}
                    className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container font-label text-label-lg transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      edit
                    </span>
                    <span>Editar ficha</span>
                  </button>
                </footer>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

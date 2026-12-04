import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronRight,
  Lock,
  Search,
} from 'lucide-react';
import type { EntidadResumen, UnidadBusquedaItem } from '../types/clues';
import { searchOfflineUnidades } from '../lib/offlineDb';
import { getUnidadCatalogo } from '../lib/unidadesCatalogo';
import clavesPorEntidad from '../data/clues_por_entidad.json';

const PAGE_SIZE = 20;

interface CluesSearchPageProps {
  claveEntidad: string;
  entidades: EntidadResumen[];
  isOnline: boolean;
  onSelectClues: (clues: string) => void;
  onBack: () => void;
}

export const CluesSearchPage: React.FC<CluesSearchPageProps> = ({
  claveEntidad,
  entidades,
  isOnline,
  onSelectClues,
  onBack,
}) => {
  const entidad = entidades.find(
    (e) => e.claveEntidad === claveEntidad || e.nombre === claveEntidad
  );
  const nombreEntidad = entidad?.nombre;
  const cluesLocales: string[] | undefined = nombreEntidad && !entidad?.claveEntidad
    ? (clavesPorEntidad as Record<string, string[]>)[nombreEntidad]
    : undefined;
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<UnidadBusquedaItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showResults, setShowResults] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [offlineFallbackUsed, setOfflineFallbackUsed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [habilitado, setHabilitado] = useState<boolean>(
    entidad?.habilitado ?? true
  );

  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const sourceRef = useRef<'api' | 'offline' | null>(null);

  useEffect(() => {
    setPage(1);
  }, [claveEntidad, isOnline]);

  // Debounce exacto de 350 ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedQuery(query.trim());
      if (resultsRef.current) resultsRef.current.scrollTop = 0;
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      setHabilitado(entidad?.habilitado ?? true);
      if (page === 1) {
        sourceRef.current = null;
        setItems([]);
      }

      const updateItems = (next: UnidadBusquedaItem[]) => {
        setItems((previous) => {
          if (page === 1) return next;
          const combined = new Map(previous.map((item) => [item.clues, item]));
          next.forEach((item) => combined.set(item.clues, item));
          return [...combined.values()];
        });
      };

      if (cluesLocales) {
        const term = debouncedQuery.toUpperCase();
        const filtradas = term
          ? cluesLocales.filter((clues) => {
              const datos = getUnidadCatalogo(clues);
              return clues.toUpperCase().includes(term) ||
                (datos?.nombreUnidad ?? '').toUpperCase().includes(term) ||
                (datos?.municipio ?? '').toUpperCase().includes(term);
            })
          : cluesLocales;
        const inicio = (page - 1) * PAGE_SIZE;
        updateItems(
          filtradas.slice(inicio, inicio + PAGE_SIZE).map((clues, i) => {
            const datos = getUnidadCatalogo(clues);
            return {
              id: inicio + i + 1,
              clues,
              nombreUnidad: datos?.nombreUnidad || 'Nombre de unidad no disponible',
              municipio: datos?.municipio || '',
              claveMunicipio: datos?.claveMunicipio || '',
              estadoCaptura: 'pendiente',
              bloqueada: false,
            };
          })
        );
        setTotalPages(Math.max(1, Math.ceil(filtradas.length / PAGE_SIZE)));
        setOfflineFallbackUsed(false);
        setLoading(false);
        return;
      }

      if (!isOnline || (page > 1 && sourceRef.current === 'offline')) {
        try {
          const offline = await searchOfflineUnidades(
            claveEntidad,
            debouncedQuery,
            page,
            20
          );
          if (controller.signal.aborted) return;
          updateItems(offline.items);
          setTotalPages(offline.totalPages);
          setOfflineFallbackUsed(true);
          sourceRef.current = 'offline';
        } catch {
          if (!controller.signal.aborted) {
            setErrorMsg('No se pudo consultar el catálogo local de esta entidad.');
          }
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
        return;
      }

      try {
        const url = `/api/entidades/${encodeURIComponent(
          claveEntidad
        )}/unidades?q=${encodeURIComponent(debouncedQuery)}&page=${page}&limit=20`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error('Error al consultar unidades');
        const data = await res.json();
        if (controller.signal.aborted) return;
        updateItems(data.items || []);
        setTotalPages(data.pagination?.totalPages ?? 1);
        setHabilitado(data.entidad?.habilitado ?? true);
        setOfflineFallbackUsed(false);
        sourceRef.current = 'api';
      } catch (err) {
        if (controller.signal.aborted) return;
        if (page > 1) {
          setErrorMsg('No se pudieron cargar más unidades. Inténtalo de nuevo.');
        } else {
          try {
            const offline = await searchOfflineUnidades(
              claveEntidad,
              debouncedQuery,
              page,
              20
            );
            if (controller.signal.aborted) return;
            if (offline.total > 0) {
              updateItems(offline.items);
              setTotalPages(offline.totalPages);
              setOfflineFallbackUsed(true);
              sourceRef.current = 'offline';
            } else {
              setErrorMsg('No se pudo conectar con PostgreSQL ni se encontró catálogo local.');
            }
          } catch {
            if (!controller.signal.aborted) {
              setErrorMsg('No se pudo conectar con PostgreSQL ni consultar el catálogo local.');
            }
          }
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    load();
    return () => controller.abort();
  }, [claveEntidad, nombreEntidad, entidad?.habilitado, debouncedQuery, page, isOnline, cluesLocales, retryCount]);

  const loadMore = () => {
    if (loading) return;
    if (errorMsg) {
      setRetryCount((count) => count + 1);
    } else if (page < totalPages) {
      setPage((current) => current === page ? current + 1 : current);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-medium text-white/80 hover:text-white mb-2"
        >
          ← Cambiar entidad federativa
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-white">
              {entidad?.nombre || `Entidad ${claveEntidad}`}
            </h1>
            <p className="mt-1 text-sm text-white/90">
              Busca tu unidad médica ingresando su clave CLUES, nombre o municipio.
            </p>
          </div>
          {!habilitado && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-[#611232]">
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Formulario cerrado por administración</span>
            </div>
          )}
        </div>
      </div>

      <div
        className="space-y-2"
        onBlur={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            setShowResults(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setShowResults(false);
        }}
      >
        <label
          htmlFor="clues-search-input"
          className="block text-sm font-medium text-white"
        >
          Buscar por CLUES o nombre del establecimiento
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="clues-search-input"
            type="search"
            autoComplete="off"
            value={query}
            onFocus={() => setShowResults(true)}
            onClick={() => setShowResults(true)}
            onChange={(e) => setQuery(e.target.value)}
            aria-controls="clues-search-results"
            placeholder="Ejemplo: clave CLUES o nombre de unidad..."
            className="w-full min-h-[52px] rounded-xl border border-slate-300 bg-white pl-12 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#002F2A] focus:outline-none focus:ring-2 focus:ring-[#002F2A]/20"
          />
        </div>
        {showResults && offlineFallbackUsed && (
          <div className="text-xs font-medium text-[#8A6414]">
            Consultando catálogo local guardado sin internet
          </div>
        )}
      {showResults && errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#611232]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {showResults && loading && items.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-xl border border-slate-200 bg-slate-50 p-4 animate-pulse"
            />
          ))}
        </div>
      ) : showResults && !loading && !errorMsg && items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
          <p className="font-editorial text-lg font-semibold text-[#002F2A]">
            No hay unidades médicas disponibles con ese criterio
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Verifica la clave CLUES ingresada o solicita al administrador cargar
            el catálogo oficial de esta entidad desde el panel administrativo.
          </p>
        </div>
      ) : showResults && items.length > 0 ? (
        <div
          id="clues-search-results"
          ref={resultsRef}
          role="region"
          aria-label="Resultados de búsqueda de unidades"
          tabIndex={0}
          onScroll={(event) => {
            const element = event.currentTarget;
            if (!errorMsg && element.scrollHeight - element.scrollTop - element.clientHeight <= 40) {
              loadMore();
            }
          }}
          className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white"
        >
          <div className="divide-y divide-slate-200">
          {items.map((u) => {
            const isLocked = u.bloqueada || u.estadoCaptura === 'completado';
            const disabled = !habilitado || isLocked;

            return (
              <button
                key={u.clues}
                type="button"
                disabled={disabled}
                onClick={() => onSelectClues(u.clues)}
                className={`w-full flex items-center justify-between gap-4 px-4 py-4 sm:px-5 text-left transition-colors ${
                  disabled
                    ? 'bg-slate-50/70 opacity-75 cursor-not-allowed'
                    : 'hover:bg-emerald-50/40 active:bg-emerald-50'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#002F2A] tabular-nums">
                      {u.clues}
                    </span>
                    {u.municipio && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-600 truncate">
                          {u.municipio}
                        </span>
                      </>
                    )}
                  </div>
                  {u.nombreUnidad && (
                    <div className="font-medium text-slate-900 truncate">
                      {u.nombreUnidad}
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {isLocked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#611232]">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Completada</span>
                    </span>
                  ) : !habilitado ? (
                    <span className="text-xs font-medium text-slate-500">
                      Deshabilitada
                    </span>
                  ) : (
                    <ChevronRight className="h-4 w-4 text-[#002F2A]" aria-hidden="true" />
                  )}
                </div>
              </button>
            );
          })}
          </div>
          {(page < totalPages || (errorMsg && page > 1)) && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loading}
              className="w-full border-t border-slate-200 px-4 py-3 text-sm font-medium text-[#002F2A] hover:bg-emerald-50 disabled:opacity-50"
            >
              {loading ? 'Cargando unidades...' : errorMsg ? 'Reintentar' : 'Cargar más unidades'}
            </button>
          )}
        </div>
      ) : null}
      {showResults && errorMsg && items.length === 0 && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-[#002F2A] hover:bg-slate-50 disabled:opacity-50"
          >
            Reintentar
          </button>
      )}
      </div>
    </div>
  );
};

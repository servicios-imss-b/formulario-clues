import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Download,
  Lock,
  Search,
} from 'lucide-react';
import type { EntidadResumen } from '../types/clues';
import { saveOfflinePack } from '../lib/offlineDb';

interface EntitiesPageProps {
  entidades: EntidadResumen[];
  loading: boolean;
  isOnline: boolean;
  onSelectEntidad: (claveEntidad: string) => void;
  onBack: () => void;
}

export const EntitiesPage: React.FC<EntitiesPageProps> = ({
  entidades,
  loading,
  isOnline,
  onSelectEntidad,
  onBack,
}) => {
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState<'todas' | 'habilitadas' | 'con_datos'>(
    'todas'
  );
  const [downloadingClave, setDownloadingClave] = useState<string | null>(null);
  const [downloadedClaves, setDownloadedClaves] = useState<Record<string, number>>({});
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  const filtradas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entidades.filter((e) => {
      if (filtro === 'habilitadas' && !e.habilitado) return false;
      if (filtro === 'con_datos' && e.totalUnidades === 0) return false;
      if (!q) return true;
      return (
        e.nombre.toLowerCase().includes(q) ||
        e.claveEntidad.includes(q) ||
        e.claveInegiEstado.toLowerCase().includes(q)
      );
    });
  }, [entidades, search, filtro]);

  const handleDownloadOffline = async (
    evt: React.MouseEvent,
    entidad: EntidadResumen
  ) => {
    evt.stopPropagation();
    if (!isOnline) {
      setDownloadMsg('Se requiere conexión temporal para descargar el catálogo.');
      return;
    }
    setDownloadingClave(entidad.claveEntidad);
    setDownloadMsg(null);
    try {
      const res = await fetch(
        `/api/entidades/${encodeURIComponent(entidad.claveEntidad)}/offline-pack`
      );
      if (!res.ok) throw new Error('Error al descargar');
      const data = await res.json();
      await saveOfflinePack(entidad.claveEntidad, data.unidades || []);
      setDownloadedClaves((prev) => ({
        ...prev,
        [entidad.claveEntidad]: (data.unidades || []).length,
      }));
      setDownloadMsg(
        `Catálogo de ${entidad.nombre} (${(data.unidades || []).length} unidades) guardado para uso sin conexión.`
      );
    } catch {
      setDownloadMsg(
        `No se pudo descargar el paquete sin conexión de ${entidad.nombre}.`
      );
    } finally {
      setDownloadingClave(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-white/80 hover:text-white mb-2"
          >
            ← Volver al inicio
          </button>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-white">
            Selección de Entidad Federativa
          </h1>
          <p className="mt-1 text-sm text-white/90">
            Elige la entidad correspondiente para buscar tu unidad médica por
            CLUES.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar entidad..."
              className="w-full sm:w-56 min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-[#002F2A] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setFiltro('todas')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                filtro === 'todas'
                  ? 'bg-white text-[#002F2A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas ({entidades.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltro('habilitadas')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                filtro === 'habilitadas'
                  ? 'bg-white text-[#002F2A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Habilitadas
            </button>
            <button
              type="button"
              onClick={() => setFiltro('con_datos')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                filtro === 'con_datos'
                  ? 'bg-white text-[#002F2A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Con catálogo
            </button>
          </div>
        </div>
      </div>

      {downloadMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[#002F2A]"
        >
          {downloadMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl border border-slate-200 bg-slate-50 p-5 animate-pulse space-y-3"
            >
              <div className="h-4 w-24 rounded bg-slate-200" />
              <div className="h-6 w-40 rounded bg-slate-200" />
              <div className="h-2 w-full rounded bg-slate-200" />
              <div className="h-4 w-32 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtradas.map((entidad) => {
            const offlineCount = downloadedClaves[entidad.claveEntidad];
            const isBusy = downloadingClave === entidad.claveEntidad;

            return (
              <div
                key={entidad.id}
                onClick={() => onSelectEntidad(entidad.claveEntidad || entidad.nombre)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectEntidad(entidad.claveEntidad || entidad.nombre);
                  }
                }}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-[#002F2A] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#002F2A]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="tabular-nums font-medium">
                      {entidad.claveEntidad} · {entidad.claveInegiEstado}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        entidad.habilitado ? 'text-[#002F2A]' : 'text-[#611232]'
                      }`}
                    >
                      {entidad.habilitado ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
                          <span>Disponible</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cerrado</span>
                        </>
                      )}
                    </span>
                  </div>

                  <h2 className="mt-2 font-editorial text-lg font-semibold text-[#002F2A] group-hover:underline">
                    {entidad.nombre}
                  </h2>

                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-600">Avance de captura</span>
                      <span className="font-semibold text-[#002F2A]">
                        {entidad.porcentajeAvance}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#22C55E] transition-all"
                        style={{
                          width: `${Math.min(100, entidad.porcentajeAvance)}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span>
                      Pendientes: <strong>{entidad.pendientes}</strong>
                    </span>
                    <span>
                      Completadas: <strong>{entidad.completadas}</strong>
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => handleDownloadOffline(e, entidad)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    title="Descargar catálogo para trabajar sin internet"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isBusy
                        ? 'Guardando...'
                        : offlineCount !== undefined
                          ? `Offline (${offlineCount})`
                          : 'Guardar offline'}
                    </span>
                  </button>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#002F2A]">
                    <span>Buscar CLUES</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

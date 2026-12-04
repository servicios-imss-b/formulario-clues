import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Capturista, SyncQueueItem } from '../types/clues';
import { assignCapturistaToQueueItem, removeSyncedQueueItem } from '../lib/offlineDb';
import { validarCapturista } from '../lib/capturista';

interface SyncQueuePageProps {
  items: SyncQueueItem[];
  isOnline: boolean;
  syncingNow: boolean;
  onSyncNow: () => void;
  onRefresh: () => void;
  onBack: () => void;
  capturista: Capturista | null;
  onIdentify: () => void;
}

const ESTADO_LABELS: Record<
  SyncQueueItem['estado'],
  { label: string; color: string }
> = {
  guardado_localmente: {
    label: 'Guardado localmente',
    color: 'text-[#8A6414]',
  },
  pendiente_sincronizacion: {
    label: 'Pendiente de sincronización',
    color: 'text-[#8A6414]',
  },
  sincronizando: {
    label: 'Sincronizando...',
    color: 'text-[#002F2A]',
  },
  sincronizado: {
    label: 'Sincronizado y confirmado',
    color: 'text-[#15803D]',
  },
  error_sincronizacion: {
    label: 'Error de sincronización',
    color: 'text-[#611232]',
  },
};

export const SyncQueuePage: React.FC<SyncQueuePageProps> = ({
  items,
  isOnline,
  syncingNow,
  onSyncNow,
  onRefresh,
  onBack,
  capturista,
  onIdentify,
}) => {
  const [assigning, setAssigning] = useState<string | null>(null);
  const [assignError, setAssignError] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  const handleAssign = async (id: string) => {
    if (!capturista) return;
    setAssignBusy(true);
    setAssignError('');
    try {
      await assignCapturistaToQueueItem(id, capturista);
      setAssigning(null);
      onRefresh();
    } catch (error) {
      setAssignError(error instanceof Error ? error.message : 'No se pudo asignar el capturista.');
    } finally {
      setAssignBusy(false);
    }
  };
  const handleRemoveSynced = async (id: string) => {
    await removeSyncedQueueItem(id);
    onRefresh();
  };

  const pendingCount = items.filter((i) => i.estado !== 'sincronizado').length;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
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
            Cola de Sincronización Local
          </h1>
          <p className="mt-1 text-sm text-white/90">
            Los registros guardados sin internet se envían de forma idempotente
            en cuanto el servidor vuelve a estar disponible.
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline || syncingNow || pendingCount === 0}
          onClick={onSyncNow}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-[#39FF14] bg-[#002F2A] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_12px_rgba(57,255,20,0.6)] hover:bg-[#00453E] disabled:bg-[#002F2A]/50 disabled:text-white"
        >
          <RefreshCw
            className={`h-4 w-4 ${syncingNow ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {syncingNow ? 'Sincronizando...' : 'Sincronizar pendientes'}
          </span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
          <CheckCircle2
            className="mx-auto h-8 w-8 text-[#22C55E]"
            aria-hidden="true"
          />
          <p className="font-editorial text-lg font-semibold text-[#002F2A]">
            Sin registros pendientes en este dispositivo
          </p>
          <p className="text-sm text-slate-600">
            Todas las capturas enviadas se encuentran sincronizadas con el
            servidor.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {items.map((item) => {
            const meta = ESTADO_LABELS[item.estado];
            const autor = validarCapturista(item.draft.capturista);
            return (
              <div
                key={item.clientSubmissionId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#002F2A]">
                      {item.clues}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-600">{item.entidadNombre}</span>
                  </div>
                  <div className="font-medium text-slate-900">
                    {item.nombreUnidad}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {item.estado === 'sincronizado' ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[#15803D]"
                        aria-hidden="true"
                      />
                    ) : item.estado === 'error_sincronizacion' ? (
                      <AlertTriangle
                        className="h-3.5 w-3.5 text-[#611232]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        className="h-3.5 w-3.5 text-[#A57F2C]"
                        aria-hidden="true"
                      />
                    )}
                    <span className={`font-semibold ${meta.color}`}>
                      {meta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 tabular-nums">
                      {new Date(item.updatedAt).toLocaleString('es-MX')}
                    </span>
                  </div>
                  {item.errorDetalle && (
                    <p className="text-xs text-[#611232] mt-1">
                      {item.errorDetalle}
                    </p>
                  )}
                  {autor && <p className="text-xs text-slate-600">Capturista: {autor.nombre} · {autor.correo}</p>}
                  {!autor && item.estado !== 'sincronizado' && (
                    <div className="space-y-2 text-sm text-[#611232]">
                      <p>Este registro anterior no tiene capturista y no se sincronizará hasta asignarlo.</p>
                      {!capturista ? (
                        <button type="button" onClick={onIdentify} className="underline">Identificar capturista</button>
                      ) : assigning === item.clientSubmissionId ? (
                        <div className="space-y-2">
                          <p>¿Asignar a {capturista.nombre} ({capturista.correo})?</p>
                          <div className="flex gap-3">
                            <button type="button" disabled={assignBusy || syncingNow} onClick={() => handleAssign(item.clientSubmissionId)} className="font-semibold underline">Sí, asignar</button>
                            <button type="button" disabled={assignBusy} onClick={() => setAssigning(null)} className="underline">No</button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" disabled={syncingNow} onClick={() => { setAssignError(''); setAssigning(item.clientSubmissionId); }} className="font-semibold underline">Asignar capturista</button>
                      )}
                      {assigning === item.clientSubmissionId && assignError && <p role="alert">{assignError}</p>}
                    </div>
                  )}
                </div>

                {item.estado === 'sincronizado' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSynced(item.clientSubmissionId)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 self-start sm:self-center"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Limpiar historial</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

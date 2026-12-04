import type { FormularioDraft, SyncQueueItem } from '../types/clues';
import { registrarCapturista, validarCapturista } from './capturista';
import {
  deleteFormDraft,
  getAllSyncQueueItems,
  markOfflineUnidadEstado,
  updateSyncQueueItem,
} from './offlineDb';

export async function uploadAndSubmitUnidad(
  clues: string,
  clientSubmissionId: string,
  draft: FormularioDraft,
  origenOffline: boolean
): Promise<{ status: 'completed' | 'already_synced' }> {
  const capturista = validarCapturista(draft.capturista);
  if (!capturista) {
    throw new Error('Esta captura no tiene capturista. Asígnalo en la cola antes de sincronizar.');
  }
  await registrarCapturista(capturista);
  let archivoUrl = draft.fotografia.archivoUrl;

  if (!archivoUrl) {
    if (!draft.fotografia.imageDataUrl) {
      throw new Error('No hay fotografía capturada para enviar.');
    }
    const uploadRes = await fetch('/api/unidades/upload-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clues,
        imageDataUrl: draft.fotografia.imageDataUrl,
        anchoPx: draft.fotografia.anchoPx,
        altoPx: draft.fotografia.altoPx,
      }),
    });
    if (!uploadRes.ok) {
      const errData = await uploadRes.json().catch(() => ({}));
      throw new Error(errData.error || 'Error al subir la fotografía.');
    }
    const uploaded = await uploadRes.json();
    archivoUrl = uploaded.archivoUrl;
  }

  const submitRes = await fetch(
    `/api/unidades/${encodeURIComponent(clues)}/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientSubmissionId,
        origenOffline,
        capturista,
        identificacion: draft.identificacion,
        direccion: draft.direccion,
        horarios: draft.horarios,
        coordenadas: {
          latitudCapturada: draft.coordenadas.latitudCapturada,
          longitudCapturada: draft.coordenadas.longitudCapturada,
          precisionMetros: draft.coordenadas.precisionMetros,
          fueCorregida: draft.coordenadas.fueCorregida,
          confirmacionVisual: Boolean(draft.coordenadas.confirmacionVisual),
          observaciones: draft.coordenadas.observaciones,
        },
        fotografia: {
          archivoUrl,
          formato: draft.fotografia.formato || 'webp',
          pesoBytes: draft.fotografia.pesoBytes,
          anchoPx: draft.fotografia.anchoPx,
          altoPx: draft.fotografia.altoPx,
        },
        observacionesGenerales: draft.observacionesGenerales,
      }),
    }
  );

  if (!submitRes.ok) {
    const errData = await submitRes.json().catch(() => ({}));
    throw new Error(errData.error || 'Error al guardar el registro en el servidor.');
  }

  const data = await submitRes.json();
  await markOfflineUnidadEstado(clues, 'completado', true);
  await deleteFormDraft(clues);

  return {
    status: data.status === 'already_synced' ? 'already_synced' : 'completed',
  };
}

let syncInProgress = false;

export async function runPendingSynchronization(
  onProgress?: (items: SyncQueueItem[]) => void
): Promise<{ syncedCount: number; errorCount: number }> {
  if (syncInProgress) return { syncedCount: 0, errorCount: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedCount: 0, errorCount: 0 };
  }

  syncInProgress = true;
  let syncedCount = 0;
  let errorCount = 0;

  try {
    const items = await getAllSyncQueueItems();
    const pending = items.filter((i) => i.estado !== 'sincronizado');

    for (const item of pending) {
      if (!validarCapturista(item.draft.capturista)) {
        errorCount += 1;
        continue;
      }
      const syncingItem: SyncQueueItem = {
        ...item,
        estado: 'sincronizando',
        errorDetalle: undefined,
        updatedAt: new Date().toISOString(),
      };
      await updateSyncQueueItem(syncingItem);
      onProgress?.(await getAllSyncQueueItems());

      try {
        await uploadAndSubmitUnidad(
          item.clues,
          item.clientSubmissionId,
          item.draft,
          true
        );

        await updateSyncQueueItem({
          ...syncingItem,
          estado: 'sincronizado',
          updatedAt: new Date().toISOString(),
        });
        syncedCount += 1;
      } catch (err) {
        errorCount += 1;
        await updateSyncQueueItem({
          ...syncingItem,
          estado: 'error_sincronizacion',
          errorDetalle:
            err instanceof Error
              ? err.message
              : 'Error de conexión al sincronizar.',
          updatedAt: new Date().toISOString(),
        });
      }
      onProgress?.(await getAllSyncQueueItems());
    }
  } finally {
    syncInProgress = false;
  }

  return { syncedCount, errorCount };
}

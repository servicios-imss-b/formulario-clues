import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { validarCapturista } from './capturista';
import type {
  EntidadResumen,
  Capturista,
  FormularioDraft,
  SyncQueueItem,
  UnidadDetalle,
} from '../types/clues';

export interface CachedUnidadOffline {
  clues: string;
  claveEntidad: string;
  id: number;
  nombreUnidad: string;
  claveMunicipio: string;
  municipio: string;
  estadoCaptura: string;
  bloqueada: boolean;
  claveInstitucion: string | null;
  claveInegiEstado: string | null;
  nombreTipologia: string | null;
  nombreTipoEstablecimiento: string | null;
  sumaConjuntos: string | null;
  numeroExterior: string | null;
  tipoVialidad: string | null;
  vialidad: string | null;
  tipoAsentamiento: string | null;
  asentamiento: string | null;
  codigoPostal: string | null;
  pais: string | null;
  telefono: string | null;
  sitioWeb: string | null;
  latitudOriginal: number | null;
  longitudOriginal: number | null;
}

interface CluesGeoDB extends DBSchema {
  capturista: {
    key: string;
    value: { key: string; datos: Capturista };
  };
  entidades_cache: {
    key: string;
    value: {
      key: string;
      entidades: EntidadResumen[];
      cachedAt: string;
    };
  };
  unidades_cache: {
    key: string; // clues
    value: CachedUnidadOffline;
    indexes: { 'by-entidad': string };
  };
  form_drafts: {
    key: string; // clues
    value: FormularioDraft;
  };
  sync_queue: {
    key: string; // clientSubmissionId
    value: SyncQueueItem;
    indexes: { 'by-clues': string };
  };
}

let dbPromise: Promise<IDBPDatabase<CluesGeoDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<CluesGeoDB>('clues-georef-db', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('capturista')) {
          db.createObjectStore('capturista', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('entidades_cache')) {
          db.createObjectStore('entidades_cache', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('unidades_cache')) {
          const store = db.createObjectStore('unidades_cache', {
            keyPath: 'clues',
          });
          store.createIndex('by-entidad', 'claveEntidad');
        }
        if (!db.objectStoreNames.contains('form_drafts')) {
          db.createObjectStore('form_drafts', { keyPath: 'clues' });
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const sq = db.createObjectStore('sync_queue', {
            keyPath: 'clientSubmissionId',
          });
          sq.createIndex('by-clues', 'clues');
        }
      },
    });
  }
  return dbPromise;
}

export async function getCapturista(): Promise<Capturista | null> {
  const db = await getDb();
  return (await db.get('capturista', 'actual'))?.datos ?? null;
}

export async function saveCapturista(datos: Capturista) {
  const db = await getDb();
  await db.put('capturista', { key: 'actual', datos });
}

export async function saveEntidadesCache(entidades: EntidadResumen[]) {
  const db = await getDb();
  await db.put('entidades_cache', {
    key: 'all',
    entidades,
    cachedAt: new Date().toISOString(),
  });
}

export async function getEntidadesCache(): Promise<EntidadResumen[] | null> {
  const db = await getDb();
  const row = await db.get('entidades_cache', 'all');
  return row ? row.entidades : null;
}

export async function saveOfflinePack(
  claveEntidad: string,
  unidades: Omit<CachedUnidadOffline, 'claveEntidad'>[]
) {
  const db = await getDb();
  const tx = db.transaction('unidades_cache', 'readwrite');
  for (const u of unidades) {
    await tx.store.put({
      ...u,
      claveEntidad,
    });
  }
  await tx.done;
}

export async function searchOfflineUnidades(
  claveEntidad: string,
  q: string,
  page = 1,
  limit = 20
) {
  const db = await getDb();
  const all = await db.getAllFromIndex('unidades_cache', 'by-entidad', claveEntidad);
  const term = q.trim().toLowerCase();
  const filtered = term
    ? all.filter(
        (u) =>
          u.clues.toLowerCase().includes(term) ||
          u.nombreUnidad.toLowerCase().includes(term) ||
          u.municipio.toLowerCase().includes(term)
      )
    : all;

  const total = filtered.length;
  const start = (Math.max(page, 1) - 1) * limit;
  const items = filtered.slice(start, start + limit);

  return {
    items,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getOfflineUnidadByClues(
  clues: string,
  entidades: EntidadResumen[]
): Promise<UnidadDetalle | null> {
  const db = await getDb();
  const cached = await db.get('unidades_cache', clues.trim().toUpperCase());
  if (!cached) return null;

  const entidad = entidades.find(
    (e) => e.claveEntidad === cached.claveEntidad
  ) || {
    id: 0,
    claveEntidad: cached.claveEntidad,
    claveInegiEstado: cached.claveInegiEstado || '',
    nombre: cached.claveEntidad,
    latitudCentro: 23.6345,
    longitudCentro: -102.5528,
    habilitado: true,
    sumaConjuntosRegex: null,
  };

  return {
    id: cached.id,
    clues: cached.clues,
    nombreUnidad: cached.nombreUnidad,
    claveMunicipio: cached.claveMunicipio,
    municipio: cached.municipio,
    estadoCaptura: cached.estadoCaptura,
    bloqueada: cached.bloqueada,
    entidad: {
      id: entidad.id,
      claveEntidad: entidad.claveEntidad,
      claveInegiEstado: entidad.claveInegiEstado,
      nombre: entidad.nombre,
      latitudCentro: entidad.latitudCentro,
      longitudCentro: entidad.longitudCentro,
      habilitado: entidad.habilitado,
      sumaConjuntosRegex: entidad.sumaConjuntosRegex,
    },
    identificacion: {
      claveInstitucion: cached.claveInstitucion || '',
      claveInegiEstado: cached.claveInegiEstado || entidad.claveInegiEstado,
      nombreTipologia: cached.nombreTipologia || '',
      nombreTipoEstablecimiento: cached.nombreTipoEstablecimiento || '',
      sumaConjuntos: cached.sumaConjuntos || '',
    },
    direccion: {
      numeroExterior: cached.numeroExterior || '',
      tipoVialidad: cached.tipoVialidad || '',
      vialidad: cached.vialidad || '',
      tipoAsentamiento: cached.tipoAsentamiento || '',
      asentamiento: cached.asentamiento || '',
      claveMunicipio: cached.claveMunicipio,
      municipio: cached.municipio,
      claveEntidad: entidad.claveEntidad,
      entidad: entidad.nombre,
      codigoPostal: cached.codigoPostal || '',
      pais: cached.pais || 'México',
      telefono: cached.telefono || '8002981150',
      sitioWeb: cached.sitioWeb || 'https://imssbienestar.gob.mx/',
    },
    coordenadasOriginales:
      cached.latitudOriginal !== null && cached.longitudOriginal !== null
        ? {
            latitud: cached.latitudOriginal,
            longitud: cached.longitudOriginal,
            fuente: 'catalogo_oficial',
          }
        : null,
    horarios: [],
  };
}

export async function markOfflineUnidadEstado(
  clues: string,
  estadoCaptura: string,
  bloqueada: boolean
) {
  const db = await getDb();
  const existing = await db.get('unidades_cache', clues.trim().toUpperCase());
  if (existing) {
    existing.estadoCaptura = estadoCaptura;
    existing.bloqueada = bloqueada;
    await db.put('unidades_cache', existing);
  }
}

export async function saveFormDraft(draft: FormularioDraft) {
  const db = await getDb();
  await db.put('form_drafts', draft);
}

export async function getFormDraft(clues: string): Promise<FormularioDraft | null> {
  const db = await getDb();
  return (await db.get('form_drafts', clues.trim().toUpperCase())) ?? null;
}

export async function deleteFormDraft(clues: string) {
  const db = await getDb();
  await db.delete('form_drafts', clues.trim().toUpperCase());
}

export async function enqueueOfflineSync(item: SyncQueueItem) {
  const db = await getDb();
  await db.put('sync_queue', item);
}

export async function getAllSyncQueueItems(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  const items = await db.getAll('sync_queue');
  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function updateSyncQueueItem(item: SyncQueueItem) {
  const db = await getDb();
  await db.put('sync_queue', item);
}

export async function assignCapturistaToQueueItem(clientSubmissionId: string, capturista: Capturista) {
  const db = await getDb();
  const tx = db.transaction('sync_queue', 'readwrite');
  const item = await tx.store.get(clientSubmissionId);
  if (!item || item.estado === 'sincronizado' || item.estado === 'sincronizando' || validarCapturista(item.draft.capturista)) {
    await tx.done;
    throw new Error('El registro ya no está disponible para asignación.');
  }
  await tx.store.put({
    ...item,
    draft: { ...item.draft, capturista },
    estado: 'pendiente_sincronizacion',
    errorDetalle: undefined,
    updatedAt: new Date().toISOString(),
  });
  await tx.done;
}

export async function removeSyncedQueueItem(clientSubmissionId: string) {
  const db = await getDb();
  await db.delete('sync_queue', clientSubmissionId);
}

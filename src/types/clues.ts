export interface EntidadResumen {
  id: number;
  claveEntidad: string;
  claveInegiEstado: string;
  nombre: string;
  latitudCentro: number;
  longitudCentro: number;
  habilitado: boolean;
  habilitadoPor?: string | null;
  habilitadoEn?: string | null;
  sumaConjuntosRegex?: string | null;
  notas?: string | null;
  totalUnidades: number;
  completadas: number;
  enProgreso: number;
  pendientes: number;
  porcentajeAvance: number;
}

export interface UnidadBusquedaItem {
  id: number;
  clues: string;
  nombreUnidad: string;
  municipio: string;
  claveMunicipio: string;
  estadoCaptura: 'pendiente' | 'en_progreso' | 'completado' | string;
  bloqueada: boolean;
  completadaEn?: string | null;
}

export interface HorarioDia {
  diaSemana: number;
  nombreDia: string;
  sinServicio: boolean;
  horaApertura: string | null;
  horaCierre: string | null;
}

export interface UnidadDetalle {
  id: number;
  clues: string;
  nombreUnidad: string;
  claveMunicipio: string;
  municipio: string;
  estadoCaptura: string;
  bloqueada: boolean;
  completadaEn?: string | null;
  entidad: {
    id: number;
    claveEntidad: string;
    claveInegiEstado: string;
    nombre: string;
    latitudCentro: number;
    longitudCentro: number;
    habilitado: boolean;
    sumaConjuntosRegex?: string | null;
  };
  identificacion: {
    claveInstitucion: string;
    claveInegiEstado: string;
    nombreTipologia: string;
    nombreTipoEstablecimiento: string;
    sumaConjuntos?: string | null;
  } | null;
  direccion: {
    numeroExterior?: string | null;
    tipoVialidad?: string | null;
    vialidad?: string | null;
    tipoAsentamiento?: string | null;
    asentamiento?: string | null;
    claveMunicipio: string;
    municipio: string;
    claveEntidad: string;
    entidad: string;
    codigoPostal?: string | null;
    pais: string;
    telefono: string;
    sitioWeb: string;
  } | null;
  coordenadasOriginales: {
    latitud: number | null;
    longitud: number | null;
    fuente: string;
  } | null;
  horarios: HorarioDia[];
}

export interface Capturista {
  nombre: string;
  correo: string;
}

export interface FormularioDraft {
  clues: string;
  capturista?: Capturista;
  claveEntidad: string;
  stepIndex: number;
  updatedAt: string;
  identificacion: {
    cluesVerificada?: string;
    claveInstitucion: string;
    claveInegiEstado: string;
    nombreUnidad: string;
    nombreTipologia: string;
    nombreTipoEstablecimiento: string;
    sumaConjuntos: string;
    estatusOperacion?: string;
  };
  direccion: {
    fullAddress?: string;
    numeroExterior: string;
    tipoVialidad: string;
    vialidad: string;
    tipoAsentamiento: string;
    asentamiento: string;
    claveMunicipio: string;
    municipio: string;
    claveEntidad: string;
    entidad: string;
    codigoPostal: string;
    pais: string;
    telefono: string;
    sitioWeb: string;
  };
  horarios: HorarioDia[];
  coordenadas: {
    latitudOriginal: number | null;
    longitudOriginal: number | null;
    latitudCapturada: number | null;
    longitudCapturada: number | null;
    precisionMetros: number | null;
    fueCorregida: boolean;
    confirmacionVisual: boolean | null;
    observaciones: string;
  };
  fotografia: {
    imageDataUrl: string | null;
    archivoUrl: string | null;
    formato: string;
    pesoBytes: number;
    anchoPx: number;
    altoPx: number;
  };
  observacionesGenerales: string;
  verificaciones?: Record<string, boolean>;
  camposEnCorreccion?: Record<string, boolean>;
}

export type SyncQueueEstado =
  | 'guardado_localmente'
  | 'pendiente_sincronizacion'
  | 'sincronizando'
  | 'sincronizado'
  | 'error_sincronizacion';

export interface SyncQueueItem {
  clientSubmissionId: string;
  clues: string;
  nombreUnidad: string;
  entidadNombre: string;
  claveEntidad: string;
  estado: SyncQueueEstado;
  errorDetalle?: string;
  createdAt: string;
  updatedAt: string;
  draft: FormularioDraft;
}

export const DIAS_SEMANA_BASE: HorarioDia[] = [
  { diaSemana: 1, nombreDia: 'Lunes', sinServicio: false, horaApertura: '08:00', horaCierre: '16:00' },
  { diaSemana: 2, nombreDia: 'Martes', sinServicio: false, horaApertura: '08:00', horaCierre: '16:00' },
  { diaSemana: 3, nombreDia: 'Miércoles', sinServicio: false, horaApertura: '08:00', horaCierre: '16:00' },
  { diaSemana: 4, nombreDia: 'Jueves', sinServicio: false, horaApertura: '08:00', horaCierre: '16:00' },
  { diaSemana: 5, nombreDia: 'Viernes', sinServicio: false, horaApertura: '08:00', horaCierre: '16:00' },
  { diaSemana: 6, nombreDia: 'Sábado', sinServicio: true, horaApertura: null, horaCierre: null },
  { diaSemana: 7, nombreDia: 'Domingo', sinServicio: true, horaApertura: null, horaCierre: null },
];

import unidadesCatalogo from '../data/unidades_catalogo.json';
import coordenadasClues from '../data/coordenadas_clues.json';
import direccionesClues from '../data/direcciones_clues.json';
import type { UnidadDetalle } from '../types/clues';

interface UnidadCatalogo {
  nombreUnidad: string;
  nombreTipologia: string;
  claveEntidad: string;
  entidad: string;
  claveMunicipio: string;
  municipio: string;
  estatusOperacion: string;
  nivelAtencion: string;
}

export interface DireccionCatalogo {
  numeroExterior: string;
  tipoVialidad: string;
  vialidad: string;
  tipoAsentamiento: string;
  asentamiento: string;
  codigoPostal: string;
}

const catalogo: Record<string, string[]> = unidadesCatalogo;
const coordenadas: Record<string, number[]> = coordenadasClues;
const direcciones: Record<string, DireccionCatalogo> = direccionesClues;

export function getCoordenadasRegistradas(
  clues: string,
  originales: UnidadDetalle['coordenadasOriginales'] = null
): UnidadDetalle['coordenadasOriginales'] {
  if (originales && originales.latitud !== null && originales.longitud !== null &&
      Number.isFinite(originales.latitud) && Number.isFinite(originales.longitud)) {
    return originales;
  }
  const posicion = coordenadas[clues.trim().toUpperCase()];
  if (!posicion) return null;
  return { latitud: posicion[0], longitud: posicion[1], fuente: 'catalogo_local' };
}

export function getUnidadCatalogo(clues: string): UnidadCatalogo | undefined {
  const datos = catalogo[clues];
  if (!datos) return undefined;
  const [nombreUnidad, nombreTipologia, claveEntidad, entidad, claveMunicipio, municipio, estatusOperacion, nivelAtencion] = datos;
  return { nombreUnidad, nombreTipologia, claveEntidad, entidad, claveMunicipio, municipio, estatusOperacion, nivelAtencion };
}

export function getDireccionCatalogo(clues: string): DireccionCatalogo | undefined {
  return direcciones[clues.trim().toUpperCase()];
}

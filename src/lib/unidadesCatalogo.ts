import unidadesCatalogo from '../data/unidades_catalogo.json';
import coordenadasClues from '../data/coordenadas_clues.json';

interface UnidadCatalogo {
  nombreUnidad: string;
  nombreTipologia: string;
  claveEntidad: string;
  entidad: string;
  claveMunicipio: string;
  municipio: string;
  estatusOperacion: string;
  latitud: number | null;
  longitud: number | null;
}

const catalogo: Record<string, string[]> = unidadesCatalogo;
const coordenadas: Record<string, number[]> = coordenadasClues;

export function getUnidadCatalogo(clues: string): UnidadCatalogo | undefined {
  const clave = clues.trim().toUpperCase();
  const datos = catalogo[clave];
  if (!datos) return undefined;
  const [nombreUnidad, nombreTipologia, claveEntidad, entidad, claveMunicipio, municipio, estatusOperacion] = datos;
  const coordenada = coordenadas[clave];
  return {
    nombreUnidad,
    nombreTipologia,
    claveEntidad,
    entidad,
    claveMunicipio,
    municipio,
    estatusOperacion,
    latitud: coordenada?.[0] ?? null,
    longitud: coordenada?.[1] ?? null,
  };
}

import unidadesCatalogo from '../data/unidades_catalogo.json';

interface UnidadCatalogo {
  nombreUnidad: string;
  nombreTipologia: string;
  claveEntidad: string;
  entidad: string;
  claveMunicipio: string;
  municipio: string;
  estatusOperacion: string;
}

const catalogo: Record<string, string[]> = unidadesCatalogo;

export function getUnidadCatalogo(clues: string): UnidadCatalogo | undefined {
  const datos = catalogo[clues];
  if (!datos) return undefined;
  const [nombreUnidad, nombreTipologia, claveEntidad, entidad, claveMunicipio, municipio, estatusOperacion] = datos;
  return { nombreUnidad, nombreTipologia, claveEntidad, entidad, claveMunicipio, municipio, estatusOperacion };
}

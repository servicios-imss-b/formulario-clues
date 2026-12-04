import type { FormularioDraft } from '../types/clues';

type Direccion = FormularioDraft['direccion'];

export const addressFields: (keyof Direccion)[] = [
  'numeroExterior', 'tipoVialidad', 'vialidad', 'tipoAsentamiento',
  'asentamiento', 'claveMunicipio', 'municipio', 'claveEntidad', 'entidad',
];

export function buildFullAddress(direccion: Direccion): string {
  const joinWords = (...values: string[]) => values.map((value) => value.trim()).filter(Boolean).join(' ');
  return [
    direccion.numeroExterior.trim(),
    joinWords(direccion.tipoVialidad, direccion.vialidad),
    joinWords(direccion.tipoAsentamiento, direccion.asentamiento),
    direccion.claveMunicipio.trim(),
    direccion.municipio.trim(),
    direccion.claveEntidad.trim(),
    direccion.entidad.trim(),
  ].filter(Boolean).join(', ');
}

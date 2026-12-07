import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getCoordenadasRegistradas } from './unidadesCatalogo';

test('resuelve la referencia local por CLUES sin usar la ubicacion GPS', () => {
  assert.deepEqual(getCoordenadasRegistradas(' bcimb000034 '), {
    latitud: 31.876347, longitud: -116.620663, fuente: 'catalogo_local',
  });
  assert.notDeepEqual(
    getCoordenadasRegistradas('BCIMB000034'),
    getCoordenadasRegistradas('BCIMB000010')
  );
});

test('conserva la referencia del servidor o del catalogo descargado', () => {
  const originales = { latitud: 0, longitud: 0, fuente: 'servidor' };
  assert.deepEqual(getCoordenadasRegistradas('BCIMB000034', originales), originales);
});

test('reemplaza una referencia incompleta por un par local sin mezclar coordenadas', () => {
  const originales = { latitud: 19.4, longitud: null, fuente: 'servidor' };
  assert.deepEqual(getCoordenadasRegistradas('BCIMB000034', originales), {
    latitud: 31.876347, longitud: -116.620663, fuente: 'catalogo_local',
  });
  assert.equal(getCoordenadasRegistradas('SIN-REFERENCIA'), null);
});

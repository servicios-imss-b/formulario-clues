import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VerificationFields, updateVerificationField, verificationSteps } from '../components/VerificationFields';
import type { FormularioDraft } from '../types/clues';
import { buildFullAddress } from './fullAddress';

function draft(): FormularioDraft {
  return {
    clues: 'BCIMB000010',
    claveEntidad: '02',
    stepIndex: 4,
    updatedAt: '',
    identificacion: {
      claveInstitucion: '', claveInegiEstado: '', nombreUnidad: '',
      nombreTipologia: '', nombreTipoEstablecimiento: '', sumaConjuntos: '',
    },
    direccion: {
      numeroExterior: ' 12 ', tipoVialidad: 'Calle', vialidad: 'Principal',
      tipoAsentamiento: 'Colonia', asentamiento: 'Centro', claveMunicipio: '001',
      municipio: 'Ensenada', claveEntidad: '02', entidad: 'Baja California',
      codigoPostal: '12345', pais: 'México', telefono: '', sitioWeb: '',
    },
    horarios: [],
    coordenadas: {
      latitudOriginal: null, longitudOriginal: null, latitudCapturada: null,
      longitudCapturada: null, precisionMetros: null, fueCorregida: false,
      confirmacionVisual: null, observaciones: '',
    },
    fotografia: {
      imageDataUrl: null, archivoUrl: null, formato: '', pesoBytes: 0, anchoPx: 0, altoPx: 0,
    },
    observacionesGenerales: '',
    verificaciones: { 'direccion.fullAddress': true },
  };
}

test('combina los siete componentes en el orden indicado', () => {
  assert.equal(
    buildFullAddress(draft().direccion),
    '12, Calle Principal, Colonia Centro, 001, Ensenada, 02, Baja California'
  );
});

test('omite componentes vacíos sin añadir separadores', () => {
  const d = draft().direccion;
  assert.equal(buildFullAddress({ ...d, numeroExterior: '', tipoVialidad: '', asentamiento: '' }),
    'Principal, Colonia, 001, Ensenada, 02, Baja California');
});

test('una corrección de la dirección exige confirmar nuevamente el conjunto', () => {
  const previous = draft();
  const field = verificationSteps[1].find((item) => item.key === 'vialidad');
  assert.ok(field);
  const updated = updateVerificationField(previous, field, 'Nueva');
  assert.equal(updated.verificaciones?.['direccion.fullAddress'], false);
  assert.match(buildFullAddress(updated.direccion), /Calle Nueva/);
  assert.equal(previous.verificaciones?.['direccion.fullAddress'], true);
});

test('cambiar el código postal no invalida la dirección compuesta', () => {
  const field = verificationSteps[2].find((item) => item.key === 'codigoPostal');
  assert.ok(field);
  const updated = updateVerificationField(draft(), field, '54321');
  assert.equal(updated.verificaciones?.['direccion.fullAddress'], true);
});

test('muestra la dirección compuesta para confirmarla', () => {
  const form = draft();
  form.verificaciones = {};
  const html = renderToStaticMarkup(createElement(VerificationFields, {
    draft: form, step: 4, onChange: () => {},
  }));
  assert.match(html, /12, Calle Principal, Colonia Centro, 001, Ensenada, 02, Baja California/);
  assert.match(html, /Confirmo esta dirección/);
});

test('no muestra el tipo de establecimiento de un borrador anterior, confirmado o pendiente', () => {
  for (const confirmed of [false, true]) {
    const form = draft();
    form.identificacion.nombreTipoEstablecimiento = 'TIPO LEGADO';
    form.verificaciones = { 'identificacion.nombreTipoEstablecimiento': confirmed };
    const html = renderToStaticMarkup(createElement(VerificationFields, {
      draft: form, step: 0, onChange: () => {},
    }));
    assert.doesNotMatch(html, /Nombre tipo establecimiento|TIPO LEGADO/);
    assert.match(html, /Nombre de tipología/);
  }
});

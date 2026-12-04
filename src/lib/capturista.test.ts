import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { FormularioDraft } from '../types/clues';
import { uidCapturista, validarCapturista } from './capturista';
import { uploadAndSubmitUnidad } from './syncManager';

function draft(): FormularioDraft {
  return {
    clues: 'TEST000001',
    claveEntidad: '01',
    stepIndex: 0,
    updatedAt: '',
    identificacion: {
      claveInstitucion: '', claveInegiEstado: '', nombreUnidad: '',
      nombreTipologia: '', nombreTipoEstablecimiento: '', sumaConjuntos: '',
    },
    direccion: {
      numeroExterior: '', tipoVialidad: '', vialidad: '', tipoAsentamiento: '',
      asentamiento: '', claveMunicipio: '', municipio: '', claveEntidad: '',
      entidad: '', codigoPostal: '', pais: '', telefono: '', sitioWeb: '',
    },
    horarios: [],
    coordenadas: {
      latitudOriginal: null, longitudOriginal: null, latitudCapturada: null,
      longitudCapturada: null, precisionMetros: null, fueCorregida: false,
      confirmacionVisual: null, observaciones: '',
    },
    fotografia: {
      imageDataUrl: null, archivoUrl: '/uploads/fachadas/test.webp',
      formato: 'webp', pesoBytes: 1, anchoPx: 1, altoPx: 1,
    },
    observacionesGenerales: '',
  };
}

test('valida y normaliza nombre y correo declarados', () => {
  const persona = validarCapturista({ nombre: '  Ana  Pérez  ', correo: ' ANA@EJEMPLO.MX ' });
  assert.deepEqual(persona, { nombre: 'Ana Pérez', correo: 'ana@ejemplo.mx' });
  assert.equal(uidCapturista(persona.correo), 'declarado:ana@ejemplo.mx');
  assert.equal(validarCapturista({ nombre: 'Ana', correo: 'ana@ejemplo.mx' }), null);
  assert.equal(validarCapturista({ nombre: 'Ana Pérez', correo: 'correo-inválido' }), null);
  assert.equal(validarCapturista(null), null);
});

test('no envía una captura anterior sin capturista', async () => {
  let called = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { called = true; throw new Error('No debe enviar'); };
  try {
    await assert.rejects(uploadAndSubmitUnidad('TEST000001', 'id-1', draft(), true), /no tiene capturista/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('no envía capturas si el servidor no confirma la identidad', async () => {
  const captura = draft();
  captura.capturista = { nombre: 'Ana Pérez', correo: 'ana@ejemplo.mx' };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
  };
  try {
    await assert.rejects(uploadAndSubmitUnidad('TEST000001', 'id-2', captura, true), /no confirmó/);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('envía con la captura la identidad guardada en el borrador', async () => {
  const captura = draft();
  captura.capturista = { nombre: 'Ana Pérez', correo: 'ANA@EJEMPLO.MX' };
  const originalFetch = globalThis.fetch;
  let body: Record<string, unknown> | undefined;
  globalThis.fetch = async (url, init) => {
    if (url === '/api/capturistas') {
      return new Response(JSON.stringify({ registrado: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ error: 'CLUES no encontrada' }), { status: 404 });
  };
  try {
    await assert.rejects(uploadAndSubmitUnidad('TEST000001', 'id-2', captura, true), /CLUES no encontrada/);
    assert.deepEqual(body?.capturista, { nombre: 'Ana Pérez', correo: 'ana@ejemplo.mx' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

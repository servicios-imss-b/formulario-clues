import React, { useState } from 'react';
import type { FormularioDraft } from '../types/clues';
import { addressFields, buildFullAddress } from '../lib/fullAddress';

type Field =
  | { section: 'clues'; key: 'clues'; label: string; required: true }
  | {
      section: 'identificacion';
      key: keyof FormularioDraft['identificacion'];
      label: string;
      required: boolean;
    }
  | {
      section: 'direccion';
      key: keyof FormularioDraft['direccion'];
      label: string;
      required: boolean;
    };

export const verificationSteps: Field[][] = [
  [
    { section: 'clues', key: 'clues', label: 'CLUES', required: true },
    { section: 'identificacion', key: 'claveInstitucion', label: 'Clave de la institución', required: true },
    { section: 'identificacion', key: 'claveInegiEstado', label: 'Clave INEGI del estado (letras)', required: true },
    { section: 'identificacion', key: 'nombreUnidad', label: 'Nombre de la unidad', required: true },
    { section: 'identificacion', key: 'nombreTipologia', label: 'Nombre de tipología', required: true },
    { section: 'identificacion', key: 'nombreTipoEstablecimiento', label: 'Nombre tipo establecimiento', required: true },
    { section: 'identificacion', key: 'estatusOperacion', label: 'Estatus de operación', required: true },
  ],
  [
    { section: 'direccion', key: 'numeroExterior', label: 'Número exterior', required: false },
    { section: 'direccion', key: 'tipoVialidad', label: 'Tipo de vialidad', required: true },
    { section: 'direccion', key: 'vialidad', label: 'Vialidad', required: true },
  ],
  [
    { section: 'direccion', key: 'tipoAsentamiento', label: 'Tipo de asentamiento', required: true },
    { section: 'direccion', key: 'asentamiento', label: 'Asentamiento', required: true },
    { section: 'direccion', key: 'codigoPostal', label: 'Código postal', required: true },
  ],
  [
    { section: 'direccion', key: 'claveMunicipio', label: 'Clave del municipio', required: true },
    { section: 'direccion', key: 'municipio', label: 'Municipio', required: true },
    { section: 'direccion', key: 'claveEntidad', label: 'Clave de la entidad', required: true },
    { section: 'direccion', key: 'entidad', label: 'Entidad', required: true },
  ],
  [
    { section: 'direccion', key: 'pais', label: 'País', required: true },
    { section: 'direccion', key: 'telefono', label: 'Teléfono', required: true },
    { section: 'direccion', key: 'sitioWeb', label: 'Sitio web', required: true },
  ],
];

export function verificationFieldId(field: Field): string {
  return `${field.section}.${field.key}`;
}

export function verificationFieldValue(draft: FormularioDraft, field: Field): string {
  if (field.section === 'clues') return draft.identificacion.cluesVerificada ?? draft.clues;
  if (field.section === 'identificacion') {
    return draft.identificacion[field.key] ?? '';
  }
  return draft.direccion[field.key] ?? '';
}

export function updateVerificationField(draft: FormularioDraft, field: Field, value: string): FormularioDraft {
  const id = verificationFieldId(field);
  const common = {
    verificaciones: { ...draft.verificaciones, [id]: false },
    camposEnCorreccion: { ...draft.camposEnCorreccion, [id]: true },
  };
  if (field.section === 'clues') {
    return {
      ...draft,
      ...common,
      identificacion: { ...draft.identificacion, cluesVerificada: value },
    };
  }
  if (field.section === 'identificacion') {
    return {
      ...draft,
      ...common,
      identificacion: { ...draft.identificacion, [field.key]: value },
    };
  }
  return {
    ...draft,
    ...common,
    verificaciones: addressFields.includes(field.key)
      ? { ...common.verificaciones, 'direccion.fullAddress': false }
      : common.verificaciones,
    claveEntidad: field.key === 'claveEntidad' ? value : draft.claveEntidad,
    direccion: { ...draft.direccion, [field.key]: value },
  };
}

interface VerificationFieldsProps {
  draft: FormularioDraft;
  step: number;
  onChange: React.Dispatch<React.SetStateAction<FormularioDraft | null>>;
}

export const VerificationFields: React.FC<VerificationFieldsProps> = ({ draft, step, onChange }) => {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const fields = verificationSteps[step];
  const confirmedFields = fields.filter((field) => draft.verificaciones?.[verificationFieldId(field)]);
  const fullAddress = buildFullAddress(draft.direccion);
  const addressConfirmed = draft.verificaciones?.['direccion.fullAddress'] === true;
  const addressComplete = addressFields
    .filter((key) => key !== 'numeroExterior')
    .every((key) => draft.direccion[key]?.trim());

  const setConfirmed = (id: string, confirmed: boolean) => {
    onChange((previous) => previous ? {
      ...previous,
      verificaciones: { ...previous.verificaciones, [id]: confirmed },
      camposEnCorreccion: { ...previous.camposEnCorreccion, [id]: false },
    } : previous);
    setPendingId(null);
  };

  return <div className="space-y-4">
    <p className="text-sm text-slate-600">
      Revisa cada dato. Si es incorrecto, elige «No» para escribir el valor correcto.
      Cuando un dato opcional no aplique, puedes confirmarlo vacío. Para corregir
      uno confirmado, selecciónalo en «Datos confirmados».
    </p>
    {step === 4 && (
      addressConfirmed ? (
        <details className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[#002F2A]">
          <summary className="cursor-pointer font-semibold">Dirección completa confirmada</summary>
          <p className="mt-3 break-words">{fullAddress}</p>
          <button type="button" onClick={() => setConfirmed('direccion.fullAddress', false)} className="mt-2 font-semibold underline">
            Revisar dirección completa
          </button>
        </details>
      ) : (
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-700">DIRECCIÓN COMPLETA (FULL_ADDRESS)</div>
          <p className="break-words text-sm text-slate-900">{fullAddress || 'Completa los componentes de la dirección.'}</p>
          <p className="text-xs text-slate-600">
            Se genera con número exterior, vialidad, asentamiento, municipio y entidad, incluyendo sus claves.
          </p>
          {pendingId === 'direccion.fullAddress' ? (
            <div className="space-y-2" role="group" aria-label="Confirmación de dirección completa">
              <p className="text-sm font-medium text-slate-700">¿Estás seguro de confirmar esta dirección?</p>
              {!addressComplete && <p role="alert" className="text-sm text-[#611232]">Completa los componentes de la dirección antes de confirmarla.</p>}
              <div className="flex gap-2">
                <button type="button" disabled={!addressComplete} onClick={() => setConfirmed('direccion.fullAddress', true)}
                  className="rounded-lg bg-[#002F2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Sí</button>
                <button type="button" onClick={() => {
                  setPendingId(null);
                  onChange((previous) => previous ? {
                    ...previous,
                    stepIndex: 1,
                    verificaciones: { ...previous.verificaciones, 'direccion.fullAddress': false },
                  } : previous);
                }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">No, corregir componentes</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setPendingId('direccion.fullAddress')} className="text-sm font-semibold text-[#002F2A] underline">
              Confirmo esta dirección
            </button>
          )}
        </div>
      )
    )}
    {confirmedFields.length > 0 && (
      <details className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-[#002F2A]">
        <summary className="cursor-pointer font-semibold">
          Datos confirmados ({confirmedFields.length})
        </summary>
        <ul className="mt-3 space-y-3">
          {confirmedFields.map((field) => {
            const id = verificationFieldId(field);
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2">
                <span><strong>{field.label}:</strong> {verificationFieldValue(draft, field) || 'Sin dato'}</span>
                <button type="button" onClick={() => setConfirmed(id, false)} className="font-semibold underline">
                  Revisar {field.label}
                </button>
              </li>
            );
          })}
        </ul>
      </details>
    )}
    {fields.map((field) => {
      const id = verificationFieldId(field);
      const value = verificationFieldValue(draft, field);
      const confirmed = draft.verificaciones?.[id] === true;
      if (confirmed) return null;
      return (
        <div key={id} className="rounded-xl border border-slate-200 p-4 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">
            {field.label}{field.required ? ' *' : ''}
            <input
              type={field.key === 'sitioWeb' ? 'url' : field.key === 'telefono' ? 'tel' : 'text'}
              readOnly={Boolean(value) && !draft.camposEnCorreccion?.[id]}
              inputMode={field.key === 'codigoPostal' ? 'numeric' : undefined}
              maxLength={field.key === 'codigoPostal' ? 5 : undefined}
              value={value}
              onChange={(event) => {
                let nextValue = event.target.value;
                if (field.key === 'codigoPostal') nextValue = nextValue.replace(/\D/g, '');
                if (field.section === 'clues' || field.key === 'claveInegiEstado') nextValue = nextValue.toUpperCase();
                setPendingId(null);
                onChange((previous) => previous ? updateVerificationField(previous, field, nextValue) : previous);
              }}
              className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#002F2A] focus:outline-none read-only:bg-slate-100"
            />
          </label>
          {field.section === 'clues' && (
            <p className="text-xs text-slate-600">
              CLUES original: <span className="font-mono">{draft.clues}</span>. La corrección no cambia la unidad seleccionada.
            </p>
          )}
          {pendingId === id ? (
            <div className="space-y-2" role="group" aria-label={`Confirmación de ${field.label}`}>
              <p className="text-sm font-medium text-slate-700">¿Estás seguro de confirmar este dato?</p>
              {field.required && !value.trim() && (
                <p role="alert" className="text-sm text-[#611232]">Completa este dato antes de confirmarlo.</p>
              )}
              <div className="flex gap-2">
                <button type="button" disabled={field.required && !value.trim()} onClick={() => setConfirmed(id, true)}
                  className="rounded-lg bg-[#002F2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                  Sí
                </button>
                <button type="button" onClick={() => {
                  onChange((previous) => previous ? updateVerificationField(previous, field, '') : previous);
                  setPendingId(null);
                }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  No
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setPendingId(id)}
              className="text-sm font-semibold text-[#002F2A] underline">
              Confirmo este dato
            </button>
          )}
        </div>
      );
    })}
  </div>;
};

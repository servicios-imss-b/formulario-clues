import React, { useEffect, useRef, useState } from 'react';
import type { Capturista } from '../types/clues';
import { validarCapturista } from '../lib/capturista';

interface Props {
  actual: Capturista | null;
  onSave: (capturista: Capturista) => Promise<void>;
  onCancel: () => void;
}

export const CapturistaDialog: React.FC<Props> = ({ actual, onSave, onCancel }) => {
  const [nombre, setNombre] = useState(actual?.nombre ?? '');
  const [correo, setCorreo] = useState(actual?.correo ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => { firstRef.current?.focus(); }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const datos = validarCapturista({ nombre, correo });
    if (!datos) {
      setError('Ingresa tu nombre completo (al menos dos palabras) y un correo electrónico válido.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(datos);
    } catch {
      setError('No fue posible guardar tus datos en este dispositivo. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="capturista-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const controls = dialogRef.current?.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled)');
          if (!controls?.length) return;
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <h2 id="capturista-title" className="font-editorial text-xl font-semibold text-[#002F2A]">
          Datos del capturista
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Tus datos se asociarán a tus capturas y se recordarán en este dispositivo. El correo no se verifica.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-sm font-medium text-slate-800">
            Nombre completo
            <input ref={firstRef} type="text" autoComplete="name" required maxLength={200} value={nombre}
              onChange={(event) => setNombre(event.target.value)} placeholder="Jóse Martín Valdez López"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" />
          </label>
          <label className="block text-sm font-medium text-slate-800">
            Correo electrónico
            <input type="email" autoComplete="email" required maxLength={254} value={correo}
              onChange={(event) => setCorreo(event.target.value)} placeholder="jose.valdez@imssbienestar.gob.mx"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" />
          </label>
          {error && <p role="alert" className="text-sm text-[#611232]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onCancel} disabled={saving}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancelar</button>
            <button type="submit" disabled={saving}
              className="rounded-lg bg-[#002F2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? 'Guardando...' : 'Continuar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

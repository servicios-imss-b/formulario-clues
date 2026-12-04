import type { Capturista } from '../types/clues';

export function validarCapturista(value: unknown): Capturista | null {
  if (!value || typeof value !== 'object' || !('nombre' in value) || !('correo' in value)) return null;
  if (typeof value.nombre !== 'string' || typeof value.correo !== 'string') return null;
  const nombre = value.nombre.trim().replace(/\s+/g, ' ');
  const correo = value.correo.trim().toLowerCase();
  if (nombre.length > 200 || nombre.split(' ').filter(Boolean).length < 2 ||
      correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return null;
  return { nombre, correo };
}

export function uidCapturista(correo: string): string {
  return `declarado:${correo}`;
}

export async function registrarCapturista(capturista: Capturista): Promise<void> {
  const res = await fetch('/api/capturistas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(capturista),
  });
  if (!res.ok) throw new Error('El servidor no pudo registrar al capturista.');
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('El servidor no confirmó el registro del capturista.');
  }
  const result: unknown = await res.json();
  if (!result || typeof result !== 'object' || !('registrado' in result) || result.registrado !== true) {
    throw new Error('El servidor no confirmó el registro del capturista.');
  }
}

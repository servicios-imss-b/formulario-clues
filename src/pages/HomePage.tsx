import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import type { ConnectionHealth } from '../hooks/useOnlineStatus';
import type { EntidadResumen } from '../types/clues';
import { auth, googleAuthProvider } from '../lib/firebase';

interface HomePageProps {
  entidades: EntidadResumen[];
  loadingEntidades: boolean;
  connectionStatus: ConnectionHealth;
  pendingCount: number;
  firebaseUser: User | null;
  onStartRegistro: () => void;
  onGoSync: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  entidades,
  loadingEntidades,
  connectionStatus,
  pendingCount,
  firebaseUser,
  onStartRegistro,
  onGoSync,
}) => {
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const habilitadas = entidades.filter((e) => e.habilitado).length;
  const totalEntidades = entidades.length;

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      await fetch('/api/auth/session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      setAuthError('No se pudo completar el inicio de sesión con Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const connBanner = {
    verde: {
      title: 'Servidor conectado y sincronizado',
      desc: 'Los registros enviados se confirman de forma inmediata en PostgreSQL.',
      border: 'border-emerald-200',
      bg: 'bg-emerald-50/70',
      text: 'text-[#002F2A]',
      Icon: CheckCircle2,
    },
    amarillo: {
      title:
        pendingCount > 0
          ? `Sincronización pendiente (${pendingCount} registro/s)`
          : 'Conexión intermitente detectada',
      desc: 'Tus capturas se resguardan en el dispositivo y se enviarán automáticamente.',
      border: 'border-amber-200',
      bg: 'bg-amber-50/80',
      text: 'text-amber-950',
      Icon: RefreshCw,
    },
    rojo: {
      title: 'Trabajando sin conexión a internet',
      desc: 'Puedes consultar unidades descargadas y guardar capturas localmente.',
      border: 'border-rose-200',
      bg: 'bg-rose-50/70',
      text: 'text-[#611232]',
      Icon: WifiOff,
    },
  }[connectionStatus];

  const ConnIcon = connBanner.Icon;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 space-y-8">
      {/* Hero institucional */}
      <section className="mx-auto max-w-xl rounded-2xl border border-[#D9A935] bg-white/70 overflow-hidden">
        <div className="p-5 sm:p-7 flex flex-col items-center text-center space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-full bg-[#0A3A33] px-4 py-1.5 text-xs font-medium text-white">
              <span>Sistema Nacional de Salud</span>
              <span aria-hidden="true">·</span>
              <span>Cobertura 32 Entidades</span>
              <span aria-hidden="true">·</span>
              <span>Registro por CLUES</span>
            </div>

            <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold leading-tight text-[#002F2A]">
              Georreferenciación de Unidades Médicas
            </h1>

            <p className="font-georgia text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mx-auto">
              Localiza tu establecimiento mediante su clave CLUES, verifica los
              datos institucionales y horarios de atención, valida la ubicación
              exacta con GPS y registra la fotografía de fachada.
            </p>
          </div>

          <div className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <button
                type="button"
                onClick={onStartRegistro}
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-[#002F2A]/70 px-6 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#002F2A]/85 active:scale-[0.99]"
              >
                <span>Comenzar registro</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>

              {pendingCount > 0 && (
                <button
                  type="button"
                  onClick={onGoSync}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#A57F2C] bg-amber-50 px-5 py-3 text-sm font-semibold text-[#8A6414] hover:bg-amber-100"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Cola local ({pendingCount})</span>
                </button>
              )}
            </div>

            {/* Indicador de disponibilidad y conexión */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-left">
              <div className="rounded-xl border border-[#D9A935] bg-white/70 px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <ClipboardCheck
                    className="h-4 w-4 text-[#002F2A]"
                    aria-hidden="true"
                  />
                  <span>Disponibilidad de formularios</span>
                </div>
                {loadingEntidades ? (
                  <div className="mt-1.5 h-5 w-36 animate-pulse rounded bg-slate-200" />
                ) : (
                  <p className="mt-1 text-sm font-medium text-[#002F2A] tabular-nums">
                    {habilitadas} de {totalEntidades} entidades habilitadas
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border ${connBanner.border} ${connBanner.bg} px-4 py-3`}
              >
                <div
                  className={`flex items-center gap-2 text-xs font-semibold ${connBanner.text}`}
                >
                  <ConnIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{connBanner.title}</span>
                </div>
                <p className="mt-1 text-xs text-slate-700 leading-snug">
                  {connBanner.desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pasos del proceso en campo + identificación opcional del operador */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[#D9A935] bg-white/70 p-5">
            <div className="text-xs font-semibold text-[#A57F2C]">
              01 · Localización
            </div>
            <h2 className="mt-1.5 font-editorial text-lg font-semibold text-[#002F2A]">
              Búsqueda por CLUES
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Selecciona tu entidad federativa y encuentra tu unidad médica con
              autocompletado rápido, incluso sin conexión.
            </p>
          </div>

          <div className="rounded-xl border border-[#D9A935] bg-white/70 p-5">
            <div className="text-xs font-semibold text-[#A57F2C]">
              02 · Validación GPS
            </div>
            <h2 className="mt-1.5 font-editorial text-lg font-semibold text-[#002F2A]">
              Confirmación en mapa
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Compara las coordenadas del catálogo con tu GPS actual y corrige
              la ubicación conservando auditoría original.
            </p>
          </div>

          <div className="rounded-xl border border-[#D9A935] bg-white/70 p-5">
            <div className="text-xs font-semibold text-[#A57F2C]">
              03 · Evidencia
            </div>
            <h2 className="mt-1.5 font-editorial text-lg font-semibold text-[#002F2A]">
              Fachada y bloqueo
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Toma la fotografía de fachada optimizada en WebP y confirma el
              registro único para evitar duplicados.
            </p>
          </div>
        </div>

        {/* Acceso opcional de operador con Google (Firebase Auth) */}
        <div className="lg:col-span-4 rounded-xl border border-[#D9A935] bg-white/70 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#002F2A]">
            <ShieldCheck className="h-4 w-4 text-[#002F2A]" aria-hidden="true" />
            <span>Vinculación con Google (opcional)</span>
          </div>
          {firebaseUser ? (
            <div className="space-y-2.5 text-sm">
              <p className="text-slate-700 truncate">
                Sesión activa:{' '}
                <strong className="text-[#002F2A]">{firebaseUser.email}</strong>
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Cerrar sesión
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 leading-relaxed">
                Puedes vincular una cuenta de Google. La autoría de las capturas
                se registra por separado con el nombre y correo que declares.
              </p>
              <button
                type="button"
                disabled={authBusy || connectionStatus === 'rojo'}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                {authBusy ? 'Conectando...' : 'Vincular cuenta con Google'}
              </button>
              {authError && (
                <p className="text-xs text-[#611232]">{authError}</p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

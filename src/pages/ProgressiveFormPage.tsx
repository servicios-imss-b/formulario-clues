import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  DIAS_SEMANA_BASE,
  type Capturista,
  type EntidadResumen,
  type FormularioDraft,
  type UnidadDetalle,
} from '../types/clues';
import {
  enqueueOfflineSync,
  getFormDraft,
  getOfflineUnidadByClues,
  markOfflineUnidadEstado,
  saveFormDraft,
} from '../lib/offlineDb';
import { compressFacadePhoto } from '../lib/imageCompression';
import { uploadAndSubmitUnidad } from '../lib/syncManager';
import { ScheduleMatrix } from '../components/ScheduleMatrix';
import { UnitLocationMap } from '../components/UnitLocationMap';
import { VerificationFields, verificationFieldId, verificationFieldValue, verificationSteps } from '../components/VerificationFields';
import { buildFullAddress } from '../lib/fullAddress';
import { getCoordenadasRegistradas, getDireccionCatalogo, getUnidadCatalogo } from '../lib/unidadesCatalogo';
import { validarCapturista } from '../lib/capturista';
import clavesPorEntidad from '../data/clues_por_entidad.json';

interface ProgressiveFormPageProps {
  clues: string;
  capturista: Capturista;
  entidades: EntidadResumen[];
  isOnline: boolean;
  onExit: () => void;
  onCompletedOnline: () => void;
  onQueuedOffline: () => void;
}

const STEP_TITLES = [
  'Identificación institucional',
  'Vialidad y número exterior',
  'Asentamiento y código postal',
  'Municipio y entidad',
  'Dirección completa y contacto',
  'Matriz de horarios (24 h)',
  'Validación geográfica por GPS',
  'Fotografía de fachada',
];

function mergeDireccion(
  guardada: FormularioDraft['direccion'],
  inicial: FormularioDraft['direccion']
): FormularioDraft['direccion'] {
  const resultado = { ...inicial };
  (Object.keys(inicial) as Array<keyof FormularioDraft['direccion']>).forEach(
    (clave) => {
      const valor = guardada[clave];
      if (typeof valor === 'string' && valor.trim() !== '') {
        resultado[clave] = valor;
      }
    }
  );
  return resultado;
}

function buildInitialDraft(unidad: UnidadDetalle, capturista: Capturista): FormularioDraft {
  const direccionCatalogo = getDireccionCatalogo(unidad.clues);
  const claveInegiEstado = unidad.clues.trim().slice(0, 2).toUpperCase();

  return {
    clues: unidad.clues,
    capturista,
    claveEntidad: unidad.entidad.claveEntidad,
    stepIndex: 0,
    updatedAt: new Date().toISOString(),
    identificacion: {
      cluesVerificada: unidad.clues,
      claveInstitucion: 'IMB',
      claveInegiEstado,
      nombreUnidad: unidad.nombreUnidad || '',
      nombreTipologia: unidad.identificacion?.nombreTipologia || '',
      nombreTipoEstablecimiento:
        unidad.identificacion?.nombreTipoEstablecimiento || '',
      sumaConjuntos: unidad.identificacion?.sumaConjuntos || '',
      estatusOperacion: getUnidadCatalogo(unidad.clues)?.estatusOperacion || '',
    },
    direccion: {
      numeroExterior:
        unidad.direccion?.numeroExterior ||
        direccionCatalogo?.numeroExterior ||
        '',
      tipoVialidad:
        unidad.direccion?.tipoVialidad ||
        direccionCatalogo?.tipoVialidad ||
        '',
      vialidad:
        unidad.direccion?.vialidad || direccionCatalogo?.vialidad || '',
      tipoAsentamiento:
        unidad.direccion?.tipoAsentamiento ||
        direccionCatalogo?.tipoAsentamiento ||
        '',
      asentamiento:
        unidad.direccion?.asentamiento ||
        direccionCatalogo?.asentamiento ||
        '',
      claveMunicipio: unidad.direccion?.claveMunicipio || unidad.claveMunicipio,
      municipio: unidad.direccion?.municipio || unidad.municipio,
      claveEntidad:
        unidad.direccion?.claveEntidad || unidad.entidad.claveEntidad,
      entidad: unidad.direccion?.entidad || unidad.entidad.nombre,
      codigoPostal:
        unidad.direccion?.codigoPostal ||
        direccionCatalogo?.codigoPostal ||
        '',
      pais: unidad.direccion?.pais || 'México',
      telefono: unidad.direccion?.telefono || '8002981150',
      sitioWeb: unidad.direccion?.sitioWeb || 'https://imssbienestar.gob.mx/',
    },
    horarios:
      unidad.horarios && unidad.horarios.length === 7
        ? unidad.horarios
        : DIAS_SEMANA_BASE.map((d) => ({ ...d })),
    coordenadas: {
      latitudOriginal: unidad.coordenadasOriginales?.latitud ?? null,
      longitudOriginal: unidad.coordenadasOriginales?.longitud ?? null,
      latitudCapturada: null,
      longitudCapturada: null,
      precisionMetros: null,
      fueCorregida: false,
      confirmacionVisual: null,
      observaciones: '',
    },
    fotografia: {
      imageDataUrl: null,
      archivoUrl: null,
      formato: 'webp',
      pesoBytes: 0,
      anchoPx: 0,
      altoPx: 0,
    },
    observacionesGenerales: '',
    verificaciones: {},
  };
}

export const ProgressiveFormPage: React.FC<ProgressiveFormPageProps> = ({
  clues,
  capturista,
  entidades,
  isOnline,
  onExit,
  onCompletedOnline,
  onQueuedOffline,
}) => {
  const [unidad, setUnidad] = useState<UnidadDetalle | null>(null);
  const [draft, setDraft] = useState<FormularioDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [restoredDraftBanner, setRestoredDraftBanner] = useState(false);
  const [catalogoLocal, setCatalogoLocal] = useState(false);
  const [draftSaveError, setDraftSaveError] = useState('');
  const [assigningDraft, setAssigningDraft] = useState(false);

  // GPS states
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [awaitingCorrectionConfirm, setAwaitingCorrectionConfirm] =
    useState(false);

  // Camera states
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Submission states
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<
    null | { mode: 'online'; message: string } | { mode: 'offline'; message: string }
  >(null);

  useEffect(() => {
    let active = true;
    const loadUnidad = async () => {
      setLoading(true);
      setLoadError(null);
      setCatalogoLocal(false);
      try {
        let fetched: UnidadDetalle | null = null;
        let accesoDenegado = false;
        if (isOnline) {
          try {
            const res = await fetch(
              `/api/unidades/${encodeURIComponent(clues)}`
            );
            if (res.ok) {
              const data = await res.json();
              fetched = data.unidad;
            } else if (res.status === 401 || res.status === 403) {
              accesoDenegado = true;
            }
          } catch {
            // Intentar IndexedDB si falla red
          }
        }
        if (accesoDenegado) {
          if (active) setLoadError('El servidor no autorizó el acceso a esta unidad.');
          return;
        }
        if (!fetched) {
          fetched = await getOfflineUnidadByClues(clues, entidades);
        }
        if (!fetched) {
          const claves: Record<string, string[]> = clavesPorEntidad;
          const datos = getUnidadCatalogo(clues.trim().toUpperCase());
          const entidad = entidades.find(
            (e) =>
              !e.claveEntidad &&
              claves[e.nombre]?.includes(clues.trim().toUpperCase())
          );
          if (entidad && datos && datos.entidad === entidad.nombre) {
            fetched = {
              id: 0,
              clues: clues.trim().toUpperCase(),
              nombreUnidad: datos.nombreUnidad,
              claveMunicipio: datos.claveMunicipio,
              municipio: datos.municipio,
              estadoCaptura: 'pendiente',
              bloqueada: false,
              entidad: { ...entidad, claveEntidad: datos.claveEntidad },
              identificacion: {
                claveInstitucion: '',
                claveInegiEstado: '',
                nombreTipologia: datos.nombreTipologia,
                nombreTipoEstablecimiento: '',
              },
              direccion: {
                claveMunicipio: datos.claveMunicipio,
                municipio: datos.municipio,
                claveEntidad: datos.claveEntidad,
                entidad: datos.entidad,
                pais: 'México',
                telefono: '8002981150',
                sitioWeb: 'https://imssbienestar.gob.mx/',
              },
              coordenadasOriginales: null,
              horarios: [],
            };
            if (active) setCatalogoLocal(true);
          }
        }
        if (!active) return;

        if (!fetched) {
          setLoadError(
            'No se encontró la unidad médica. Verifica la CLUES o descarga el catálogo de la entidad.'
          );
          return;
        }
        fetched = {
          ...fetched,
          coordenadasOriginales: getCoordenadasRegistradas(fetched.clues, fetched.coordenadasOriginales),
        };
        setUnidad(fetched);

        const savedDraft = await getFormDraft(fetched.clues);
        if (savedDraft) {
          const initial = buildInitialDraft(fetched, capturista);
          const wasEmpty = !savedDraft.verificaciones &&
            !savedDraft.identificacion.nombreUnidad &&
            !savedDraft.identificacion.claveInstitucion &&
            !savedDraft.identificacion.nombreTipologia &&
            !savedDraft.direccion.municipio;

          const identificacion = {
            ...initial.identificacion,
            ...savedDraft.identificacion,
            cluesVerificada:
              savedDraft.identificacion.cluesVerificada ?? savedDraft.clues,
            // La institución y la clave del estado se derivan siempre de la
            // CLUES capturada, sin importar lo que traiga el borrador.
            claveInstitucion: 'IMB',
            claveInegiEstado: initial.identificacion.claveInegiEstado,
            nombreUnidad:
              savedDraft.identificacion.nombreUnidad ||
              initial.identificacion.nombreUnidad,
            nombreTipologia:
              savedDraft.identificacion.nombreTipologia ||
              initial.identificacion.nombreTipologia,
            estatusOperacion:
              savedDraft.identificacion.estatusOperacion ||
              initial.identificacion.estatusOperacion,
          };

          const direccion = mergeDireccion(
            savedDraft.direccion,
            initial.direccion
          );

          const verificaciones = { ...(savedDraft.verificaciones ?? {}) };
          if (
            savedDraft.identificacion.claveInstitucion !==
            identificacion.claveInstitucion
          ) {
            verificaciones['identificacion.claveInstitucion'] = false;
          }
          if (
            savedDraft.identificacion.claveInegiEstado !==
            identificacion.claveInegiEstado
          ) {
            verificaciones['identificacion.claveInegiEstado'] = false;
          }
          const camposDireccion = [
            'numeroExterior',
            'tipoVialidad',
            'vialidad',
            'tipoAsentamiento',
            'asentamiento',
            'codigoPostal',
          ] as const;
          let direccionCambio = false;
          camposDireccion.forEach((campo) => {
            if (savedDraft.direccion[campo] !== direccion[campo]) {
              direccionCambio = true;
              verificaciones[`direccion.${campo}`] = false;
            }
          });
          if (direccionCambio) {
            verificaciones['direccion.fullAddress'] = false;
          }

          setDraft({
            ...savedDraft,
            claveEntidad: wasEmpty ? initial.claveEntidad : savedDraft.claveEntidad,
            stepIndex: savedDraft.verificaciones ? savedDraft.stepIndex : 0,
            verificaciones,
            coordenadas: {
              ...savedDraft.coordenadas,
              ...(savedDraft.coordenadas.latitudOriginal === null ||
                  savedDraft.coordenadas.longitudOriginal === null
                ? {
                    latitudOriginal: initial.coordenadas.latitudOriginal,
                    longitudOriginal: initial.coordenadas.longitudOriginal,
                  }
                : {}),
            },
            identificacion,
            direccion,
          });
          setRestoredDraftBanner(true);
        } else {
          setDraft(buildInitialDraft(fetched, capturista));
        }
      } catch {
        if (active) {
          setLoadError('Error al cargar la información de la unidad médica.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUnidad();
    return () => {
      active = false;
    };
  }, [clues, entidades, isOnline, capturista]);

  // Auto-guardado continuo en IndexedDB
  useEffect(() => {
    if (!draft || validarCapturista(draft.capturista)?.correo !== capturista.correo) return;
    const timer = setTimeout(() => {
      saveFormDraft({
        ...draft,
        updatedAt: new Date().toISOString(),
      }).then(() => setDraftSaveError('')).catch((error: unknown) => {
        console.error('No se pudo guardar el borrador:', error);
        setDraftSaveError('No se pudo guardar el borrador en este dispositivo.');
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [draft, capturista.correo]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-4">
        <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-slate-50" />
      </div>
    );
  }

  if (loadError || !unidad || !draft) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-[#611232]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
            <span>No es posible abrir el formulario</span>
          </div>
          <p className="text-sm text-slate-700">{loadError}</p>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] rounded-xl bg-[#002F2A] px-5 py-2.5 text-sm font-medium text-white"
          >
            Regresar a búsqueda
          </button>
        </div>
      </div>
    );
  }

  const autorDraft = validarCapturista(draft.capturista);
  if (!autorDraft || autorDraft.correo !== capturista.correo) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <h1 className="font-semibold text-[#002F2A]">
            {!autorDraft ? 'Asignar borrador anterior' : 'Borrador de otro capturista'}
          </h1>
          <p className="text-sm text-slate-700">
            {!autorDraft
              ? `Este borrador no tiene capturista. Confirma si deseas asignarlo a ${capturista.nombre} (${capturista.correo}).`
              : `Este borrador pertenece a ${autorDraft.nombre} (${autorDraft.correo}). Cambia al capturista correspondiente para continuarlo.`}
          </p>
          {draftSaveError && <p role="alert" className="text-sm text-[#611232]">{draftSaveError}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={onExit} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Volver</button>
            {!autorDraft && (
              <button type="button" disabled={assigningDraft} onClick={async () => {
                setAssigningDraft(true);
                try {
                  const asignado = { ...draft, capturista, updatedAt: new Date().toISOString() };
                  await saveFormDraft(asignado);
                  setDraft(asignado);
                  setDraftSaveError('');
                } catch (error) {
                  console.error('No se pudo asignar el borrador:', error);
                  setDraftSaveError('No se pudo guardar la asignación del borrador.');
                } finally {
                  setAssigningDraft(false);
                }
              }} className="rounded-lg bg-[#002F2A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {assigningDraft ? 'Guardando...' : 'Confirmar asignación'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!unidad.entidad.habilitado) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-[#611232]">
            <Lock className="h-5 w-5" aria-hidden="true" />
            <span>Formulario deshabilitado</span>
          </div>
          <p className="text-sm text-slate-700">
            El formulario para {unidad.entidad.nombre} se encuentra cerrado por
            disposición administrativa.
          </p>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] rounded-xl bg-[#002F2A] px-5 py-2.5 text-sm font-medium text-white"
          >
            Volver
          </button>
        </div>
      </div>
    );
  }

  if (unidad.bloqueada || unidad.estadoCaptura === 'completado') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-[#611232]">
            <Lock className="h-5 w-5" aria-hidden="true" />
            <span>CLUES completada y bloqueada</span>
          </div>
          <p className="text-sm text-slate-700">
            La unidad <strong>{unidad.clues}</strong> ({unidad.nombreUnidad}) ya
            fue registrada y validada anteriormente, por lo que no admite
            modificaciones.
          </p>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] rounded-xl bg-[#002F2A] px-5 py-2.5 text-sm font-medium text-white"
          >
            Seleccionar otra unidad
          </button>
        </div>
      </div>
    );
  }

  if (submitResult) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5 text-center">
          {submitResult.mode === 'online' ? (
            <CheckCircle2
              className="mx-auto h-14 w-14 text-[#22C55E]"
              aria-hidden="true"
            />
          ) : (
            <Clock
              className="mx-auto h-14 w-14 text-[#A57F2C]"
              aria-hidden="true"
            />
          )}

          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#002F2A]">
            {submitResult.mode === 'online'
              ? '¡Registro completado correctamente!'
              : 'Guardado localmente · Pendiente de sincronización'}
          </h1>

          <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-lg mx-auto">
            {submitResult.message}
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1 text-left">
            <div>
              <strong>CLUES:</strong>{' '}
              <span className="font-mono">{unidad.clues}</span>
            </div>
            <div>
              <strong>Establecimiento:</strong> {draft.identificacion.nombreUnidad}
            </div>
            <div>
              <strong>Coordenadas registradas:</strong>{' '}
              <span className="tabular-nums">
                {draft.coordenadas.latitudCapturada?.toFixed(6)},{' '}
                {draft.coordenadas.longitudCapturada?.toFixed(6)}
              </span>{' '}
              ({draft.coordenadas.fueCorregida ? 'Ubicación corregida' : 'Ubicación confirmada'})
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="w-full sm:w-auto min-h-[48px] rounded-xl bg-[#002F2A] px-8 py-3 text-sm font-semibold text-white hover:bg-[#00453E]"
          >
            Volver al listado de unidades
          </button>
        </div>
      </div>
    );
  }

  const totalSteps = STEP_TITLES.length;
  const currentStep = Math.min(Math.max(draft.stepIndex, 0), totalSteps - 1);
  const progressPct = Math.round(((currentStep + 1) / totalSteps) * 100);

  const validateVerificationStep = (step: number): string | null => {
    for (const field of verificationSteps[step]) {
      if (field.required && !verificationFieldValue(draft, field).trim()) {
        return `Completa ${field.label.toLowerCase()}.`;
      }
      if (!draft.verificaciones?.[verificationFieldId(field)]) {
        return `Confirma ${field.label.toLowerCase()}.`;
      }
    }
    return null;
  };

  const validateStep = (step: number): string | null => {
    if (step < verificationSteps.length) {
      const error = validateVerificationStep(step);
      if (error) return error;
    }
    if (step === 0) {
      if (!draft.identificacion.claveInstitucion.trim())
        return 'La clave de la institución es obligatoria.';
      if (!draft.identificacion.claveInegiEstado.trim())
        return 'La clave INEGI del estado es obligatoria.';
      if (!draft.identificacion.nombreUnidad.trim())
        return 'El nombre oficial de la unidad es obligatorio.';
      if (!draft.identificacion.nombreTipologia.trim())
        return 'El nombre de tipología es obligatorio.';
      if (!draft.identificacion.nombreTipoEstablecimiento.trim())
        return 'El tipo de establecimiento es obligatorio.';
    }

    if (step === 4) {
      if (!draft.verificaciones?.['direccion.fullAddress'])
        return 'Confirma la dirección completa.';
      const regexStr = unidad.entidad.sumaConjuntosRegex;
      if (regexStr) {
        try {
          const rx = new RegExp(regexStr);
          if (!rx.test(buildFullAddress(draft.direccion))) {
            return 'La dirección completa no cumple con la regla configurada para esta entidad.';
          }
        } catch {
          // Ignorar regex malformada
        }
      }
    }

    if (step === 1) {
      if (!draft.direccion.tipoVialidad.trim())
        return 'Indica el tipo de vialidad.';
      if (!draft.direccion.vialidad.trim())
        return 'Indica el nombre de la vialidad.';
    }

    if (step === 2) {
      if (!draft.direccion.tipoAsentamiento.trim())
        return 'Indica el tipo de asentamiento.';
      if (!draft.direccion.asentamiento.trim())
        return 'Indica el nombre del asentamiento.';
      if (!/^\d{5}$/.test(draft.direccion.codigoPostal.trim()))
        return 'El código postal debe tener exactamente 5 dígitos.';
    }

    if (step === 3) {
      if (!draft.direccion.claveMunicipio.trim())
        return 'La clave INEGI municipal es obligatoria.';
      if (!draft.direccion.municipio.trim())
        return 'El nombre del municipio es obligatorio.';
    }

    if (step === 4) {
      if (!draft.direccion.telefono.trim())
        return 'El teléfono institucional es obligatorio.';
      if (!draft.direccion.sitioWeb.trim())
        return 'El sitio web institucional es obligatorio.';
    }

    if (step === 5) {
      for (const h of draft.horarios) {
        if (!h.sinServicio) {
          if (!h.horaApertura || !h.horaCierre) {
            return `Completa el horario de apertura y cierre para ${h.nombreDia}.`;
          }
          if (h.horaApertura >= h.horaCierre) {
            return `En ${h.nombreDia}, la hora de apertura debe ser menor a la de cierre.`;
          }
        }
      }
    }

    if (step === 6) {
      if (
        draft.coordenadas.latitudCapturada === null ||
        draft.coordenadas.longitudCapturada === null ||
        draft.coordenadas.confirmacionVisual === null
      ) {
        return 'Debes activar tu ubicación GPS y confirmar si corresponde a tu unidad médica.';
      }
    }

    if (step === 7) {
      if (!draft.fotografia.imageDataUrl) {
        return 'La fotografía de fachada es obligatoria para finalizar el registro.';
      }
    }

    return null;
  };

  const handleNext = () => {
    setStepError(null);
    setDraft((prev) =>
      prev
        ? { ...prev, stepIndex: Math.min(totalSteps - 1, prev.stepIndex + 1) }
        : prev
    );
  };

  const handlePrev = () => {
    setStepError(null);
    setDraft((prev) =>
      prev ? { ...prev, stepIndex: Math.max(0, prev.stepIndex - 1) } : prev
    );
  };

  const handleActivateGps = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Tu navegador o dispositivo no soporta geolocalización GPS.');
      return;
    }

    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        setAwaitingCorrectionConfirm(false);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                coordenadas: {
                  ...prev.coordenadas,
                  latitudCapturada: pos.coords.latitude,
                  longitudCapturada: pos.coords.longitude,
                  precisionMetros: pos.coords.accuracy ?? null,
                  confirmacionVisual: null,
                  fueCorregida: false,
                },
              }
            : prev
        );
      },
      (err) => {
        setGpsBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Permiso de ubicación denegado. Activa el permiso de ubicación en la configuración de tu navegador (candado junto a la dirección web) e inténtalo de nuevo.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError(
            'No fue posible obtener señal GPS. Verifica que la ubicación del teléfono esté encendida y sal a un espacio despejado.'
          );
        } else {
          setGpsError(
            'Tiempo de espera agotado al obtener coordenadas GPS. Intenta nuevamente.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const handleConfirmLocation = (isCorrectUnit: boolean) => {
    setStepError(null);
    if (isCorrectUnit) {
      setAwaitingCorrectionConfirm(false);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              coordenadas: {
                ...prev.coordenadas,
                fueCorregida: false,
                confirmacionVisual: true,
              },
              stepIndex: 7,
            }
          : prev
      );
    } else {
      setAwaitingCorrectionConfirm(true);
    }
  };

  const handleSaveCorrectedCoordinates = () => {
    setStepError(null);
    setAwaitingCorrectionConfirm(false);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            coordenadas: {
              ...prev.coordenadas,
              fueCorregida: true,
              confirmacionVisual: false,
            },
            stepIndex: 7,
          }
        : prev
    );
  };

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const compressed = await compressFacadePhoto(file);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              fotografia: {
                imageDataUrl: compressed.dataUrl,
                archivoUrl: null,
                formato: compressed.formato,
                pesoBytes: compressed.pesoBytes,
                anchoPx: compressed.anchoPx,
                altoPx: compressed.altoPx,
              },
            }
          : prev
      );
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la fotografía.'
      );
    } finally {
      setPhotoBusy(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleFinalSubmit = async () => {
    for (let step = 0; step < totalSteps; step++) {
      const error = validateStep(step);
      if (error) {
        setStepError(error);
        setDraft((previous) => previous ? { ...previous, stepIndex: step } : previous);
        return;
      }
    }
    setStepError(null);
    setSubmitting(true);

    const clientSubmissionId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const fullAddress = buildFullAddress(draft.direccion);
    const capturaCompleta: FormularioDraft = {
      ...draft,
      identificacion: { ...draft.identificacion, sumaConjuntos: fullAddress },
      direccion: { ...draft.direccion, fullAddress },
    };

    const queuePayload = {
      clientSubmissionId,
      clues: unidad.clues,
      nombreUnidad: draft.identificacion.nombreUnidad,
      entidadNombre: draft.direccion.entidad,
      claveEntidad: draft.direccion.claveEntidad,
      estado: 'pendiente_sincronizacion' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      draft: capturaCompleta,
    };

    if (!isOnline) {
      try {
        await enqueueOfflineSync({
          ...queuePayload,
          estado: 'guardado_localmente',
        });
        let avisoEstado = '';
        try {
          await markOfflineUnidadEstado(unidad.clues, 'en_progreso', false);
        } catch (error) {
          console.error('No se pudo actualizar el estado local de la unidad:', error);
          avisoEstado = ' No se pudo actualizar el estado local de la unidad.';
        }
        onQueuedOffline();
        setSubmitResult({
          mode: 'offline',
          message:
            'Sin conexión a internet en este momento. La información, coordenadas GPS y fotografía WebP quedaron resguardadas en el dispositivo y se enviarán al servidor cuando regrese la señal. La CLUES no se marcará como completada hasta recibir confirmación de PostgreSQL.' + avisoEstado,
        });
      } catch (error) {
        console.error('No se pudo guardar la captura en la cola:', error);
        setStepError('No se pudo guardar la captura en la cola local. Inténtalo de nuevo.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      await uploadAndSubmitUnidad(
        unidad.clues,
        clientSubmissionId,
        capturaCompleta,
        false
      );
      onCompletedOnline();
      setSubmitResult({
        mode: 'online',
        message:
          'La información institucional, matriz de horarios, validación geográfica y fotografía de fachada fueron guardadas en PostgreSQL. La CLUES ha quedado bloqueada para prevenir duplicados.',
      });
    } catch (submitErr) {
      // Si falló la red durante el envío, resguardar en cola local para no perder el trabajo
      try {
        await enqueueOfflineSync({
          ...queuePayload,
          estado: 'pendiente_sincronizacion',
          errorDetalle:
            submitErr instanceof Error
              ? submitErr.message
              : 'Interrupción de red durante el envío',
        });
        onQueuedOffline();
        setSubmitResult({
          mode: 'offline',
          message:
            'Ocurrió una interrupción al contactar al servidor, pero tu captura completa quedó guardada localmente en cola de sincronización para reintento automático.',
        });
      } catch (error) {
        console.error('No se pudo guardar la captura en la cola:', error);
        setStepError('Falló el envío y no se pudo guardar la captura en la cola local. Inténtalo de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8 space-y-6 pb-24">
      {/* Encabezado de unidad + barra de progreso */}
      <div className="space-y-4">
        {draftSaveError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-[#611232]">{draftSaveError}</p>}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onExit}
            className="text-xs font-medium text-slate-500 hover:text-[#002F2A]"
          >
            ← Salir del formulario
          </button>
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            Paso {currentStep + 1} de {totalSteps} ({progressPct}%)
          </span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-[#22C55E] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-mono font-bold text-[#002F2A]">
              {unidad.clues}
            </span>
            {unidad.nombreUnidad && (
              <>
                <span className="mx-2 text-slate-400">·</span>
                <span className="font-medium text-slate-800">
                  {unidad.nombreUnidad}
                </span>
              </>
            )}
          </div>
          <span className="text-slate-600">{unidad.entidad.nombre}</span>
        </div>

        {catalogoLocal && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            Se muestran los datos disponibles del catálogo local. Completa los
            faltantes; la sincronización requiere que la unidad exista en el servidor.
          </div>
        )}

        {restoredDraftBanner && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
            <span>Se recuperó tu avance guardado localmente en este dispositivo.</span>
            <button
              type="button"
              onClick={() => setRestoredDraftBanner(false)}
              className="font-semibold underline"
            >
              Ocultar
            </button>
          </div>
        )}
      </div>

      {/* Tarjeta de pregunta progresiva */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 space-y-6">
        <div className="border-b border-slate-100 pb-4">
          <div className="text-xs font-semibold text-[#A57F2C]">
            Pregunta {currentStep + 1} de {totalSteps}
          </div>
          <h1 className="mt-1 font-editorial text-xl sm:text-2xl font-semibold text-[#002F2A]">
            {STEP_TITLES[currentStep]}
          </h1>
        </div>

        {stepError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#611232]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{stepError}</span>
          </div>
        )}

        {currentStep < verificationSteps.length && (
          <VerificationFields key={currentStep} draft={draft} step={currentStep} onChange={setDraft} />
        )}

        {/* PASO 5: Matriz de horarios */}
        {currentStep === 5 && (
          <ScheduleMatrix
            horarios={draft.horarios}
            onChange={(nextHorarios) =>
              setDraft({ ...draft, horarios: nextHorarios })
            }
          />
        )}

        {/* PASO 6: Validación mediante GPS y Mapa */}
        {currentStep === 6 && (
          <div className="space-y-5">
            {draft.coordenadas.latitudCapturada === null ||
            draft.coordenadas.longitudCapturada === null ? (
              <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center space-y-5">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#002F2A] text-white">
                  <MapPin className="h-7 w-7 text-[#4ADE80]" aria-hidden="true" />
                </div>
                <p className="font-georgia text-base sm:text-lg text-[#002F2A] max-w-md mx-auto leading-relaxed">
                  El mapa muestra la ubicación registrada de tu CLUES cuando
                  está disponible. Activa la ubicación de tu dispositivo para
                  compararla con el lugar donde te encuentras.
                </p>

                {gpsError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-white p-4 text-left text-xs text-[#611232] space-y-1"
                  >
                    <div className="font-semibold">
                      No se pudo obtener la ubicación GPS
                    </div>
                    <p>{gpsError}</p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={handleActivateGps}
                  className="w-full sm:w-auto min-h-[54px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#002F2A] px-8 py-3.5 text-base font-semibold text-white hover:bg-[#00453E] disabled:opacity-60"
                >
                  <Navigation className="h-5 w-5 text-[#4ADE80]" aria-hidden="true" />
                  <span>
                    {gpsBusy ? 'Obteniendo coordenadas GPS...' : 'ACTIVAR MI UBICACIÓN'}
                  </span>
                </button>
              </div>
              <UnitLocationMap
                gpsLat={null}
                gpsLng={null}
                gpsAccuracy={null}
                cluesLat={draft.coordenadas.latitudOriginal}
                cluesLng={draft.coordenadas.longitudOriginal}
                clues={unidad.clues}
                nombreUnidad={draft.identificacion.nombreUnidad}
                nivelAtencion={getUnidadCatalogo(unidad.clues)?.nivelAtencion ?? null}
              />
              </>
            ) : (
              <div className="space-y-5">
                {draft.coordenadas.precisionMetros !== null &&
                  draft.coordenadas.precisionMetros > 100 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                      <div className="flex items-start gap-2">
                        <ShieldAlert
                          className="h-4 w-4 shrink-0 mt-0.5 text-[#A57F2C]"
                          aria-hidden="true"
                        />
                        <span>
                          Precisión GPS baja (±
                          {Math.round(draft.coordenadas.precisionMetros)} m). Si
                          es posible, acércate a la entrada principal y actualiza
                          tu lectura.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleActivateGps}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold shrink-0"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Recalibrar GPS</span>
                      </button>
                    </div>
                  )}

                <UnitLocationMap
                  gpsLat={draft.coordenadas.latitudCapturada}
                  gpsLng={draft.coordenadas.longitudCapturada}
                  gpsAccuracy={draft.coordenadas.precisionMetros}
                  cluesLat={draft.coordenadas.latitudOriginal}
                  cluesLng={draft.coordenadas.longitudOriginal}
                  clues={unidad.clues}
                  nombreUnidad={draft.identificacion.nombreUnidad}
                  nivelAtencion={getUnidadCatalogo(unidad.clues)?.nivelAtencion ?? null}
                />

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-editorial text-lg font-semibold text-[#002F2A]">
                      ¿Esta es tu unidad médica?
                    </h2>
                    <button
                      type="button"
                      onClick={handleActivateGps}
                      className="text-xs font-medium text-[#002F2A] underline"
                    >
                      Actualizar GPS
                    </button>
                  </div>

                  {!awaitingCorrectionConfirm ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleConfirmLocation(true)}
                        className={`min-h-[52px] rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                          draft.coordenadas.confirmacionVisual === true
                            ? 'bg-[#22C55E] text-[#002F2A] ring-2 ring-[#002F2A]'
                            : 'bg-[#002F2A] text-white hover:bg-[#00453E]'
                        }`}
                      >
                        SÍ, ESTA ES MI UNIDAD
                      </button>

                      <button
                        type="button"
                        onClick={() => handleConfirmLocation(false)}
                        className={`min-h-[52px] rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                          draft.coordenadas.confirmacionVisual === false
                            ? 'border-[#611232] bg-[#611232] text-white'
                            : 'border-[#611232] bg-white text-[#611232] hover:bg-rose-50'
                        }`}
                      >
                        NO, LA UBICACIÓN ES INCORRECTA
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-xl border border-amber-200 bg-white p-4">
                      <p className="text-xs sm:text-sm text-slate-700">
                        Se conservarán las coordenadas originales del catálogo
                        para auditoría y se registrarán tus coordenadas GPS
                        actuales como ubicación corregida de la CLUES{' '}
                        <strong>{unidad.clues}</strong>.
                      </p>

                      <label className="block text-xs font-semibold text-slate-700">
                        Nota de referencia (opcional)
                        <input
                          type="text"
                          placeholder="Ej. Acceso principal sobre calle lateral..."
                          value={draft.coordenadas.observaciones}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              coordenadas: {
                                ...draft.coordenadas,
                                observaciones: e.target.value,
                              },
                            })
                          }
                          className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                        />
                      </label>

                      <div className="flex flex-col sm:flex-row gap-3">
                        <button
                          type="button"
                          onClick={handleSaveCorrectedCoordinates}
                          className="flex-1 min-h-[48px] rounded-xl bg-[#611232] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4B0D26]"
                        >
                          GUARDAR COORDENADAS ACTUALES
                        </button>
                        <button
                          type="button"
                          onClick={() => setAwaitingCorrectionConfirm(false)}
                          className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PASO 7: Captura de fotografía */}
        {currentStep === 7 && (
          <div className="space-y-5">
            <p className="font-georgia text-base text-slate-700">
              Toma una fotografía de la fachada de tu unidad médica.
            </p>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoCapture}
              className="hidden"
            />

            {photoError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#611232]"
              >
                {photoError}
              </div>
            )}

            {!draft.fotografia.imageDataUrl ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-4">
                <Camera
                  className="mx-auto h-12 w-12 text-[#002F2A]"
                  aria-hidden="true"
                />
                <p className="text-xs text-slate-600 max-w-sm mx-auto">
                  En teléfonos celulares se abrirá automáticamente la cámara
                  trasera. La imagen se optimiza a formato WebP antes de enviarse.
                </p>
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-full sm:w-auto min-h-[54px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#002F2A] px-8 py-3.5 text-base font-semibold text-white hover:bg-[#00453E] disabled:opacity-60"
                >
                  <Camera className="h-5 w-5" aria-hidden="true" />
                  <span>{photoBusy ? 'Procesando imagen...' : 'ACTIVAR CÁMARA'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
                  <img
                    src={draft.fotografia.imageDataUrl}
                    alt={`Vista previa fachada ${unidad.clues}`}
                    className="max-h-80 w-full object-contain mx-auto"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 tabular-nums">
                  <span>
                    Formato: <strong>{draft.fotografia.formato.toUpperCase()}</strong> ·{' '}
                    {draft.fotografia.anchoPx}×{draft.fotografia.altoPx} px ·{' '}
                    {Math.round(draft.fotografia.pesoBytes / 1024)} KB
                  </span>

                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Repetir captura</span>
                  </button>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Observaciones generales del levantamiento (opcional)
                  <textarea
                    rows={2}
                    value={draft.observacionesGenerales}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        observacionesGenerales: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-[#002F2A] focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Controles de navegación inferior */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={currentStep === 0 || submitting}
            onClick={handlePrev}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Regresar</span>
          </button>

          {currentStep < totalSteps - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-[#002F2A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#00453E]"
            >
              <span>Continuar</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !draft.fotografia.imageDataUrl}
              onClick={handleFinalSubmit}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#002F2A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#00453E] disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Enviando registro...'
                  : isOnline
                    ? 'Finalizar y bloquear CLUES'
                    : 'Guardar localmente'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

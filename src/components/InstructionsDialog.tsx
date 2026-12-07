import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import capturistaImage from '../assets/instrucciones/01-capturista.jpg';
import entidadImage from '../assets/instrucciones/02-entidad.jpg';
import cluesImage from '../assets/instrucciones/03-clues.jpg';
import identificacionImage from '../assets/instrucciones/04-identificacion.jpg';
import vialidadImage from '../assets/instrucciones/05-vialidad.jpg';
import asentamientoImage from '../assets/instrucciones/06-asentamiento.jpg';
import municipioImage from '../assets/instrucciones/07-municipio.jpg';
import contactoImage from '../assets/instrucciones/08-direccion-contacto.jpg';
import horariosImage from '../assets/instrucciones/09-horarios.jpg';
import gpsImage from '../assets/instrucciones/10-gps.jpg';
import fotografiaImage from '../assets/instrucciones/11-fotografia.jpg';

const steps = [
  {
    title: 'Datos del capturista',
    image: capturistaImage,
    alt: 'Tarjeta de nombre completo y correo electrónico del capturista.',
    tips: [
      'En Inicio toca «Comenzar registro», o entra a «Entidades».',
      'Escribe tu nombre completo y tu correo electrónico y toca «Continuar». Se recordarán en este dispositivo y se asociarán a tus capturas.',
      'Si el dispositivo cambia de responsable, utiliza «Cambiar capturista» antes de iniciar otro registro. El correo es declarado, no se verifica.',
    ],
  },
  {
    title: 'Selecciona la entidad',
    image: entidadImage,
    alt: 'Selección de entidad federativa con el filtro y las tarjetas de Baja California.',
    tips: [
      'Escribe el nombre o la clave de tu entidad en «Filtrar entidad» para mostrar sus tarjetas. Si borras la búsqueda, las tarjetas se ocultan.',
      'Toca su tarjeta o «Buscar CLUES». Una entidad cerrada no permite capturar.',
    ],
  },
  {
    title: 'Busca tu CLUES',
    image: cluesImage,
    alt: 'Buscador desplegable con la CLUES y el nombre de la unidad médica.',
    tips: [
      'Toca el buscador para desplegar la lista. Escribe la CLUES o el nombre del establecimiento; el catálogo local también busca por municipio.',
      'Revisa la CLUES y el nombre y toca el resultado para abrir el formulario. La lista se desplaza para ver más unidades.',
      'Una unidad completada o bloqueada no puede llenarse de nuevo.',
    ],
  },
  {
    title: 'Identificación institucional',
    image: identificacionImage,
    alt: 'Datos institucionales con la confirmación Sí o No de la CLUES.',
    tips: [
      'Revisa CLUES, clave de institución, clave INEGI del estado, nombre de unidad, tipología y estatus de operación.',
      'En cada campo toca «Confirmo este dato». Elige «Sí» si es correcto, o «No» para borrar el valor y escribir el correcto; después confírmalo nuevamente.',
      'Completa los datos obligatorios marcados con *. Los confirmados se guardan en «Datos confirmados», donde puedes volver a revisarlos.',
      'Corregir la CLUES no cambia la unidad seleccionada: la clave original se conserva como referencia.',
    ],
  },
  {
    title: 'Vialidad y número exterior',
    image: vialidadImage,
    alt: 'Campos de número exterior, tipo de vialidad y nombre de la vialidad.',
    tips: [
      'Revisa el número exterior, el tipo de vialidad (por ejemplo, Calle o Avenida) y su nombre. Se precargan desde el catálogo cuando están disponibles; completa los faltantes y corrige los errores.',
      'Confirma cada campo. El número exterior es opcional; si no aplica, puedes confirmarlo vacío.',
      'Toca «Continuar» para pasar al asentamiento.',
    ],
  },
  {
    title: 'Asentamiento y código postal',
    image: asentamientoImage,
    alt: 'Campos de tipo de asentamiento, asentamiento y código postal.',
    tips: [
      'Revisa el tipo de asentamiento (por ejemplo, Colonia), su nombre y el código postal de cinco dígitos. Se precargan desde el catálogo cuando están disponibles; completa los faltantes.',
      'No copies los datos de las imágenes: son ejemplos. Confirma los que realmente correspondan a tu unidad.',
    ],
  },
  {
    title: 'Municipio y entidad',
    image: municipioImage,
    alt: 'Claves y nombres del municipio y de la entidad federativa.',
    tips: [
      'Verifica la clave y el nombre del municipio, y la clave y el nombre de la entidad.',
      'Si hay un error, elige «No», escribe el dato correcto y vuelve a confirmarlo.',
      'Estos componentes se utilizarán para formar la dirección completa.',
    ],
  },
  {
    title: 'Dirección completa y contacto',
    image: contactoImage,
    alt: 'Dirección completa generada automáticamente y datos de contacto.',
    tips: [
      'Revisa la dirección completa: se genera con número exterior, vialidad, asentamiento, municipio y entidad, incluyendo sus claves.',
      'Toca «Confirmo esta dirección» y luego «Sí». Si está mal, usa «No, corregir componentes» para regresar a la dirección.',
      'Revisa y confirma también país, teléfono y sitio web. Si cambias un componente de la dirección, tendrás que confirmar el conjunto otra vez.',
    ],
  },
  {
    title: 'Horarios de atención',
    image: horariosImage,
    alt: 'Matriz semanal de apertura, cierre y días sin servicio.',
    tips: [
      'Registra la apertura y el cierre de cada día en formato de 24 horas; la apertura debe ser anterior al cierre.',
      'Marca «Sin servicio» en los días que no atiende la unidad.',
      'Puedes usar «Copiar Lunes a L–V» o «Cerrar Sábado y Domingo» y ajustar después las excepciones. En celular verás una tarjeta por día.',
    ],
  },
  {
    title: 'Compara la ubicación con el GPS',
    image: gpsImage,
    alt: 'Mapa con el punto de la CLUES, el GPS y la pregunta ¿Esta es tu unidad médica?',
    tips: [
      'El mapa inicia en la ubicación registrada de la CLUES. Acércate a la unidad, toca «ACTIVAR MI UBICACIÓN» y permite el acceso a la ubicación.',
      'Compara el punto de la unidad con el GPS verde luminoso, la precisión y la distancia. El color de la unidad indica su nivel de atención.',
      'Responde «SÍ, ESTA ES MI UNIDAD» si corresponde. Si la ubicación registrada es incorrecta, elige «NO, LA UBICACIÓN ES INCORRECTA», revisa la corrección y toca «GUARDAR COORDENADAS ACTUALES».',
      'Si la precisión es baja, acércate a la entrada o a un espacio despejado y usa «Actualizar GPS» o «Recalibrar GPS». Las coordenadas de la imagen son de demostración.',
    ],
  },
  {
    title: 'Toma la fotografía de fachada',
    image: fotografiaImage,
    alt: 'Último paso del formulario con el botón ACTIVAR CÁMARA.',
    tips: [
      'Toca «ACTIVAR CÁMARA», permite el acceso si el dispositivo lo solicita y toma una foto clara de la fachada y la entrada de la unidad.',
      'Revisa la vista previa; si no es adecuada, utiliza «Repetir captura». La app optimiza la imagen a WebP. Puedes añadir observaciones.',
      'Revisa que todos los datos obligatorios estén completos y confirmados antes de finalizar. La fotografía es obligatoria.',
      'Con servidor disponible verás «Finalizar y bloquear CLUES»; sin conexión, «Guardar localmente». Una captura local queda pendiente en «Cola» y no se considera completada hasta la confirmación del servidor.',
    ],
  },
];

export const InstructionsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const step = steps[index];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [index]);

  return (
    <dialog
      id="filling-instructions"
      ref={dialogRef}
      aria-labelledby="instructions-title"
      aria-describedby="instructions-description"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-5xl rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="instructions-title" className="font-editorial text-xl font-semibold text-[#002F2A]">
              Instrucciones de llenado
            </h2>
            <p id="instructions-description" className="mt-1 text-xs text-slate-600">
              Capturas de ejemplo de la app. Usa siempre los datos reales de tu unidad.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar instrucciones"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <label htmlFor="instructions-step" className="mb-1 block text-xs font-semibold text-slate-700">Ir a una sección</label>
          <select id="instructions-step" value={index} onChange={(event) => setIndex(Number(event.target.value))}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
            {steps.map((item, position) => <option key={item.title} value={position}>{position + 1}. {item.title}</option>)}
          </select>
        </div>

        <div ref={contentRef} className="min-h-0 overflow-y-auto p-5">
          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <section aria-labelledby="instructions-step-title">
              <p className="text-xs font-semibold text-[#9B2247]" aria-live="polite">Paso {index + 1} de {steps.length}</p>
              <h3 id="instructions-step-title" className="mt-1 font-editorial text-lg font-semibold text-[#002F2A]">{step.title}</h3>
              <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-slate-700">
                {step.tips.map((tip) => <li key={tip}>{tip}</li>)}
              </ol>
            </section>
            <figure>
              <img key={step.image} src={step.image} alt={step.alt} className="h-auto w-full rounded-xl border border-slate-200 bg-slate-50" />
              <figcaption className="mt-2 text-xs text-slate-600">
                <a href={step.image} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center gap-1 font-semibold text-[#002F2A] underline">
                  Ver captura en tamaño completo <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </figcaption>
            </figure>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
          <button type="button" disabled={index === 0} onClick={() => setIndex((previous) => previous - 1)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Anterior
          </button>
          <button type="button" onClick={() => index === steps.length - 1 ? onClose() : setIndex((previous) => previous + 1)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#002F2A] px-4 text-sm font-semibold text-white hover:bg-[#00453E]">
            {index === steps.length - 1 ? 'Entendido' : 'Siguiente'}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  );
};

import React from 'react';
import type { HorarioDia } from '../types/clues';

interface ScheduleMatrixProps {
  horarios: HorarioDia[];
  onChange: (next: HorarioDia[]) => void;
  errorMsg?: string | null;
}

export const ScheduleMatrix: React.FC<ScheduleMatrixProps> = ({
  horarios,
  onChange,
  errorMsg,
}) => {
  const updateDay = (
    diaSemana: number,
    patch: Partial<HorarioDia>
  ) => {
    onChange(
      horarios.map((h) => {
        if (h.diaSemana !== diaSemana) return h;
        const next = { ...h, ...patch };
        if (next.sinServicio) {
          next.horaApertura = null;
          next.horaCierre = null;
        } else {
          if (!next.horaApertura) next.horaApertura = '08:00';
          if (!next.horaCierre) next.horaCierre = '16:00';
        }
        return next;
      })
    );
  };

  const copyMondayToWeekdays = () => {
    const lunes = horarios.find((h) => h.diaSemana === 1);
    if (!lunes) return;
    onChange(
      horarios.map((h) =>
        h.diaSemana >= 1 && h.diaSemana <= 5
          ? {
              ...h,
              sinServicio: lunes.sinServicio,
              horaApertura: lunes.horaApertura,
              horaCierre: lunes.horaCierre,
            }
          : h
      )
    );
  };

  const setWeekendClosed = () => {
    onChange(
      horarios.map((h) =>
        h.diaSemana >= 6
          ? { ...h, sinServicio: true, horaApertura: null, horaCierre: null }
          : h
      )
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Configura la apertura y cierre de cada día en formato de 24 horas.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={copyMondayToWeekdays}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Copiar Lunes a L–V
          </button>
          <button
            type="button"
            onClick={setWeekendClosed}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cerrar Sábado y Domingo
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#611232]"
        >
          {errorMsg}
        </div>
      )}

      {/* Vista móvil: tarjetas verticales sin scroll horizontal */}
      <div className="space-y-3 md:hidden">
        {horarios.map((dia) => {
          const invalidRange =
            !dia.sinServicio &&
            (!dia.horaApertura ||
              !dia.horaCierre ||
              dia.horaApertura >= dia.horaCierre);

          return (
            <div
              key={dia.diaSemana}
              className={`rounded-xl border p-4 ${
                invalidRange
                  ? 'border-red-300 bg-red-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-900">
                  {dia.nombreDia}
                </span>
                <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dia.sinServicio}
                    onChange={(e) =>
                      updateDay(dia.diaSemana, { sinServicio: e.target.checked })
                    }
                    className="h-5 w-5 rounded border-slate-300 accent-[#002F2A]"
                  />
                  <span>Sin servicio</span>
                </label>
              </div>

              {!dia.sinServicio && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-slate-600">
                    Hora de apertura
                    <input
                      type="time"
                      value={dia.horaApertura || ''}
                      onChange={(e) =>
                        updateDay(dia.diaSemana, {
                          horaApertura: e.target.value,
                        })
                      }
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-600">
                    Hora de cierre
                    <input
                      type="time"
                      value={dia.horaCierre || ''}
                      onChange={(e) =>
                        updateDay(dia.diaSemana, {
                          horaCierre: e.target.value,
                        })
                      }
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Vista escritorio/tablet: matriz de 7 columnas (Lunes a Domingo) */}
      <div className="hidden md:block rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-700">
              <th className="w-28 px-3 py-3">Campo</th>
              {horarios.map((dia) => (
                <th key={dia.diaSemana} className="px-2 py-3 text-center">
                  {dia.nombreDia}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="px-3 py-3 font-medium text-slate-700">
                Disponibilidad
              </td>
              {horarios.map((dia) => (
                <td key={dia.diaSemana} className="px-2 py-3 text-center">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dia.sinServicio}
                      onChange={(e) =>
                        updateDay(dia.diaSemana, {
                          sinServicio: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-[#002F2A]"
                    />
                    <span>Sin servicio</span>
                  </label>
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-3 py-3 font-medium text-slate-700">
                Hora de apertura
              </td>
              {horarios.map((dia) => (
                <td key={dia.diaSemana} className="px-2 py-3">
                  <input
                    type="time"
                    disabled={dia.sinServicio}
                    value={dia.sinServicio ? '' : dia.horaApertura || ''}
                    onChange={(e) =>
                      updateDay(dia.diaSemana, { horaApertura: e.target.value })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-3 py-3 font-medium text-slate-700">
                Hora de cierre
              </td>
              {horarios.map((dia) => (
                <td key={dia.diaSemana} className="px-2 py-3">
                  <input
                    type="time"
                    disabled={dia.sinServicio}
                    value={dia.sinServicio ? '' : dia.horaCierre || ''}
                    onChange={(e) =>
                      updateDay(dia.diaSemana, { horaCierre: e.target.value })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

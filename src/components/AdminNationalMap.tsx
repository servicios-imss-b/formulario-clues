import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapaPunto {
  clues: string;
  nombreUnidad: string;
  municipio: string;
  entidad: string;
  claveEntidad: string;
  estadoCaptura: string;
  tipoGeo: 'corregida' | 'original' | 'pendiente';
  latitud: number | null;
  longitud: number | null;
  latitudOriginal: number | null;
  longitudOriginal: number | null;
  precisionMetros: number | null;
}

interface AdminNationalMapProps {
  puntos: MapaPunto[];
}

export const AdminNationalMap: React.FC<AdminNationalMapProps> = ({ puntos }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [23.6345, -102.5528],
      zoom: 5,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    const validPoints: [number, number][] = [];

    for (const p of puntos) {
      if (p.latitud === null || p.longitud === null) continue;
      validPoints.push([p.latitud, p.longitud]);

      const color =
        p.tipoGeo === 'corregida'
          ? '#611232'
          : p.tipoGeo === 'original'
            ? '#16A34A'
            : '#A57F2C';

      const marker = L.circleMarker([p.latitud, p.longitud], {
        radius: 6,
        fillColor: color,
        color: '#FFFFFF',
        weight: 1.5,
        opacity: 1,
        fillOpacity: 0.9,
      }).addTo(map);

      const tipoLabel =
        p.tipoGeo === 'corregida'
          ? 'Coordenada corregida por GPS'
          : p.tipoGeo === 'original'
            ? 'Coordenada original confirmada'
            : 'Pendiente de georreferenciación';

      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4">
          <strong>${p.clues}</strong><br/>
          ${p.nombreUnidad}<br/>
          <span style="color:#475569">${p.municipio}, ${p.entidad}</span><br/>
          <strong style="color:${color}">${tipoLabel}</strong><br/>
          <span style="font-family:monospace">${p.latitud.toFixed(5)}, ${p.longitud.toFixed(5)}</span>
          ${p.precisionMetros ? `<br/>Precisión: ±${Math.round(p.precisionMetros)} m` : ''}
        </div>`
      );
    }

    if (validPoints.length > 0 && validPoints.length < 400) {
      map.fitBounds(L.latLngBounds(validPoints), { padding: [30, 30], maxZoom: 12 });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [puntos]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center gap-5 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-700">
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-[#16A34A]" />
          Coordenadas originales confirmadas
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-[#611232]" />
          Coordenadas corregidas en campo
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-[#A57F2C]" />
          Pendientes de georreferenciación
        </span>
      </div>
      <div ref={containerRef} className="h-[460px] w-full bg-slate-100" />
    </div>
  );
};

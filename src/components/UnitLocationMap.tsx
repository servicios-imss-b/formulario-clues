import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Layers, MapPin, Navigation, WifiOff } from 'lucide-react';

interface UnitLocationMapProps {
  gpsLat: number;
  gpsLng: number;
  gpsAccuracy: number | null;
  cluesLat: number | null;
  cluesLng: number | null;
  clues: string;
  nombreUnidad: string;
  isOnline: boolean;
}

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** Polígono aproximado de un círculo de precisión en metros para MapLibre. */
function circleGeoJSON(lng: number, lat: number, radiusMeters: number) {
  const steps = 64;
  const earthRadius = 6378137;
  const coordinates: [number, number][] = [];

  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const dx = radiusMeters * Math.cos(angle);
    const dy = radiusMeters * Math.sin(angle);
    const newLat = lat + (dy / earthRadius) * (180 / Math.PI);
    const newLng =
      lng +
      (dx / (earthRadius * Math.cos((lat * Math.PI) / 180))) *
        (180 / Math.PI);
    coordinates.push([newLng, newLat]);
  }

  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'Polygon' as const,
      coordinates: [coordinates],
    },
  };
}

export const UnitLocationMap: React.FC<UnitLocationMapProps> = ({
  gpsLat,
  gpsLng,
  gpsAccuracy,
  cluesLat,
  cluesLng,
  clues,
  nombreUnidad,
  isOnline,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [viewMode, setViewMode] = useState<'mapa' | 'vector'>(
    isOnline ? 'mapa' : 'vector'
  );

  const hasCluesCoords =
    cluesLat !== null &&
    cluesLng !== null &&
    !Number.isNaN(cluesLat) &&
    !Number.isNaN(cluesLng);

  const distanceMeters = useMemo(() => {
    if (!hasCluesCoords || cluesLat === null || cluesLng === null) return null;
    return haversineMeters(gpsLat, gpsLng, cluesLat, cluesLng);
  }, [gpsLat, gpsLng, cluesLat, cluesLng, hasCluesCoords]);

  useEffect(() => {
    if (viewMode !== 'mapa' || !mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    setTilesFailed(false);

    const center: [number, number] = hasCluesCoords && cluesLat !== null && cluesLng !== null
      ? [cluesLng, cluesLat]
      : [gpsLng, gpsLat];

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: MAP_STYLE,
      center,
      zoom: 16,
    });
    mapInstanceRef.current = map;

    map.addControl(new NavigationControl(), 'top-right');

    let mapErrors = 0;
    map.on('error', () => {
      mapErrors += 1;
      if (mapErrors >= 3) setTilesFailed(true);
    });

    map.on('load', () => {
      const gpsPopupHtml = `<strong>Tu ubicación GPS actual</strong><br/>${gpsLat.toFixed(
        6
      )}, ${gpsLng.toFixed(6)}${
        gpsAccuracy ? `<br/>Precisión: ±${Math.round(gpsAccuracy)} m` : ''
      }`;

      const gpsMarkerElement = document.createElement('span');
      gpsMarkerElement.setAttribute('aria-label', 'Ubicación GPS actual');
      gpsMarkerElement.style.cssText = `
        display:block;
        width:22px;
        height:22px;
        border-radius:50%;
        background:#22C55E;
        border:3px solid #002F2A;
        box-shadow:0 0 0 4px rgba(34,197,94,0.35);
        cursor:pointer;
      `;

      new Marker({ element: gpsMarkerElement, anchor: 'center' })
        .setLngLat([gpsLng, gpsLat])
        .setPopup(
          new Popup({ offset: 14 }).setHTML(gpsPopupHtml)
        )
        .addTo(map);

      if (gpsAccuracy && gpsAccuracy > 0 && gpsAccuracy < 5000) {
        map.addSource('gps-accuracy', {
          type: 'geojson',
          data: circleGeoJSON(gpsLng, gpsLat, gpsAccuracy),
        });
        map.addLayer({
          id: 'gps-accuracy-fill',
          type: 'fill',
          source: 'gps-accuracy',
          paint: {
            'fill-color': '#22C55E',
            'fill-opacity': 0.12,
          },
        });
        map.addLayer({
          id: 'gps-accuracy-line',
          type: 'line',
          source: 'gps-accuracy',
          paint: {
            'line-color': '#22C55E',
            'line-width': 1.5,
          },
        });
      }

      if (hasCluesCoords && cluesLat !== null && cluesLng !== null) {
        const cluesPopupHtml = `<strong>Ubicación registrada CLUES ${escapeHtml(
          clues
        )}</strong><br/>${escapeHtml(nombreUnidad)}<br/>${cluesLat.toFixed(
          6
        )}, ${cluesLng.toFixed(6)}`;

        const cluesMarkerElement = document.createElement('span');
        cluesMarkerElement.setAttribute(
          'aria-label',
          `Ubicación registrada de la CLUES ${clues}`
        );
        cluesMarkerElement.style.cssText = `
          display:block;
          width:22px;
          height:22px;
          border-radius:4px;
          background:#611232;
          border:3px solid #FFFFFF;
          box-shadow:0 2px 8px rgba(0,0,0,0.4);
          cursor:pointer;
        `;

        new Marker({ element: cluesMarkerElement, anchor: 'center' })
          .setLngLat([cluesLng, cluesLat])
          .setPopup(
            new Popup({ offset: 14 }).setHTML(cluesPopupHtml)
          )
          .addTo(map);

        map.addSource('gps-clues-route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [gpsLng, gpsLat],
                [cluesLng, cluesLat],
              ],
            },
          },
        });
        map.addLayer({
          id: 'gps-clues-line',
          type: 'line',
          source: 'gps-clues-route',
          paint: {
            'line-color': '#A57F2C',
            'line-width': 2,
            'line-dasharray': [2, 2],
          },
        });

        map.fitBounds(
          [
            [Math.min(gpsLng, cluesLng), Math.min(gpsLat, cluesLat)],
            [Math.max(gpsLng, cluesLng), Math.max(gpsLat, cluesLat)],
          ],
          { padding: 48, maxZoom: 17, duration: 0 }
        );
      } else {
        map.jumpTo({ center: [gpsLng, gpsLat], zoom: 17 });
      }
    });

    requestAnimationFrame(() => map.resize());

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [
    viewMode,
    gpsLat,
    gpsLng,
    gpsAccuracy,
    cluesLat,
    cluesLng,
    clues,
    nombreUnidad,
    hasCluesCoords,
  ]);

  // Proyección relativa para el modo vectorial sin conexión o respaldo
  const vectorCoords = useMemo(() => {
    if (!hasCluesCoords || cluesLat === null || cluesLng === null) {
      return { gpsX: 180, gpsY: 120, cluesX: null, cluesY: null };
    }
    const minLat = Math.min(gpsLat, cluesLat);
    const maxLat = Math.max(gpsLat, cluesLat);
    const minLng = Math.min(gpsLng, cluesLng);
    const maxLng = Math.max(gpsLng, cluesLng);
    const spanLat = Math.max(maxLat - minLat, 0.0012);
    const spanLng = Math.max(maxLng - minLng, 0.0012);
    const padLat = spanLat * 0.35;
    const padLng = spanLng * 0.35;

    const project = (lat: number, lng: number) => ({
      x: 40 + ((lng - (minLng - padLng)) / (spanLng + 2 * padLng)) * 280,
      y: 200 - ((lat - (minLat - padLat)) / (spanLat + 2 * padLat)) * 160,
    });
    const g = project(gpsLat, gpsLng);
    const c = project(cluesLat, cluesLng);
    return { gpsX: g.x, gpsY: g.y, cluesX: c.x, cluesY: c.y };
  }, [gpsLat, gpsLng, cluesLat, cluesLng, hasCluesCoords]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-3 w-3 rounded-full bg-[#22C55E] ring-2 ring-[#002F2A]" />
            Ubicación detectada (GPS)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-3 w-3 rounded-sm bg-[#611232] ring-2 ring-white" />
            Ubicación registrada ({clues})
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            setViewMode((m) => (m === 'mapa' ? 'vector' : 'mapa'))
          }
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{viewMode === 'mapa' ? 'Vista vectorial offline' : 'Vista cartográfica'}</span>
        </button>
      </div>

      {(tilesFailed || !isOnline) && viewMode === 'mapa' && (
        <div className="flex items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-900 border-b border-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Sin mosaicos cartográficos disponibles; puedes usar la vista vectorial de respaldo.
          </span>
          <button
            type="button"
            onClick={() => setViewMode('vector')}
            className="font-semibold underline whitespace-nowrap"
          >
            Cambiar a respaldo
          </button>
        </div>
      )}

      {viewMode === 'mapa' ? (
        <div
          ref={mapContainerRef}
          className="h-72 sm:h-80 w-full bg-slate-100"
          aria-label="Mapa de comparación entre ubicación GPS y ubicación registrada de la unidad médica"
        />
      ) : (
        <div className="bg-[#002F2A] p-4 text-white">
          <svg
            viewBox="0 0 360 240"
            className="w-full h-64 rounded-lg border border-emerald-900/60 bg-[#021D1A]"
            role="img"
            aria-label="Comparación vectorial sin conexión entre coordenadas GPS y CLUES"
          >
            <defs>
              <pattern
                id="grid-offline"
                width="30"
                height="30"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 30 0 L 0 0 0 30"
                  fill="none"
                  stroke="#0A3B34"
                  strokeWidth="1"
                />
              </pattern>
            </defs>
            <rect width="360" height="240" fill="url(#grid-offline)" />

            {vectorCoords.cluesX !== null && vectorCoords.cluesY !== null && (
              <>
                <line
                  x1={vectorCoords.gpsX}
                  y1={vectorCoords.gpsY}
                  x2={vectorCoords.cluesX}
                  y2={vectorCoords.cluesY}
                  stroke="#A57F2C"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                />
                <rect
                  x={vectorCoords.cluesX - 8}
                  y={vectorCoords.cluesY - 8}
                  width="16"
                  height="16"
                  rx="3"
                  fill="#611232"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                />
                <text
                  x={vectorCoords.cluesX}
                  y={vectorCoords.cluesY - 14}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="10"
                  fontWeight="600"
                >
                  CLUES {clues}
                </text>
              </>
            )}

            <circle
              cx={vectorCoords.gpsX}
              cy={vectorCoords.gpsY}
              r="16"
              fill="#22C55E"
              fillOpacity="0.22"
            />
            <circle
              cx={vectorCoords.gpsX}
              cy={vectorCoords.gpsY}
              r="8"
              fill="#22C55E"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
            <text
              x={vectorCoords.gpsX}
              y={vectorCoords.gpsY + 22}
              textAnchor="middle"
              fill="#86EFAC"
              fontSize="10"
              fontWeight="600"
            >
              Tu GPS actual
            </text>
          </svg>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs tabular-nums">
        <div className="flex items-start gap-2">
          <Navigation className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold text-slate-900">GPS detectado</div>
            <div className="text-slate-600">
              {gpsLat.toFixed(6)}, {gpsLng.toFixed(6)}
            </div>
            {gpsAccuracy !== null && (
              <div className="text-slate-500">
                Precisión: ±{Math.round(gpsAccuracy)} m
              </div>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2">
          <MapPin className="h-4 w-4 text-[#611232] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold text-slate-900">Registro CLUES</div>
            <div className="text-slate-600">
              {hasCluesCoords && cluesLat !== null && cluesLng !== null
                ? `${cluesLat.toFixed(6)}, ${cluesLng.toFixed(6)}`
                : 'Sin coordenadas previas'}
            </div>
          </div>
        </div>

        <div>
          <div className="font-semibold text-slate-900">Diferencia estimada</div>
          <div className="text-slate-700">
            {distanceMeters !== null
              ? `${distanceMeters.toLocaleString('es-MX')} metros`
              : 'No calculable (sin coordenada previa)'}
          </div>
        </div>
      </div>
    </div>
  );
};

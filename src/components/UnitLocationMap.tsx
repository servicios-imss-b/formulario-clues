import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MapPin, Navigation, WifiOff } from 'lucide-react';

interface UnitLocationMapProps {
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracy: number | null;
  cluesLat: number | null;
  cluesLng: number | null;
  clues: string;
  nombreUnidad: string;
  nivelAtencion: string | null;
}

const coloresPorNivel: Record<string, string> = {
  'NO APLICA': '#98989A',
  'PRIMER NIVEL': '#1E5B4F',
  'SEGUNDO NIVEL': '#9B2247',
  'TERCER NIVEL': '#611232',
};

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

export const UnitLocationMap: React.FC<UnitLocationMapProps> = ({
  gpsLat,
  gpsLng,
  gpsAccuracy,
  cluesLat,
  cluesLng,
  clues,
  nombreUnidad,
  nivelAtencion,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const colorNivel = coloresPorNivel[nivelAtencion ?? ''] ?? '#98989A';
  const etiquetaNivel = nivelAtencion || 'Nivel de atención sin dato';

  const hasGpsCoords =
    gpsLat !== null &&
    gpsLng !== null &&
    Number.isFinite(gpsLat) &&
    Number.isFinite(gpsLng);
  const hasCluesCoords =
    cluesLat !== null &&
    cluesLng !== null &&
    Number.isFinite(cluesLat) &&
    Number.isFinite(cluesLng);

  const distanceMeters = useMemo(() => {
    if (!hasGpsCoords || gpsLat === null || gpsLng === null ||
        !hasCluesCoords || cluesLat === null || cluesLng === null) return null;
    return haversineMeters(gpsLat, gpsLng, cluesLat, cluesLng);
  }, [gpsLat, gpsLng, cluesLat, cluesLng, hasGpsCoords, hasCluesCoords]);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const center: [number, number] = hasCluesCoords && cluesLat !== null && cluesLng !== null
      ? [cluesLng, cluesLat]
      : hasGpsCoords && gpsLat !== null && gpsLng !== null
        ? [gpsLng, gpsLat]
        : [-102, 23.5];
    setMapError(null);
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: 'https://tiles.openfreemap.org/styles/positron',
        center,
        zoom: hasGpsCoords || hasCluesCoords ? 16 : 4.8,
      });
    } catch (error) {
      console.error('No se pudo iniciar el mapa MapLibre:', error);
      setMapError('No se pudo iniciar el mapa. Comprueba que tu navegador admita WebGL y tenga la aceleración gráfica disponible.');
      return;
    }

    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    const onError = (event: maplibregl.ErrorEvent) => {
      console.warn('Error al cargar el mapa MapLibre:', event.error);
      setMapError('No se pudo cargar parte del mapa. Revisa tu conexión a internet; esto no impide intentar obtener las coordenadas del dispositivo.');
    };
    map.on('error', onError);
    const markers: maplibregl.Marker[] = [];

    if (hasGpsCoords && gpsLat !== null && gpsLng !== null) {
      const element = document.createElement('span');
      element.className = 'custom-gps-pin';
      element.setAttribute('aria-label', 'Tu ubicación GPS actual');
      element.style.cssText = 'display:block;width:22px;height:22px;border-radius:50%;background:#22C55E;border:3px solid #002F2A;box-shadow:0 0 0 4px rgba(34,197,94,0.35);';
      const popup = new maplibregl.Popup({ offset: 16 }).setText(
        `Tu ubicación GPS actual: ${gpsLat.toFixed(6)}, ${gpsLng.toFixed(6)}${
          gpsAccuracy ? ` · Precisión: ±${Math.round(gpsAccuracy)} m` : ''
        }`
      );
      const marker = new maplibregl.Marker({ element })
        .setLngLat([gpsLng, gpsLat])
        .setPopup(popup)
        .addTo(map);
      marker.togglePopup();
      markers.push(marker);
    }

    if (hasCluesCoords && cluesLat !== null && cluesLng !== null) {
      const element = document.createElement('span');
      element.className = 'custom-clues-pin';
      element.setAttribute('aria-label', `Ubicación registrada CLUES ${clues} · ${etiquetaNivel}`);
      element.style.cssText = `display:block;width:22px;height:22px;border-radius:50%;background:${colorNivel};border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.4);`;
      markers.push(new maplibregl.Marker({ element })
        .setLngLat([cluesLng, cluesLat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setText(
          `Ubicación registrada CLUES ${clues} · ${nombreUnidad} · ${etiquetaNivel} · ${cluesLat.toFixed(6)}, ${cluesLng.toFixed(6)}`
        ))
        .addTo(map));

      if (hasGpsCoords && gpsLat !== null && gpsLng !== null) {
        const bounds = new maplibregl.LngLatBounds([
          [gpsLng, gpsLat],
          [gpsLng, gpsLat],
        ]);
        bounds.extend([cluesLng, cluesLat]);
        map.fitBounds(bounds, { padding: 48, maxZoom: 17, duration: 0 });
      }
    }

    const onLoad = () => {
      if (hasGpsCoords && gpsLat !== null && gpsLng !== null) {
        if (gpsAccuracy !== null && gpsAccuracy > 0 && gpsAccuracy < 5000) {
          const lat = gpsLat * Math.PI / 180;
          const lng = gpsLng * Math.PI / 180;
          const radius = gpsAccuracy / 6371000;
          const coordinates = Array.from({ length: 64 }, (_, index) => {
            const bearing = 2 * Math.PI * index / 64;
            const pointLat = Math.asin(Math.sin(lat) * Math.cos(radius) +
              Math.cos(lat) * Math.sin(radius) * Math.cos(bearing));
            const pointLng = lng + Math.atan2(
              Math.sin(bearing) * Math.sin(radius) * Math.cos(lat),
              Math.cos(radius) - Math.sin(lat) * Math.sin(pointLat)
            );
            return [pointLng * 180 / Math.PI, pointLat * 180 / Math.PI];
          });
          coordinates.push(coordinates[0]);
          map.addSource('gps-accuracy', {
            type: 'geojson',
            data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coordinates] } },
          });
          map.addLayer({
            id: 'gps-accuracy-fill', type: 'fill', source: 'gps-accuracy',
            paint: { 'fill-color': '#22C55E', 'fill-opacity': 0.12 },
          });
          map.addLayer({
            id: 'gps-accuracy-outline', type: 'line', source: 'gps-accuracy',
            paint: { 'line-color': '#22C55E', 'line-width': 1.5 },
          });
        }
        if (hasCluesCoords && cluesLat !== null && cluesLng !== null) {
          map.addSource('gps-clues-comparison', {
            type: 'geojson',
            data: {
              type: 'Feature', properties: {},
              geometry: { type: 'LineString', coordinates: [[gpsLng, gpsLat], [cluesLng, cluesLat]] },
            },
          });
          map.addLayer({
            id: 'gps-clues-comparison', type: 'line', source: 'gps-clues-comparison',
            paint: { 'line-color': '#A57F2C', 'line-width': 2, 'line-dasharray': [3, 3] },
          });
        }
      }
    };
    map.on('load', onLoad);
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.off('load', onLoad);
      map.off('error', onError);
      markers.forEach((marker) => marker.remove());
      map.remove();
    };
  }, [
    gpsLat,
    gpsLng,
    gpsAccuracy,
    cluesLat,
    cluesLng,
    clues,
    nombreUnidad,
    colorNivel,
    etiquetaNivel,
    hasGpsCoords,
    hasCluesCoords,
  ]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-3 w-3 rounded-full bg-[#22C55E] ring-2 ring-[#002F2A]" />
            {hasGpsCoords ? 'Ubicación detectada (GPS)' : 'GPS pendiente'}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-3 w-3 rounded-full ring-2 ring-white" style={{ backgroundColor: colorNivel }} />
            {hasCluesCoords ? `Ubicación registrada (${clues})` : 'Sin ubicación registrada'}
            {` · ${etiquetaNivel}`}
          </span>
        </div>
      </div>

      {!hasGpsCoords && (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-700">
          {hasCluesCoords
            ? 'Se muestra la ubicación registrada de la unidad. Activa el GPS para compararla con tu ubicación.'
            : 'Vista general de México. Activa el GPS para mostrar tu ubicación; no hay coordenadas previas de la unidad.'}
        </div>
      )}

      {mapError && (
        <div role="alert" className="flex items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-900 border-b border-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {mapError}
          </span>
        </div>
      )}

      <div
        ref={mapContainerRef}
        className="h-72 sm:h-80 w-full bg-slate-100"
        aria-label="Mapa de comparación entre ubicación GPS y ubicación registrada de la unidad médica"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs tabular-nums">
        <div className="flex items-start gap-2">
          <Navigation className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold text-slate-900">GPS detectado</div>
            <div className="text-slate-600">
              {hasGpsCoords && gpsLat !== null && gpsLng !== null
                ? `${gpsLat.toFixed(6)}, ${gpsLng.toFixed(6)}`
                : 'Pendiente de activar'}
            </div>
            {gpsAccuracy !== null && (
              <div className="text-slate-500">
                Precisión: ±{Math.round(gpsAccuracy)} m
              </div>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2">
          <MapPin className="h-4 w-4 shrink-0 mt-0.5" style={{ color: colorNivel }} aria-hidden="true" />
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
              : !hasGpsCoords
                ? 'No calculable (falta GPS)'
                : 'No calculable (sin coordenada previa)'}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import type { GlobeInstance } from 'globe.gl';
import { Globe2 } from 'lucide-react';
import earthImageUrl from '../assets/earth-blue-marble.jpg';
import earthTopologyUrl from '../assets/earth-topology.png';

export const MiniGlobe: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let globe: GlobeInstance | null = null;
    let observer: ResizeObserver | null = null;
    const dispose = () => {
      observer?.disconnect();
      globe?.pauseAnimation();
      globe?._destructor();
      globe = null;
      container.replaceChildren();
    };
    const onVisibilityChange = () => {
      if (document.hidden) globe?.pauseAnimation();
      else globe?.resumeAnimation();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const timer = window.setTimeout(() => {
      void Promise.all([
        import('globe.gl'),
        Promise.all([earthImageUrl, earthTopologyUrl].map(async (url) => {
          const image = new Image();
          image.src = url;
          await image.decode();
        })),
      ]).then(([{ default: Globe }]) => {
        if (cancelled) return;

        globe = new Globe(container, {
          rendererConfig: { alpha: true, antialias: true, powerPreference: 'low-power' },
        });
        globe
          .width(container.clientWidth)
          .height(container.clientHeight)
          .backgroundColor('rgba(0,0,0,0)')
          .globeImageUrl(earthImageUrl)
          .bumpImageUrl(earthTopologyUrl)
          .showAtmosphere(true)
          .atmosphereColor('#38d9ff')
          .atmosphereAltitude(0.18)
          .pointOfView({ lat: 20, lng: -100, altitude: 2.5 }, 0)
          .enablePointerInteraction(false);

        const controls = globe.controls();
        controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        controls.autoRotateSpeed = 0.45;
        controls.enableZoom = false;
        controls.enablePan = false;
        controls.enableRotate = false;

        observer = new ResizeObserver(() => {
          if (!globe || !container.clientWidth || !container.clientHeight) return;
          globe.width(container.clientWidth).height(container.clientHeight);
        });
        observer.observe(container);
        onVisibilityChange();
      }).catch((cause: unknown) => {
        if (cancelled) return;
        console.error('No se pudo cargar el mini planeta 3D:', cause);
        dispose();
        setError('No se pudo cargar el planeta 3D. Comprueba que tu navegador admita WebGL.');
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      dispose();
    };
  }, []);

  return (
    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full sm:h-16 sm:w-16">
      <div ref={containerRef} aria-hidden="true" className="h-full w-full pointer-events-none" />
      {error && (
        <span role="img" aria-label={error} title={error} className="absolute inset-0 grid place-items-center text-white/70">
          <Globe2 className="h-7 w-7" aria-hidden="true" />
        </span>
      )}
    </div>
  );
};

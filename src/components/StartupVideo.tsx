import React, { useEffect, useRef } from 'react';
import videoUrl from '../../animacion/Hand_pressing_pin_into_map_a34a8008.mp4';
import { ImssBienestarLogo } from './ImssBienestarLogo';

interface StartupVideoProps {
  onFinished: () => void;
}

export const StartupVideo: React.FC<StartupVideoProps> = ({ onFinished }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const backgroundRef = useRef<HTMLVideoElement>(null);

  const syncBackground = () => {
    const video = videoRef.current;
    const background = backgroundRef.current;
    if (video && background && background.readyState >= 1 &&
        Math.abs(background.currentTime - video.currentTime) > 0.2) {
      background.currentTime = video.currentTime;
    }
  };

  const playBackground = () => {
    const background = backgroundRef.current;
    if (!background) return;
    syncBackground();
    background.play().catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        console.warn('No se pudo reproducir el fondo del video:', error);
      }
    });
  };

  useEffect(() => {
    let active = true;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const video = videoRef.current;
    if (video) {
      video.play().catch((error: unknown) => {
        if (active) {
          console.warn('No se pudo reproducir el video de inicio:', error);
          onFinished();
        }
      });
    }
    return () => {
      active = false;
      document.documentElement.style.overflow = previousOverflow;
    };
  }, [onFinished]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#002F2A]" role="region" aria-label="Video de presentación">
      <video
        ref={backgroundRef}
        src={videoUrl}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
        onLoadedMetadata={syncBackground}
        onError={() => console.warn('No se pudo cargar el fondo del video.')}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl brightness-50"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35" />
      <video
        ref={videoRef}
        src={videoUrl}
        autoPlay
        muted
        playsInline
        preload="auto"
        onPlaying={playBackground}
        onPause={() => backgroundRef.current?.pause()}
        onWaiting={() => backgroundRef.current?.pause()}
        onTimeUpdate={syncBackground}
        onEnded={onFinished}
        onError={() => {
          console.error('No se pudo cargar el video de inicio.');
          onFinished();
        }}
        className="relative z-10 h-full w-full object-contain"
        aria-label="Presentación de georreferenciación de unidades médicas"
      />
      <div className="pointer-events-none absolute left-1/2 top-5 z-20 -translate-x-1/2 rounded-xl bg-[#002F2A]/35 px-5 py-3 sm:top-8">
        <ImssBienestarLogo className="w-56 max-w-[80vw] text-white sm:w-72" />
      </div>
      <button
        type="button"
        onClick={onFinished}
        className="absolute bottom-6 right-6 z-20 rounded-lg border border-white/60 bg-black/50 px-4 py-2 text-sm font-medium text-white hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        Omitir video
      </button>
    </div>
  );
};

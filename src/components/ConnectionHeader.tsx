import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Shield,
  WifiOff,
} from 'lucide-react';
import type { ConnectionHealth } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';
import { ImssBienestarLogo } from './ImssBienestarLogo';
import { MiniGlobe } from './MiniGlobe';
import { InstructionsDialog } from './InstructionsDialog';

interface HeaderProps {
  route: string;
  onNavigate: (path: string) => void;
  connectionStatus: ConnectionHealth;
  pendingCount: number;
  syncingNow: boolean;
  onManualSync: () => void;
}

export const ConnectionHeader: React.FC<HeaderProps> = ({
  route,
  onNavigate,
  connectionStatus,
  pendingCount,
  syncingNow,
  onManualSync,
}) => {
  const [showInstructions, setShowInstructions] = useState(false);
  const statusConfig = {
    verde: {
      label: 'Conectado y sincronizado',
      shortLabel: 'En línea',
      colorClass: 'text-white',
      pillClass: 'border-white/20 bg-white/10 hover:bg-white/20',
      dotClass: 'bg-[#22C55E]',
      Icon: CheckCircle2,
    },
    amarillo: {
      label:
        pendingCount > 0
          ? `${pendingCount} pendiente(s) de sincronizar`
          : 'Conexión intermitente',
      shortLabel: pendingCount > 0 ? `${pendingCount} pend.` : 'Intermitente',
      colorClass: 'text-white',
      pillClass: 'border-white/20 bg-white/10 hover:bg-white/20',
      dotClass: 'bg-[#F5C56B]',
      Icon: AlertTriangle,
    },
    rojo: {
      label: 'Sin conexión · Modo local',
      shortLabel: 'Sin red',
      colorClass: 'text-white',
      pillClass: 'border-rose-300/50 bg-rose-500/30 hover:bg-rose-500/40',
      dotClass: 'bg-[#F87171]',
      Icon: WifiOff,
    },
  }[connectionStatus];

  const StatusIcon = statusConfig.Icon;

  return (
    <>
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A3A33] shadow-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        {/* Zona 1: Marca institucional */}
        <div className="flex min-w-0 flex-1 items-center gap-2 text-white">
          <button type="button" onClick={() => onNavigate('/')} aria-label="Ir al inicio" className="shrink-0 hover:opacity-80">
            <ImssBienestarLogo decorative className="w-16 text-white sm:w-20 lg:w-24" />
          </button>
          <button type="button" onClick={() => setShowInstructions(true)}
            aria-label="Abrir instrucciones de llenado" aria-haspopup="dialog"
            aria-expanded={showInstructions} aria-controls="filling-instructions"
            className="inline-flex min-w-0 items-center gap-1 text-left hover:opacity-80 sm:gap-2">
            <MiniGlobe />
            <span className="truncate whitespace-nowrap font-editorial text-xs font-semibold tracking-tight sm:text-base lg:text-lg">
              Instrucciones
            </span>
          </button>
        </div>

        {/* Zona 2: Enlaces de navegación limpia */}
        <nav className="hidden md:flex items-center gap-2 text-xs font-medium text-white/80 lg:gap-6 lg:text-sm">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              route === '/' ? 'text-white underline underline-offset-4' : ''
            }`}
          >
            Inicio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/entidades')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              route.startsWith('/entidades') || route.startsWith('/captura')
                ? 'text-white underline underline-offset-4'
                : ''
            }`}
          >
            Entidades
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/sincronizacion')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              route === '/sincronizacion'
                ? 'text-white underline underline-offset-4'
                : ''
            }`}
          >
            Sincronización
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/usuario')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              route === '/usuario'
                ? 'text-white underline underline-offset-4'
                : ''
            }`}
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Administración</span>
          </button>
        </nav>

        {/* Zona 3: Estado de conexión + acción PWA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() =>
              pendingCount > 0 ? onNavigate('/sincronizacion') : onManualSync()
            }
            title={statusConfig.label}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border ${statusConfig.pillClass} px-2.5 py-1.5 text-xs font-medium ${statusConfig.colorClass} whitespace-nowrap shrink-0 transition-colors`}
          >
            <span
              className={`h-2 w-2 rounded-full ${statusConfig.dotClass}`}
              aria-hidden="true"
            />
            <StatusIcon
              className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden lg:inline">{statusConfig.label}</span>
            <span className="lg:hidden">{statusConfig.shortLabel}</span>
            {syncingNow && (
              <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            )}
          </button>

          <PWAInstallButton />
        </div>
      </div>
    </header>
    {showInstructions && <InstructionsDialog onClose={() => setShowInstructions(false)} />}
    </>
  );
};

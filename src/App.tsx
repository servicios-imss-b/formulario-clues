import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Home, MapPin, RefreshCw, Shield } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  getAllSyncQueueItems,
  getCapturista,
  getEntidadesCache,
  saveCapturista,
  saveEntidadesCache,
} from './lib/offlineDb';
import { initRumMonitoring } from './lib/rum';
import { useConnectionAndSync } from './hooks/useOnlineStatus';
import { ConnectionHeader } from './components/ConnectionHeader';
import { StartupVideo } from './components/StartupVideo';
import { CapturistaDialog } from './components/CapturistaDialog';
import { registrarCapturista, validarCapturista } from './lib/capturista';
import type { Capturista, EntidadResumen } from './types/clues';
import catalogoEntidades from './data/entidades.json';

const entidadesCatalogo: EntidadResumen[] = catalogoEntidades.entidades.map((nombre, index) => ({
  id: index + 1,
  claveEntidad: '',
  claveInegiEstado: '',
  nombre,
  latitudCentro: 0,
  longitudCentro: 0,
  habilitado: true,
  totalUnidades: 0,
  completadas: 0,
  enProgreso: 0,
  pendientes: 0,
  porcentajeAvance: 0,
}));

// Code splitting por página para optimizar carga inicial en redes móviles 3G/4G
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const EntitiesPage = lazy(() =>
  import('./pages/EntitiesPage').then((m) => ({ default: m.EntitiesPage }))
);
const CluesSearchPage = lazy(() =>
  import('./pages/CluesSearchPage').then((m) => ({ default: m.CluesSearchPage }))
);
const ProgressiveFormPage = lazy(() =>
  import('./pages/ProgressiveFormPage').then((m) => ({
    default: m.ProgressiveFormPage,
  }))
);
const SyncQueuePage = lazy(() =>
  import('./pages/SyncQueuePage').then((m) => ({ default: m.SyncQueuePage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);

function normalizeRoutePath(pathname: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  if (base && pathname.startsWith(base)) {
    return pathname.slice(base.length) || '/';
  }
  return pathname || '/';
}

export default function App() {
  const [route, setRoute] = useState<string>(() =>
    typeof window !== 'undefined'
      ? normalizeRoutePath(window.location.pathname)
      : '/'
  );
  const [entidades, setEntidades] = useState<EntidadResumen[]>([]);
  const [loadingEntidades, setLoadingEntidades] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [showStartupVideo, setShowStartupVideo] = useState(true);
  const [capturista, setCapturista] = useState<Capturista | null | undefined>(undefined);
  const [editingCapturista, setEditingCapturista] = useState(false);
  const [perfilSincronizado, setPerfilSincronizado] = useState(false);
  const finishStartupVideo = useCallback(() => setShowStartupVideo(false), []);

  const {
    status: connectionStatus,
    isOnline,
    pendingCount,
    queueItems,
    syncingNow,
    triggerSync,
    refreshQueue,
  } = useConnectionAndSync();

  useEffect(() => {
    getCapturista().then((saved) => setCapturista(validarCapturista(saved))).catch((error: unknown) => {
      console.error('No se pudo leer el capturista guardado:', error);
      setCapturista(null);
    });
  }, []);

  useEffect(() => {
    setPerfilSincronizado(false);
    if (!capturista || !isOnline) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const registrar = async () => {
      try {
        await registrarCapturista(capturista);
        if (active) setPerfilSincronizado(true);
      } catch (error) {
        console.warn('El capturista aún no se ha registrado en el servidor:', error);
        if (active) timer = setTimeout(registrar, 20000);
      }
    };
    void registrar();
    return () => { active = false; clearTimeout(timer); };
  }, [capturista, isOnline]);

  const navigate = useCallback((targetPath: string, state: object = {}) => {
    const clean = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    window.history.pushState(state, '', `${base}${clean}`);
    setRoute(clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizeRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    initRumMonitoring(async () => {
      const items = await getAllSyncQueueItems();
      return items.filter((i) => i.estado !== 'sincronizado').length;
    });
  }, []);

  const loadEntidades = useCallback(async () => {
    setLoadingEntidades(true);
    try {
      const cached = await getEntidadesCache();
      if (cached && cached.length > 0) {
        setEntidades(cached);
        setLoadingEntidades(false);
      } else {
        setEntidades(entidadesCatalogo);
      }

      if (navigator.onLine) {
        const res = await fetch('/api/entidades');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.entidades)) {
            setEntidades(data.entidades);
            await saveEntidadesCache(data.entidades);
          }
        }
      }
    } catch {
      // Mantiene datos cacheados en IndexedDB si no hay red
    } finally {
      setLoadingEntidades(false);
    }
  }, []);

  useEffect(() => {
    loadEntidades();
  }, [loadEntidades]);

  const requiresCapturista = route === '/entidades' || route.startsWith('/entidades/') || route.startsWith('/captura/');
  const showCapturistaDialog = !showStartupVideo && ((requiresCapturista && capturista === null) || editingCapturista);

  const renderPage = () => {
    if (requiresCapturista && !capturista) {
      return <div className="p-6 text-white">Identificación del capturista requerida.</div>;
    }
    if (route === '/usuario') {
      return (
        <AdminDashboardPage
          localPendingCount={pendingCount}
          onRefreshPublicEntidades={loadEntidades}
        />
      );
    }

    if (route === '/sincronizacion') {
      return (
        <SyncQueuePage
          items={queueItems}
          isOnline={isOnline}
          syncingNow={syncingNow}
          onSyncNow={triggerSync}
          onRefresh={refreshQueue}
          onBack={() => navigate('/')}
          capturista={capturista ?? null}
          onIdentify={() => navigate('/entidades')}
        />
      );
    }

    if (route.startsWith('/captura/')) {
      if (!capturista) return null;
      const clues = decodeURIComponent(route.slice('/captura/'.length));
      const matched = entidades.find(
        (e) =>
          (e.claveInegiEstado &&
            clues.toUpperCase().startsWith(e.claveInegiEstado)) ||
          (e.claveEntidad && route.includes(e.claveEntidad))
      );
      const returnRoute = window.history.state?.entidadRoute;
      return (
        <ProgressiveFormPage
          clues={clues}
          capturista={capturista}
          entidades={entidades}
          isOnline={isOnline}
          onExit={() =>
            navigate(
              typeof returnRoute === 'string' && returnRoute.startsWith('/entidades/')
                ? returnRoute
                : matched
                  ? `/entidades/${encodeURIComponent(matched.claveEntidad || matched.nombre)}`
                  : '/entidades'
            )
          }
          onCompletedOnline={() => {
            loadEntidades();
            refreshQueue();
          }}
          onQueuedOffline={() => {
            refreshQueue();
          }}
        />
      );
    }

    if (route.startsWith('/entidades/')) {
      const claveEntidad = decodeURIComponent(
        route.slice('/entidades/'.length)
      );
      return (
        <CluesSearchPage
          claveEntidad={claveEntidad}
          entidades={entidades}
          isOnline={isOnline}
          onSelectClues={(clues) =>
            navigate(`/captura/${encodeURIComponent(clues)}`, { entidadRoute: route })
          }
          onBack={() => navigate('/entidades')}
        />
      );
    }

    if (route === '/entidades') {
      return (
        <EntitiesPage
          entidades={entidades}
          loading={loadingEntidades}
          isOnline={isOnline}
          onSelectEntidad={(clave) => navigate(`/entidades/${encodeURIComponent(clave)}`)}
          onBack={() => navigate('/')}
        />
      );
    }

    return (
      <HomePage
        entidades={entidades}
        loadingEntidades={loadingEntidades}
        connectionStatus={connectionStatus}
        pendingCount={pendingCount}
        firebaseUser={firebaseUser}
        onStartRegistro={() => navigate('/entidades')}
        onGoSync={() => navigate('/sincronizacion')}
      />
    );
  };

  return (
    <>
    <div className="isolate min-h-screen flex flex-col text-slate-900" inert={showStartupVideo || showCapturistaDialog} aria-hidden={showStartupVideo || showCapturistaDialog}>
      {/* Fondo fijo: mapa de México */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
      >
        <img
          src={`${import.meta.env.BASE_URL}assets/aistudio/image_81a91e95.png`}
          alt=""
          className="h-full w-full object-cover"
        />
      </div>

      <ConnectionHeader
        route={route}
        onNavigate={navigate}
        connectionStatus={connectionStatus}
        pendingCount={pendingCount}
        syncingNow={syncingNow}
        onManualSync={triggerSync}
      />

      <main className="flex-1 pb-16 md:pb-8">
        {capturista && (route.startsWith('/entidades') || route === '/sincronizacion') && (
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pt-4 text-sm text-white sm:px-6">
            <span>
              Capturista: {capturista.nombre} · {capturista.correo}
              {!perfilSincronizado && ' · Registro en servidor sin confirmar'}
            </span>
            <button type="button" onClick={() => setEditingCapturista(true)} className="underline underline-offset-2">
              Cambiar capturista
            </button>
          </div>
        )}
        <Suspense
          fallback={
            <div className="mx-auto max-w-4xl px-4 py-10 space-y-4">
              <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
              <div className="h-56 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          }
        >
          {renderPage()}
        </Suspense>
      </main>

      {/* Navegación móvil inferior compacta (<= 15% altura total fija en móvil) */}
      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => navigate('/')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            route === '/' ? 'text-[#002F2A] font-semibold' : 'text-slate-500'
          }`}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/entidades')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            route.startsWith('/entidades') || route.startsWith('/captura')
              ? 'text-[#002F2A] font-semibold'
              : 'text-slate-500'
          }`}
        >
          <MapPin className="h-5 w-5" aria-hidden="true" />
          <span>Entidades</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/sincronizacion')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            route === '/sincronizacion'
              ? 'text-[#002F2A] font-semibold'
              : 'text-slate-500'
          }`}
        >
          <RefreshCw className="h-5 w-5" aria-hidden="true" />
          <span>
            Cola{pendingCount > 0 ? ` (${pendingCount})` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/usuario')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            route === '/usuario'
              ? 'text-[#611232] font-semibold'
              : 'text-slate-500'
          }`}
        >
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span>Admin</span>
        </button>
      </nav>
    </div>
    {showCapturistaDialog && (
      <CapturistaDialog
        actual={capturista ?? null}
        onSave={async (datos) => {
          await saveCapturista(datos);
          setCapturista(datos);
          setEditingCapturista(false);
        }}
        onCancel={() => {
          setEditingCapturista(false);
          if (!capturista) navigate('/');
        }}
      />
    )}
    {showStartupVideo && <StartupVideo onFinished={finishStartupVideo} />}
    </>
  );
}

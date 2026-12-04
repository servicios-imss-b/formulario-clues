import React, { useCallback, useEffect, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  Activity,
  BarChart3,
  Camera,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Upload,
} from 'lucide-react';
import type { EntidadResumen } from '../types/clues';
import { AdminNationalMap, type MapaPunto } from '../components/AdminNationalMap';

interface AdminDashboardPageProps {
  localPendingCount: number;
  onRefreshPublicEntidades: () => void;
}

type AdminTab =
  | 'resumen'
  | 'entidades'
  | 'basedatos'
  | 'mapa'
  | 'fotos'
  | 'formularios'
  | 'catalogo'
  | 'sistema';

interface AdminUnidadRow {
  id: number;
  clues: string;
  nombreUnidad: string;
  municipio: string;
  claveEntidad: string;
  entidad: string;
  claveInstitucion: string | null;
  nombreTipologia: string | null;
  sumaConjuntos: string | null;
  codigoPostal: string | null;
  estadoCaptura: string;
  bloqueada: boolean;
  latitudOriginal: number | null;
  longitudOriginal: number | null;
  latitudCapturada: number | null;
  longitudCapturada: number | null;
  precisionMetros: number | null;
  fueCorregida: boolean;
  fotografiaUrl: string | null;
  completadaEn: string | null;
}

interface AdminFotoRow {
  id: number;
  archivoUrl: string;
  formato: string;
  pesoBytes: number;
  capturadaEn: string;
  clues: string;
  nombreUnidad: string;
  municipio: string;
  entidad: string;
}

const ALL_COLUMNS = [
  { key: 'clues', label: 'CLUES' },
  { key: 'nombreUnidad', label: 'Unidad Médica' },
  { key: 'entidad', label: 'Entidad' },
  { key: 'municipio', label: 'Municipio' },
  { key: 'estadoCaptura', label: 'Estado' },
  { key: 'coordenadas', label: 'Coordenadas GPS' },
  { key: 'correccion', label: 'Corrección' },
  { key: 'fotografia', label: 'Fotografía' },
] as const;

type ColumnKey = (typeof ALL_COLUMNS)[number]['key'];

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current.trim());
      current = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(current.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '' || row.length > 0) {
    row.push(current.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  return rows;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  localPendingCount,
  onRefreshPublicEntidades,
}) => {
  // Sesión en memoria (nunca localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsInitialSetup, setNeedsInitialSetup] = useState<boolean | null>(null);
  const [envOverrideActive, setEnvOverrideActive] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('resumen');

  // Overview state
  const [overview, setOverview] = useState<{
    resumen: {
      totalClues: number;
      formulariosHabilitados: number;
      iniciados: number;
      completados: number;
      pendientes: number;
      totalEntidades: number;
      porcentajeNacional: number;
      unidadesCorregidas: number;
      totalFotografias: number;
    };
    entidades: EntidadResumen[];
  } | null>(null);

  // Raw DB table state
  const [dbRows, setDbRows] = useState<AdminUnidadRow[]>([]);
  const [dbPage, setDbPage] = useState(1);
  const [dbTotalPages, setDbTotalPages] = useState(1);
  const [dbTotal, setDbTotal] = useState(0);
  const [dbSearch, setDbSearch] = useState('');
  const [dbFilterEntidad, setDbFilterEntidad] = useState('todas');
  const [dbFilterEstado, setDbFilterEstado] = useState('todos');
  const [dbSortBy, setDbSortBy] = useState('clues');
  const [dbSortDir, setDbSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleCols, setVisibleCols] = useState<ColumnKey[]>([
    'clues',
    'nombreUnidad',
    'entidad',
    'municipio',
    'estadoCaptura',
    'coordenadas',
    'correccion',
  ]);
  const [dbLoading, setDbLoading] = useState(false);

  // Map state
  const [mapPuntos, setMapPuntos] = useState<MapaPunto[]>([]);
  const [mapEntidad, setMapEntidad] = useState('todas');

  // Photos state
  const [fotos, setFotos] = useState<AdminFotoRow[]>([]);
  const [fotosPage, setFotosPage] = useState(1);
  const [fotosTotalPages, setFotosTotalPages] = useState(1);
  const [fotosEntidad, setFotosEntidad] = useState('todas');

  // Form controls confirmation modal
  const [confirmToggle, setConfirmToggle] = useState<{
    entidad: EntidadResumen;
    action: 'toggle' | 'rehabilitar';
    nextHabilitado: boolean;
  } | null>(null);
  const [regexEditById, setRegexEditById] = useState<Record<number, string>>({});

  // Catalog import / manual add
  const [importBusy, setImportBusy] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [manualUnit, setManualUnit] = useState({
    clues: '',
    claveInstitucion: 'IB',
    claveEntidad: '09',
    claveInegiEstado: 'DF',
    entidad: 'Ciudad de México',
    claveMunicipio: '',
    municipio: '',
    nombreUnidad: '',
    nombreTipologia: '',
    nombreTipoEstablecimiento: 'UNIDAD MÉDICA',
    sumaConjuntos: '',
    tipoVialidad: '',
    vialidad: '',
    numeroExterior: '',
    tipoAsentamiento: '',
    asentamiento: '',
    codigoPostal: '',
    latitud: '',
    longitud: '',
  });

  // Telemetry & password change
  const [auditoriaLogs, setAuditoriaLogs] = useState<
    Array<{
      id: number;
      accion: string;
      tabla: string;
      registroId: string;
      actor: string;
      createdAt: string;
    }>
  >([]);
  const [telemetry, setTelemetry] = useState<{
    backend: {
      totalRequestsSampled: number;
      errorCount: number;
      slowRequestsOver300ms: number;
      avgLatencyMs: number;
      p95LatencyMs: number;
    };
    rum: { totalSamples: number };
  } | null>(null);
  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
  });
  const [pwdStatus, setPwdStatus] = useState<string | null>(null);

  const authHeaders = useCallback(
    () => ({
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    }),
    [adminToken]
  );

  useEffect(() => {
    fetch('/api/admin/auth/status')
      .then((r) => r.json())
      .then((data) => {
        setNeedsInitialSetup(Boolean(data.needsInitialSetup));
        setEnvOverrideActive(Boolean(data.envOverrideActive));
      })
      .catch(() => setNeedsInitialSetup(false));
  }, []);

  const loadOverview = useCallback(async () => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.status === 401) {
      setAdminToken(null);
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setOverview(data);
    }
  }, [adminToken]);

  useEffect(() => {
    if (adminToken) {
      loadOverview();
    }
  }, [adminToken, loadOverview]);

  const loadDbRows = useCallback(async () => {
    if (!adminToken) return;
    setDbLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(dbPage),
        limit: '25',
        q: dbSearch,
        entidad: dbFilterEntidad,
        estado: dbFilterEstado,
        sortBy: dbSortBy,
        sortDir: dbSortDir,
      });
      const res = await fetch(`/api/admin/unidades?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDbRows(data.items || []);
        setDbTotal(data.pagination?.total ?? 0);
        setDbTotalPages(data.pagination?.totalPages ?? 1);
      }
    } finally {
      setDbLoading(false);
    }
  }, [
    adminToken,
    dbPage,
    dbSearch,
    dbFilterEntidad,
    dbFilterEstado,
    dbSortBy,
    dbSortDir,
  ]);

  useEffect(() => {
    if (adminToken && tab === 'basedatos') {
      loadDbRows();
    }
  }, [adminToken, tab, loadDbRows]);

  useEffect(() => {
    if (!adminToken || tab !== 'mapa') return;
    fetch(`/api/admin/mapa?entidad=${encodeURIComponent(mapEntidad)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => r.json())
      .then((d) => setMapPuntos(d.puntos || []))
      .catch(() => undefined);
  }, [adminToken, tab, mapEntidad]);

  useEffect(() => {
    if (!adminToken || tab !== 'fotos') return;
    fetch(
      `/api/admin/fotografias?page=${fotosPage}&limit=24&entidad=${encodeURIComponent(
        fotosEntidad
      )}`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    )
      .then((r) => r.json())
      .then((d) => {
        setFotos(d.items || []);
        setFotosTotalPages(d.pagination?.totalPages ?? 1);
      })
      .catch(() => undefined);
  }, [adminToken, tab, fotosPage, fotosEntidad]);

  useEffect(() => {
    if (!adminToken || tab !== 'sistema') return;
    Promise.all([
      fetch('/api/admin/auditoria', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((r) => r.json()),
      fetch('/api/admin/telemetry', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((r) => r.json()),
    ])
      .then(([aud, tel]) => {
        setAuditoriaLogs(aud.logs || []);
        setTelemetry(tel);
      })
      .catch(() => undefined);
  }, [adminToken, tab]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput.trim().length < 4) {
      setAuthError('La contraseña inicial debe tener al menos 4 caracteres.');
      return;
    }
    if (passwordInput !== confirmSetupPassword) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'No se pudo registrar la contraseña.');
        return;
      }
      setNeedsInitialSetup(false);
      setAdminToken(data.token);
      setPasswordInput('');
      setConfirmSetupPassword('');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsInitialSetup) setNeedsInitialSetup(true);
        setAuthError(data.error || 'Acceso denegado.');
        return;
      }
      setAdminToken(data.token);
      setPasswordInput('');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    if (!adminToken) return;
    const qs = new URLSearchParams({
      format,
      entidad: dbFilterEntidad,
      estado: dbFilterEstado,
      q: dbSearch,
    });
    const res = await fetch(`/api/admin/export?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      format === 'xlsx'
        ? 'unidades_medicas_clues.xlsx'
        : 'unidades_medicas_clues.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleConfirmFormToggle = async () => {
    if (!confirmToggle || !adminToken) return;
    const { entidad, action, nextHabilitado } = confirmToggle;
    const endpoint =
      action === 'rehabilitar'
        ? `/api/admin/entidades/${entidad.id}/rehabilitar`
        : `/api/admin/entidades/${entidad.id}/toggle`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        habilitado: nextHabilitado,
        sumaConjuntosRegex: regexEditById[entidad.id],
      }),
    });

    if (res.ok) {
      setConfirmToggle(null);
      await loadOverview();
      onRefreshPublicEntidades();
    }
  };

  const handleDownloadTemplateCsv = () => {
    const headers = [
      'CLUES',
      'CLAVE DE LA INSTITUCIÓN',
      'CLAVE INEGI DEL ESTADO',
      'NOMBRE DE LA UNIDAD',
      'NOMBRE DE TIPOLOGÍA',
      'LATITUD',
      'LONGITUD',
      'SUMA DE CONJUNTOS',
      'NÚMERO EXTERIOR',
      'TIPO DE VIALIDAD',
      'VIALIDAD',
      'TIPO DE ASENTAMIENTO',
      'ASENTAMIENTO',
      'CLAVE DEL MUNICIPIO',
      'MUNICIPIO',
      'CLAVE DE LA ENTIDAD',
      'ENTIDAD',
      'CÓDIGO POSTAL',
      'PAÍS',
      'TELÉFONO',
      'SITIO WEB',
      'NOMBRE TIPO ESTABLECIMIENTO',
    ];
    const blob = new Blob(['\uFEFF' + headers.join(',') + '\n'], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_oficial_clues.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCatalogFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    setImportBusy(true);
    setImportMessage(null);

    try {
      let matrix: string[][] = [];
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await file.arrayBuffer());
        const sheet = wb.worksheets[0];
        if (!sheet) throw new Error('Archivo Excel sin hojas.');
        sheet.eachRow((row) => {
          const vals = row.values as unknown[];
          matrix.push(
            vals.slice(1).map((v) => (v === null || v === undefined ? '' : String(v).trim()))
          );
        });
      } else {
        const text = await file.text();
        matrix = parseCsvLines(text.replace(/^\uFEFF/, ''));
      }

      if (matrix.length < 2) {
        throw new Error('El archivo no contiene filas de datos.');
      }

      const headers = matrix[0].map((h) => h.trim().toUpperCase());
      const col = (name: string, alt?: string) => {
        const idx = headers.indexOf(name);
        if (idx !== -1) return idx;
        return alt ? headers.indexOf(alt) : -1;
      };

      const rowsToSend = matrix.slice(1).map((r) => {
        const getVal = (name: string, alt?: string) => {
          const idx = col(name, alt);
          return idx >= 0 ? (r[idx] || '').trim() : '';
        };
        const latStr = getVal('LATITUD');
        const lngStr = getVal('LONGITUD');
        return {
          clues: getVal('CLUES'),
          claveInstitucion: getVal('CLAVE DE LA INSTITUCIÓN', 'CLAVE_INSTITUCION'),
          claveInegiEstado: getVal('CLAVE INEGI DEL ESTADO', 'CLAVE_INEGI_ESTADO'),
          nombreUnidad: getVal('NOMBRE DE LA UNIDAD', 'NOMBRE_UNIDAD'),
          nombreTipologia: getVal('NOMBRE DE TIPOLOGÍA', 'NOMBRE_TIPOLOGIA'),
          latitud: latStr ? Number(latStr) : null,
          longitud: lngStr ? Number(lngStr) : null,
          sumaConjuntos: getVal('SUMA DE CONJUNTOS', 'SUMA_CONJUNTOS'),
          numeroExterior: getVal('NÚMERO EXTERIOR', 'NUMERO_EXTERIOR'),
          tipoVialidad: getVal('TIPO DE VIALIDAD', 'TIPO_VIALIDAD'),
          vialidad: getVal('VIALIDAD'),
          tipoAsentamiento: getVal('TIPO DE ASENTAMIENTO', 'TIPO_ASENTAMIENTO'),
          asentamiento: getVal('ASENTAMIENTO'),
          claveMunicipio: getVal('CLAVE DEL MUNICIPIO', 'CLAVE_MUNICIPIO'),
          municipio: getVal('MUNICIPIO'),
          claveEntidad: getVal('CLAVE DE LA ENTIDAD', 'CLAVE_ENTIDAD'),
          entidad: getVal('ENTIDAD'),
          codigoPostal: getVal('CÓDIGO POSTAL', 'CODIGO_POSTAL'),
          pais: getVal('PAÍS', 'PAIS') || 'México',
          telefono: getVal('TELÉFONO', 'TELEFONO') || '8002981150',
          sitioWeb:
            getVal('SITIO WEB', 'SITIO_WEB') || 'https://imssbienestar.gob.mx/',
          nombreTipoEstablecimiento: getVal(
            'NOMBRE TIPO ESTABLECIMIENTO',
            'NOMBRE_TIPO_ESTABLECIMIENTO'
          ),
        };
      });

      let totalIns = 0;
      let totalAct = 0;
      for (let i = 0; i < rowsToSend.length; i += 1000) {
        const chunk = rowsToSend.slice(i, i + 1000);
        const res = await fetch('/api/admin/import-clues', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ rows: chunk }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al importar lote.');
        totalIns += data.insertadas || 0;
        totalAct += data.actualizadas || 0;
      }

      setImportMessage(
        `Importación completada: ${totalIns} unidades nuevas y ${totalAct} actualizadas en PostgreSQL.`
      );
      await loadOverview();
      onRefreshPublicEntidades();
    } catch (err) {
      setImportMessage(
        err instanceof Error ? err.message : 'Error al procesar el archivo.'
      );
    } finally {
      setImportBusy(false);
      e.target.value = '';
    }
  };

  const handleManualUnitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setImportBusy(true);
    setImportMessage(null);
    try {
      const res = await fetch('/api/admin/import-clues', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          rows: [
            {
              ...manualUnit,
              latitud: manualUnit.latitud ? Number(manualUnit.latitud) : null,
              longitud: manualUnit.longitud
                ? Number(manualUnit.longitud)
                : null,
              pais: 'México',
              telefono: '8002981150',
              sitioWeb: 'https://imssbienestar.gob.mx/',
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al registrar unidad.');
      setImportMessage(
        `Unidad ${manualUnit.clues.toUpperCase()} registrada correctamente en PostgreSQL.`
      );
      setManualUnit((m) => ({
        ...m,
        clues: '',
        nombreUnidad: '',
        municipio: '',
        claveMunicipio: '',
      }));
      await loadOverview();
      onRefreshPublicEntidades();
    } catch (err) {
      setImportMessage(
        err instanceof Error ? err.message : 'Error al guardar unidad.'
      );
    } finally {
      setImportBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPwdStatus(null);
    const res = await fetch('/api/admin/auth/change-password', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(pwdForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setPwdStatus(data.error || 'No se pudo actualizar la contraseña.');
    } else {
      setPwdStatus('Contraseña administrativa actualizada correctamente.');
      setPwdForm({ currentPassword: '', newPassword: '' });
    }
  };

  // Pantalla de autenticación administrativa (/usuario)
  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#611232]">
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Ruta administrativa protegida · /usuario</span>
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#002F2A]">
              {needsInitialSetup
                ? 'Configurar contraseña inicial'
                : 'Acceso Administrativo'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {needsInitialSetup
                ? 'Define la contraseña de acceso para el panel administrativo. Se almacenará cifrada en PostgreSQL mediante scrypt.'
                : 'Ingresa la contraseña de administrador para monitorear avances, consultar la base cruda y administrar formularios.'}
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-[#611232]"
            >
              {authError}
            </div>
          )}

          {needsInitialSetup === null ? (
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : needsInitialSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Contraseña inicial de administrador
                <input
                  type="password"
                  required
                  minLength={4}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Ingresa la contraseña inicial"
                  className="mt-1 w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base focus:border-[#002F2A] focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Confirmar contraseña
                <input
                  type="password"
                  required
                  minLength={4}
                  value={confirmSetupPassword}
                  onChange={(e) => setConfirmSetupPassword(e.target.value)}
                  className="mt-1 w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base focus:border-[#002F2A] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[48px] rounded-xl bg-[#002F2A] py-3 text-sm font-semibold text-white hover:bg-[#00453E] disabled:opacity-60"
              >
                {authBusy ? 'Guardando...' : 'Guardar y acceder'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700">
                Contraseña administrativa
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••"
                  className="mt-1 w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base focus:border-[#002F2A] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[48px] rounded-xl bg-[#002F2A] py-3 text-sm font-semibold text-white hover:bg-[#00453E] disabled:opacity-60"
              >
                {authBusy ? 'Verificando...' : 'Ingresar al panel'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const res = overview?.resumen;
  const entidades = overview?.entidades || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Encabezado administrativo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#002F2A]">
            Panel Administrativo Nacional
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Monitoreo en tiempo real, administración de formularios y descarga de
            base PostgreSQL.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => setAdminToken(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-[#611232] hover:bg-rose-100"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Pestañas de navegación */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl bg-slate-100 p-1.5">
        {(
          [
            ['resumen', 'Vista general', BarChart3],
            ['entidades', 'Avance por entidad', BarChart3],
            ['basedatos', 'Base de datos cruda', Database],
            ['mapa', 'Visualización geográfica', MapIcon],
            ['fotos', 'Fotografías', Camera],
            ['formularios', 'Habilitación', Settings],
            ['catalogo', 'Cargar catálogo CLUES', Upload],
            ['sistema', 'Seguridad y monitoreo', Activity],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === key
                ? 'bg-white text-[#002F2A] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* A. VISTA GENERAL */}
      {tab === 'resumen' && res && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Total de CLUES
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#002F2A]">
                {res.totalClues.toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Formularios habilitados
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#002F2A]">
                {res.formulariosHabilitados} / {res.totalEntidades}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Completados y bloqueados
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#15803D]">
                {res.completados.toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Porcentaje nacional
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#002F2A]">
                {res.porcentajeNacional}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Pendientes de captura
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-800">
                {res.pendientes.toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Iniciados en proceso
              </div>
              <div className="mt-2 text-2xl font-bold text-[#A57F2C]">
                {res.iniciados.toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Pendientes offline en dispositivo
              </div>
              <div className="mt-2 text-2xl font-bold text-[#8A6414]">
                {localPendingCount.toLocaleString('es-MX')}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-medium text-slate-500">
                Coordenadas corregidas
              </div>
              <div className="mt-2 text-2xl font-bold text-[#611232]">
                {res.unidadesCorregidas.toLocaleString('es-MX')}
              </div>
            </div>
          </div>

          {res.totalClues === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm text-amber-950">
                Aún no hay unidades médicas CLUES importadas en PostgreSQL. Carga
                el catálogo oficial desde la pestaña{' '}
                <strong>Cargar catálogo CLUES</strong>.
              </div>
              <button
                type="button"
                onClick={() => setTab('catalogo')}
                className="min-h-[42px] rounded-lg bg-[#002F2A] px-4 py-2 text-xs font-semibold text-white shrink-0"
              >
                Ir a carga de catálogo
              </button>
            </div>
          )}
        </div>
      )}

      {/* B. AVANCE POR ENTIDAD */}
      {tab === 'entidades' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
            Avance por Entidad Federativa
          </h2>
          <div className="space-y-3">
            {entidades.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => {
                  setDbFilterEntidad(e.claveEntidad);
                  setDbPage(1);
                  setTab('basedatos');
                }}
                className="w-full text-left rounded-lg border border-slate-100 p-3 hover:border-[#002F2A] hover:bg-slate-50 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {e.claveEntidad} · {e.nombre}
                  </span>
                  <span className="text-xs text-slate-600">
                    Total: <strong>{e.totalUnidades}</strong> · Completadas:{' '}
                    <strong className="text-[#15803D]">{e.completadas}</strong>{' '}
                    · Pendientes: <strong>{e.pendientes}</strong> ·{' '}
                    <strong className="text-[#002F2A]">
                      {e.porcentajeAvance}%
                    </strong>
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#22C55E]"
                    style={{ width: `${Math.min(100, e.porcentajeAvance)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* C. BASE DE DATOS CRUDA */}
      {tab === 'basedatos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Buscar CLUES, unidad o municipio..."
                  value={dbSearch}
                  onChange={(e) => {
                    setDbPage(1);
                    setDbSearch(e.target.value);
                  }}
                  className="min-h-[40px] w-64 rounded-lg border border-slate-300 pl-9 pr-3 text-xs"
                />
              </div>

              <select
                value={dbFilterEntidad}
                onChange={(e) => {
                  setDbPage(1);
                  setDbFilterEntidad(e.target.value);
                }}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="todas">Todas las entidades</option>
                {entidades.map((e) => (
                  <option key={e.id} value={e.claveEntidad}>
                    {e.claveEntidad} · {e.nombre}
                  </option>
                ))}
              </select>

              <select
                value={dbFilterEstado}
                onChange={(e) => {
                  setDbPage(1);
                  setDbFilterEstado(e.target.value);
                }}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="todos">Todos los estados</option>
                <option value="completado">Completadas</option>
                <option value="pendiente">Pendientes</option>
                <option value="en_progreso">En progreso</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#002F2A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#00453E]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exportar Excel</span>
              </button>
            </div>
          </div>

          {/* Selector de columnas */}
          <div className="flex flex-wrap items-center gap-3 px-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Columnas:</span>
            {ALL_COLUMNS.map((col) => {
              const checked = visibleCols.includes(col.key);
              return (
                <label
                  key={col.key}
                  className="inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setVisibleCols((prev) =>
                        e.target.checked
                          ? [...prev, col.key]
                          : prev.filter((k) => k !== col.key)
                      )
                    }
                    className="accent-[#002F2A]"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  {visibleCols.includes('clues') && (
                    <th
                      onClick={() => {
                        setDbSortBy('clues');
                        setDbSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="cursor-pointer px-4 py-3 hover:text-[#002F2A]"
                    >
                      CLUES
                    </th>
                  )}
                  {visibleCols.includes('nombreUnidad') && (
                    <th
                      onClick={() => {
                        setDbSortBy('nombreUnidad');
                        setDbSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="cursor-pointer px-4 py-3 hover:text-[#002F2A]"
                    >
                      Unidad Médica
                    </th>
                  )}
                  {visibleCols.includes('entidad') && (
                    <th className="px-4 py-3">Entidad</th>
                  )}
                  {visibleCols.includes('municipio') && (
                    <th
                      onClick={() => {
                        setDbSortBy('municipio');
                        setDbSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="cursor-pointer px-4 py-3 hover:text-[#002F2A]"
                    >
                      Municipio
                    </th>
                  )}
                  {visibleCols.includes('estadoCaptura') && (
                    <th className="px-4 py-3">Estado</th>
                  )}
                  {visibleCols.includes('coordenadas') && (
                    <th className="px-4 py-3">Coordenadas GPS</th>
                  )}
                  {visibleCols.includes('correccion') && (
                    <th className="px-4 py-3">Corrección</th>
                  )}
                  {visibleCols.includes('fotografia') && (
                    <th className="px-4 py-3">Fachada</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {dbLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Consultando PostgreSQL...
                    </td>
                  </tr>
                ) : dbRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Sin registros para los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  dbRows.map((r) => (
                    <tr key={r.clues} className="hover:bg-slate-50">
                      {visibleCols.includes('clues') && (
                        <td className="px-4 py-3 font-mono font-semibold text-[#002F2A]">
                          {r.clues}
                        </td>
                      )}
                      {visibleCols.includes('nombreUnidad') && (
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {r.nombreUnidad}
                        </td>
                      )}
                      {visibleCols.includes('entidad') && (
                        <td className="px-4 py-3 text-slate-700">{r.entidad}</td>
                      )}
                      {visibleCols.includes('municipio') && (
                        <td className="px-4 py-3 text-slate-700">{r.municipio}</td>
                      )}
                      {visibleCols.includes('estadoCaptura') && (
                        <td className="px-4 py-3 font-medium">
                          {r.estadoCaptura === 'completado' ? (
                            <span className="text-[#15803D]">Completada</span>
                          ) : (
                            <span className="text-slate-500">Pendiente</span>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('coordenadas') && (
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {r.latitudCapturada !== null &&
                          r.longitudCapturada !== null
                            ? `${r.latitudCapturada.toFixed(5)}, ${r.longitudCapturada.toFixed(5)}`
                            : r.latitudOriginal !== null &&
                                r.longitudOriginal !== null
                              ? `${r.latitudOriginal.toFixed(5)}, ${r.longitudOriginal.toFixed(5)} (orig.)`
                              : '—'}
                        </td>
                      )}
                      {visibleCols.includes('correccion') && (
                        <td className="px-4 py-3">
                          {r.fueCorregida ? (
                            <span className="font-semibold text-[#611232]">
                              Corregida
                            </span>
                          ) : (
                            <span className="text-slate-500">Original</span>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('fotografia') && (
                        <td className="px-4 py-3">
                          {r.fotografiaUrl ? (
                            <a
                              href={r.fotografiaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#002F2A] underline"
                            >
                              Ver WebP
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>{dbTotal.toLocaleString('es-MX')} registros totales</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={dbPage <= 1}
                onClick={() => setDbPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Anterior</span>
              </button>
              <span>
                Página {dbPage} de {dbTotalPages}
              </span>
              <button
                type="button"
                disabled={dbPage >= dbTotalPages}
                onClick={() => setDbPage((p) => Math.min(dbTotalPages, p + 1))}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-40"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* D. VISUALIZACIÓN GEOGRÁFICA */}
      {tab === 'mapa' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Mapa Nacional de Unidades Médicas
            </h2>
            <select
              value={mapEntidad}
              onChange={(e) => setMapEntidad(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="todas">Toda la República</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.claveEntidad}>
                  {e.claveEntidad} · {e.nombre}
                </option>
              ))}
            </select>
          </div>
          <AdminNationalMap puntos={mapPuntos} />
        </div>
      )}

      {/* E. FOTOGRAFÍAS */}
      {tab === 'fotos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Fotografías de Fachadas Recibidas
            </h2>
            <select
              value={fotosEntidad}
              onChange={(e) => {
                setFotosPage(1);
                setFotosEntidad(e.target.value);
              }}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="todas">Todas las entidades</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.claveEntidad}>
                  {e.claveEntidad} · {e.nombre}
                </option>
              ))}
            </select>
          </div>

          {fotos.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
              Aún no se han recibido fotografías de fachada.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {fotos.map((f) => (
                <div
                  key={f.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <img
                    src={f.archivoUrl}
                    alt={`Fachada ${f.clues}`}
                    loading="lazy"
                    className="h-48 w-full object-cover bg-slate-100"
                  />
                  <div className="p-4 text-xs space-y-1">
                    <div className="font-mono font-bold text-[#002F2A]">
                      {f.clues}
                    </div>
                    <div className="font-medium text-slate-900 truncate">
                      {f.nombreUnidad}
                    </div>
                    <div className="text-slate-600">
                      {f.municipio}, {f.entidad}
                    </div>
                    <div className="text-slate-500 tabular-nums">
                      {new Date(f.capturadaEn).toLocaleString('es-MX')} ·{' '}
                      {Math.round(f.pesoBytes / 1024)} KB
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {fotosTotalPages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs tabular-nums">
              <button
                type="button"
                disabled={fotosPage <= 1}
                onClick={() => setFotosPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] rounded-lg border border-slate-300 px-3 disabled:opacity-40"
              >
                Anterior
              </button>
              <span>
                Página {fotosPage} de {fotosTotalPages}
              </span>
              <button
                type="button"
                disabled={fotosPage >= fotosTotalPages}
                onClick={() =>
                  setFotosPage((p) => Math.min(fotosTotalPages, p + 1))
                }
                className="min-h-[36px] rounded-lg border border-slate-300 px-3 disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
      )}

      {/* F. HABILITACIÓN DE FORMULARIOS */}
      {tab === 'formularios' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
            <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Control de Disponibilidad por Entidad
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Los cambios requieren confirmación explícita y quedan auditados. La
              reapertura tras alcanzar 100% es estrictamente manual.
            </p>
          </div>
          <div className="divide-y divide-slate-200">
            {entidades.map((e) => (
              <div
                key={e.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#002F2A]">
                    {e.claveEntidad} · {e.nombre}
                  </div>
                  <div className="text-slate-600 tabular-nums">
                    Avance: <strong>{e.porcentajeAvance}%</strong> (
                    {e.completadas}/{e.totalUnidades})
                    {e.habilitadoPor && (
                      <span>
                        {' '}
                        · Última mod.: {e.habilitadoPor} (
                        {e.habilitadoEn
                          ? new Date(e.habilitadoEn).toLocaleDateString('es-MX')
                          : ''}
                        )
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Regex SUMA DE CONJUNTOS (opcional)"
                    value={
                      regexEditById[e.id] ?? e.sumaConjuntosRegex ?? ''
                    }
                    onChange={(ev) =>
                      setRegexEditById((prev) => ({
                        ...prev,
                        [e.id]: ev.target.value,
                      }))
                    }
                    className="min-h-[38px] w-56 rounded-lg border border-slate-300 px-2.5 text-xs"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmToggle({
                        entidad: e,
                        action: 'toggle',
                        nextHabilitado: !e.habilitado,
                      })
                    }
                    className={`min-h-[38px] rounded-lg px-3.5 py-1.5 font-semibold ${
                      e.habilitado
                        ? 'border border-rose-200 bg-rose-50 text-[#611232] hover:bg-rose-100'
                        : 'bg-[#002F2A] text-white hover:bg-[#00453E]'
                    }`}
                  >
                    {e.habilitado ? 'Deshabilitar' : 'Habilitar'}
                  </button>

                  {e.porcentajeAvance >= 100 && e.totalUnidades > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmToggle({
                          entidad: e,
                          action: 'rehabilitar',
                          nextHabilitado: true,
                        })
                      }
                      className="min-h-[38px] rounded-lg border border-[#A57F2C] bg-amber-50 px-3.5 py-1.5 font-semibold text-[#8A6414] hover:bg-amber-100"
                    >
                      Rehabilitar nuevo ciclo
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CARGA DE CATÁLOGO OFICIAL CLUES */}
      {tab === 'catalogo' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Importar Catálogo Oficial CLUES (CSV / Excel)
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Importa establecimientos oficiales utilizando las 22 columnas del
              catálogo nacional sin alterar su estructura ni inventar claves.
            </p>

            {importMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-[#002F2A]">
                {importMessage}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadTemplateCsv}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Descargar plantilla CSV (22 columnas)</span>
              </button>

              <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#002F2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00453E]">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>
                  {importBusy ? 'Importando...' : 'Subir CSV o Excel (.xlsx)'}
                </span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  disabled={importBusy}
                  onChange={handleCatalogFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <form
            onSubmit={handleManualUnitSubmit}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h2 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Registro Individual de Unidad Oficial
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="font-semibold text-slate-700">
                CLUES *
                <input
                  type="text"
                  required
                  value={manualUnit.clues}
                  onChange={(e) =>
                    setManualUnit({
                      ...manualUnit,
                      clues: e.target.value.toUpperCase(),
                    })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 font-mono"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Entidad Federativa *
                <select
                  value={manualUnit.claveEntidad}
                  onChange={(e) => {
                    const ent = entidades.find(
                      (x) => x.claveEntidad === e.target.value
                    );
                    if (ent) {
                      setManualUnit({
                        ...manualUnit,
                        claveEntidad: ent.claveEntidad,
                        claveInegiEstado: ent.claveInegiEstado,
                        entidad: ent.nombre,
                      });
                    }
                  }}
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3"
                >
                  {entidades.map((ent) => (
                    <option key={ent.id} value={ent.claveEntidad}>
                      {ent.claveEntidad} · {ent.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sm:col-span-2 font-semibold text-slate-700">
                Nombre de la Unidad *
                <input
                  type="text"
                  required
                  value={manualUnit.nombreUnidad}
                  onChange={(e) =>
                    setManualUnit({
                      ...manualUnit,
                      nombreUnidad: e.target.value,
                    })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Clave Municipio *
                <input
                  type="text"
                  required
                  value={manualUnit.claveMunicipio}
                  onChange={(e) =>
                    setManualUnit({
                      ...manualUnit,
                      claveMunicipio: e.target.value,
                    })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Municipio *
                <input
                  type="text"
                  required
                  value={manualUnit.municipio}
                  onChange={(e) =>
                    setManualUnit({ ...manualUnit, municipio: e.target.value })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Latitud original (opcional)
                <input
                  type="number"
                  step="any"
                  value={manualUnit.latitud}
                  onChange={(e) =>
                    setManualUnit({ ...manualUnit, latitud: e.target.value })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 tabular-nums"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Longitud original (opcional)
                <input
                  type="number"
                  step="any"
                  value={manualUnit.longitud}
                  onChange={(e) =>
                    setManualUnit({ ...manualUnit, longitud: e.target.value })
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 tabular-nums"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={importBusy}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#002F2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00453E]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Guardar unidad en PostgreSQL</span>
            </button>
          </form>
        </div>
      )}

      {/* SEGURIDAD, AUDITORÍA Y TELEMETRÍA */}
      {tab === 'sistema' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2 font-editorial text-lg font-semibold text-[#002F2A]">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
              <span>Cambiar Contraseña Administrativa</span>
            </div>
            {envOverrideActive ? (
              <p className="text-xs text-slate-600">
                La contraseña está controlada actualmente por la variable de
                entorno <code>ADMIN_PASSCODE</code> en el servidor.
              </p>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
                <label className="block font-semibold text-slate-700">
                  Contraseña actual
                  <input
                    type="password"
                    required
                    value={pwdForm.currentPassword}
                    onChange={(e) =>
                      setPwdForm({ ...pwdForm, currentPassword: e.target.value })
                    }
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3"
                  />
                </label>
                <label className="block font-semibold text-slate-700">
                  Nueva contraseña
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={pwdForm.newPassword}
                    onChange={(e) =>
                      setPwdForm({ ...pwdForm, newPassword: e.target.value })
                    }
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3"
                  />
                </label>
                {pwdStatus && (
                  <p className="font-medium text-[#002F2A]">{pwdStatus}</p>
                )}
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-[#002F2A] px-4 py-2 font-semibold text-white hover:bg-[#00453E]"
                >
                  Actualizar contraseña
                </button>
              </form>
            )}

            {telemetry && (
              <div className="border-t border-slate-200 pt-4 space-y-2 text-xs tabular-nums">
                <h3 className="font-semibold text-slate-900">
                  Rendimiento Backend (OpenTelemetry) & RUM
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <div className="text-slate-500">Latencia promedio</div>
                    <div className="font-bold text-[#002F2A]">
                      {telemetry.backend.avgLatencyMs} ms
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <div className="text-slate-500">P95 latencia</div>
                    <div className="font-bold text-[#002F2A]">
                      {telemetry.backend.p95LatencyMs} ms
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <div className="text-slate-500">Peticiones lentas</div>
                    <div className="font-bold text-slate-800">
                      {telemetry.backend.slowRequestsOver300ms}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <div className="text-slate-500">Muestras RUM móviles</div>
                    <div className="font-bold text-slate-800">
                      {telemetry.rum.totalSamples}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="font-editorial text-lg font-semibold text-[#002F2A]">
              Bitácora de Auditoría de Modificaciones
            </h2>
            <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
              {auditoriaLogs.length === 0 ? (
                <p className="py-4 text-slate-500">Sin eventos registrados.</p>
              ) : (
                auditoriaLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-semibold text-[#002F2A]">
                        {log.accion}
                      </span>{' '}
                      <span className="text-slate-600">
                        ({log.tabla} · {log.registroId})
                      </span>
                      <div className="text-slate-500">Actor: {log.actor}</div>
                    </div>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {new Date(log.createdAt).toLocaleString('es-MX')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación administrativa */}
      {confirmToggle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h3 className="font-editorial text-xl font-semibold text-[#002F2A]">
              Confirmar acción administrativa
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed">
              {confirmToggle.action === 'rehabilitar'
                ? `¿Confirmas rehabilitar un nuevo ciclo de captura para ${confirmToggle.entidad.nombre}? Esta acción desbloqueará los formularios de la entidad y quedará registrada en auditoría.`
                : `¿Confirmas ${
                    confirmToggle.nextHabilitado ? 'habilitar' : 'deshabilitar'
                  } el formulario público de ${confirmToggle.entidad.nombre}?`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmToggle(null)}
                className="min-h-[42px] rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmFormToggle}
                className="min-h-[42px] rounded-lg bg-[#002F2A] px-4 text-xs font-semibold text-white"
              >
                Confirmar cambio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

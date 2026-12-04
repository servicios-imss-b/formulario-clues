import 'dotenv/config';
import express, { Request, Response } from 'express';
import compression from 'compression';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { fileURLToPath } from 'url';
import {
  checkDatabaseHealth,
  countAdminAccounts,
  createInitialAdmin,
  getAdminAccount,
  getAdminExportRows,
  getAdminFotografias,
  getAdminMapaUnidades,
  getAdminOverview,
  getAdminUnidadesPaginadas,
  getAuditoriaReciente,
  getEntidadesConAvance,
  getOfflinePackByEntidad,
  getUnidadDetalleByClues,
  importUnidadesCatalogo,
  recordAdminLoginOutcome,
  rehabilitarEntidadParaNuevoCiclo,
  searchUnidadesByEntidad,
  submitUnidadCaptura,
  toggleEntidadFormulario,
  updateAdminPasswordHash,
  type CatalogCluesRow,
  type SubmitUnidadPayload,
} from './src/db/queries.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { uidCapturista, validarCapturista } from './src/lib/capturista.ts';
import {
  createRateLimiter,
  hashPassword,
  requireAdminAuth,
  signAdminToken,
  verifyPassword,
  verifyPlainPasscodeConstantTime,
  type AdminRequest,
} from './src/middleware/adminAuth.ts';
import {
  cacheGet,
  cacheInvalidatePrefix,
  cacheSet,
  getTelemetrySummary,
  openTelemetryMiddleware,
  recordRumMetric,
} from './src/server/telemetry.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_ROOT = path.resolve(__dirname, 'uploads');
const FACHADAS_DIR = path.resolve(UPLOAD_ROOT, 'fachadas');

fs.mkdirSync(FACHADAS_DIR, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '5mb' }));
app.use(openTelemetryMiddleware);

// Cabeceras de seguridad (compatibles con iframe de previsualización)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

// Archivos estáticos de fotografías (cacheable)
app.use(
  '/uploads',
  express.static(UPLOAD_ROOT, {
    maxAge: '30d',
    immutable: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

const publicLimiter = createRateLimiter(180, 60_000);
const uploadLimiter = createRateLimiter(30, 60_000);
const adminLoginLimiter = createRateLimiter(12, 60_000);

function sanitizeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function detectImageType(buf: Buffer): 'webp' | 'jpeg' | 'png' | null {
  if (buf.length < 12) return null;
  // RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }
  // JPEG FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  // PNG 89 50 4E 47
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  return null;
}

// ---------- SALUD Y TELEMETRÍA ----------

app.get('/api/health', async (_req: Request, res: Response) => {
  const start = Date.now();
  const dbOk = await checkDatabaseHealth();
  const latencyMs = Date.now() - start;
  res.status(dbOk ? 200 : 503).json({
    ok: dbOk,
    latencyMs,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/telemetry/rum', publicLimiter, (req: Request, res: Response) => {
  const body = req.body || {};
  recordRumMetric({
    route: typeof body.route === 'string' ? body.route.slice(0, 120) : '/',
    lcpMs: typeof body.lcpMs === 'number' ? body.lcpMs : undefined,
    fidMs: typeof body.fidMs === 'number' ? body.fidMs : undefined,
    ttfbMs: typeof body.ttfbMs === 'number' ? body.ttfbMs : undefined,
    connectionType:
      typeof body.connectionType === 'string'
        ? body.connectionType.slice(0, 32)
        : undefined,
    offlineQueueSize:
      typeof body.offlineQueueSize === 'number'
        ? body.offlineQueueSize
        : undefined,
    errorMessage:
      typeof body.errorMessage === 'string'
        ? body.errorMessage.slice(0, 200)
        : undefined,
    timestamp: new Date().toISOString(),
  });
  res.status(202).json({ accepted: true });
});

// ---------- SESIÓN OPERADOR (FIREBASE AUTH) ----------

app.post('/api/auth/session', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({
    uid: req.user?.uid,
    email: req.user?.email,
    dbUserId: req.dbUserId,
  });
});

// ---------- RUTAS PÚBLICAS DE CAPTURA ----------

app.post('/api/capturistas', publicLimiter, async (req: Request, res: Response) => {
  const capturista = validarCapturista(req.body);
  if (!capturista) {
    return res.status(400).json({ error: 'Ingresa nombre completo y correo electrónico válidos.' });
  }
  try {
    await getOrCreateUser(uidCapturista(capturista.correo), capturista.correo, capturista.nombre);
    res.status(200).json({ registrado: true });
  } catch (error) {
    console.error('Error al registrar capturista:', error);
    res.status(503).json({ error: 'No se pudo registrar el capturista en el servidor.' });
  }
});

app.get('/api/entidades', publicLimiter, async (_req: Request, res: Response) => {
  try {
    const cached = cacheGet<Awaited<ReturnType<typeof getEntidadesConAvance>>>(
      'entidades:all'
    );
    if (cached) {
      return res.json({ entidades: cached });
    }
    const entidades = await getEntidadesConAvance();
    cacheSet('entidades:all', entidades, 15_000);
    res.json({ entidades });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Error interno';
    res.status(500).json({ error: msg });
  }
});

app.get(
  '/api/entidades/:claveEntidad/unidades',
  publicLimiter,
  async (req: Request, res: Response) => {
    try {
      const claveEntidad = String(req.params.claveEntidad || '')
        .trim()
        .padStart(2, '0');
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 20;

      const result = await searchUnidadesByEntidad(
        claveEntidad,
        q,
        page,
        limit
      );
      if (!result) {
        return res.status(404).json({ error: 'Entidad federativa no encontrada' });
      }
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/entidades/:claveEntidad/offline-pack',
  publicLimiter,
  async (req: Request, res: Response) => {
    try {
      const claveEntidad = String(req.params.claveEntidad || '')
        .trim()
        .padStart(2, '0');
      const cacheKey = `offline-pack:${claveEntidad}`;
      const cached =
        cacheGet<Awaited<ReturnType<typeof getOfflinePackByEntidad>>>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const pack = await getOfflinePackByEntidad(claveEntidad);
      if (!pack) {
        return res.status(404).json({ error: 'Entidad federativa no encontrada' });
      }
      cacheSet(cacheKey, pack, 30_000);
      res.json(pack);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/unidades/:clues',
  publicLimiter,
  async (req: Request, res: Response) => {
    try {
      const clues = String(req.params.clues || '').trim().toUpperCase();
      if (!clues || clues.length > 30) {
        return res.status(400).json({ error: 'CLUES inválida' });
      }

      const unidad = await getUnidadDetalleByClues(clues);
      if (!unidad) {
        return res.status(404).json({ error: 'Unidad médica no encontrada' });
      }
      res.json({ unidad });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/unidades/upload-photo',
  uploadLimiter,
  async (req: Request, res: Response) => {
    try {
      const { clues, imageDataUrl, anchoPx, altoPx } = req.body || {};
      if (typeof clues !== 'string' || !clues.trim()) {
        return res.status(400).json({ error: 'CLUES requerida para la fotografía' });
      }
      if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Formato de imagen inválido' });
      }

      const commaIndex = imageDataUrl.indexOf(',');
      if (commaIndex === -1) {
        return res.status(400).json({ error: 'Contenido de imagen corrupto' });
      }

      const base64Data = imageDataUrl.slice(commaIndex + 1);
      const buffer = Buffer.from(base64Data, 'base64');

      if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
        return res.status(400).json({
          error: 'La fotografía excede el peso máximo permitido (2 MB).',
        });
      }

      const detectedType = detectImageType(buffer);
      if (!detectedType) {
        return res.status(400).json({
          error: 'El archivo no corresponde a una imagen válida (WebP, JPEG o PNG).',
        });
      }

      const safeClues = clues.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const fileName = `${safeClues}_${crypto.randomUUID()}.${detectedType}`;
      const resolvedPath = path.resolve(FACHADAS_DIR, fileName);

      if (!resolvedPath.startsWith(FACHADAS_DIR + path.sep)) {
        return res.status(400).json({ error: 'Ruta de archivo no permitida' });
      }

      await fs.promises.writeFile(resolvedPath, buffer);

      res.status(201).json({
        archivoUrl: `/uploads/fachadas/${fileName}`,
        formato: detectedType,
        pesoBytes: buffer.length,
        anchoPx: typeof anchoPx === 'number' ? anchoPx : null,
        altoPx: typeof altoPx === 'number' ? altoPx : null,
      });
    } catch (error: unknown) {
      console.error('Photo upload error:', error);
      res.status(500).json({ error: 'Error al almacenar la fotografía' });
    }
  }
);

app.post(
  '/api/unidades/:clues/submit',
  publicLimiter,
  async (req: Request, res: Response) => {
    try {
      const clues = String(req.params.clues || '').trim().toUpperCase();
      const body = req.body as Partial<SubmitUnidadPayload>;
      const capturista = validarCapturista(body?.capturista);

      if (
        !clues ||
        !capturista ||
        !body.clientSubmissionId ||
        !body.identificacion ||
        !body.direccion ||
        !Array.isArray(body.horarios) ||
        body.horarios.length !== 7 ||
        !body.coordenadas ||
        typeof body.coordenadas.latitudCapturada !== 'number' ||
        typeof body.coordenadas.longitudCapturada !== 'number' ||
        !body.fotografia ||
        typeof body.fotografia.archivoUrl !== 'string' ||
        !body.fotografia.archivoUrl.startsWith('/uploads/fachadas/')
      ) {
        return res.status(400).json({
          error:
            'Faltan datos obligatorios: capturista, identificación, dirección, matriz de 7 horarios, coordenadas GPS o fotografía válida.',
        });
      }

      // Validar horarios 24h
      for (const h of body.horarios) {
        if (!h.sinServicio) {
          if (!h.horaApertura || !h.horaCierre || h.horaApertura >= h.horaCierre) {
            return res.status(400).json({
              error: `Horario inválido para ${h.nombreDia}: la hora de apertura debe ser menor que la de cierre.`,
            });
          }
        }
      }

      const result = await submitUnidadCaptura({
        clues,
        clientSubmissionId: String(body.clientSubmissionId),
        origenOffline: Boolean(body.origenOffline),
        capturista,
        identificacion: body.identificacion,
        direccion: body.direccion,
        horarios: body.horarios,
        coordenadas: body.coordenadas,
        fotografia: body.fotografia,
        observacionesGenerales: body.observacionesGenerales,
        ipOrigen: req.ip,
      });

      if (result.status === 'not_found') {
        return res.status(404).json({ error: 'CLUES no encontrada en la base de datos' });
      }
      if (result.status === 'form_disabled') {
        return res.status(403).json({
          error: 'El formulario de esta entidad federativa está deshabilitado actualmente.',
        });
      }
      if (result.status === 'locked') {
        return res.status(409).json({
          error: 'Esta CLUES ya fue completada y se encuentra bloqueada permanentemente.',
        });
      }

      cacheInvalidatePrefix('entidades:');
      cacheInvalidatePrefix('offline-pack:');

      res.status(result.status === 'already_synced' ? 200 : 201).json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al procesar captura';
      res.status(500).json({ error: msg });
    }
  }
);

// ---------- AUTENTICACIÓN Y RUTAS ADMINISTRATIVAS (/usuario) ----------

app.get('/api/admin/auth/status', async (_req: Request, res: Response) => {
  try {
    const envConfigured = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );
    const adminCount = await countAdminAccounts();
    res.json({
      needsInitialSetup: !envConfigured && adminCount === 0,
      envOverrideActive: envConfigured,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Error interno';
    res.status(500).json({ error: msg });
  }
});

app.post(
  '/api/admin/auth/setup',
  adminLoginLimiter,
  async (req: Request, res: Response) => {
    try {
      const envPass = process.env.ADMIN_PASSCODE?.trim();
      if (envPass) {
        return res.status(403).json({
          error: 'La contraseña administrativa está administrada por variables de entorno.',
        });
      }

      const { password } = req.body || {};
      if (typeof password !== 'string' || password.trim().length < 4) {
        return res.status(400).json({
          error: 'La contraseña inicial debe tener al menos 4 caracteres.',
        });
      }

      const hash = hashPassword(password.trim());
      const created = await createInitialAdmin(hash, 'admin_principal');
      if (!created) {
        return res.status(409).json({
          error: 'La contraseña administrativa inicial ya fue configurada.',
        });
      }

      const token = signAdminToken('admin_principal');
      res.status(201).json({
        token,
        identificador: 'admin_principal',
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/auth/login',
  adminLoginLimiter,
  async (req: Request, res: Response) => {
    try {
      const { password } = req.body || {};
      if (typeof password !== 'string' || !password.trim()) {
        return res.status(400).json({ error: 'Ingrese la contraseña administrativa.' });
      }

      const cleanPass = password.trim();
      const envPass = process.env.ADMIN_PASSCODE?.trim();

      if (envPass) {
        if (!verifyPlainPasscodeConstantTime(cleanPass, envPass)) {
          return res.status(401).json({ error: 'Contraseña incorrecta.' });
        }
        const token = signAdminToken('admin_env');
        return res.json({ token, identificador: 'admin_env' });
      }

      const account = await getAdminAccount('admin_principal');
      if (!account) {
        return res.status(409).json({
          error: 'Cuenta administrativa sin inicializar. Configure la contraseña inicial.',
          needsInitialSetup: true,
        });
      }

      if (
        account.bloqueadoHasta &&
        new Date(account.bloqueadoHasta).getTime() > Date.now()
      ) {
        const mins = Math.ceil(
          (new Date(account.bloqueadoHasta).getTime() - Date.now()) / 60000
        );
        return res.status(429).json({
          error: `Acceso bloqueado temporalmente por intentos fallidos. Intente en ${mins} minuto(s).`,
        });
      }

      const valid = verifyPassword(cleanPass, account.passwordHash);
      await recordAdminLoginOutcome('admin_principal', valid);

      if (!valid) {
        return res.status(401).json({ error: 'Contraseña incorrecta.' });
      }

      const token = signAdminToken('admin_principal');
      res.json({ token, identificador: 'admin_principal' });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/auth/change-password',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      if (
        typeof newPassword !== 'string' ||
        newPassword.trim().length < 4
      ) {
        return res.status(400).json({
          error: 'La nueva contraseña debe tener al menos 4 caracteres.',
        });
      }

      const envPass = process.env.ADMIN_PASSCODE?.trim();
      if (envPass) {
        return res.status(400).json({
          error:
            'ADMIN_PASSCODE está definida en secretos del servidor; actualícela desde la configuración del entorno.',
        });
      }

      const account = await getAdminAccount('admin_principal');
      if (account) {
        if (
          typeof currentPassword !== 'string' ||
          !verifyPassword(currentPassword.trim(), account.passwordHash)
        ) {
          return res.status(401).json({
            error: 'La contraseña actual no coincide.',
          });
        }
      }

      const newHash = hashPassword(newPassword.trim());
      await updateAdminPasswordHash('admin_principal', newHash, req.ip);
      res.json({ updated: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/overview',
  requireAdminAuth,
  async (_req: AdminRequest, res: Response) => {
    try {
      const data = await getAdminOverview();
      res.json(data);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/unidades',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const result = await getAdminUnidadesPaginadas({
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        claveEntidad:
          typeof req.query.entidad === 'string' ? req.query.entidad : undefined,
        estado:
          typeof req.query.estado === 'string' ? req.query.estado : undefined,
        sortBy:
          typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
        sortDir:
          typeof req.query.sortDir === 'string' ? req.query.sortDir : undefined,
      });
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/export',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
      const rows = await getAdminExportRows({
        claveEntidad:
          typeof req.query.entidad === 'string' ? req.query.entidad : undefined,
        estado:
          typeof req.query.estado === 'string' ? req.query.estado : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });

      const headers = [
        'CLUES',
        'CLAVE_INSTITUCION',
        'CLAVE_INEGI_ESTADO',
        'NOMBRE_UNIDAD',
        'NOMBRE_TIPOLOGIA',
        'NOMBRE_TIPO_ESTABLECIMIENTO',
        'SUMA_CONJUNTOS',
        'CLAVE_ENTIDAD',
        'ENTIDAD',
        'CLAVE_MUNICIPIO',
        'MUNICIPIO',
        'CODIGO_POSTAL',
        'VIALIDAD',
        'ASENTAMIENTO',
        'TELEFONO',
        'LATITUD_ORIGINAL',
        'LONGITUD_ORIGINAL',
        'LATITUD_CAPTURADA',
        'LONGITUD_CAPTURADA',
        'PRECISION_METROS',
        'COORDENADA_CORREGIDA',
        'ESTADO_CAPTURA',
        'BLOQUEADA',
        'FOTOGRAFIA_URL',
        'COMPLETADA_EN',
      ];

      if (format === 'csv') {
        const lines = [
          headers.join(','),
          ...rows.map((r) =>
            [
              r.clues,
              r.claveInstitucion,
              r.claveInegiEstado,
              r.nombreUnidad,
              r.nombreTipologia,
              r.nombreTipoEstablecimiento,
              r.sumaConjuntos,
              r.claveEntidad,
              r.entidad,
              r.claveMunicipio,
              r.municipio,
              r.codigoPostal,
              r.vialidad,
              r.asentamiento,
              r.telefono,
              r.latitudOriginal,
              r.longitudOriginal,
              r.latitudCapturada,
              r.longitudCapturada,
              r.precisionMetros,
              r.fueCorregida ? 'SI' : 'NO',
              r.estadoCaptura,
              r.bloqueada ? 'SI' : 'NO',
              r.fotografiaUrl,
              r.completadaEn ? new Date(r.completadaEn).toISOString() : '',
            ]
              .map(sanitizeCsvCell)
              .join(',')
          ),
        ];

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="unidades_medicas_clues.csv"'
        );
        return res.send('\uFEFF' + lines.join('\n'));
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Unidades Médicas CLUES');
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };

      for (const r of rows) {
        sheet.addRow([
          r.clues,
          r.claveInstitucion ?? '',
          r.claveInegiEstado ?? '',
          r.nombreUnidad,
          r.nombreTipologia ?? '',
          r.nombreTipoEstablecimiento ?? '',
          r.sumaConjuntos ?? '',
          r.claveEntidad,
          r.entidad,
          r.claveMunicipio,
          r.municipio,
          r.codigoPostal ?? '',
          r.vialidad ?? '',
          r.asentamiento ?? '',
          r.telefono ?? '',
          r.latitudOriginal ?? '',
          r.longitudOriginal ?? '',
          r.latitudCapturada ?? '',
          r.longitudCapturada ?? '',
          r.precisionMetros ?? '',
          r.fueCorregida ? 'SI' : 'NO',
          r.estadoCaptura,
          r.bloqueada ? 'SI' : 'NO',
          r.fotografiaUrl ?? '',
          r.completadaEn ? new Date(r.completadaEn).toISOString() : '',
        ]);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="unidades_medicas_clues.xlsx"'
      );
      res.send(Buffer.from(buffer));
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error al exportar';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/mapa',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const claveEntidad =
        typeof req.query.entidad === 'string' ? req.query.entidad : undefined;
      const puntos = await getAdminMapaUnidades(claveEntidad);
      res.json({ puntos });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/fotografias',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 24;
      const entidad =
        typeof req.query.entidad === 'string' ? req.query.entidad : undefined;
      const result = await getAdminFotografias(page, limit, entidad);
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/entidades/:id/toggle',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const entidadId = Number(req.params.id);
      if (!Number.isInteger(entidadId) || entidadId <= 0) {
        return res.status(400).json({ error: 'Identificador de entidad inválido' });
      }
      const { habilitado, sumaConjuntosRegex, notas } = req.body || {};
      if (typeof habilitado !== 'boolean') {
        return res.status(400).json({ error: 'Valor habilitado inválido' });
      }

      const updated = await toggleEntidadFormulario({
        entidadId,
        habilitado,
        actor: req.adminSession?.sub || 'admin',
        sumaConjuntosRegex:
          typeof sumaConjuntosRegex === 'string'
            ? sumaConjuntosRegex.trim() || null
            : undefined,
        notas: typeof notas === 'string' ? notas.trim() || null : undefined,
        ipOrigen: req.ip,
      });

      cacheInvalidatePrefix('entidades:');
      cacheInvalidatePrefix('offline-pack:');
      res.json({ estado: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/entidades/:id/rehabilitar',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const entidadId = Number(req.params.id);
      if (!Number.isInteger(entidadId) || entidadId <= 0) {
        return res.status(400).json({ error: 'Identificador de entidad inválido' });
      }
      const { notas } = req.body || {};
      const updated = await rehabilitarEntidadParaNuevoCiclo({
        entidadId,
        actor: req.adminSession?.sub || 'admin',
        notas: typeof notas === 'string' ? notas.trim() : undefined,
        ipOrigen: req.ip,
      });
      cacheInvalidatePrefix('entidades:');
      cacheInvalidatePrefix('offline-pack:');
      res.json({ estado: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/import-clues',
  requireAdminAuth,
  async (req: AdminRequest, res: Response) => {
    try {
      const { rows } = req.body as { rows?: CatalogCluesRow[] };
      if (!Array.isArray(rows) || rows.length === 0) {
        return res
          .status(400)
          .json({ error: 'Se requiere al menos una unidad médica válida.' });
      }
      if (rows.length > 2000) {
        return res.status(400).json({
          error: 'Por favor importe en lotes de máximo 2,000 unidades por petición.',
        });
      }

      const result = await importUnidadesCatalogo(
        rows,
        req.adminSession?.sub || 'admin',
        req.ip
      );

      cacheInvalidatePrefix('entidades:');
      cacheInvalidatePrefix('offline-pack:');
      res.status(201).json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/auditoria',
  requireAdminAuth,
  async (_req: AdminRequest, res: Response) => {
    try {
      const logs = await getAuditoriaReciente(40);
      res.json({ logs });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Error interno';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/telemetry',
  requireAdminAuth,
  (_req: AdminRequest, res: Response) => {
    res.json(getTelemetrySummary());
  }
);

// ---------- VITE DEV / STATIC PROD ----------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Entidades federativas de México
export const entidadesFederativas = pgTable(
  'entidades_federativas',
  {
    id: serial('id').primaryKey(),
    claveEntidad: text('clave_entidad').notNull().unique(),
    claveInegiEstado: text('clave_inegi_estado').notNull().unique(),
    nombre: text('nombre').notNull(),
    latitudCentro: doublePrecision('latitud_centro').notNull(),
    longitudCentro: doublePrecision('longitud_centro').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_entidades_clave').on(table.claveEntidad)]
);

// 10. Estado y disponibilidad administrativa de los formularios por entidad
export const estadosFormulario = pgTable('estados_formulario', {
  id: serial('id').primaryKey(),
  entidadId: integer('entidad_id')
    .references(() => entidadesFederativas.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  habilitado: boolean('habilitado').default(true).notNull(),
  habilitadoPor: text('habilitado_por'),
  habilitadoEn: timestamp('habilitado_en'),
  sumaConjuntosRegex: text('suma_conjuntos_regex'),
  notas: text('notas'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Unidades médicas (CLUES UNIQUE obligatorio)
export const unidadesMedicas = pgTable(
  'unidades_medicas',
  {
    id: serial('id').primaryKey(),
    clues: text('clues').notNull().unique(),
    entidadId: integer('entidad_id')
      .references(() => entidadesFederativas.id, { onDelete: 'restrict' })
      .notNull(),
    claveMunicipio: text('clave_municipio').notNull(),
    municipio: text('municipio').notNull(),
    nombreUnidad: text('nombre_unidad').notNull(),
    estadoCaptura: text('estado_captura').default('pendiente').notNull(), // pendiente | en_progreso | completado
    bloqueada: boolean('bloqueada').default(false).notNull(),
    completadaEn: timestamp('completada_en'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_unidades_clues').on(table.clues),
    index('idx_unidades_entidad').on(table.entidadId),
    index('idx_unidades_municipio').on(table.municipio),
    index('idx_unidades_estado').on(table.estadoCaptura),
    index('idx_unidades_updated').on(table.updatedAt),
  ]
);

// 3. Información de identificación institucional
export const identificacionUnidades = pgTable('identificacion_unidades', {
  id: serial('id').primaryKey(),
  unidadId: integer('unidad_id')
    .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  claveInstitucion: text('clave_institucion').notNull(),
  claveInegiEstado: text('clave_inegi_estado').notNull(),
  nombreTipologia: text('nombre_tipologia').notNull(),
  nombreTipoEstablecimiento: text('nombre_tipo_establecimiento').notNull(),
  sumaConjuntos: text('suma_conjuntos'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Direcciones y contacto institucional
export const direccionesUnidades = pgTable(
  'direcciones_unidades',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    numeroExterior: text('numero_exterior'),
    tipoVialidad: text('tipo_vialidad'),
    vialidad: text('vialidad'),
    tipoAsentamiento: text('tipo_asentamiento'),
    asentamiento: text('asentamiento'),
    claveMunicipio: text('clave_municipio').notNull(),
    municipio: text('municipio').notNull(),
    claveEntidad: text('clave_entidad').notNull(),
    entidad: text('entidad').notNull(),
    codigoPostal: text('codigo_postal'),
    pais: text('pais').default('México').notNull(),
    telefono: text('telefono').default('8002981150').notNull(),
    sitioWeb: text('sitio_web').default('https://imssbienestar.gob.mx/').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_direcciones_cp').on(table.codigoPostal)]
);

// 5. Coordenadas originales de referencia (inmutables para auditoría)
export const coordenadasOriginales = pgTable(
  'coordenadas_originales',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    latitud: doublePrecision('latitud'),
    longitud: doublePrecision('longitud'),
    fuente: text('fuente').default('catalogo_oficial').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_coord_orig_lat_lng').on(table.latitud, table.longitud)]
);

// 6. Historial de coordenadas GPS validadas y corregidas
export const historialCoordenadas = pgTable(
  'historial_coordenadas',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull(),
    latitudOriginal: doublePrecision('latitud_original'),
    longitudOriginal: doublePrecision('longitud_original'),
    latitudCapturada: doublePrecision('latitud_capturada').notNull(),
    longitudCapturada: doublePrecision('longitud_capturada').notNull(),
    precisionMetros: doublePrecision('precision_metros'),
    fueCorregida: boolean('fue_corregida').default(false).notNull(),
    confirmacionVisual: boolean('confirmacion_visual').default(true).notNull(),
    observaciones: text('observaciones'),
    capturadaPorUid: text('capturada_por_uid'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_hist_coord_unidad').on(table.unidadId),
    index('idx_hist_coord_corregida').on(table.fueCorregida),
    index('idx_hist_coord_lat_lng').on(table.latitudCapturada, table.longitudCapturada),
  ]
);

// 7. Matriz de horarios por unidad (Lunes=1 .. Domingo=7, formato 24h)
export const horariosUnidades = pgTable(
  'horarios_unidades',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull(),
    diaSemana: integer('dia_semana').notNull(),
    nombreDia: text('nombre_dia').notNull(),
    sinServicio: boolean('sin_servicio').default(false).notNull(),
    horaApertura: text('hora_apertura'),
    horaCierre: text('hora_cierre'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_horario_unidad_dia').on(table.unidadId, table.diaSemana)]
);

// 11. Usuarios vinculados (Firebase Auth UID)
export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  nombre: text('nombre'),
  rol: text('rol').default('operador').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Respuestas completas e idempotentes del formulario
export const respuestasFormulario = pgTable(
  'respuestas_formulario',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    clientSubmissionId: text('client_submission_id').notNull().unique(),
    datosIdentificacionJson: jsonb('datos_identificacion_json').notNull(),
    datosDireccionJson: jsonb('datos_direccion_json').notNull(),
    observacionesGenerales: text('observaciones_generales'),
    usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    completadoEn: timestamp('completado_en').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_respuestas_completado').on(table.completadoEn)]
);

// 9. Fotografías de fachada (referencias externas WebP, sin binarios pesados en Postgres)
export const fotografiasUnidades = pgTable(
  'fotografias_unidades',
  {
    id: serial('id').primaryKey(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull(),
    archivoUrl: text('archivo_url').notNull(),
    formato: text('formato').default('webp').notNull(),
    pesoBytes: integer('peso_bytes').notNull(),
    anchoPx: integer('ancho_px'),
    altoPx: integer('alto_px'),
    capturadaEn: timestamp('capturada_en').defaultNow().notNull(),
  },
  (table) => [
    index('idx_fotos_unidad').on(table.unidadId),
    index('idx_fotos_capturada').on(table.capturadaEn),
  ]
);

// 12. Administradores de la plataforma (/usuario)
export const administradores = pgTable('administradores', {
  id: serial('id').primaryKey(),
  identificador: text('identificador').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  intentosFallidos: integer('intentos_fallidos').default(0).notNull(),
  bloqueadoHasta: timestamp('bloqueado_hasta'),
  ultimoAcceso: timestamp('ultimo_acceso'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 13. Historial de sincronización Offline-First
export const historialSincronizacion = pgTable(
  'historial_sincronizacion',
  {
    id: serial('id').primaryKey(),
    clientSubmissionId: text('client_submission_id').notNull().unique(),
    unidadId: integer('unidad_id')
      .references(() => unidadesMedicas.id, { onDelete: 'cascade' })
      .notNull(),
    clues: text('clues').notNull(),
    estado: text('estado').default('sincronizado').notNull(),
    origenOffline: boolean('origen_offline').default(false).notNull(),
    detalle: text('detalle'),
    sincronizadoEn: timestamp('sincronizado_en').defaultNow().notNull(),
  },
  (table) => [
    index('idx_sync_clues').on(table.clues),
    index('idx_sync_fecha').on(table.sincronizadoEn),
  ]
);

// 14. Auditoría de modificaciones administrativas y geográficas
export const auditoriaModificaciones = pgTable(
  'auditoria_modificaciones',
  {
    id: serial('id').primaryKey(),
    tabla: text('tabla').notNull(),
    registroId: text('registro_id').notNull(),
    accion: text('accion').notNull(),
    actor: text('actor').notNull(),
    valorAnterior: jsonb('valor_anterior'),
    valorNuevo: jsonb('valor_nuevo'),
    ipOrigen: text('ip_origen'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_auditoria_tabla').on(table.tabla),
    index('idx_auditoria_fecha').on(table.createdAt),
  ]
);

// Relaciones Drizzle ORM
export const entidadesRelations = relations(entidadesFederativas, ({ one, many }) => ({
  estadoFormulario: one(estadosFormulario, {
    fields: [entidadesFederativas.id],
    references: [estadosFormulario.entidadId],
  }),
  unidades: many(unidadesMedicas),
}));

export const unidadesRelations = relations(unidadesMedicas, ({ one, many }) => ({
  entidad: one(entidadesFederativas, {
    fields: [unidadesMedicas.entidadId],
    references: [entidadesFederativas.id],
  }),
  identificacion: one(identificacionUnidades, {
    fields: [unidadesMedicas.id],
    references: [identificacionUnidades.unidadId],
  }),
  direccion: one(direccionesUnidades, {
    fields: [unidadesMedicas.id],
    references: [direccionesUnidades.unidadId],
  }),
  coordenadasOriginales: one(coordenadasOriginales, {
    fields: [unidadesMedicas.id],
    references: [coordenadasOriginales.unidadId],
  }),
  respuesta: one(respuestasFormulario, {
    fields: [unidadesMedicas.id],
    references: [respuestasFormulario.unidadId],
  }),
  historialCoordenadas: many(historialCoordenadas),
  horarios: many(horariosUnidades),
  fotografias: many(fotografiasUnidades),
  sincronizaciones: many(historialSincronizacion),
}));

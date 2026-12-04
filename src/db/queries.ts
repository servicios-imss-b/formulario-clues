import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
} from 'drizzle-orm';
import { db } from './index.ts';
import {
  administradores,
  auditoriaModificaciones,
  coordenadasOriginales,
  direccionesUnidades,
  entidadesFederativas,
  estadosFormulario,
  fotografiasUnidades,
  historialCoordenadas,
  historialSincronizacion,
  horariosUnidades,
  identificacionUnidades,
  respuestasFormulario,
  unidadesMedicas,
  usuarios,
} from './schema.ts';
import { uidCapturista } from '../lib/capturista.ts';
import type { Capturista } from '../types/clues.ts';

export interface HorarioInput {
  diaSemana: number;
  nombreDia: string;
  sinServicio: boolean;
  horaApertura: string | null;
  horaCierre: string | null;
}

export interface SubmitUnidadPayload {
  clues: string;
  clientSubmissionId: string;
  origenOffline: boolean;
  capturista: Capturista;
  identificacion: {
    cluesVerificada?: string;
    claveInstitucion: string;
    claveInegiEstado: string;
    nombreUnidad: string;
    nombreTipologia: string;
    nombreTipoEstablecimiento: string;
    sumaConjuntos: string;
    estatusOperacion?: string;
  };
  direccion: {
    fullAddress?: string;
    numeroExterior: string;
    tipoVialidad: string;
    vialidad: string;
    tipoAsentamiento: string;
    asentamiento: string;
    claveMunicipio: string;
    municipio: string;
    claveEntidad: string;
    entidad: string;
    codigoPostal: string;
    pais: string;
    telefono: string;
    sitioWeb: string;
  };
  horarios: HorarioInput[];
  coordenadas: {
    latitudCapturada: number;
    longitudCapturada: number;
    precisionMetros: number | null;
    fueCorregida: boolean;
    confirmacionVisual: boolean;
    observaciones?: string;
  };
  fotografia: {
    archivoUrl: string;
    formato: string;
    pesoBytes: number;
    anchoPx?: number;
    altoPx?: number;
  };
  observacionesGenerales?: string;
  ipOrigen?: string;
}

export interface CatalogCluesRow {
  clues: string;
  claveInstitucion: string;
  claveInegiEstado: string;
  nombreUnidad: string;
  nombreTipologia: string;
  latitud: number | null;
  longitud: number | null;
  sumaConjuntos: string;
  numeroExterior: string;
  tipoVialidad: string;
  vialidad: string;
  tipoAsentamiento: string;
  asentamiento: string;
  claveMunicipio: string;
  municipio: string;
  claveEntidad: string;
  entidad: string;
  codigoPostal: string;
  pais: string;
  telefono: string;
  sitioWeb: string;
  nombreTipoEstablecimiento: string;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    await db
      .select({ id: entidadesFederativas.id })
      .from(entidadesFederativas)
      .limit(1);
    return true;
  } catch (error) {
    console.error('Database health check failed:', error);
    return false;
  }
}

export async function getEntidadesConAvance() {
  try {
    const entidades = await db
      .select({
        id: entidadesFederativas.id,
        claveEntidad: entidadesFederativas.claveEntidad,
        claveInegiEstado: entidadesFederativas.claveInegiEstado,
        nombre: entidadesFederativas.nombre,
        latitudCentro: entidadesFederativas.latitudCentro,
        longitudCentro: entidadesFederativas.longitudCentro,
        habilitado: estadosFormulario.habilitado,
        habilitadoPor: estadosFormulario.habilitadoPor,
        habilitadoEn: estadosFormulario.habilitadoEn,
        sumaConjuntosRegex: estadosFormulario.sumaConjuntosRegex,
        notas: estadosFormulario.notas,
      })
      .from(entidadesFederativas)
      .leftJoin(
        estadosFormulario,
        eq(estadosFormulario.entidadId, entidadesFederativas.id)
      )
      .orderBy(asc(entidadesFederativas.claveEntidad));

    const conteos = await db
      .select({
        entidadId: unidadesMedicas.entidadId,
        estadoCaptura: unidadesMedicas.estadoCaptura,
        total: count(),
      })
      .from(unidadesMedicas)
      .groupBy(unidadesMedicas.entidadId, unidadesMedicas.estadoCaptura);

    const statsMap = new Map<
      number,
      { total: number; completadas: number; enProgreso: number; pendientes: number }
    >();

    for (const row of conteos) {
      const current = statsMap.get(row.entidadId) ?? {
        total: 0,
        completadas: 0,
        enProgreso: 0,
        pendientes: 0,
      };
      const n = Number(row.total);
      current.total += n;
      if (row.estadoCaptura === 'completado') current.completadas += n;
      else if (row.estadoCaptura === 'en_progreso') current.enProgreso += n;
      else current.pendientes += n;
      statsMap.set(row.entidadId, current);
    }

    return entidades.map((e) => {
      const s = statsMap.get(e.id) ?? {
        total: 0,
        completadas: 0,
        enProgreso: 0,
        pendientes: 0,
      };
      const porcentajeAvance =
        s.total > 0 ? Math.round((s.completadas / s.total) * 1000) / 10 : 0;
      return {
        id: e.id,
        claveEntidad: e.claveEntidad,
        claveInegiEstado: e.claveInegiEstado,
        nombre: e.nombre,
        latitudCentro: e.latitudCentro,
        longitudCentro: e.longitudCentro,
        habilitado: e.habilitado ?? true,
        habilitadoPor: e.habilitadoPor,
        habilitadoEn: e.habilitadoEn,
        sumaConjuntosRegex: e.sumaConjuntosRegex,
        notas: e.notas,
        totalUnidades: s.total,
        completadas: s.completadas,
        enProgreso: s.enProgreso,
        pendientes: s.pendientes,
        porcentajeAvance,
      };
    });
  } catch (error) {
    console.error('Database query failed in getEntidadesConAvance:', error);
    throw new Error('No se pudieron consultar las entidades federativas.', {
      cause: error,
    });
  }
}

export async function searchUnidadesByEntidad(
  claveEntidad: string,
  q: string,
  page: number,
  limit: number
) {
  try {
    const entidadRows = await db
      .select({
        id: entidadesFederativas.id,
        claveEntidad: entidadesFederativas.claveEntidad,
        claveInegiEstado: entidadesFederativas.claveInegiEstado,
        nombre: entidadesFederativas.nombre,
        latitudCentro: entidadesFederativas.latitudCentro,
        longitudCentro: entidadesFederativas.longitudCentro,
        habilitado: estadosFormulario.habilitado,
        sumaConjuntosRegex: estadosFormulario.sumaConjuntosRegex,
      })
      .from(entidadesFederativas)
      .leftJoin(
        estadosFormulario,
        eq(estadosFormulario.entidadId, entidadesFederativas.id)
      )
      .where(eq(entidadesFederativas.claveEntidad, claveEntidad))
      .limit(1);

    const entidad = entidadRows[0];
    if (!entidad) {
      return null;
    }

    const term = q.trim();
    const safeLimit = Math.min(Math.max(limit, 1), 30);
    const safePage = Math.max(page, 1);
    const offset = (safePage - 1) * safeLimit;

    const whereClause = term
      ? and(
          eq(unidadesMedicas.entidadId, entidad.id),
          or(
            ilike(unidadesMedicas.clues, `%${term}%`),
            ilike(unidadesMedicas.nombreUnidad, `%${term}%`),
            ilike(unidadesMedicas.municipio, `%${term}%`)
          )
        )
      : eq(unidadesMedicas.entidadId, entidad.id);

    const [items, totalRows] = await Promise.all([
      db
        .select({
          id: unidadesMedicas.id,
          clues: unidadesMedicas.clues,
          nombreUnidad: unidadesMedicas.nombreUnidad,
          municipio: unidadesMedicas.municipio,
          claveMunicipio: unidadesMedicas.claveMunicipio,
          estadoCaptura: unidadesMedicas.estadoCaptura,
          bloqueada: unidadesMedicas.bloqueada,
          completadaEn: unidadesMedicas.completadaEn,
        })
        .from(unidadesMedicas)
        .where(whereClause)
        .orderBy(asc(unidadesMedicas.bloqueada), asc(unidadesMedicas.clues))
        .limit(safeLimit)
        .offset(offset),
      db
        .select({ total: count() })
        .from(unidadesMedicas)
        .where(whereClause),
    ]);

    const total = Number(totalRows[0]?.total ?? 0);

    return {
      entidad: {
        ...entidad,
        habilitado: entidad.habilitado ?? true,
      },
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  } catch (error) {
    console.error('Database query failed in searchUnidadesByEntidad:', error);
    throw new Error('Error al buscar unidades médicas por CLUES.', {
      cause: error,
    });
  }
}

export async function getOfflinePackByEntidad(claveEntidad: string) {
  try {
    const entidadRows = await db
      .select({
        id: entidadesFederativas.id,
        claveEntidad: entidadesFederativas.claveEntidad,
        claveInegiEstado: entidadesFederativas.claveInegiEstado,
        nombre: entidadesFederativas.nombre,
        latitudCentro: entidadesFederativas.latitudCentro,
        longitudCentro: entidadesFederativas.longitudCentro,
        habilitado: estadosFormulario.habilitado,
        sumaConjuntosRegex: estadosFormulario.sumaConjuntosRegex,
      })
      .from(entidadesFederativas)
      .leftJoin(
        estadosFormulario,
        eq(estadosFormulario.entidadId, entidadesFederativas.id)
      )
      .where(eq(entidadesFederativas.claveEntidad, claveEntidad))
      .limit(1);

    const entidad = entidadRows[0];
    if (!entidad) return null;

    const unidades = await db
      .select({
        id: unidadesMedicas.id,
        clues: unidadesMedicas.clues,
        nombreUnidad: unidadesMedicas.nombreUnidad,
        claveMunicipio: unidadesMedicas.claveMunicipio,
        municipio: unidadesMedicas.municipio,
        estadoCaptura: unidadesMedicas.estadoCaptura,
        bloqueada: unidadesMedicas.bloqueada,
        claveInstitucion: identificacionUnidades.claveInstitucion,
        claveInegiEstado: identificacionUnidades.claveInegiEstado,
        nombreTipologia: identificacionUnidades.nombreTipologia,
        nombreTipoEstablecimiento:
          identificacionUnidades.nombreTipoEstablecimiento,
        sumaConjuntos: identificacionUnidades.sumaConjuntos,
        numeroExterior: direccionesUnidades.numeroExterior,
        tipoVialidad: direccionesUnidades.tipoVialidad,
        vialidad: direccionesUnidades.vialidad,
        tipoAsentamiento: direccionesUnidades.tipoAsentamiento,
        asentamiento: direccionesUnidades.asentamiento,
        codigoPostal: direccionesUnidades.codigoPostal,
        pais: direccionesUnidades.pais,
        telefono: direccionesUnidades.telefono,
        sitioWeb: direccionesUnidades.sitioWeb,
        latitudOriginal: coordenadasOriginales.latitud,
        longitudOriginal: coordenadasOriginales.longitud,
      })
      .from(unidadesMedicas)
      .leftJoin(
        identificacionUnidades,
        eq(identificacionUnidades.unidadId, unidadesMedicas.id)
      )
      .leftJoin(
        direccionesUnidades,
        eq(direccionesUnidades.unidadId, unidadesMedicas.id)
      )
      .leftJoin(
        coordenadasOriginales,
        eq(coordenadasOriginales.unidadId, unidadesMedicas.id)
      )
      .where(eq(unidadesMedicas.entidadId, entidad.id))
      .orderBy(asc(unidadesMedicas.clues))
      .limit(1500);

    return {
      entidad: {
        ...entidad,
        habilitado: entidad.habilitado ?? true,
      },
      unidades,
      downloadedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error('Database query failed in getOfflinePackByEntidad:', error);
    throw new Error('Error al preparar el paquete de datos sin conexión.', {
      cause: error,
    });
  }
}

export async function getUnidadDetalleByClues(cluesRaw: string) {
  try {
    const clues = cluesRaw.trim().toUpperCase();
    const rows = await db
      .select({
        unidad: unidadesMedicas,
        entidad: entidadesFederativas,
        estadoFormulario: estadosFormulario,
        identificacion: identificacionUnidades,
        direccion: direccionesUnidades,
        coordenadasOriginales: coordenadasOriginales,
      })
      .from(unidadesMedicas)
      .innerJoin(
        entidadesFederativas,
        eq(entidadesFederativas.id, unidadesMedicas.entidadId)
      )
      .leftJoin(
        estadosFormulario,
        eq(estadosFormulario.entidadId, entidadesFederativas.id)
      )
      .leftJoin(
        identificacionUnidades,
        eq(identificacionUnidades.unidadId, unidadesMedicas.id)
      )
      .leftJoin(
        direccionesUnidades,
        eq(direccionesUnidades.unidadId, unidadesMedicas.id)
      )
      .leftJoin(
        coordenadasOriginales,
        eq(coordenadasOriginales.unidadId, unidadesMedicas.id)
      )
      .where(eq(unidadesMedicas.clues, clues))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const horarios = await db
      .select()
      .from(horariosUnidades)
      .where(eq(horariosUnidades.unidadId, row.unidad.id))
      .orderBy(asc(horariosUnidades.diaSemana));

    return {
      id: row.unidad.id,
      clues: row.unidad.clues,
      nombreUnidad: row.unidad.nombreUnidad,
      claveMunicipio: row.unidad.claveMunicipio,
      municipio: row.unidad.municipio,
      estadoCaptura: row.unidad.estadoCaptura,
      bloqueada: row.unidad.bloqueada,
      completadaEn: row.unidad.completadaEn,
      entidad: {
        id: row.entidad.id,
        claveEntidad: row.entidad.claveEntidad,
        claveInegiEstado: row.entidad.claveInegiEstado,
        nombre: row.entidad.nombre,
        latitudCentro: row.entidad.latitudCentro,
        longitudCentro: row.entidad.longitudCentro,
        habilitado: row.estadoFormulario?.habilitado ?? true,
        sumaConjuntosRegex: row.estadoFormulario?.sumaConjuntosRegex ?? null,
      },
      identificacion: row.identificacion,
      direccion: row.direccion,
      coordenadasOriginales: row.coordenadasOriginales,
      horarios,
    };
  } catch (error) {
    console.error('Database query failed in getUnidadDetalleByClues:', error);
    throw new Error('Error al consultar la unidad médica en PostgreSQL.', {
      cause: error,
    });
  }
}

export async function submitUnidadCaptura(payload: SubmitUnidadPayload) {
  try {
    return await db.transaction(async (tx) => {
      const clues = payload.clues.trim().toUpperCase();

      // 1. Idempotencia: verificar si clientSubmissionId ya fue procesado
      const existingSync = await tx
        .select()
        .from(respuestasFormulario)
        .where(eq(respuestasFormulario.clientSubmissionId, payload.clientSubmissionId))
        .limit(1);

      if (existingSync[0]) {
        return {
          status: 'already_synced' as const,
          clues,
          completadoEn: existingSync[0].completadoEn,
        };
      }

      // 2. Consultar unidad y estado del formulario
      const unitRows = await tx
        .select({
          unidad: unidadesMedicas,
          habilitado: estadosFormulario.habilitado,
          coordOrig: coordenadasOriginales,
        })
        .from(unidadesMedicas)
        .leftJoin(
          estadosFormulario,
          eq(estadosFormulario.entidadId, unidadesMedicas.entidadId)
        )
        .leftJoin(
          coordenadasOriginales,
          eq(coordenadasOriginales.unidadId, unidadesMedicas.id)
        )
        .where(eq(unidadesMedicas.clues, clues))
        .limit(1);

      const unitRow = unitRows[0];
      if (!unitRow) {
        return { status: 'not_found' as const };
      }

      if (unitRow.habilitado === false) {
        return { status: 'form_disabled' as const };
      }

      if (unitRow.unidad.bloqueada || unitRow.unidad.estadoCaptura === 'completado') {
        return { status: 'locked' as const };
      }

      const unidadId = unitRow.unidad.id;
      const now = new Date();
      const actorUid = uidCapturista(payload.capturista.correo);
      const [usuario] = await tx.insert(usuarios).values({
        uid: actorUid,
        email: payload.capturista.correo,
        nombre: payload.capturista.nombre,
      }).onConflictDoUpdate({
        target: usuarios.uid,
        set: { email: payload.capturista.correo, nombre: payload.capturista.nombre },
      }).returning({ id: usuarios.id });

      // 3. Actualizar nombre si fue confirmado/editado y bloquear unidad
      await tx
        .update(unidadesMedicas)
        .set({
          nombreUnidad: payload.identificacion.nombreUnidad.trim(),
          claveMunicipio: payload.direccion.claveMunicipio.trim(),
          municipio: payload.direccion.municipio.trim(),
          estadoCaptura: 'completado',
          bloqueada: true,
          completadaEn: now,
          updatedAt: now,
        })
        .where(eq(unidadesMedicas.id, unidadId));

      // 4. Upsert identificación
      await tx
        .insert(identificacionUnidades)
        .values({
          unidadId,
          claveInstitucion: payload.identificacion.claveInstitucion.trim(),
          claveInegiEstado: payload.identificacion.claveInegiEstado.trim(),
          nombreTipologia: payload.identificacion.nombreTipologia.trim(),
          nombreTipoEstablecimiento:
            payload.identificacion.nombreTipoEstablecimiento.trim(),
          sumaConjuntos: payload.identificacion.sumaConjuntos.trim(),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: identificacionUnidades.unidadId,
          set: {
            claveInstitucion: payload.identificacion.claveInstitucion.trim(),
            claveInegiEstado: payload.identificacion.claveInegiEstado.trim(),
            nombreTipologia: payload.identificacion.nombreTipologia.trim(),
            nombreTipoEstablecimiento:
              payload.identificacion.nombreTipoEstablecimiento.trim(),
            sumaConjuntos: payload.identificacion.sumaConjuntos.trim(),
            updatedAt: now,
          },
        });

      // 5. Upsert dirección
      await tx
        .insert(direccionesUnidades)
        .values({
          unidadId,
          numeroExterior: payload.direccion.numeroExterior.trim(),
          tipoVialidad: payload.direccion.tipoVialidad.trim(),
          vialidad: payload.direccion.vialidad.trim(),
          tipoAsentamiento: payload.direccion.tipoAsentamiento.trim(),
          asentamiento: payload.direccion.asentamiento.trim(),
          claveMunicipio: payload.direccion.claveMunicipio.trim(),
          municipio: payload.direccion.municipio.trim(),
          claveEntidad: payload.direccion.claveEntidad.trim(),
          entidad: payload.direccion.entidad.trim(),
          codigoPostal: payload.direccion.codigoPostal.trim(),
          pais: payload.direccion.pais.trim() || 'México',
          telefono: payload.direccion.telefono.trim() || '8002981150',
          sitioWeb:
            payload.direccion.sitioWeb.trim() || 'https://imssbienestar.gob.mx/',
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: direccionesUnidades.unidadId,
          set: {
            numeroExterior: payload.direccion.numeroExterior.trim(),
            tipoVialidad: payload.direccion.tipoVialidad.trim(),
            vialidad: payload.direccion.vialidad.trim(),
            tipoAsentamiento: payload.direccion.tipoAsentamiento.trim(),
            asentamiento: payload.direccion.asentamiento.trim(),
            claveMunicipio: payload.direccion.claveMunicipio.trim(),
            municipio: payload.direccion.municipio.trim(),
            claveEntidad: payload.direccion.claveEntidad.trim(),
            entidad: payload.direccion.entidad.trim(),
            codigoPostal: payload.direccion.codigoPostal.trim(),
            pais: payload.direccion.pais.trim() || 'México',
            telefono: payload.direccion.telefono.trim() || '8002981150',
            sitioWeb:
              payload.direccion.sitioWeb.trim() ||
              'https://imssbienestar.gob.mx/',
            updatedAt: now,
          },
        });

      // 6. Upsert matriz de horarios (7 días)
      for (const h of payload.horarios) {
        await tx
          .insert(horariosUnidades)
          .values({
            unidadId,
            diaSemana: h.diaSemana,
            nombreDia: h.nombreDia,
            sinServicio: h.sinServicio,
            horaApertura: h.sinServicio ? null : h.horaApertura,
            horaCierre: h.sinServicio ? null : h.horaCierre,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [horariosUnidades.unidadId, horariosUnidades.diaSemana],
            set: {
              nombreDia: h.nombreDia,
              sinServicio: h.sinServicio,
              horaApertura: h.sinServicio ? null : h.horaApertura,
              horaCierre: h.sinServicio ? null : h.horaCierre,
              updatedAt: now,
            },
          });
      }

      // 7. Guardar historial de coordenadas SIN sobrescribir coordenadas_originales
      await tx.insert(historialCoordenadas).values({
        unidadId,
        latitudOriginal: unitRow.coordOrig?.latitud ?? null,
        longitudOriginal: unitRow.coordOrig?.longitud ?? null,
        latitudCapturada: payload.coordenadas.latitudCapturada,
        longitudCapturada: payload.coordenadas.longitudCapturada,
        precisionMetros: payload.coordenadas.precisionMetros,
        fueCorregida: payload.coordenadas.fueCorregida,
        confirmacionVisual: payload.coordenadas.confirmacionVisual,
        observaciones: payload.coordenadas.observaciones ?? null,
        capturadaPorUid: actorUid,
      });

      // 8. Registrar referencia de fotografía (WebP en almacenamiento externo)
      await tx.insert(fotografiasUnidades).values({
        unidadId,
        archivoUrl: payload.fotografia.archivoUrl,
        formato: payload.fotografia.formato || 'webp',
        pesoBytes: payload.fotografia.pesoBytes,
        anchoPx: payload.fotografia.anchoPx ?? null,
        altoPx: payload.fotografia.altoPx ?? null,
      });

      // 9. Guardar respuesta consolidada
      await tx.insert(respuestasFormulario).values({
        unidadId,
        clientSubmissionId: payload.clientSubmissionId,
        datosIdentificacionJson: { ...payload.identificacion, cluesOriginal: clues, capturista: payload.capturista },
        datosDireccionJson: payload.direccion,
        observacionesGenerales: payload.observacionesGenerales ?? null,
        usuarioId: usuario.id,
        completadoEn: now,
        updatedAt: now,
      });

      // 10. Registrar sincronización y auditoría
      await tx.insert(historialSincronizacion).values({
        clientSubmissionId: payload.clientSubmissionId,
        unidadId,
        clues,
        estado: 'sincronizado',
        origenOffline: payload.origenOffline,
        detalle: payload.coordenadas.fueCorregida
          ? 'Captura completada con corrección geográfica'
          : 'Captura completada con confirmación GPS',
      });

      await tx.insert(auditoriaModificaciones).values({
        tabla: 'unidades_medicas',
        registroId: clues,
        accion: 'CAPTURA_COMPLETADA',
        actor: actorUid,
        valorAnterior: {
          estadoCaptura: unitRow.unidad.estadoCaptura,
          latitudOriginal: unitRow.coordOrig?.latitud ?? null,
          longitudOriginal: unitRow.coordOrig?.longitud ?? null,
        },
        valorNuevo: {
          estadoCaptura: 'completado',
          bloqueada: true,
          latitudCapturada: payload.coordenadas.latitudCapturada,
          longitudCapturada: payload.coordenadas.longitudCapturada,
          fueCorregida: payload.coordenadas.fueCorregida,
          archivoUrl: payload.fotografia.archivoUrl,
        },
        ipOrigen: payload.ipOrigen ?? null,
      });

      return {
        status: 'completed' as const,
        clues,
        completadoEn: now.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database transaction failed in submitUnidadCaptura:', error);
    throw new Error('Error al guardar el registro en PostgreSQL.', {
      cause: error,
    });
  }
}

// ---------- FUNCIONES ADMINISTRATIVAS (/usuario) ----------

export async function getAdminOverview() {
  try {
    const entidades = await getEntidadesConAvance();

    const totales = entidades.reduce(
      (acc, e) => {
        acc.totalClues += e.totalUnidades;
        acc.completados += e.completadas;
        acc.iniciados += e.enProgreso;
        acc.pendientes += e.pendientes;
        if (e.habilitado) acc.formulariosHabilitados += 1;
        return acc;
      },
      {
        totalClues: 0,
        formulariosHabilitados: 0,
        iniciados: 0,
        completados: 0,
        pendientes: 0,
      }
    );

    const porcentajeNacional =
      totales.totalClues > 0
        ? Math.round((totales.completados / totales.totalClues) * 1000) / 10
        : 0;

    const [corregidasCountRows, fotosCountRows, recientesSync] =
      await Promise.all([
        db
          .select({ total: count() })
          .from(historialCoordenadas)
          .where(eq(historialCoordenadas.fueCorregida, true)),
        db.select({ total: count() }).from(fotografiasUnidades),
        db
          .select()
          .from(historialSincronizacion)
          .orderBy(desc(historialSincronizacion.sincronizadoEn))
          .limit(10),
      ]);

    return {
      resumen: {
        ...totales,
        totalEntidades: entidades.length,
        porcentajeNacional,
        unidadesCorregidas: Number(corregidasCountRows[0]?.total ?? 0),
        totalFotografias: Number(fotosCountRows[0]?.total ?? 0),
      },
      entidades,
      recientesSync,
    };
  } catch (error) {
    console.error('Database query failed in getAdminOverview:', error);
    throw new Error('Error al consultar el resumen administrativo.', {
      cause: error,
    });
  }
}

export async function getAdminUnidadesPaginadas(params: {
  page: number;
  limit: number;
  q?: string;
  claveEntidad?: string;
  estado?: string;
  sortBy?: string;
  sortDir?: string;
}) {
  try {
    const safeLimit = Math.min(Math.max(params.limit || 25, 1), 100);
    const safePage = Math.max(params.page || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const conditions = [];
    if (params.claveEntidad && params.claveEntidad !== 'todas') {
      conditions.push(eq(entidadesFederativas.claveEntidad, params.claveEntidad));
    }
    if (params.estado && params.estado !== 'todos') {
      conditions.push(eq(unidadesMedicas.estadoCaptura, params.estado));
    }
    if (params.q && params.q.trim()) {
      const term = `%${params.q.trim()}%`;
      conditions.push(
        or(
          ilike(unidadesMedicas.clues, term),
          ilike(unidadesMedicas.nombreUnidad, term),
          ilike(unidadesMedicas.municipio, term)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const orderColumn =
      params.sortBy === 'nombreUnidad'
        ? unidadesMedicas.nombreUnidad
        : params.sortBy === 'municipio'
          ? unidadesMedicas.municipio
          : params.sortBy === 'estadoCaptura'
            ? unidadesMedicas.estadoCaptura
            : params.sortBy === 'updatedAt'
              ? unidadesMedicas.updatedAt
              : unidadesMedicas.clues;

    const orderFn = params.sortDir === 'desc' ? desc : asc;

    const [rows, totalRows] = await Promise.all([
      db
        .select({
          id: unidadesMedicas.id,
          clues: unidadesMedicas.clues,
          nombreUnidad: unidadesMedicas.nombreUnidad,
          municipio: unidadesMedicas.municipio,
          claveMunicipio: unidadesMedicas.claveMunicipio,
          estadoCaptura: unidadesMedicas.estadoCaptura,
          bloqueada: unidadesMedicas.bloqueada,
          completadaEn: unidadesMedicas.completadaEn,
          updatedAt: unidadesMedicas.updatedAt,
          claveEntidad: entidadesFederativas.claveEntidad,
          entidad: entidadesFederativas.nombre,
          claveInegiEstado: entidadesFederativas.claveInegiEstado,
          claveInstitucion: identificacionUnidades.claveInstitucion,
          nombreTipologia: identificacionUnidades.nombreTipologia,
          nombreTipoEstablecimiento:
            identificacionUnidades.nombreTipoEstablecimiento,
          sumaConjuntos: identificacionUnidades.sumaConjuntos,
          codigoPostal: direccionesUnidades.codigoPostal,
          vialidad: direccionesUnidades.vialidad,
          asentamiento: direccionesUnidades.asentamiento,
          telefono: direccionesUnidades.telefono,
          latitudOriginal: coordenadasOriginales.latitud,
          longitudOriginal: coordenadasOriginales.longitud,
        })
        .from(unidadesMedicas)
        .innerJoin(
          entidadesFederativas,
          eq(entidadesFederativas.id, unidadesMedicas.entidadId)
        )
        .leftJoin(
          identificacionUnidades,
          eq(identificacionUnidades.unidadId, unidadesMedicas.id)
        )
        .leftJoin(
          direccionesUnidades,
          eq(direccionesUnidades.unidadId, unidadesMedicas.id)
        )
        .leftJoin(
          coordenadasOriginales,
          eq(coordenadasOriginales.unidadId, unidadesMedicas.id)
        )
        .where(whereClause)
        .orderBy(orderFn(orderColumn))
        .limit(safeLimit)
        .offset(offset),
      db
        .select({ total: count() })
        .from(unidadesMedicas)
        .innerJoin(
          entidadesFederativas,
          eq(entidadesFederativas.id, unidadesMedicas.entidadId)
        )
        .where(whereClause),
    ]);

    const unitIds = rows.map((r) => r.id);
    const coordMap = new Map<
      number,
      {
        latitudCapturada: number;
        longitudCapturada: number;
        precisionMetros: number | null;
        fueCorregida: boolean;
      }
    >();
    const fotoMap = new Map<number, string>();

    if (unitIds.length > 0) {
      const [histRows, fotoRows] = await Promise.all([
        db
          .select()
          .from(historialCoordenadas)
          .where(inArray(historialCoordenadas.unidadId, unitIds))
          .orderBy(desc(historialCoordenadas.createdAt)),
        db
          .select()
          .from(fotografiasUnidades)
          .where(inArray(fotografiasUnidades.unidadId, unitIds))
          .orderBy(desc(fotografiasUnidades.capturadaEn)),
      ]);

      for (const h of histRows) {
        if (!coordMap.has(h.unidadId)) {
          coordMap.set(h.unidadId, {
            latitudCapturada: h.latitudCapturada,
            longitudCapturada: h.longitudCapturada,
            precisionMetros: h.precisionMetros,
            fueCorregida: h.fueCorregida,
          });
        }
      }
      for (const f of fotoRows) {
        if (!fotoMap.has(f.unidadId)) {
          fotoMap.set(f.unidadId, f.archivoUrl);
        }
      }
    }

    const total = Number(totalRows[0]?.total ?? 0);

    return {
      items: rows.map((r) => {
        const latestCoord = coordMap.get(r.id);
        return {
          ...r,
          latitudCapturada: latestCoord?.latitudCapturada ?? null,
          longitudCapturada: latestCoord?.longitudCapturada ?? null,
          precisionMetros: latestCoord?.precisionMetros ?? null,
          fueCorregida: latestCoord?.fueCorregida ?? false,
          fotografiaUrl: fotoMap.get(r.id) ?? null,
        };
      }),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  } catch (error) {
    console.error('Database query failed in getAdminUnidadesPaginadas:', error);
    throw new Error('Error al consultar la base de datos de unidades.', {
      cause: error,
    });
  }
}

export async function getAdminExportRows(params: {
  claveEntidad?: string;
  estado?: string;
  q?: string;
}) {
  try {
    const result = await getAdminUnidadesPaginadas({
      page: 1,
      limit: 10000,
      claveEntidad: params.claveEntidad,
      estado: params.estado,
      q: params.q,
    });
    return result.items;
  } catch (error) {
    console.error('Database query failed in getAdminExportRows:', error);
    throw new Error('Error al preparar la exportación de registros.', {
      cause: error,
    });
  }
}

export async function getAdminMapaUnidades(claveEntidad?: string) {
  try {
    const conditions = [];
    if (claveEntidad && claveEntidad !== 'todas') {
      conditions.push(eq(entidadesFederativas.claveEntidad, claveEntidad));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        id: unidadesMedicas.id,
        clues: unidadesMedicas.clues,
        nombreUnidad: unidadesMedicas.nombreUnidad,
        municipio: unidadesMedicas.municipio,
        estadoCaptura: unidadesMedicas.estadoCaptura,
        entidad: entidadesFederativas.nombre,
        claveEntidad: entidadesFederativas.claveEntidad,
        latOrig: coordenadasOriginales.latitud,
        lngOrig: coordenadasOriginales.longitud,
      })
      .from(unidadesMedicas)
      .innerJoin(
        entidadesFederativas,
        eq(entidadesFederativas.id, unidadesMedicas.entidadId)
      )
      .leftJoin(
        coordenadasOriginales,
        eq(coordenadasOriginales.unidadId, unidadesMedicas.id)
      )
      .where(whereClause)
      .limit(2500);

    const ids = rows.map((r) => r.id);
    const latestMap = new Map<
      number,
      { lat: number; lng: number; fueCorregida: boolean; precision: number | null }
    >();

    if (ids.length > 0) {
      const hist = await db
        .select()
        .from(historialCoordenadas)
        .where(inArray(historialCoordenadas.unidadId, ids))
        .orderBy(desc(historialCoordenadas.createdAt));

      for (const h of hist) {
        if (!latestMap.has(h.unidadId)) {
          latestMap.set(h.unidadId, {
            lat: h.latitudCapturada,
            lng: h.longitudCapturada,
            fueCorregida: h.fueCorregida,
            precision: h.precisionMetros,
          });
        }
      }
    }

    return rows.map((r) => {
      const captured = latestMap.get(r.id);
      const tipoGeo: 'corregida' | 'original' | 'pendiente' =
        r.estadoCaptura !== 'completado'
          ? 'pendiente'
          : captured?.fueCorregida
            ? 'corregida'
            : 'original';

      return {
        clues: r.clues,
        nombreUnidad: r.nombreUnidad,
        municipio: r.municipio,
        entidad: r.entidad,
        claveEntidad: r.claveEntidad,
        estadoCaptura: r.estadoCaptura,
        tipoGeo,
        latitud: captured?.lat ?? r.latOrig ?? null,
        longitud: captured?.lng ?? r.lngOrig ?? null,
        latitudOriginal: r.latOrig ?? null,
        longitudOriginal: r.lngOrig ?? null,
        precisionMetros: captured?.precision ?? null,
      };
    });
  } catch (error) {
    console.error('Database query failed in getAdminMapaUnidades:', error);
    throw new Error('Error al obtener coordenadas para el mapa nacional.', {
      cause: error,
    });
  }
}

export async function getAdminFotografias(
  page: number,
  limit: number,
  claveEntidad?: string
) {
  try {
    const safeLimit = Math.min(Math.max(limit, 1), 60);
    const safePage = Math.max(page, 1);
    const offset = (safePage - 1) * safeLimit;

    const whereClause =
      claveEntidad && claveEntidad !== 'todas'
        ? eq(entidadesFederativas.claveEntidad, claveEntidad)
        : undefined;

    const [items, totalRows] = await Promise.all([
      db
        .select({
          id: fotografiasUnidades.id,
          archivoUrl: fotografiasUnidades.archivoUrl,
          formato: fotografiasUnidades.formato,
          pesoBytes: fotografiasUnidades.pesoBytes,
          anchoPx: fotografiasUnidades.anchoPx,
          altoPx: fotografiasUnidades.altoPx,
          capturadaEn: fotografiasUnidades.capturadaEn,
          clues: unidadesMedicas.clues,
          nombreUnidad: unidadesMedicas.nombreUnidad,
          municipio: unidadesMedicas.municipio,
          entidad: entidadesFederativas.nombre,
          claveEntidad: entidadesFederativas.claveEntidad,
        })
        .from(fotografiasUnidades)
        .innerJoin(
          unidadesMedicas,
          eq(unidadesMedicas.id, fotografiasUnidades.unidadId)
        )
        .innerJoin(
          entidadesFederativas,
          eq(entidadesFederativas.id, unidadesMedicas.entidadId)
        )
        .where(whereClause)
        .orderBy(desc(fotografiasUnidades.capturadaEn))
        .limit(safeLimit)
        .offset(offset),
      db
        .select({ total: count() })
        .from(fotografiasUnidades)
        .innerJoin(
          unidadesMedicas,
          eq(unidadesMedicas.id, fotografiasUnidades.unidadId)
        )
        .innerJoin(
          entidadesFederativas,
          eq(entidadesFederativas.id, unidadesMedicas.entidadId)
        )
        .where(whereClause),
    ]);

    const total = Number(totalRows[0]?.total ?? 0);
    return {
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  } catch (error) {
    console.error('Database query failed in getAdminFotografias:', error);
    throw new Error('Error al consultar galería de fotografías.', {
      cause: error,
    });
  }
}

export async function toggleEntidadFormulario(params: {
  entidadId: number;
  habilitado: boolean;
  actor: string;
  sumaConjuntosRegex?: string | null;
  notas?: string | null;
  ipOrigen?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const prev = await tx
        .select()
        .from(estadosFormulario)
        .where(eq(estadosFormulario.entidadId, params.entidadId))
        .limit(1);

      const now = new Date();
      const updated = await tx
        .insert(estadosFormulario)
        .values({
          entidadId: params.entidadId,
          habilitado: params.habilitado,
          habilitadoPor: params.actor,
          habilitadoEn: now,
          sumaConjuntosRegex: params.sumaConjuntosRegex ?? null,
          notas: params.notas ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: estadosFormulario.entidadId,
          set: {
            habilitado: params.habilitado,
            habilitadoPor: params.actor,
            habilitadoEn: now,
            ...(params.sumaConjuntosRegex !== undefined
              ? { sumaConjuntosRegex: params.sumaConjuntosRegex }
              : {}),
            ...(params.notas !== undefined ? { notas: params.notas } : {}),
            updatedAt: now,
          },
        })
        .returning();

      await tx.insert(auditoriaModificaciones).values({
        tabla: 'estados_formulario',
        registroId: String(params.entidadId),
        accion: params.habilitado
          ? 'HABILITAR_FORMULARIO_ENTIDAD'
          : 'DESHABILITAR_FORMULARIO_ENTIDAD',
        actor: params.actor,
        valorAnterior: prev[0] ?? null,
        valorNuevo: updated[0],
        ipOrigen: params.ipOrigen ?? null,
      });

      return updated[0];
    });
  } catch (error) {
    console.error('Database update failed in toggleEntidadFormulario:', error);
    throw new Error('Error al actualizar el estado del formulario.', {
      cause: error,
    });
  }
}

export async function rehabilitarEntidadParaNuevoCiclo(params: {
  entidadId: number;
  actor: string;
  notas?: string;
  ipOrigen?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      const [estadoActual] = await tx
        .select()
        .from(estadosFormulario)
        .where(eq(estadosFormulario.entidadId, params.entidadId))
        .limit(1);

      await tx
        .update(unidadesMedicas)
        .set({
          estadoCaptura: 'pendiente',
          bloqueada: false,
          updatedAt: now,
        })
        .where(eq(unidadesMedicas.entidadId, params.entidadId));

      const updatedEstado = await tx
        .insert(estadosFormulario)
        .values({
          entidadId: params.entidadId,
          habilitado: true,
          habilitadoPor: params.actor,
          habilitadoEn: now,
          notas: params.notas || 'Rehabilitación administrativa de captura',
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: estadosFormulario.entidadId,
          set: {
            habilitado: true,
            habilitadoPor: params.actor,
            habilitadoEn: now,
            notas: params.notas || 'Rehabilitación administrativa de captura',
            updatedAt: now,
          },
        })
        .returning();

      await tx.insert(auditoriaModificaciones).values({
        tabla: 'unidades_medicas',
        registroId: `entidad:${params.entidadId}`,
        accion: 'REHABILITAR_FORMULARIO_ENTIDAD',
        actor: params.actor,
        valorAnterior: estadoActual ?? null,
        valorNuevo: updatedEstado[0],
        ipOrigen: params.ipOrigen ?? null,
      });

      return updatedEstado[0];
    });
  } catch (error) {
    console.error(
      'Database update failed in rehabilitarEntidadParaNuevoCiclo:',
      error
    );
    throw new Error('Error al rehabilitar formularios de la entidad.', {
      cause: error,
    });
  }
}

export async function importUnidadesCatalogo(
  rows: CatalogCluesRow[],
  actor: string,
  ipOrigen?: string
) {
  try {
    return await db.transaction(async (tx) => {
      const entidadesList = await tx.select().from(entidadesFederativas);
      const byClaveEntidad = new Map(
        entidadesList.map((e) => [e.claveEntidad.padStart(2, '0'), e])
      );
      const byInegi = new Map(
        entidadesList.map((e) => [e.claveInegiEstado.toUpperCase(), e])
      );
      const byNombre = new Map(
        entidadesList.map((e) => [e.nombre.toUpperCase(), e])
      );

      let insertadas = 0;
      let actualizadas = 0;
      const omitidas: string[] = [];

      for (const row of rows) {
        const clues = row.clues.trim().toUpperCase();
        if (!clues || !row.nombreUnidad.trim()) {
          omitidas.push(row.clues || 'FILA_VACIA');
          continue;
        }

        const clavePad = row.claveEntidad.trim().padStart(2, '0');
        const entidad =
          byClaveEntidad.get(clavePad) ||
          byInegi.get(row.claveInegiEstado.trim().toUpperCase()) ||
          byNombre.get(row.entidad.trim().toUpperCase());

        if (!entidad) {
          omitidas.push(clues);
          continue;
        }

        const existing = await tx
          .select({ id: unidadesMedicas.id })
          .from(unidadesMedicas)
          .where(eq(unidadesMedicas.clues, clues))
          .limit(1);

        let unidadId: number;
        if (existing[0]) {
          unidadId = existing[0].id;
          await tx
            .update(unidadesMedicas)
            .set({
              entidadId: entidad.id,
              claveMunicipio: row.claveMunicipio.trim() || '000',
              municipio: row.municipio.trim() || 'SIN ESPECIFICAR',
              nombreUnidad: row.nombreUnidad.trim(),
              updatedAt: new Date(),
            })
            .where(eq(unidadesMedicas.id, unidadId));
          actualizadas += 1;
        } else {
          const [inserted] = await tx
            .insert(unidadesMedicas)
            .values({
              clues,
              entidadId: entidad.id,
              claveMunicipio: row.claveMunicipio.trim() || '000',
              municipio: row.municipio.trim() || 'SIN ESPECIFICAR',
              nombreUnidad: row.nombreUnidad.trim(),
              estadoCaptura: 'pendiente',
              bloqueada: false,
            })
            .returning({ id: unidadesMedicas.id });
          unidadId = inserted.id;
          insertadas += 1;
        }

        await tx
          .insert(identificacionUnidades)
          .values({
            unidadId,
            claveInstitucion: row.claveInstitucion.trim() || 'IB',
            claveInegiEstado:
              row.claveInegiEstado.trim() || entidad.claveInegiEstado,
            nombreTipologia: row.nombreTipologia.trim() || 'NO ESPECIFICADO',
            nombreTipoEstablecimiento:
              row.nombreTipoEstablecimiento.trim() || 'ESTABLECIMIENTO DE SALUD',
            sumaConjuntos: row.sumaConjuntos.trim(),
          })
          .onConflictDoUpdate({
            target: identificacionUnidades.unidadId,
            set: {
              claveInstitucion: row.claveInstitucion.trim() || 'IB',
              claveInegiEstado:
                row.claveInegiEstado.trim() || entidad.claveInegiEstado,
              nombreTipologia: row.nombreTipologia.trim() || 'NO ESPECIFICADO',
              nombreTipoEstablecimiento:
                row.nombreTipoEstablecimiento.trim() ||
                'ESTABLECIMIENTO DE SALUD',
              sumaConjuntos: row.sumaConjuntos.trim(),
              updatedAt: new Date(),
            },
          });

        await tx
          .insert(direccionesUnidades)
          .values({
            unidadId,
            numeroExterior: row.numeroExterior.trim(),
            tipoVialidad: row.tipoVialidad.trim(),
            vialidad: row.vialidad.trim(),
            tipoAsentamiento: row.tipoAsentamiento.trim(),
            asentamiento: row.asentamiento.trim(),
            claveMunicipio: row.claveMunicipio.trim() || '000',
            municipio: row.municipio.trim() || 'SIN ESPECIFICAR',
            claveEntidad: entidad.claveEntidad,
            entidad: entidad.nombre,
            codigoPostal: row.codigoPostal.trim(),
            pais: row.pais.trim() || 'México',
            telefono: row.telefono.trim() || '8002981150',
            sitioWeb: row.sitioWeb.trim() || 'https://imssbienestar.gob.mx/',
          })
          .onConflictDoUpdate({
            target: direccionesUnidades.unidadId,
            set: {
              numeroExterior: row.numeroExterior.trim(),
              tipoVialidad: row.tipoVialidad.trim(),
              vialidad: row.vialidad.trim(),
              tipoAsentamiento: row.tipoAsentamiento.trim(),
              asentamiento: row.asentamiento.trim(),
              claveMunicipio: row.claveMunicipio.trim() || '000',
              municipio: row.municipio.trim() || 'SIN ESPECIFICAR',
              claveEntidad: entidad.claveEntidad,
              entidad: entidad.nombre,
              codigoPostal: row.codigoPostal.trim(),
              pais: row.pais.trim() || 'México',
              telefono: row.telefono.trim() || '8002981150',
              sitioWeb: row.sitioWeb.trim() || 'https://imssbienestar.gob.mx/',
              updatedAt: new Date(),
            },
          });

        if (
          row.latitud !== null &&
          row.longitud !== null &&
          !Number.isNaN(row.latitud) &&
          !Number.isNaN(row.longitud)
        ) {
          await tx
            .insert(coordenadasOriginales)
            .values({
              unidadId,
              latitud: row.latitud,
              longitud: row.longitud,
              fuente: 'catalogo_oficial',
            })
            .onConflictDoNothing();
        }
      }

      await tx.insert(auditoriaModificaciones).values({
        tabla: 'unidades_medicas',
        registroId: 'importacion_masiva',
        accion: 'IMPORTAR_CATALOGO_CLUES',
        actor,
        valorNuevo: { insertadas, actualizadas, omitidas: omitidas.length },
        ipOrigen: ipOrigen ?? null,
      });

      return { insertadas, actualizadas, omitidas };
    });
  } catch (error) {
    console.error('Database transaction failed in importUnidadesCatalogo:', error);
    throw new Error('Error al importar el catálogo oficial de CLUES.', {
      cause: error,
    });
  }
}

// ---------- ADMINISTRADORES ----------

export async function getAdminAccount(identificador = 'admin_principal') {
  try {
    const rows = await db
      .select()
      .from(administradores)
      .where(eq(administradores.identificador, identificador))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getAdminAccount:', error);
    throw new Error('Error al consultar la cuenta administrativa.', {
      cause: error,
    });
  }
}

export async function countAdminAccounts(): Promise<number> {
  try {
    const rows = await db.select({ total: count() }).from(administradores);
    return Number(rows[0]?.total ?? 0);
  } catch (error) {
    console.error('Database query failed in countAdminAccounts:', error);
    throw new Error('Error al verificar configuración administrativa.', {
      cause: error,
    });
  }
}

export async function createInitialAdmin(
  passwordHash: string,
  identificador = 'admin_principal'
) {
  try {
    const existingCount = await countAdminAccounts();
    if (existingCount > 0) {
      return null;
    }
    const [created] = await db
      .insert(administradores)
      .values({
        identificador,
        passwordHash,
        intentosFallidos: 0,
      })
      .onConflictDoNothing()
      .returning();

    if (!created) return null;

    await db.insert(auditoriaModificaciones).values({
      tabla: 'administradores',
      registroId: identificador,
      accion: 'CONFIGURAR_CLAVE_INICIAL',
      actor: identificador,
      valorNuevo: { configurado: true },
    });

    return created;
  } catch (error) {
    console.error('Database insert failed in createInitialAdmin:', error);
    throw new Error('Error al guardar la contraseña inicial.', {
      cause: error,
    });
  }
}

export async function recordAdminLoginOutcome(
  identificador: string,
  success: boolean
) {
  try {
    const current = await getAdminAccount(identificador);
    if (!current) return;

    if (success) {
      await db
        .update(administradores)
        .set({
          intentosFallidos: 0,
          bloqueadoHasta: null,
          ultimoAcceso: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(administradores.id, current.id));
    } else {
      const nextAttempts = current.intentosFallidos + 1;
      const lockedUntil =
        nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await db
        .update(administradores)
        .set({
          intentosFallidos: nextAttempts,
          bloqueadoHasta: lockedUntil,
          updatedAt: new Date(),
        })
        .where(eq(administradores.id, current.id));
    }
  } catch (error) {
    console.error('Database update failed in recordAdminLoginOutcome:', error);
  }
}

export async function updateAdminPasswordHash(
  identificador: string,
  newHash: string,
  ipOrigen?: string
) {
  try {
    const now = new Date();
    const updated = await db
      .insert(administradores)
      .values({
        identificador,
        passwordHash: newHash,
        intentosFallidos: 0,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: administradores.identificador,
        set: {
          passwordHash: newHash,
          intentosFallidos: 0,
          bloqueadoHasta: null,
          updatedAt: now,
        },
      })
      .returning();

    await db.insert(auditoriaModificaciones).values({
      tabla: 'administradores',
      registroId: identificador,
      accion: 'CAMBIAR_CONTRASENA_ADMIN',
      actor: identificador,
      valorNuevo: { actualizadaEn: now.toISOString() },
      ipOrigen: ipOrigen ?? null,
    });

    return updated[0];
  } catch (error) {
    console.error('Database update failed in updateAdminPasswordHash:', error);
    throw new Error('Error al actualizar la contraseña administrativa.', {
      cause: error,
    });
  }
}

export async function getAuditoriaReciente(limit = 30) {
  try {
    return await db
      .select()
      .from(auditoriaModificaciones)
      .orderBy(desc(auditoriaModificaciones.createdAt))
      .limit(Math.min(limit, 100));
  } catch (error) {
    console.error('Database query failed in getAuditoriaReciente:', error);
    throw new Error('Error al consultar la bitácora de auditoría.', {
      cause: error,
    });
  }
}

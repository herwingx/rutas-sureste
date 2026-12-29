/**
 * @fileoverview Capa de acceso, persistencia atómica y sincronización en tiempo real con Supabase
 * para el catálogo de tiendas (`data/tiendas.json`), perfiles de ingenieros (`data/ingenieros.json`)
 * y bitácoras semanales (`data/bitacoras-semanales.json`).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  DATA_DIR,
  DB_FILE,
  BUNDLED_DB_FILE,
  INGENIEROS_FILE,
  BUNDLED_INGENIEROS_FILE,
  BITACORAS_FILE,
  BUNDLED_BITACORAS_FILE,
  AGENDAS_FILE,
  BUNDLED_AGENDAS_FILE,
  BACKUP_DIR,
  supabaseServer,
} from './config.js';

const MAX_BACKUPS = 40;

export function parseCoords(str) {
  const [lat, lng] = String(str).split(',').map(Number);
  return { lat, lng };
}

export function formatCoords(lat, lng) {
  return `${Number(lat).toFixed(7)},${Number(lng).toFixed(7)}`;
}

export function ordenar(tiendas) {
  const resguardo = tiendas.filter((t) => t.nombre.includes('RESGUARDO'));
  const cedis = tiendas.filter(
    (t) => t.nombre.includes('CEDIS') && !t.nombre.includes('RESGUARDO')
  );
  const resto = tiendas.filter(
    (t) => !t.nombre.includes('RESGUARDO') && !t.nombre.includes('CEDIS')
  );
  resto.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return [...resguardo, ...cedis, ...resto];
}

export function cargar() {
  if (fs.existsSync(DB_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch {}
  }
  if (fs.existsSync(BUNDLED_DB_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BUNDLED_DB_FILE, 'utf8'));
    } catch {}
  }
  return [];
}

function respaldar() {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, `tiendas-${stamp}.json`));
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('tiendas-'))
      .sort();
    files
      .slice(0, Math.max(0, files.length - MAX_BACKUPS))
      .forEach((f) => {
        try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch {}
      });
  } catch (err) {
    console.warn('[Respaldar] Aviso filesystem:', err.message);
  }
}

export function guardar(tiendas, { backup = true } = {}) {
  const ordenadas = ordenar(tiendas);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (backup) respaldar();
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(ordenadas, null, 4));
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.warn('[Guardar Tiendas] Aviso filesystem:', err.message);
  }
  return ordenadas;
}

export function normalizarNombre(nombre) {
  return String(nombre || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

// ============================================================================
// PERFILES DE INGENIEROS
// ============================================================================

export function cargarIngenieros() {
  if (fs.existsSync(INGENIEROS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(INGENIEROS_FILE, 'utf8'));
    } catch {}
  }
  if (fs.existsSync(BUNDLED_INGENIEROS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BUNDLED_INGENIEROS_FILE, 'utf8'));
    } catch {}
  }
  return [];
}

export function guardarIngenieros(ingenieros) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = INGENIEROS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(ingenieros, null, 2));
    fs.renameSync(tmp, INGENIEROS_FILE);
  } catch (err) {
    console.warn('[Guardar Ingenieros] Aviso filesystem:', err.message);
  }
  return ingenieros;
}

// ============================================================================
// BITÁCORAS SEMANALES GUARDADAS
// ============================================================================

export function cargarBitacoras() {
  if (fs.existsSync(BITACORAS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BITACORAS_FILE, 'utf8'));
    } catch {}
  }
  if (fs.existsSync(BUNDLED_BITACORAS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BUNDLED_BITACORAS_FILE, 'utf8'));
    } catch {}
  }
  return [];
}

export function guardarBitacoras(bitacoras) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = BITACORAS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(bitacoras, null, 2));
    fs.renameSync(tmp, BITACORAS_FILE);
  } catch (err) {
    console.warn('[Guardar Bitácoras] Aviso filesystem:', err.message);
  }
  return bitacoras;
}

// ============================================================================
// AGENDAS SEMANALES GUARDADAS
// ============================================================================

export function cargarAgendas() {
  if (fs.existsSync(AGENDAS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(AGENDAS_FILE, 'utf8'));
    } catch {}
  }
  if (fs.existsSync(BUNDLED_AGENDAS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BUNDLED_AGENDAS_FILE, 'utf8'));
    } catch {}
  }
  return [];
}

export function guardarAgendas(agendas) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = AGENDAS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(agendas, null, 2));
    fs.renameSync(tmp, AGENDAS_FILE);
  } catch (err) {
    console.warn('[Guardar Agendas] Aviso filesystem:', err.message);
  }
  return agendas;
}

// ============================================================================
// SINCRONIZACIÓN CON SUPABASE (@supabase/supabase-js)
// ============================================================================

export function supabaseActivo() {
  return Boolean(supabaseServer);
}

export async function syncTiendaUpsert(tienda, nombreOriginal = null) {
  if (!supabaseServer) return null;
  try {
    const { lat, lng } = parseCoords(tienda.coords || '');
    const payload = {
      eco: tienda.eco || '0',
      ceco: tienda.ceco || '0',
      nombre: tienda.nombre,
      coords: tienda.coords || '',
      coords_anteriores: tienda.coordsAnteriores || tienda.coords_anteriores || null,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      estado: tienda.estado || 'Chiapas',
      region: tienda.region || 'SURESTE',
      empresa: tienda.empresa || 'SURESTE',
      zona: tienda.zona || '',
      ingeniero: tienda.ingeniero || '',
      verificada: Boolean(tienda.verificada),
      fecha_verificacion: tienda.fechaVerificacion || tienda.fecha_verificacion || null,
    };

    if (nombreOriginal && nombreOriginal !== tienda.nombre) {
      const { error } = await supabaseServer
        .from('tiendas')
        .update(payload)
        .eq('nombre', nombreOriginal);
      if (error) {
        console.error('[Supabase Sync] Error en syncTiendaUpsert (update):', error.message);
        return null;
      }
    } else {
      const { error } = await supabaseServer
        .from('tiendas')
        .upsert(payload, { onConflict: 'nombre' });
      if (error) {
        console.error('[Supabase Sync] Error en syncTiendaUpsert (upsert):', error.message);
        return null;
      }
    }
    return payload;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncTiendaUpsert:', err.message);
    return null;
  }
}

export async function syncTiendaDelete(nombre) {
  if (!supabaseServer) return null;
  try {
    const { error } = await supabaseServer.from('tiendas').delete().eq('nombre', nombre);
    if (error) {
      console.error('[Supabase Sync] Error en syncTiendaDelete:', error.message);
      return null;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncTiendaDelete:', err.message);
    return null;
  }
}

export async function syncIngenieroUpsert(ing) {
  if (!supabaseServer) return;
  try {
    const payload = {
      nombre: ing.nombre,
      puesto: ing.puesto || 'INGENIERO DE SOPORTE TECNICO',
      no_empleado: ing.no_empleado || '',
      tarjeta_gasolina: ing.tarjeta_gasolina || '',
      automovil: ing.automovil || '',
      placas: ing.placas || '',
      serie: ing.serie || '',
      ceco: ing.ceco || '',
      region: ing.region || 'TUXTLA',
      rendimiento: Number(ing.rendimiento || 12.5),
      costo_litro: Number(ing.costo_litro || 23.99),
      base_nombre: ing.base_nombre || 'RESGUARDO TUXTLA',
      domicilio_direccion: ing.domicilio_direccion || '',
      domicilio_link: ing.domicilio_link || '',
      km_inicial_ultimo: Number(ing.km_inicial_ultimo || 0),
      ...(ing.email ? { email: ing.email } : {}),
      ...(ing.auth_id ? { auth_id: ing.auth_id } : {}),
      ...(ing.rol ? { rol: ing.rol } : {}),
      ...(ing.telegram_id !== undefined ? { telegram_id: ing.telegram_id } : {}),
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabaseServer
      .from('ingenieros')
      .upsert(payload, { onConflict: 'nombre' });
    if (error) {
      console.error('[Supabase Sync] Error en syncIngenieroUpsert:', error.message);
    }
  } catch (err) {
    console.error('[Supabase Sync] Error en syncIngenieroUpsert:', err.message);
  }
}

export async function syncHistorialUpsert(item) {
  if (!supabaseServer) return null;
  try {
    // Evitar duplicados si se guarda el mismo día (fecha + ingeniero + tipo) desde otro dispositivo
    let uuidUsar = item.id;
    if (item.fecha && item.ingeniero) {
      const { data: existente } = await supabaseServer
        .from('rutas_historial')
        .select('uuid')
        .eq('fecha', item.fecha)
        .eq('ingeniero', item.ingeniero)
        .eq('tipo', item.tipo || 'comprobacion')
        .maybeSingle();
      if (existente?.uuid) {
        uuidUsar = existente.uuid;
      }
    }

    const payload = {
      uuid: uuidUsar,
      fecha: item.fecha,
      nombre: item.nombre || '',
      tipo: item.tipo || 'comprobacion',
      paradas: item.paradas || [],
      tramos: item.tramos || [],
      base_inicio: Boolean(item.baseInicio),
      base_fin: Boolean(item.baseFin),
      total_km: Number(item.totalKm || 0),
      costo: Number(item.costo || 0),
      litros: Number(item.litros || 0),
      duracion_segundos: Number(item.segundos || 0),
      ingeniero: item.ingeniero || '',
    };
    const { error } = await supabaseServer
      .from('rutas_historial')
      .upsert(payload, { onConflict: 'uuid' });
    if (error) {
      console.error('[Supabase Sync] Error en syncHistorialUpsert:', error.message);
      return null;
    }
    return { ...payload, id: uuidUsar };
  } catch (err) {
    console.error('[Supabase Sync] Error en syncHistorialUpsert:', err.message);
    return null;
  }
}

export async function syncHistorialDelete(uuid) {
  if (!supabaseServer) return null;
  try {
    const { error } = await supabaseServer.from('rutas_historial').delete().eq('uuid', uuid);
    if (error) {
      console.error('[Supabase Sync] Error en syncHistorialDelete:', error.message);
      return null;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncHistorialDelete:', err.message);
    return null;
  }
}

export async function syncBitacoraUpsert(b) {
  if (!supabaseServer) return null;
  try {
    const payload = {
      ingeniero: b.ingeniero,
      semana: Number(b.semana),
      anio: Number(b.anio) || new Date().getFullYear(),
      tipo: b.tipo || 'ambas',
      km_inicial: Number(b.km_inicial || 0),
      rendimiento: Number(b.rendimiento || 12.5),
      costo_litro: Number(b.costo_litro || 23.99),
      dispersion: Number(b.dispersion || 0),
      complementos: Number(b.complementos || 0),
      observaciones_anticipo: b.observaciones_anticipo || '',
      observaciones_comprobacion: b.observaciones_comprobacion || '',
      dias_anticipo: b.dias_anticipo || [],
      dias_comprobacion: b.dias_comprobacion || [],
      puntos_nuevos: b.puntos_nuevos || [],
      total_km: Number(b.total_km || 0),
      total_importe: Number(b.total_importe || 0),
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabaseServer
      .from('bitacoras_semanales')
      .upsert(payload, { onConflict: 'ingeniero,anio,semana' });
    if (error) {
      console.error('[Supabase Sync] Error en syncBitacoraUpsert:', error.message);
      return null;
    }
    return payload;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncBitacoraUpsert:', err.message);
    return null;
  }
}

export async function syncBitacoraDelete(ingeniero, semana, anio) {
  if (!supabaseServer) return null;
  try {
    const { error } = await supabaseServer
      .from('bitacoras_semanales')
      .delete()
      .eq('ingeniero', ingeniero)
      .eq('semana', semana)
      .eq('anio', anio);
    if (error) {
      console.error('[Supabase Sync] Error en syncBitacoraDelete:', error.message);
      return null;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncBitacoraDelete:', err.message);
    return null;
  }
}

/**
 * Convierte el arreglo de días de una agenda semanal en filas normalizadas para
 * `rutas_sureste.agenda_actividades` y calcula los contadores de cumplimiento.
 */
export function aplanarDiasAActividades(agenda) {
  const agendaId = agenda.id || `${agenda.ingeniero}-${agenda.anio}-W${agenda.semana}`;
  const regionSopDefault = String(agenda.region_soporte || 'TUXTLA').trim().toUpperCase();
  const dias = Array.isArray(agenda.dias) ? agenda.dias : [];
  const rows = [];
  let totalVisitas = 0;
  let totalKm = 0;
  let totalCompletas = 0;
  let totalIncompletas = 0;
  let totalNoRealizadas = 0;
  let totalPendientes = 0;

  const contarStatus = (st) => {
    if (st === 'completo') totalCompletas++;
    else if (st === 'incompleto') totalIncompletas++;
    else if (st === 'no_realizado') totalNoRealizadas++;
    else totalPendientes++;
  };

  const mapear = (it, dia, seccion, orden) => {
    const rawKm = it.km;
    const numKm = rawKm !== '' && rawKm !== null && rawKm !== undefined && Number.isFinite(Number(rawKm))
      ? Math.round(Number(rawKm) * 10) / 10
      : null;
    const kmTexto = numKm === null ? (rawKm ? String(rawKm).trim() : null) : null;
    const statusVal = ['pendiente', 'completo', 'incompleto', 'no_realizado'].includes(it.status)
      ? it.status
      : 'pendiente';

    if (seccion !== 'admin_sabado') {
      totalVisitas++;
      if (numKm !== null) totalKm += numKm;
    }
    contarStatus(statusVal);

    const listaAct = Array.isArray(it.actividades)
      ? it.actividades.map((a) => String(a || '').trim().toUpperCase()).filter((a) => a && a !== '-')
      : String(it.actividad || '')
          .split(/\s*\+\s*/)
          .map((a) => a.trim().toUpperCase())
          .filter((a) => a && a !== '-');
    const actividadesUnicas = Array.from(new Set(listaAct));
    const actividadResumen =
      actividadesUnicas.length > 0
        ? actividadesUnicas.join(' + ')
        : String(it.actividad || 'OTRA').trim().toUpperCase();

    rows.push({
      id: it.id || `${agendaId}_${dia.fecha}_${seccion}_${orden}`,
      agenda_id: agendaId,
      ingeniero: agenda.ingeniero,
      anio: Number(agenda.anio),
      semana: Number(agenda.semana),
      fecha: dia.fecha,
      dia_semana: Number(dia.diaSemana || dia.dia_semana || 1),
      seccion,
      orden,
      region_sop: String(it.regionSop || it.region_sop || regionSopDefault).trim().toUpperCase(),
      region_ope: String(it.regionOpe || it.region_ope || regionSopDefault).trim().toUpperCase(),
      eco: String(it.eco ?? '-').trim() || '-',
      tienda: String(it.tienda || '').trim().toUpperCase(),
      km: numKm,
      km_texto: kmTexto,
      actividad: actividadResumen,
      actividades: actividadesUnicas,
      detalle: String(it.detalle || '').trim(),
      status: statusVal,
      comentarios: String(it.comentarios || '').trim(),
      origen_bitacora: Boolean(it.origenBitacora || it.origen_bitacora),
      updated_at: new Date().toISOString(),
    });
  };

  for (const dia of dias) {
    if (!dia?.fecha) continue;
    (dia.programadas || []).forEach((it, idx) => mapear(it, dia, 'programada', idx));
    (dia.adicionales || []).forEach((it, idx) => mapear(it, dia, 'adicional', idx));
    (dia.adminSabado || []).forEach((it, idx) => mapear(it, dia, 'admin_sabado', idx));
  }

  return {
    rows,
    stats: {
      total_visitas: totalVisitas,
      total_km: Math.round(totalKm * 10) / 10,
      total_completas: totalCompletas,
      total_incompletas: totalIncompletas,
      total_no_realizadas: totalNoRealizadas,
      total_pendientes: totalPendientes,
    },
  };
}

export async function syncAgendaUpsert(a) {
  if (!supabaseServer) return null;
  try {
    const agendaId = a.id || `${a.ingeniero}-${a.anio}-W${a.semana}`;
    const { rows, stats } = aplanarDiasAActividades({ ...a, id: agendaId });
    const payload = {
      id: agendaId,
      ingeniero: a.ingeniero,
      region_soporte: String(a.region_soporte || 'TUXTLA').trim().toUpperCase(),
      anio: Number(a.anio),
      semana: Number(a.semana),
      fuente: a.fuente || 'combinado',
      incluir_domingo: Boolean(a.incluir_domingo),
      incluir_admin_sabado: a.incluir_admin_sabado !== false,
      ...(typeof a.edicion_habilitada === 'boolean'
        ? { edicion_habilitada: a.edicion_habilitada }
        : {}),
      dias: Array.isArray(a.dias) ? a.dias : [],
      ...stats,
      updated_at: new Date().toISOString(),
    };
    const { error: errHead } = await supabaseServer
      .from('agendas_semanales')
      .upsert(payload, { onConflict: 'ingeniero,anio,semana' });
    if (errHead) {
      console.error('[Supabase Sync] Error en syncAgendaUpsert (cabecera):', errHead.message);
      return null;
    }

    // Reemplazo limpio de filas normalizadas en agenda_actividades
    const { error: errDel } = await supabaseServer
      .from('agenda_actividades')
      .delete()
      .eq('agenda_id', agendaId);
    if (errDel) {
      console.error('[Supabase Sync] Error limpiando agenda_actividades:', errDel.message);
    } else if (rows.length > 0) {
      const { error: errIns } = await supabaseServer
        .from('agenda_actividades')
        .insert(rows);
      if (errIns) {
        console.error('[Supabase Sync] Error insertando agenda_actividades:', errIns.message);
      }
    }

    return { ...payload, actividades: rows };
  } catch (err) {
    console.error('[Supabase Sync] Error en syncAgendaUpsert:', err.message);
    return null;
  }
}

export async function syncAgendaActividadPatch(id, patch) {
  if (!supabaseServer || !id) return null;
  try {
    const allowed = {};
    if (patch.status && ['pendiente', 'completo', 'incompleto', 'no_realizado'].includes(patch.status)) {
      allowed.status = patch.status;
    }
    if (Array.isArray(patch.actividades)) {
      const limpias = Array.from(
        new Set(patch.actividades.map((a) => String(a || '').trim().toUpperCase()).filter((a) => a && a !== '-'))
      );
      allowed.actividades = limpias;
      allowed.actividad = limpias.length > 0 ? limpias.join(' + ') : 'OTRA';
    } else if (patch.actividad !== undefined) {
      allowed.actividad = String(patch.actividad).trim().toUpperCase();
    }
    if (patch.detalle !== undefined) allowed.detalle = String(patch.detalle).trim();
    if (patch.comentarios !== undefined) allowed.comentarios = String(patch.comentarios).trim();
    if (patch.seccion && ['programada', 'adicional', 'admin_sabado'].includes(patch.seccion)) {
      allowed.seccion = patch.seccion;
    }
    if (patch.km !== undefined) {
      const n = Number(patch.km);
      allowed.km = Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
      allowed.km_texto = Number.isFinite(n) ? null : String(patch.km || '');
    }
    allowed.updated_at = new Date().toISOString();

    const { data, error } = await supabaseServer
      .from('agenda_actividades')
      .update(allowed)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) {
      console.error('[Supabase Sync] Error en syncAgendaActividadPatch:', error.message);
      return null;
    }

    // Recalcular contadores de cumplimiento en la cabecera si cambió el status
    if (data?.agenda_id && allowed.status) {
      const { data: rows } = await supabaseServer
        .from('agenda_actividades')
        .select('status')
        .eq('agenda_id', data.agenda_id);
      if (Array.isArray(rows)) {
        let total_completas = 0;
        let total_incompletas = 0;
        let total_no_realizadas = 0;
        let total_pendientes = 0;
        for (const r of rows) {
          if (r.status === 'completo') total_completas++;
          else if (r.status === 'incompleto') total_incompletas++;
          else if (r.status === 'no_realizado') total_no_realizadas++;
          else total_pendientes++;
        }
        await supabaseServer
          .from('agendas_semanales')
          .update({
            total_completas,
            total_incompletas,
            total_no_realizadas,
            total_pendientes,
            updated_at: allowed.updated_at,
          })
          .eq('id', data.agenda_id);
      }
    }

    return data;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncAgendaActividadPatch:', err.message);
    return null;
  }
}

export async function syncAgendaPermisoEdicion(agendaId, edicionHabilitada) {
  if (!supabaseServer || !agendaId) return null;
  try {
    const { data, error } = await supabaseServer
      .from('agendas_semanales')
      .update({
        edicion_habilitada: Boolean(edicionHabilitada),
        updated_at: new Date().toISOString(),
      })
      .eq('id', agendaId)
      .select('*')
      .maybeSingle();
    if (error) {
      console.error('[Supabase Sync] Error en syncAgendaPermisoEdicion:', error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncAgendaPermisoEdicion:', err.message);
    return null;
  }
}

export async function syncAgendaDelete(ingeniero, semana, anio) {
  if (!supabaseServer) return null;
  try {
    const { error } = await supabaseServer
      .from('agendas_semanales')
      .delete()
      .eq('ingeniero', ingeniero)
      .eq('semana', semana)
      .eq('anio', anio);
    if (error) {
      console.error('[Supabase Sync] Error en syncAgendaDelete:', error.message);
      return null;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Error en syncAgendaDelete:', err.message);
    return null;
  }
}


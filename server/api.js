/**
 * @fileoverview Enrutador REST de Rutas Sureste (`/api/*`).
 * Implementado sobre `IncomingMessage` y `ServerResponse` nativos de Node.js para que
 * pueda ejecutarse tanto dentro del servidor de desarrollo de Vite (`vite.config.js`)
 * como en el servidor HTTP autónomo de producción (`server/index.js`).
 */

import fs from 'node:fs';
import crypto from 'node:crypto';
import * as cfg from './config.js';
import * as db from './db.js';
import * as dist from './distancias.js';
import * as usage from './usage.js';
import { extraerCoordenadas } from './coords.js';

/** Columnas explícitas de `rutas_sureste.tiendas` (excluye `geom` PostGIS para reducir serialización y payload) */
const TIENDAS_SELECT_COLUMNS =
  'id,eco,ceco,nombre,coords,coords_anteriores,lat,lng,estado,region,empresa,zona,ingeniero,verificada,fecha_verificacion,created_at,updated_at,ingeniero_id,dia,ruta_codigo,dia_2,ruta_2_codigo,region_id,zona_id';

/**
 * Envía una respuesta JSON con encabezados anti-caché de navegador.
 * @param {import('node:http').ServerResponse} res
 * @param {number} status - Código de estado HTTP.
 * @param {unknown} data - Cuerpo serializable a JSON.
 */
function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

/**
 * Lee y parsea el cuerpo JSON de una petición entrante (con límite de seguridad de 2 MB).
 * @param {import('node:http').IncomingMessage} req
 * @returns {Promise<Record<string, any>>}
 */
function leerBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 2e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Lee el historial de rutas guardadas desde `data/historial-rutas.json`.
 * @returns {Array<Object>}
 */
function leerHistorial() {
  if (fs.existsSync(cfg.HISTORIAL_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(cfg.HISTORIAL_FILE, 'utf8'));
    } catch {}
  }
  if (fs.existsSync(cfg.BUNDLED_HISTORIAL_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(cfg.BUNDLED_HISTORIAL_FILE, 'utf8'));
    } catch {}
  }
  return [];
}

/**
 * Persiste el arreglo de rutas históricas en `data/historial-rutas.json`.
 * @param {Array<Object>} h
 */
function guardarHistorial(h) {
  try {
    fs.mkdirSync(cfg.DATA_DIR, { recursive: true });
    fs.writeFileSync(cfg.HISTORIAL_FILE, JSON.stringify(h, null, 2));
  } catch (err) {
    console.warn('[Guardar Historial] Aviso filesystem:', err.message);
  }
}

const punto = (p) => ({ lat: Number(p.lat), lng: Number(p.lng) });
const puntoValido = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));

/**
 * Construye un error con código de estado HTTP asociado.
 * @param {number} status
 * @param {string} message
 * @returns {Error & { status?: number }}
 */
function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

/**
 * Elimina cualquier clave sensible (*token*, *secret*) antes de serializar perfiles al cliente.
 */
function sanitizarIngeniero(row) {
  if (!row || typeof row !== 'object') return row;
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    if (/token|secret/i.test(k)) continue;
    clean[k] = v;
  }
  return clean;
}

const MEM_CACHE_TTL_MS = 30_000;
const memDataCache = {
  tiendas: { data: null, ts: 0 },
  ingenieros: { data: null, ts: 0 },
  historial: { data: null, ts: 0 },
};

function invalidarCacheCatalogo(tipo = 'all') {
  if (tipo === 'all' || tipo === 'tiendas') memDataCache.tiendas = { data: null, ts: 0 };
  if (tipo === 'all' || tipo === 'ingenieros') memDataCache.ingenieros = { data: null, ts: 0 };
  if (tipo === 'all' || tipo === 'historial') memDataCache.historial = { data: null, ts: 0 };
}

/** Determina si una fecha YYYY-MM-DD está en la ventana activa (últimos N días o futura, ej. Anticipo) */
function esFechaReciente(fecha, diasVentana = 21) {
  if (!fecha || typeof fecha !== 'string') return false;
  const ts = Date.parse(`${fecha}T12:00:00Z`);
  if (Number.isNaN(ts)) return false;
  const limiteMs = Date.now() - diasVentana * 86_400_000;
  return ts >= limiteMs;
}

/**
 * Compacta tramos históricos:
 * - Rutas recientes (<=21 días o futuras): conserva `polyline` (encodedPolyline compacto)
 *   para dibujar el mapa en 0 ms sin disparar `POST /api/ruta` extra.
 * - Rutas antiguas (>21 días): omite `polyline` para mantener payloads ligeros.
 */
function compactarTramosHistorial(tramos, incluirPolyline = false) {
  if (!Array.isArray(tramos)) return [];
  return tramos.map((t) => {
    if (!t || typeof t !== 'object') return t;
    const base = {
      km: t.km || 0,
      metros: t.metros || 0,
      segundos: t.segundos || 0,
      fuente: t.fuente || 'cache',
    };
    if (incluirPolyline && t.polyline) {
      base.polyline = t.polyline;
    }
    return base;
  });
}

/** Envuelve consultas Supabase con timeout rápido para evitar cuelgues en Serverless */
function conTimeout(promise, ms = 4500) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout ${ms}ms`)), ms)),
  ]);
}

/**
 * Tabla declarativa de endpoints REST del sistema.
 */
const rutas = {
  /** Devuelve configuración pública para el mapa y estado de la caché */
  'GET /api/config': () => ({
    mapsKey: cfg.API_KEY,
    kmPorLitro: cfg.KM_POR_LITRO,
    precioLitro: cfg.PRECIO_LITRO,
    supabase: db.supabaseActivo(),
    motor: dist.estadoMotor(),
  }),

  /**
   * Arranque unificado en 1 sola petición HTTP (reduce 4 cold-starts a 1 en Vercel Serverless).
   * Devuelve config, catálogo de tiendas, ingenieros sanitizados e historial en paralelo.
   */
  'GET /api/bootstrap': async () => {
    const config = rutas['GET /api/config']();
    const [tiendas, ingenieros, historial] = await Promise.all([
      rutas['GET /api/tiendas']().catch(() => []),
      rutas['GET /api/ingenieros']().catch(() => []),
      rutas['GET /api/historial']().catch(() => []),
    ]);
    return { config, tiendas, ingenieros, historial };
  },

  /** Devuelve el monitoreo mensual de llamadas a Google Maps APIs y caché */
  'GET /api/usage': async () => {
    return usage.getApiUsage();
  },

  /** Registra una llamada cliente (Dynamic Maps / Places Details / Places Autocomplete) */
  'POST /api/usage': async (body) => {
    if (body?.sku) {
      await usage.incrementApiUsage(String(body.sku), Number(body.delta) || 1);
    }
    return { ok: true };
  },

  /**
   * Buscador gratuito de respaldo (OpenStreetMap Nominatim) para hoteles, restaurantes
   * y negocios en México cuando Places API (New) no está habilitada en la llave de Google Cloud.
   */
  'POST /api/places-search': async (body) => {
    const q = String(body?.q || '').trim();
    if (q.length < 3) return [];
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    const params = new URLSearchParams({
      format: 'json',
      q,
      countrycodes: 'mx',
      limit: '6',
      addressdetails: '1',
    });
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const d = 0.8; // ~85 km bias box around current map center
      params.set('viewbox', `${lng - d},${lat + d},${lng + d},${lat - d}`);
    }
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: {
        'User-Agent': 'NetoOpsSureste/2.0 (rutas-sureste)',
        'Accept-Language': 'es-MX,es;q=0.9',
      },
    });
    if (!res.ok) return [];
    const rows = await res.json().catch(() => []);
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      placeId: `osm_${r.place_id}`,
      source: 'osm',
      name: (r.name || r.display_name?.split(',')[0] || q).trim(),
      address: r.display_name || '',
      lat: Number(r.lat),
      lng: Number(r.lon),
    }));
  },

  /** Devuelve el catálogo completo de tiendas (caché caliente 30s + Supabase central) */
  'GET /api/tiendas': async () => {
    if (memDataCache.tiendas.data && Date.now() - memDataCache.tiendas.ts < MEM_CACHE_TTL_MS) {
      return memDataCache.tiendas.data;
    }
    if (cfg.supabaseServer) {
      try {
        const { data: rows, error } = await conTimeout(
          cfg.supabaseServer.from('tiendas').select(TIENDAS_SELECT_COLUMNS).order('nombre', { ascending: true }),
          4500
        );
        if (!error && Array.isArray(rows) && rows.length > 0) {
          memDataCache.tiendas = { data: rows, ts: Date.now() };
          return rows;
        }
      } catch (err) {
        console.warn('[Supabase Tiendas] Consulta tabla central falló, usando fallback local:', err.message);
      }
    }
    return db.cargar() || [];
  },

  /** Devuelve la lista de perfiles de ingenieros sanitizados (caché caliente 30s + Supabase) */
  'GET /api/ingenieros': async () => {
    if (
      memDataCache.ingenieros.data &&
      Date.now() - memDataCache.ingenieros.ts < MEM_CACHE_TTL_MS
    ) {
      return memDataCache.ingenieros.data;
    }
    if (cfg.supabaseServer) {
      try {
        const { data: rows, error } = await conTimeout(
          cfg.supabaseServer.from('ingenieros').select('*').order('nombre', { ascending: true }),
          4500
        );
        if (!error && Array.isArray(rows) && rows.length > 0) {
          const clean = rows.map(sanitizarIngeniero);
          memDataCache.ingenieros = { data: clean, ts: Date.now() };
          return clean;
        }
      } catch (err) {
        console.warn('[Supabase Ingenieros] Consulta tabla central falló, usando fallback local:', err.message);
      }
    }
    return (db.cargarIngenieros() || []).map(sanitizarIngeniero);
  },

  /** Actualiza o crea un perfil de ingeniero y lo sincroniza con Supabase */
  'PATCH /api/ingenieros': async (body) => {
    invalidarCacheCatalogo('ingenieros');
    const nombre = db.normalizarNombre(body.nombre);
    if (!nombre) throw httpError(400, 'Se requiere el nombre del ingeniero');
    let lista = db.cargarIngenieros();
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('ingenieros')
          .select('*')
          .order('nombre', { ascending: true });
        if (Array.isArray(rows) && rows.length > 0) lista = rows;
      } catch {}
    }
    const idx = lista.findIndex((i) => db.normalizarNombre(i.nombre) === nombre);
    const prev = idx >= 0 ? lista[idx] : { nombre };
    const actualizado = {
      ...prev,
      nombre,
      puesto: String(body.puesto ?? prev.puesto ?? 'INGENIERO DE SOPORTE TECNICO')
        .trim()
        .toUpperCase(),
      no_empleado: String(body.no_empleado ?? prev.no_empleado ?? '').trim(),
      tarjeta_gasolina: String(body.tarjeta_gasolina ?? prev.tarjeta_gasolina ?? '').trim(),
      automovil: String(body.automovil ?? prev.automovil ?? '')
        .trim()
        .toUpperCase(),
      placas: String(body.placas ?? prev.placas ?? '')
        .trim()
        .toUpperCase(),
      serie: String(body.serie ?? prev.serie ?? '')
        .trim()
        .toUpperCase(),
      ceco: String(body.ceco ?? prev.ceco ?? '108266').trim(),
      region: String(body.region ?? prev.region ?? 'TUXTLA')
        .trim()
        .toUpperCase(),
      rendimiento: Number(body.rendimiento ?? prev.rendimiento ?? 12.5) || 12.5,
      costo_litro: Number(body.costo_litro ?? prev.costo_litro ?? 23.99) || 23.99,
      base_nombre: String(body.base_nombre ?? prev.base_nombre ?? 'RESGUARDO TUXTLA').trim(),
      domicilio_direccion: String(
        body.domicilio_direccion ?? prev.domicilio_direccion ?? ''
      ).trim(),
      domicilio_link: String(body.domicilio_link ?? prev.domicilio_link ?? '').trim(),
      km_inicial_ultimo: Number(body.km_inicial_ultimo ?? prev.km_inicial_ultimo ?? 0) || 0,
      ...(body.email ? { email: String(body.email).trim().toLowerCase() } : {}),
      ...(body.auth_id ? { auth_id: body.auth_id } : {}),
      ...(body.rol ? { rol: body.rol } : {}),
      ...(body.telegram_id !== undefined
        ? {
            telegram_id:
              String(body.telegram_id || '').trim() === ''
                ? null
                : Number(String(body.telegram_id).replace(/\D/g, '')) || null,
          }
        : {}),
    };

    if (idx >= 0) lista[idx] = actualizado;
    else lista.push(actualizado);

    const guardados = db.guardarIngenieros(lista.map(sanitizarIngeniero));
    await db.syncIngenieroUpsert(actualizado);
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('ingenieros')
          .select('*')
          .order('nombre', { ascending: true });
        if (Array.isArray(rows) && rows.length > 0) return rows.map(sanitizarIngeniero);
      } catch {}
    }
    return guardados.map(sanitizarIngeniero);
  },

  /** Registra una nueva tienda en el catálogo con respaldo previo y sync a Supabase */
  'POST /api/tiendas': async (body) => {
    invalidarCacheCatalogo('tiendas');
    const nombre = db.normalizarNombre(body.nombre);
    if (!nombre) throw httpError(400, 'Escribe el nombre de la tienda');
    const c = puntoValido(body) ? punto(body) : await extraerCoordenadas(body.texto || '');
    let tiendas = db.cargar();
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer.from('tiendas').select(TIENDAS_SELECT_COLUMNS);
        if (Array.isArray(rows) && rows.length > 0) tiendas = rows;
      } catch {}
    }
    if (tiendas.some((t) => t.nombre === nombre)) {
      throw httpError(409, `Ya existe "${nombre}"`);
    }
    const estado = String(body.estado || '').trim();
    const nueva = {
      eco: String(body.eco || '').trim() || '0',
      ceco: String(body.ceco || '').trim() || '0',
      nombre,
      coords: db.formatCoords(c.lat, c.lng),
      ...(estado ? { estado } : {}),
      ...(body.region ? { region: String(body.region).trim() } : {}),
      ...(body.empresa ? { empresa: String(body.empresa).trim() } : {}),
      ...(body.zona ? { zona: String(body.zona).trim() } : {}),
      ...(body.ingeniero ? { ingeniero: String(body.ingeniero).trim() } : {}),
      ...(body.verificada
        ? { verificada: true, fechaVerificacion: new Date().toISOString().slice(0, 10) }
        : {}),
    };
    db.guardar([...tiendas, nueva]);
    await db.syncTiendaUpsert(nueva);

    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('tiendas')
          .select(TIENDAS_SELECT_COLUMNS)
          .order('nombre', { ascending: true });
        if (Array.isArray(rows) && rows.length > 0) return rows;
      } catch {}
    }

    return db.cargar();
  },

  /** Actualiza coordenadas, nombre, estado o verificación de una tienda existente */
  'PATCH /api/tiendas': async (body) => {
    invalidarCacheCatalogo('tiendas');
    const original = db.normalizarNombre(body.nombreOriginal || body.nombre);
    let tiendas = db.cargar();
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer.from('tiendas').select(TIENDAS_SELECT_COLUMNS);
        if (Array.isArray(rows) && rows.length > 0) tiendas = rows;
      } catch {}
    }
    const idx = tiendas.findIndex((t) => t.nombre === original);
    if (idx === -1) throw httpError(404, `No se encontró "${original}"`);
    const actual = { ...tiendas[idx] };

    if (body.nombre) {
      const nuevo = db.normalizarNombre(body.nombre);
      if (nuevo !== original && tiendas.some((t, i) => i !== idx && t.nombre === nuevo)) {
        throw httpError(409, `Ya existe otra tienda llamada "${nuevo}"`);
      }
      actual.nombre = nuevo;
    }

    if (body.eco !== undefined) actual.eco = String(body.eco).trim();
    if (body.ceco !== undefined) actual.ceco = String(body.ceco).trim();
    if (body.region !== undefined) actual.region = String(body.region).trim();
    if (body.empresa !== undefined) actual.empresa = String(body.empresa).trim();
    if (body.zona !== undefined) actual.zona = String(body.zona).trim();
    if (body.ingeniero !== undefined) actual.ingeniero = String(body.ingeniero).trim();

    if (body.lat !== undefined || body.texto) {
      const prev = db.parseCoords(actual.coords);
      const c = puntoValido(body) ? punto(body) : await extraerCoordenadas(body.texto);
      const movio = Math.abs(prev.lat - c.lat) > 1e-5 || Math.abs(prev.lng - c.lng) > 1e-5;
      if (movio && !actual.coordsAnteriores) actual.coordsAnteriores = actual.coords;
      actual.coords = db.formatCoords(c.lat, c.lng);
      if (movio) dist.invalidarPunto(prev);
    }

    if (body.estado !== undefined) {
      const est = String(body.estado || '').trim();
      if (est) actual.estado = est;
      else delete actual.estado;
    }

    if (typeof body.verificada === 'boolean') {
      actual.verificada = body.verificada;
      if (body.verificada) {
        actual.fechaVerificacion = new Date().toISOString().slice(0, 10);
      } else {
        delete actual.fechaVerificacion;
      }
    }

    tiendas[idx] = actual;
    db.guardar(tiendas);
    await db.syncTiendaUpsert(actual, original !== actual.nombre ? original : null);

    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('tiendas')
          .select(TIENDAS_SELECT_COLUMNS)
          .order('nombre', { ascending: true });
        if (Array.isArray(rows) && rows.length > 0) return rows;
      } catch {}
    }

    return db.cargar();
  },

  /** Elimina una tienda del catálogo activo (conservando copia en `data/backups/`) */
  'DELETE /api/tiendas': async (body) => {
    invalidarCacheCatalogo('tiendas');
    const nombre = db.normalizarNombre(body.nombre);
    let tiendas = db.cargar();
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer.from('tiendas').select(TIENDAS_SELECT_COLUMNS);
        if (Array.isArray(rows) && rows.length > 0) tiendas = rows;
      } catch {}
    }
    const filtradas = tiendas.filter((t) => t.nombre !== nombre);
    if (filtradas.length === tiendas.length) throw httpError(404, `No se encontró "${nombre}"`);
    db.guardar(filtradas);
    await db.syncTiendaDelete(nombre);

    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('tiendas')
          .select(TIENDAS_SELECT_COLUMNS)
          .order('nombre', { ascending: true });
        if (Array.isArray(rows) && rows.length > 0) return rows;
      } catch {}
    }

    return db.cargar();
  },

  /** Calcula los tramos carreteros consecutivos de una ruta */
  'POST /api/ruta': async (body) => {
    if (!Array.isArray(body.puntos) || body.puntos.length < 2) {
      throw httpError(400, 'Se necesitan al menos 2 puntos');
    }
    const puntos = body.puntos.map((p, i) => {
      if (!puntoValido(p)) throw httpError(400, `Punto inválido en posición ${i + 1}`);
      return punto(p);
    });
    const tramos = await dist.calcularRuta(puntos);
    return { tramos, motor: dist.estadoMotor() };
  },

  /** Optimiza localmente el orden de visita de las paradas intermedias (Vecino más cercano + 2-Opt) */
  'POST /api/optimizar': async (body) => {
    const paradas = (body.paradas || []).map(punto);
    const origen = puntoValido(body.origen) ? punto(body.origen) : null;
    const destino = puntoValido(body.destino) ? punto(body.destino) : null;
    return dist.optimizar(origen, destino, paradas);
  },

  /** Extrae coordenadas desde texto libre o resuelve enlaces cortos de Google Maps */
  'POST /api/coords': async (body) => {
    if (!body.texto) throw httpError(400, 'Pega un enlace o coordenadas');
    return extraerCoordenadas(body.texto);
  },

  /** Devuelve el historial de rutas guardadas (caché caliente 30s + polylines en ventana activa 21d + límite 150) */
  'GET /api/historial': async (_body, url) => {
    const filtroIng = url?.searchParams?.get('ingeniero')?.trim() || '';
    const filtroLimit = Number(url?.searchParams?.get('limit') || 0);
    const aplicarFiltros = (lista) => {
      let out = Array.isArray(lista) ? lista : [];
      if (filtroIng) {
        out = out.filter((r) => !r.ingeniero || r.ingeniero === filtroIng);
      }
      if (filtroLimit > 0) {
        out = out.slice(0, filtroLimit);
      }
      return out;
    };

    if (memDataCache.historial.data && Date.now() - memDataCache.historial.ts < MEM_CACHE_TTL_MS) {
      return aplicarFiltros(memDataCache.historial.data);
    }
    if (cfg.supabaseServer) {
      try {
        const { data: rows, error } = await conTimeout(
          cfg.supabaseServer
            .from('rutas_historial')
            .select('*')
            .order('fecha', { ascending: false })
            .limit(150),
          10000
        );
        if (!error && Array.isArray(rows)) {
          const formatted = rows.map((r) => ({
            id: r.uuid || String(r.id),
            fecha: r.fecha,
            nombre: r.nombre || '',
            tipo: r.tipo || 'comprobacion',
            ingeniero: r.ingeniero || '',
            baseNombre: r.base_nombre || '',
            paradas: r.paradas || [],
            tramos: compactarTramosHistorial(r.tramos, esFechaReciente(r.fecha, 14)),
            baseInicio: r.base_inicio ?? true,
            baseFin: r.base_fin ?? true,
            totalKm: Number(r.total_km || 0),
            litros: Number(r.litros || 0),
            segundos: Number(r.duracion_segundos || 0),
            costo: Number(r.costo || 0),
            guardadoEn: r.created_at,
          }));
          memDataCache.historial = { data: formatted, ts: Date.now() };
          return aplicarFiltros(formatted);
        }
      } catch (err) {
        console.warn('[Supabase Historial] Error/timeout en consulta central, usando local:', err.message);
      }
    }
    return aplicarFiltros(leerHistorial());
  },

  /** Devuelve la lista de bitácoras semanales guardadas (Supabase central como fuente primaria) */
  'GET /api/bitacoras': async () => {
    if (cfg.supabaseServer) {
      try {
        const { data: rows, error } = await cfg.supabaseServer
          .from('bitacoras_semanales')
          .select('*')
          .order('anio', { ascending: false })
          .order('semana', { ascending: false });
        if (!error && Array.isArray(rows)) return rows;
      } catch (err) {
        console.warn('[Fallback Supabase Bitacoras Error]:', err.message);
      }
    }
    return db.cargarBitacoras() || [];
  },

  /** Guarda o actualiza una bitácora semanal (anticipo/comprobación) localmente y en Supabase */
  'POST /api/bitacoras': async (body) => {
    const ingeniero = String(body.ingeniero || '').trim();
    const semana = Number(body.semana);
    const anio = Number(body.anio) || new Date().getFullYear();
    if (!ingeniero || !semana) {
      throw httpError(400, 'Se requiere ingeniero y número de semana');
    }

    const bitacoras = db.cargarBitacoras();
    const item = {
      id: body.id || `${ingeniero}-${anio}-W${semana}`,
      ingeniero,
      semana,
      anio,
      tipo: body.tipo || 'ambas',
      km_inicial: Number(body.km_inicial || 0),
      rendimiento: Number(body.rendimiento || 12.5),
      costo_litro: Number(body.costo_litro || 23.99),
      dispersion: Number(body.dispersion || 0),
      complementos: Number(body.complementos || 0),
      observaciones_anticipo: String(body.observaciones_anticipo || '').trim(),
      observaciones_comprobacion: String(body.observaciones_comprobacion || '').trim(),
      dias_anticipo: body.dias_anticipo || [],
      dias_comprobacion: body.dias_comprobacion || [],
      puntos_nuevos: body.puntos_nuevos || [],
      total_km: Number(body.total_km || 0),
      total_importe: Number(body.total_importe || 0),
      actualizado_en: new Date().toISOString(),
    };

    const idx = bitacoras.findIndex(
      (b) => b.ingeniero === ingeniero && b.semana === semana && b.anio === anio
    );
    if (idx >= 0) bitacoras[idx] = item;
    else bitacoras.unshift(item);

    bitacoras.sort((a, b) => b.anio - a.anio || b.semana - a.semana);
    db.guardarBitacoras(bitacoras);
    await db.syncBitacoraUpsert(item);
    return item;
  },

  /** Elimina una bitácora semanal guardada */
  'DELETE /api/bitacoras': async (body) => {
    const ingeniero = String(body.ingeniero || '').trim();
    const semana = Number(body.semana);
    const anio = Number(body.anio) || new Date().getFullYear();
    const bitacoras = db
      .cargarBitacoras()
      .filter(
        (b) => !(b.ingeniero === ingeniero && b.semana === semana && b.anio === anio)
      );
    db.guardarBitacoras(bitacoras);
    await db.syncBitacoraDelete(ingeniero, semana, anio);
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('bitacoras_semanales')
          .select('*')
          .order('anio', { ascending: false })
          .order('semana', { ascending: false });
        if (Array.isArray(rows)) return rows;
      } catch {}
    }
    return bitacoras;
  },

  /**
   * Devuelve agendas semanales guardadas (filtrables por `?anio=&semana=&ingeniero=`)
   * o historial normalizado de actividades por tienda (`?eco=609`).
   * Combina la cabecera `agendas_semanales` con las filas normalizadas de `agenda_actividades`.
   */
  'GET /api/agendas': async (_body, url) => {
    const sp = url?.searchParams;
    const anio = sp?.get('anio') ? Number(sp.get('anio')) : null;
    const semana = sp?.get('semana') ? Number(sp.get('semana')) : null;
    const ingeniero = sp?.get('ingeniero')?.trim() || null;
    const eco = sp?.get('eco')?.trim() || null;

    if (cfg.supabaseServer) {
      try {
        // Consulta directa por tienda (historial de visitas de agenda por ECO)
        if (eco) {
          const { data: actRows, error: errEco } = await cfg.supabaseServer
            .from('agenda_actividades')
            .select('*')
            .eq('eco', eco)
            .order('fecha', { ascending: false })
            .limit(100);
          if (!errEco && Array.isArray(actRows)) return actRows;
        }

        let qHead = cfg.supabaseServer
          .from('agendas_semanales')
          .select('*')
          .order('anio', { ascending: false })
          .order('semana', { ascending: false });
        if (anio) qHead = qHead.eq('anio', anio);
        if (semana) qHead = qHead.eq('semana', semana);
        if (ingeniero) qHead = qHead.eq('ingeniero', ingeniero);

        let qAct = cfg.supabaseServer
          .from('agenda_actividades')
          .select('*')
          .order('fecha', { ascending: true })
          .order('orden', { ascending: true });
        if (anio) qAct = qAct.eq('anio', anio);
        if (semana) qAct = qAct.eq('semana', semana);
        if (ingeniero) qAct = qAct.eq('ingeniero', ingeniero);

        const [{ data: heads, error: errH }, { data: acts, error: errA }] = await Promise.all([
          qHead,
          qAct,
        ]);

        if (!errH && Array.isArray(heads)) {
          const porAgenda = new Map();
          if (!errA && Array.isArray(acts)) {
            for (const row of acts) {
              if (!porAgenda.has(row.agenda_id)) porAgenda.set(row.agenda_id, []);
              porAgenda.get(row.agenda_id).push(row);
            }
          }
          return heads.map((h) => ({
            ...h,
            actividades: porAgenda.get(h.id) || [],
          }));
        }
      } catch (err) {
        console.warn('[Fallback Supabase Agendas Error]:', err.message);
      }
    }

    let local = db.cargarAgendas() || [];
    if (anio) local = local.filter((a) => Number(a.anio) === anio);
    if (semana) local = local.filter((a) => Number(a.semana) === semana);
    if (ingeniero) local = local.filter((a) => a.ingeniero === ingeniero);
    return local;
  },

  /** Guarda o actualiza una agenda semanal localmente y en Supabase (cabecera + filas normalizadas) */
  'POST /api/agendas': async (body) => {
    const ingeniero = String(body.ingeniero || '').trim();
    const semana = Number(body.semana);
    const anio = Number(body.anio) || new Date().getFullYear();
    if (!ingeniero || !semana) {
      throw httpError(400, 'Se requiere ingeniero y número de semana');
    }

    const agendas = db.cargarAgendas();
    const agendaId = body.id || `${ingeniero}-${anio}-W${semana}`;
    const { rows, stats } = db.aplanarDiasAActividades({
      id: agendaId,
      ingeniero,
      region_soporte: body.region_soporte || 'TUXTLA',
      anio,
      semana,
      dias: Array.isArray(body.dias) ? body.dias : [],
    });

    const item = {
      id: agendaId,
      ingeniero,
      region_soporte: String(body.region_soporte || 'TUXTLA').trim().toUpperCase(),
      anio,
      semana,
      fuente: body.fuente || 'combinado',
      incluir_domingo: Boolean(body.incluir_domingo),
      incluir_admin_sabado: body.incluir_admin_sabado !== false,
      dias: Array.isArray(body.dias) ? body.dias : [],
      ...stats,
      actividades: rows,
      updated_at: new Date().toISOString(),
    };

    const idx = agendas.findIndex(
      (a) => a.ingeniero === ingeniero && a.semana === semana && a.anio === anio
    );
    if (idx >= 0) agendas[idx] = item;
    else agendas.unshift(item);

    agendas.sort((a, b) => b.anio - a.anio || b.semana - a.semana);
    db.guardarAgendas(agendas);
    await db.syncAgendaUpsert(item);
    return item;
  },

  /** Actualiza una sola actividad normalizada (ej. cambio rápido de semáforo en campo) */
  'PATCH /api/agendas/actividad': async (body) => {
    const id = String(body.id || '').trim();
    if (!id) throw httpError(400, 'Se requiere el id de la actividad');
    const updated = await db.syncAgendaActividadPatch(id, body);
    return { ok: true, actividad: updated };
  },

  /** Elimina una agenda semanal guardada */
  'DELETE /api/agendas': async (body) => {
    const ingeniero = String(body.ingeniero || '').trim();
    const semana = Number(body.semana);
    const anio = Number(body.anio) || new Date().getFullYear();
    const agendas = db
      .cargarAgendas()
      .filter(
        (a) => !(a.ingeniero === ingeniero && a.semana === semana && a.anio === anio)
      );
    db.guardarAgendas(agendas);
    await db.syncAgendaDelete(ingeniero, semana, anio);
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await cfg.supabaseServer
          .from('agendas_semanales')
          .select('*')
          .order('anio', { ascending: false })
          .order('semana', { ascending: false });
        if (Array.isArray(rows)) return rows;
      } catch {}
    }
    return agendas;
  },

  /** Guarda o actualiza una ruta en el historial ordenando por fecha descendente */
  'POST /api/historial': async (body) => {
    invalidarCacheCatalogo('historial');
    const h = leerHistorial();
    const item = {
      id: body.id || crypto.randomUUID(),
      fecha: body.fecha || new Date().toISOString().slice(0, 10),
      nombre: String(body.nombre || '').trim(),
      tipo: body.tipo || 'comprobacion',
      ingeniero: String(body.ingeniero || '').trim(),
      baseNombre: String(body.baseNombre || '').trim(),
      paradas: body.paradas || [],
      tramos: body.tramos || [],
      baseInicio: Boolean(body.baseInicio),
      baseFin: Boolean(body.baseFin),
      totalKm: Number(body.totalKm || 0),
      litros: Number(body.litros || 0),
      segundos: Number(body.segundos || 0),
      costo: Number(body.costo || 0),
      guardadoEn: new Date().toISOString(),
    };
    const synced = await db.syncHistorialUpsert(item);
    if (synced?.id) item.id = synced.id;
    const idx = h.findIndex((x) => x.id === item.id);
    if (idx >= 0) h[idx] = item;
    else h.unshift(item);
    h.sort((a, b) => b.fecha.localeCompare(a.fecha));
    guardarHistorial(h);
    return item;
  },

  /** Elimina un registro del historial de rutas */
  'DELETE /api/historial': async (body) => {
    invalidarCacheCatalogo('historial');
    const h = leerHistorial().filter((x) => x.id !== body.id);
    guardarHistorial(h);
    if (body.id) await db.syncHistorialDelete(body.id);
    return h;
  },

  /** Lista visitas de campo (check-ins reportados por el Bot Telegram/Slack) filtradas por fecha e ingeniero */
  'GET /api/visitas-campo': async (_body, url) => {
    if (!cfg.supabaseServer) return [];
    const fecha = url?.searchParams?.get('fecha')?.trim() || '';
    const ingeniero = url?.searchParams?.get('ingeniero')?.trim() || '';
    try {
      let query = cfg.supabaseServer
        .from('visitas_campo')
        .select('*')
        .order('created_at', { ascending: true })
        .limit(100);
      if (fecha) query = query.eq('fecha', fecha);
      if (ingeniero) query = query.eq('ingeniero', ingeniero);
      const { data, error } = await conTimeout(query, 4000);
      if (error) {
        console.warn('[Supabase Visitas Campo] Error consulta:', error.message);
        return [];
      }
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn('[Supabase Visitas Campo] Timeout/error:', err.message);
      return [];
    }
  },

  /** Registra una visita de campo (check-in desde Bot Telegram/Slack o app web) */
  'POST /api/visitas-campo': async (body) => {
    if (!cfg.supabaseServer) throw httpError(503, 'Supabase no disponible');
    const ingeniero = String(body.ingeniero || '').trim();
    const tiendaNombre = String(body.tienda_nombre || body.tienda || '').trim();
    if (!ingeniero || !tiendaNombre) {
      throw httpError(400, 'Se requieren ingeniero y tienda_nombre');
    }
    const payload = {
      ...(body.fecha ? { fecha: String(body.fecha).slice(0, 10) } : {}),
      ...(body.ingeniero_id ? { ingeniero_id: Number(body.ingeniero_id) } : {}),
      ingeniero,
      ...(body.tienda_id ? { tienda_id: Number(body.tienda_id) } : {}),
      tienda_nombre: tiendaNombre,
      eco: String(body.eco || '').trim(),
      tipo_visita: String(body.tipo_visita || 'llegada').trim().toLowerCase(),
      lat: Number.isFinite(Number(body.lat)) ? Number(body.lat) : null,
      lng: Number.isFinite(Number(body.lng)) ? Number(body.lng) : null,
      slack_permalink: String(body.slack_permalink || '').trim(),
      slack_channel: String(body.slack_channel || '').trim(),
      slack_ts: String(body.slack_ts || '').trim(),
      notas: String(body.notas || '').trim(),
      origen: String(body.origen || 'telegram_bot').trim(),
    };
    const { data, error } = await cfg.supabaseServer
      .from('visitas_campo')
      .insert(payload)
      .select()
      .single();
    if (error) throw httpError(400, error.message);
    return data;
  },

  /** Devuelve el catálogo oficial de regiones y sus zonas desde Supabase (con fallback desde tiendas) */
  'GET /api/regiones-zonas': async () => {
    const construirDesdeTiendas = (tiendasLista) => {
      const map = new Map();
      (tiendasLista || []).forEach((t) => {
        const reg = String(t.region || '').trim().toUpperCase();
        const zon = String(t.zona || '').trim().toUpperCase();
        if (!reg) return;
        if (!map.has(reg)) map.set(reg, new Set());
        if (zon) map.get(reg).add(zon);
      });
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([nombre, zSet], idx) => ({
          id: idx + 1,
          nombre,
          zonas: Array.from(zSet).sort((a, b) => a.localeCompare(b)),
        }));
    };

    if (cfg.supabaseServer) {
      try {
        const [{ data: regs, error: errR }, { data: zons, error: errZ }] = await conTimeout(
          Promise.all([
            cfg.supabaseServer.from('regiones').select('id,nombre').order('nombre', { ascending: true }),
            cfg.supabaseServer.from('zonas').select('id,region_id,nombre').order('nombre', { ascending: true }),
          ]),
          5000
        );
        if (!errR && !errZ && Array.isArray(regs) && regs.length > 0) {
          const zonasPorRegion = new Map();
          (zons || []).forEach((z) => {
            const list = zonasPorRegion.get(z.region_id) || [];
            if (z.nombre && !list.includes(z.nombre)) list.push(z.nombre);
            zonasPorRegion.set(z.region_id, list);
          });
          return {
            regiones: regs.map((r) => ({
              id: r.id,
              nombre: String(r.nombre || '').trim().toUpperCase(),
              zonas: (zonasPorRegion.get(r.id) || []).sort((a, b) => a.localeCompare(b)),
            })),
          };
        }
      } catch (err) {
        console.warn('[Supabase Regiones/Zonas] Error consulta, usando fallback:', err.message);
      }
    }
    return { regiones: construirDesdeTiendas(db.cargar() || []) };
  },

  /** Crea una nueva región y/o zona en rutas_sureste.regiones y rutas_sureste.zonas */
  'POST /api/regiones-zonas': async (body) => {
    const regionNombre = String(body.region || '').trim().toUpperCase();
    const zonaNombre = String(body.zona || '').trim().toUpperCase();
    if (!regionNombre) throw httpError(400, 'Escribe el nombre de la región');

    if (cfg.supabaseServer) {
      let regionId = null;
      const { data: regExist } = await cfg.supabaseServer
        .from('regiones')
        .select('id,nombre')
        .eq('nombre', regionNombre)
        .maybeSingle();

      if (regExist?.id) {
        regionId = regExist.id;
      } else {
        const { data: regNueva, error: errReg } = await cfg.supabaseServer
          .from('regiones')
          .insert({ nombre: regionNombre })
          .select('id,nombre')
          .single();
        if (errReg) throw httpError(400, errReg.message);
        regionId = regNueva.id;
      }

      if (zonaNombre && regionId) {
        const { data: zExist } = await cfg.supabaseServer
          .from('zonas')
          .select('id')
          .eq('region_id', regionId)
          .eq('nombre', zonaNombre)
          .maybeSingle();
        if (!zExist?.id) {
          const { error: errZ } = await cfg.supabaseServer
            .from('zonas')
            .insert({ region_id: regionId, nombre: zonaNombre });
          if (errZ) throw httpError(400, errZ.message);
        }
      }
    }

    const catalogo = await rutas['GET /api/regiones-zonas']();
    return { ok: true, region: regionNombre, zona: zonaNombre, ...catalogo };
  },

  /**
   * Crea o actualiza el RESGUARDO personal (ECO 0) de un ingeniero sin requerir permisos
   * de edición sobre tiendas públicas. Resuelve enlaces cortos de Google Maps, coordenadas o GPS.
   */
  'POST /api/mi-resguardo': async (body) => {
    const ingeniero = db.normalizarNombre(body.ingeniero);
    if (!ingeniero) throw httpError(400, 'Se requiere el nombre del ingeniero');

    const c = puntoValido(body)
      ? punto(body)
      : await extraerCoordenadas(String(body.texto || '').trim());

    let nombreRaw = db.normalizarNombre(body.nombre || '');
    if (!nombreRaw) {
      const primerNombre = ingeniero.split(/\s+/)[0] || 'BASE';
      nombreRaw = `RESGUARDO ${primerNombre}`;
    } else if (!nombreRaw.startsWith('RESGUARDO')) {
      nombreRaw = `RESGUARDO ${nombreRaw}`;
    }

    const region = String(body.region || 'CHIAPAS').trim().toUpperCase();
    const estado = String(body.estado || 'Chiapas').trim();
    const coords = `${c.lat.toFixed(7)},${c.lng.toFixed(7)}`;
    const linkOrig = String(body.texto || '').trim();

    invalidarCacheCatalogo('tiendas');
    invalidarCacheCatalogo('ingenieros');

    let tiendas = db.cargar();
    if (cfg.supabaseServer) {
      try {
        const { data: rows } = await conTimeout(
          cfg.supabaseServer.from('tiendas').select(TIENDAS_SELECT_COLUMNS).order('nombre', { ascending: true }),
          5000
        );
        if (Array.isArray(rows) && rows.length > 0) tiendas = rows;
      } catch {}
    }

    const existenteIdx = tiendas.findIndex((t) => db.normalizarNombre(t.nombre) === nombreRaw);
    const existente = existenteIdx >= 0 ? tiendas[existenteIdx] : null;
    if (existente && existente.eco && String(existente.eco) !== '0' && !existente.nombre.includes('RESGUARDO')) {
      throw httpError(409, `Ya existe una tienda pública llamada "${nombreRaw}"`);
    }

    const resguardoObj = {
      ...(existente || {}),
      eco: '0',
      ceco: '0',
      nombre: nombreRaw,
      coords,
      coords_anteriores: existente?.coords || null,
      lat: c.lat,
      lng: c.lng,
      estado,
      region,
      empresa: 'SURESTE',
      zona: String(body.zona || region).trim().toUpperCase(),
      ingeniero,
      verificada: true,
      fecha_verificacion: new Date().toISOString().slice(0, 10),
    };

    if (existenteIdx >= 0) tiendas[existenteIdx] = resguardoObj;
    else tiendas.push(resguardoObj);

    db.guardar(tiendas);
    await db.syncTiendaUpsert(resguardoObj);

    if (existente?.lat && existente?.lng) {
      dist.invalidarPunto({ lat: existente.lat, lng: existente.lng });
    }

    // Actualizar base_nombre y domicilio_link en ingenieros
    if (cfg.supabaseServer) {
      try {
        await cfg.supabaseServer
          .from('ingenieros')
          .update({
            base_nombre: nombreRaw,
            ...(linkOrig ? { domicilio_link: linkOrig } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('nombre', ingeniero);
      } catch (err) {
        console.warn('[Mi Resguardo] Aviso actualizando base_nombre en ingenieros:', err.message);
      }
    }

    const [tiendasFresh, ingenierosFresh] = await Promise.all([
      rutas['GET /api/tiendas']().catch(() => tiendas),
      rutas['GET /api/ingenieros']().catch(() => []),
    ]);

    return {
      ok: true,
      resguardo: resguardoObj,
      tiendas: tiendasFresh,
      ingenieros: ingenierosFresh,
    };
  },
};

/**
 * Manejador principal de peticiones `/api/*`.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<boolean>} `true` si la ruta pertenecía a `/api/*` y fue atendida.
 */
export async function handleApiRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const clave = `${req.method} ${url.pathname}`;
  if (!rutas[clave]) {
    if (url.pathname.startsWith('/api/')) {
      json(res, 404, { error: `Ruta no existente: ${clave}` });
      return true;
    }
    return false;
  }

  try {
    const body = ['POST', 'PATCH', 'DELETE'].includes(req.method) ? await leerBody(req) : {};
    const out = await rutas[clave](body, url);
    json(res, 200, out);
  } catch (e) {
    json(res, e.status || 400, { error: e.message || 'Error procesando solicitud' });
  }
  return true;
}

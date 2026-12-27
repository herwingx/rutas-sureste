/**
 * @fileoverview Motor puro de analítica espacial y operativa para el mapa (`map-analytics.js`).
 *
 * Opera 100% en cliente sobre el catálogo de tiendas, historial de rutas y polilíneas
 * ya cacheadas — costo `$0` en Google Maps Platform (0 llamadas adicionales a APIs).
 */

import { hoy, haversineM, decodePolyline } from '@/lib/utils';

const MS_PER_DAY = 86_400_000;

function parseLocalMidday(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12, 0, 0).getTime();
}

/**
 * Calcula la fecha más reciente de visita registrada por tienda a partir de `historial`.
 * @param {Array<Object>} historial
 * @returns {Map<string, { fecha: string, diasDesde: number, ingeniero: string, tipo: string }>}
 */
export function construirMapaUltimaVisita(historial) {
  const mapa = new Map();
  if (!Array.isArray(historial) || !historial.length) return mapa;

  const hoyMs = parseLocalMidday(hoy()) || Date.now();

  for (const h of historial) {
    const fecha = h?.fecha;
    const ms = parseLocalMidday(fecha);
    if (!ms) continue;
    const diasDesde = Math.max(0, Math.round((hoyMs - ms) / MS_PER_DAY));
    const paradas = Array.isArray(h.paradas) ? h.paradas : [];

    for (const p of paradas) {
      const nombre = p?.nombre;
      if (!nombre || p.temporal) continue;
      const prev = mapa.get(nombre);
      if (!prev || fecha > prev.fecha) {
        mapa.set(nombre, {
          fecha,
          diasDesde,
          ingeniero: h.ingeniero || '',
          tipo: h.tipo || 'comprobacion',
        });
      }
    }
  }

  return mapa;
}

/**
 * Clasifica el estado de cobertura de una tienda según los días desde su última visita:
 * - `'reciente'`: <= 30 días (verde)
 * - `'atencion'`: 31 a 60 días (ámbar)
 * - `'urgente'`: > 60 días o sin visitas registradas (rojo)
 */
export function clasificarSemaforoVisita(info) {
  if (!info || info.diasDesde == null) return 'urgente';
  if (info.diasDesde <= 30) return 'reciente';
  if (info.diasDesde <= 60) return 'atencion';
  return 'urgente';
}

/**
 * Encuentra tiendas del catálogo que quedan "de paso" dentro de `radioKm` de la ruta activa
 * (polilíneas decodificadas + puntos de la ruta), excluyendo las que ya están en la ruta y resguardos.
 *
 * @param {Array<Object>} tiendas
 * @param {Array<Object>} tramos
 * @param {Array<Object>} puntosRuta
 * @param {number} [radioKm=5]
 * @returns {Map<string, { kmDesvio: number, tienda: Object }>}
 */
export function encontrarTiendasDePaso(tiendas, tramos, puntosRuta, radioKm = 5) {
  const resultado = new Map();
  if (!Array.isArray(tiendas) || !Array.isArray(puntosRuta) || puntosRuta.length < 2) {
    return resultado;
  }

  const enRuta = new Set(puntosRuta.map((p) => p?.nombre).filter(Boolean));
  const muestras = [];

  // Muestrear puntos a lo largo de las polilíneas reales (cada ~10 vértices para O(N) ultra rápido)
  for (let i = 0; i < puntosRuta.length - 1; i++) {
    const t = tramos?.[i];
    if (t?.polyline) {
      const path = decodePolyline(t.polyline);
      const step = Math.max(1, Math.floor(path.length / 24));
      for (let j = 0; j < path.length; j += step) {
        muestras.push(path[j]);
      }
      if (path.length) muestras.push(path[path.length - 1]);
    } else if (puntosRuta[i]?.lat != null && puntosRuta[i + 1]?.lat != null) {
      const a = puntosRuta[i];
      const b = puntosRuta[i + 1];
      for (let k = 0; k <= 6; k++) {
        const f = k / 6;
        muestras.push({
          lat: a.lat + (b.lat - a.lat) * f,
          lng: a.lng + (b.lng - a.lng) * f,
        });
      }
    }
  }

  if (!muestras.length) return resultado;

  // Bounding box rápido para descartar tiendas lejanas en O(1)
  const padDeg = radioKm / 100 + 0.02;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const m of muestras) {
    if (m.lat < minLat) minLat = m.lat;
    if (m.lat > maxLat) maxLat = m.lat;
    if (m.lng < minLng) minLng = m.lng;
    if (m.lng > maxLng) maxLng = m.lng;
  }
  minLat -= padDeg;
  maxLat += padDeg;
  minLng -= padDeg;
  maxLng += padDeg;

  const radioM = radioKm * 1000;

  for (const tienda of tiendas) {
    if (!tienda || tienda.lat == null || tienda.lng == null) continue;
    if (enRuta.has(tienda.nombre)) continue;
    if (/^RESGUARDO\b/i.test(tienda.nombre || '')) continue;
    if (tienda.lat < minLat || tienda.lat > maxLat || tienda.lng < minLng || tienda.lng > maxLng) {
      continue;
    }

    let minM = Infinity;
    for (const pt of muestras) {
      const d = haversineM(pt, tienda);
      if (d < minM) minM = d;
      if (minM <= 250) break;
    }

    if (minM <= radioM) {
      resultado.set(tienda.nombre, {
        kmDesvio: Math.round((minM / 1000) * 10) / 10,
        tienda,
      });
    }
  }

  return resultado;
}

/**
 * Devuelve las tiendas del catálogo dentro de `radioKm` respecto a `centro`,
 * excluyendo resguardos, ordenadas de la más cercana a la más lejana.
 */
export function encontrarTiendasEnRadio(tiendas, centro, radioKm = 15) {
  if (!Array.isArray(tiendas) || !centro || centro.lat == null || centro.lng == null) {
    return [];
  }
  const radioM = radioKm * 1000;
  const encontradas = [];
  for (const t of tiendas) {
    if (!t || t.lat == null || t.lng == null) continue;
    if (/^RESGUARDO\b/i.test(t.nombre || '')) continue;
    const d = haversineM(centro, t);
    if (d <= radioM) {
      encontradas.push({
        tienda: t,
        distanciaKm: Math.round((d / 1000) * 10) / 10,
      });
    }
  }
  encontradas.sort((a, b) => a.distanciaKm - b.distanciaKm);
  return encontradas;
}

/**
 * Agrupación espacial ligera por celda (grid clustering) para evitar saturación de pines
 * cuando el zoom es bajo (`zoom <= 10`) y hay muchas tiendas visibles.
 *
 * @param {Array<Object>} tiendas
 * @param {number} zoom
 * @returns {{ singles: Array<Object>, clusters: Array<{ id: string, lat: number, lng: number, count: number, items: Array<Object> }> }}
 */
export function agruparTiendasEnClusters(tiendas, zoom) {
  if (!Array.isArray(tiendas) || zoom > 10 || tiendas.length <= 28) {
    return { singles: tiendas || [], clusters: [] };
  }

  // Tamaño de celda en grados según nivel de zoom
  const cellDeg = zoom <= 7 ? 0.55 : zoom <= 8 ? 0.32 : zoom <= 9 ? 0.16 : 0.08;
  const buckets = new Map();

  for (const t of tiendas) {
    if (!t || t.lat == null || t.lng == null) continue;
    const gx = Math.floor(t.lat / cellDeg);
    const gy = Math.floor(t.lng / cellDeg);
    const key = `${gx}:${gy}`;
    let b = buckets.get(key);
    if (!b) {
      b = { key, sumLat: 0, sumLng: 0, items: [] };
      buckets.set(key, b);
    }
    b.sumLat += t.lat;
    b.sumLng += t.lng;
    b.items.push(t);
  }

  const singles = [];
  const clusters = [];

  for (const b of buckets.values()) {
    if (b.items.length === 1) {
      singles.push(b.items[0]);
    } else {
      clusters.push({
        id: `cl_${b.key}`,
        lat: b.sumLat / b.items.length,
        lng: b.sumLng / b.items.length,
        count: b.items.length,
        items: b.items,
      });
    }
  }

  return { singles, clusters };
}

/**
 * Obtiene el punto medio de una polilínea (o entre dos puntos) para anclar el badge de tramo.
 */
export function puntoMedioPolilinea(path, a, b) {
  if (Array.isArray(path) && path.length >= 2) {
    return path[Math.floor(path.length / 2)];
  }
  if (a?.lat != null && b?.lat != null) {
    return {
      lat: (a.lat + b.lat) / 2,
      lng: (a.lng + b.lng) / 2,
    };
  }
  return null;
}

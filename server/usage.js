/**
 * @fileoverview Telemetría mensual de consumo de APIs de Google Maps (`server/usage.js`).
 *
 * Registra de forma asíncrona (fire-and-forget) los conteos mensuales por SKU en
 * `rutas_sureste.configuracion` bajo la clave `api_usage_YYYY_MM`, permitiendo al panel
 * de Administración monitorear el consumo real frente a las cuotas gratuitas de Google Maps.
 */

import { supabaseServer } from './config.js';

export const FREE_CAPS = {
  dynamic_maps: 10000,
  routes_compute: 10000,
  places_details: 5000,
  places_autocomplete: 10000,
};

const VALID_SKUS = new Set([
  'dynamic_maps',
  'routes_compute',
  'places_details',
  'places_autocomplete',
  'cache_hits',
]);

function currentMonthKey() {
  const ym = new Date().toISOString().slice(0, 7).replace('-', '_');
  return `api_usage_${ym}`;
}

function emptyUsage() {
  return {
    month: new Date().toISOString().slice(0, 7),
    dynamic_maps: 0,
    routes_compute: 0,
    places_details: 0,
    places_autocomplete: 0,
    cache_hits: 0,
    updated_at: new Date().toISOString(),
  };
}

let memCache = emptyUsage();

export async function getApiUsage() {
  const clave = currentMonthKey();
  const ym = new Date().toISOString().slice(0, 7);
  if (memCache.month !== ym) memCache = emptyUsage();

  let usage = { ...memCache };
  let cacheDistanciasCount = 0;

  if (supabaseServer) {
    try {
      const [{ data }, { count }] = await Promise.all([
        supabaseServer.from('configuracion').select('valor').eq('clave', clave).maybeSingle(),
        supabaseServer.from('cache_distancias').select('*', { count: 'exact', head: true }),
      ]);
      if (data?.valor && typeof data.valor === 'object') {
        usage = { ...emptyUsage(), ...data.valor, month: ym };
        memCache = usage;
      }
      if (typeof count === 'number') cacheDistanciasCount = count;
    } catch {}
  }

  return {
    ...usage,
    caps: FREE_CAPS,
    cache_distancias_count: cacheDistanciasCount,
  };
}

export async function incrementApiUsageBatch(deltas = {}) {
  const entries = Object.entries(deltas)
    .filter(([sku, d]) => VALID_SKUS.has(sku) && Number(d) > 0)
    .map(([sku, d]) => [sku, Math.max(1, Math.min(500, Math.round(Number(d))))]);
  if (!entries.length) return memCache;

  const clave = currentMonthKey();
  const ym = new Date().toISOString().slice(0, 7);
  if (memCache.month !== ym) memCache = emptyUsage();

  for (const [sku, inc] of entries) {
    memCache[sku] = (Number(memCache[sku]) || 0) + inc;
  }
  memCache.updated_at = new Date().toISOString();

  if (supabaseServer) {
    try {
      const { data } = await supabaseServer
        .from('configuracion')
        .select('valor')
        .eq('clave', clave)
        .maybeSingle();
      const base = data?.valor && typeof data.valor === 'object' ? { ...emptyUsage(), ...data.valor } : emptyUsage();
      const next = { ...base, month: ym, updated_at: new Date().toISOString() };
      for (const [sku, inc] of entries) {
        next[sku] = (Number(next[sku]) || 0) + inc;
      }
      memCache = next;
      await supabaseServer.from('configuracion').upsert({
        clave,
        valor: next,
        updated_at: next.updated_at,
      });
    } catch {}
  }

  return memCache;
}

export async function incrementApiUsage(sku, delta = 1) {
  if (!VALID_SKUS.has(sku)) return null;
  return incrementApiUsageBatch({ [sku]: delta });
}

# Diagnóstico y Optimización de Disk IO en Supabase

> **Fecha del incidente:** 28 de diciembre de 2026  
> **Proyecto Supabase:** `development` (`dldttdqpcpdtribtgzsa`, Postgres 17)  
> **Proyecto Vercel:** `ruteo-chiapas` (`herwingx/rutas-sureste`)

---

## 1. Resumen Ejecutivo

El 28 de diciembre de 2026 Supabase envió una alerta de agotamiento del **Disk IO Budget** en el proyecto `development`.  
El diagnóstico de solo lectura (`pg_stat_database`, `pg_stat_statements`, `pg_stat_user_tables`, `pg_stat_wal` y logs de PostgREST/Edge) confirmó que:

- **No fue falta de disco ni lecturas lentas:** la BD pesa **33 MB** y el **cache hit ratio es 100.00%** (`3,565` lecturas a disco vs `345M` hits en RAM en 78 días de uptime).
- **No se requirió upgrade de compute:** fue un **pico aislado de escrituras (WAL)** originado por un bucle infinito de auto-guardado en el módulo de Agenda (`src/features/agenda/AgendaModule.jsx`).

---

## 2. Causa Raíz del Agotamiento de Disk IO

Entre el **27 dic 22:10 UTC y 28 dic 01:40 UTC** (~2.5 horas continuas), el cliente web disparó un ciclo de guardado **cada ~6 segundos** (~100 ciclos cada 10 minutos):

| Endpoint / Tabla | Llamadas en el pico | Impacto en BD |
| --- | ---: | --- |
| `POST /rest/v1/agendas_semanales` | `1,550` (`200`) | 2 filas vivas, `1,552` upserts, `4.2 MB` WAL |
| `DELETE /rest/v1/agenda_actividades` | `1,552` (`204`) | `46,991` filas borradas, `4.0 MB` WAL |
| `POST /rest/v1/agenda_actividades` | `1,485` (`201`) + `65` (`409`) | 57 filas vivas, `47,114` inserts, `32 MB` WAL |

Ese solo bucle generó **~40 MB de WAL** en ~2.5 horas (casi la mitad de todo el WAL acumulado en 78 días: `87 MB`), quemando el burst de Disk IO de la instancia.

### Mecanismo del bug en `AgendaModule.jsx`
1. `guardarEnNube()` hacía `POST /api/agendas` y actualizaba `agendasNube` con `saved` (que traía un nuevo `updated_at`).
2. El `useEffect` de hidratación dependía de `agendaNubeActual?.updated_at`, por lo que se disparaba de nuevo tras cada guardado.
3. Dentro de la hidratación se llamaba `setDias(agendaNubeActual.dias)` y `queueMicrotask(() => { hidratandoRef.current = false; })`.
4. `queueMicrotask` corría **antes** del siguiente render/efecto de `dias`, por lo que el efecto de `dias` veía `hidratandoRef.current === false` y volvía a ejecutar `setCambiosSinGuardar(true)`.
5. El auto-guardado con debounce de 5 segundos volvía a disparar `guardarEnNube({ silencioso: true })` en bucle infinito mientras la pestaña permanecía abierta.

---

## 3. Cambios y Optimizaciones Aplicadas

### A. Eliminación del bucle infinito de auto-guardado (PR #1 — commit `7e1737d`)
Archivo: `src/features/agenda/AgendaModule.jsx`
- **`ultimoGuardadoPropRef`**: ignora la re-hidratación cuando `agendaNubeActual.updated_at` proviene del propio `guardarEnNube`.
- **Consumo síncrono de `hidratandoRef`**: se eliminó `queueMicrotask`; la bandera se limpia dentro del `useEffect` de `dias`.
- **Dirty-check por snapshot (`crearSnapshotAgenda` / `ultimoSnapshotNubeRef`)**: no marca cambios pendientes ni llama a `POST /api/agendas` si el contenido real no cambió.
- **Freno ante errores (`autoSaveBloqueadoRef`)**: si falla un auto-guardado silencioso, detiene reintentos automáticos cada 5s hasta que el usuario edite nuevamente o guarde manualmente.

### B. Prioridad de `SUPABASE_SERVICE_ROLE_KEY` en servidor (fix de `401` en `visitas_campo`)
Archivo: `server/config.js`
- `rutas_sureste.visitas_campo` tiene revocado `anon` y solo permite `authenticated` y `service_role`.
- En `server/config.js`, `process.env.SUPABASE_KEY` tenía precedencia sobre `process.env.SUPABASE_SERVICE_ROLE_KEY`, provocando que en Vercel (`ruteo-chiapas`, donde `SUPABASE_KEY` tiene la llave `anon`) las consultas de `GET /api/visitas-campo` fallaran con `401 permission denied`.
- Se invirtió la precedencia para usar `process.env.SUPABASE_SERVICE_ROLE_KEY` primero.

> **Acción requerida en Vercel (`ruteo-chiapas` → Settings → Environment Variables):**  
> Agregar la variable **`SUPABASE_SERVICE_ROLE_KEY`** (tomada de Supabase → *Project Settings → API*) marcada como **Sensitive** para Production/Preview/Development (nunca con prefijo `VITE_`) y redeployar.

### C. Exclusión de columna PostGIS `geom` en consultas de `tiendas`
Archivos: `server/api.js`, `src/App.jsx`
- `EXPLAIN (ANALYZE, BUFFERS)` confirmó que `SELECT * FROM rutas_sureste.tiendas ORDER BY nombre ASC` usa el índice `tiendas_nombre_key` (`Index Scan`, `31.5 ms`, 0 lecturas a disco), pero `select('*')` incluía la columna PostGIS `geom` que el frontend no utiliza (usa `lat`, `lng` y `coords`).
- Se reemplazó `select('*')` por la lista explícita `TIENDAS_SELECT_COLUMNS` sin `geom` en los endpoints de `server/api.js` y el fallback de `src/App.jsx`.

### D. Índices de llaves foráneas faltantes en `rutas_sureste.activos_equipos`
Archivo: `supabase/migrations/20261228_01_idx_activos_equipos_fk.sql` (ya aplicada en `development`)
- Se crearon `idx_activos_equipos_region_id` e `idx_activos_equipos_zona_id` detectados por Supabase Performance Advisors (`unindexed_foreign_keys`).

---

## 4. Runbook SQL de Solo Lectura (para futuras revisiones)

```sql
-- 1. Cache hit ratio y actividad general de la BD
SELECT
  datname,
  blks_read,
  blks_hit,
  ROUND(100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0), 2) AS cache_hit_pct,
  tup_inserted,
  tup_updated,
  tup_deleted,
  xact_commit
FROM pg_stat_database
WHERE datname = current_database();

-- 2. Top queries generadoras de escrituras / WAL
SELECT
  calls,
  ROUND(total_exec_time::numeric, 1) AS total_ms,
  pg_size_pretty(wal_bytes::bigint) AS wal_size,
  shared_blks_dirtied,
  shared_blks_written,
  LEFT(regexp_replace(query, '\s+', ' ', 'g'), 140) AS query_snippet
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
ORDER BY wal_bytes DESC
LIMIT 15;

-- 3. Tablas con más writes / seq scans en rutas_sureste
SELECT
  relname,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  n_live_tup,
  n_dead_tup,
  seq_scan,
  idx_scan,
  n_tup_ins,
  n_tup_upd,
  n_tup_del
FROM pg_stat_user_tables
WHERE schemaname = 'rutas_sureste'
ORDER BY (n_tup_ins + n_tup_upd + n_tup_del) DESC;
```

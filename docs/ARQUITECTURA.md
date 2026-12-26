# Arquitectura Técnica y Referencia Interna — Neto Ops · Sureste (v2.1)

Este documento describe la arquitectura actual en producción de **Neto Ops · Sureste** (`rutas-sureste` v2.1), sus flujos de arranque instantáneo, los 19 endpoints REST, los esquemas de Supabase, el sistema de diseño Mobile-First 2026 y las estrategias para operar a costo `$0`.

---

## 1. Diagrama de Arquitectura General (v2.1)

```mermaid
flowchart LR
  subgraph Cliente["Frontend SPA (React 19 + Vite 8 + Tailwind v4 + shadcn/ui)"]
    App["App.jsx (Sesión 0ms + Caché SWR + Lazy Modules)"]
    Rutas["features/rutas (Rutas + MapCanvas HUD + Bitácora Excel)"]
    Aper["features/aperturas (Checklists Master-Detail)"]
    Cat["features/catalogo (Auditoría GPS Admin)"]
    Rep["features/reportes (Dashboard Ejecutivo)"]
    Adm["features/equipo (Admin + Consumo APIs)"]
    App --> Rutas
    App -.->|"React.lazy"| Aper
    App -.->|"React.lazy"| Cat
    App -.->|"React.lazy"| Rep
    App -.->|"React.lazy"| Adm
  end

  subgraph Serverless["Backend Node.js ESM (Vite Dev / Vercel /api/index.js)"]
    API["server/api.js (19 Endpoints + Caché Caliente 30s + Timeout 4.5s)"]
    DIST["server/distancias.js (Routes v2 + 2-Opt + enVuelo)"]
    USAGE["server/usage.js (Telemetría Lote awaited)"]
    DB["server/db.js (Dual Supabase + JSON fallback)"]
    COORDS["server/coords.js (Parser URLs/DMS)"]
    API --> DIST
    API --> USAGE
    API --> DB
    API --> COORDS
  end

  subgraph Supabase["Supabase (dldttdqpcpdtribtgzsa)"]
    RS[("Schema: rutas_sureste\n(tiendas, ingenieros, rutas_historial,\nbitacoras_semanales, cache_distancias,\nconfiguracion)")]
    NA[("Schema: neto_apertura\n(checklists vía RPCs public)")]
  end

  subgraph Externos["Servicios Externos"]
    GMP["Google Maps Platform\n(Maps JS, Routes v2, Places New)"]
    OSM["OpenStreetMap Nominatim\n(Fallback gratuito Places)"]
  end

  Cliente <-->|"GET /api/bootstrap + /api/*"| API
  Cliente <-->|"Auth + Realtime/CRUD"| RS
  Aper <-->|"RPCs public.neto_*"| NA
  Rutas <-->|"Mapa + POIs"| GMP
  DIST <-->|"Solo tramos nuevos"| GMP
  DIST <-->|"Caché compartida"| RS
  USAGE -->|"await upsert mensual"| RS
  API -.->|"Fallback $0"| OSM
```

---

## 2. Estrategia de Rendimiento y Arranque Instantáneo (v2.1)

1. **Code-Splitting Automático (Vite 8 / Rolldown, `target: 'es2020'`)**:
   - `exceljs` (`~930 kB`) se importa dinámicamente (`await import('exceljs')`) únicamente al pulsar **Descargar Excel (.xlsx)**.
   - 9 módulos y modales secundarios (`AperturasModule`, `AdminTeamTab`, `ExecutiveDashboardTab`, `CoordinateAuditTab`, `HistoryAnalyticsTab`, `BitacoraGeneratorModal`, `EngineerProfileModal`, `NewStoreModal`, `AuthScreen`) cargan bajo demanda con `React.lazy` + `<Suspense fallback={<ModuleSkeleton />}>`.
2. **Sesión `0 ms` + Hidratación Síncrona de Ruta del Día + Caché SWR (`Stale-While-Revalidate`)**:
   - `App.jsx` hidrata la sesión desde `localStorage` (`sb-dldttdqpcpdtribtgzsa-auth-token`) de forma síncrona con timeout de seguridad de `2.5s`, evitando bloqueos si Supabase Auth tarda en refrescar el token.
   - `ruteo.bootstrap.v1` pinta catálogo, ingenieros, historial **y la ruta guardada del día (con sus `tramos` y `polyline`)** en el primer render (`0 ms`) —con prioridad a Comprobación y fallback a Anticipo si hoy solo existe Anticipo— mientras `GET /api/bootstrap` revalida en segundo plano.
   - **Revalidación sin sobrescribir ediciones**: si `GET /api/bootstrap` trae una ruta del día más nueva (ej. guardada desde otro equipo/celular) y el usuario no ha editado manualmente (`!usuarioEditoRutaRef`), la aplica automáticamente sin esperar un F5; al guardar o borrar rutas se actualiza `ruteo.bootstrap.v1` de inmediato.
   - **Cero recálculos `POST /api/ruta` redundantes**: `App.jsx` compara la firma de coordenadas (`firmaPuntosRuta`) contra `tramosFirmaRef`; si los tramos cargados desde historial/caché ya tienen `polyline` válidos para esas coordenadas, pinta el mapa y totales al instante sin hacer un segundo viaje a `/api/ruta`.
3. **Concurrencia Multi-Usuario en Serverless**:
   - `GET /api/bootstrap` consolida `config`, `tiendas`, `ingenieros` e `historial` en 1 sola invocación Serverless.
   - Caché caliente en memoria (`30s` TTL, invalidado en escrituras) para `tiendas`, `ingenieros` e `historial`.
   - `GET /api/historial` (con filtros opcionales `?ingeniero=...&limit=...` servidos desde caché caliente) limita a los 150 registros más recientes y aplica compactación inteligente: **conserva `encodedPolyline` en la ventana activa (`<= 21 días` o fechas futuras de Anticipo)** para carga `0 ms` del mapa y omite polylines en rutas antiguas (`> 21 días`); todas las lecturas a Supabase tienen timeout de `4.5s`–`6s` con fallback local resiliente.
   - `sanitizarIngeniero()` filtra cualquier campo `*token*`/`*secret*`.
4. **Caché HTTP y Seguridad en `vercel.json`**:
   - `/` y `/*.html`: `Cache-Control: no-cache, no-store, must-revalidate` (nunca sirve un HTML viejo tras un deploy).
   - `/assets/*`: `public, max-age=31536000, immutable` y excluidos del rewrite SPA (`"/((?!api/|assets/|icons/).*)"`).
   - Auto-recuperación `vite:preloadError` en `src/main.jsx` + headers `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`.

---

## 3. Referencia Completa de Endpoints REST (`server/api.js`)

| Método | Ruta | Propósito |
| :--- | :--- | :--- |
| `GET` | `/api/bootstrap` | Arranque unificado en 1 sola llamada: `{ config, tiendas, ingenieros, historial }` en paralelo. |
| `GET` | `/api/config` | Devuelve `mapsKey`, parámetros de combustible por defecto y estado del motor de ruteo. |
| `GET` | `/api/usage` | Lee el conteo mensual real de APIs (`api_usage_YYYY_MM`) + conteo total de `cache_distancias`. |
| `POST` | `/api/usage` | Incrementa contadores de cliente (`dynamic_maps`, `places_autocomplete`, `places_details`) con `await`. |
| `POST` | `/api/places-search` | Buscador gratuito de negocios/hoteles/POIs vía OpenStreetMap Nominatim (fallback `$0`). |
| `GET` | `/api/tiendas` | Lista el catálogo completo (caché caliente 30s + Supabase + fallback JSON). |
| `POST` | `/api/tiendas` | Da de alta una tienda nueva (normalizada en mayúsculas, invalida caché, crea respaldo). |
| `PATCH` | `/api/tiendas` | Actualiza ficha o GPS; si cambia > 1.1m, invalida selectivamente los tramos afectados en caché. |
| `DELETE` | `/api/tiendas` | Elimina una tienda previo respaldo en `data/backups/`. |
| `GET` | `/api/ingenieros` | Devuelve perfiles sanitizados (sin tokens/secrets, caché caliente 30s). |
| `PATCH` | `/api/ingenieros` | Actualiza datos vehiculares, tarjeta de gasolina, rendimiento, región o rol. |
| `POST` | `/api/ruta` | Calcula distancia real, tiempo y polilíneas usando caché central + Routes API v2; registra `routes_compute` y `cache_hits` en 1 lote `await`. |
| `POST` | `/api/optimizar` | Optimización local gratuita (*Vecino más cercano + 2-Opt*). |
| `POST` | `/api/coords` | Resuelve coordenadas desde texto libre, DMS o URLs acortadas (`maps.app.goo.gl/...`). |
| `GET` | `/api/historial` | Obtiene hasta 150 rutas diarias recientes con `tramos` compactados (caché caliente 30s). |
| `POST` | `/api/historial` | Guarda o actualiza una ruta diaria en el historial e invalida caché. |
| `DELETE` | `/api/historial` | Elimina un registro del historial e invalida caché. |
| `GET` | `/api/bitacoras` | Lista las bitácoras semanales archivadas. |
| `POST` | `/api/bitacoras` | Archiva una bitácora semanal generada (Comprobación / Anticipo / Ambas). |
| `DELETE` | `/api/bitacoras` | Elimina una bitácora semanal archivada. |
| `GET` | `/api/visitas-campo` | Lista los check-ins reportados por el Bot Telegram/Slack filtrados por `?fecha=&ingeniero=`. |
| `POST` | `/api/visitas-campo` | Registra una visita de campo (llegada/mantenimiento/apertura con GPS y enlace de Slack). |
| `GET` | `/api/regiones-zonas` | Devuelve el catálogo oficial de regiones y sus zonas desde `rutas_sureste.regiones`/`zonas`. |
| `POST` | `/api/regiones-zonas` | Da de alta una nueva región y/o zona en `rutas_sureste.regiones`/`zonas` desde Aperturas o Tiendas. |
| `POST` | `/api/mi-resguardo` | Crea o actualiza el `RESGUARDO` personal (ECO `0`) de un ingeniero con link de Google Maps, coordenadas o GPS y actualiza su `base_nombre`. |

---

## 4. Esquema de Base de Datos (Supabase)

### Esquema `rutas_sureste`
- **`tiendas`**: Catálogo maestro (`~395` registros: tiendas, `CEDIS`, `CROSS DOCK`, `RESGUARDO` con ECO `0`).
- **`ingenieros`**: Perfiles operativos, `@soyneto.com`, `auth_id`, `rol`, `telegram_id`, ficha vehicular (`automovil`, `placas`, `serie`, `rendimiento`, `costo_litro`, `tarjeta_gasolina`, `base_nombre`, `km_inicial_ultimo`).
- **`bot_credenciales`**: Tabla privada (`RLS` forzado, solo `service_role`) para `slack_token` por `ingeniero_id`.
- **`visitas_campo`**: Puente bidireccional Bot Telegram/Slack → Web (check-ins de llegada con GPS, hora y `slack_permalink`).
- **`rutas_historial`**: Rutas diarias por ingeniero con paradas, desvíos, distancia total, litros e importe.
- **`bitacoras_semanales`**: Respaldo de bitácoras semanales (semana, año, odómetros, dispersión, complementos, días de comprobación/anticipo).
- **`cache_distancias`**: Caché global compartida de tramos (`clave`, `metros`, `segundos`, `polyline`).
- **`configuracion`**: Pares clave-valor JSONB (`permitir_registros`, `api_usage_YYYY_MM`).

### Esquema `neto_apertura` (vía RPCs en `public`)
- `neto_list_checklists`, `neto_get_checklist`, `neto_upsert_checklist`, `neto_delete_checklist` (borrado Admin).

---

## 5. Generación del Excel Corporativo (`src/lib/bitacora-excel.js`)

- Carga `exceljs` dinámicamente (`await import('exceljs')`) y fija `workbook.calcProperties.fullCalcOnLoad = true`.
- Soporta 3 modos de hojas (`comprobacion`, `anticipo`, `ambas`) y 2 tipos de libro:
  - **Normal**: pestañas `COMPROBACION` y `ANTICIPO`.
  - **Complemento (Jueves)** (`esComplemento: true`): pestañas **`COMPROBACION COMPLEMENTO`** y **`ANTICIPO COMPLEMENTO`** (`... COMPLEMENTO semana XX.xlsx`).
- **Celdas críticas**: cabeceras combinadas `B12:B13`, `D12:D13`, `F12:F13`, `G75` = `COMPLEMENTOS`, saldo a favor en `G76` y traspaso automático de odómetro final de Comprobación → inicial de Anticipo.

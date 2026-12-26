# AGENTS.md — Neto Ops · Sureste (`rutas-sureste`)

> **Guía maestra de contexto, arquitectura y reglas operativas para modelos de IA (Antigravity, Gemini, Claude, Codex, Cursor) y desarrolladores.**
> Lee este archivo completo antes de proponer o ejecutar cambios en el repositorio.

---

## 1. Identidad del Proyecto

- **Nombre comercial / UI:** `Neto Ops · Sureste` (Suite modular ERP operativa para la región Sureste de Tiendas Neto).
- **Repositorio / Paquete:** `rutas-sureste` (`v2.1.0`, ESM puro `"type": "module"`).
- **Producción (Vercel):** `https://ruteo-chiapas.vercel.app`
- **Base de datos (Supabase):** Proyecto `dldttdqpcpdtribtgzsa`
  - Esquema principal: `rutas_sureste`
  - Esquema de aperturas: `neto_apertura` (aislado detrás de RPCs en `public`: `neto_list_checklists`, `neto_get_checklist`, `neto_upsert_checklist`, `neto_delete_checklist`).
- **Google Cloud Project (Maps Platform):** `25207807062`
  - APIs activas y autorizadas en la API Key: `Maps JavaScript API`, `Routes API v2`, `Places API (New)` (`places.googleapis.com`).
- **Administrador del sistema:** Herwing Eduardo Vázquez Macías (`@soyneto.com`).

---

## 2. Stack Tecnológico y Rendimiento (v2.1)

| Capa | Tecnología | Notas clave |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite 8 (Rolldown, `target: 'es2020'`) + Tailwind CSS v4 (`@tailwindcss/vite`) | Sin TypeScript; JSX moderno; CSS v4 nativo sin PostCSS. |
| **UI / Iconos** | **100% shadcn/ui** (`src/components/ui/*` sobre `@radix-ui/*`) + `@phosphor-icons/react` | Mobile-First nativo iOS/Android 2026, `pointer-coarse` táctil, 0 scroll horizontal, 0 micro-fuentes `< 11px`, Data Tables + `Pagination` oficial. |
| **Gráficas** | **TanStack Charts** (`@tanstack/charts` + `@tanstack/charts/react` + escalas compactas `/scales/*` + `/tooltip`) | Tree-shakeable, SVG accesible, definiciones responsivas `defineChart(({ width }) => ...)` en `useMemo`, modo claro/oscuro nativo (`currentColor`). |
| **Code-Splitting** | `React.lazy` + `<Suspense fallback={<ModuleSkeleton />}>` + `await import('exceljs')` | `exceljs` (`930 kB`) y `@tanstack/charts` (`58 kB` gzip en `ExecutiveDashboardTab`) cargan solo al abrirse/exportar. |
| **Arranque `0 ms`** | Sesión cacheada síncrona (`localStorage`) + hidratación 0 ms de ruta del día (con `tramos`/`polyline`) + caché SWR `ruteo.bootstrap.v1` + `GET /api/bootstrap` | 1 sola llamada de arranque; revalida en caliente sin pisar ediciones del usuario y omite `POST /api/ruta` cuando los polylines coinciden por firma (`firmaPuntosRuta`). |
| **Mapas** | `@vis.gl/react-google-maps` + Google Routes API v2 + Places API (New) | HUD superior unificado sin solapamientos en móvil + filtro `Mías (N)` / `Todas` + flechas direccionales + fallback OSM Nominatim (`/api/places-search`). |
| **Excel Corporativo** | `exceljs` dinámico (`bitacora-excel.js` + `reportes-excel.js`) | Bitácora Oficial (**Normal** + **Complemento Jueves** con fórmulas vivas) y **Reporte Ejecutivo Multi-Pestaña** (`Resumen KPIs`, `Conciliación`, `Equipo`, `Detalle Diario`). |
| **Backend** | Node.js ESM nativo (`server/`) + Vercel Serverless (`api/index.js`) | Sin Express. Caché caliente en memoria (`30s`) + timeout `4.5s`–`6s` + sanitización de tokens + `POST /api/mi-resguardo` + `GET/POST /api/regiones-zonas` + `GET/POST /api/visitas-campo`. |
| **Persistencia** | Supabase (`@supabase/supabase-js`) + respaldo JSON local (`data/`) | Caché de tramos compartida en `rutas_sureste.cache_distancias` (`620+` tramos) + `bot_credenciales` (service_role) + `visitas_campo`. |

---

## 3. Mapa de Carpetas y Módulos

```text
├── api/index.js                           # Entrypoint Vercel Serverless para /api/*
├── server/
│   ├── api.js                             # Router REST (/api/bootstrap, /api/mi-resguardo, /api/regiones-zonas, /api/visitas-campo, etc.)
│   ├── config.js                          # Variables de entorno + cliente supabaseServer
│   ├── db.js                              # Lectura/escritura dual Supabase + JSON local + backups
│   ├── distancias.js                      # Google Routes API v2 + caché central + 2-Opt local + deduplicación enVuelo
│   ├── usage.js                           # Telemetría mensual en lote (incrementApiUsageBatch con await)
│   ├── coords.js                          # Parser de coordenadas, DMS y URLs acortadas de Maps
│   └── index.js                           # Servidor HTTP nativo para producción local (npm start)
├── src/
│   ├── main.jsx                           # Mount React 19 + ErrorBoundary + auto-reload vite:preloadError
│   ├── App.jsx                            # Estado global, sesión 0ms, SWR bootstrap, App-Shell Skeleton, aislamiento multi-ingeniero
│   ├── app/
│   │   ├── AppRail.jsx                    # Barra lateral colapsable de escritorio (Suite ERP)
│   │   ├── BottomNav.jsx                  # Navegación inferior móvil glassmorphism nativa (pb-safe, ≥48px)
│   │   ├── AccountMenu.jsx                # Menú de perfil, tema oscuro/claro y cierre de sesión
│   │   └── nav.js                         # Definición de módulos y permisos
│   ├── components/ui/                     # Primitivos oficiales shadcn/ui (button, input, textarea, select, table, pagination, tabs, date-picker, dialog, card, badge, switch, skeleton, etc.)
│   ├── features/
│   │   ├── rutas/                         # RouteBuilderTab, MapCanvas, BitacoraGeneratorModal, HistoryAnalyticsTab (Data Table + Pagination)
│   │   ├── aperturas/                     # AperturasModule (Hub-and-Spoke Master-Detail) + aperturas-data.js
│   │   ├── catalogo/                      # CoordinateAuditTab, NewStoreModal, EditStoreModal, RegionZonaSelects
│   │   ├── reportes/                      # ExecutiveDashboardTab (Reportes Pro Max) + ReportesCharts (@tanstack/charts)
│   │   ├── equipo/                        # AdminTeamTab, EngineerProfileModal, ResguardoInlineForm
│   │   └── auth/                          # AuthScreen (@soyneto.com)
│   └── lib/
│       ├── bitacora-excel.js              # Generador ExcelJS dinámico (Normal + Complemento Jueves + G75)
│       ├── reportes-analytics.js          # Motor contable puro (Comprobación = Gasto Real, 0 doble conteo, conciliación y eficiencia)
│       ├── reportes-excel.js              # Exportador Excel Ejecutivo multi-pestaña (4 hojas)
│       ├── brand.js                       # Identidad de marca (`Neto Ops · Sureste`) y catálogo regional
│       ├── supabase.js                    # Cliente browser de Supabase
│       └── utils.js                       # `api()`, `hoy()` local, `calcularSemanaISO()`, `esFichaCompleta()`, ciclos Neto (`Lun–Dom`, `Dom–Sáb`, `Sáb–Sáb`, `Mar–Lun+1`)
├── vercel.json                            # Rewrites SPA (excluyendo /assets/* e /icons/*), Cache-Control no-store en HTML y headers de seguridad
├── data/                                  # Catálogo y respaldo local (tiendas.json, ingenieros.json sanitizado, backups/)
├── docs/
│   ├── ARQUITECTURA.md                    # Diagramas, 19 endpoints REST, caché SWR/Serverless y modelo de datos v2.1
│   ├── ROADMAP.md                         # Lo realizado, pendientes P0/P1, visión ERP e ideas futuras
│   └── INTEGRACION_BOT_SLACK.md           # Documentación del bot de Slack integrado
└── supabase/schema.sql                    # Esquema SQL de referencia
```

---

## 4. Reglas Inquebrantables para Agentes de IA (Guardrails)

1. **CERO secretos en el repositorio y respuestas sanitizadas:**
   - **NUNCA** guardar `slack_token`, `service_role`, ni llaves privadas en `data/ingenieros.json` u otros archivos versionados. En `server/api.js`, `sanitizarIngeniero()` elimina cualquier campo `*token*`/`*secret*` antes de serializar al cliente.
2. **Protección de coordenadas verificadas:**
   - Al importar catálogos semanales, **NUNCA** sobrescribir tiendas con `verificada: true` (especialmente las de Herwing). Preservar nombres originales de regiones (ej. `COATZA OLMECA`).
3. **Permisos estrictos (`isAdmin`):**
   - Solo `isAdmin` puede editar coordenadas, arrastrar pines, dar de alta/editar/borrar tiendas, borrar checklists de aperturas (`neto_delete_checklist`) o abrir `Equipo y Admin`.
   - Los `RESGUARDO` (ECO `0`) pertenecen a cada ingeniero y no deben editarse como tiendas públicas.
4. **Disciplina de Costo `$0` en Google Maps Platform:**
   - Optimización de rutas **100% local** (`Vecino más cercano + 2-Opt` en `server/distancias.js`) — **NO** activar `optimizeWaypointOrder`.
   - Consultar siempre memoria + `rutas_sureste.cache_distancias` antes de llamar a Routes API v2.
   - En Vercel Serverless, **siempre usar `await`** en `incrementApiUsageBatch` (`server/usage.js`).
   - En `MapCanvas.jsx`, conservar `internalUsageAttributionIds={['gmp_git_agentskills_v1']}` y el HUD superior unificado sin solapamientos en móvil.
5. **Fechas y Ciclos Operativos Tiendas Neto (CERO bugs UTC):**
   - **NUNCA** usar `new Date().toISOString().slice(0, 10)` para fechas de hoy en frontend (en México `-06:00` salta a mañana después de las 18:00 hrs). Usar siempre `hoy()` de `@/lib/utils`.
   - **Comprobación** soporta 3 rangos completos: `Lun–Dom` (7d), `Dom–Sáb` (7d) y `Sáb–Sáb` (8d). Nunca omitir Domingo ni en la tira ni en `guardarYPasarSiguienteDia`.
   - **Anticipo** usa `Mar–Dom + Lun (+1)` (ciclo Neto) o `Lun–Dom`; al estar en `Lun (+1)` no desplazar `fechaSemanaBase`.
   - **Excel Corporativo**: respetar celdas combinadas (`B12:B13`, `D12:D13`, `F12:F13`), `G75` = `COMPLEMENTOS`, `fullCalcOnLoad: true`, traspaso automático de odómetro y pestañas `COMPROBACION COMPLEMENTO` / `ANTICIPO COMPLEMENTO` cuando `esComplemento = true`.
6. **Build Vite 8 (Rolldown), UI shadcn y Vercel:**
   - **NO** agregar `manualChunks` separando `react`/`@radix-ui` en Vite 8 (Rolldown genera dependencias circulares). Mantener el code-splitting automático con `React.lazy` + `await import('exceljs')` y `target: 'es2020'`.
   - Usar **únicamente primitivos shadcn/ui** (`src/components/ui/*`), **0 `<input>/<select>/<textarea>` nativos**, **0 micro-fuentes `< 11px`**, y respetar `pointer-coarse` táctil + `text-base` en inputs móviles (anti-zoom iOS Safari).
   - En `vercel.json`, mantener `Cache-Control: no-cache, no-store, must-revalidate` en `/` y `/*.html`, y excluir `/assets/` e `/icons/` del rewrite SPA para evitar errores MIME `text/html` en módulos ES.
7. **Gestor de paquetes (`pnpm`) y flujo de entrega:**
   - Usar siempre **`pnpm`** (`pnpm-lock.yaml` es el lockfile único; **NO** usar `npm install` ni generar `package-lock.json`).
   - Correr `pnpm build` (0 errores), `git commit` + `git push origin main` (auto-despliega en Vercel) y verificar que el deployment quede `READY`.

---

## 5. Comandos Esenciales

```bash
# Instalar dependencias (gestor oficial: pnpm)
pnpm install

# Desarrollo local (Vite + API middleware en http://localhost:5173)
pnpm dev

# Build de producción (verificación obligatoria)
pnpm build

# Servidor local de producción (http://localhost:3000)
pnpm start

# Despliegue directo a producción en Vercel
pnpm dlx vercel --prod --yes

# Verificar salud de arranque y telemetría en producción
curl -sS https://ruteo-chiapas.vercel.app/api/usage
curl -sS -o /dev/null -w "HTTP %{http_code} | %{time_total}s\n" https://ruteo-chiapas.vercel.app/api/bootstrap
```

---

## 6. Documentación Relacionada

- **[`docs/ROADMAP.md`](docs/ROADMAP.md)** — Lo realizado (`v2.2`), pendientes prioritarios (`Solicitudes de Complemento`, RLS), visión ERP e ideas futuras.
- **[`docs/GRAFICAS_TANSTACK.md`](docs/GRAFICAS_TANSTACK.md)** — Guía técnica completa de TanStack Charts (`@tanstack/charts`), guardrails (`color` en raíz) y catálogo de gráficas.
- **[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md)** — Diagrama completo, endpoints REST, estrategia de caché SWR/Serverless y modelo de datos.
- **[`docs/INTEGRACION_BOT_SLACK.md`](docs/INTEGRACION_BOT_SLACK.md)** — Integración y flujo del bot de Slack.

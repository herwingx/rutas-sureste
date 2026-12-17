# AGENTS.md — Neto Ops · Sureste (`rutas-sureste`)

> **Guía maestra de contexto, arquitectura y reglas operativas para modelos de IA y desarrolladores.**
> Lee este archivo completo antes de proponer o ejecutar cambios en el repositorio.

---

## 1. Identidad del Proyecto

- **Nombre comercial / UI:** `Neto Ops · Sureste` (Suite modular ERP operativa para la región Sureste de Tiendas Neto).
- **Repositorio / Paquete:** `rutas-sureste` (`v2.0.0`, ESM puro `"type": "module"`).
- **Producción (Vercel):** `https://ruteo-chiapas.vercel.app`
- **Base de datos (Supabase):** Proyecto `dldttdqpcpdtribtgzsa`
  - Esquema principal: `rutas_sureste`
  - Esquema de aperturas: `neto_apertura` (aislado detrás de RPCs en `public`: `neto_list_checklists`, `neto_get_checklist`, `neto_upsert_checklist`, `neto_delete_checklist`).
- **Google Cloud Project (Maps Platform):** `25207807062`
  - APIs activas y autorizadas en la API Key: `Maps JavaScript API`, `Routes API v2`, `Places API (New)` (`places.googleapis.com`).
- **Administrador del sistema:** Herwing Eduardo Vázquez Macías (`@soyneto.com`).

---

## 2. Stack Tecnológico

| Capa | Tecnología | Notas clave |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite 8 + Tailwind CSS v4 (`@tailwindcss/vite`) | Sin TypeScript; JSX moderno; CSS v4 nativo sin PostCSS. |
| **UI / Iconos** | shadcn/ui (`@radix-ui/*`) + `@phosphor-icons/react` | Diseño Mobile-First 2026, cero scroll horizontal, dark/light mode. |
| **Mapas** | `@vis.gl/react-google-maps` + Google Routes API v2 + Places API (New) | Fallback gratuito a OpenStreetMap Nominatim (`/api/places-search`). |
| **Excel Corporativo** | `exceljs` (`src/lib/bitacora-excel.js`) | Genera `.xlsx` con hojas `COMPROBACION` y `ANTICIPO`, fórmulas vivas (`fullCalcOnLoad: true`) y celdas combinadas oficiales. |
| **Backend** | Node.js ESM nativo (`server/`) + Vercel Serverless (`api/index.js`) | Sin Express. Vite monta `server/api.js` en dev; Vercel enruta `/api/*` → `/api/index.js`. |
| **Persistencia** | Supabase (`@supabase/supabase-js`) + respaldo JSON local (`data/`) | Caché de tramos compartida en `rutas_sureste.cache_distancias`. |

---

## 3. Mapa de Carpetas y Módulos

```text
├── api/index.js                           # Entrypoint Vercel Serverless para /api/*
├── server/
│   ├── api.js                             # Router REST (18 endpoints /api/*)
│   ├── config.js                          # Variables de entorno + cliente supabaseServer
│   ├── db.js                              # Lectura/escritura dual Supabase + JSON local + backups
│   ├── distancias.js                      # Google Routes API v2 + caché central + 2-Opt local
│   ├── usage.js                           # Telemetría mensual de APIs (incrementApiUsageBatch)
│   ├── coords.js                          # Parser de coordenadas, DMS y URLs acortadas de Maps
│   └── index.js                           # Servidor HTTP nativo para producción local (pnpm start)
├── src/
│   ├── App.jsx                            # Estado global, layout adaptativo (Split-Map vs Full-Width ERP)
│   ├── app/
│   │   ├── AppRail.jsx                    # Barra lateral colapsable de escritorio (Suite ERP)
│   │   ├── BottomNav.jsx                  # Navegación inferior móvil (Mobile-First)
│   │   ├── AccountMenu.jsx                # Menú de perfil, tema y cierre de sesión
│   │   └── nav.js                         # Definición de módulos y permisos
│   ├── features/
│   │   ├── rutas/                         # RouteBuilderTab, MapCanvas, BitacoraGeneratorModal, HistoryAnalyticsTab
│   │   ├── aperturas/                     # AperturasModule (Hub-and-Spoke Master-Detail) + aperturas-data.js
│   │   ├── catalogo/                      # CoordinateAuditTab, NewStoreModal, EditStoreModal
│   │   ├── reportes/                      # ExecutiveDashboardTab (KPIs gasolina/km por semana/mes + CSV)
│   │   ├── equipo/                        # AdminTeamTab (Equipo, Bitácoras, Cobertura GPS, Consumo APIs) + EngineerProfileModal
│   │   └── auth/                          # AuthScreen (@soyneto.com)
│   └── lib/
│       ├── bitacora-excel.js              # Generador corporativo ExcelJS (Comprobación + Anticipo + G75 Complementos)
│       ├── brand.js                       # Identidad de marca y catálogo de estados/regiones
│       ├── supabase.js                    # Cliente browser de Supabase
│       └── utils.js                       # Helper `api()`, formatos MXN/fecha, alias regionales, Haversine
├── data/                                  # Catálogo y respaldo local (tiendas.json, ingenieros.json, backups/)
├── docs/
│   ├── ARQUITECTURA.md                    # Diagramas, endpoints REST y modelo de datos v2.0
│   ├── ROADMAP.md                         # Lo realizado, pendientes P0/P1, visión ERP e ideas futuras
│   └── INTEGRACION_BOT_SLACK.md           # Documentación del bot de Slack integrado
└── supabase/schema.sql                    # Esquema SQL de referencia
```

---

## 4. Reglas Inquebrantables para Agentes de IA (Guardrails)

1. **CERO secretos en el repositorio:**
   - **NUNCA** guardar `slack_token`, `service_role`, ni llaves privadas en `data/ingenieros.json` u otros archivos versionados (GitHub Push Protection bloquea el push). Al sincronizar desde Supabase hacia JSON local, filtrar siempre cualquier clave que contenga `token` o `secret`.
2. **Protección de coordenadas verificadas:**
   - Al importar o actualizar catálogos (Excel semanal de asignación), **NUNCA** sobrescribir coordenadas de tiendas con `verificada: true` (especialmente las de Herwing). Preservar los nombres originales de regiones (ej. `COATZA OLMECA`, no abreviar a `COATZA`).
3. **Permisos estrictos (`isAdmin`):**
   - Solo `isAdmin` puede editar coordenadas, arrastrar pines en el mapa, dar de alta/editar/borrar tiendas en el catálogo, eliminar checklists de aperturas (`neto_delete_checklist`), o abrir el panel `Equipo y Admin`.
   - Los `RESGUARDO` (ECO `0`) pertenecen a cada ingeniero y no deben editarse como tiendas públicas.
4. **Disciplina de Costo `$0` en Google Maps Platform:**
   - Mantener optimización de rutas **100% local** (`Vecino más cercano + 2-Opt` en `server/distancias.js`) — **NO** activar `optimizeWaypointOrder` (SKU de pago Pro).
   - Toda consulta de tramos debe consultar primero memoria y `rutas_sureste.cache_distancias` antes de llamar a Routes API v2.
   - En Vercel Serverless, **siempre usar `await`** para registrar telemetría (`incrementApiUsageBatch` en `server/usage.js`); los *fire-and-forget* sin `await` se cortan cuando la función Lambda termina.
   - Si se modifica código de Google Maps JS SDK (`MapCanvas.jsx`), conservar `internalUsageAttributionIds={['gmp_git_agentskills_v1']}` y el contraste calibrado para Dark Mode y Light Mode (incluyendo badges para `CEDIS` y `CROSS DOCK`).
5. **Calidad Frontend (0 deuda técnica):**
   - Mobile-First estricto y **cero scroll horizontal** en modales y tablas.
   - Usar clases válidas de **Tailwind CSS v4** (`wrap-break-word`, `min-w-16`, `py-0.5`, etc.) y sin imports sin usar.
   - Cualquier cambio en `BitacoraGeneratorModal.jsx` o `bitacora-excel.js` debe respetar las celdas corporativas (`B12:B13`, `D12:D13`, `F12:F13` combinadas, `G75` = `COMPLEMENTOS`, `fullCalcOnLoad: true`, traspaso automático de odómetro final de Comprobación → inicial de Anticipo).
6. **Flujo de entrega:**
   - Antes de dar por terminada cualquier tarea: correr `npm run build` (debe terminar con 0 errores), hacer `git commit` + `git push origin main`, y desplegar con `npx --yes vercel --prod --yes` si el cambio afecta producción.

---

## 5. Comandos Esenciales

```bash
# Desarrollo local (Vite + API middleware en http://localhost:5173)
npm run dev

# Build de producción (verificación obligatoria)
npm run build

# Servidor local de producción (http://localhost:3000)
npm start

# Despliegue directo a producción en Vercel
npx --yes vercel --prod --yes

# Verificar salud del endpoint de telemetría en producción
curl -sS https://ruteo-chiapas.vercel.app/api/usage
```

---

## 6. Documentación Relacionada

- **[`docs/ROADMAP.md`](docs/ROADMAP.md)** — Estado actual, todo lo construido, pendientes prioritarios, reglas de negocio del ERP y backlog de ideas.
- **[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md)** — Diagrama completo v2.0, referencia de los 18 endpoints REST, esquemas de Supabase y estructura del Excel corporativo.
- **[`docs/INTEGRACION_BOT_SLACK.md`](docs/INTEGRACION_BOT_SLACK.md)** — Integración y flujo del bot de Slack.

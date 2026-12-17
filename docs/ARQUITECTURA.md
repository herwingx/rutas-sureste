# Arquitectura Técnica y Referencia Interna — Neto Ops · Sureste (v2.0)

Este documento describe la arquitectura actual en producción de **Neto Ops · Sureste** (`rutas-sureste` v2.0), sus flujos de datos, la especificación completa de endpoints REST, los esquemas de Supabase y las estrategias de optimización para operar a costo `$0`.

---

## 1. Diagrama de Arquitectura General (v2.0)

```mermaid
flowchart LR
  subgraph Cliente["Frontend SPA (React 19 + Vite 8 + Tailwind v4)"]
    App["App.jsx (Layout Adaptativo)"]
    Rutas["features/rutas (Rutas + Mapa + Bitácora Excel)"]
    Aper["features/aperturas (Checklists Master-Detail)"]
    Cat["features/catalogo (Auditoría GPS Admin)"]
    Rep["features/reportes (Dashboard Ejecutivo)"]
    Adm["features/equipo (Admin + Consumo APIs)"]
    App --> Rutas
    App --> Aper
    App --> Cat
    App --> Rep
    App --> Adm
  end

  subgraph Serverless["Backend Node.js ESM (Vite Dev / Vercel /api/index.js)"]
    API["server/api.js (18 Endpoints REST)"]
    DIST["server/distancias.js (Routes v2 + 2-Opt)"]
    USAGE["server/usage.js (Telemetría Lote)"]
    DB["server/db.js (Dual Supabase + JSON)"]
    COORDS["server/coords.js (Parser URLs/DMS)"]
    API --> DIST
    API --> USAGE
    API --> DB
    API --> COORDS
  end

  subgraph Supabase["Supabase (dldttdqpcpdtribtgzsa)"]
    RS[("Schema: rutas_sureste\n(tiendas, ingenieros, historial_rutas,\nbitacoras_semanales, cache_distancias,\nconfiguracion)")]
    NA[("Schema: neto_apertura\n(checklists vía RPCs public)")]
  end

  subgraph Externos["Servicios Externos"]
    GMP["Google Maps Platform\n(Maps JS, Routes v2, Places New)"]
    OSM["OpenStreetMap Nominatim\n(Fallback gratuito Places)"]
  end

  Cliente <-->|"fetch('/api/*')"| API
  Cliente <-->|"Auth + Realtime/CRUD"| RS
  Aper <-->|"RPCs public.neto_*"| NA
  Rutas <-->|"Mapa + POIs"| GMP
  DIST <-->|"Solo tramos nuevos"| GMP
  DIST <-->|"Caché compartida"| RS
  USAGE -->|"await upsert mensual"| RS
  API -.->|"Fallback $0"| OSM
```

---

## 2. Modos de Ejecución (Dev, Local y Vercel)

El backend en [`server/api.js`](../server/api.js) es un middleware puro de Node.js sin frameworks externos, lo que permite tres modos de ejecución idénticos:

1. **Desarrollo (`npm run dev`)**: Vite (`http://localhost:5173`) intercepta `/api/*` mediante su middleware integrado y delega a `handleApiRequest(req, res)`.
2. **Producción Local (`npm start`)**: `vite build` compila `dist/` y [`server/index.js`](../server/index.js) sirve estáticos + `/api/*` en el puerto `3000`.
3. **Producción en la Nube (Vercel — `https://ruteo-chiapas.vercel.app`)**: [`vercel.json`](../vercel.json) reescribe `/api/(.*)` → [`api/index.js`](../api/index.js) (Serverless Function con `data/**` incluido) y `/(.*)` → `/index.html`.

---

## 3. Referencia Completa de Endpoints REST (`server/api.js`)

| Método | Ruta | Propósito |
| :--- | :--- | :--- |
| `GET` | `/api/config` | Devuelve `mapsKey`, parámetros de combustible por defecto y estado del motor de ruteo. |
| `GET` | `/api/usage` | Lee el conteo mensual real de APIs (`rutas_sureste.configuracion` clave `api_usage_YYYY_MM`) + conteo total de `cache_distancias`. |
| `POST` | `/api/usage` | Incrementa contadores de cliente (`dynamic_maps`, `places_autocomplete`, `places_details`) con `await` directo a Supabase. |
| `POST` | `/api/places-search` | Buscador gratuito de negocios/hoteles/POIs vía OpenStreetMap Nominatim (fallback cuando Places API no está disponible o sin resultado). |
| `GET` | `/api/tiendas` | Lista el catálogo completo de sucursales, CEDIS, Cross Dock y Resguardos. |
| `POST` | `/api/tiendas` | Da de alta una tienda nueva (normalizada en mayúsculas, con respaldo automático). |
| `PATCH` | `/api/tiendas` | Actualiza ficha o coordenadas de una tienda; si el GPS cambia > 1.1m, invalida selectivamente los tramos afectados en caché. |
| `DELETE` | `/api/tiendas` | Elimina una tienda previo respaldo en `data/backups/`. |
| `GET` | `/api/ingenieros` | Devuelve el directorio de ingenieros y sus fichas vehiculares (sin exponer tokens). |
| `PATCH` | `/api/ingenieros` | Actualiza datos vehiculares, tarjeta de gasolina, rendimiento, región o rol. |
| `POST` | `/api/ruta` | Calcula distancia real, tiempo y polilíneas por tramo usando caché central + Google Routes API v2; registra `routes_compute` y `cache_hits` en un solo lote `await`. |
| `POST` | `/api/optimizar` | Optimización local gratuita (*Vecino más cercano + 2-Opt*) sin activar SKU de pago en Google Maps. |
| `POST` | `/api/coords` | Resuelve coordenadas desde texto libre, DMS o enlaces acortados (`maps.app.goo.gl/...`). |
| `GET` | `/api/historial` | Obtiene rutas diarias guardadas en `historial_rutas`. |
| `POST` | `/api/historial` | Guarda o actualiza una ruta diaria en el historial. |
| `DELETE` | `/api/historial` | Elimina un registro del historial. |
| `GET` | `/api/bitacoras` | Lista las bitácoras semanales archivadas. |
| `POST` | `/api/bitacoras` | Archiva una bitácora semanal generada (Comprobación / Anticipo / Ambas). |
| `DELETE` | `/api/bitacoras` | Elimina una bitácora semanal archivada. |

---

## 4. Esquema de Base de Datos (Supabase)

### Esquema `rutas_sureste`
- **`tiendas`**: Catálogo maestro (`~395` registros: tiendas, `CEDIS`, `CROSS DOCK`, `RESGUARDO` con ECO `0`). Incluye `eco`, `ceco`, `region`, `estado`, `ingeniero`, `coords`, `verificada`, `fecha_verificacion`.
- **`ingenieros`**: Perfiles operativos, credenciales `@soyneto.com`, `auth_id`, `rol`, ficha vehicular (`automovil`, `placas`, `serie`, `rendimiento`, `costo_litro`, `tarjeta_gasolina`, `base_nombre`, `km_inicial_ultimo`).
- **`historial_rutas`**: Rutas diarias por ingeniero con paradas, desvíos, distancia total, litros e importe.
- **`bitacoras_semanales`**: Respaldo de bitácoras semanales (semana, año, odómetros, dispersión, complementos, días de comprobación/anticipo).
- **`cache_distancias`**: Caché global compartida de tramos (`clave` origen→destino, `metros`, `segundos`, `polyline`).
- **`configuracion`**: Pares clave-valor JSONB (`permitir_registros`, `api_usage_YYYY_MM`, etc.).

### Esquema `neto_apertura` (vía RPCs en `public`)
- `neto_list_checklists` — Lista checklists de apertura con progreso.
- `neto_get_checklist` — Obtiene el detalle completo de un checklist (Rack, Gerente, Caja 1, Caja 2, Radio, Cierre, Equipos y Red).
- `neto_upsert_checklist` — Crea o sincroniza cambios en tiempo real.
- `neto_delete_checklist` — Elimina un checklist de prueba o cancelado (restringido a Admin en UI).

---

## 5. Estrategia de Costo `$0` y Telemetría Serverless

1. **Caché de dos niveles**: Memoria local + `rutas_sureste.cache_distancias` en Supabase. Antes de invocar Routes API v2, `calcularRuta()` hace un `SELECT ... IN (...)` por lote para todos los tramos de la ruta.
2. **Telemetría segura en Vercel**: En funciones Serverless, las promesas sin `await` se cancelan al enviar la respuesta HTTP. Por ello, `calcularRuta()` acumula `routes_compute` y `cache_hits` y ejecuta un único `await incrementApiUsageBatch(...)` al finalizar.
3. **Cuotas gratuitas monitoreadas en Admin**:
   - `Dynamic Maps`: 10,000 / mes (Essentials)
   - `Routes API`: 10,000 / mes (Essentials)
   - `Places Autocomplete`: 10,000 / mes (Essentials)
   - `Places Details`: 5,000 / mes (Pro)

---

## 6. Generación del Excel Corporativo (`src/lib/bitacora-excel.js`)

- Genera un libro `.xlsx` con `workbook.calcProperties.fullCalcOnLoad = true` para que Excel recalcule todas las fórmulas al abrirse.
- Soporta 3 modos: `comprobacion`, `anticipo` y `ambas` (2 pestañas en el mismo archivo).
- **Celdas críticas**:
  - Cabeceras de odómetro combinadas: `B12:B13`, `D12:D13`, `F12:F13`.
  - Traspaso automático: El kilometraje final calculado de `COMPROBACION` alimenta el kilometraje inicial de `ANTICIPO`.
  - Finanzas: `Dispersión ($)` y `Complemento ($)` mapeado directamente a la celda `G75` (`COMPLEMENTOS`).

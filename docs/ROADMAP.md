# Roadmap, Backlog y Registro de Evolución — Neto Ops · Sureste

> **Última actualización:** Diciembre 2026 · **Versión en producción:** `v2.2.0` (`https://ruteo-chiapas.vercel.app`)

---

## 1. Lo Realizado (v2.1 – v2.2 — En Producción)

### Reportes Pro Max + TanStack Charts (`v2.2`)
- [x] **Motor Contable Puro (`src/lib/reportes-analytics.js`)**: Separación estricta `Comprobación = Gasto Real` vs `Anticipo = Presupuesto` (cero doble conteo), cálculo de varianza (`Δ $`, `Δ km`, `Δ %`), `% de precisión de planeación`, cruce con `bitacoras_semanales` para **Saldo Neto en Tarjeta** (`Dispersión + Complementos − Real`), y alertas de días pendientes de comprobar / rutas no planeadas / sobregiros.
- [x] **Gráficas Interactivas con TanStack Charts (`@tanstack/charts`)**: `GraficaConciliacionSemanal` (barras agrupadas Anticipo vs Comprobación), `GraficaRankingEquipo` (barras horizontales de gasto real) y `GraficaDesviacionSemanal` (barras divergentes Ahorro vs Sobregiro desde `$0`), 100% responsivas, tree-shakeable y documentadas en `docs/GRAFICAS_TANSTACK.md`.
- [x] **Filtros Multi-Rango y 4 Vistas**: Presets (`Esta semana`, `Sem. pasada`, `4 sem.`, `Mes`, `Mes pasado`, `90 días`, `Año`, `Todo`) + **rango libre `Desde – Hasta`** + filtro por **Región** e **Ingeniero**, organizadas en `Resumen y Gráficas`, `Conciliación` (Semanal/Diaria paginada), `Equipo y Eficiencia` (`$/tienda`, `km/tienda`, `tiendas/día`) y `Tiendas y Cobertura`.
- [x] **Excel Ejecutivo Multi-Pestaña (`src/lib/reportes-excel.js`)**: Descarga `.xlsx` gerencial con 4 pestañas formateadas (`Resumen KPIs`, `Conciliacion Semanal`, `Equipo y Eficiencia`, `Detalle Diario`) además de CSV conciliado.

### Multi-Ingeniero, Resguardos Inline, Historial Data Table y Ciclo Anticipo (`v2.2`)
- [x] **Aislamiento Estricto Multi-Ingeniero**: Historial, bitácoras guardadas, base/resguardo y exportación Excel aislados por propietario en `BitacoraGeneratorModal`, `bitacora-excel.js`, `AdminTeamTab`, `EngineerProfileModal` y `HistoryAnalyticsTab`; eliminados todos los fallbacks personales hardcodeados.
- [x] **Alta Inline de `RESGUARDO` Personal (`POST /api/mi-resguardo` + `ResguardoInlineForm`)**: Cada ingeniero puede registrar su propio resguardo (link de Google Maps o coordenadas) desde Onboarding, Mi Ficha o AdminTeamTab.
- [x] **Historial como Data Table shadcn/ui + `Pagination`**: Nuevo primitivo oficial `src/components/ui/pagination.jsx`, tabla escaneable en escritorio + tarjetas compactas en móvil, KPIs reactivos al filtro, sucursales frecuentes clicables y paginación consolidada al pie (`10 / 20 / 50`).
- [x] **Ciclo Anticipo `Mar–Lun` sin arrastre**: `incluirLunesOlvido` ya no se persiste en `localStorage` ni se activa automáticamente al cambiar de semana, evitando arrastrar el `Lun+1` de la semana anterior.

### Rendimiento, Arranque Instantáneo y Resiliencia Serverless
- [x] **Code-Splitting real (Vite 8 / Rolldown, `es2020`)**: `exceljs` (`930 kB`) cargado dinámicamente solo al exportar + 9 módulos/modales en `React.lazy` con `<Suspense>` (reducción >57% del bundle inicial).
- [x] **Arranque en `0 ms` + Caché SWR + Hidratación Síncrona de Ruta del Día**: Hidratación síncrona de sesión cacheada (timeout `2.5s`), snapshot `ruteo.bootstrap.v1` actualizado al guardar/borrar, hidratación instantánea de la ruta guardada de hoy (Comprobación con fallback a Anticipo) y revalidación en caliente al llegar `GET /api/bootstrap` sin pisar ediciones del usuario.
- [x] **Concurrencia Multi-Usuario y Cero Doble Recálculo**: Caché caliente en memoria (`30s`) para `tiendas`, `ingenieros` e `historial` (con filtros opcionales `?ingeniero=&limit=`), preservación de `encodedPolyline` en ventana activa (`<= 21 días` y Anticipos) con verificación por firma de coordenadas (`firmaPuntosRuta`) para evitar `POST /api/ruta` redundantes al cambiar de día o abrir la app, límite de 150 rutas recientes, timeout `4.5s`–`6s` a Supabase con fallback local y sanitización `sanitizarIngeniero()`.
- [x] **Caché HTTP y Seguridad (`vercel.json` + `main.jsx`)**: `no-cache, no-store` en HTML, exclusión de `/assets/*` en rewrites SPA, auto-reload ante `vite:preloadError` y headers HTTP de seguridad (`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`).

### UX/UI Mobile-First Nativo iOS/Android 2026 + 100% shadcn/ui
- [x] **Navegación ERP Adaptativa**: `AppRail.jsx` colapsable + `BottomNav.jsx` nativo con glassmorphism (`backdrop-blur-xl`), indicador pill activo y `pb-safe`.
- [x] **Estandarización Total shadcn/ui**: `0` botones/tablas/inputs/selects/textareas nativos fuera de `src/components/ui/`, `0` micro-tipografías `< 11px`, todos los primitivos con objetivos táctiles `pointer-coarse:min-h-11` y prevención de auto-zoom en iOS Safari (`text-base`).
- [x] **Auditado visualmente** en `320px`, `344px`, `390px`, `768px` y `1440px`: HUD del mapa unificado sin solapamientos en móvil, selector `Comprobación / Anticipo` y `DatePicker` adaptativos sin recortes.
- [x] **Estados de Carga 2026**: App-Shell Skeleton en arranque (`0 CLS`), `ModuleSkeleton` en pestañas lazy y barra de progreso + shimmers en el dock de cálculo de rutas.

### Ruteo, Fechas Operativas, Mapas PLUS y Bitácora Excel
- [x] **Fechas 100% Locales (Cero bugs UTC `-06:00`)**: Eliminados todos los `toISOString().slice(0, 10)` del cliente; soporte completo de Domingo en `obtenerFechaInicialModo` y `guardarYPasarSiguienteDia`; preservación de semana y variante al cambiar `Comprobación ↔ Anticipo` y protección de `Lun (+1)`.
- [x] **Rangos Flexibles de Semana**: `Lun–Dom` (7d), `Dom–Sáb` (7d) y `Sáb–Sáb` (8d) en Comprobación; `Mar–Dom + Lun (+1)` y `Lun–Dom` en Anticipo.
- [x] **Bitácora Excel Normal + Complemento Jueves**: Semana libre (`1–53`), botón `Mostrar todas las fechas`, campo `Complemento ($)` en `G75` y switch **`Normal` | `Complemento (Jue)`** que genera pestañas `COMPROBACION COMPLEMENTO` y `ANTICIPO COMPLEMENTO`.
- [x] **Google Maps PLUS `$0` + Monitor de Consumo Real**: Caché central (`620+` tramos), optimización local `2-Opt`, navegación 1-tap, filtro `Mías (N)` / `Todas`, flechas direccionales + tramo de regreso verde, Places API (New) + Nominatim fallback y telemetría mensual `await incrementApiUsageBatch` en **Equipo y Admin → Consumo APIs**.
- [x] **Catálogo + Regiones/Zonas Dinámicas (`GET/POST /api/regiones-zonas`) + Aperturas + Bot Slack/Telegram**: Permisos estrictos `isAdmin`, preservación de coordenadas verificadas, `RegionZonaSelects` compartido entre Catálogo y Aperturas, Hub-and-Spoke en Aperturas con borrado Admin (`neto_delete_checklist`) y `rutas_sureste.visitas_campo` + `bot_credenciales`.

---

## 2. Pendientes Prioritarios (Corto Plazo)

### P0 — Flujo de Solicitudes de Complemento de Gasolina (Jueves)
- [ ] **Roles granulares en Supabase**: Evolucionar `rol` en `rutas_sureste.ingenieros` a `campo` | `jefe_directo` | `gastos` | `admin`.
- [ ] **Tabla `rutas_sureste.solicitudes_complemento`**: Solicitud del ingeniero el jueves (semana, monto solicitado, motivo, rutas adjuntas) → Bandeja de aprobación del **Jefe Directo** (aprobar/ajustar/rechazar) → Cola de dispersión para **Lic. de Gastos** (al marcar dispersada, suma automático a `G75` `Complemento ($)`).
- [x] **Clonar semana completa de Anticipo → Comprobación**: Botón de 1 clic (`Clonar semana`) para copiar todos los días planeados de la semana a Comprobación sin gastar Google Maps APIs y solo editar desvíos o tiendas saltadas.

### P1 — Seguridad y Higiene Operativa
- [ ] **Ejecutar hardening RLS en Supabase**: Aplicar `neto_apertura/supabase/harden_after_bot_service_role.sql` y restringir políticas `anon` para exigir `authenticated` o `service_role`.
- [ ] **Excluir `RESGUARDO` (ECO `0`) de KPIs de conteo de tiendas**: Mostrar tiendas reales operativas (ej. `71` reales para Herwing en lugar de `72`).
- [ ] **Promoción 1-Clic de Apertura (100%) → Catálogo**: Botón Admin al completar una apertura para darla de alta directo en `rutas_sureste.tiendas`.

---

## 3. Visión ERP Administrativo (Mediano Plazo — Fase 3: 100% Web sin Excel)

- [ ] **Semana Operativa como entidad central (`semanas_operativas` + `rutas_dia`)**: Migrar del modelo de días sueltos orientados a Excel a una **Agenda Semanal Viva** con flujo de estados (`borrador` → `anticipo_enviado` → `en_comprobacion` → `cerrada` → `aprobada` → `dispersada`), vista comparativa lado a lado **Anticipo vs. Comprobación**, cierre y aprobación directa en web (dejando el Excel solo como respaldo histórico).
- [ ] **Comprobación 100% Web + Cruce de Asistencias**: Validar cada tienda visitada contra huella biométrica; saltar automáticamente tramos sin huella y permitir justificación con foto de evidencia + motivo (sin luz/internet/biométrico dañado). Bloqueo de edición post-cierre salvo autorización de Admin.
- [ ] **Inventario CEDIS y Dispersión de Equipos**: Almacén central en CEDIS → traspaso a resguardo individual del ingeniero → trazabilidad por número de serie en tienda instalada (ECO/CECO/fecha/ticket) y retornos dañados.

---

## 4. Ideas de Alto Impacto (Backlog Futuro)

| Prioridad | Feature | Valor de Negocio |
| :---: | :--- | :--- |
| **Alta** | **Modo Offline / PWA Field Mode** | Consultar rutas del día, llenar checklists de Aperturas y tomar evidencia sin señal en sierra/selva, sincronizando al reconectar. |
| **Alta** | **OCR con Gemini (Odómetro + Tickets)** | Extraer kilometraje, litros e importe directo de fotos del tablero y tickets de gasolina para auditar discrepancias al instante. |
| **Media** | **Alertas de Rendimiento y Desvíos** | Avisar a Administración si una semana supera `+25%` el promedio histórico o si el rendimiento `km/L` sale de rango. |
| **Media** | **Notificaciones Slack / WhatsApp** | Aviso automático al Jefe Directo los jueves por solicitudes de complemento y recordatorio de cierre los lunes. |
| **Media** | **Mantenimiento Vehicular por Odómetro** | Alertas automáticas cada `10,000 km`, seguro, verificación y llantas usando el odómetro semanal real. |

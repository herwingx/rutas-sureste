# Roadmap, Backlog y Registro de Evolución — Neto Ops · Sureste

> **Última actualización:** Diciembre 2026 · **Versión en producción:** `v2.0.0` (`https://ruteo-chiapas.vercel.app`)

---

## 1. Lo Realizado (v2.0 — En Producción)

### Plataforma y UX/UI 2026 (Suite Modular ERP)
- [x] **Navegación ERP Adaptativa**: `AppRail.jsx` colapsable en escritorio + `BottomNav.jsx` mobile-first + layout inteligente (Split-Map en Rutas/Catálogo y Full-Width en Aperturas/Reportes/Admin).
- [x] **Sistema de Color Dark/Light Calibrado**: Tema oscuro y claro en toda la UI y en Google Maps (etiquetas, pines no seleccionados, rutas activas y distinción visual para **CEDIS** y **Cross Dock**).
- [x] **Cero scroll horizontal** en modales y tablas en móvil y escritorio (`BitacoraGeneratorModal`, `Dialog`, `AdminTeamTab`).

### Ruteo, Mapas y Google Maps PLUS (Costo `$0`)
- [x] **Motor Routes API v2 + Caché Central en Supabase**: Más de `620` tramos carreteros cacheados y compartidos entre todos los ingenieros (`rutas_sureste.cache_distancias`).
- [x] **Optimización Local Gratuita (`2-Opt`)**: Reordenamiento óptimo sin usar SKU de pago.
- [x] **Navegación 1-Tap `$0`**: Botón para abrir la ruta completa directamente en la app nativa de Google Maps.
- [x] **Buscador de Negocios / Hoteles / POIs**: Google Places API (New) habilitada en GCP (`places.googleapis.com`) + clic directo en POIs del mapa para agregar desvíos + fallback gratuito a OpenStreetMap Nominatim (`/api/places-search`).
- [x] **Monitor de Consumo de APIs en Vivo**: Telemetría mensual persistida en Supabase (`server/usage.js` + `incrementApiUsageBatch` con `await` para Vercel Serverless) visible en **Equipo y Admin → Consumo APIs**.

### Bitácora Corporativa de Combustible (Excel `.xlsx`)
- [x] **Generador Oficial ExcelJS (`src/lib/bitacora-excel.js`)**: Hojas `COMPROBACION` y `ANTICIPO` con fórmulas vivas (`fullCalcOnLoad: true`), cabeceras de odómetro combinadas (`B12:B13`, `D12:D13`, `F12:F13`) y traspaso automático de kilometraje final → inicial.
- [x] **Edición en vivo de datos vehiculares**: Rendimiento (`km/L`), costo por litro y región editables desde el modal de bitácora.
- [x] **Semana Libre y Cobertura Completa**: Selector de semana libre (`1–53`), días **Lunes a Domingo + Lunes siguiente**, botón **`Mostrar todas las fechas`** para incluir rutas fuera de rango (sábados/domingos o cambios de ruta) y campo **`Complemento ($)`** mapeado directo a la celda `G75`.

### Catálogo, Aperturas y Administración
- [x] **Sincronización Catálogo Semana 49**: `395` registros totales en Supabase (`rutas_sureste.tiendas`), preservando el 100% de las coordenadas verificadas de Herwing, alta de 11 tiendas nuevas, promoción de aperturas y alta del ingeniero `RUBEN BALCAZAR RODRIGUEZ`.
- [x] **Control de Permisos (`isAdmin`)**: Edición de coordenadas, arrastre de pines, alta/edición/borrado de tiendas y borrado de aperturas restringidos exclusivamente a Administradores.
- [x] **Módulo de Aperturas Integrado (`src/features/aperturas/`)**: Migrado desde `neto-apertura` con arquitectura Hub-and-Spoke Master-Detail, filtros `Activas` / `Archivadas (100%)` / `Todas` y borrado Admin vía RPC `neto_delete_checklist`.
- [x] **Dashboard Ejecutivo de Reportes (`ExecutiveDashboardTab.jsx`)**: Métricas de gasto de gasolina y kilometraje por semana ISO / mes, ranking de gasto por ingeniero y exportación a CSV.

---

## 2. Pendientes Prioritarios (Corto Plazo)

### P0 — Flujo de Solicitudes de Complemento de Gasolina (Jueves)
Regla de negocio acordada para cuando el anticipo semanal no alcanza por cambios de ruta o emergencias (comprobación Lun–Vie, o Sáb/Dom anterior hasta Lun siguiente):
- [ ] **Roles granulares en Supabase**: Evolucionar `rol` en `rutas_sureste.ingenieros` a `campo` | `jefe_directo` | `gastos` | `admin`.
- [ ] **Tabla `rutas_sureste.solicitudes_complemento`**:
  - Campos: `id`, `ingeniero_id`, `semana`, `anio`, `monto_solicitado`, `monto_aprobado`, `motivo`, `rutas_adjuntas` (JSONB), `estado` (`pendiente_jefe` → `aprobado_jefe` → `dispersado` | `rechazado`), `jefe_id`, `jefe_comentario`, `jefe_fecha`, `gastos_id`, `folio_dispersion`, `dispersado_fecha`.
- [ ] **Flujo de 3 pasos en la UI**:
  1. **Ingeniero de campo (jueves)**: Solicita complemento con cálculo sugerido (*real acumulado + proyección al lunes − anticipo*), motivo y evidencia.
  2. **Jefe Directo (Coordinador / Regional)**: Bandeja de aprobación con opción de aprobar, ajustar monto o rechazar con comentario.
  3. **Lic. de Gastos / Administración**: Cola filtrada solo con solicitudes autorizadas por Jefe Directo; al marcar como **Dispersada**, el monto se suma automáticamente al campo `Complemento ($)` (`G75`) de la semana del ingeniero.

### P1 — Seguridad y Higiene Técnica
- [ ] **Ejecutar hardening RLS en Supabase**: Aplicar `neto_apertura/supabase/harden_after_bot_service_role.sql` y restringir políticas `anon` en `rutas_sureste.ingenieros` y `neto_list_checklists` para exigir sesión autenticada (`authenticated`) o `service_role`.
- [ ] **Excluir `RESGUARDO` (ECO `0`) de KPIs de tiendas**: Ajustar contadores de catálogo/cobertura para mostrar las tiendas reales operativas (ej. `71` reales para Herwing en lugar de `72` contando su base).
- [ ] **Promoción 1-Clic de Apertura → Catálogo**: Al completar un checklist de apertura al `100%`, ofrecer botón Admin para crear/activar automáticamente la tienda en `rutas_sureste.tiendas` con sus datos de ECO, CECO y GPS.

---

## 3. Visión ERP Administrativo (Mediano Plazo — Fase 3)

Objetivo: Escalar `Neto Ops · Sureste` a un **ERP multi-área** usable por Soporte Técnico, Mantenimiento, Coaches, Regionales, Territoriales y Administración, eliminando el trabajo manual en Excel.

### Módulo A: Comprobación 100% Web + Cruce de Asistencias
- [ ] **Integración / Cruce con Web de Asistencias**:
  - Validar automáticamente cada tienda de la ruta contra el registro de huella biométrica del ingeniero.
  - **Regla de negocio**: Si no existe registro de huella en una tienda planeada en el anticipo, el tramo de esa tienda **se salta automáticamente** en la comprobación (recalculando la ruta hacia la siguiente tienda con huella válida).
  - **Excepciones con evidencia**: Permitir justificar falta de huella (sin luz, sin internet, tienda cerrada, biométrico dañado) adjuntando **foto de evidencia + motivo**, sujeto a validación del Jefe Directo / Gastos.
- [ ] **Bloqueo de edición post-comprobación**: Una vez enviada/cerrada una semana, la ruta queda en solo lectura; únicamente un `admin` puede habilitar permiso temporal de edición con bitácora de auditoría.
- [ ] **Reportes Administrativos Avanzados**: Gasto neto de gasolina por semana/mes/región/área/rol, comparativa *Anticipo vs. Comprobado*, ranking de mayor consumo y exportación directa a layout contable.

### Módulo B: Inventario CEDIS y Dispersión de Equipos
- [ ] **Almacén Central (CEDIS)**: Control de inventario maestro administrado por el ingeniero de soporte en CEDIS (lectores, impresoras térmicas, radios, cajas, switches, etc. con número de serie y estatus).
- [ ] **Dispersión a Ingenieros de Campo**: Flujo de traspaso `CEDIS → Resguardo del Ingeniero` con acuse digital de recepción.
- [ ] **Trazabilidad en Tienda**: Cuando un ingeniero instala o reemplaza un equipo en una sucursal (o en una Apertura), el sistema descuenta el equipo de su resguardo individual y registra exactamente **en qué tienda (ECO/CECO), fecha y ticket quedó instalado** (y el retorno del equipo dañado a CEDIS).

---

## 4. Ideas y Features Interesantes (Backlog de Alto Impacto)

| Prioridad | Feature | Valor de Negocio |
| :---: | :--- | :--- |
| **Alta** | **Modo Offline / PWA Field Mode** | En zonas de sierra/selva de Chiapas sin señal, permitir consultar la ruta del día, llenar el checklist de Aperturas y tomar evidencia offline, sincronizando automáticamente al recuperar conexión. |
| **Alta** | **Foto de Odómetro + Escaneo de Ticket (OCR con Gemini)** | Subir foto del tablero al iniciar/cerrar semana y tickets de gasolina; la IA extrae automáticamente kilometraje, litros, precio por litro e importe, detectando discrepancias al instante. |
| **Media** | **Alertas de Rendimiento y Desvíos Anómalos** | Notificar a Administración si una semana supera el `+25%` del gasto promedio histórico del ingeniero o si el rendimiento real (`km/L`) cae fuera del rango del vehículo. |
| **Media** | **Notificaciones Push / Slack / WhatsApp** | Aviso automático al Jefe Directo cuando cae una solicitud de complemento el jueves, y recordatorio al ingeniero los lunes para cerrar comprobación. |
| **Media** | **Historial de Mantenimiento Vehicular** | Aprovechando que ya capturamos el odómetro semanal real, disparar alertas automáticas de servicio cada `10,000 km`, verificación, seguro y cambio de llantas por placa. |
| **Baja** | **Comparador de Costos de Hotel / Viáticos** | Registrar hospedajes y viáticos por corredor carretero junto con los POIs de hoteles guardados para presupuestar giras foráneas completas. |

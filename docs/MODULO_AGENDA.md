# Módulo de Agenda Semanal (`Neto Ops · Sureste`)

> **Fuente Única de Verdad en la Web con exportación Excel desacoplada.**
> Diseñado para operar 100% desde la plataforma web/móvil y permitir la transición limpia hacia **cero archivos Excel** sin deuda técnica.

---

## 1. Visión y Arquitectura

El módulo **Agenda Semanal** enlaza las rutas registradas en la Bitácora de Gasolina (`rutas_sureste.rutas_historial`) con el plan de actividades diarias de cada ingeniero de Soporte Geografía:

- **Operación Web-First:** cada ingeniero planea su semana, sincroniza sus tiendas/km desde la Bitácora (`Anticipo`, `Comprobación` o `Combinado`), captura `ACTIVIDAD PROGRAMADA`, `DETALLE`, semáforo (`STATUS`) y `COMENTARIOS`, agrega `ADICIONALES Y DESVIOS` en campo y gestiona el bloque de 12 tareas administrativas de sábado.
- **Auto-guardado inteligente y ligero en la nube:** cada cambio se respalda en `localStorage` en `0 ms` y se sincroniza con Supabase tras `5 s` de inactividad (debounce) para minimizar escrituras en el plan gratuito; además, los cambios individuales de semáforo disparan un `PATCH /api/agendas/actividad` de una sola fila (con botón manual **Guardar en nube** y guardado previo a descargar Excel).
- **Tablero "Agenda del Equipo":** vista semanal consolidada para coordinación y administradores con `% de cumplimiento`, filtro por estatus (`Incompleto`, `No realizado`, `Pendiente`, `Completo`), acceso directo al editor y descarga individual de `.xlsx`.
- **Excel como adaptador de salida desacoplado (`src/lib/agenda-excel.js`):** carga `exceljs` dinámicamente solo al exportar y replica fielmente el formato corporativo `Agenda Semanal YYYY - SEMANA XX.xlsx`. Cuando la operación deje de requerir Excel, basta con retirar el botón de exportación sin modificar el modelo de datos ni los reportes.

---

## 2. Modelo de Datos Normalizado (Supabase · esquema `rutas_sureste`)

Arquitectura **Maestro-Detalle** con borrado en cascada (`ON DELETE CASCADE`) para permitir consultas SQL directas por tienda (`ECO`), por estatus y por periodo sin parsear JSONs:

### 2.1 Cabecera semanal: `rutas_sureste.agendas_semanales`
| Columna | Tipo | Descripción |
| :--- | :--- | :--- |
| `id` | `text PK` | Identificador determinista `${ingeniero}-${anio}-W${semana}` |
| `ingeniero` | `text NOT NULL` | Nombre completo del ingeniero |
| `region_soporte` | `text NOT NULL` | Región de soporte (ej. `TUXTLA`) |
| `anio`, `semana` | `integer NOT NULL` | Año y semana ISO (`UNIQUE (ingeniero, anio, semana)`) |
| `fuente` | `text` | `combinado` \| `anticipo` \| `comprobacion` |
| `incluir_domingo` | `boolean` | Si se incluye el bloque de domingo |
| `incluir_admin_sabado` | `boolean` | Si se incluye el checklist de 12 actividades de sábado |
| `total_visitas`, `total_km` | `integer` / `numeric` | Totales semanales de visitas de campo y kilómetros |
| `total_completas`, `total_incompletas`, `total_no_realizadas`, `total_pendientes` | `integer` | Contadores de semáforo calculados en servidor |
| `dias` | `jsonb` | Respaldo estructural de los 7 bloques diarios |
| `updated_at` | `timestamptz` | Última actualización |

### 2.2 Detalle normalizado: `rutas_sureste.agenda_actividades`
Cada parada, desvío o actividad administrativa es una fila independiente y consultable:

| Columna | Tipo | Descripción |
| :--- | :--- | :--- |
| `id` | `text PK` | Identificador único de la actividad |
| `agenda_id` | `text FK` | Referencia a `agendas_semanales(id) ON DELETE CASCADE` |
| `ingeniero`, `anio`, `semana`, `fecha`, `dia_semana` | varios | Dimensiones temporales y de responsable |
| `seccion` | `text CHECK` | `'programada'` \| `'adicional'` \| `'admin_sabado'` |
| `orden` | `integer` | Posición dentro de la sección del día |
| `region_sop`, `region_ope`, `eco`, `tienda` | `text` | Identificación operativa de la sucursal o punto |
| `km`, `km_texto` | `numeric` / `text` | Kilómetros reales del tramo (o `'N/A'` en tareas administrativas) |
| `actividad`, `detalle` | `text` | Tipo de actividad programada y descripción específica |
| `status` | `text CHECK` | `'pendiente'` \| `'completo'` \| `'incompleto'` \| `'no_realizado'` |
| `comentarios` | `text` | Justificación obligatoria para incompleto / no realizado |
| `origen_bitacora` | `boolean` | Indica si proviene de la sincronización con Bitácora |

**Índices creados:**
- `idx_agenda_act_semana (anio DESC, semana DESC, ingeniero, fecha, seccion, orden)` — carga rápida por semana.
- `idx_agenda_act_eco (eco, fecha DESC) WHERE eco NOT IN ('-', 'N/A', '0')` — historial de visitas por tienda.
- `idx_agenda_act_status (anio DESC, semana DESC, status)` — tablero de cumplimiento e incidencias.

---

## 3. Endpoints REST (`server/api.js` + `server/db.js`)

| Método y Ruta | Descripción |
| :--- | :--- |
| `GET /api/agendas?anio=2026&semana=25&ingeniero=...` | Devuelve cabeceras semanales filtradas junto con sus filas normalizadas `actividades[]`. |
| `GET /api/agendas?eco=609` | Devuelve las últimas 100 actividades históricas registradas para esa tienda (`ECO`). |
| `POST /api/agendas` | Upsert atómico de la cabecera semanal (`agendas_semanales`) + reemplazo limpio de sus filas en `agenda_actividades`, calculando KPIs de semáforo en servidor. |
| `PATCH /api/agendas/actividad` | Actualización rápida de una sola fila en `agenda_actividades` (estatus, comentarios, detalle, km). |
| `DELETE /api/agendas` | Elimina la agenda semanal (borra en cascada todas sus filas en `agenda_actividades`). |

---

## 4. Contrato del Exportador Excel (`src/lib/agenda-excel.js`)

- Archivo generado: `Agenda Semanal <AÑO> - SEMANA <N>.xlsx`, pestaña `SEMANA <N>`.
- Encabezado corporativo azul (`A1:L1`), datos del ingeniero (`D2:I4`) y leyenda de semáforo (`K2:L4`: `Completo = 2`, `Incompleto = 1`, `No Realizado = 0`).
- Formato condicional `iconSet: '3Symbols'` con umbrales numéricos (`0`, `1`, `2`) y `showValue: false` en la columna `L` de datos.
- Banner naranja por día con fecha real en Excel y fórmulas en cascada (`=B6+1`, etc.).
- Lunes a Viernes incluyen subsección `ADICIONALES Y DESVIOS`; Sábado incluye visitas de campo + bloque `TRABAJO ADMINISTRATIVO`.

---

## 5. Ruta de Migración a 100% Web (Retiro de Excels)

1. **Fase Actual (Transición):** los ingenieros trabajan en la web (`Rutas` + `Agenda`), todo se normaliza en Supabase y se sigue descargando el `.xlsx` para entregar a administración/coordinación.
2. **Fase 2 (Visibilidad Directa):** coordinación consulta directamente **Agenda del Equipo** y **Reportes** en la web; los KPIs de cumplimiento (`% Completo`, desvíos, visitas por ECO) se conectan al tablero ejecutivo (`ExecutiveDashboardTab`).
3. **Fase 3 (Cero Excels):** una vez adoptada la consulta web, los botones de exportación `.xlsx` de Bitácora y Agenda quedan solo como respaldo histórico/auditoría opcional.

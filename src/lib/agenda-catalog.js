/**
 * @fileoverview Catálogo de actividades y utilidades de normalización para la Agenda Semanal Web.
 * Reemplaza a `agenda-excel.js` al migrar el módulo de Agenda 100% a web con soporte multi-actividad.
 */

/** Catálogo estándar de actividades de campo para la agenda semanal. */
export const ACTIVIDADES_PROGRAMADAS = [
  'MANTENIMIENTO PREVENTIVO',
  'MANTENIMIENTO CORRECTIVO',
  'APERTURA',
  'INSTALACION / MIGRACION',
  'ATENCION DE INCIDENCIA',
  'CAMBIO DE EQUIPO',
  'CABLEADO / RED',
  'LEVANTAMIENTO / FACTIBILIDAD',
  'INVENTARIO / AUDITORIA',
  'OTRA',
];

/**
 * Plantilla estándar de actividades administrativas de sábado.
 */
export const TAREAS_ADMIN_SABADO = [
  'REUNION COORDINACION',
  'CAPTURA DE GASTOS Y ACTUALIZACION DE DRIVE GOOGLE',
  'ACTUALIZACION DE ARCHIVO ULTIMAS VISITA',
  'ACTUALIZACION DE INVENTARIO TIENDA',
  'ACTUALIZACION DE INVENTARIO FOTOGRAFICO EN REPOSITORIO',
  'SOLICITUD DE DISPERSION DE GAS',
  'AGENDA SEMANAL',
  'PROYECTO ESPECIAL',
  'CAPTURA EN EL FORMATO DE DISPERSION DE EQUIPO',
  'CIERRE DE REPORTES ZENDESK',
  'ENVIO DE FACTIBILIDAD DE TIENDA EN GRUPO DE WHATSAPP',
  'SEGUIMIENTO A TIENDAS, ATENCION REMOTA',
];

const ACTIVITY_TONES = {
  'MANTENIMIENTO PREVENTIVO':
    'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
  'MANTENIMIENTO CORRECTIVO':
    'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/30',
  APERTURA:
    'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'INSTALACION / MIGRACION':
    'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30',
  'ATENCION DE INCIDENCIA':
    'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
  'CAMBIO DE EQUIPO':
    'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
  'CABLEADO / RED':
    'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  'LEVANTAMIENTO / FACTIBILIDAD':
    'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  'INVENTARIO / AUDITORIA':
    'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/30',
};

const DEFAULT_TONE = 'bg-secondary/80 text-secondary-foreground border-border';

/**
 * Devuelve clases de tono semántico shadcn/Tailwind para una actividad.
 */
export function getActividadTone(actividad) {
  const key = String(actividad || '').trim().toUpperCase();
  return ACTIVITY_TONES[key] || DEFAULT_TONE;
}

/**
 * Normaliza las actividades de un registro (soporta formato nuevo `actividades: string[]`
 * y formato legado `actividad: "A + B"` o `"A"`).
 */
export function normalizarActividadesItem(item) {
  if (!item) return [];
  const raw = Array.isArray(item.actividades) && item.actividades.length > 0
    ? item.actividades
    : String(item.actividad || '').split(/\s*\+\s*/);

  const limpias = raw
    .map((a) => String(a || '').trim().toUpperCase())
    .filter((a) => a && a !== '-');

  return Array.from(new Set(limpias));
}

/**
 * Convierte un arreglo de actividades a texto legible para resúmenes y retrocompatibilidad.
 */
export function formatearActividadesTexto(actividades) {
  const list = Array.isArray(actividades) ? actividades.filter(Boolean) : [];
  return list.length > 0 ? list.join(' + ') : 'OTRA';
}

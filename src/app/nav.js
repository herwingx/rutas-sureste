/**
 * @fileoverview Configuración de navegación modular de la Suite Operativa (ERP-ready).
 *
 * Cada módulo declara su vista, grupo semántico (`operacion` | `administracion`),
 * si usa vista dividida con mapa (`usesMap`) y visibilidad por rol (`adminOnly`).
 * El shell (`App.jsx`), el rail lateral (`AppRail.jsx`) y la barra móvil (`BottomNav.jsx`)
 * consumen esta única fuente de verdad.
 */

import {
  Path,
  MapTrifold,
  CalendarCheck,
  Storefront,
  ClockCounterClockwise,
  ShieldCheck,
  ChartBar,
  ClipboardText,
  Package,
  UserCheck,
} from '@phosphor-icons/react';

/**
 * @typedef {Object} NavItem
 * @property {string} id
 * @property {string} label
 * @property {string} [shortLabel]
 * @property {import('react').ElementType} icon
 * @property {'operacion' | 'administracion'} group
 * @property {boolean} [usesMap]        True si comparte pantalla dividida con MapCanvas en desktop.
 * @property {boolean} [adminOnly]      Solo visible para administradores.
 * @property {boolean} [mobileOnly]     Solo visible en barra inferior móvil.
 * @property {boolean} [mobilePrimary]  Incluido en la barra inferior móvil (máx 5).
 */

/** @type {NavItem[]} */
export const NAV_ITEMS = [
  {
    id: 'ruta',
    label: 'Rutas',
    shortLabel: 'Ruta',
    icon: Path,
    group: 'operacion',
    usesMap: true,
    mobilePrimary: true,
  },
  {
    id: 'mapa',
    label: 'Mapa',
    shortLabel: 'Mapa',
    icon: MapTrifold,
    group: 'operacion',
    mobileOnly: true,
    mobilePrimary: true,
  },
  {
    id: 'agenda',
    label: 'Agenda',
    shortLabel: 'Agenda',
    icon: CalendarCheck,
    group: 'operacion',
    usesMap: false,
  },
  {
    id: 'aperturas',
    label: 'Aperturas',
    shortLabel: 'Aperturas',
    icon: ClipboardText,
    group: 'operacion',
    usesMap: false,
    mobilePrimary: true,
  },
  {
    id: 'corregir',
    label: 'Catálogo',
    shortLabel: 'Catálogo',
    icon: Storefront,
    group: 'operacion',
    usesMap: true,
    mobilePrimary: true,
  },
  {
    id: 'historial',
    label: 'Historial',
    shortLabel: 'Historial',
    icon: ClockCounterClockwise,
    group: 'operacion',
    usesMap: false,
  },
  {
    id: 'reportes',
    label: 'Reportes',
    shortLabel: 'Reportes',
    icon: ChartBar,
    group: 'administracion',
    usesMap: false,
    mobilePrimary: true,
  },
  {
    id: 'admin',
    label: 'Equipo y Admin',
    shortLabel: 'Admin',
    icon: ShieldCheck,
    group: 'administracion',
    usesMap: false,
    adminOnly: true,
  },
];

/** Próximos módulos planificados del ERP (visibles en el rail como slots arquitectónicos) */
export const ERP_ROADMAP_ITEMS = [
  { id: 'inventario', label: 'Inventario CEDIS', icon: Package },
  { id: 'asistencias', label: 'Cruce Asistencias', icon: UserCheck },
];

/** Devuelve los elementos visibles según rol y formato de pantalla. */
export function navVisible({ isAdmin, mobile }) {
  if (mobile) {
    return NAV_ITEMS.filter((i) => (!i.adminOnly || isAdmin) && i.mobilePrimary).slice(0, 5);
  }
  return NAV_ITEMS.filter((i) => (!i.adminOnly || isAdmin) && !i.mobileOnly);
}

/** Determina si la pestaña activa utiliza el lienzo dividido con Google Maps en desktop. */
export function tabUsesMap(tabId) {
  const item = NAV_ITEMS.find((i) => i.id === tabId);
  return Boolean(item?.usesMap);
}

/**
 * @fileoverview Barra de navegación inferior nativa (solo móvil, < lg).
 * Estándar iOS/Android 2026: glassmorphism sutil, máximo 5 destinos,
 * objetivos táctiles >= 48px, feedback táctil instantáneo y zona segura inferior.
 */

import { cn } from '@/lib/utils';

export function BottomNav({ items, active, onSelect }) {
  return (
    <nav
      aria-label="Navegación principal"
      className="shrink-0 border-t border-border/80 bg-card/88 backdrop-blur-xl pb-safe lg:hidden z-20"
    >
      <ul className="grid auto-cols-fr grid-flow-col px-1">
        {items.map(({ id, label, icon: Icon }) => {
          const activo = active === id;
          return (
            <li key={id} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelect(id)}
                aria-current={activo ? 'page' : undefined}
                className={cn(
                  'relative flex h-14 w-full flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  activo
                    ? 'text-primary font-semibold'
                    : 'text-muted-foreground hover:text-foreground active:bg-accent/50'
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150',
                    activo ? 'bg-primary/15 text-primary' : 'bg-transparent'
                  )}
                >
                  <Icon
                    weight={activo ? 'fill' : 'regular'}
                    className="h-5 w-5"
                    aria-hidden="true"
                  />
                </span>
                <span className="truncate leading-none">{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

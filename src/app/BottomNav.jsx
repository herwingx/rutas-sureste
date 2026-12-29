/**
 * @fileoverview Barra de navegación inferior nativa (solo móvil, < lg).
 * Estándar iOS/Android 2026: glassmorphism sutil, máximo 5 destinos,
 * objetivos táctiles >= 48px, feedback táctil instantáneo y zona segura inferior.
 */

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function BottomNav({ items, active, onSelect }) {
  return (
    <nav
      aria-label="Principal"
      className="shrink-0 border-t border-border/80 bg-card/88 backdrop-blur-xl pb-safe lg:hidden z-20"
    >
      <ul className="grid auto-cols-fr grid-flow-col px-1">
        {items.map(({ id, label, icon: Icon }) => {
          const activo = active === id;
          return (
            <li key={id} className="min-w-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onSelect(id)}
                aria-current={activo ? 'page' : undefined}
                className={cn(
                  'relative h-15 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium active:scale-95',
                  activo
                    ? 'text-foreground font-semibold hover:bg-transparent hover:text-foreground'
                    : 'text-muted-foreground hover:bg-accent/40 hover:text-foreground'
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150',
                    activo ? 'bg-accent text-foreground' : 'bg-transparent'
                  )}
                >
                  <Icon
                    weight={activo ? 'fill' : 'regular'}
                    className="h-5 w-5"
                    aria-hidden="true"
                  />
                </span>
                <span className="max-w-full truncate leading-tight pb-0.5">{label}</span>
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

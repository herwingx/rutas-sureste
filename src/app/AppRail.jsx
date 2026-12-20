/**
 * @fileoverview Navegación lateral colapsable estilo Enterprise ERP 2026 (`AppRail.jsx`).
 *
 * - Visible en pantallas `lg+` (en móvil se usa `BottomNav` + selector rápido).
 * - Agrupa módulos por dominio: `Operación` y `Administración`, más slots de roadmap ERP.
 * - Soporta modo expandido (220px) y modo compacto de solo iconos (64px) con tooltips.
 */

import { SidebarSimple, LockSimple } from '@phosphor-icons/react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { ActionTooltip } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { BRAND } from '@/lib/brand';
import { ERP_ROADMAP_ITEMS } from '@/app/nav';
import { cn } from '@/lib/utils';

export function AppRail({
  items,
  active,
  collapsed,
  onToggleCollapse,
  onSelect,
  baseNombre,
  isAdmin,
}) {
  const opItems = items.filter((i) => i.group === 'operacion');
  const adminItems = items.filter((i) => i.group === 'administracion');

  const renderNavBtn = ({ id, label, icon: Icon }) => {
    const isActive = active === id;
    const btn = (
      <button
        key={id}
        type="button"
        onClick={() => onSelect(id)}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-primary/12 text-primary font-semibold shadow-2xs ring-1 ring-primary/25'
            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
        )}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r-full bg-primary"
          />
        )}
        <Icon
          weight={isActive ? 'fill' : 'duotone'}
          className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')}
          aria-hidden="true"
        />
        {!collapsed && <span className="truncate">{label}</span>}
      </button>
    );

    if (collapsed) {
      return (
        <ActionTooltip key={id} label={label} side="right">
          {btn}
        </ActionTooltip>
      );
    }
    return btn;
  };

  return (
    <aside
      aria-label="Módulos de la Suite Operativa"
      className={cn(
        'hidden lg:flex flex-col shrink-0 border-r border-border bg-card/95 backdrop-blur-md transition-[width] duration-200 select-none z-20',
        collapsed ? 'w-[64px]' : 'w-[224px]'
      )}
    >
      {/* Cabecera de marca */}
      <div
        className={cn(
          'flex h-15 shrink-0 items-center border-b border-border/80 px-3',
          collapsed ? 'justify-center' : 'justify-between gap-2'
        )}
      >
        <div className={cn('flex items-center gap-2.5 min-w-0', collapsed && 'justify-center')}>
          <BrandLogo className="h-8 w-8 shrink-0" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-xs font-bold tracking-tight text-foreground leading-tight">
                {BRAND.nombre}
              </div>
              <div className="truncate text-[11px] text-muted-foreground mt-0.5">
                {baseNombre || BRAND.subtitulo}
              </div>
            </div>
          )}
        </div>
        {!collapsed && (
          <ActionTooltip label="Contraer menú" side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              aria-label="Contraer barra lateral"
            >
              <SidebarSimple weight="duotone" className="h-4 w-4" />
            </button>
          </ActionTooltip>
        )}
      </div>

      {/* Grupos de navegación */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-4">
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Operación
            </div>
          )}
          {opItems.map(renderNavBtn)}
        </div>

        {adminItems.length > 0 && (
          <div className="space-y-1">
            {!collapsed && (
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                Administración
              </div>
            )}
            {adminItems.map(renderNavBtn)}
          </div>
        )}

        {/* Próximos módulos ERP */}
        {isAdmin && (
          <div className="space-y-1 pt-2 border-t border-border/60">
            {!collapsed && (
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                Próximamente ERP
              </div>
            )}
            {ERP_ROADMAP_ITEMS.map(({ id, label, icon: Icon }) => {
              const itemNode = (
                <div
                  key={id}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[11px] text-muted-foreground/60',
                    collapsed && 'justify-center px-0'
                  )}
                >
                  <Icon weight="duotone" className="h-4 w-4 shrink-0 opacity-70" />
                  {!collapsed && (
                    <>
                      <span className="truncate flex-1">{label}</span>
                      <Badge
                        variant="outline"
                        className="text-[11px] px-1 py-0 h-4 border-border/60 text-muted-foreground/70 gap-0.5"
                      >
                        <LockSimple className="h-2.5 w-2.5" />
                        Pronto
                      </Badge>
                    </>
                  )}
                </div>
              );
              return collapsed ? (
                <ActionTooltip key={id} label={`${label} (Próximamente)`} side="right">
                  {itemNode}
                </ActionTooltip>
              ) : (
                itemNode
              );
            })}
          </div>
        )}
      </nav>

      {/* Pie del rail */}
      {collapsed && (
        <div className="shrink-0 border-t border-border/80 p-2 flex justify-center">
          <ActionTooltip label="Expandir menú" side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              aria-label="Expandir barra lateral"
            >
              <SidebarSimple weight="duotone" className="h-4 w-4" />
            </button>
          </ActionTooltip>
        </div>
      )}
    </aside>
  );
}

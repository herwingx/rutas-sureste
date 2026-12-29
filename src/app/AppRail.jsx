/**
 * @fileoverview Sidebar colapsable estilo shadcn `dashboard-01` (`AppRail.jsx`).
 *
 * Anatomía fiel a `dashboard-01`:
 * - Cabecera de marca (`Neto Ops · Sureste` + resguardo).
 * - Botón primario superior (`+ Bitácora Semanal` — Quick Create de alto contraste).
 * - Grupos limpios (`Operación` y `Administración`) en paridad 1:1 con `MobileNavDrawer`.
 * - Enlaces utilitarios inferiores (`Ajustes`, `Tema claro/oscuro`, `Atajos`).
 * - Pie de usuario (Avatar + Nombre + Correo + Popover de cuenta) anclado al fondo del Sidebar.
 */

import { useState } from 'react';
import {
  PlusCircle,
  GearSix,
  Sun,
  Moon,
  Keyboard,
  CaretUpDown,
  UserCircle,
  SignOut,
  ShieldCheck,
} from '@phosphor-icons/react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { ActionTooltip } from '@/components/ui/tooltip';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

function iniciales(texto) {
  const partes = String(texto || '?')
    .replace(/[^\p{L}\s.]/gu, ' ')
    .split(/[\s.]+/)
    .filter(Boolean);
  return ((partes[0]?.[0] || '?') + (partes[1]?.[0] || '')).toUpperCase();
}

export function AppRail({
  items,
  active,
  collapsed,
  onSelect,
  baseNombre,
  isAdmin,
  nombre = '',
  email = '',
  perfilCompleto = true,
  dark = false,
  onQuickAction,
  onToggleTheme,
  onOpenProfile,
  onOpenSettings,
  onOpenShortcuts,
  onSignOut,
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const opItems = items.filter((i) => i.group === 'operacion');
  const adminItems = items.filter((i) => i.group === 'administracion');
  const displayName = nombre || email?.split('@')[0] || 'Cuenta';

  const runUserAction = (fn) => () => {
    setUserMenuOpen(false);
    fn?.();
  };

  const renderNavBtn = ({ id, label, icon: Icon }) => {
    const isActive = active === id;
    const btn = (
      <Button
        key={id}
        type="button"
        variant="ghost"
        onClick={() => onSelect(id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          'group relative h-8 w-full justify-start gap-2.5 rounded-lg px-2.5 text-xs font-medium',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-accent text-foreground font-semibold hover:bg-accent hover:text-foreground'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        )}
      >
        <Icon
          weight={isActive ? 'fill' : 'regular'}
          className={cn(
            'h-4 w-4 shrink-0',
            isActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'
          )}
          aria-hidden="true"
        />
        {!collapsed && <span className="truncate">{label}</span>}
      </Button>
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

  const renderUtilBtn = ({ label, icon: Icon, onClick }) => {
    const btn = (
      <Button
        type="button"
        variant="ghost"
        onClick={onClick}
        aria-label={collapsed ? label : undefined}
        className={cn(
          'h-8 w-full justify-start gap-2.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground',
          collapsed && 'justify-center px-0'
        )}
      >
        <Icon weight="regular" className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!collapsed && <span className="truncate">{label}</span>}
      </Button>
    );

    if (collapsed) {
      return (
        <ActionTooltip label={label} side="right">
          {btn}
        </ActionTooltip>
      );
    }
    return btn;
  };

  return (
    <aside
      aria-label="Navegación principal"
      className={cn(
        'hidden lg:flex flex-col shrink-0 bg-muted/35 dark:bg-[#0d0d0f] transition-[width] duration-200 select-none z-20',
        collapsed ? 'w-[60px]' : 'w-[232px]'
      )}
    >
      {/* Cabecera de marca estilo dashboard-01 */}
      <div
        className={cn(
          'flex h-13 shrink-0 items-center px-3',
          collapsed ? 'justify-center' : 'gap-2.5'
        )}
      >
        <BrandLogo className="h-7 w-7 shrink-0" />
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-foreground leading-tight">
              {BRAND.nombre}
            </div>
            <div className="truncate text-[11px] text-muted-foreground leading-tight">
              {baseNombre || BRAND.subtitulo}
            </div>
          </div>
        )}
      </div>

      {/* Acción rápida primaria (Quick Create de dashboard-01) */}
      {onQuickAction && (
        <div className="px-2.5 pb-2">
          {collapsed ? (
            <ActionTooltip label="Bitácora Semanal" side="right">
              <Button
                type="button"
                variant="default"
                size="icon-sm"
                onClick={onQuickAction}
                className="h-8 w-full rounded-lg"
                aria-label="Generar Bitácora Semanal"
              >
                <PlusCircle weight="fill" className="h-4 w-4" aria-hidden="true" />
              </Button>
            </ActionTooltip>
          ) : (
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={onQuickAction}
              className="h-8 w-full justify-start gap-2 rounded-lg px-2.5 text-xs font-semibold"
            >
              <PlusCircle weight="fill" className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Bitácora Semanal</span>
            </Button>
          )}
        </div>
      )}

      {/* Grupos de navegación */}
      <nav aria-label="Módulos" className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-1 space-y-4">
        <div className="space-y-0.5">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground/75">
              Operación
            </div>
          )}
          {opItems.map(renderNavBtn)}
        </div>

        {adminItems.length > 0 && (
          <div className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground/75">
                Administración
              </div>
            )}
            {adminItems.map(renderNavBtn)}
          </div>
        )}
      </nav>

      {/* Utilidades inferiores (estilo dashboard-01: Ajustes, Tema, Atajos) */}
      <div className="shrink-0 px-2.5 py-2 space-y-0.5">
        {onOpenSettings &&
          renderUtilBtn({
            label: 'Ajustes',
            icon: GearSix,
            onClick: onOpenSettings,
          })}
        {onToggleTheme &&
          renderUtilBtn({
            label: dark ? 'Modo claro' : 'Modo oscuro',
            icon: dark ? Sun : Moon,
            onClick: onToggleTheme,
          })}
        {onOpenShortcuts &&
          renderUtilBtn({
            label: 'Atajos de teclado',
            icon: Keyboard,
            onClick: onOpenShortcuts,
          })}
      </div>

      {/* Pie de usuario estilo dashboard-01 */}
      <div className="shrink-0 border-t border-border/60 p-2">
        <Popover open={userMenuOpen} onOpenChange={setUserMenuOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              aria-label="Menú de usuario"
              className={cn(
                'h-auto w-full rounded-lg p-1.5 text-left hover:bg-accent/70',
                collapsed ? 'justify-center' : 'justify-between gap-2'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-semibold text-foreground">
                  {iniciales(displayName)}
                  {!perfilCompleto && (
                    <span
                      className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-background"
                      aria-label="Ficha vehicular incompleta"
                    />
                  )}
                </span>
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-foreground leading-tight">
                      {displayName}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground leading-tight mt-0.5">
                      {email}
                    </div>
                  </div>
                )}
              </div>
              {!collapsed && (
                <CaretUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </Button>
          </PopoverTrigger>

          <PopoverContent side="right" align="end" sideOffset={8} className="w-60 p-1.5">
            <div className="px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                <p className="min-w-0 truncate text-xs font-semibold text-foreground">{displayName}</p>
                {isAdmin && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                    <ShieldCheck weight="fill" className="h-3 w-3" aria-hidden="true" />
                    Admin
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-muted-foreground">{email}</p>
            </div>
            <Separator className="my-1" />
            {onOpenProfile && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={runUserAction(onOpenProfile)}
                className="w-full justify-start gap-2 h-8 text-xs text-foreground"
              >
                <UserCircle weight="duotone" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>Mi ficha y vehículo</span>
              </Button>
            )}
            {onOpenSettings && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={runUserAction(onOpenSettings)}
                className="w-full justify-start gap-2 h-8 text-xs text-foreground"
              >
                <GearSix weight="duotone" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>Configuración</span>
              </Button>
            )}
            <Separator className="my-1" />
            {onSignOut && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={runUserAction(onSignOut)}
                className="w-full justify-start gap-2 h-8 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <SignOut weight="duotone" className="h-4 w-4" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </Button>
            )}
          </PopoverContent>
        </Popover>
      </div>
    </aside>
  );
}

/**
 * @fileoverview Menú hamburguesa móvil (Sheet lateral izquierdo shadcn/ui).
 *
 * Estándar móvil 2026:
 * - Botón disparador >= 44x44px (WCAG 2.5.5) con indicador sutil si la vista activa vive en el drawer.
 * - Grupos Operación y Administración limpios (sin ruido de módulos inactivos).
 * - Pie fijo con accesos rápidos a Perfil, Tema Claro/Oscuro, Ajustes y Cerrar sesión.
 */

import { useState } from 'react';
import {
  List,
  Moon,
  Sun,
  UserCircle,
  GearSix,
  SignOut,
  ShieldCheck,
} from '@phosphor-icons/react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

export function MobileNavDrawer({
  items,
  active,
  onSelect,
  baseNombre,
  isAdmin,
  nombre = '',
  email = '',
  dark = false,
  onToggleTheme,
  onOpenProfile,
  onOpenSettings,
  onSignOut,
}) {
  const [open, setOpen] = useState(false);

  const opItems = items.filter((i) => i.group === 'operacion');
  const adminItems = items.filter((i) => i.group === 'administracion');
  const activeIsDrawerOnly = items.some((i) => i.id === active && !i.mobilePrimary);

  const handleSelect = (id) => {
    onSelect(id);
    setOpen(false);
  };

  const runAction = (fn) => {
    setOpen(false);
    fn?.();
  };

  const renderItem = ({ id, label, icon: Icon }) => {
    const isActive = active === id;
    return (
      <Button
        key={id}
        type="button"
        variant="ghost"
        onClick={() => handleSelect(id)}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'relative min-h-11 w-full justify-start gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
          isActive
            ? 'bg-primary/12 text-primary font-semibold shadow-2xs ring-1 ring-primary/25 hover:bg-primary/15 hover:text-primary'
            : 'text-foreground/80 hover:bg-accent/70 hover:text-foreground'
        )}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-primary"
          />
        )}
        <Icon
          weight={isActive ? 'fill' : 'duotone'}
          className={cn('h-5 w-5 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </Button>
    );
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative h-11 w-11 shrink-0 lg:hidden text-foreground rounded-xl"
          aria-label="Abrir menú de navegación"
        >
          <List weight="bold" className="h-5 w-5" aria-hidden="true" />
          {activeIsDrawerOnly && (
            <span
              aria-hidden="true"
              className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary ring-2 ring-card"
            />
          )}
        </Button>
      </SheetTrigger>

      <SheetContent
        side="left"
        className="w-[min(20rem,86dvw)] max-w-none p-0 gap-0 flex flex-col"
      >
        <SheetHeader className="flex-row items-center gap-2.5 border-b border-border/80 px-4 py-3.5 pr-12 space-y-0 shrink-0">
          <BrandLogo className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <SheetTitle className="truncate text-sm font-bold tracking-tight">
              {BRAND.nombre}
            </SheetTitle>
            <SheetDescription className="truncate text-[11px] mt-0.5">
              {baseNombre || BRAND.subtitulo}
            </SheetDescription>
          </div>
        </SheetHeader>

        <nav
          aria-label="Módulos"
          className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4"
        >
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Operación
            </div>
            {opItems.map(renderItem)}
          </div>

          {adminItems.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                Administración
              </div>
              {adminItems.map(renderItem)}
            </div>
          )}
        </nav>

        {/* Pie fijo del drawer: cuenta + acciones rápidas con zona segura inferior */}
        <div className="shrink-0 border-t border-border/80 bg-muted/25 px-3 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2.5">
          {(nombre || email) && (
            <div className="flex items-center justify-between gap-2 px-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">
                  {nombre || email}
                </p>
                {nombre && email && (
                  <p className="truncate text-[11px] text-muted-foreground">{email}</p>
                )}
              </div>
              {isAdmin && (
                <Badge
                  variant="outline"
                  className="shrink-0 h-5 gap-1 px-1.5 text-[10px] border-primary/30 bg-primary/10 text-primary"
                >
                  <ShieldCheck weight="fill" className="h-3 w-3" aria-hidden="true" />
                  Admin
                </Badge>
              )}
            </div>
          )}

          <Separator className="bg-border/60" />

          <div className="grid grid-cols-2 gap-1.5">
            {onOpenProfile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 justify-start gap-2 rounded-lg px-2.5 text-xs"
                onClick={() => runAction(onOpenProfile)}
              >
                <UserCircle weight="duotone" className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">Mi perfil</span>
              </Button>
            )}
            {onToggleTheme && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 justify-start gap-2 rounded-lg px-2.5 text-xs"
                onClick={() => onToggleTheme()}
              >
                {dark ? (
                  <Sun weight="duotone" className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                ) : (
                  <Moon weight="duotone" className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
                )}
                <span className="truncate">{dark ? 'Modo claro' : 'Modo oscuro'}</span>
              </Button>
            )}
            {onOpenSettings && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 justify-start gap-2 rounded-lg px-2.5 text-xs"
                onClick={() => runAction(onOpenSettings)}
              >
                <GearSix weight="duotone" className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">Ajustes</span>
              </Button>
            )}
            {onSignOut && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 justify-start gap-2 rounded-lg px-2.5 text-xs border-rose-500/30 bg-rose-500/5 text-rose-600 hover:bg-rose-500/15 hover:text-rose-600 dark:text-rose-400"
                onClick={() => runAction(onSignOut)}
              >
                <SignOut weight="duotone" className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Salir</span>
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

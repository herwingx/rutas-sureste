/**
 * @fileoverview Menú hamburguesa móvil (Sheet lateral izquierdo shadcn/ui).
 *
 * Agrupa todos los módulos de la Suite Operativa (Operación y Administración)
 * para mantener la cabecera móvil limpia y sin botones sueltos.
 */

import { useState } from 'react';
import { List, LockSimple } from '@phosphor-icons/react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { BRAND } from '@/lib/brand';
import { ERP_ROADMAP_ITEMS } from '@/app/nav';
import { cn } from '@/lib/utils';

export function MobileNavDrawer({ items, active, onSelect, baseNombre, isAdmin }) {
  const [open, setOpen] = useState(false);

  const opItems = items.filter((i) => i.group === 'operacion');
  const adminItems = items.filter((i) => i.group === 'administracion');

  const handleSelect = (id) => {
    onSelect(id);
    setOpen(false);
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
          'relative h-11 w-full justify-start gap-3 rounded-lg px-3 text-sm font-medium',
          isActive
            ? 'bg-primary/12 text-primary font-semibold shadow-2xs ring-1 ring-primary/25 hover:bg-primary/15 hover:text-primary'
            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
        )}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r-full bg-primary"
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
          size="icon-sm"
          className="h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10 shrink-0 lg:hidden text-foreground"
          aria-label="Abrir menú de navegación"
        >
          <List weight="bold" className="h-5 w-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>

      <SheetContent
        side="left"
        className="w-[280px] max-w-[85vw] p-0 gap-0 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="flex-row items-center gap-2.5 border-b border-border/80 px-4 py-3.5 pr-12 space-y-0">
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

        <nav aria-label="Módulos" className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <div className="space-y-1">
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Operación
            </div>
            {opItems.map(renderItem)}
          </div>

          {adminItems.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                Administración
              </div>
              {adminItems.map(renderItem)}
            </div>
          )}

          {isAdmin && (
            <div className="space-y-1 pt-2 border-t border-border/60">
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                Próximamente ERP
              </div>
              {ERP_ROADMAP_ITEMS.map(({ id, label, icon: Icon }) => (
                <div
                  key={id}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-muted-foreground/60"
                >
                  <Icon weight="duotone" className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                  <span className="truncate flex-1">{label}</span>
                  <Badge
                    variant="outline"
                    className="text-[11px] px-1.5 py-0 h-5 border-border/60 text-muted-foreground/70 gap-1"
                  >
                    <LockSimple className="h-3 w-3" aria-hidden="true" />
                    Pronto
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

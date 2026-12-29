import { useMemo, useState } from 'react';
import { Check, Plus, X, MagnifyingGlass, Tag } from '@phosphor-icons/react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ACTIVIDADES_PROGRAMADAS, getActividadTone } from '@/lib/agenda-catalog';

/**
 * Selector multi-actividad con primitivos shadcn/ui (`Popover` + `Badge` + `Input`).
 *
 * Accesibilidad y UX 2026:
 * - Cero `<button>` anidados: los chips removibles y el botón `+ Actividad` son hermanos,
 *   evitando borrados accidentales al tocar en móvil.
 * - Soporta modo `disabled` (solo lectura para semanas cerradas).
 */
export function ActivityMultiSelect({
  value = [],
  onChange,
  placeholder = 'Agregar actividad',
  className,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(() => {
    const list = Array.isArray(value) ? value : [];
    return Array.from(
      new Set(list.map((v) => String(v || '').trim().toUpperCase()).filter((v) => v && v !== '-'))
    );
  }, [value]);

  const allOptions = useMemo(() => {
    const merged = [...ACTIVIDADES_PROGRAMADAS];
    selected.forEach((act) => {
      if (!merged.includes(act)) merged.push(act);
    });
    return merged;
  }, [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.includes(q));
  }, [allOptions, query]);

  const normalizedQuery = query.trim().toUpperCase();
  const canAddCustom =
    normalizedQuery.length >= 2 &&
    !allOptions.some((opt) => opt === normalizedQuery);

  const toggleActivity = (act) => {
    if (disabled) return;
    const key = String(act || '').trim().toUpperCase();
    if (!key) return;
    if (selected.includes(key)) {
      onChange?.(selected.filter((x) => x !== key));
    } else {
      onChange?.([...selected, key]);
    }
  };

  const addCustom = () => {
    if (disabled || !canAddCustom) return;
    onChange?.([...selected, normalizedQuery]);
    setQuery('');
  };

  const removeActivity = (act) => {
    if (disabled) return;
    onChange?.(selected.filter((x) => x !== act));
  };

  return (
    <div
      className={cn(
        'flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input/80 bg-background/70 px-2 py-1.5 text-xs',
        disabled && 'bg-muted/30 border-border/50',
        className
      )}
    >
      {selected.map((act) => (
        <Badge
          key={act}
          variant="outline"
          className={cn(
            'h-6 gap-1 px-2 py-0 text-[11px] font-semibold max-w-full',
            getActividadTone(act)
          )}
        >
          <span className="truncate max-w-48">{act}</span>
          {!disabled && (
            <button
              type="button"
              aria-label={`Quitar ${act}`}
              onClick={() => removeActivity(act)}
              className="ml-0.5 inline-flex h-4 w-4 pointer-coarse:h-5 pointer-coarse:w-5 items-center justify-center rounded-full hover:bg-black/15 dark:hover:bg-white/20 transition-colors"
            >
              <X weight="bold" className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          )}
        </Badge>
      ))}

      {!disabled && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className={cn(
                'h-6 pointer-coarse:min-h-8 gap-1 px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground',
                selected.length === 0 && 'w-full justify-start px-1'
              )}
            >
              {selected.length === 0 ? (
                <>
                  <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{placeholder}</span>
                </>
              ) : (
                <>
                  <Plus weight="bold" className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Actividad</span>
                </>
              )}
            </Button>
          </PopoverTrigger>

          <PopoverContent
            align="start"
            className="w-[min(22rem,calc(100vw-2rem))] p-2 space-y-2"
          >
            <div className="relative">
              <MagnifyingGlass
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canAddCustom) {
                    e.preventDefault();
                    addCustom();
                  }
                }}
                placeholder="Buscar o escribir actividad..."
                className="h-9 pl-8 text-base sm:text-xs"
                autoFocus
              />
            </div>

            <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
              {filtered.map((opt) => {
                const isChecked = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleActivity(opt)}
                    className={cn(
                      'flex min-h-9 pointer-coarse:min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                      isChecked
                        ? 'bg-primary/12 text-foreground font-semibold'
                        : 'hover:bg-accent text-foreground/90'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                        isChecked
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/40 bg-background'
                      )}
                    >
                      {isChecked && <Check weight="bold" className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span className="flex-1 truncate">{opt}</span>
                  </button>
                );
              })}

              {canAddCustom && (
                <button
                  type="button"
                  onClick={addCustom}
                  className="flex min-h-9 pointer-coarse:min-h-11 w-full items-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1.5 text-left text-xs font-medium text-primary hover:bg-primary/10"
                >
                  <Plus weight="bold" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Agregar &ldquo;{normalizedQuery}&rdquo;</span>
                </button>
              )}

              {filtered.length === 0 && !canAddCustom && (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  Sin coincidencias
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-1.5">
              <span className="text-[11px] text-muted-foreground">
                {selected.length} seleccionada{selected.length === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-1">
                {selected.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="h-7 px-2 text-[11px] text-muted-foreground"
                    onClick={() => onChange?.([])}
                  >
                    Limpiar
                  </Button>
                )}
                <Button
                  type="button"
                  size="xs"
                  className="h-7 px-3 text-[11px]"
                  onClick={() => setOpen(false)}
                >
                  Listo
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      )}

      {disabled && selected.length === 0 && (
        <span className="text-[11px] text-muted-foreground px-1">Sin actividad</span>
      )}
    </div>
  );
}

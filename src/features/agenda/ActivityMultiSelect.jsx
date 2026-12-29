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
 * Permite marcar múltiples actividades del catálogo o agregar una personalizada al vuelo.
 */
export function ActivityMultiSelect({
  value = [],
  onChange,
  placeholder = 'Seleccionar actividades...',
  className,
  compact = false,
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
    const key = String(act || '').trim().toUpperCase();
    if (!key) return;
    if (selected.includes(key)) {
      onChange?.(selected.filter((x) => x !== key));
    } else {
      onChange?.([...selected, key]);
    }
  };

  const addCustom = () => {
    if (!canAddCustom) return;
    onChange?.([...selected, normalizedQuery]);
    setQuery('');
  };

  const removeActivity = (e, act) => {
    e.stopPropagation();
    onChange?.(selected.filter((x) => x !== act));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen((o) => !o);
            }
          }}
          className={cn(
            'flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
            compact && 'min-h-8 py-1',
            className
          )}
        >
          {selected.length === 0 ? (
            <span className="flex items-center gap-1.5 text-muted-foreground px-0.5">
              <Tag className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{placeholder}</span>
            </span>
          ) : (
            <>
              {selected.map((act) => (
                <Badge
                  key={act}
                  variant="outline"
                  className={cn(
                    'h-5 gap-1 px-1.5 py-0 text-[10px] font-semibold max-w-full',
                    getActividadTone(act)
                  )}
                >
                  <span className="truncate max-w-44">{act}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ${act}`}
                    onClick={(e) => removeActivity(e, act)}
                    className="rounded-full hover:bg-black/10 dark:hover:bg-white/15 p-0.5 -mr-0.5"
                  >
                    <X weight="bold" className="h-2.5 w-2.5" />
                  </button>
                </Badge>
              ))}
              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground px-1">
                <Plus weight="bold" className="h-2.5 w-2.5" />
                Agregar
              </span>
            </>
          )}
        </div>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-[min(22rem,calc(100vw-2rem))] p-2 space-y-2"
      >
        <div className="relative">
          <MagnifyingGlass className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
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
            className="h-8 pl-8 text-base sm:text-xs"
            autoFocus
          />
        </div>

        <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
          {filtered.map((opt) => {
            const isChecked = selected.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggleActivity(opt)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                  isChecked
                    ? 'bg-primary/10 text-foreground font-medium'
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
                  {isChecked && <Check weight="bold" className="h-3 w-3" />}
                </span>
                <span className="flex-1 truncate">{opt}</span>
              </button>
            );
          })}

          {canAddCustom && (
            <button
              type="button"
              onClick={addCustom}
              className="flex w-full items-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1.5 text-left text-xs font-medium text-primary hover:bg-primary/10"
            >
              <Plus weight="bold" className="h-3.5 w-3.5 shrink-0" />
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
                className="h-6 px-2 text-[11px] text-muted-foreground"
                onClick={() => onChange?.([])}
              >
                Limpiar
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              className="h-6 px-2.5 text-[11px]"
              onClick={() => setOpen(false)}
            >
              Listo
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

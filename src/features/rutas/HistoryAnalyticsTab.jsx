/**
 * @fileoverview Módulo de Historial y Estadísticas de Rutas (`HistoryAnalyticsTab.jsx`).
 *
 * Funcionalidades principales:
 * - Tarjetas de resumen ejecutivo (Total de rutas guardadas, Kilómetros acumulados,
 *   Inversión total estimada y Top de sucursales más visitadas).
 * - Buscador instantáneo por fecha, nombre de bitácora, ingeniero o sucursales incluidas.
 * - Paginación oficial shadcn/ui (`10 / 20 / 50` por página) para evitar scroll infinito.
 * - Acciones rápidas para re-abrir una ruta en el constructor (en modo edición o como
 *   plantilla duplicada para una nueva fecha) o eliminar registros obsoletos.
 */

import { useState, useMemo, useEffect, useRef } from 'react';
import {
  CalendarCheck,
  ArrowClockwise,
  PencilSimpleLine,
  Trash,
  MagnifyingGlass,
  Path,
  GasPump,
  FolderOpen,
  User,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { ActionTooltip } from '@/components/ui/tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  TypographyH4,
  TypographySmall,
  TypographyMuted,
  TypographyLarge,
} from '@/components/ui/typography';
import { norm, fechaLarga, pesos } from '@/lib/utils';

/**
 * Construye los números de página visibles con elipsis (ej. `[1, '…', 4, 5, 6, '…', 10]`).
 */
function obtenerPaginasVisibles(actual, total) {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const paginas = [1];
  if (actual > 3) paginas.push('ellipsis-left');
  const start = Math.max(2, actual - 1);
  const end = Math.min(total - 1, actual + 1);
  for (let i = start; i <= end; i++) paginas.push(i);
  if (actual < total - 2) paginas.push('ellipsis-right');
  paginas.push(total);
  return paginas;
}

export function HistoryAnalyticsTab({
  historial,
  onLoadHistory,
  onDeleteHistory,
}) {
  const [q, setQ] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('todos'); // 'todos' | 'anticipo' | 'comprobacion'
  const [filtroIng, setFiltroIng] = useState('todos');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const listaTopRef = useRef(null);

  const ingenierosEnHistorial = useMemo(() => {
    const set = new Set();
    (historial || []).forEach((h) => {
      if (h.ingeniero) set.add(h.ingeniero);
    });
    return [...set].sort();
  }, [historial]);

  const mostrarColIngeniero = ingenierosEnHistorial.length > 1;

  const kpis = useMemo(() => {
    const totalRutas = historial.length;
    const totalKm = historial.reduce((s, h) => s + (h.totalKm || 0), 0);
    const totalCosto = historial.reduce((s, h) => s + (h.costo || 0), 0);
    const conteo = new Map();
    historial.forEach((h) =>
      (h.paradas || []).forEach((p) => {
        if (!p.temporal) conteo.set(p.nombre, (conteo.get(p.nombre) || 0) + 1);
      })
    );
    const topTiendas = [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { totalRutas, totalKm, totalCosto, topTiendas };
  }, [historial]);

  const filtrados = useMemo(() => {
    const nq = norm(q);
    return historial.filter((h) => {
      const tipoRuta = h.tipo || 'comprobacion';
      if (filtroTipo !== 'todos' && tipoRuta !== filtroTipo) return false;
      if (filtroIng !== 'todos' && h.ingeniero !== filtroIng) return false;
      if (!nq) return true;
      return norm(
        `${h.fecha} ${fechaLarga(h.fecha)} ${h.nombre || ''} ${h.ingeniero || ''} ${(h.paradas || [])
          .map((p) => p.nombre)
          .join(' ')}`
      ).includes(nq);
    });
  }, [historial, q, filtroTipo, filtroIng]);

  const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
  const paginaSegura = Math.min(page, totalPages);

  // Resetear a página 1 al cambiar búsqueda, filtros o tamaño de página
  useEffect(() => {
    setPage(1);
  }, [q, filtroTipo, filtroIng, pageSize]);

  const paginados = useMemo(() => {
    const start = (paginaSegura - 1) * pageSize;
    return filtrados.slice(start, start + pageSize);
  }, [filtrados, paginaSegura, pageSize]);

  const rangoInicio = filtrados.length === 0 ? 0 : (paginaSegura - 1) * pageSize + 1;
  const rangoFin = Math.min(paginaSegura * pageSize, filtrados.length);

  const irAPagina = (nuevaPagina) => {
    const destino = Math.max(1, Math.min(totalPages, nuevaPagina));
    if (destino === paginaSegura) return;
    setPage(destino);
    listaTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const paginasVisibles = useMemo(
    () => obtenerPaginasVisibles(paginaSegura, totalPages),
    [paginaSegura, totalPages]
  );

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {/* ================= KPIS ACUMULADOS ================= */}
      <div className="grid grid-cols-3 gap-2">
        <Card className="p-2.5 sm:p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Rutas</span>
            <CalendarCheck weight="duotone" className="h-3.5 w-3.5" />
          </div>
          <TypographyLarge className="mt-1 text-sm sm:text-base tabular-nums">
            {kpis.totalRutas}
          </TypographyLarge>
        </Card>
        <Card className="p-2.5 sm:p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Acumulado</span>
            <Path weight="duotone" className="h-3.5 w-3.5" />
          </div>
          <TypographyLarge className="mt-1 text-sm sm:text-base tabular-nums">
            {kpis.totalKm.toLocaleString('es-MX')} km
          </TypographyLarge>
        </Card>
        <Card className="p-2.5 sm:p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Combustible</span>
            <GasPump weight="duotone" className="h-3.5 w-3.5" />
          </div>
          <TypographyLarge className="mt-1 text-sm sm:text-base tabular-nums">
            {pesos(kpis.totalCosto).replace('.00', '')}
          </TypographyLarge>
        </Card>
      </div>

      {kpis.topTiendas.length > 0 && (
        <Card className="bg-muted/25 p-2.5 sm:p-3">
          <TypographySmall className="text-[11px] text-muted-foreground block mb-1.5">
            Sucursales frecuentes
          </TypographySmall>
          <div className="flex flex-wrap gap-1.5">
            {kpis.topTiendas.map(([nombre, veces]) => (
              <Badge key={nombre} variant="secondary" className="font-normal">
                {nombre} · {veces}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      {/* ================= BUSCADOR Y FILTROS ================= */}
      <div ref={listaTopRef} className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <MagnifyingGlass
              weight="bold"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
            />
            <Input
              size="sm"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrar por fecha, ruta o tienda…"
              className="pl-8"
            />
          </div>

          {mostrarColIngeniero && (
            <Select value={filtroIng} onValueChange={setFiltroIng}>
              <SelectTrigger className="h-8 pointer-coarse:min-h-10 sm:w-52 text-xs">
                <SelectValue placeholder="Todos los ingenieros" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los ingenieros</SelectItem>
                {ingenierosEnHistorial.map((ing) => (
                  <SelectItem key={ing} value={ing}>
                    {ing}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'comprobacion', label: 'Comprobación' },
              { id: 'anticipo', label: 'Anticipo' },
            ].map((f) => (
              <Button
                key={f.id}
                type="button"
                variant={filtroTipo === f.id ? 'default' : 'outline'}
                size="xs"
                onClick={() => setFiltroTipo(f.id)}
                className="font-medium"
              >
                {f.label}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filtrados.length === 0
                ? '0 rutas'
                : `Mostrando ${rangoInicio}–${rangoFin} de ${filtrados.length}`}
            </span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => setPageSize(Number(v))}
            >
              <SelectTrigger
                aria-label="Rutas por página"
                className="h-7 pointer-coarse:min-h-9 w-[76px] text-xs px-2"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10 / pág</SelectItem>
                <SelectItem value="20">20 / pág</SelectItem>
                <SelectItem value="50">50 / pág</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* ================= TARJETAS DE RUTAS GUARDADAS (PAGINADAS) ================= */}
      {filtrados.length === 0 ? (
        <Card className="border-dashed bg-muted/15 px-4 py-8 text-center">
          <div className="flex flex-col items-center justify-center">
            <FolderOpen weight="duotone" className="mb-1.5 h-6 w-6 text-muted-foreground/60" />
            <TypographySmall className="text-muted-foreground">
              Sin rutas registradas
            </TypographySmall>
            <TypographyMuted className="mt-0.5 text-xs">
              Guarda una ruta desde la pestaña principal para consultarla o reutilizarla aquí.
            </TypographyMuted>
          </div>
        </Card>
      ) : (
        <>
          <div className="space-y-2">
            {paginados.map((h) => (
              <Card
                key={h.id}
                className="transition-colors hover:border-foreground/25"
              >
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                      <TypographyH4 className="capitalize truncate text-xs sm:text-sm font-semibold">
                        {fechaLarga(h.fecha)}
                      </TypographyH4>
                      <Badge
                        variant="outline"
                        className={
                          h.tipo === 'anticipo'
                            ? 'text-[11px] text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10 px-1.5 py-0'
                            : 'text-[11px] text-blue-600 dark:text-blue-400 border-blue-500/40 bg-blue-500/10 px-1.5 py-0'
                        }
                      >
                        {h.tipo === 'anticipo' ? 'Anticipo' : 'Comprobación'}
                      </Badge>
                      {mostrarColIngeniero && h.ingeniero && (
                        <Badge
                          variant="secondary"
                          className="text-[11px] px-1.5 py-0 gap-1 font-normal max-w-40 truncate"
                        >
                          <User weight="bold" className="h-3 w-3 shrink-0" />
                          <span className="truncate">{h.ingeniero.split(' ')[0]}</span>
                        </Badge>
                      )}
                      {h.nombre && (
                        <Badge variant="secondary" className="text-[11px] px-1.5 py-0 truncate max-w-32">
                          {h.nombre}
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs font-mono text-muted-foreground tabular-nums shrink-0">
                      {h.totalKm} km · {pesos(h.costo || 0)}
                    </span>
                  </div>
                  <TypographyMuted className="mt-1.5 text-xs leading-relaxed">
                    {(h.paradas || []).map((p) => p.nombre).join(' → ')}
                  </TypographyMuted>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <Button size="xs" onClick={() => onLoadHistory(h, true)}>
                      <ArrowClockwise weight="bold" />
                      Usar hoy
                    </Button>
                    <Button variant="outline" size="xs" onClick={() => onLoadHistory(h, false)}>
                      <PencilSimpleLine weight="duotone" />
                      Editar
                    </Button>
                    <ActionTooltip label="Eliminar del historial">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="ml-auto text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteHistory(h)}
                      >
                        <Trash />
                      </Button>
                    </ActionTooltip>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* ================= PAGINACIÓN SHADCN/UI ================= */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-border/50">
              <TypographyMuted className="text-xs tabular-nums">
                Página {paginaSegura} de {totalPages}
              </TypographyMuted>
              <Pagination className="w-auto mx-0">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      disabled={paginaSegura <= 1}
                      onClick={() => irAPagina(paginaSegura - 1)}
                    />
                  </PaginationItem>

                  {paginasVisibles.map((item, idx) =>
                    typeof item === 'string' ? (
                      <PaginationItem key={`${item}-${idx}`}>
                        <PaginationEllipsis />
                      </PaginationItem>
                    ) : (
                      <PaginationItem key={item}>
                        <PaginationLink
                          isActive={item === paginaSegura}
                          onClick={() => irAPagina(item)}
                        >
                          {item}
                        </PaginationLink>
                      </PaginationItem>
                    )
                  )}

                  <PaginationItem>
                    <PaginationNext
                      disabled={paginaSegura >= totalPages}
                      onClick={() => irAPagina(paginaSegura + 1)}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </>
      )}
    </div>
  );
}

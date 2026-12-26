/**
 * @fileoverview Módulo de Historial y Estadísticas de Rutas (`HistoryAnalyticsTab.jsx`).
 *
 * Funcionalidades principales:
 * - KPIs ejecutivos reactivos al filtro activo (rutas, km acumulados, combustible y promedio/día).
 * - Sucursales frecuentes interactivas (1 clic filtra por esa sucursal).
 * - Barra unificada con buscador, filtro de ingeniero (Admin), pestañas de tipo y selector de página.
 * - Tabla de datos shadcn/ui en escritorio (`md+`) y tarjetas compactas en móvil (`< md`).
 * - Paginación oficial shadcn/ui (`10 / 20 / 50` por página) en pie + flechas rápidas en cabecera.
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
  X,
  CaretLeft,
  CaretRight,
  MapPin,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { ActionTooltip } from '@/components/ui/tooltip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import { cn, norm, fechaLarga, pesos, calcularSemanaISO } from '@/lib/utils';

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
  const hayFiltrosActivos =
    Boolean(q.trim()) || filtroTipo !== 'todos' || filtroIng !== 'todos';

  const filtrados = useMemo(() => {
    const nq = norm(q);
    return (historial || []).filter((h) => {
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

  // KPIs reactivos a los filtros activos
  const kpis = useMemo(() => {
    const base = filtrados;
    const totalRutas = base.length;
    const totalKm = base.reduce((s, h) => s + (Number(h.totalKm) || 0), 0);
    const totalCosto = base.reduce((s, h) => s + (Number(h.costo) || 0), 0);
    const promedioKm = totalRutas > 0 ? Math.round(totalKm / totalRutas) : 0;

    // Top sucursales sobre el universo del ingeniero/tipo seleccionado (antes del texto q para poder alternarlas)
    const conteo = new Map();
    (historial || []).forEach((h) => {
      const tipoRuta = h.tipo || 'comprobacion';
      if (filtroTipo !== 'todos' && tipoRuta !== filtroTipo) return;
      if (filtroIng !== 'todos' && h.ingeniero !== filtroIng) return;
      (h.paradas || []).forEach((p) => {
        if (!p.temporal && p.nombre) {
          conteo.set(p.nombre, (conteo.get(p.nombre) || 0) + 1);
        }
      });
    });
    const topTiendas = [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { totalRutas, totalKm, totalCosto, promedioKm, topTiendas };
  }, [filtrados, historial, filtroTipo, filtroIng]);

  const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
  const paginaSegura = Math.min(page, totalPages);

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

  const limpiarFiltros = () => {
    setQ('');
    setFiltroTipo('todos');
    setFiltroIng('todos');
  };

  const paginasVisibles = useMemo(
    () => obtenerPaginasVisibles(paginaSegura, totalPages),
    [paginaSegura, totalPages]
  );

  return (
    <div className="flex flex-col gap-3.5 min-w-0">
      {/* ================= KPIS EJECUTIVOS (REACTIVOS AL FILTRO) ================= */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card className="p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Rutas</span>
            <CalendarCheck weight="duotone" className="h-4 w-4 text-primary/70" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
            <TypographyLarge className="text-base sm:text-xl font-bold tabular-nums">
              {kpis.totalRutas}
            </TypographyLarge>
            {hayFiltrosActivos && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                de {historial.length}
              </span>
            )}
          </div>
        </Card>

        <Card className="p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Acumulado</span>
            <Path weight="duotone" className="h-4 w-4 text-emerald-500/80" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
            <TypographyLarge className="text-base sm:text-xl font-bold tabular-nums">
              {kpis.totalKm.toLocaleString('es-MX')} km
            </TypographyLarge>
            {kpis.promedioKm > 0 && (
              <span className="hidden sm:inline text-[11px] text-muted-foreground tabular-nums">
                ~{kpis.promedioKm} km/ruta
              </span>
            )}
          </div>
        </Card>

        <Card className="p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-medium uppercase tracking-wider">Combustible</span>
            <GasPump weight="duotone" className="h-4 w-4 text-amber-500/80" />
          </div>
          <TypographyLarge className="mt-1 text-base sm:text-xl font-bold tabular-nums">
            {pesos(kpis.totalCosto).replace('.00', '')}
          </TypographyLarge>
        </Card>
      </div>

      {/* ================= BARRA UNIFICADA DE FILTROS Y FRECUENTES ================= */}
      <Card ref={listaTopRef} className="overflow-hidden">
        <div className="p-3 space-y-2.5">
          {/* Fila 1: Buscador + Filtro Ingeniero */}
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
                className="pl-8 pr-8"
              />
              {q && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Limpiar búsqueda"
                  onClick={() => setQ('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 text-muted-foreground hover:text-foreground"
                >
                  <X weight="bold" className="h-3 w-3" />
                </Button>
              )}
            </div>

            {mostrarColIngeniero && (
              <Select value={filtroIng} onValueChange={setFiltroIng}>
                <SelectTrigger className="h-8 pointer-coarse:min-h-10 sm:w-56 text-xs">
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

          {/* Fila 2: Tabs de tipo + Controles de paginación rápida */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Tabs value={filtroTipo} onValueChange={setFiltroTipo}>
                <TabsList className="h-8">
                  <TabsTrigger value="todos" className="text-xs px-2.5">
                    Todos
                  </TabsTrigger>
                  <TabsTrigger value="comprobacion" className="text-xs px-2.5">
                    Comprobación
                  </TabsTrigger>
                  <TabsTrigger value="anticipo" className="text-xs px-2.5">
                    Anticipo
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {hayFiltrosActivos && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={limpiarFiltros}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X weight="bold" className="h-3 w-3" />
                  Limpiar
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground ml-auto">
              <span className="tabular-nums">
                {filtrados.length === 0
                  ? '0 rutas'
                  : `${rangoInicio}–${rangoFin} de ${filtrados.length}`}
              </span>
              <Select
                value={String(pageSize)}
                onValueChange={(v) => setPageSize(Number(v))}
              >
                <SelectTrigger
                  aria-label="Rutas por página"
                  className="h-8 pointer-coarse:min-h-9 w-[104px] text-xs px-2.5"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 / pág</SelectItem>
                  <SelectItem value="20">20 / pág</SelectItem>
                  <SelectItem value="50">50 / pág</SelectItem>
                </SelectContent>
              </Select>

              {totalPages > 1 && (
                <div className="hidden sm:inline-flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label="Página anterior"
                    disabled={paginaSegura <= 1}
                    onClick={() => irAPagina(paginaSegura - 1)}
                  >
                    <CaretLeft weight="bold" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label="Página siguiente"
                    disabled={paginaSegura >= totalPages}
                    onClick={() => irAPagina(paginaSegura + 1)}
                  >
                    <CaretRight weight="bold" />
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Fila 3: Sucursales frecuentes clicables como filtro rápido */}
          {kpis.topTiendas.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-border/50">
              <span className="text-[11px] text-muted-foreground mr-0.5 flex items-center gap-1">
                <MapPin weight="duotone" className="h-3 w-3" />
                Frecuentes:
              </span>
              {kpis.topTiendas.map(([nombre, veces]) => {
                const activa = norm(q) === norm(nombre);
                return (
                  <Button
                    key={nombre}
                    type="button"
                    size="xs"
                    variant={activa ? 'default' : 'secondary'}
                    onClick={() => setQ(activa ? '' : nombre)}
                    className="h-6 px-2 text-[11px] font-normal rounded-full"
                  >
                    <span>{nombre}</span>
                    <span className="opacity-70 tabular-nums">· {veces}</span>
                  </Button>
                );
              })}
            </div>
          )}
        </div>

        {/* ================= CONTENIDO: TABLA (DESKTOP) / CARDS (MÓVIL) ================= */}
        {filtrados.length === 0 ? (
          <div className="border-t border-border/60 bg-muted/15 px-4 py-10 text-center">
            <div className="flex flex-col items-center justify-center">
              <FolderOpen weight="duotone" className="mb-2 h-7 w-7 text-muted-foreground/60" />
              <TypographySmall className="text-foreground">
                Sin rutas coincidentes
              </TypographySmall>
              <TypographyMuted className="mt-0.5 text-xs">
                {hayFiltrosActivos
                  ? 'Prueba limpiando los filtros o cambiando de término de búsqueda.'
                  : 'Guarda una ruta desde la pestaña Rutas para consultarla o reutilizarla aquí.'}
              </TypographyMuted>
              {hayFiltrosActivos && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={limpiarFiltros}
                  className="mt-3"
                >
                  Limpiar filtros
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Vista Escritorio (md+): Data Table limpia y escaneable */}
            <div className="hidden md:block border-t border-border/60">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="w-[180px] text-[11px] uppercase tracking-wider">
                      Fecha
                    </TableHead>
                    <TableHead className="w-[130px] text-[11px] uppercase tracking-wider">
                      Tipo
                    </TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">
                      Recorrido
                    </TableHead>
                    <TableHead className="w-[140px] text-right text-[11px] uppercase tracking-wider">
                      Km / Costo
                    </TableHead>
                    <TableHead className="w-[156px] text-right text-[11px] uppercase tracking-wider">
                      Acciones
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginados.map((h) => {
                    const paradas = h.paradas || [];
                    const sem = h.fecha ? calcularSemanaISO(h.fecha)?.semana : null;
                    return (
                      <TableRow key={h.id} className="group">
                        <TableCell className="py-2.5 align-top">
                          <div className="font-medium text-xs capitalize text-foreground">
                            {fechaLarga(h.fecha)}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground">
                            {sem && <span className="font-mono tabular-nums">Sem. {sem}</span>}
                            {mostrarColIngeniero && h.ingeniero && (
                              <span className="inline-flex items-center gap-0.5 truncate max-w-28">
                                · <User weight="bold" className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">{h.ingeniero.split(' ')[0]}</span>
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="py-2.5 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[11px] px-1.5 py-0 font-medium',
                                h.tipo === 'anticipo'
                                  ? 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10'
                                  : 'text-blue-600 dark:text-blue-400 border-blue-500/40 bg-blue-500/10'
                              )}
                            >
                              {h.tipo === 'anticipo' ? 'Anticipo' : 'Comprobación'}
                            </Badge>
                            {h.nombre && (
                              <span className="text-[11px] text-muted-foreground truncate max-w-28">
                                {h.nombre}
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="py-2.5 align-top">
                          <p className="text-xs text-foreground/90 leading-relaxed line-clamp-2">
                            {paradas.map((p) => p.nombre).join(' → ') || 'Sin paradas'}
                          </p>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {paradas.length} {paradas.length === 1 ? 'parada' : 'paradas'}
                          </span>
                        </TableCell>

                        <TableCell className="py-2.5 align-top text-right font-mono tabular-nums">
                          <div className="text-xs font-semibold text-foreground">
                            {h.totalKm} km
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {pesos(h.costo || 0)}
                          </div>
                        </TableCell>

                        <TableCell className="py-2.5 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <ActionTooltip label="Cargar como ruta de hoy">
                              <Button
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() => onLoadHistory(h, true)}
                                className="h-7 px-2 text-[11px]"
                              >
                                <ArrowClockwise weight="bold" />
                                Usar hoy
                              </Button>
                            </ActionTooltip>
                            <ActionTooltip label="Editar esta ruta">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label="Editar ruta"
                                onClick={() => onLoadHistory(h, false)}
                              >
                                <PencilSimpleLine weight="duotone" />
                              </Button>
                            </ActionTooltip>
                            <ActionTooltip label="Eliminar del historial">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label="Eliminar ruta"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() => onDeleteHistory(h)}
                              >
                                <Trash />
                              </Button>
                            </ActionTooltip>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Vista Móvil (< md): Tarjetas compactas táctiles */}
            <div className="md:hidden divide-y divide-border/60 border-t border-border/60">
              {paginados.map((h) => {
                const paradas = h.paradas || [];
                const sem = h.fecha ? calcularSemanaISO(h.fecha)?.semana : null;
                return (
                  <div key={h.id} className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <TypographyH4 className="capitalize text-xs font-semibold">
                            {fechaLarga(h.fecha)}
                          </TypographyH4>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[11px] px-1.5 py-0',
                              h.tipo === 'anticipo'
                                ? 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10'
                                : 'text-blue-600 dark:text-blue-400 border-blue-500/40 bg-blue-500/10'
                            )}
                          >
                            {h.tipo === 'anticipo' ? 'Anticipo' : 'Comprobación'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground">
                          {sem && <span className="font-mono tabular-nums">Sem. {sem}</span>}
                          <span>· {paradas.length} paradas</span>
                          {mostrarColIngeniero && h.ingeniero && (
                            <span className="truncate">· {h.ingeniero.split(' ')[0]}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold">{h.totalKm} km</div>
                        <div className="text-[11px] text-muted-foreground">
                          {pesos(h.costo || 0)}
                        </div>
                      </div>
                    </div>

                    <TypographyMuted className="text-xs leading-relaxed">
                      {paradas.map((p) => p.nombre).join(' → ')}
                    </TypographyMuted>

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => onLoadHistory(h, true)}
                      >
                        <ArrowClockwise weight="bold" />
                        Usar hoy
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onLoadHistory(h, false)}
                      >
                        <PencilSimpleLine weight="duotone" />
                        Editar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Eliminar del historial"
                        className="ml-auto text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteHistory(h)}
                      >
                        <Trash />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ================= PIE DE PAGINACIÓN SHADCN/UI ================= */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-3 py-2.5 border-t border-border/60 bg-muted/20">
                <TypographyMuted className="text-xs tabular-nums">
                  Página {paginaSegura} de {totalPages} · {filtrados.length} rutas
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
      </Card>
    </div>
  );
}

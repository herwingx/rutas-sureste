/**
 * @fileoverview Dashboard Ejecutivo de Combustible y Kilometraje (`ExecutiveDashboardTab.jsx`).
 *
 * Diseñado para Administración, Coordinación y Dirección de Tiendas Neto:
 * - Filtros por periodo (Semana ISO actual, Últimas 4 semanas, Mes actual, Todo el historial),
 *   modalidad (Comprobación / Anticipo) y usuario/ingeniero.
 * - Ranking en tiempo real de quién consume más combustible y recorre más kilómetros.
 * - Desglose por Semana ISO (ciclo estándar de Tiendas Neto).
 * - Exportación directa de resumen administrativo en CSV y acceso rápido a Bitácora Oficial.
 */

import { useMemo, useState } from 'react';
import {
  ChartBar,
  GasPump,
  RoadHorizon,
  Trophy,
  CalendarBlank,
  DownloadSimple,
  FileXls,
  UsersThree,
  TrendUp,
  Funnel,
} from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  TypographySmall,
  TypographyMuted,
  TypographyMono,
} from '@/components/ui/typography';
import { calcularSemanaISO } from '@/lib/bitacora-excel';
import { cn, pesos, fechaMX } from '@/lib/utils';

const PERIODOS = [
  { id: 'semana', label: 'Semana actual' },
  { id: '4semanas', label: 'Últimas 4 semanas' },
  { id: 'mes', label: 'Mes actual' },
  { id: 'todo', label: 'Todo el historial' },
];

export function ExecutiveDashboardTab({
  historial = [],
  ingenieros = [],
  onOpenBitacora,
  toast,
}) {
  const [periodo, setPeriodo] = useState('4semanas');
  const [tipoFiltro, setTipoFiltro] = useState('todos'); // 'todos' | 'comprobacion' | 'anticipo'
  const [ingenieroFiltro, setIngenieroFiltro] = useState('todos');

  const hoyISO = useMemo(() => new Date().toLocaleDateString('en-CA'), []);
  const semActual = useMemo(() => calcularSemanaISO(hoyISO), [hoyISO]);

  // Lista única de ingenieros presentes en historial o directorio
  const listaIngenieros = useMemo(() => {
    const set = new Set();
    ingenieros.forEach((i) => i.nombre && set.add(i.nombre));
    historial.forEach((h) => h.ingeniero && set.add(h.ingeniero));
    return Array.from(set).sort();
  }, [ingenieros, historial]);

  // Mapa rápido de región por ingeniero
  const regionPorIng = useMemo(() => {
    const m = new Map();
    ingenieros.forEach((i) => m.set(i.nombre, i.region || 'SURESTE'));
    return m;
  }, [ingenieros]);

  // Filtrar historial según periodo, modalidad e ingeniero
  const rutasFiltradas = useMemo(() => {
    const ahora = new Date(hoyISO + 'T12:00:00');
    const mesActual = hoyISO.slice(0, 7); // YYYY-MM

    return (historial || []).filter((h) => {
      if (!h.fecha) return false;
      const tipo = h.tipo || 'comprobacion';
      if (tipoFiltro !== 'todos' && tipo !== tipoFiltro) return false;
      if (ingenieroFiltro !== 'todos' && (h.ingeniero || 'SIN ASIGNAR') !== ingenieroFiltro) {
        return false;
      }

      if (periodo === 'semana') {
        const s = calcularSemanaISO(h.fecha);
        return s.semana === semActual.semana && s.anio === semActual.anio;
      }
      if (periodo === '4semanas') {
        const d = new Date(h.fecha + 'T12:00:00');
        const diffDias = (ahora - d) / (1000 * 60 * 60 * 24);
        return diffDias >= -14 && diffDias <= 28;
      }
      if (periodo === 'mes') {
        return h.fecha.startsWith(mesActual);
      }
      return true;
    });
  }, [historial, periodo, tipoFiltro, ingenieroFiltro, hoyISO, semActual]);

  // KPIs globales del periodo
  const kpis = useMemo(() => {
    let totalKm = 0;
    let totalLitros = 0;
    let totalCosto = 0;
    let countComp = 0;
    let countAnt = 0;

    rutasFiltradas.forEach((r) => {
      totalKm += Number(r.totalKm || 0);
      totalLitros += Number(r.litros || 0);
      totalCosto += Number(r.costo || 0);
      if ((r.tipo || 'comprobacion') === 'anticipo') countAnt++;
      else countComp++;
    });

    const totalRutas = rutasFiltradas.length;
    const promedioRuta = totalRutas > 0 ? totalCosto / totalRutas : 0;

    return {
      totalKm: Math.round(totalKm),
      totalLitros: Math.round(totalLitros * 10) / 10,
      totalCosto,
      totalRutas,
      countComp,
      countAnt,
      promedioRuta,
    };
  }, [rutasFiltradas]);

  // Ranking por usuario / ingeniero ("Quién gasta más gasolina")
  const rankingIngenieros = useMemo(() => {
    const mapa = new Map();
    rutasFiltradas.forEach((r) => {
      const nombre = r.ingeniero || 'SIN ASIGNAR';
      const prev = mapa.get(nombre) || {
        nombre,
        region: regionPorIng.get(nombre) || 'SURESTE',
        km: 0,
        litros: 0,
        costo: 0,
        rutas: 0,
      };
      prev.km += Number(r.totalKm || 0);
      prev.litros += Number(r.litros || 0);
      prev.costo += Number(r.costo || 0);
      prev.rutas += 1;
      mapa.set(nombre, prev);
    });

    return Array.from(mapa.values())
      .map((item) => ({
        ...item,
        km: Math.round(item.km),
        litros: Math.round(item.litros * 10) / 10,
        pctCosto: kpis.totalCosto > 0 ? (item.costo / kpis.totalCosto) * 100 : 0,
      }))
      .sort((a, b) => b.costo - a.costo);
  }, [rutasFiltradas, regionPorIng, kpis.totalCosto]);

  const topConsumidor = rankingIngenieros[0] || null;
  const maxCostoRanking = topConsumidor?.costo || 1;

  // Evolución agrupada por Semana ISO (estándar Tiendas Neto)
  const resumenSemanal = useMemo(() => {
    const mapa = new Map();
    rutasFiltradas.forEach((r) => {
      const { semana, anio } = calcularSemanaISO(r.fecha);
      const key = `${anio}-S${String(semana).padStart(2, '0')}`;
      const prev = mapa.get(key) || {
        key,
        semana,
        anio,
        km: 0,
        litros: 0,
        costo: 0,
        rutas: 0,
      };
      prev.km += Number(r.totalKm || 0);
      prev.litros += Number(r.litros || 0);
      prev.costo += Number(r.costo || 0);
      prev.rutas += 1;
      mapa.set(key, prev);
    });

    return Array.from(mapa.values())
      .map((s) => ({
        ...s,
        km: Math.round(s.km),
        litros: Math.round(s.litros * 10) / 10,
      }))
      .sort((a, b) => b.key.localeCompare(a.key))
      .slice(0, 12);
  }, [rutasFiltradas]);

  const maxCostoSemanal = useMemo(
    () => Math.max(1, ...resumenSemanal.map((s) => s.costo)),
    [resumenSemanal]
  );

  // Exportar reporte administrativo CSV
  const exportarCSV = () => {
    if (!rutasFiltradas.length) {
      toast?.('No hay registros en este periodo para exportar', 'err');
      return;
    }
    const headers = [
      'Fecha',
      'Semana ISO',
      'Año',
      'Ingeniero / Usuario',
      'Región',
      'Modalidad',
      'Paradas',
      'Km Recorridos',
      'Litros',
      'Gasto Combustible (MXN)',
    ];
    const rows = rutasFiltradas.map((r) => {
      const { semana, anio } = calcularSemanaISO(r.fecha);
      const ing = r.ingeniero || 'SIN ASIGNAR';
      const reg = regionPorIng.get(ing) || 'SURESTE';
      const paradasTxt = (r.paradas || []).map((p) => p.nombre).join(' -> ');
      return [
        fechaMX(r.fecha),
        semana,
        anio,
        `"${ing}"`,
        `"${reg}"`,
        (r.tipo || 'comprobacion').toUpperCase(),
        `"${paradasTxt.replace(/"/g, '""')}"`,
        Math.round(Number(r.totalKm || 0)),
        Number(r.litros || 0).toFixed(2),
        Number(r.costo || 0).toFixed(2),
      ].join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-combustible-${periodo}-${hoyISO}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast?.('Reporte administrativo CSV descargado');
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6 min-w-0">
      {/* Cabecera ejecutiva */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              Reportes de Combustible y Operación
            </h2>
            <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
              Semana {semActual.semana} · {semActual.anio}
            </Badge>
          </div>
          <TypographyMuted className="text-xs mt-0.5">
            Control semanal y mensual de gastos de gasolina, kilometraje y consumo por usuario.
          </TypographyMuted>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={exportarCSV} className="gap-1.5">
            <DownloadSimple weight="bold" className="h-4 w-4" />
            <span>Exportar CSV</span>
          </Button>
          {onOpenBitacora && (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              onClick={() => onOpenBitacora('ambas')}
            >
              <FileXls weight="duotone" className="h-4 w-4" />
              <span>Bitácora Oficial</span>
            </Button>
          )}
        </div>
      </div>

      {/* Barra de filtros */}
      <Card className="p-3 bg-card/90 border-border/80 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-0.5 border border-border/60">
          {PERIODOS.map((p) => (
            <Button
              key={p.id}
              type="button"
              variant={periodo === p.id ? 'default' : 'ghost'}
              size="xs"
              onClick={() => setPeriodo(p.id)}
              className="text-xs h-7 px-2.5"
            >
              {p.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5 border border-border/60">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'comprobacion', label: 'Comprobación' },
              { id: 'anticipo', label: 'Anticipo' },
            ].map((t) => (
              <Button
                key={t.id}
                type="button"
                variant={tipoFiltro === t.id ? 'secondary' : 'ghost'}
                size="xs"
                onClick={() => setTipoFiltro(t.id)}
                className="text-[11px] h-7 px-2"
              >
                {t.label}
              </Button>
            ))}
          </div>

          <Select value={ingenieroFiltro} onValueChange={setIngenieroFiltro}>
            <SelectTrigger size="sm" className="w-[210px] bg-background text-xs">
              <Funnel weight="duotone" className="h-3.5 w-3.5 text-muted-foreground mr-1 shrink-0" />
              <SelectValue placeholder="Todos los usuarios" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los usuarios</SelectItem>
              {listaIngenieros.map((ing) => (
                <SelectItem key={ing} value={ing}>
                  {ing}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* 4 KPIs Principales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
        <Card className="p-4 border-border/80 bg-card/90 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate">Gasto Combustible</span>
            <GasPump weight="duotone" className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground truncate">
            {pesos(kpis.totalCosto)}
          </div>
          <TypographyMuted className="text-[11px] tabular-nums block truncate">
            Prom. {pesos(kpis.promedioRuta)} por ruta
          </TypographyMuted>
        </Card>

        <Card className="p-4 border-border/80 bg-card/90 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate">Kilometraje Total</span>
            <RoadHorizon weight="duotone" className="h-4 w-4 text-primary shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground truncate">
            {kpis.totalKm.toLocaleString('es-MX')} km
          </div>
          <TypographyMuted className="text-[11px] tabular-nums block truncate">
            {kpis.totalLitros.toLocaleString('es-MX')} L estimados
          </TypographyMuted>
        </Card>

        <Card className="p-4 border-border/80 bg-card/90 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate">Rutas Registradas</span>
            <CalendarBlank weight="duotone" className="h-4 w-4 text-sky-500 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
            {kpis.totalRutas}
          </div>
          <TypographyMuted className="text-[11px] tabular-nums block truncate">
            {kpis.countComp} comp. · {kpis.countAnt} anticipo
          </TypographyMuted>
        </Card>

        <Card className="p-4 border-amber-500/30 bg-amber-500/5 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-300">
            <span className="truncate font-medium">Mayor Consumo</span>
            <Trophy weight="duotone" className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold text-foreground truncate">
            {topConsumidor ? topConsumidor.nombre.split(' ').slice(0, 2).join(' ') : 'Sin datos'}
          </div>
          <TypographyMuted className="text-[11px] tabular-nums block truncate">
            {topConsumidor
              ? `${pesos(topConsumidor.costo)} (${topConsumidor.pctCosto.toFixed(0)}% del total)`
              : 'Guarda rutas para analizar'}
          </TypographyMuted>
        </Card>
      </div>

      {/* Grid Principal: Ranking por Usuario + Evolución Semanal ISO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        {/* Ranking: Quién gasta más gasolina */}
        <Card className="lg:col-span-7 p-4 border-border/80 bg-card/90 space-y-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <UsersThree weight="duotone" className="h-4 w-4 text-primary shrink-0" />
              <TypographySmall className="font-semibold text-sm truncate">
                Ranking de Gasto por Ingeniero / Usuario
              </TypographySmall>
            </div>
            <Badge variant="outline" className="text-[10px] shrink-0">
              {rankingIngenieros.length} activos
            </Badge>
          </div>

          {rankingIngenieros.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <ChartBar weight="duotone" className="mx-auto h-8 w-8 text-muted-foreground/50 mb-2" />
              <TypographyMuted className="text-xs">
                No hay rutas registradas en el periodo seleccionado.
              </TypographyMuted>
            </div>
          ) : (
            <div className="space-y-3">
              {rankingIngenieros.map((ing, idx) => {
                const anchoPct = Math.max(4, Math.round((ing.costo / maxCostoRanking) * 100));
                return (
                  <div key={ing.nombre} className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold font-mono',
                            idx === 0
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 ring-1 ring-amber-500/40'
                              : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-foreground truncate">{ing.nombre}</span>
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 shrink-0 hidden sm:inline-flex">
                          {ing.region}
                        </Badge>
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-2">
                        <TypographyMono className="text-xs font-bold text-foreground tabular-nums">
                          {pesos(ing.costo)}
                        </TypographyMono>
                        <span className="text-[10px] text-muted-foreground font-mono tabular-nums w-9 text-right">
                          {ing.pctCosto.toFixed(0)}%
                        </span>
                      </div>
                    </div>

                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-300',
                          idx === 0 ? 'bg-amber-500' : 'bg-primary'
                        )}
                        style={{ width: `${anchoPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                      <span>{ing.km.toLocaleString('es-MX')} km · {ing.litros} L</span>
                      <span>{ing.rutas} {ing.rutas === 1 ? 'ruta' : 'rutas'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Evolución Semanal (Semanas ISO Tiendas Neto) */}
        <Card className="lg:col-span-5 p-4 border-border/80 bg-card/90 space-y-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <TrendUp weight="duotone" className="h-4 w-4 text-emerald-500 shrink-0" />
              <TypographySmall className="font-semibold text-sm truncate">
                Gasto por Semana ISO
              </TypographySmall>
            </div>
            <Badge variant="outline" className="text-[10px] shrink-0">
              Ciclo Neto
            </Badge>
          </div>

          {resumenSemanal.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <TypographyMuted className="text-xs">
                Sin semanas registradas en este rango.
              </TypographyMuted>
            </div>
          ) : (
            <div className="space-y-2.5">
              {resumenSemanal.map((s) => {
                const anchoPct = Math.max(5, Math.round((s.costo / maxCostoSemanal) * 100));
                const esActual = s.semana === semActual.semana && s.anio === semActual.anio;
                return (
                  <div
                    key={s.key}
                    className={cn(
                      'rounded-lg border p-2.5 space-y-1.5 transition-colors',
                      esActual
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border/60 bg-background/50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold font-mono tabular-nums">
                          Sem {s.semana} ({s.anio})
                        </span>
                        {esActual && (
                          <Badge variant="default" className="text-[9px] px-1.5 py-0 h-4">
                            Actual
                          </Badge>
                        )}
                      </div>
                      <TypographyMono className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {pesos(s.costo)}
                      </TypographyMono>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${anchoPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                      <span>{s.km.toLocaleString('es-MX')} km · {s.litros} L</span>
                      <span>{s.rutas} {s.rutas === 1 ? 'día' : 'días'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

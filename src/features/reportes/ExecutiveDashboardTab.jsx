/**
 * @fileoverview Dashboard Ejecutivo Pro Max de Combustible y Operación (`ExecutiveDashboardTab.jsx`).
 *
 * Arquitectura analítica y contable (0 doble conteo):
 * - Comprobación = Gasto REAL ejecutado (única fuente de verdad).
 * - Anticipo     = Presupuesto / Proyección (solo para conciliación y desviación).
 * - Cruce con `bitacoras_semanales` para saldo neto de tarjeta (`Dispersión + Complementos - Real`).
 * - Visualizaciones con TanStack Charts (`@tanstack/charts`) + tablas paginadas shadcn/ui.
 * - Exportación ejecutiva multi-pestaña en Excel (`.xlsx`) y CSV conciliado.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  GasPump,
  RoadHorizon,
  CalendarBlank,
  DownloadSimple,
  FileXls,
  UsersThree,
  TrendUp,
  TrendDown,
  Funnel,
  Scales,
  Target,
  WarningCircle,
  Storefront,
  Wallet,
  ChartBar,
} from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DatePicker } from '@/components/ui/date-picker';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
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
  TypographySmall,
  TypographyMuted,
  TypographyMono,
} from '@/components/ui/typography';
import {
  GraficaAreaConciliacion,
  GraficaRankingEquipo,
  GraficaDesviacionSemanal,
} from '@/features/reportes/ReportesCharts';
import {
  PERIODOS_REPORTE,
  calcularAnaliticaReportes,
} from '@/lib/reportes-analytics';
import { exportarReporteEjecutivoExcel } from '@/lib/reportes-excel';
import { cn, pesos, fechaMX, calcularSemanaISO, hoy, api } from '@/lib/utils';

const ESTADO_BADGE = {
  en_presupuesto: {
    label: 'En presupuesto',
    cls: 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400',
  },
  ahorro: {
    label: 'Ahorro',
    cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  sobregiro: {
    label: 'Sobregiro',
    cls: 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400',
  },
  pendiente: {
    label: 'Pendiente',
    cls: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  no_planeado: {
    label: 'No planeado',
    cls: 'border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-400',
  },
};

function paginasVisibles(actual, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const out = [1];
  if (actual > 3) out.push('el-l');
  for (let i = Math.max(2, actual - 1); i <= Math.min(total - 1, actual + 1); i++) out.push(i);
  if (actual < total - 2) out.push('el-r');
  out.push(total);
  return out;
}

function formatDeltaPesos(n) {
  const num = Number(n) || 0;
  const sign = num > 0 ? '+' : num < 0 ? '−' : '';
  return `${sign}${pesos(Math.abs(num))}`;
}

export function ExecutiveDashboardTab({
  historial = [],
  ingenieros = [],
  onOpenBitacora,
  toast,
}) {
  const hoyISO = useMemo(() => hoy(), []);
  const semActual = useMemo(() => calcularSemanaISO(hoyISO), [hoyISO]);

  const [periodo, setPeriodo] = useState('4semanas');
  const [fechaDesde, setFechaDesde] = useState(() => {
    const d = new Date(hoyISO + 'T12:00:00');
    d.setDate(d.getDate() - 30);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [fechaHasta, setFechaHasta] = useState(hoyISO);
  const [ingenieroFiltro, setIngenieroFiltro] = useState('todos');
  const [regionFiltro, setRegionFiltro] = useState('todas');

  const [subTab, setSubTab] = useState('conciliacion'); // 'conciliacion' | 'equipo' | 'tiendas' | 'resumen'
  const [vistaConciliacion, setVistaConciliacion] = useState('semanal'); // 'semanal' | 'diaria'
  const [bitacoras, setBitacoras] = useState([]);
  const [exportandoXlsx, setExportandoXlsx] = useState(false);

  // Paginación para tablas largas (Conciliación Diaria y Tiendas)
  const [pageDia, setPageDia] = useState(1);
  const [pageTiendas, setPageTiendas] = useState(1);
  const PAGE_SIZE = 12;

  useEffect(() => {
    let cancelado = false;
    api('GET', '/api/bitacoras')
      .then((res) => {
        if (!cancelado && Array.isArray(res?.bitacoras)) {
          setBitacoras(res.bitacoras);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const listaIngenieros = useMemo(() => {
    const set = new Set();
    ingenieros.forEach((i) => i.nombre && set.add(i.nombre));
    historial.forEach((h) => h.ingeniero && set.add(h.ingeniero));
    return Array.from(set).sort();
  }, [ingenieros, historial]);

  const listaRegiones = useMemo(() => {
    const set = new Set();
    ingenieros.forEach((i) => i.region && set.add(i.region.toUpperCase()));
    return Array.from(set).sort();
  }, [ingenieros]);

  const analitica = useMemo(
    () =>
      calcularAnaliticaReportes({
        historial,
        ingenieros,
        bitacoras,
        periodo,
        fechaDesde,
        fechaHasta,
        ingenieroFiltro,
        regionFiltro,
        hoyISO,
      }),
    [historial, ingenieros, bitacoras, periodo, fechaDesde, fechaHasta, ingenieroFiltro, regionFiltro, hoyISO]
  );

  useEffect(() => {
    setPageDia(1);
    setPageTiendas(1);
  }, [periodo, fechaDesde, fechaHasta, ingenieroFiltro, regionFiltro]);

  // Paginación Conciliación Diaria
  const totalPagesDia = Math.max(1, Math.ceil(analitica.conciliacionDiaria.length / PAGE_SIZE));
  const pageDiaSegura = Math.min(pageDia, totalPagesDia);
  const filasDiaPaginadas = useMemo(() => {
    const s = (pageDiaSegura - 1) * PAGE_SIZE;
    return analitica.conciliacionDiaria.slice(s, s + PAGE_SIZE);
  }, [analitica.conciliacionDiaria, pageDiaSegura]);

  // Paginación Tiendas y Cobertura
  const totalPagesTiendas = Math.max(1, Math.ceil(analitica.tiendasCobertura.length / PAGE_SIZE));
  const pageTiendasSegura = Math.min(pageTiendas, totalPagesTiendas);
  const filasTiendasPaginadas = useMemo(() => {
    const s = (pageTiendasSegura - 1) * PAGE_SIZE;
    return analitica.tiendasCobertura.slice(s, s + PAGE_SIZE);
  }, [analitica.tiendasCobertura, pageTiendasSegura]);

  const handleExportarExcel = async () => {
    if (!analitica.rutasEnRango.length) {
      toast?.('No hay registros en este periodo para exportar', 'err');
      return;
    }
    setExportandoXlsx(true);
    try {
      const filtrosTxt = [
        ingenieroFiltro !== 'todos' ? `Ing: ${ingenieroFiltro}` : 'Todos los ingenieros',
        regionFiltro !== 'todas' ? `Región: ${regionFiltro}` : 'Todas las regiones',
      ].join(' · ');
      await exportarReporteEjecutivoExcel({ analitica, filtrosLabel: filtrosTxt });
      toast?.('Reporte Ejecutivo (.xlsx) descargado');
    } catch (err) {
      toast?.('Error al generar Excel: ' + err.message, 'err');
    } finally {
      setExportandoXlsx(false);
    }
  };

  const handleExportarCSV = () => {
    if (!analitica.conciliacionDiaria.length) {
      toast?.('No hay registros en este periodo para exportar', 'err');
      return;
    }
    const headers = [
      'Fecha',
      'Semana ISO',
      'Ingeniero',
      'Región',
      'Anticipo (MXN)',
      'Real Comprobado (MXN)',
      'Varianza (MXN)',
      'Anticipo (km)',
      'Real (km)',
      'Estado',
      'Recorrido',
    ];
    const rows = analitica.conciliacionDiaria.map((d) =>
      [
        fechaMX(d.fecha),
        `S${d.semana}`,
        `"${d.ingeniero}"`,
        `"${d.region}"`,
        d.anticipoCosto.toFixed(2),
        d.realCosto.toFixed(2),
        d.varianzaCosto.toFixed(2),
        d.anticipoKm,
        d.realKm,
        `"${ESTADO_BADGE[d.estado]?.label || d.estado}"`,
        `"${(d.paradasTexto || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conciliacion-combustible-${periodo}-${hoyISO}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast?.('CSV de conciliación descargado');
  };

  const esSobregiroGlobal = analitica.varianza.costo > 0;
  const tieneAlertas =
    analitica.alertas.pendientesComprobar > 0 ||
    analitica.alertas.emergenciasSinAnticipo > 0 ||
    analitica.alertas.semanasSobregiro > 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6 min-w-0">
      {/* ================= CABECERA EJECUTIVA (dashboard-01) ================= */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              Reportes y Conciliación
            </h2>
            <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
              Sem. {semActual.semana} · {semActual.anio}
            </Badge>
          </div>
          <TypographyMuted className="text-xs mt-0.5">
            Comprobación como gasto real ejecutado vs Anticipo presupuestado (0 doble conteo).
          </TypographyMuted>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {listaRegiones.length > 1 && (
            <Select value={regionFiltro} onValueChange={setRegionFiltro}>
              <SelectTrigger size="sm" className="w-[140px] bg-card text-xs h-8">
                <SelectValue placeholder="Regiones" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas las regiones</SelectItem>
                {listaRegiones.map((reg) => (
                  <SelectItem key={reg} value={reg}>
                    {reg}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={ingenieroFiltro} onValueChange={setIngenieroFiltro}>
            <SelectTrigger size="sm" className="w-[185px] bg-card text-xs h-8">
              <Funnel weight="duotone" className="h-3.5 w-3.5 text-muted-foreground mr-1 shrink-0" />
              <SelectValue placeholder="Todos los ingenieros" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los ingenieros</SelectItem>
              {listaIngenieros.map((ing) => (
                <SelectItem key={ing} value={ing}>
                  {ing}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={handleExportarCSV} className="h-8 gap-1.5 text-xs">
            <DownloadSimple weight="bold" className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>
          <Button
            size="sm"
            variant="emerald"
            disabled={exportandoXlsx}
            onClick={handleExportarExcel}
            className="h-8 gap-1.5 text-xs"
          >
            <FileXls weight="duotone" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{exportandoXlsx ? 'Generando…' : 'Excel (.xlsx)'}</span>
            <span className="sm:hidden">.xlsx</span>
          </Button>
          {onOpenBitacora && (
            <Button variant="secondary" size="sm" className="h-8 text-xs" onClick={() => onOpenBitacora('ambas')}>
              Bitácora
            </Button>
          )}
        </div>
      </div>

      {/* ================= 4 KPI CARDS (shadcn dashboard-01 @container/card) ================= */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4 min-w-0">
        {/* KPI 1: Gasto Real (Comprobación) */}
        <Card className="@container/card flex flex-col justify-between gap-3.5 rounded-xl border-border/80 bg-linear-to-t from-primary/[0.04] to-card dark:from-primary/[0.07] dark:to-card p-5 shadow-xs min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
              Gasto Real
            </span>
            <Badge
              variant="outline"
              className="shrink-0 gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            >
              <GasPump weight="duotone" className="h-3 w-3" aria-hidden="true" />
              {analitica.real.rutas}d
            </Badge>
          </div>
          <div className="text-2xl @[240px]/card:text-3xl font-semibold tabular-nums tracking-tight text-foreground truncate">
            {pesos(analitica.real.costo)}
          </div>
          <div className="space-y-0.5 text-xs">
            <div className="font-medium text-foreground flex items-center gap-1.5 truncate">
              <span>{analitica.real.km.toLocaleString('es-MX')} km recorridos</span>
              <RoadHorizon weight="duotone" className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground truncate">
              {analitica.real.visitas} tiendas comprobadas en el periodo
            </p>
          </div>
        </Card>

        {/* KPI 2: Presupuesto (Anticipo) */}
        <Card className="@container/card flex flex-col justify-between gap-3.5 rounded-xl border-border/80 bg-linear-to-t from-primary/[0.04] to-card dark:from-primary/[0.07] dark:to-card p-5 shadow-xs min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
              Presupuesto (Anticipo)
            </span>
            <Badge
              variant="outline"
              className="shrink-0 gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums"
            >
              <CalendarBlank weight="duotone" className="h-3 w-3 text-blue-500" aria-hidden="true" />
              {analitica.anticipo.rutas}d
            </Badge>
          </div>
          <div className="text-2xl @[240px]/card:text-3xl font-semibold tabular-nums tracking-tight text-foreground truncate">
            {pesos(analitica.anticipo.costo)}
          </div>
          <div className="space-y-0.5 text-xs">
            <div className="font-medium text-foreground flex items-center gap-1.5 truncate">
              <span>{analitica.anticipo.km.toLocaleString('es-MX')} km planeados</span>
            </div>
            <p className="text-muted-foreground truncate">
              Proyección solicitada para conciliación
            </p>
          </div>
        </Card>

        {/* KPI 3: Varianza Real vs Anticipo */}
        <Card className="@container/card flex flex-col justify-between gap-3.5 rounded-xl border-border/80 bg-linear-to-t from-primary/[0.04] to-card dark:from-primary/[0.07] dark:to-card p-5 shadow-xs min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
              Varianza Real vs Ant.
            </span>
            {analitica.varianza.pct != null ? (
              <Badge
                variant="outline"
                className={cn(
                  'shrink-0 gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums',
                  esSobregiroGlobal
                    ? 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                )}
              >
                {esSobregiroGlobal ? (
                  <TrendUp weight="bold" className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <TrendDown weight="bold" className="h-3 w-3" aria-hidden="true" />
                )}
                {analitica.varianza.pct > 0 ? '+' : ''}
                {analitica.varianza.pct.toFixed(1)}%
              </Badge>
            ) : (
              <Badge variant="outline" className="shrink-0 rounded-lg px-2 py-0.5 text-[11px]">
                —
              </Badge>
            )}
          </div>
          <div
            className={cn(
              'text-2xl @[240px]/card:text-3xl font-semibold tabular-nums tracking-tight truncate',
              analitica.anticipo.costo === 0
                ? 'text-foreground'
                : esSobregiroGlobal
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            )}
          >
            {formatDeltaPesos(analitica.varianza.costo)}
          </div>
          <div className="space-y-0.5 text-xs">
            <div className="font-medium text-foreground flex items-center gap-1.5 truncate">
              <span>
                {analitica.anticipo.costo === 0
                  ? 'Sin anticipos registrados'
                  : esSobregiroGlobal
                    ? 'Sobregiro sobre presupuesto'
                    : 'Ahorro sobre presupuesto'}
              </span>
              {analitica.anticipo.costo > 0 &&
                (esSobregiroGlobal ? (
                  <TrendUp weight="bold" className="h-3.5 w-3.5 text-red-500 shrink-0" aria-hidden="true" />
                ) : (
                  <TrendDown weight="bold" className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                ))}
            </div>
            <p className="text-muted-foreground tabular-nums truncate">
              {analitica.varianza.pct != null
                ? `${analitica.varianza.km > 0 ? '+' : ''}${analitica.varianza.km} km de diferencia`
                : 'Agrega anticipos para conciliar'}
            </p>
          </div>
        </Card>

        {/* KPI 4: Eficiencia y Precisión */}
        <Card className="@container/card flex flex-col justify-between gap-3.5 rounded-xl border-border/80 bg-linear-to-t from-primary/[0.04] to-card dark:from-primary/[0.07] dark:to-card p-5 shadow-xs min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
              Costo por Tienda
            </span>
            <Badge
              variant="outline"
              className="shrink-0 gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium tabular-nums"
            >
              <Target weight="duotone" className="h-3 w-3 text-sky-500" aria-hidden="true" />
              {analitica.precisionGlobal != null ? `${analitica.precisionGlobal}%` : `${analitica.real.litros}L`}
            </Badge>
          </div>
          <div className="text-2xl @[240px]/card:text-3xl font-semibold tabular-nums tracking-tight text-foreground truncate">
            {analitica.real.visitas > 0 ? pesos(analitica.real.costoPorTienda) : '—'}
          </div>
          <div className="space-y-0.5 text-xs">
            <div className="font-medium text-foreground flex items-center gap-1.5 truncate">
              <span>
                {analitica.real.visitas > 0
                  ? `${analitica.real.kmPorTienda.toFixed(1)} km promedio por tienda`
                  : 'Sin visitas comprobadas'}
              </span>
            </div>
            <p className="text-muted-foreground tabular-nums truncate">
              {analitica.precisionGlobal != null
                ? `Precisión de planeación ${analitica.precisionGlobal}% · ${analitica.real.litros} L`
                : `${analitica.real.litros} L estimados en el periodo`}
            </p>
          </div>
        </Card>
      </div>

      {/* ================= HERO INTERACTIVE AREA CHART (shadcn dashboard-01) ================= */}
      <Card className="rounded-xl border-border/80 bg-card p-4 sm:p-5 space-y-4 shadow-xs min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <TypographySmall className="font-semibold text-sm sm:text-base block">
              Anticipo vs Comprobación Real
            </TypographySmall>
            <TypographyMuted className="text-xs block mt-0.5">
              Comparativa semanal de presupuesto solicitado contra gasto comprobado ({analitica.serieSemanal.length} sem.)
            </TypographyMuted>
          </div>

          {/* Selector segmentado de rango integrado al header de la gráfica (estilo dashboard-01) */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-0.5 border border-border/60 shrink-0">
            {PERIODOS_REPORTE.map((p) => (
              <Button
                key={p.id}
                type="button"
                variant={periodo === p.id ? 'secondary' : 'ghost'}
                size="xs"
                onClick={() => setPeriodo(p.id)}
                className={cn(
                  'text-[11px] h-7 px-2.5 rounded-md',
                  periodo === p.id && 'bg-background text-foreground shadow-2xs font-semibold hover:bg-background'
                )}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>

        {periodo === 'personalizado' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60 text-xs">
            <span className="text-muted-foreground font-medium">Rango personalizado:</span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Desde</span>
              <DatePicker value={fechaDesde} onChange={setFechaDesde} className="h-8" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Hasta</span>
              <DatePicker value={fechaHasta} onChange={setFechaHasta} className="h-8" />
            </div>
          </div>
        )}

        <GraficaAreaConciliacion serieSemanal={analitica.serieSemanal} />
      </Card>

      {/* ================= ALERTAS OPERATIVAS ================= */}
      {tieneAlertas && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs">
          <WarningCircle weight="duotone" className="h-4 w-4 text-amber-500 shrink-0" />
          <span className="font-medium text-foreground">Hallazgos del periodo:</span>
          {analitica.alertas.pendientesComprobar > 0 && (
            <Badge
              variant="outline"
              className="text-[11px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            >
              {analitica.alertas.pendientesComprobar} días con anticipo pendientes de comprobar
            </Badge>
          )}
          {analitica.alertas.emergenciasSinAnticipo > 0 && (
            <Badge
              variant="outline"
              className="text-[11px] border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300"
            >
              {analitica.alertas.emergenciasSinAnticipo} rutas comprobadas sin anticipo previo
            </Badge>
          )}
          {analitica.alertas.semanasSobregiro > 0 && (
            <Badge
              variant="outline"
              className="text-[11px] border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
            >
              {analitica.alertas.semanasSobregiro} sem. con sobregiro (&gt;5%)
            </Badge>
          )}
        </div>
      )}

      {/* ================= TABS DE TABLAS Y ANALÍTICA DETALLADA (dashboard-01) ================= */}
      <Tabs value={subTab} onValueChange={setSubTab} className="space-y-4">
        <TabsList className="w-full sm:w-auto flex flex-wrap h-auto p-1 gap-1">
          <TabsTrigger value="conciliacion" className="text-xs gap-1.5">
            <Scales weight="duotone" className="h-3.5 w-3.5" />
            Conciliación
            <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px] tabular-nums">
              {analitica.conciliacionSemanal.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="equipo" className="text-xs gap-1.5">
            <UsersThree weight="duotone" className="h-3.5 w-3.5" />
            Equipo y Eficiencia
          </TabsTrigger>
          <TabsTrigger value="tiendas" className="text-xs gap-1.5">
            <Storefront weight="duotone" className="h-3.5 w-3.5" />
            Tiendas y Cobertura
          </TabsTrigger>
          <TabsTrigger value="resumen" className="text-xs gap-1.5">
            <ChartBar weight="duotone" className="h-3.5 w-3.5" />
            Desviación y Tarjeta
          </TabsTrigger>
        </TabsList>

        {/* ==================== TAB: DESVIACIÓN, RANKING Y TARJETA ==================== */}
        <TabsContent value="resumen" className="space-y-4 mt-0">
          {/* Grid 2 columnas: Ranking Equipo + Dispersión Eficiencia */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
            <Card className="lg:col-span-6 p-4 border-border/80 bg-card/90 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <TypographySmall className="font-semibold text-sm">
                    Gasto Real por Ingeniero
                  </TypographySmall>
                  <TypographyMuted className="text-[11px] block">
                    Solo comprobaciones ejecutadas (MXN).
                  </TypographyMuted>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  {analitica.equipoEficiencia.length} activos
                </Badge>
              </div>
              <GraficaRankingEquipo equipoEficiencia={analitica.equipoEficiencia} />
            </Card>

            <Card className="lg:col-span-6 p-4 border-border/80 bg-card/90 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <TypographySmall className="font-semibold text-sm">
                    Desviación Semanal (Ahorro vs Sobregiro)
                  </TypographySmall>
                  <TypographyMuted className="text-[11px] block">
                    Barras en rojo (+) indican sobregiro sobre el anticipo; en verde (−) indican ahorro.
                  </TypographyMuted>
                </div>
                <Scales weight="duotone" className="h-4 w-4 text-primary shrink-0" />
              </div>
              <GraficaDesviacionSemanal serieSemanal={analitica.serieSemanal} />
            </Card>
          </div>

          {/* Conciliación de Tarjeta (Cruce con bitacoras_semanales) */}
          <Card className="p-4 border-border/80 bg-card/90">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Wallet weight="duotone" className="h-4 w-4 text-primary" />
                <TypographySmall className="font-semibold text-sm">
                  Conciliación de Tarjeta de Gasolina (Bitácoras Guardadas)
                </TypographySmall>
              </div>
              <Badge variant="secondary" className="text-[11px] tabular-nums">
                {analitica.tarjeta.bitacorasCount} bitácoras en periodo
              </Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                <span className="text-[11px] text-muted-foreground block">Dispersión</span>
                <TypographyMono className="text-sm font-bold tabular-nums mt-0.5 block">
                  {pesos(analitica.tarjeta.dispersion)}
                </TypographyMono>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                <span className="text-[11px] text-muted-foreground block">Complementos</span>
                <TypographyMono className="text-sm font-bold tabular-nums mt-0.5 block">
                  {pesos(analitica.tarjeta.complementos)}
                </TypographyMono>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                <span className="text-[11px] text-muted-foreground block">Gasto Real Comprobado</span>
                <TypographyMono className="text-sm font-bold tabular-nums mt-0.5 block">
                  {pesos(analitica.real.costo)}
                </TypographyMono>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                <span className="text-[11px] text-muted-foreground block">Saldo Neto en Tarjeta</span>
                <TypographyMono
                  className={cn(
                    'text-sm font-bold tabular-nums mt-0.5 block',
                    analitica.tarjeta.saldoNeto == null
                      ? 'text-muted-foreground'
                      : analitica.tarjeta.saldoNeto >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                  )}
                >
                  {analitica.tarjeta.saldoNeto != null
                    ? formatDeltaPesos(analitica.tarjeta.saldoNeto)
                    : 'Sin dispersión'}
                </TypographyMono>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* ==================== TAB 2: CONCILIACIÓN (SEMANAL / DIARIA) ==================== */}
        <TabsContent value="conciliacion" className="mt-0">
          <Card className="overflow-hidden border-border/80 bg-card/90">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-border/60">
              <div>
                <TypographySmall className="font-semibold text-sm">
                  Conciliación Anticipo vs Comprobación Real
                </TypographySmall>
                <TypographyMuted className="text-[11px] block">
                  Diferencia positiva (+) indica sobregiro; negativa (−) indica ahorro sobre el presupuesto.
                </TypographyMuted>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-0.5 border border-border/60">
                <Button
                  type="button"
                  size="xs"
                  variant={vistaConciliacion === 'semanal' ? 'default' : 'ghost'}
                  onClick={() => setVistaConciliacion('semanal')}
                >
                  Por Semana ISO ({analitica.conciliacionSemanal.length})
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={vistaConciliacion === 'diaria' ? 'default' : 'ghost'}
                  onClick={() => setVistaConciliacion('diaria')}
                >
                  Por Día ({analitica.conciliacionDiaria.length})
                </Button>
              </div>
            </div>

            {vistaConciliacion === 'semanal' ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableHead className="text-[11px] uppercase">Semana ISO</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Anticipo</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Real</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Varianza</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Km Real / Ant.</TableHead>
                      <TableHead className="text-right text-[11px] uppercase">Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {analitica.conciliacionSemanal.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                          Sin datos en el rango seleccionado.
                        </TableCell>
                      </TableRow>
                    ) : (
                      analitica.conciliacionSemanal.map((s) => {
                        const badge = ESTADO_BADGE[s.estado] || ESTADO_BADGE.en_presupuesto;
                        return (
                          <TableRow key={s.key}>
                            <TableCell className="font-mono text-xs font-semibold">
                              {s.etiquetaLarga}
                              <span className="block text-[11px] font-normal text-muted-foreground">
                                {s.realDias}d real · {s.anticipoDias}d ant. · {s.realVisitas} tiendas
                              </span>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {pesos(s.anticipoCosto)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                              {pesos(s.realCosto)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                'text-right font-mono text-xs font-semibold tabular-nums',
                                s.varianzaCosto > 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : s.varianzaCosto < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-muted-foreground'
                              )}
                            >
                              {formatDeltaPesos(s.varianzaCosto)}
                              {s.varianzaPct != null && (
                                <span className="block text-[11px] font-normal opacity-80">
                                  {s.varianzaPct > 0 ? '+' : ''}
                                  {s.varianzaPct.toFixed(1)}%
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                              {s.realKm.toLocaleString('es-MX')} / {s.anticipoKm.toLocaleString('es-MX')} km
                            </TableCell>
                            <TableCell className="text-right">
                              <Badge variant="outline" className={cn('text-[11px]', badge.cls)}>
                                {badge.label}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableHead className="text-[11px] uppercase">Fecha / Ing.</TableHead>
                        <TableHead className="text-right text-[11px] uppercase">Anticipo</TableHead>
                        <TableHead className="text-right text-[11px] uppercase">Real</TableHead>
                        <TableHead className="text-right text-[11px] uppercase">Varianza</TableHead>
                        <TableHead className="text-right text-[11px] uppercase">Km Real</TableHead>
                        <TableHead className="text-right text-[11px] uppercase">Estado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filasDiaPaginadas.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                            Sin días registrados en este rango.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filasDiaPaginadas.map((d) => {
                          const badge = ESTADO_BADGE[d.estado] || ESTADO_BADGE.en_presupuesto;
                          return (
                            <TableRow key={d.key}>
                              <TableCell className="text-xs">
                                <div className="font-semibold font-mono tabular-nums">
                                  {fechaMX(d.fecha)} · S{d.semana}
                                </div>
                                <div className="text-[11px] text-muted-foreground truncate max-w-52">
                                  {d.ingeniero.split(' ').slice(0, 2).join(' ')}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {d.tieneAnticipo ? pesos(d.anticipoCosto) : '—'}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                                {d.tieneReal ? pesos(d.realCosto) : '—'}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  'text-right font-mono text-xs font-semibold tabular-nums',
                                  d.varianzaCosto > 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : d.varianzaCosto < 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-muted-foreground'
                                )}
                              >
                                {d.tieneReal && d.tieneAnticipo ? formatDeltaPesos(d.varianzaCosto) : '—'}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                {d.tieneReal ? `${d.realKm} km` : `${d.anticipoKm} km (est.)`}
                              </TableCell>
                              <TableCell className="text-right">
                                <Badge variant="outline" className={cn('text-[11px]', badge.cls)}>
                                  {badge.label}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>

                {totalPagesDia > 1 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-3 py-2.5 border-t border-border/60 bg-muted/20">
                    <TypographyMuted className="text-xs tabular-nums">
                      Página {pageDiaSegura} de {totalPagesDia} · {analitica.conciliacionDiaria.length} días
                    </TypographyMuted>
                    <Pagination className="w-auto mx-0">
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            disabled={pageDiaSegura <= 1}
                            onClick={() => setPageDia(Math.max(1, pageDiaSegura - 1))}
                          />
                        </PaginationItem>
                        {paginasVisibles(pageDiaSegura, totalPagesDia).map((p, idx) =>
                          typeof p === 'string' ? (
                            <PaginationItem key={`${p}-${idx}`}>
                              <PaginationEllipsis />
                            </PaginationItem>
                          ) : (
                            <PaginationItem key={p}>
                              <PaginationLink
                                isActive={p === pageDiaSegura}
                                onClick={() => setPageDia(p)}
                              >
                                {p}
                              </PaginationLink>
                            </PaginationItem>
                          )
                        )}
                        <PaginationItem>
                          <PaginationNext
                            disabled={pageDiaSegura >= totalPagesDia}
                            onClick={() => setPageDia(Math.min(totalPagesDia, pageDiaSegura + 1))}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                )}
              </>
            )}
          </Card>
        </TabsContent>

        {/* ==================== TAB 3: EQUIPO Y EFICIENCIA ==================== */}
        <TabsContent value="equipo" className="mt-0">
          <Card className="overflow-hidden border-border/80 bg-card/90">
            <div className="p-3 border-b border-border/60">
              <TypographySmall className="font-semibold text-sm">
                Desempeño, Eficiencia y Precisión por Ingeniero
              </TypographySmall>
              <TypographyMuted className="text-[11px] block">
                Métricas reales basadas exclusivamente en comprobaciones, comparadas contra su presupuesto de anticipos.
              </TypographyMuted>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="text-[11px] uppercase">Ingeniero</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Gasto Real</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Anticipo</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Precisión</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Km Reales</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Tiendas</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">$/Tienda</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Km/Tienda</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analitica.equipoEficiencia.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                        Sin actividad registrada en este periodo.
                      </TableCell>
                    </TableRow>
                  ) : (
                    analitica.equipoEficiencia.map((e, idx) => (
                      <TableRow key={e.nombre}>
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-bold">
                              {idx + 1}
                            </span>
                            <div>
                              <div className="font-semibold text-foreground">{e.nombre}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {e.region} · {e.realDias}d real · {e.tiendasPorDia.toFixed(1)} tda/día
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                          {pesos(e.realCosto)}
                          <span className="block text-[11px] font-normal text-muted-foreground">
                            {e.pctGastoTotal.toFixed(0)}% del total
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {pesos(e.anticipoCosto)}
                        </TableCell>
                        <TableCell className="text-right">
                          {e.precisionPct != null ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                'font-mono text-[11px] tabular-nums',
                                e.precisionPct >= 85
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : e.precisionPct >= 65
                                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                    : 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
                              )}
                            >
                              {e.precisionPct}%
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {e.realKm.toLocaleString('es-MX')} km
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {e.visitas}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {e.visitas > 0 ? pesos(e.costoPorTienda) : '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                          {e.visitas > 0 ? `${e.kmPorTienda.toFixed(1)} km` : '—'}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* ==================== TAB 4: TIENDAS Y COBERTURA ==================== */}
        <TabsContent value="tiendas" className="mt-0">
          <Card className="overflow-hidden border-border/80 bg-card/90">
            <div className="p-3 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <TypographySmall className="font-semibold text-sm">
                  Cobertura y Costo de Soporte por Sucursal
                </TypographySmall>
                <TypographyMuted className="text-[11px] block">
                  Sucursales ordenadas por reincidencia de visitas reales y combustible prorrateado por parada.
                </TypographyMuted>
              </div>
              <Badge variant="secondary" className="text-[11px] tabular-nums">
                {analitica.tiendasCobertura.length} sucursales atendidas
              </Badge>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="text-[11px] uppercase">Sucursal</TableHead>
                    <TableHead className="text-[11px] uppercase">Región</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Visitas Reales</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Costo Atribuido</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Km Atribuido</TableHead>
                    <TableHead className="text-right text-[11px] uppercase">Última Visita</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filasTiendasPaginadas.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                        Sin visitas comprobadas en este rango.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filasTiendasPaginadas.map((t) => (
                      <TableRow key={t.nombre}>
                        <TableCell className="text-xs font-semibold">{t.nombre}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t.region}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-bold tabular-nums">
                          {t.visitas}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {pesos(t.costoAtribuido)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                          {t.kmAtribuido.toLocaleString('es-MX')} km
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                          {fechaMX(t.ultimaVisita)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {totalPagesTiendas > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-3 py-2.5 border-t border-border/60 bg-muted/20">
                <TypographyMuted className="text-xs tabular-nums">
                  Página {pageTiendasSegura} de {totalPagesTiendas} · {analitica.tiendasCobertura.length} sucursales
                </TypographyMuted>
                <Pagination className="w-auto mx-0">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        disabled={pageTiendasSegura <= 1}
                        onClick={() => setPageTiendas(Math.max(1, pageTiendasSegura - 1))}
                      />
                    </PaginationItem>
                    {paginasVisibles(pageTiendasSegura, totalPagesTiendas).map((p, idx) =>
                      typeof p === 'string' ? (
                        <PaginationItem key={`${p}-${idx}`}>
                          <PaginationEllipsis />
                        </PaginationItem>
                      ) : (
                        <PaginationItem key={p}>
                          <PaginationLink
                            isActive={p === pageTiendasSegura}
                            onClick={() => setPageTiendas(p)}
                          >
                            {p}
                          </PaginationLink>
                        </PaginationItem>
                      )
                    )}
                    <PaginationItem>
                      <PaginationNext
                        disabled={pageTiendasSegura >= totalPagesTiendas}
                        onClick={() =>
                          setPageTiendas(Math.min(totalPagesTiendas, pageTiendasSegura + 1))
                        }
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

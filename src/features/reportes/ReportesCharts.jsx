/**
 * @fileoverview Gráficas interactivas con TanStack Charts (`@tanstack/charts`).
 *
 * - 100% tree-shakeable (escalas compactas `@tanstack/charts/scales/*`, sin umbrella de D3).
 * - Definiciones memorizadas con `useMemo` y responsivas (`defineChart(({ width }) => ...)`).
 * - Modo claro/oscuro automático vía `currentColor` y variables `--ts-chart-*`.
 * - Tooltips integrados (`@tanstack/charts/tooltip`) + `ariaLabel` accesible.
 */

import { useMemo } from 'react';
import { areaY, barX, barY, defineChart, dot, group, lineY, ruleY } from '@tanstack/charts';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scaleOrdinal } from '@tanstack/charts/scales/ordinal';
import { scalePoint } from '@tanstack/charts/scales/point';
import { tooltip } from '@tanstack/charts/tooltip';
import { Chart } from '@tanstack/charts/react';
import { TypographyMuted } from '@/components/ui/typography';

function formatMXNK(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${Math.round(n)}`;
}

/**
 * Gráfica Hero estilo shadcn `dashboard-01`: Área dual (Anticipo vs Comprobación Real).
 * Cuando solo hay 1 semana en el rango, cae automáticamente a barras agrupadas para mantener claridad.
 */
export function GraficaAreaConciliacion({ serieSemanal = [] }) {
  const filas = useMemo(() => {
    const out = [];
    serieSemanal.forEach((s) => {
      out.push({
        id: `${s.key}-ant`,
        semana: s.etiqueta,
        semanaLarga: s.etiquetaLarga,
        serie: 'Anticipo',
        monto: Math.round(Number(s.anticipoCosto) || 0),
        km: s.anticipoKm,
      });
      out.push({
        id: `${s.key}-real`,
        semana: s.etiqueta,
        semanaLarga: s.etiquetaLarga,
        serie: 'Comprobación',
        monto: Math.round(Number(s.realCosto) || 0),
        km: s.realKm,
      });
    });
    return out;
  }, [serieSemanal]);

  const semanasDomain = useMemo(() => serieSemanal.map((s) => s.etiqueta), [serieSemanal]);

  const definition = useMemo(
    () =>
      defineChart(({ width }) => ({
        marks: [
          areaY(filas, {
            x: 'semana',
            y: 'monto',
            z: 'serie',
            color: 'serie',
            key: 'id',
            fillOpacity: 0.22,
          }),
          lineY(filas, {
            x: 'semana',
            y: 'monto',
            z: 'serie',
            color: 'serie',
            key: 'id',
            strokeWidth: 2.25,
          }),
          dot(filas, {
            x: 'semana',
            y: 'monto',
            z: 'serie',
            color: 'serie',
            key: 'id',
            r: 3.5,
          }),
        ],
        scales: {
          x: {
            scale: () => scalePoint().domain(semanasDomain).padding(0.25),
            axis: {
              label: width < 420 ? undefined : 'Semana ISO',
            },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'MXN',
              ticks: {
                count: width < 420 ? 4 : 5,
                format: formatMXNK,
              },
            },
          },
        },
        color: {
          scale: () =>
            scaleOrdinal()
              .domain(['Anticipo', 'Comprobación'])
              .range(['#3b82f6', '#10b981']),
        },
        focus: 'group-x',
        tooltip,
      })),
    [filas, semanasDomain]
  );

  if (!serieSemanal.length) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-border/70">
        <TypographyMuted className="text-xs">
          Sin datos semanales en este rango para graficar.
        </TypographyMuted>
      </div>
    );
  }

  if (serieSemanal.length < 2) {
    return <GraficaConciliacionSemanal serieSemanal={serieSemanal} />;
  }

  return (
    <div className="w-full min-w-0">
      <div className="mb-2 flex items-center justify-end gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-500" aria-hidden="true" />
          Anticipo (Presupuesto)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Comprobación (Real)
        </span>
      </div>
      <div className="w-full min-w-0 text-foreground">
        <Chart
          ariaLabel="Tendencia semanal de Anticipo versus Comprobación real en pesos mexicanos"
          definition={definition}
          height={270}
          initialWidth={680}
        />
      </div>
    </div>
  );
}

/**
 * Gráfica 1: Barras agrupadas por Semana ISO — Anticipo (Presupuesto) vs Comprobación (Real).
 */
export function GraficaConciliacionSemanal({ serieSemanal = [] }) {
  const filas = useMemo(() => {
    const out = [];
    serieSemanal.forEach((s) => {
      out.push({
        id: `${s.key}-ant`,
        semana: s.etiqueta,
        semanaLarga: s.etiquetaLarga,
        serie: 'Anticipo',
        monto: Math.round(Number(s.anticipoCosto) || 0),
        km: s.anticipoKm,
      });
      out.push({
        id: `${s.key}-real`,
        semana: s.etiqueta,
        semanaLarga: s.etiquetaLarga,
        serie: 'Comprobación',
        monto: Math.round(Number(s.realCosto) || 0),
        km: s.realKm,
      });
    });
    return out;
  }, [serieSemanal]);

  const semanasDomain = useMemo(() => serieSemanal.map((s) => s.etiqueta), [serieSemanal]);

  const definition = useMemo(
    () =>
      defineChart(({ width }) => ({
        marks: [
          barY(filas, {
            x: 'semana',
            y: 'monto',
            z: 'serie',
            color: 'serie',
            key: 'id',
            layout: group({ padding: 0.14 }),
            inset: 1,
            radius: { end: 5 },
          }),
        ],
        scales: {
          x: {
            scale: () => scaleBand().domain(semanasDomain).padding(0.24),
            axis: {
              label: width < 420 ? undefined : 'Semana ISO',
            },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'MXN',
              ticks: {
                count: width < 420 ? 4 : 6,
                format: formatMXNK,
              },
            },
          },
        },
        color: {
          scale: () =>
            scaleOrdinal()
              .domain(['Anticipo', 'Comprobación'])
              .range(['#f59e0b', '#10b981']),
        },
        focus: 'group-x',
        tooltip,
      })),
    [filas, semanasDomain]
  );

  if (!serieSemanal.length) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-border/70">
        <TypographyMuted className="text-xs">
          Sin datos semanales en este rango para graficar.
        </TypographyMuted>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <div className="mb-2 flex items-center justify-end gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
          Anticipo (Presupuesto)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
          Comprobación (Gasto Real)
        </span>
      </div>
      <div className="w-full min-w-0 text-foreground">
        <Chart
          ariaLabel="Comparativa semanal de Anticipo versus Comprobación real en pesos mexicanos"
          definition={definition}
          height={280}
          initialWidth={640}
        />
      </div>
    </div>
  );
}

/**
 * Gráfica 2: Ranking horizontal de Gasto Real por Ingeniero (Comprobación).
 */
export function GraficaRankingEquipo({ equipoEficiencia = [] }) {
  const top = useMemo(
    () =>
      equipoEficiencia
        .filter((e) => e.realCosto > 0)
        .slice(0, 8)
        .map((e) => ({
          ...e,
          etiqueta: e.nombreCorto,
        })),
    [equipoEficiencia]
  );

  const nombresDomain = useMemo(() => top.map((e) => e.etiqueta), [top]);

  const definition = useMemo(
    () =>
      defineChart(({ width }) => ({
        marks: [
          barX(top, {
            x: 'realCosto',
            y: 'etiqueta',
            fill: '#3b82f6',
            inset: 2,
            radius: { end: 5 },
          }),
        ],
        scales: {
          x: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'Gasto Real (MXN)',
              ticks: {
                count: width < 420 ? 3 : 5,
                format: formatMXNK,
              },
            },
          },
          y: {
            scale: () => scaleBand().domain(nombresDomain).padding(0.24),
          },
        },
        focus: 'nearest-y',
        tooltip,
      })),
    [top, nombresDomain]
  );

  if (!top.length) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-border/70">
        <TypographyMuted className="text-xs">
          Sin comprobaciones reales en este periodo.
        </TypographyMuted>
      </div>
    );
  }

  const dynamicHeight = Math.max(200, Math.min(340, top.length * 46 + 70));

  return (
    <div className="w-full min-w-0 text-foreground">
      <Chart
        ariaLabel="Ranking de gasto real de combustible por ingeniero"
        definition={definition}
        height={dynamicHeight}
        initialWidth={560}
      />
    </div>
  );
}

/**
 * Gráfica 3: Desviación Semanal (Ahorro vs Sobregiro en MXN).
 * Barras divergentes desde $0: valores positivos (+) en rojo = sobregiro sobre el anticipo;
 * valores negativos (−) en verde = ahorro / saldo a favor; dentro de ±5% en azul = en presupuesto.
 */
export function GraficaDesviacionSemanal({ serieSemanal = [] }) {
  const filas = useMemo(
    () =>
      serieSemanal
        .filter((s) => s.realDias > 0 && s.anticipoDias > 0)
        .map((s) => ({
          id: s.key,
          semana: s.etiqueta,
          semanaLarga: s.etiquetaLarga,
          varianza: Math.round(Number(s.varianzaCosto) || 0),
          anticipo: Math.round(Number(s.anticipoCosto) || 0),
          real: Math.round(Number(s.realCosto) || 0),
          categoria:
            s.estado === 'sobregiro'
              ? 'Sobregiro'
              : s.estado === 'ahorro'
                ? 'Ahorro'
                : 'En presupuesto',
        })),
    [serieSemanal]
  );

  const semanasDomain = useMemo(() => filas.map((f) => f.semana), [filas]);

  const formatDelta = (v) => {
    const n = Number(v) || 0;
    const sign = n > 0 ? '+' : n < 0 ? '−' : '';
    const abs = Math.abs(n);
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
    return `${sign}$${Math.round(abs)}`;
  };

  const definition = useMemo(
    () =>
      defineChart(({ width }) => ({
        marks: [
          ruleY([0], {
            stroke: 'currentColor',
            strokeOpacity: 0.35,
            strokeDasharray: '4 4',
          }),
          barY(filas, {
            x: 'semana',
            y1: 0,
            y2: 'varianza',
            color: 'categoria',
            key: 'id',
            inset: 4,
            radius: { end: 5 },
          }),
        ],
        scales: {
          x: {
            scale: () => scaleBand().domain(semanasDomain).padding(0.28),
            axis: {
              label: width < 420 ? undefined : 'Semana ISO',
            },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'Varianza (MXN)',
              ticks: {
                count: width < 420 ? 4 : 6,
                format: formatDelta,
              },
            },
          },
        },
        color: {
          scale: () =>
            scaleOrdinal()
              .domain(['Ahorro', 'En presupuesto', 'Sobregiro'])
              .range(['#10b981', '#3b82f6', '#ef4444']),
        },
        focus: 'nearest-x',
        tooltip,
      })),
    [filas, semanasDomain]
  );

  if (!filas.length) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-border/70">
        <TypographyMuted className="text-xs text-center px-4">
          Se necesitan semanas con Anticipo y Comprobación registrados para calcular ahorro o sobregiro.
        </TypographyMuted>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-end gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
          Ahorro (−)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
          En presupuesto (±5%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
          Sobregiro (+)
        </span>
      </div>
      <div className="w-full min-w-0 text-foreground">
        <Chart
          ariaLabel="Desviación semanal en pesos mexicanos entre gasto real y anticipo"
          definition={definition}
          height={260}
          initialWidth={560}
        />
      </div>
    </div>
  );
}

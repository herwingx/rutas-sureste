/**
 * @fileoverview Gráficas interactivas con TanStack Charts (`@tanstack/charts`).
 *
 * - 100% tree-shakeable (escalas compactas `@tanstack/charts/scales/*`, sin umbrella de D3).
 * - Definiciones memorizadas con `useMemo` y responsivas (`defineChart(({ width }) => ...)`).
 * - Modo claro/oscuro automático vía `currentColor` y variables `--ts-chart-*`.
 * - Tooltips integrados (`@tanstack/charts/tooltip`) + `ariaLabel` accesible.
 */

import { useMemo } from 'react';
import { barX, barY, defineChart, dot, group } from '@tanstack/charts';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scaleOrdinal } from '@tanstack/charts/scales/ordinal';
import { tooltip } from '@tanstack/charts/tooltip';
import { Chart } from '@tanstack/charts/react';
import { TypographyMuted } from '@/components/ui/typography';

function formatMXNK(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${Math.round(n)}`;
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
          color: {
            scale: () =>
              scaleOrdinal()
                .domain(['Anticipo', 'Comprobación'])
                .range(['#f59e0b', '#10b981']),
          },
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
 * Gráfica 3: Dispersión de Rutas Reales — Kilómetros (X) vs Gasto Real MXN (Y),
 * tamaño proporcional a paradas atendidas y color por estado de conciliación.
 */
export function GraficaDispersionEficiencia({ conciliacionDiaria = [] }) {
  const puntos = useMemo(
    () =>
      conciliacionDiaria
        .filter((d) => d.tieneReal && d.realKm > 0)
        .slice(0, 120)
        .map((d) => ({
          ...d,
          radio: Math.max(4, Math.min(12, Math.sqrt(Math.max(1, d.realParadas)) * 3.2)),
          estadoLabel:
            d.estado === 'sobregiro'
              ? 'Sobregiro'
              : d.estado === 'ahorro'
                ? 'Ahorro'
                : d.estado === 'no_planeado'
                  ? 'No planeado'
                  : 'En presupuesto',
        })),
    [conciliacionDiaria]
  );

  const definition = useMemo(
    () =>
      defineChart(({ width }) => ({
        marks: [
          dot(puntos, {
            x: 'realKm',
            y: 'realCosto',
            r: (d) => d.radio,
            color: 'estadoLabel',
            fillOpacity: 0.78,
            strokeWidth: 1.5,
          }),
        ],
        scales: {
          x: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'Km Reales por Ruta',
              ticks: { count: width < 420 ? 4 : 6 },
            },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: {
              label: 'Gasto Real (MXN)',
              ticks: {
                count: width < 420 ? 4 : 6,
                format: formatMXNK,
              },
            },
          },
          color: {
            scale: () =>
              scaleOrdinal()
                .domain(['En presupuesto', 'Ahorro', 'Sobregiro', 'No planeado'])
                .range(['#3b82f6', '#10b981', '#ef4444', '#a855f7']),
          },
        },
        tooltip,
      })),
    [puntos]
  );

  if (!puntos.length) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-border/70">
        <TypographyMuted className="text-xs">
          Guarda comprobaciones para analizar eficiencia de km vs gasto.
        </TypographyMuted>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-end gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Ahorro
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
          En presupuesto
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
          Sobregiro
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
          No planeado
        </span>
      </div>
      <div className="w-full min-w-0 text-foreground">
        <Chart
          ariaLabel="Dispersión de kilómetros reales contra gasto real en combustible por ruta"
          definition={definition}
          height={260}
          initialWidth={560}
        />
      </div>
    </div>
  );
}

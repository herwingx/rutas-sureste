# Guía Técnica de Gráficas — TanStack Charts (`@tanstack/charts`)

> **Última actualización:** Diciembre 2026 · **Paquete instalado:** `@tanstack/charts@1.6.1` (gestionado con **`pnpm`**)
> **Módulo principal:** [`src/features/reportes/ReportesCharts.jsx`](../src/features/reportes/ReportesCharts.jsx) · **Motor de datos:** [`src/lib/reportes-analytics.js`](../src/lib/reportes-analytics.js)

---

## 1. Por qué TanStack Charts

- **Tree-shakeable sin D3 umbrella:** Importamos únicamente las escalas compactas (`@tanstack/charts/scales/band`, `linear`, `ordinal`) y la extensión `@tanstack/charts/tooltip`, manteniendo el bundle de `ExecutiveDashboardTab` en solo `~58 kB` gzipped (y cargado con `React.lazy`, cero impacto en el arranque inicial).
- **React 19 nativo y SVG accesible:** Renderizado a través de `<Chart />` de `@tanstack/charts/react` con `ariaLabel` obligatorio en cada gráfica.
- **Modo claro / oscuro automático:** Los ejes, líneas de referencia y etiquetas heredan `currentColor` y variables `--ts-chart-*`, por lo que responden automáticamente al tema de Tailwind/shadcn sin duplicar estilos.
- **Definiciones responsivas:** `defineChart(({ width }) => ...)` ajusta etiquetas de eje y densidad de ticks según el ancho real del contenedor (ej. menos ticks en pantallas `< 420px`).

---

## 2. Reglas Inquebrantables de Implementación (Guardrails)

1. **`color` va en el nivel raíz del spec, NUNCA dentro de `scales`:**
   ```js
   // ✅ CORRECTO
   defineChart(({ width }) => ({
     marks: [...],
     scales: { x: { ... }, y: { ... } },
     color: { scale: () => scaleOrdinal().domain([...]).range([...]) },
     tooltip,
   }))

   // ❌ INCORRECTO (lanza TypeError: Position scales cannot use reserved ID "color")
   scales: { x: { ... }, y: { ... }, color: { ... } }
   ```
2. **Memorizar siempre la definición con `useMemo`:** Cambiar la referencia de `definition` le indica al motor que debe recompilar toda la escena SVG. Envuelve `defineChart(...)` en `useMemo` con dependencias explícitas de los datos derivados.
3. **Nunca duplicar ni inventar métricas redundantes:** No graficar variables que sean múltiplos constantes una de otra (ej. `km` vs `km × $1.92` produce una línea recta sin valor analítico). Cada gráfica debe responder una pregunta concreta de negocio.
4. **Cero doble conteo contable:** Todas las gráficas consumen datos ya separados por [`calcularAnaliticaReportes`](../src/lib/reportes-analytics.js): **Comprobación = Gasto Real** y **Anticipo = Presupuesto**.
5. **Verificación SSR antes de desplegar:** Antes de hacer push de cualquier gráfica nueva, verificar que renderiza sin errores con `react-dom/server` (`renderToString(<Chart ... />)`) y correr `pnpm build`.

---

## 3. Catálogo de Gráficas Activas (`ReportesCharts.jsx`)

| Componente | Pregunta de negocio que responde | Marcas y escalas | Interacción / Semántica de color |
| :--- | :--- | :--- | :--- |
| **`GraficaConciliacionSemanal`** | ¿Cuánto pedimos de **Anticipo** vs cuánto gastamos realmente en **Comprobación** cada Semana ISO? | `barY` con `layout: group({ padding: 0.14 })` · `x`: `scaleBand` (semanas ISO) · `y`: `scaleLinear` (`MXN`) | `focus: 'group-x'` + `tooltip` · Ámbar `#f59e0b` (Anticipo) vs Esmeralda `#10b981` (Comprobación Real) |
| **`GraficaRankingEquipo`** | ¿Qué ingeniero tiene mayor **Gasto Real** comprobado en el periodo filtrado? | `barX` horizontal · `x`: `scaleLinear` (`MXN`) · `y`: `scaleBand` (ingenieros ordenados) | `focus: 'nearest-y'` + `tooltip` · Azul `#3b82f6` · Altura dinámica según cantidad de ingenieros activos |
| **`GraficaDesviacionSemanal`** | ¿En qué semanas hubo **Ahorro** y en qué semanas hubo **Sobregiro** respecto al anticipo? | `ruleY([0])` punteada + `barY` divergente (`y1: 0, y2: 'varianza'`) · `x`: `scaleBand` · `y`: `scaleLinear` (`+$ / −$`) | `focus: 'nearest-x'` + `tooltip` · Verde `#10b981` (Ahorro `< -5%`), Azul `#3b82f6` (En presupuesto `±5%`), Rojo `#ef4444` (Sobregiro `> +5%`) |

---

## 4. Patrón de Verificación Rápida en Terminal

Para validar cualquier nueva gráfica de `@tanstack/charts` sin necesidad de abrir el navegador:

```bash
node --input-type=module -e "
import React from 'react';
import { renderToString } from 'react-dom/server';
import { barY, defineChart } from '@tanstack/charts';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { tooltip } from '@tanstack/charts/tooltip';
import { Chart } from '@tanstack/charts/react';

const def = defineChart({
  marks: [barY([{ x: 'S52', y: 450 }], { x: 'x', y: 'y' })],
  scales: { x: { scale: () => scaleBand().padding(0.2) }, y: { scale: scaleLinear, nice: true } },
  tooltip,
});
console.log('SVG OK, bytes:', renderToString(React.createElement(Chart, { ariaLabel: 'Test', definition: def, height: 240, initialWidth: 480 })).length);
"
```

---

## 5. Cómo agregar una nueva gráfica

1. Deriva los datos puros en [`src/lib/reportes-analytics.js`](../src/lib/reportes-analytics.js) (nunca hagas cálculos contables pesados dentro del JSX de la gráfica).
2. Crea el componente en [`src/features/reportes/ReportesCharts.jsx`](../src/features/reportes/ReportesCharts.jsx) usando únicamente imports granulares (`@tanstack/charts`, `@tanstack/charts/scales/*`, `@tanstack/charts/tooltip`, `@tanstack/charts/react`).
3. Incluye estado vacío amigable (borde punteado con `TypographyMuted`), leyenda clara arriba del lienzo y `ariaLabel` descriptivo en español.
4. Valida con `pnpm build` (0 errores) y actualiza esta tabla.

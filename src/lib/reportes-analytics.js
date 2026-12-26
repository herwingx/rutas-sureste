/**
 * @fileoverview Motor Contable y Analítico de Reportes (`reportes-analytics.js`).
 *
 * Regla contable inquebrantable (0 doble conteo):
 * - Comprobación = Gasto REAL ejecutado (única fuente de verdad del gasto y kilometraje real).
 * - Anticipo     = Presupuesto / Proyección solicitada (solo para conciliación y desviación).
 * - JAMÁS se suman Comprobación + Anticipo en un mismo KPI.
 */

import { calcularSemanaISO, obtenerLunesDeSemanaISO, hoy } from '@/lib/utils';

export const PERIODOS_REPORTE = [
  { id: 'semana', label: 'Esta semana' },
  { id: 'semana_pasada', label: 'Sem. pasada' },
  { id: '4semanas', label: 'Últimas 4 sem.' },
  { id: 'mes', label: 'Este mes' },
  { id: 'mes_pasado', label: 'Mes pasado' },
  { id: 'trimestre', label: '90 días' },
  { id: 'anio', label: 'Año actual' },
  { id: 'todo', label: 'Todo' },
  { id: 'personalizado', label: 'Rango' },
];

function formatISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(iso, delta) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  return formatISO(d);
}

/**
 * Resuelve el rango `[desde, hasta]` (inclusive, YYYY-MM-DD) para cualquier periodo.
 */
export function resolverRangoFechas(
  periodo,
  { hoyISO = hoy(), fechaDesde = '', fechaHasta = '' } = {}
) {
  const dHoy = new Date(hoyISO + 'T12:00:00');
  const semHoy = calcularSemanaISO(hoyISO);
  const lunesActual = obtenerLunesDeSemanaISO(semHoy.semana, semHoy.anio);

  if (periodo === 'semana') {
    return {
      desde: lunesActual,
      hasta: addDaysISO(lunesActual, 6),
      label: `Semana ${semHoy.semana} · ${semHoy.anio}`,
    };
  }
  if (periodo === 'semana_pasada') {
    const lunesPrev = addDaysISO(lunesActual, -7);
    const semPrev = calcularSemanaISO(lunesPrev);
    return {
      desde: lunesPrev,
      hasta: addDaysISO(lunesPrev, 6),
      label: `Semana ${semPrev.semana} · ${semPrev.anio}`,
    };
  }
  if (periodo === '4semanas') {
    return {
      desde: addDaysISO(lunesActual, -21),
      hasta: addDaysISO(lunesActual, 13), // incluye anticipo de semana siguiente si existe
      label: 'Últimas 4 semanas',
    };
  }
  if (periodo === 'mes') {
    const y = dHoy.getFullYear();
    const m = dHoy.getMonth();
    const first = formatISO(new Date(y, m, 1, 12));
    const last = formatISO(new Date(y, m + 1, 0, 12));
    return { desde: first, hasta: last, label: `Mes ${hoyISO.slice(0, 7)}` };
  }
  if (periodo === 'mes_pasado') {
    const y = dHoy.getFullYear();
    const m = dHoy.getMonth() - 1;
    const first = formatISO(new Date(y, m, 1, 12));
    const last = formatISO(new Date(y, m + 1, 0, 12));
    return { desde: first, hasta: last, label: `Mes ${first.slice(0, 7)}` };
  }
  if (periodo === 'trimestre') {
    return {
      desde: addDaysISO(hoyISO, -89),
      hasta: addDaysISO(hoyISO, 13),
      label: 'Últimos 90 días',
    };
  }
  if (periodo === 'anio') {
    const y = dHoy.getFullYear();
    return { desde: `${y}-01-01`, hasta: `${y}-12-31`, label: `Año ${y}` };
  }
  if (periodo === 'personalizado') {
    const d1 = fechaDesde || addDaysISO(hoyISO, -30);
    const d2 = fechaHasta || hoyISO;
    return d1 <= d2
      ? { desde: d1, hasta: d2, label: `${d1} → ${d2}` }
      : { desde: d2, hasta: d1, label: `${d2} → ${d1}` };
  }
  return { desde: null, hasta: null, label: 'Todo el historial' };
}

function calcularEstadoConciliacion(realCosto, anticipoCosto, tieneReal, tieneAnticipo) {
  if (tieneAnticipo && !tieneReal) return 'pendiente';
  if (tieneReal && !tieneAnticipo) return 'no_planeado';
  if (!tieneReal && !tieneAnticipo) return 'sin_datos';
  if (anticipoCosto <= 0) return 'en_presupuesto';
  const ratio = (realCosto - anticipoCosto) / anticipoCosto;
  if (ratio > 0.05) return 'sobregiro';
  if (ratio < -0.05) return 'ahorro';
  return 'en_presupuesto';
}

/**
 * Calcula toda la analítica ejecutiva, conciliación y rankings con 0 doble conteo.
 */
export function calcularAnaliticaReportes({
  historial = [],
  ingenieros = [],
  bitacoras = [],
  periodo = '4semanas',
  fechaDesde = '',
  fechaHasta = '',
  ingenieroFiltro = 'todos',
  regionFiltro = 'todas',
  hoyISO = hoy(),
}) {
  const rango = resolverRangoFechas(periodo, { hoyISO, fechaDesde, fechaHasta });

  const regionPorIng = new Map();
  ingenieros.forEach((i) => {
    if (i.nombre) regionPorIng.set(i.nombre, (i.region || 'SURESTE').toUpperCase());
  });

  // 1. Filtrar rutas por rango de fechas, ingeniero y región
  const rutasEnRango = (historial || []).filter((h) => {
    if (!h?.fecha) return false;
    if (rango.desde && h.fecha < rango.desde) return false;
    if (rango.hasta && h.fecha > rango.hasta) return false;

    const ing = h.ingeniero || 'SIN ASIGNAR';
    if (ingenieroFiltro !== 'todos' && ing !== ingenieroFiltro) return false;

    const reg = regionPorIng.get(ing) || 'SURESTE';
    if (regionFiltro !== 'todas' && reg !== regionFiltro) return false;

    return true;
  });

  // 2. Separación estricta: Comprobación (REAL) vs Anticipo (PRESUPUESTO)
  const rutasReal = [];
  const rutasAnticipo = [];

  rutasEnRango.forEach((r) => {
    if ((r.tipo || 'comprobacion') === 'anticipo') {
      rutasAnticipo.push(r);
    } else {
      rutasReal.push(r);
    }
  });

  // 3. Totales separados (NUNCA mezclados)
  const sumarGrupo = (lista) => {
    let km = 0;
    let litros = 0;
    let costo = 0;
    let visitas = 0;
    lista.forEach((r) => {
      km += Number(r.totalKm || 0);
      litros += Number(r.litros || 0);
      costo += Number(r.costo || 0);
      visitas += (r.paradas || []).filter((p) => !p.temporal).length;
    });
    const rutas = lista.length;
    return {
      km: Math.round(km),
      litros: Math.round(litros * 10) / 10,
      costo: Math.round(costo * 100) / 100,
      rutas,
      visitas,
      promedioRuta: rutas > 0 ? costo / rutas : 0,
      costoPorTienda: visitas > 0 ? costo / visitas : 0,
      kmPorTienda: visitas > 0 ? km / visitas : 0,
      tiendasPorDia: rutas > 0 ? visitas / rutas : 0,
    };
  };

  const real = sumarGrupo(rutasReal);
  const anticipo = sumarGrupo(rutasAnticipo);

  const varianzaCosto = Math.round((real.costo - anticipo.costo) * 100) / 100;
  const varianzaKm = real.km - anticipo.km;
  const varianzaPct =
    anticipo.costo > 0 ? ((real.costo - anticipo.costo) / anticipo.costo) * 100 : null;

  // 4. Conciliación Diaria (emparejada por fecha + ingeniero)
  const mapaDiario = new Map();
  rutasEnRango.forEach((r) => {
    const ing = r.ingeniero || 'SIN ASIGNAR';
    const key = `${r.fecha}__${ing}`;
    const { semana, anio } = calcularSemanaISO(r.fecha);
    const prev = mapaDiario.get(key) || {
      key,
      fecha: r.fecha,
      semana,
      anio,
      ingeniero: ing,
      region: regionPorIng.get(ing) || 'SURESTE',
      realCosto: 0,
      realKm: 0,
      realLitros: 0,
      realParadas: 0,
      tieneReal: false,
      anticipoCosto: 0,
      anticipoKm: 0,
      anticipoParadas: 0,
      tieneAnticipo: false,
      paradasTexto: '',
    };
    const stops = (r.paradas || []).filter((p) => !p.temporal);
    if ((r.tipo || 'comprobacion') === 'anticipo') {
      prev.anticipoCosto += Number(r.costo || 0);
      prev.anticipoKm += Number(r.totalKm || 0);
      prev.anticipoParadas += stops.length;
      prev.tieneAnticipo = true;
      if (!prev.paradasTexto) prev.paradasTexto = stops.map((p) => p.nombre).join(' → ');
    } else {
      prev.realCosto += Number(r.costo || 0);
      prev.realKm += Number(r.totalKm || 0);
      prev.realLitros += Number(r.litros || 0);
      prev.realParadas += stops.length;
      prev.tieneReal = true;
      prev.paradasTexto = stops.map((p) => p.nombre).join(' → ');
    }
    mapaDiario.set(key, prev);
  });

  const conciliacionDiaria = Array.from(mapaDiario.values())
    .map((d) => {
      const vCosto = Math.round((d.realCosto - d.anticipoCosto) * 100) / 100;
      const vKm = Math.round(d.realKm - d.anticipoKm);
      const vPct = d.anticipoCosto > 0 ? ((d.realCosto - d.anticipoCosto) / d.anticipoCosto) * 100 : null;
      const estado = calcularEstadoConciliacion(
        d.realCosto,
        d.anticipoCosto,
        d.tieneReal,
        d.tieneAnticipo
      );
      return {
        ...d,
        realCosto: Math.round(d.realCosto * 100) / 100,
        realKm: Math.round(d.realKm),
        realLitros: Math.round(d.realLitros * 10) / 10,
        anticipoCosto: Math.round(d.anticipoCosto * 100) / 100,
        anticipoKm: Math.round(d.anticipoKm),
        varianzaCosto: vCosto,
        varianzaKm: vKm,
        varianzaPct: vPct,
        estado,
      };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.ingeniero.localeCompare(b.ingeniero));

  // 5. Conciliación Semanal ISO (+ cruce con dispersión/complementos de bitacoras_semanales)
  const mapaSemanal = new Map();
  rutasEnRango.forEach((r) => {
    const { semana, anio } = calcularSemanaISO(r.fecha);
    const key = `${anio}-S${String(semana).padStart(2, '0')}`;
    const prev = mapaSemanal.get(key) || {
      key,
      semana,
      anio,
      etiqueta: `S${String(semana).padStart(2, '0')}`,
      etiquetaLarga: `Sem. ${semana} · ${anio}`,
      realCosto: 0,
      realKm: 0,
      realLitros: 0,
      realDias: 0,
      realVisitas: 0,
      anticipoCosto: 0,
      anticipoKm: 0,
      anticipoDias: 0,
      dispersion: 0,
      complementos: 0,
    };
    const stops = (r.paradas || []).filter((p) => !p.temporal).length;
    if ((r.tipo || 'comprobacion') === 'anticipo') {
      prev.anticipoCosto += Number(r.costo || 0);
      prev.anticipoKm += Number(r.totalKm || 0);
      prev.anticipoDias += 1;
    } else {
      prev.realCosto += Number(r.costo || 0);
      prev.realKm += Number(r.totalKm || 0);
      prev.realLitros += Number(r.litros || 0);
      prev.realDias += 1;
      prev.realVisitas += stops;
    }
    mapaSemanal.set(key, prev);
  });

  // Cruce con bitácoras guardadas (dispersión y complementos reales)
  let totalDispersion = 0;
  let totalComplementos = 0;
  let bitacorasCount = 0;

  (bitacoras || []).forEach((b) => {
    if (!b?.semana) return;
    const ing = b.ingeniero || 'SIN ASIGNAR';
    if (ingenieroFiltro !== 'todos' && ing !== ingenieroFiltro) return;
    const reg = regionPorIng.get(ing) || 'SURESTE';
    if (regionFiltro !== 'todas' && reg !== regionFiltro) return;

    const anioB = b.anio || new Date(hoyISO + 'T12:00:00').getFullYear();
    const key = `${anioB}-S${String(b.semana).padStart(2, '0')}`;
    const lunesSem = obtenerLunesDeSemanaISO(Number(b.semana), Number(anioB));
    if (rango.desde && addDaysISO(lunesSem, 6) < rango.desde) return;
    if (rango.hasta && lunesSem > rango.hasta) return;

    const disp = Number(b.dispersion || 0);
    const comp = Number(b.complementos || 0);
    totalDispersion += disp;
    totalComplementos += comp;
    bitacorasCount += 1;

    const semRow = mapaSemanal.get(key);
    if (semRow) {
      semRow.dispersion += disp;
      semRow.complementos += comp;
    }
  });

  const conciliacionSemanal = Array.from(mapaSemanal.values())
    .map((s) => {
      const realC = Math.round(s.realCosto * 100) / 100;
      const antC = Math.round(s.anticipoCosto * 100) / 100;
      const vCosto = Math.round((realC - antC) * 100) / 100;
      const vKm = Math.round(s.realKm - s.anticipoKm);
      const vPct = antC > 0 ? ((realC - antC) / antC) * 100 : null;
      const estado = calcularEstadoConciliacion(realC, antC, s.realDias > 0, s.anticipoDias > 0);
      const totalDep = Math.round((s.dispersion + s.complementos) * 100) / 100;
      return {
        ...s,
        realCosto: realC,
        realKm: Math.round(s.realKm),
        realLitros: Math.round(s.realLitros * 10) / 10,
        anticipoCosto: antC,
        anticipoKm: Math.round(s.anticipoKm),
        varianzaCosto: vCosto,
        varianzaKm: vKm,
        varianzaPct: vPct,
        estado,
        totalDepositado: totalDep,
        saldoNeto: totalDep > 0 ? Math.round((totalDep - realC) * 100) / 100 : null,
      };
    })
    .sort((a, b) => b.key.localeCompare(a.key));

  // Serie cronológica ascendente (hasta últimas 12 semanas) para gráficas TanStack Charts
  const serieSemanal = [...conciliacionSemanal].reverse().slice(-12);

  // 6. Ranking de Equipo y Eficiencia (con % de precisión de planeación)
  const mapaEquipo = new Map();
  rutasEnRango.forEach((r) => {
    const nombre = r.ingeniero || 'SIN ASIGNAR';
    const prev = mapaEquipo.get(nombre) || {
      nombre,
      nombreCorto: nombre.split(' ').slice(0, 2).join(' '),
      region: regionPorIng.get(nombre) || 'SURESTE',
      realCosto: 0,
      realKm: 0,
      realLitros: 0,
      realDias: 0,
      visitas: 0,
      anticipoCosto: 0,
      anticipoKm: 0,
      anticipoDias: 0,
    };
    const stops = (r.paradas || []).filter((p) => !p.temporal).length;
    if ((r.tipo || 'comprobacion') === 'anticipo') {
      prev.anticipoCosto += Number(r.costo || 0);
      prev.anticipoKm += Number(r.totalKm || 0);
      prev.anticipoDias += 1;
    } else {
      prev.realCosto += Number(r.costo || 0);
      prev.realKm += Number(r.totalKm || 0);
      prev.realLitros += Number(r.litros || 0);
      prev.realDias += 1;
      prev.visitas += stops;
    }
    mapaEquipo.set(nombre, prev);
  });

  const equipoEficiencia = Array.from(mapaEquipo.values())
    .map((e) => {
      const realC = Math.round(e.realCosto * 100) / 100;
      const antC = Math.round(e.anticipoCosto * 100) / 100;
      const vCosto = Math.round((realC - antC) * 100) / 100;
      const vPct = antC > 0 ? ((realC - antC) / antC) * 100 : null;
      const precisionPct =
        antC > 0 && e.realDias > 0
          ? Math.max(0, Math.round((1 - Math.abs(realC - antC) / antC) * 100))
          : null;
      return {
        ...e,
        realCosto: realC,
        realKm: Math.round(e.realKm),
        realLitros: Math.round(e.realLitros * 10) / 10,
        anticipoCosto: antC,
        anticipoKm: Math.round(e.anticipoKm),
        varianzaCosto: vCosto,
        varianzaPct: vPct,
        precisionPct,
        costoPorTienda: e.visitas > 0 ? realC / e.visitas : 0,
        kmPorTienda: e.visitas > 0 ? e.realKm / e.visitas : 0,
        tiendasPorDia: e.realDias > 0 ? e.visitas / e.realDias : 0,
        pctGastoTotal: real.costo > 0 ? (realC / real.costo) * 100 : 0,
      };
    })
    .sort((a, b) => b.realCosto - a.realCosto || b.anticipoCosto - a.anticipoCosto);

  // 7. Tiendas y Cobertura (solo sobre Comprobaciones REALES)
  const mapaTiendas = new Map();
  rutasReal.forEach((r) => {
    const stops = (r.paradas || []).filter((p) => !p.temporal && p.nombre);
    if (!stops.length) return;
    const costoPorParada = Number(r.costo || 0) / stops.length;
    const kmPorParada = Number(r.totalKm || 0) / stops.length;
    const ing = r.ingeniero || 'SIN ASIGNAR';
    stops.forEach((p) => {
      const prev = mapaTiendas.get(p.nombre) || {
        nombre: p.nombre,
        region: p.region || regionPorIng.get(ing) || 'SURESTE',
        visitas: 0,
        costoAtribuido: 0,
        kmAtribuido: 0,
        ultimaVisita: r.fecha,
        ingenierosSet: new Set(),
      };
      prev.visitas += 1;
      prev.costoAtribuido += costoPorParada;
      prev.kmAtribuido += kmPorParada;
      if (r.fecha > prev.ultimaVisita) prev.ultimaVisita = r.fecha;
      prev.ingenierosSet.add(ing);
      mapaTiendas.set(p.nombre, prev);
    });
  });

  const tiendasCobertura = Array.from(mapaTiendas.values())
    .map((t) => ({
      nombre: t.nombre,
      region: t.region,
      visitas: t.visitas,
      costoAtribuido: Math.round(t.costoAtribuido * 100) / 100,
      kmAtribuido: Math.round(t.kmAtribuido),
      ultimaVisita: t.ultimaVisita,
      ingenierosCount: t.ingenierosSet.size,
    }))
    .sort((a, b) => b.visitas - a.visitas || b.costoAtribuido - a.costoAtribuido);

  // 8. Precisión global y alertas operativas
  const diasEmparejados = conciliacionDiaria.filter((d) => d.tieneReal && d.tieneAnticipo && d.anticipoCosto > 0);
  const precisionGlobal =
    diasEmparejados.length > 0
      ? Math.max(
          0,
          Math.round(
            diasEmparejados.reduce(
              (acc, d) => acc + Math.max(0, (1 - Math.abs(d.realCosto - d.anticipoCosto) / d.anticipoCosto) * 100),
              0
            ) / diasEmparejados.length
          )
        )
      : anticipo.costo > 0 && real.costo > 0
        ? Math.max(0, Math.round((1 - Math.abs(real.costo - anticipo.costo) / anticipo.costo) * 100))
        : null;

  const pendientesComprobar = conciliacionDiaria.filter((d) => d.estado === 'pendiente').length;
  const emergenciasSinAnticipo = conciliacionDiaria.filter((d) => d.estado === 'no_planeado').length;
  const semanasSobregiro = conciliacionSemanal.filter((s) => s.estado === 'sobregiro').length;

  const totalDepositado = Math.round((totalDispersion + totalComplementos) * 100) / 100;

  return {
    rango,
    real,
    anticipo,
    varianza: {
      costo: varianzaCosto,
      km: varianzaKm,
      pct: varianzaPct,
    },
    precisionGlobal,
    tarjeta: {
      dispersion: Math.round(totalDispersion * 100) / 100,
      complementos: Math.round(totalComplementos * 100) / 100,
      totalDepositado,
      saldoNeto: totalDepositado > 0 ? Math.round((totalDepositado - real.costo) * 100) / 100 : null,
      bitacorasCount,
    },
    alertas: {
      pendientesComprobar,
      emergenciasSinAnticipo,
      semanasSobregiro,
    },
    conciliacionSemanal,
    serieSemanal,
    conciliacionDiaria,
    equipoEficiencia,
    tiendasCobertura,
    rutasEnRango,
  };
}

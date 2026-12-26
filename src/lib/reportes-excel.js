/**
 * @fileoverview Exportador de Reporte Ejecutivo Multi-Pestaña (.xlsx) con ExcelJS dinámico.
 *
 * Genera 4 pestañas corporativas (0 doble conteo):
 * 1. Resumen KPIs
 * 2. Conciliación Semanal (Anticipo vs Comprobación Real)
 * 3. Equipo y Eficiencia
 * 4. Detalle Diario Emparejado
 */

import { fechaMX, hoy } from '@/lib/utils';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
const HEADER_FONT = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const SUB_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const ESTADO_LABEL = {
  en_presupuesto: 'En presupuesto',
  ahorro: 'Ahorro',
  sobregiro: 'Sobregiro',
  pendiente: 'Pendiente comprobar',
  no_planeado: 'No planeado',
  sin_datos: 'Sin datos',
};

function estilizarEncabezados(ws, rowIdx = 1) {
  const row = ws.getRow(rowIdx);
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = BORDER_THIN;
  });
}

export async function exportarReporteEjecutivoExcel({ analitica, filtrosLabel = '' }) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Neto Ops · Sureste';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  // ==================== HOJA 1: RESUMEN KPIS ====================
  const wsRes = wb.addWorksheet('Resumen KPIs');
  wsRes.columns = [
    { key: 'metrica', width: 34 },
    { key: 'valor', width: 22 },
    { key: 'nota', width: 42 },
  ];

  wsRes.addRow(['NETO OPS · SURESTE — REPORTE EJECUTIVO DE COMBUSTIBLE', '', '']);
  wsRes.mergeCells('A1:C1');
  wsRes.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  wsRes.getCell('A1').fill = HEADER_FILL;
  wsRes.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsRes.getRow(1).height = 28;

  wsRes.addRow(['Periodo / Filtro', analitica.rango.label, filtrosLabel || 'Todos']);
  wsRes.addRow(['Fecha de generación', fechaMX(hoy()), 'Regla contable: Comprobación = Gasto Real (0 doble conteo)']);
  wsRes.addRow([]);

  wsRes.addRow(['Indicador', 'Valor', 'Detalle']);
  estilizarEncabezados(wsRes, 5);

  const filasKpi = [
    ['Gasto Real (Comprobación)', analitica.real.costo, `${analitica.real.rutas} días comprobados · ${analitica.real.visitas} tiendas`, '$#,##0.00'],
    ['Kilometraje Real (Comprobación)', analitica.real.km, `${analitica.real.litros} L consumidos estimados`, '#,##0" km"'],
    ['Presupuesto (Anticipo)', analitica.anticipo.costo, `${analitica.anticipo.rutas} días planeados · ${analitica.anticipo.km} km`, '$#,##0.00'],
    ['Desviación Real vs Anticipo ($)', analitica.varianza.costo, analitica.varianza.costo <= 0 ? 'Ahorro / saldo a favor' : 'Sobregiro sobre anticipo', '+$#,##0.00;-$#,##0.00;$0.00'],
    ['Desviación Real vs Anticipo (km)', analitica.varianza.km, 'Diferencia real contra km planeados', '+#,##0" km";-#,##0" km";0" km"'],
    ['Precisión de Planeación (%)', analitica.precisionGlobal != null ? analitica.precisionGlobal / 100 : 0, 'Qué tan exacto se cotizó el anticipo vs real', '0.0%'],
    ['Costo Real por Tienda Atendida', analitica.real.costoPorTienda, `Promedio ${analitica.real.kmPorTienda.toFixed(1)} km / tienda`, '$#,##0.00'],
    ['Dispersión + Complementos (Bitácoras)', analitica.tarjeta.totalDepositado, `${analitica.tarjeta.bitacorasCount} bitácoras registradas en el periodo`, '$#,##0.00'],
    ['Saldo Neto en Tarjeta', analitica.tarjeta.saldoNeto ?? 0, 'Depositado menos Gasto Real Comprobado', '+$#,##0.00;-$#,##0.00;$0.00'],
    ['Días Anticipo Pendientes de Comprobar', analitica.alertas.pendientesComprobar, 'Rutas con anticipo aún sin comprobación', '#,##0'],
  ];

  filasKpi.forEach(([metrica, valor, nota, fmt]) => {
    const row = wsRes.addRow([metrica, valor, nota]);
    row.getCell(2).numFmt = fmt;
    row.getCell(2).font = { name: 'Calibri', size: 10, bold: true };
    row.eachCell((c) => {
      c.border = BORDER_THIN;
    });
  });

  // ==================== HOJA 2: CONCILIACION SEMANAL ====================
  const wsSem = wb.addWorksheet('Conciliacion Semanal');
  wsSem.columns = [
    { header: 'Semana ISO', key: 'semana', width: 16 },
    { header: 'Anticipo ($)', key: 'antC', width: 16 },
    { header: 'Real ($)', key: 'realC', width: 16 },
    { header: 'Varianza ($)', key: 'varC', width: 16 },
    { header: 'Varianza (%)', key: 'varP', width: 14 },
    { header: 'Anticipo (km)', key: 'antKm', width: 15 },
    { header: 'Real (km)', key: 'realKm', width: 14 },
    { header: 'Tiendas Real', key: 'visitas', width: 14 },
    { header: 'Depositado ($)', key: 'dep', width: 16 },
    { header: 'Estado', key: 'estado', width: 20 },
  ];
  estilizarEncabezados(wsSem, 1);

  analitica.conciliacionSemanal.forEach((s) => {
    const row = wsSem.addRow({
      semana: s.etiquetaLarga,
      antC: s.anticipoCosto,
      realC: s.realCosto,
      varC: s.varianzaCosto,
      varP: s.varianzaPct != null ? s.varianzaPct / 100 : null,
      antKm: s.anticipoKm,
      realKm: s.realKm,
      visitas: s.realVisitas,
      dep: s.totalDepositado,
      estado: ESTADO_LABEL[s.estado] || s.estado,
    });
    row.getCell('antC').numFmt = '$#,##0.00';
    row.getCell('realC').numFmt = '$#,##0.00';
    row.getCell('varC').numFmt = '+$#,##0.00;-$#,##0.00;$0.00';
    if (s.varianzaPct != null) row.getCell('varP').numFmt = '+0.0%;-0.0%;0.0%';
    row.getCell('dep').numFmt = '$#,##0.00';
    row.eachCell((c) => (c.border = BORDER_THIN));
  });

  // ==================== HOJA 3: EQUIPO Y EFICIENCIA ====================
  const wsEq = wb.addWorksheet('Equipo y Eficiencia');
  wsEq.columns = [
    { header: 'Ingeniero', key: 'nombre', width: 32 },
    { header: 'Región', key: 'region', width: 16 },
    { header: 'Gasto Real ($)', key: 'realC', width: 16 },
    { header: 'Anticipo ($)', key: 'antC', width: 16 },
    { header: 'Varianza ($)', key: 'varC', width: 16 },
    { header: 'Precisión (%)', key: 'prec', width: 14 },
    { header: 'Km Reales', key: 'km', width: 14 },
    { header: 'Días Real', key: 'dias', width: 12 },
    { header: 'Tiendas', key: 'visitas', width: 12 },
    { header: '$/Tienda', key: 'cpt', width: 14 },
    { header: 'Km/Tienda', key: 'kpt', width: 14 },
  ];
  estilizarEncabezados(wsEq, 1);

  analitica.equipoEficiencia.forEach((e) => {
    const row = wsEq.addRow({
      nombre: e.nombre,
      region: e.region,
      realC: e.realCosto,
      antC: e.anticipoCosto,
      varC: e.varianzaCosto,
      prec: e.precisionPct != null ? e.precisionPct / 100 : null,
      km: e.realKm,
      dias: e.realDias,
      visitas: e.visitas,
      cpt: e.costoPorTienda,
      kpt: Math.round(e.kmPorTienda * 10) / 10,
    });
    row.getCell('realC').numFmt = '$#,##0.00';
    row.getCell('antC').numFmt = '$#,##0.00';
    row.getCell('varC').numFmt = '+$#,##0.00;-$#,##0.00;$0.00';
    if (e.precisionPct != null) row.getCell('prec').numFmt = '0%';
    row.getCell('cpt').numFmt = '$#,##0.00';
    row.eachCell((c) => (c.border = BORDER_THIN));
  });

  // ==================== HOJA 4: DETALLE DIARIO ====================
  const wsDia = wb.addWorksheet('Detalle Diario');
  wsDia.columns = [
    { header: 'Fecha', key: 'fecha', width: 14 },
    { header: 'Sem.', key: 'sem', width: 10 },
    { header: 'Ingeniero', key: 'ing', width: 28 },
    { header: 'Región', key: 'reg', width: 14 },
    { header: 'Anticipo ($)', key: 'antC', width: 15 },
    { header: 'Real ($)', key: 'realC', width: 15 },
    { header: 'Varianza ($)', key: 'varC', width: 15 },
    { header: 'Real (km)', key: 'realKm', width: 12 },
    { header: 'Estado', key: 'estado', width: 20 },
    { header: 'Recorrido', key: 'ruta', width: 46 },
  ];
  estilizarEncabezados(wsDia, 1);

  analitica.conciliacionDiaria.forEach((d, idx) => {
    const row = wsDia.addRow({
      fecha: fechaMX(d.fecha),
      sem: `S${d.semana}`,
      ing: d.ingeniero,
      reg: d.region,
      antC: d.anticipoCosto,
      realC: d.realCosto,
      varC: d.varianzaCosto,
      realKm: d.realKm,
      estado: ESTADO_LABEL[d.estado] || d.estado,
      ruta: d.paradasTexto,
    });
    if (idx % 2 === 1) {
      row.eachCell((c) => (c.fill = SUB_FILL));
    }
    row.getCell('antC').numFmt = '$#,##0.00';
    row.getCell('realC').numFmt = '$#,##0.00';
    row.getCell('varC').numFmt = '+$#,##0.00;-$#,##0.00;$0.00';
    row.eachCell((c) => (c.border = BORDER_THIN));
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Reporte_Ejecutivo_Neto_${hoy()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

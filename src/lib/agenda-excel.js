/**
 * @fileoverview Generador nativo de la Agenda Semanal de Actividades Tiendas Neto (`.xlsx`).
 *
 * Replica el formato corporativo oficial (`Agenda Semanal YYYY - SEMANA XX.xlsx`):
 * - Hoja `SEMANA <N>` con encabezado corporativo (`A1:L1`), datos del ingeniero (`D2:I4`)
 *   y leyenda de semáforo (`K2:L4`: Completo = 2, Incompleto = 1, No Realizado = 0).
 * - Bloques diarios (Lunes a Sábado, más Domingo opcional si tiene actividades):
 *   - Banner naranja con fecha real en Excel y fórmulas `=B<anterior>+1` en cascada.
 *   - Columnas: `#`, `REGION SOP`, `REGION OPE`, `ECO`, `TIENDA` (`E:F`), `KM`,
 *     `ACTIVIDAD PROGRAMADA`, `DETALLE` (`I:K`), `STATUS` (`L`, con semáforo `3Symbols`),
 *     `COMENTARIOS(APLICA PARA NO REALIZADO Y/O INCOMPLETO` (`M`).
 *   - De Lunes a Viernes incluye subsección `ADICIONALES Y DESVIOS`.
 *   - Sábado incluye el bloque estándar de `TRABAJO ADMINISTRATIVO` (si está activo).
 *
 * `exceljs` se importa dinámicamente bajo demanda para mantener el bundle inicial ligero.
 */

const FONT_NAME = 'Calibri';

const COLOR_HEADER_BLUE = 'FF4472C4';
const COLOR_DATE_ORANGE = 'FFED7D31';
const COLOR_WHITE = 'FFFFFFFF';
const COLOR_BLACK = 'FF000000';
const COLOR_MUTED_BORDER = 'FFBFBFBF';

const BORDER_THIN = {
  top: { style: 'thin', color: { argb: COLOR_BLACK } },
  left: { style: 'thin', color: { argb: COLOR_BLACK } },
  bottom: { style: 'thin', color: { argb: COLOR_BLACK } },
  right: { style: 'thin', color: { argb: COLOR_BLACK } },
};

const BORDER_SOFT = {
  top: { style: 'thin', color: { argb: COLOR_MUTED_BORDER } },
  left: { style: 'thin', color: { argb: COLOR_BLACK } },
  bottom: { style: 'thin', color: { argb: COLOR_BLACK } },
  right: { style: 'thin', color: { argb: COLOR_BLACK } },
};

const FILL_BLUE = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLOR_HEADER_BLUE },
};

const FILL_ORANGE = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLOR_DATE_ORANGE },
};

/** Catálogo estándar de actividades programadas para la agenda semanal. */
export const ACTIVIDADES_PROGRAMADAS = [
  'MANTENIMIENTO PREVENTIVO',
  'MANTENIMIENTO CORRECTIVO',
  'APERTURA',
  'INSTALACION / MIGRACION',
  'ATENCION DE INCIDENCIA',
  'LEVANTAMIENTO / FACTIBILIDAD',
  'OTRA',
  '-',
];

/**
 * Plantilla oficial de las 12 actividades administrativas de sábado
 * (extraída tal cual del formato corporativo de Tiendas Neto).
 */
export const TAREAS_ADMIN_SABADO = [
  'REUNION COORDINACION',
  'CAPTURA DE GASTOS Y ACTUALIZACION DE DRIVE GOOGLE',
  'ACTUALIZACION DE ARCHIVO ULTIMAS VISITA',
  'ACTUALIZACION DE INVENTARIO TIENDA',
  'ACTUALIZACION DE INVENTARIO FOTOGRAFICO EN REPOSITORIO',
  'SOLICITUD DE DISPERSION DE GAS',
  'AGENDA SEMANAL',
  'PROYECTO ESPECIAL',
  'CAPTURA EN EL FORMATO DE DISPERSION DE EQUIPO',
  'CIERRE DE REPORTES ZENDESK',
  'ENVIO DE FACTIBILIDAD DE TIENDA EN GRUPO DE WHATSAPP',
  'SEGUIMIENTO A TIENDAS, ATENCION REMOTA',
];

/**
 * Convierte el estatus lógico de la UI al valor numérico esperado por el semáforo de Excel.
 * - `completo` -> `2` (palomita verde)
 * - `incompleto` -> `1` (signo amarillo)
 * - `no_realizado` -> `0` (tache rojo)
 * - `pendiente` / vacío -> `null` (celda vacía)
 */
export function statusToExcelValue(status) {
  if (status === 'completo' || status === 2) return 2;
  if (status === 'incompleto' || status === 1) return 1;
  if (status === 'no_realizado' || status === 0) return 0;
  return null;
}

/**
 * Convierte una fecha `YYYY-MM-DD` en un `Date` UTC a medianoche para que Excel
 * la muestre en el día calendario exacto sin corrimientos de zona horaria.
 */
function parseIsoToExcelDate(fechaStr) {
  if (!fechaStr) return new Date();
  const [y, m, d] = String(fechaStr).split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(Date.UTC(y, m - 1, d));
}

function normalizarEco(eco) {
  if (eco === null || eco === undefined || eco === '') return '-';
  const s = String(eco).trim();
  if (!s || s === '0') return '-';
  if (/^\d+$/.test(s)) return Number(s);
  return s;
}

function normalizarKm(km) {
  if (km === 'N/A' || km === '-') return km;
  if (km === null || km === undefined || km === '') return '';
  const n = Number(km);
  if (!Number.isFinite(n)) return String(km);
  return Math.round(n * 10) / 10;
}

function aplicarEstiloFilaDatos(ws, rowNum, item, { regionSoporte, indexNum }) {
  const row = ws.getRow(rowNum);
  const detalleTexto = item?.detalle ? String(item.detalle).trim().toUpperCase() : '';
  const comentarioTexto = item?.comentarios ? String(item.comentarios).trim().toUpperCase() : '';
  const esLargo = detalleTexto.length > 44 || comentarioTexto.length > 52;
  row.height = esLargo ? 30 : 23.25;

  ws.mergeCells(rowNum, 5, rowNum, 6); // E:F TIENDA
  ws.mergeCells(rowNum, 9, rowNum, 11); // I:K DETALLE

  for (let c = 1; c <= 13; c++) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR_BLACK } };
    cell.border = BORDER_SOFT;
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 13 ? 'left' : 'center',
      wrapText: true,
    };
  }

  if (!item) return;

  row.getCell(1).value = indexNum;
  row.getCell(2).value = (item.regionSop || regionSoporte || '').toUpperCase();
  row.getCell(3).value = (item.regionOpe || item.regionSop || regionSoporte || '').toUpperCase();
  row.getCell(4).value = normalizarEco(item.eco);
  row.getCell(5).value = (item.tienda || '').toUpperCase();
  row.getCell(7).value = normalizarKm(item.km);
  row.getCell(8).value = (item.actividad || 'OTRA').toUpperCase();
  row.getCell(9).value = detalleTexto;

  const statusNum = statusToExcelValue(item.status);
  if (statusNum !== null) {
    row.getCell(12).value = statusNum;
  }

  if (comentarioTexto) {
    row.getCell(13).value = comentarioTexto;
  }
}

/**
 * Construye el libro ExcelJS completo de la Agenda Semanal.
 *
 * @param {Object} params
 * @param {string} params.ingenieroNombre - Nombre completo del ingeniero.
 * @param {string} params.regionSoporte - Región de soporte (ej. `TUXTLA`).
 * @param {number} params.semana - Número de semana ISO (1–53).
 * @param {number} params.anio - Año calendario (ej. `2026`).
 * @param {Array<Object>} params.dias - Lista ordenada de días (`Lunes` a `Sábado`, y opcional `Domingo`):
 *   `{ fecha: 'YYYY-MM-DD', diaSemana: number (1=Lun..7=Dom), programadas: [], adicionales: [], adminSabado: [] }`
 * @returns {Promise<import('exceljs').Workbook>}
 */
export async function construirWorkbookAgendaExcel({
  ingenieroNombre = '',
  regionSoporte = 'TUXTLA',
  semana = 1,
  anio = new Date().getFullYear(),
  dias = [],
}) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Neto Ops · Sureste';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const ws = wb.addWorksheet(`SEMANA ${semana}`, {
    views: [{ showGridLines: true, zoomScale: 85 }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 1, // Letter
    },
  });

  // Anchos oficiales de columnas A–M
  ws.columns = [
    { width: 5.5 },  // A: #
    { width: 15.5 }, // B: REGION SOP
    { width: 15.5 }, // C: REGION OPE
    { width: 12.3 }, // D: ECO
    { width: 15.0 }, // E: TIENDA (merge E:F)
    { width: 15.5 }, // F: TIENDA
    { width: 9.2 },  // G: KM
    { width: 32.5 }, // H: ACTIVIDAD PROGRAMADA
    { width: 24.2 }, // I: DETALLE (merge I:K)
    { width: 12.6 }, // J: DETALLE
    { width: 12.6 }, // K: DETALLE
    { width: 9.2 },  // L: STATUS
    { width: 62.0 }, // M: COMENTARIOS
  ];

  // ── Fila 1: Título corporativo (A1:L1) ─────────────────────────────────────
  ws.mergeCells('A1:L1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'AGENDA DE ACTIVIDADES DIARIA INGENIERO SOPORTE GEOGRAFIA';
  titleCell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR_WHITE } };
  titleCell.fill = FILL_BLUE;
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 20;

  // ── Filas 2–4: Datos del ingeniero (D2:I4) y Leyenda de semáforo (K2:L4) ──
  const metaRows = [
    { r: 2, label: 'INGENIERO', value: (ingenieroNombre || '').toUpperCase(), legend: 'Completo', code: 2 },
    { r: 3, label: 'REGION SOPORTE', value: (regionSoporte || '').toUpperCase(), legend: 'Incompleto', code: 1 },
    { r: 4, label: 'SEMANA', value: Number(semana) || 1, legend: 'No Realizado', code: 0 },
  ];

  for (const m of metaRows) {
    ws.getRow(m.r).height = 17;
    ws.mergeCells(`D${m.r}:F${m.r}`);
    ws.mergeCells(`G${m.r}:I${m.r}`);

    const lbl = ws.getCell(`D${m.r}`);
    lbl.value = m.label;
    lbl.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_BLACK } };
    lbl.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 4; c <= 6; c++) ws.getRow(m.r).getCell(c).border = BORDER_THIN;

    const val = ws.getCell(`G${m.r}`);
    val.value = m.value;
    val.font = { name: FONT_NAME, size: 10, bold: false, color: { argb: COLOR_BLACK } };
    val.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 7; c <= 9; c++) ws.getRow(m.r).getCell(c).border = BORDER_THIN;

    const leg = ws.getCell(`K${m.r}`);
    leg.value = m.legend;
    leg.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR_BLACK } };
    leg.alignment = { horizontal: 'left', vertical: 'middle' };

    const cod = ws.getCell(`L${m.r}`);
    cod.value = m.code;
    cod.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR_BLACK } };
    cod.alignment = { horizontal: 'right', vertical: 'middle' };
  }

  // Semáforo en leyenda L2:L4 (muestra icono + número)
  ws.addConditionalFormatting({
    ref: 'L2:L4',
    rules: [
      {
        type: 'iconSet',
        iconSet: '3Symbols',
        showValue: true,
        cfvo: [
          { type: 'num', value: 0 },
          { type: 'num', value: 1 },
          { type: 'num', value: 2 },
        ],
      },
    ],
  });

  ws.getRow(5).height = 10;

  // ── Bloques diarios ────────────────────────────────────────────────────────
  let curRow = 6;
  let prevDateRow = null;
  const statusRanges = [];

  for (let idx = 0; idx < dias.length; idx++) {
    const dia = dias[idx];
    const esSabado = dia.diaSemana === 6;
    const programadas = Array.isArray(dia.programadas) ? dia.programadas : [];
    const adicionales = Array.isArray(dia.adicionales) ? dia.adicionales : [];
    const adminSabado = esSabado && Array.isArray(dia.adminSabado) ? dia.adminSabado : [];

    // 1) Banner de fecha (B:D naranja)
    const dateRow = curRow;
    ws.getRow(dateRow).height = 17;
    ws.mergeCells(dateRow, 2, dateRow, 4);
    const dateCell = ws.getCell(dateRow, 2);
    if (prevDateRow === null) {
      dateCell.value = parseIsoToExcelDate(dia.fecha);
    } else {
      dateCell.value = { formula: `B${prevDateRow}+1`, result: parseIsoToExcelDate(dia.fecha) };
    }
    dateCell.numFmt = '[$-80A]dddd, dd" de "mmmm" de "yyyy;@';
    dateCell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: COLOR_WHITE } };
    dateCell.fill = FILL_ORANGE;
    dateCell.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 2; c <= 4; c++) ws.getRow(dateRow).getCell(c).border = BORDER_THIN;
    prevDateRow = dateRow;
    curRow++;

    // 2) Encabezado de columnas (azul A:M)
    const headerRow = curRow;
    ws.getRow(headerRow).height = 18;
    ws.mergeCells(headerRow, 5, headerRow, 6);
    ws.mergeCells(headerRow, 9, headerRow, 11);
    const headers = [
      [1, '#'],
      [2, 'REGION SOP'],
      [3, 'REGION OPE'],
      [4, 'ECO'],
      [5, 'TIENDA'],
      [7, 'KM'],
      [8, 'ACTIVIDAD PROGRAMADA'],
      [9, 'DETALLE'],
      [12, 'STATUS'],
      [13, 'COMENTARIOS(APLICA PARA NO REALIZADO Y/O INCOMPLETO'],
    ];
    for (let c = 1; c <= 13; c++) {
      const cell = ws.getRow(headerRow).getCell(c);
      cell.fill = FILL_BLUE;
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_WHITE } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = BORDER_THIN;
    }
    for (const [col, label] of headers) {
      ws.getRow(headerRow).getCell(col).value = label;
    }
    curRow++;

    const statusStart = curRow;

    if (!esSabado) {
      // Actividades programadas (mínimo 5 filas para conservar estética del formato oficial)
      const progSlots = Math.max(5, programadas.length);
      for (let i = 0; i < progSlots; i++) {
        aplicarEstiloFilaDatos(ws, curRow, programadas[i] || null, {
          regionSoporte,
          indexNum: i + 1,
        });
        curRow++;
      }

      // Separador ADICIONALES Y DESVIOS (A:L azul)
      ws.getRow(curRow).height = 16.5;
      ws.mergeCells(curRow, 1, curRow, 12);
      const addBanner = ws.getCell(curRow, 1);
      addBanner.value = 'ADICIONALES Y DESVIOS';
      addBanner.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR_WHITE } };
      addBanner.fill = FILL_BLUE;
      addBanner.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = 1; c <= 13; c++) ws.getRow(curRow).getCell(c).border = BORDER_THIN;
      curRow++;

      // Filas de adicionales / desvíos (mínimo 5 filas)
      const addSlots = Math.max(5, adicionales.length);
      const startIndexAdd = programadas.length;
      for (let i = 0; i < addSlots; i++) {
        aplicarEstiloFilaDatos(ws, curRow, adicionales[i] || null, {
          regionSoporte,
          indexNum: startIndexAdd + i + 1,
        });
        curRow++;
      }
    } else {
      // Sábado: primero paradas de campo programadas + adicionales (si las hay)
      const campoSabado = [...programadas, ...adicionales];
      for (let i = 0; i < campoSabado.length; i++) {
        aplicarEstiloFilaDatos(ws, curRow, campoSabado[i], {
          regionSoporte,
          indexNum: i + 1,
        });
        curRow++;
      }
      // Luego bloque de TRABAJO ADMINISTRATIVO (numerado 1..12 como en el formato oficial)
      if (adminSabado.length > 0) {
        for (let i = 0; i < adminSabado.length; i++) {
          aplicarEstiloFilaDatos(ws, curRow, adminSabado[i], {
            regionSoporte,
            indexNum: i + 1,
          });
          curRow++;
        }
      } else if (campoSabado.length === 0) {
        // Dejar al menos 4 filas limpias si no hay nada en sábado
        for (let i = 0; i < 4; i++) {
          aplicarEstiloFilaDatos(ws, curRow, null, { regionSoporte, indexNum: i + 1 });
          curRow++;
        }
      }
    }

    const statusEnd = curRow - 1;
    if (statusEnd >= statusStart) {
      statusRanges.push(`L${statusStart}:L${statusEnd}`);
    }

    // 2 filas en blanco entre días
    curRow += 2;
  }

  // Formato condicional IconSet 3Symbols (solo icono, sin número) para todos los días
  for (const ref of statusRanges) {
    ws.addConditionalFormatting({
      ref,
      rules: [
        {
          type: 'iconSet',
          iconSet: '3Symbols',
          showValue: false,
          cfvo: [
            { type: 'num', value: 0 },
            { type: 'num', value: 1 },
            { type: 'num', value: 2 },
          ],
        },
      ],
    });
  }

  return wb;
}

/**
 * Genera y descarga el archivo `.xlsx` de la Agenda Semanal en el navegador.
 */
export async function descargarAgendaSemanalExcel(params) {
  const wb = await construirWorkbookAgendaExcel(params);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const anio = params.anio || new Date().getFullYear();
  const semana = params.semana || 1;
  a.href = url;
  a.download = `Agenda Semanal ${anio} - SEMANA ${semana}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

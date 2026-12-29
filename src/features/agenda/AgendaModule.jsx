/**
 * @fileoverview Módulo Web-First de Agenda Semanal de Actividades (`AgendaModule.jsx`).
 *
 * Sincroniza automáticamente las tiendas y kilómetros registrados en la Bitácora de Gasolina
 * (`historial` de Anticipo / Comprobación) para construir la agenda semanal de campo,
 * permitiendo asignar múltiples actividades por tienda, detalle, semáforo de cumplimiento,
 * adicionales/desvíos, bloque administrativo de sábado y seguimiento en vivo del equipo.
 *
 * 100% primitivos shadcn/ui, Mobile-First sin scroll horizontal.
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CalendarCheck,
  ArrowsClockwise,
  Plus,
  Trash,
  CaretLeft,
  CaretRight,
  CheckCircle,
  WarningCircle,
  XCircle,
  Clock,
  Storefront,
  ArrowDown,
  ArrowUp,
  CopySimple,
  ListChecks,
  Path,
  ChatText,
  MagnifyingGlass,
  Sparkle,
  CloudCheck,
  FloppyDiskBack,
  UsersThree,
  User,
  SlidersHorizontal,
  LockSimple,
  LockSimpleOpen,
} from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DatePicker } from '@/components/ui/date-picker';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  TypographyH3,
  TypographySmall,
  TypographyMuted,
  TypographyMono,
} from '@/components/ui/typography';
import {
  ACTIVIDADES_PROGRAMADAS,
  TAREAS_ADMIN_SABADO,
  getActividadTone,
  normalizarActividadesItem,
  formatearActividadesTexto,
} from '@/lib/agenda-catalog';
import { ActivityMultiSelect } from './ActivityMultiSelect';
import {
  cn,
  hoy,
  api,
  calcularSemanaISO,
  obtenerLunesDeSemanaISO,
  haversineM,
} from '@/lib/utils';

const STORAGE_PREFIX = 'ruteo.agenda.v1';

const DIAS_META = [
  { offset: 0, diaSemana: 1, corto: 'Lun', largo: 'Lunes' },
  { offset: 1, diaSemana: 2, corto: 'Mar', largo: 'Martes' },
  { offset: 2, diaSemana: 3, corto: 'Mié', largo: 'Miércoles' },
  { offset: 3, diaSemana: 4, corto: 'Jue', largo: 'Jueves' },
  { offset: 4, diaSemana: 5, corto: 'Vie', largo: 'Viernes' },
  { offset: 5, diaSemana: 6, corto: 'Sáb', largo: 'Sábado' },
  { offset: 6, diaSemana: 7, corto: 'Dom', largo: 'Domingo' },
];

const STATUS_OPTIONS = [
  { value: 'pendiente', label: 'Pendiente', short: 'Pend.', icon: Clock, tone: 'bg-muted text-muted-foreground border-border' },
  { value: 'completo', label: 'Completo', short: 'Comp.', icon: CheckCircle, tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
  { value: 'incompleto', label: 'Incompleto', short: 'Incomp.', icon: WarningCircle, tone: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30' },
  { value: 'no_realizado', label: 'No realizado', short: 'No real.', icon: XCircle, tone: 'bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/30' },
];

function uid() {
  return `ag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sumarDiasISO(fechaStr, dias) {
  const [y, m, d] = String(fechaStr).split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias, 12, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatearFechaCorta(fechaStr) {
  if (!fechaStr) return '';
  const [y, m, d] = String(fechaStr).split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${String(d).padStart(2, '0')} ${meses[(m || 1) - 1] || ''}`;
}

function formatearFechaBanner(fechaStr) {
  if (!fechaStr) return '';
  const [y, m, d] = String(fechaStr).split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return dt.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function normalizarNombreRegion(regionRaw, fallback = 'TUXTLA') {
  const r = String(regionRaw || '').trim();
  return (r || fallback).toUpperCase();
}

function crearTareasAdminSabado(regionSoporte) {
  const reg = normalizarNombreRegion(regionSoporte);
  return TAREAS_ADMIN_SABADO.map((detalle) => ({
    id: uid(),
    regionSop: reg,
    regionOpe: reg,
    eco: 'N/A',
    tienda: 'TRABAJO ADMINISTRATIVO',
    km: 'N/A',
    actividad: 'OTRA',
    detalle,
    status: 'pendiente',
    comentarios: '',
    esAdmin: true,
  }));
}

/**
 * Extrae las filas de agenda para un día específico a partir de una ruta guardada en el historial.
 */
function extraerParadasDeRuta(ruta, porNombre, regionSoporte, baseDefault) {
  if (!ruta) return [];
  const regSop = normalizarNombreRegion(regionSoporte);
  const baseNombre = ruta.baseNombre || baseDefault || 'RESGUARDO TUXTLA';
  const baseTienda = porNombre.get(baseNombre);

  const pts = [];
  if (ruta.baseInicio !== false && baseTienda) {
    pts.push({ nombre: baseTienda.nombre, eco: baseTienda.eco, region: baseTienda.region, lat: baseTienda.lat, lng: baseTienda.lng, esBase: true });
  }
  (ruta.paradas || []).forEach((p) => {
    const cat = porNombre.get(p.nombre);
    pts.push({
      nombre: p.nombre,
      eco: p.eco ?? cat?.eco ?? '-',
      region: p.region || cat?.region || regSop,
      lat: p.lat ?? cat?.lat,
      lng: p.lng ?? cat?.lng,
      esBase: false,
    });
  });
  if (
    ruta.baseFin !== false &&
    baseTienda &&
    ((ruta.paradas || []).length > 0 || !ruta.baseInicio)
  ) {
    pts.push({ nombre: baseTienda.nombre, eco: baseTienda.eco, region: baseTienda.region, lat: baseTienda.lat, lng: baseTienda.lng, esBase: true });
  }

  // Cada parada destino (desde índice 1 si hubo baseInicio, o desde 0 si no)
  const startIdx = ruta.baseInicio !== false && baseTienda ? 1 : 0;
  const rows = [];

  for (let i = startIdx; i < pts.length; i++) {
    const destino = pts[i];
    const tramoIdx = i - 1;
    let km = 0;
    if (tramoIdx >= 0) {
      const tGuardado = ruta.tramos?.[tramoIdx];
      if (tGuardado?.km != null && Number.isFinite(Number(tGuardado.km))) {
        km = Math.round(Number(tGuardado.km) * 10) / 10;
      } else if (pts[i - 1]?.lat != null && destino?.lat != null) {
        const m = haversineM(pts[i - 1], destino);
        km = Math.round(((m / 1000) * 1.25) * 10) / 10;
      }
    }

    const esResguardo = destino.esBase || /^RESGUARDO\b/i.test(destino.nombre || '') || String(destino.eco || '') === '0';
    const actDefault = esResguardo ? 'OTRA' : 'MANTENIMIENTO PREVENTIVO';
    rows.push({
      id: uid(),
      regionSop: regSop,
      regionOpe: normalizarNombreRegion(destino.region, regSop),
      eco: esResguardo ? '-' : String(destino.eco || '-'),
      tienda: (destino.nombre || '').toUpperCase(),
      km,
      actividad: actDefault,
      actividades: [actDefault],
      detalle: esResguardo ? (destino.nombre || '').toUpperCase() : '',
      status: 'pendiente',
      comentarios: '',
      origenBitacora: true,
    });
  }

  return rows;
}

function buscarRutasDelDia(historial, { fecha, ingeniero }) {
  if (!Array.isArray(historial) || !fecha) return { ant: null, comp: null };
  const delDia = historial.filter((h) => {
    const coincideIng = !h.ingeniero || !ingeniero || h.ingeniero === ingeniero;
    return h.fecha === fecha && coincideIng;
  });
  if (!delDia.length) return { ant: null, comp: null };

  const comp = delDia.find((h) => (h.tipo || 'comprobacion') === 'comprobacion') || null;
  const ant = delDia.find((h) => h.tipo === 'anticipo') || null;
  return { ant, comp };
}

function mergeFilasPreservandoEdiciones(nuevas, prevLista = []) {
  return nuevas.map((row, idx) => {
    const match =
      prevLista.find((p, pIdx) => p.tienda === row.tienda && pIdx === idx) ||
      prevLista.find((p) => p.tienda === row.tienda);
    if (!match) return row;
    const actsPrev = normalizarActividadesItem(match);
    const actsFinal = actsPrev.length > 0 ? actsPrev : row.actividades;
    return {
      ...row,
      id: match.id || row.id,
      actividades: actsFinal,
      actividad: formatearActividadesTexto(actsFinal),
      detalle: match.detalle ?? row.detalle,
      status: match.status || row.status,
      comentarios: match.comentarios ?? row.comentarios,
    };
  });
}

function construirSemanaDesdeBitacora({
  lunesIso,
  historial,
  porNombre,
  ingeniero,
  regionSoporte,
  baseDefault,
  fuente,
  incluirAdminSabado,
  prevDias = null,
}) {
  return DIAS_META.map((meta) => {
    const fecha = sumarDiasISO(lunesIso, meta.offset);
    const prev = prevDias?.find((d) => d.fecha === fecha);
    const { ant, comp } = buscarRutasDelDia(historial, { fecha, ingeniero });

    const prevProg = prev?.programadas || [];
    const prevAdd = prev?.adicionales || [];

    let nuevasProg = [];
    let desviosDesdeComp = [];
    let tipoFuenteDia = null;

    if (fuente === 'anticipo') {
      nuevasProg = extraerParadasDeRuta(ant, porNombre, regionSoporte, baseDefault);
      tipoFuenteDia = ant ? 'anticipo' : null;
    } else if (fuente === 'comprobacion') {
      nuevasProg = extraerParadasDeRuta(comp, porNombre, regionSoporte, baseDefault);
      tipoFuenteDia = comp ? 'comprobacion' : null;
    } else if (ant && comp) {
      // Modo Combinado con Anticipo + Comprobación:
      // 1) Programadas conserva el plan original del Anticipo (actualizando km real si se visitó en Comprobación).
      // 2) Cualquier tienda visitada en Comprobación que NO estaba en el Anticipo entra en Adicionales y Desvíos.
      const paradasAnt = extraerParadasDeRuta(ant, porNombre, regionSoporte, baseDefault);
      const paradasComp = extraerParadasDeRuta(comp, porNombre, regionSoporte, baseDefault);
      const tiendasAntSet = new Set(paradasAnt.map((r) => r.tienda));
      const kmRealPorTienda = new Map(paradasComp.map((r) => [r.tienda, r.km]));

      nuevasProg = paradasAnt.map((r) =>
        kmRealPorTienda.has(r.tienda) ? { ...r, km: kmRealPorTienda.get(r.tienda) } : r
      );

      desviosDesdeComp = paradasComp
        .filter((r) => !tiendasAntSet.has(r.tienda) && !/^RESGUARDO\b/i.test(r.tienda))
        .map((r) => ({
          ...r,
          actividades: ['ATENCION DE INCIDENCIA'],
          actividad: 'ATENCION DE INCIDENCIA',
        }));

      tipoFuenteDia = 'comprobacion';
    } else {
      const rutaUnica = comp || ant;
      nuevasProg = extraerParadasDeRuta(rutaUnica, porNombre, regionSoporte, baseDefault);
      tipoFuenteDia = rutaUnica ? (rutaUnica.tipo || 'comprobacion') : null;
    }

    const mergedProg =
      nuevasProg.length > 0 ? mergeFilasPreservandoEdiciones(nuevasProg, prevProg) : prevProg;

    let mergedAdd = prevAdd;
    if (desviosDesdeComp.length > 0) {
      const desviosMerged = mergeFilasPreservandoEdiciones(desviosDesdeComp, prevAdd);
      const tiendasDesvioSet = new Set(desviosMerged.map((d) => d.tienda));
      const manualesPrevios = prevAdd.filter((p) => !tiendasDesvioSet.has(p.tienda));
      mergedAdd = [...manualesPrevios, ...desviosMerged];
    }

    const adminSabado =
      meta.diaSemana === 6
        ? prev?.adminSabado?.length
          ? prev.adminSabado
          : incluirAdminSabado
            ? crearTareasAdminSabado(regionSoporte)
            : []
        : [];

    return {
      fecha,
      diaSemana: meta.diaSemana,
      corto: meta.corto,
      largo: meta.largo,
      tipoFuenteDia,
      programadas: mergedProg,
      adicionales: mergedAdd,
      adminSabado,
    };
  });
}

function StatusPillSelector({ value, onChange, disabled = false }) {
  return (
    <div
      className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto sm:flex-wrap sm:items-center"
      role="radiogroup"
      aria-label="Estatus de la actividad"
    >
      {STATUS_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = (value || 'pendiente') === opt.value;
        return (
          <Button
            key={opt.value}
            type="button"
            variant="outline"
            size="xs"
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={cn(
              'h-9 pointer-coarse:min-h-10 sm:h-7 min-w-0 px-1.5 sm:px-2.5 gap-1 text-[11px] font-medium transition-all',
              active
                ? cn(opt.tone, 'ring-1 ring-current/35 shadow-2xs font-semibold')
                : 'border-border/50 bg-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
            )}
          >
            <Icon weight={active ? 'fill' : 'regular'} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{opt.label}</span>
            <span className="sm:hidden truncate">{opt.short}</span>
          </Button>
        );
      })}
    </div>
  );
}

function AgendaItemRow({
  item,
  index,
  esAdicional,
  esSabado,
  disabled = false,
  onUpdate,
  onDelete,
  onMoveSection,
}) {
  const [mostrarComentario, setMostrarComentario] = useState(
    Boolean(item.comentarios) || item.status === 'incompleto' || item.status === 'no_realizado'
  );
  const requiereComentario = item.status === 'incompleto' || item.status === 'no_realizado';

  useEffect(() => {
    if (requiereComentario) setMostrarComentario(true);
  }, [requiereComentario]);

  // Vista limpia de solo lectura para agendas guardadas / semanas cerradas (cero inputs deshabilitados)
  if (disabled) {
    const acts = normalizarActividadesItem(item);
    const statusOpt =
      STATUS_OPTIONS.find((opt) => opt.value === (item.status || 'pendiente')) || STATUS_OPTIONS[3];
    const StatusIcon = statusOpt.icon;
    const kmNum = Number(item.km);
    const kmLabel =
      item.km !== null && item.km !== undefined && String(item.km).trim() !== ''
        ? Number.isFinite(kmNum)
          ? `${kmNum} km`
          : String(item.km)
        : null;

    return (
      <div
        className={cn(
          'px-3.5 py-3 sm:px-4 transition-colors',
          esAdicional && 'border-l-2 border-l-primary/70 bg-primary/[0.02]',
          item.status === 'completo' && 'bg-emerald-500/[0.035]',
          item.status === 'no_realizado' && 'bg-rose-500/[0.035]',
          item.status === 'incompleto' && 'bg-amber-500/[0.035]'
        )}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted/80 text-xs font-semibold text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-foreground leading-snug wrap-break-word">
                  {item.tienda}
                </span>
                {item.eco && item.eco !== '-' && item.eco !== 'N/A' && (
                  <Badge variant="secondary" className="text-[11px] font-mono px-1.5 py-0">
                    ECO {item.eco}
                  </Badge>
                )}
                {item.regionOpe && (
                  <Badge variant="outline" className="text-[11px] px-1.5 py-0 text-muted-foreground border-border/60">
                    {item.regionOpe}
                  </Badge>
                )}
                {esAdicional && (
                  <Badge variant="outline" className="text-[11px] px-1.5 py-0 border-primary/40 text-primary">
                    Desvío
                  </Badge>
                )}
              </div>

              {/* Chips de actividades */}
              {acts.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  {acts.map((act) => (
                    <Badge
                      key={act}
                      variant="outline"
                      className={cn('text-[11px] font-medium px-2 py-0.5', getActividadTone(act))}
                    >
                      {act}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-xs italic text-muted-foreground">Sin actividad registrada</span>
              )}

              {/* Detalle opcional */}
              {item.detalle && String(item.detalle).trim() && (
                <p className="text-xs text-muted-foreground leading-relaxed wrap-break-word">
                  {item.detalle}
                </p>
              )}

              {/* Comentario si existe */}
              {item.comentarios && String(item.comentarios).trim() && (
                <div className="flex items-start gap-1.5 rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-foreground/90">
                  <ChatText weight="duotone" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="wrap-break-word">{item.comentarios}</span>
                </div>
              )}
            </div>
          </div>

          {/* Derecha: KM + Badge de estatus único */}
          <div className="flex items-center justify-between sm:justify-end gap-2 pl-8.5 sm:pl-2 shrink-0">
            {kmLabel && (
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {kmLabel}
              </span>
            )}
            <Badge
              variant="outline"
              className={cn('gap-1 text-[11px] font-semibold px-2 py-0.5', statusOpt.tone)}
            >
              <StatusIcon weight="fill" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{statusOpt.label}</span>
            </Badge>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'px-3 py-3 sm:px-4 transition-colors',
        esAdicional && 'border-l-2 border-l-primary/70 bg-primary/[0.02]',
        item.status === 'completo' && 'bg-emerald-500/[0.04]',
        item.status === 'no_realizado' && 'bg-rose-500/[0.04]',
        item.status === 'incompleto' && 'bg-amber-500/[0.04]'
      )}
    >
      {/* Fila superior: índice + tienda (full-width en móvil, sin colisión con km/acciones) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-bold text-foreground tabular-nums">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold text-foreground leading-snug wrap-break-word">
                {item.tienda}
              </span>
              {item.eco && item.eco !== '-' && item.eco !== 'N/A' && (
                <Badge variant="secondary" className="text-[11px] font-mono px-1.5 py-0">
                  ECO {item.eco}
                </Badge>
              )}
              {item.regionOpe && (
                <Badge variant="outline" className="text-[11px] px-1.5 py-0 text-muted-foreground border-border/60">
                  {item.regionOpe}
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* KM y acciones rápidas con targets táctiles cómodos */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 pl-8 sm:pl-0 shrink-0">
          <div className="flex items-center gap-1.5">
            <Input
              type="text"
              inputMode="decimal"
              aria-label="Kilómetros"
              disabled={disabled}
              value={item.km === null || item.km === undefined ? '' : String(item.km)}
              onChange={(e) => onUpdate({ km: e.target.value })}
              className="h-8 pointer-coarse:min-h-10 sm:h-7 w-16 px-2 text-right text-base sm:text-xs font-mono tabular-nums"
              placeholder="0"
            />
            <span className="text-xs text-muted-foreground">km</span>
          </div>

          <div className="flex items-center gap-1">
            {!disabled && !esSabado && !item.esAdmin && onMoveSection && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={esAdicional ? 'Mover a Programadas' : 'Mover a Adicionales y Desvíos'}
                title={esAdicional ? 'Mover a Programadas' : 'Mover a Adicionales y Desvíos'}
                onClick={onMoveSection}
                className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10 sm:h-7 sm:w-7 text-muted-foreground hover:text-foreground"
              >
                {esAdicional ? <ArrowUp className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" /> : <ArrowDown className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />}
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Agregar o ver comentarios"
              title="Agregar o ver comentarios"
              onClick={() => setMostrarComentario((v) => !v)}
              className={cn(
                'h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10 sm:h-7 sm:w-7',
                item.comentarios ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <ChatText weight={item.comentarios ? 'fill' : 'regular'} className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </Button>

            {!disabled && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Quitar parada"
                title="Quitar parada"
                onClick={onDelete}
                className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10 sm:h-7 sm:w-7 text-muted-foreground hover:text-destructive"
              >
                <Trash className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Controles principales: Actividades múltiples + Detalle */}
      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-start">
        <div className="sm:col-span-7">
          <Label className="sr-only">Actividades programadas</Label>
          <ActivityMultiSelect
            disabled={disabled}
            value={normalizarActividadesItem(item)}
            onChange={(lista) =>
              onUpdate({
                actividades: lista,
                actividad: formatearActividadesTexto(lista),
              })
            }
            placeholder="Agregar actividad..."
          />
        </div>

        <div className="sm:col-span-5">
          <Label className="sr-only">Detalle</Label>
          <Input
            type="text"
            disabled={disabled}
            value={item.detalle || ''}
            onChange={(e) => onUpdate({ detalle: e.target.value })}
            placeholder="Detalle opcional..."
            className="h-9 text-base sm:text-xs"
          />
        </div>
      </div>

      {/* Semáforo de estatus */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <StatusPillSelector
          disabled={disabled}
          value={item.status}
          onChange={(st) => onUpdate({ status: st })}
        />
        {requiereComentario && !item.comentarios && (
          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            Agrega comentario (requerido para incompleto / no realizado)
          </span>
        )}
      </div>

      {/* Comentarios */}
      {mostrarComentario && (
        <div className="mt-2">
          <Textarea
            rows={2}
            disabled={disabled}
            value={item.comentarios || ''}
            onChange={(e) => onUpdate({ comentarios: e.target.value })}
            placeholder="Comentarios (aplica para No realizado o Incompleto)..."
            className="min-h-14 text-base sm:text-xs resize-y"
          />
        </div>
      )}
    </div>
  );
}

export function AgendaModule({
  historial = [],
  tiendas = [],
  ingenieros = [],
  ingenieroActivo = '',
  perfilActivo = null,
  baseDefault = 'RESGUARDO TUXTLA',
  isAdmin = false,
  toast,
}) {
  const [fechaBase, setFechaBase] = useState(() => hoy());
  const [ingenieroSel, setIngenieroSel] = useState(() => ingenieroActivo || perfilActivo?.nombre || '');
  const [fuente, setFuente] = useState('combinado'); // 'combinado' | 'anticipo' | 'comprobacion'
  const [incluirDomingo, setIncluirDomingo] = useState(false);
  const [incluirAdminSabado, setIncluirAdminSabado] = useState(true);
  const [diaActivoIdx, setDiaActivoIdx] = useState(() => {
    const dt = new Date();
    const dow = dt.getDay(); // 0=Dom..6=Sab
    return dow === 0 ? 5 : dow - 1;
  });
  const [vistaTodaSemana, setVistaTodaSemana] = useState(false);
  const [subVista, setSubVista] = useState('mi_agenda'); // 'mi_agenda' | 'equipo'
  const [filtroStatusEquipo, setFiltroStatusEquipo] = useState('todos');
  const [filtroActividadEquipo, setFiltroActividadEquipo] = useState('todas');
  const [agendasNube, setAgendasNube] = useState([]);
  const [cargandoNube, setCargandoNube] = useState(true);
  const [guardandoNube, setGuardandoNube] = useState(false);
  const [ultimoGuardado, setUltimoGuardado] = useState(null);
  const [cambiosSinGuardar, setCambiosSinGuardar] = useState(false);
  const hidratandoRef = useRef(true);
  const ultimoGuardadoPropRef = useRef(null);
  const ultimoSnapshotNubeRef = useRef('');
  const autoSaveBloqueadoRef = useRef(false);

  // Modal agregar parada / desvío
  const [addModal, setAddModal] = useState({ open: false, diaIdx: 0, seccion: 'programadas' });
  const [addQuery, setAddQuery] = useState('');
  const [addForm, setAddForm] = useState({
    tienda: '',
    eco: '-',
    regionOpe: '',
    km: '0',
    actividades: ['MANTENIMIENTO PREVENTIVO'],
    detalle: '',
  });

  // Mantener ingeniero seleccionado sincronizado si cambia el usuario logueado
  useEffect(() => {
    if (!ingenieroSel && (ingenieroActivo || perfilActivo?.nombre)) {
      setIngenieroSel(ingenieroActivo || perfilActivo?.nombre);
    }
  }, [ingenieroActivo, perfilActivo, ingenieroSel]);

  const perfilSeleccionado = useMemo(() => {
    const lista = Array.isArray(ingenieros) ? ingenieros : [];
    return (
      lista.find((i) => i.nombre === ingenieroSel) ||
      (perfilActivo?.nombre === ingenieroSel ? perfilActivo : null) ||
      perfilActivo ||
      null
    );
  }, [ingenieros, ingenieroSel, perfilActivo]);

  const regionSoporte = useMemo(
    () => normalizarNombreRegion(perfilSeleccionado?.region || 'TUXTLA'),
    [perfilSeleccionado]
  );

  const porNombre = useMemo(() => {
    const m = new Map();
    (tiendas || []).forEach((t) => {
      if (t?.nombre) m.set(t.nombre, t);
    });
    return m;
  }, [tiendas]);

  const semanaInfo = useMemo(() => {
    const iso = calcularSemanaISO(fechaBase);
    const numSemana = Number(iso?.semana) || 1;
    const anioNum = Number(iso?.anio) || new Date().getFullYear();
    const lunesIso = obtenerLunesDeSemanaISO(numSemana, anioNum);
    const sabadoIso = sumarDiasISO(lunesIso, 5);
    const domingoIso = sumarDiasISO(lunesIso, 6);
    return {
      semana: numSemana,
      anio: anioNum,
      lunesIso,
      sabadoIso,
      domingoIso,
    };
  }, [fechaBase]);

  // Cierre automático de semanas pasadas (solo lectura; Admin puede habilitar edición persistida en Supabase)
  const semanaActualHoy = useMemo(() => calcularSemanaISO(hoy()), []);
  const esSemanaPasada =
    semanaInfo.anio < Number(semanaActualHoy.anio) ||
    (semanaInfo.anio === Number(semanaActualHoy.anio) &&
      semanaInfo.semana < Number(semanaActualHoy.semana));
  const [reabiertaAdmin, setReabiertaAdmin] = useState(false);
  const [cambiandoPermisoId, setCambiandoPermisoId] = useState(null);
  useEffect(() => {
    setReabiertaAdmin(false);
  }, [semanaInfo.anio, semanaInfo.semana, ingenieroSel]);

  const storageKey = useMemo(
    () => `${STORAGE_PREFIX}:${ingenieroSel || 'default'}:${semanaInfo.anio}-W${semanaInfo.semana}`,
    [ingenieroSel, semanaInfo.anio, semanaInfo.semana]
  );

  const [dias, setDias] = useState([]);

  // Cargar agendas de la semana seleccionada desde Supabase (consulta filtrada por anio y semana)
  useEffect(() => {
    let alive = true;
    setCargandoNube(true);
    (async () => {
      try {
        const qs = new URLSearchParams({
          anio: String(semanaInfo.anio),
          semana: String(semanaInfo.semana),
        });
        const rows = await api('GET', `/api/agendas?${qs.toString()}`);
        if (alive && Array.isArray(rows)) setAgendasNube(rows);
      } catch (err) {
        console.warn('[Agenda] No se pudieron leer agendas en la nube:', err.message);
      } finally {
        if (alive) setCargandoNube(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [semanaInfo.anio, semanaInfo.semana]);

  const agendaNubeActual = useMemo(() => {
    if (!ingenieroSel) return null;
    return (
      agendasNube.find(
        (a) =>
          a.ingeniero === ingenieroSel &&
          Number(a.anio) === Number(semanaInfo.anio) &&
          Number(a.semana) === Number(semanaInfo.semana)
      ) || null
    );
  }, [agendasNube, ingenieroSel, semanaInfo.anio, semanaInfo.semana]);

  const edicionHabilitadaNube = Boolean(agendaNubeActual?.edicion_habilitada);
  const soloLectura = esSemanaPasada && !edicionHabilitadaNube && !reabiertaAdmin;

  const handleTogglePermisoEdicion = useCallback(
    async (agendaTarget, habilitar) => {
      if (!agendaTarget) return;
      const targetId =
        agendaTarget.id || `${agendaTarget.ingeniero}-${agendaTarget.anio}-W${agendaTarget.semana}`;
      setCambiandoPermisoId(targetId);
      try {
        const res = await api('PATCH', '/api/agendas/permiso', {
          id: targetId,
          ingeniero: agendaTarget.ingeniero,
          anio: agendaTarget.anio,
          semana: agendaTarget.semana,
          edicion_habilitada: Boolean(habilitar),
        });
        const nuevoUpdatedAt = res?.agenda?.updated_at;
        // Evitar re-hidratación innecesaria si es la agenda que está abierta actualmente
        if (
          nuevoUpdatedAt &&
          agendaTarget.ingeniero === ingenieroSel &&
          Number(agendaTarget.anio) === Number(semanaInfo.anio) &&
          Number(agendaTarget.semana) === Number(semanaInfo.semana)
        ) {
          ultimoGuardadoPropRef.current = nuevoUpdatedAt;
        }
        setAgendasNube((prev) =>
          prev.map((a) =>
            a.id === targetId ||
            (a.ingeniero === agendaTarget.ingeniero &&
              Number(a.anio) === Number(agendaTarget.anio) &&
              Number(a.semana) === Number(agendaTarget.semana))
              ? {
                  ...a,
                  edicion_habilitada: Boolean(habilitar),
                  ...(nuevoUpdatedAt ? { updated_at: nuevoUpdatedAt } : {}),
                }
              : a
          )
        );
        if (!habilitar) setReabiertaAdmin(false);
        toast?.(
          habilitar
            ? `Edición habilitada para ${agendaTarget.ingeniero} (S${agendaTarget.semana})`
            : `Edición bloqueada para ${agendaTarget.ingeniero} (S${agendaTarget.semana})`,
          habilitar ? 'ok' : 'info'
        );
      } catch (err) {
        toast?.(`No se pudo actualizar el permiso: ${err.message}`, 'error');
      } finally {
        setCambiandoPermisoId(null);
      }
    },
    [ingenieroSel, semanaInfo.anio, semanaInfo.semana, toast]
  );

  const crearSnapshotAgenda = useCallback(
    (diasArr, opts = {}) =>
      JSON.stringify({
        ingeniero: opts.ingeniero ?? ingenieroSel,
        anio: opts.anio ?? semanaInfo.anio,
        semana: opts.semana ?? semanaInfo.semana,
        fuente: opts.fuente ?? fuente,
        incluirDomingo: Boolean(opts.incluirDomingo ?? incluirDomingo),
        incluirAdminSabado: (opts.incluirAdminSabado ?? incluirAdminSabado) !== false,
        dias: diasArr || [],
      }),
    [ingenieroSel, semanaInfo.anio, semanaInfo.semana, fuente, incluirDomingo, incluirAdminSabado]
  );

  // Cargar desde Supabase -> localStorage -> Bitácora al cambiar semana/ingeniero
  useEffect(() => {
    // Evitar re-hidratar cuando el cambio de updated_at vino de nuestro propio guardarEnNube
    if (
      agendaNubeActual?.updated_at &&
      agendaNubeActual.updated_at === ultimoGuardadoPropRef.current
    ) {
      return;
    }

    hidratandoRef.current = true;
    autoSaveBloqueadoRef.current = false;
    setCambiosSinGuardar(false);

    if (agendaNubeActual && Array.isArray(agendaNubeActual.dias) && agendaNubeActual.dias.length >= 6) {
      const fuenteNube = agendaNubeActual.fuente || 'combinado';
      const domingoNube = Boolean(agendaNubeActual.incluir_domingo);
      const adminSabadoNube = agendaNubeActual.incluir_admin_sabado !== false;

      ultimoSnapshotNubeRef.current = crearSnapshotAgenda(agendaNubeActual.dias, {
        fuente: fuenteNube,
        incluirDomingo: domingoNube,
        incluirAdminSabado: adminSabadoNube,
      });
      setDias(agendaNubeActual.dias);
      setFuente(fuenteNube);
      setIncluirDomingo(domingoNube);
      setIncluirAdminSabado(adminSabadoNube);
      setUltimoGuardado(agendaNubeActual.updated_at || null);
      return;
    }

    let cargado = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.dias) && parsed.dias.length >= 6) {
          cargado = parsed.dias;
        }
      }
    } catch {}

    setUltimoGuardado(null);
    const diasIniciales =
      cargado ||
      construirSemanaDesdeBitacora({
        lunesIso: semanaInfo.lunesIso,
        historial,
        porNombre,
        ingeniero: ingenieroSel,
        regionSoporte,
        baseDefault: perfilSeleccionado?.base || baseDefault,
        fuente,
        incluirAdminSabado,
      });

    ultimoSnapshotNubeRef.current = crearSnapshotAgenda(diasIniciales);
    setDias(diasIniciales);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, semanaInfo.lunesIso, ingenieroSel, agendaNubeActual?.updated_at]);

  // Auto-guardar borrador local y marcar cambios pendientes para la nube
  useEffect(() => {
    if (!dias.length) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          updatedAt: Date.now(),
          semana: semanaInfo.semana,
          anio: semanaInfo.anio,
          ingeniero: ingenieroSel,
          dias,
        })
      );
    } catch {}

    if (hidratandoRef.current) {
      hidratandoRef.current = false;
      return;
    }

    const snapshotActual = crearSnapshotAgenda(dias);
    if (snapshotActual === ultimoSnapshotNubeRef.current) {
      setCambiosSinGuardar(false);
      return;
    }

    autoSaveBloqueadoRef.current = false;
    setCambiosSinGuardar(true);
  }, [dias, storageKey, semanaInfo.semana, semanaInfo.anio, ingenieroSel, crearSnapshotAgenda]);

  const guardarEnNube = useCallback(
    async ({ silencioso = false } = {}) => {
      if (!ingenieroSel || !dias.length) return;
      const snapshotAGuardar = crearSnapshotAgenda(dias);
      if (silencioso && snapshotAGuardar === ultimoSnapshotNubeRef.current) {
        setCambiosSinGuardar(false);
        return;
      }

      setGuardandoNube(true);
      try {
        const visibles = incluirDomingo ? dias : dias.slice(0, 6);
        let totalVisitas = 0;
        let totalKm = 0;
        for (const d of visibles) {
          const items = [...(d.programadas || []), ...(d.adicionales || [])];
          totalVisitas += items.length;
          for (const it of items) {
            const k = Number(it.km);
            if (Number.isFinite(k)) totalKm += k;
          }
        }
        const saved = await api('POST', '/api/agendas', {
          ingeniero: ingenieroSel,
          region_soporte: regionSoporte,
          anio: semanaInfo.anio,
          semana: semanaInfo.semana,
          fuente,
          incluir_domingo: incluirDomingo,
          incluir_admin_sabado: incluirAdminSabado,
          dias,
          total_visitas: totalVisitas,
          total_km: Math.round(totalKm * 10) / 10,
        });
        const updatedAtGuardado = saved.updated_at || new Date().toISOString();
        ultimoGuardadoPropRef.current = updatedAtGuardado;
        ultimoSnapshotNubeRef.current = snapshotAGuardar;
        autoSaveBloqueadoRef.current = false;
        setAgendasNube((prev) => {
          const rest = prev.filter(
            (a) =>
              !(
                a.ingeniero === saved.ingeniero &&
                Number(a.anio) === Number(saved.anio) &&
                Number(a.semana) === Number(saved.semana)
              )
          );
          return [saved, ...rest];
        });
        setUltimoGuardado(updatedAtGuardado);
        setCambiosSinGuardar(false);
        if (!silencioso) toast?.('Agenda guardada en Supabase');
      } catch (err) {
        console.error('[Agenda] Error al guardar:', err);
        if (silencioso) {
          autoSaveBloqueadoRef.current = true;
        } else {
          toast?.(`Error al guardar agenda: ${err.message}`, 'error');
        }
      } finally {
        setGuardandoNube(false);
      }
    },
    [
      ingenieroSel,
      dias,
      incluirDomingo,
      incluirAdminSabado,
      regionSoporte,
      semanaInfo.anio,
      semanaInfo.semana,
      fuente,
      toast,
      crearSnapshotAgenda,
    ]
  );

  // Auto-guardado con debounce (5s) en Supabase cuando hay cambios pendientes (localStorage respalda en 0ms)
  useEffect(() => {
    if (
      soloLectura ||
      !cambiosSinGuardar ||
      hidratandoRef.current ||
      guardandoNube ||
      autoSaveBloqueadoRef.current ||
      !ingenieroSel ||
      !dias.length
    ) {
      return;
    }
    const timer = setTimeout(() => {
      guardarEnNube({ silencioso: true });
    }, 5000);
    return () => clearTimeout(timer);
  }, [soloLectura, cambiosSinGuardar, guardandoNube, ingenieroSel, dias, guardarEnNube]);

  const sincronizarDesdeBitacora = useCallback(() => {
    setDias((prev) =>
      construirSemanaDesdeBitacora({
        lunesIso: semanaInfo.lunesIso,
        historial,
        porNombre,
        ingeniero: ingenieroSel,
        regionSoporte,
        baseDefault: perfilSeleccionado?.base || baseDefault,
        fuente,
        incluirAdminSabado,
        prevDias: prev,
      })
    );
    toast?.('Agenda sincronizada con las rutas de la Bitácora');
  }, [
    semanaInfo.lunesIso,
    historial,
    porNombre,
    ingenieroSel,
    regionSoporte,
    perfilSeleccionado,
    baseDefault,
    fuente,
    incluirAdminSabado,
    toast,
  ]);

  const diasVisibles = useMemo(
    () => (incluirDomingo ? dias : dias.slice(0, 6)),
    [dias, incluirDomingo]
  );

  // Estadísticas semanales
  const stats = useMemo(() => {
    let programadas = 0;
    let adicionales = 0;
    let kmTotal = 0;
    let completos = 0;
    let incompletos = 0;
    let noRealizados = 0;
    let pendientes = 0;

    for (const d of diasVisibles) {
      const todas = [...(d.programadas || []), ...(d.adicionales || [])];
      programadas += (d.programadas || []).length;
      adicionales += (d.adicionales || []).length;
      for (const it of todas) {
        const k = Number(it.km);
        if (Number.isFinite(k)) kmTotal += k;
      }
      const conAdmin = [...todas, ...(d.adminSabado || [])];
      for (const it of conAdmin) {
        if (it.status === 'completo') completos++;
        else if (it.status === 'incompleto') incompletos++;
        else if (it.status === 'no_realizado') noRealizados++;
        else pendientes++;
      }
    }

    return {
      programadas,
      adicionales,
      kmTotal: Math.round(kmTotal * 10) / 10,
      completos,
      incompletos,
      noRealizados,
      pendientes,
    };
  }, [diasVisibles]);

  const actualizarItem = (diaIdx, seccion, itemId, patch) => {
    setDias((prev) =>
      prev.map((d, i) => {
        if (i !== diaIdx) return d;
        return {
          ...d,
          [seccion]: (d[seccion] || []).map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
        };
      })
    );

    // Optimización ligera: si solo cambió el semáforo y la agenda ya existe en la nube,
    // actualizar únicamente esa fila vía PATCH sin esperar el guardado de toda la semana
    const keys = Object.keys(patch || {});
    if (keys.length === 1 && keys[0] === 'status' && ultimoGuardado && !cambiosSinGuardar) {
      api('PATCH', '/api/agendas/actividad', { id: itemId, status: patch.status }).catch(() => {});
    }
  };

  const eliminarItem = (diaIdx, seccion, itemId) => {
    setDias((prev) =>
      prev.map((d, i) => {
        if (i !== diaIdx) return d;
        return {
          ...d,
          [seccion]: (d[seccion] || []).filter((it) => it.id !== itemId),
        };
      })
    );
    toast?.('Parada quitada de la agenda', 'info');
  };

  const moverItemSeccion = (diaIdx, desde, itemId) => {
    const hacia = desde === 'programadas' ? 'adicionales' : 'programadas';
    setDias((prev) =>
      prev.map((d, i) => {
        if (i !== diaIdx) return d;
        const target = (d[desde] || []).find((it) => it.id === itemId);
        if (!target) return d;
        return {
          ...d,
          [desde]: (d[desde] || []).filter((it) => it.id !== itemId),
          [hacia]: [...(d[hacia] || []), target],
        };
      })
    );
    toast?.(
      hacia === 'adicionales' ? 'Movido a Adicionales y Desvíos' : 'Movido a Programadas',
      'info'
    );
  };

  const toggleAdminSabado = (checked) => {
    setIncluirAdminSabado(checked);
    setDias((prev) =>
      prev.map((d) => {
        if (d.diaSemana !== 6) return d;
        return {
          ...d,
          adminSabado: checked
            ? d.adminSabado?.length
              ? d.adminSabado
              : crearTareasAdminSabado(regionSoporte)
            : [],
        };
      })
    );
  };

  const marcarTodoDiaComo = (diaIdx, seccion, status) => {
    setDias((prev) =>
      prev.map((d, i) => {
        if (i !== diaIdx) return d;
        return {
          ...d,
          [seccion]: (d[seccion] || []).map((it) => ({ ...it, status })),
        };
      })
    );
    if (status === 'completo') {
      toast?.('Paradas del día marcadas como completas');
    }
  };

  const abrirModalAgregar = (diaIdx, seccion) => {
    setAddQuery('');
    setAddForm({
      tienda: '',
      eco: '-',
      regionOpe: regionSoporte,
      km: '0',
      actividades: [seccion === 'adicionales' ? 'ATENCION DE INCIDENCIA' : 'MANTENIMIENTO PREVENTIVO'],
      detalle: '',
    });
    setAddModal({ open: true, diaIdx, seccion });
  };

  const tiendasFiltradas = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    return (tiendas || [])
      .filter((t) => {
        const nom = String(t.nombre || '').toLowerCase();
        const eco = String(t.eco || '').toLowerCase();
        const reg = String(t.region || '').toLowerCase();
        return nom.includes(q) || eco.includes(q) || reg.includes(q);
      })
      .slice(0, 8);
  }, [addQuery, tiendas]);

  const confirmarAgregarItem = () => {
    const nombre = addForm.tienda.trim().toUpperCase();
    if (!nombre) {
      toast?.('Escribe el nombre de la tienda o punto de visita', 'error');
      return;
    }
    const actsSel = Array.isArray(addForm.actividades) && addForm.actividades.length > 0
      ? addForm.actividades
      : ['OTRA'];
    const nuevo = {
      id: uid(),
      regionSop: regionSoporte,
      regionOpe: normalizarNombreRegion(addForm.regionOpe, regionSoporte),
      eco: addForm.eco.trim() || '-',
      tienda: nombre,
      km: addForm.km === '' ? 0 : addForm.km,
      actividades: actsSel,
      actividad: formatearActividadesTexto(actsSel),
      detalle: addForm.detalle.trim(),
      status: 'pendiente',
      comentarios: '',
    };
    setDias((prev) =>
      prev.map((d, i) => {
        if (i !== addModal.diaIdx) return d;
        return {
          ...d,
          [addModal.seccion]: [...(d[addModal.seccion] || []), nuevo],
        };
      })
    );
    setAddModal((m) => ({ ...m, open: false }));
    toast?.(`Agregado a ${addModal.seccion === 'adicionales' ? 'Adicionales y Desvíos' : 'Agenda programada'}`);
  };

  const handleCopiarResumen = async () => {
    const lines = [
      `📅 *AGENDA SEMANAL — SEMANA ${semanaInfo.semana}* (${semanaInfo.anio})`,
      `👷 *Ingeniero:* ${(ingenieroSel || '').toUpperCase()}`,
      `📍 *Región Soporte:* ${regionSoporte}`,
      '',
    ];
    for (const d of diasVisibles) {
      const prog = d.programadas || [];
      const add = d.adicionales || [];
      if (!prog.length && !add.length) continue;
      lines.push(`*${d.largo.toUpperCase()} ${formatearFechaCorta(d.fecha).toUpperCase()}*`);
      prog.forEach((p, idx) => {
        const ecoStr = p.eco && p.eco !== '-' && p.eco !== 'N/A' ? ` [ECO ${p.eco}]` : '';
        const actsTxt = formatearActividadesTexto(normalizarActividadesItem(p));
        const det = p.detalle ? ` — ${p.detalle}` : '';
        lines.push(`  ${idx + 1}. ${p.tienda}${ecoStr} (${p.km} km) · ${actsTxt}${det}`);
      });
      if (add.length) {
        lines.push('  _Adicionales / Desvíos:_');
        add.forEach((p) => {
          const actsTxt = formatearActividadesTexto(normalizarActividadesItem(p));
          const det = p.detalle ? ` — ${p.detalle}` : '';
          lines.push(`  • ${p.tienda} (${p.km} km) · ${actsTxt}${det}`);
        });
      }
      lines.push('');
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast?.('Resumen de agenda copiado para WhatsApp');
    } catch {
      toast?.('No se pudo copiar al portapapeles', 'error');
    }
  };

  const renderBloqueDia = (dia, idx) => {
    const esSabado = dia.diaSemana === 6;
    const prog = dia.programadas || [];
    const add = dia.adicionales || [];
    const adminSab = dia.adminSabado || [];
    const kmDia = [...prog, ...add].reduce((acc, it) => acc + (Number.isFinite(Number(it.km)) ? Number(it.km) : 0), 0);

    const fechaBannerRaw = formatearFechaBanner(dia.fecha);
    const fechaBanner = fechaBannerRaw
      ? fechaBannerRaw.charAt(0).toUpperCase() + fechaBannerRaw.slice(1)
      : '';
    const tipoFuenteLabel =
      dia.tipoFuenteDia === 'comprobacion'
        ? 'Comprobación'
        : dia.tipoFuenteDia === 'anticipo'
          ? 'Anticipo'
          : dia.tipoFuenteDia;

    return (
      <Card key={dia.fecha} className="overflow-hidden border-border/80">
        {/* Encabezado del día */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/35 px-3.5 py-2.5 sm:px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs">
              {dia.corto}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground leading-tight truncate">
                {fechaBanner}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground">
                <span>
                  {prog.length} {prog.length === 1 ? 'programada' : 'programadas'}
                </span>
                {!esSabado && add.length > 0 && (
                  <span>· {add.length} {add.length === 1 ? 'desvío' : 'desvíos'}</span>
                )}
                <span className="font-mono tabular-nums">· {Math.round(kmDia * 10) / 10} km</span>
                {tipoFuenteLabel && (
                  <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-border/60">
                    {tipoFuenteLabel}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {!soloLectura && (
            <div className="flex flex-wrap items-center gap-1.5">
              {prog.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => marcarTodoDiaComo(idx, 'programadas', 'completo')}
                  className="h-8 pointer-coarse:min-h-10 sm:h-7 text-[11px] gap-1"
                >
                  <CheckCircle weight="duotone" className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Todo completo
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => abrirModalAgregar(idx, 'programadas')}
                className="h-8 pointer-coarse:min-h-10 sm:h-7 text-[11px] gap-1"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Agregar parada
              </Button>
            </div>
          )}
        </div>

        {/* Cuerpo: Actividades programadas (lista limpia con divide-y, sin tarjetas sobre-anidadas) */}
        <div>
          {prog.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
              <Path weight="duotone" className="h-7 w-7 text-muted-foreground/60 mb-2" aria-hidden="true" />
              <TypographySmall className="text-muted-foreground">
                Sin paradas registradas para este día
              </TypographySmall>
              <TypographyMuted className="text-xs mt-1 max-w-sm">
                {soloLectura
                  ? 'Esta semana está cerrada en modo solo lectura.'
                  : 'Sincroniza desde tu Bitácora o agrega una tienda / actividad manualmente.'}
              </TypographyMuted>
              {!soloLectura && (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={sincronizarDesdeBitacora} className="gap-1.5 text-xs">
                    <ArrowsClockwise className="h-3.5 w-3.5" aria-hidden="true" />
                    Sincronizar Bitácora
                  </Button>
                  <Button type="button" size="sm" onClick={() => abrirModalAgregar(idx, 'programadas')} className="gap-1.5 text-xs">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar parada
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {prog.map((item, itemIdx) => (
                <AgendaItemRow
                  key={item.id}
                  item={item}
                  index={itemIdx}
                  esAdicional={false}
                  esSabado={esSabado}
                  disabled={soloLectura}
                  onUpdate={(patch) => actualizarItem(idx, 'programadas', item.id, patch)}
                  onDelete={() => eliminarItem(idx, 'programadas', item.id)}
                  onMoveSection={() => moverItemSeccion(idx, 'programadas', item.id)}
                />
              ))}
            </div>
          )}

          {/* Sección ADICIONALES Y DESVIOS (Lunes a Viernes y Domingo) */}
          {!esSabado && (
            <div className="border-t border-border/80 bg-muted/15">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    Adicionales y desvíos
                  </span>
                  <Badge variant="secondary" className="text-[11px] tabular-nums">
                    {add.length}
                  </Badge>
                </div>
                {!soloLectura && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => abrirModalAgregar(idx, 'adicionales')}
                    className="h-8 pointer-coarse:min-h-10 sm:h-7 text-[11px] gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar desvío
                  </Button>
                )}
              </div>

              {add.length > 0 && (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {add.map((item, itemIdx) => (
                    <AgendaItemRow
                      key={item.id}
                      item={item}
                      index={prog.length + itemIdx}
                      esAdicional
                      esSabado={false}
                      disabled={soloLectura}
                      onUpdate={(patch) => actualizarItem(idx, 'adicionales', item.id, patch)}
                      onDelete={() => eliminarItem(idx, 'adicionales', item.id)}
                      onMoveSection={() => moverItemSeccion(idx, 'adicionales', item.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Bloque especial SÁBADO: Trabajo Administrativo */}
          {esSabado && (
            <div className="pt-2">
              <Separator className="mb-3" />
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <ListChecks weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-foreground">
                      Trabajo Administrativo (Sábado)
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      12 actividades estándar del formato oficial
                    </div>
                  </div>
                </div>
                {!soloLectura && (
                  <div className="flex items-center gap-3">
                    {adminSab.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => marcarTodoDiaComo(idx, 'adminSabado', 'completo')}
                        className="h-7 text-[11px] gap-1"
                      >
                        <CheckCircle weight="duotone" className="h-3.5 w-3.5 text-emerald-600" />
                        Marcar todas completas
                      </Button>
                    )}
                    <div className="flex items-center gap-2">
                      <Switch
                        id="switch-admin-sabado"
                        checked={incluirAdminSabado}
                        onCheckedChange={toggleAdminSabado}
                      />
                      <Label htmlFor="switch-admin-sabado" className="text-xs cursor-pointer">
                        Incluir
                      </Label>
                    </div>
                  </div>
                )}
              </div>

              {adminSab.length > 0 && (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {adminSab.map((item, aIdx) => {
                    if (soloLectura) {
                      const statusOpt =
                        STATUS_OPTIONS.find((opt) => opt.value === (item.status || 'pendiente')) ||
                        STATUS_OPTIONS[3];
                      const StatusIcon = statusOpt.icon;
                      return (
                        <div
                          key={item.id}
                          className={cn(
                            'flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/50 px-3 py-2',
                            item.status === 'completo' && 'bg-emerald-500/5 border-emerald-500/25'
                          )}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums">
                              {aIdx + 1}
                            </span>
                            <span className="text-xs text-foreground leading-snug wrap-break-word">
                              {item.detalle}
                            </span>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn('shrink-0 gap-1 text-[11px] font-semibold px-2 py-0.5', statusOpt.tone)}
                          >
                            <StatusIcon weight="fill" className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{statusOpt.short}</span>
                          </Badge>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          'flex flex-col gap-2 rounded-lg border border-border/70 bg-card/50 p-2.5',
                          item.status === 'completo' && 'bg-emerald-500/5 border-emerald-500/25'
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-muted text-[11px] font-bold tabular-nums">
                            {aIdx + 1}
                          </span>
                          <Input
                            type="text"
                            value={item.detalle}
                            onChange={(e) => actualizarItem(idx, 'adminSabado', item.id, { detalle: e.target.value })}
                            className="h-8 text-base sm:text-xs flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => eliminarItem(idx, 'adminSabado', item.id)}
                            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                          >
                            <Trash className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <StatusPillSelector
                          value={item.status}
                          onChange={(st) => actualizarItem(idx, 'adminSabado', item.id, { status: st })}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-3 p-3 sm:p-5 pb-10">
      {/* Cabecera compacta + acciones primarias */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarCheck weight="duotone" className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
          <TypographyH3 className="truncate text-base sm:text-lg">Agenda</TypographyH3>
          <Badge variant="secondary" className="font-mono text-[11px] tabular-nums shrink-0">
            S{semanaInfo.semana} · {semanaInfo.anio}
          </Badge>
          <span className="hidden md:inline text-xs text-muted-foreground tabular-nums truncate">
            {formatearFechaCorta(semanaInfo.lunesIso)} — {formatearFechaCorta(incluirDomingo ? semanaInfo.domingoIso : semanaInfo.sabadoIso)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopiarResumen}
            className="h-9 pointer-coarse:min-h-10 gap-1.5 text-xs"
          >
            <CopySimple weight="duotone" className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Copiar resumen</span>
          </Button>

          {!soloLectura && (
            <Button
              type="button"
              variant={cambiosSinGuardar ? 'default' : 'secondary'}
              size="sm"
              disabled={guardandoNube || cargandoNube}
              onClick={() => guardarEnNube({ silencioso: false })}
              className={cn(
                'h-9 pointer-coarse:min-h-10 gap-1.5 text-xs font-semibold',
                cambiosSinGuardar && 'shadow-xs'
              )}
            >
              {guardandoNube ? (
                <ArrowsClockwise className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : ultimoGuardado && !cambiosSinGuardar ? (
                <CloudCheck weight="duotone" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <FloppyDiskBack weight="duotone" className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {guardandoNube
                  ? 'Guardando...'
                  : ultimoGuardado && !cambiosSinGuardar
                    ? 'Guardado'
                    : 'Guardar'}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Banner de semana cerrada (solo lectura para historial; Admin puede habilitar edición en Supabase) */}
      {esSemanaPasada && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs',
            soloLectura
              ? 'border-amber-500/35 bg-amber-500/10'
              : 'border-emerald-500/35 bg-emerald-500/10'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            {soloLectura ? (
              <LockSimple weight="duotone" className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <LockSimpleOpen weight="duotone" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium text-foreground">
              {soloLectura
                ? `Semana ${semanaInfo.semana} cerrada · Vista de solo lectura`
                : edicionHabilitadaNube
                  ? `Semana ${semanaInfo.semana} habilitada para edición por Admin`
                  : `Semana ${semanaInfo.semana} reabierta temporalmente por Admin`}
            </span>
          </div>
          {isAdmin && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={Boolean(agendaNubeActual && cambiandoPermisoId === agendaNubeActual.id)}
              className="h-7 text-[11px] bg-background/80 gap-1"
              onClick={() => {
                if (agendaNubeActual) {
                  handleTogglePermisoEdicion(agendaNubeActual, !edicionHabilitadaNube);
                } else {
                  setReabiertaAdmin((v) => !v);
                  toast?.(
                    reabiertaAdmin
                      ? `Semana ${semanaInfo.semana} bloqueada de nuevo`
                      : `Semana ${semanaInfo.semana} reabierta para edición`,
                    'info'
                  );
                }
              }}
            >
              {soloLectura ? (
                <>
                  <LockSimpleOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{agendaNubeActual ? 'Permitir edición' : 'Reabrir (Admin)'}</span>
                </>
              ) : (
                <>
                  <LockSimple className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{agendaNubeActual ? 'Cerrar edición' : 'Volver a bloquear'}</span>
                </>
              )}
            </Button>
          )}
        </div>
      )}

      {/* Barra compacta de controles (content-first: controles secundarios en Popover "Opciones") */}
      <Card className="p-2.5 sm:p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de semana */}
          <div className="flex items-center gap-1 flex-1 min-w-[200px] sm:flex-none sm:w-60">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10 shrink-0"
              aria-label="Semana anterior"
              onClick={() => setFechaBase((f) => sumarDiasISO(f, -7))}
            >
              <CaretLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <DatePicker value={fechaBase} onChange={setFechaBase} className="h-9 pointer-coarse:min-h-10 flex-1 justify-center text-xs" />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="h-9 w-9 pointer-coarse:h-10 pointer-coarse:w-10 shrink-0"
              aria-label="Semana siguiente"
              onClick={() => setFechaBase((f) => sumarDiasISO(f, 7))}
            >
              <CaretRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Ingeniero (selector solo para Admin) */}
          {isAdmin && ingenieros.length > 1 && (
            <div className="flex-1 min-w-[180px] sm:max-w-xs">
              <Select value={ingenieroSel} onValueChange={setIngenieroSel}>
                <SelectTrigger className="h-9 pointer-coarse:min-h-10 text-xs" aria-label="Ingeniero">
                  <SelectValue placeholder="Selecciona ingeniero" />
                </SelectTrigger>
                <SelectContent>
                  {ingenieros
                    .filter((ing) => ing?.nombre && String(ing.nombre).trim())
                    .map((ing) => (
                      <SelectItem key={ing.nombre} value={ing.nombre} className="text-xs">
                        {ing.nombre}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Acciones compactas: Sincronizar + Popover Opciones */}
          <div className="flex items-center gap-1.5 ml-auto">
            {!soloLectura && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={sincronizarDesdeBitacora}
                className="h-9 pointer-coarse:min-h-10 gap-1.5 text-xs font-medium"
              >
                <ArrowsClockwise weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sincronizar</span>
              </Button>
            )}

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 pointer-coarse:min-h-10 gap-1.5 text-xs"
                  aria-label="Opciones de agenda"
                >
                  <SlidersHorizontal weight="duotone" className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Opciones</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-3 space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Fuente de Bitácora</Label>
                  <Select value={fuente} onValueChange={setFuente} disabled={soloLectura}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="combinado" className="text-xs">Combinado (Anticipo + Desvíos)</SelectItem>
                      <SelectItem value="anticipo" className="text-xs">Solo Anticipo (Proyección)</SelectItem>
                      <SelectItem value="comprobacion" className="text-xs">Solo Comprobación (Real)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Separator />

                <div className="space-y-2.5">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs text-foreground">Ver toda la semana junta</span>
                    <Switch checked={vistaTodaSemana} onCheckedChange={setVistaTodaSemana} />
                  </label>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs text-foreground">Incluir domingo</span>
                    <Switch
                      checked={incluirDomingo}
                      onCheckedChange={setIncluirDomingo}
                      disabled={soloLectura}
                    />
                  </label>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Tira KPI compacta de 1 línea */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-[11px] font-medium tabular-nums">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400" title="Completas">
              <CheckCircle weight="fill" className="h-3.5 w-3.5" aria-hidden="true" /> {stats.completos}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400" title="Incompletas">
              <WarningCircle weight="fill" className="h-3.5 w-3.5" aria-hidden="true" /> {stats.incompletos}
            </span>
            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400" title="No realizadas">
              <XCircle weight="fill" className="h-3.5 w-3.5" aria-hidden="true" /> {stats.noRealizados}
            </span>
            <span className="inline-flex items-center gap-1 text-muted-foreground" title="Pendientes (incluye admin sábado)">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {stats.pendientes}
            </span>
          </div>
          <TypographyMono className="text-xs font-semibold text-foreground">
            {stats.programadas + stats.adicionales} visitas · {stats.kmTotal} km
          </TypographyMono>
        </div>
      </Card>

      {/* Selector de vista: Mi Agenda vs Agenda del Equipo */}
      <Tabs value={subVista} onValueChange={setSubVista} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="mi_agenda" className="gap-1.5 text-xs">
              <User weight="duotone" className="h-3.5 w-3.5" />
              Mi Agenda
            </TabsTrigger>
            <TabsTrigger value="equipo" className="gap-1.5 text-xs">
              <UsersThree weight="duotone" className="h-3.5 w-3.5" />
              Agenda del Equipo
              <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[11px] tabular-nums">
                {agendasNube.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {subVista === 'equipo' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'incompleto', label: 'Incompletos' },
                { id: 'no_realizado', label: 'No realizados' },
                { id: 'pendiente', label: 'Pendientes' },
                { id: 'completo', label: 'Completos' },
              ].map((f) => (
                <Button
                  key={f.id}
                  type="button"
                  size="xs"
                  variant={filtroStatusEquipo === f.id ? 'default' : 'outline'}
                  onClick={() => setFiltroStatusEquipo(f.id)}
                  className="h-7 text-[11px]"
                >
                  {f.label}
                </Button>
              ))}
              <Select value={filtroActividadEquipo} onValueChange={setFiltroActividadEquipo}>
                <SelectTrigger className="h-7 w-44 text-[11px]">
                  <SelectValue placeholder="Actividad" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">Todas las actividades</SelectItem>
                  {ACTIVIDADES_PROGRAMADAS.map((act) => (
                    <SelectItem key={act} value={act} className="text-xs">
                      {act}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <TabsContent value="mi_agenda" className="space-y-4 mt-0">
          {/* Tira selectora de días (cuando no está en vista completa) */}
          {!vistaTodaSemana && (
            <div className={cn('grid grid-cols-3 gap-1.5', incluirDomingo ? 'sm:grid-cols-7' : 'sm:grid-cols-6')}>
              {diasVisibles.map((d, idx) => {
                const totalDia = (d.programadas?.length || 0) + (d.adicionales?.length || 0);
                const active = diaActivoIdx === idx;
                return (
                  <Button
                    key={d.fecha}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => setDiaActivoIdx(idx)}
                    className={cn(
                      'h-auto py-2 px-2.5 flex-col items-start gap-0.5 rounded-xl',
                      !active && 'bg-card/60 hover:bg-accent/60'
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold">{d.corto}</span>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                          active
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : totalDia > 0
                              ? 'bg-primary/12 text-primary'
                              : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {totalDia}
                      </span>
                    </div>
                    <span
                      className={cn(
                        'text-[11px] tabular-nums',
                        active ? 'text-primary-foreground/85' : 'text-muted-foreground'
                      )}
                    >
                      {formatearFechaCorta(d.fecha)}
                    </span>
                  </Button>
                );
              })}
            </div>
          )}

          {/* Contenido de los días */}
          <div className="space-y-4">
            {vistaTodaSemana
              ? diasVisibles.map((d, idx) => renderBloqueDia(d, idx))
              : diasVisibles[diaActivoIdx]
                ? renderBloqueDia(diasVisibles[diaActivoIdx], diaActivoIdx)
                : null}
          </div>
        </TabsContent>

        <TabsContent value="equipo" className="space-y-4 mt-0">
          {cargandoNube ? (
            <Card className="p-8 text-center">
              <TypographyMuted className="text-xs">Cargando agendas de la Semana {semanaInfo.semana}...</TypographyMuted>
            </Card>
          ) : agendasNube.length === 0 ? (
            <Card className="p-8 text-center space-y-2">
              <UsersThree weight="duotone" className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <TypographySmall>Sin agendas guardadas en la Semana {semanaInfo.semana}</TypographySmall>
              <TypographyMuted className="text-xs max-w-md mx-auto">
                Conforme cada ingeniero sincronice o guarde su agenda semanal, aparecerá aquí automáticamente para coordinación y seguimiento en tiempo real.
              </TypographyMuted>
            </Card>
          ) : (
            <div className="space-y-3">
              {agendasNube.map((ag) => {
                const acts = Array.isArray(ag.actividades) && ag.actividades.length > 0
                  ? ag.actividades.filter((a) => a.seccion !== 'admin_sabado')
                  : (ag.dias || []).flatMap((d) => [
                      ...(d.programadas || []).map((p) => ({ ...p, fecha: d.fecha, seccion: 'programada' })),
                      ...(d.adicionales || []).map((p) => ({ ...p, fecha: d.fecha, seccion: 'adicional' })),
                    ]);
                const filtradas = acts.filter((a) => {
                  const okStatus =
                    filtroStatusEquipo === 'todos' || (a.status || 'pendiente') === filtroStatusEquipo;
                  if (!okStatus) return false;
                  if (filtroActividadEquipo === 'todas') return true;
                  return normalizarActividadesItem(a).includes(filtroActividadEquipo);
                });
                const totalComp = Number(ag.total_completas || 0);
                const totalInc = Number(ag.total_incompletas || 0);
                const totalNo = Number(ag.total_no_realizadas || 0);
                const totalPend = Number(ag.total_pendientes || 0);
                const totalTodas = totalComp + totalInc + totalNo + totalPend;
                const totalEval = totalComp + totalInc + totalNo;
                const pct = totalEval > 0 ? Math.round((totalComp / totalEval) * 100) : 0;
                const pctAvance = totalTodas > 0 ? Math.round((totalComp / totalTodas) * 100) : 0;

                return (
                  <Card key={ag.id} className="overflow-hidden border-border/80">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/35 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{ag.ingeniero}</span>
                          <Badge variant="outline" className="text-[11px]">{ag.region_soporte}</Badge>
                          <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                            {ag.total_visitas || acts.length} visitas · {ag.total_km || 0} km
                          </Badge>
                          {esSemanaPasada && ag.edicion_habilitada && (
                            <Badge
                              variant="outline"
                              className="text-[11px] gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            >
                              <LockSimpleOpen weight="duotone" className="h-3 w-3" aria-hidden="true" />
                              Edición abierta
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">✅ {totalComp}</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium">⚠️ {totalInc}</span>
                          <span className="text-rose-700 dark:text-rose-400 font-medium">❌ {totalNo}</span>
                          <span className="text-muted-foreground">⏳ {totalPend}</span>
                          {totalEval > 0 && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5">
                              Cumplimiento {pct}%
                            </Badge>
                          )}
                        </div>
                        {totalTodas > 0 && (
                          <div className="mt-2 flex items-center gap-2 max-w-xs">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${pctAvance}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                              {totalComp}/{totalTodas}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isAdmin && esSemanaPasada && (
                          <Button
                            type="button"
                            variant={ag.edicion_habilitada ? 'secondary' : 'outline'}
                            size="xs"
                            disabled={cambiandoPermisoId === ag.id}
                            className={cn(
                              'h-7 text-[11px] gap-1',
                              ag.edicion_habilitada &&
                                'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                            )}
                            onClick={() => handleTogglePermisoEdicion(ag, !ag.edicion_habilitada)}
                          >
                            {ag.edicion_habilitada ? (
                              <>
                                <LockSimple className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Cerrar edición</span>
                              </>
                            ) : (
                              <>
                                <LockSimpleOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Permitir edición</span>
                              </>
                            )}
                          </Button>
                        )}
                        {isAdmin && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              setIngenieroSel(ag.ingeniero);
                              setSubVista('mi_agenda');
                            }}
                          >
                            {esSemanaPasada && !ag.edicion_habilitada ? 'Ver agenda' : 'Ver / Editar'}
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="p-3 sm:p-4">
                      {filtradas.length === 0 ? (
                        <TypographyMuted className="text-xs">
                          Sin actividades con el filtro seleccionado.
                        </TypographyMuted>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          {filtradas.map((act, i) => {
                            const stOpt = STATUS_OPTIONS.find((s) => s.value === (act.status || 'pendiente')) || STATUS_OPTIONS[0];
                            const StIcon = stOpt.icon;
                            const listaActs = normalizarActividadesItem(act);
                            return (
                              <div
                                key={act.id || `${ag.id}-${i}`}
                                className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-card/50 p-2.5"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] font-mono text-muted-foreground">
                                      {formatearFechaCorta(act.fecha)}
                                    </span>
                                    <span className="text-xs font-semibold text-foreground truncate">
                                      {act.tienda}
                                    </span>
                                    {act.eco && act.eco !== '-' && act.eco !== 'N/A' && (
                                      <Badge variant="secondary" className="text-[11px] font-mono px-1 py-0 h-4">
                                        {act.eco}
                                      </Badge>
                                    )}
                                    {act.seccion === 'adicional' && (
                                      <Badge variant="outline" className="text-[11px] px-1 py-0 h-4 border-primary/40 text-primary">
                                        Desvío
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                    {listaActs.map((nombreAct) => (
                                      <Badge
                                        key={nombreAct}
                                        variant="outline"
                                        className={cn(
                                          'h-4 px-1.5 py-0 text-[10px] font-medium',
                                          getActividadTone(nombreAct)
                                        )}
                                      >
                                        {nombreAct}
                                      </Badge>
                                    ))}
                                  </div>
                                  {act.detalle && (
                                    <div className="mt-1 text-[11px] text-muted-foreground line-clamp-2">
                                      {act.detalle}
                                    </div>
                                  )}
                                  {act.comentarios && (
                                    <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                                      💬 {act.comentarios}
                                    </div>
                                  )}
                                </div>
                                <Badge variant="outline" className={cn('shrink-0 gap-1 text-[11px] h-5', stOpt.tone)}>
                                  <StIcon weight="fill" className="h-3 w-3" />
                                  {stOpt.short}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialogo para agregar tienda / punto libre */}
      <Dialog open={addModal.open} onOpenChange={(open) => setAddModal((m) => ({ ...m, open }))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkle weight="duotone" className="h-4 w-4 text-primary" />
              {addModal.seccion === 'adicionales' ? 'Agregar adicional / desvío' : 'Agregar parada a la agenda'}
            </DialogTitle>
            <DialogDescription>
              Busca una tienda del catálogo o escribe un punto libre (ej. CEDIS TUXTLA, AGENCIA MERIDA).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {/* Buscador rápido en catálogo */}
            <div className="space-y-1.5">
              <Label className="text-xs">Buscar en catálogo de tiendas</Label>
              <div className="relative">
                <MagnifyingGlass className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  placeholder="Escribe nombre o ECO (ej. 609, Jose Teran)..."
                  className="pl-8 text-base sm:text-sm"
                />
              </div>
              {tiendasFiltradas.length > 0 && (
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-popover p-1 space-y-0.5">
                  {tiendasFiltradas.map((t) => (
                    <button
                      key={`${t.eco}-${t.nombre}`}
                      type="button"
                      onClick={() => {
                        setAddForm((f) => ({
                          ...f,
                          tienda: t.nombre,
                          eco: t.eco && String(t.eco) !== '0' ? String(t.eco) : '-',
                          regionOpe: normalizarNombreRegion(t.region, regionSoporte),
                        }));
                        setAddQuery('');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Storefront className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        <span className="truncate font-medium">{t.nombre}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground font-mono">
                        {t.eco && String(t.eco) !== '0' ? `ECO ${t.eco}` : 'BASE'} · {t.region || regionSoporte}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-8 space-y-1.5">
                <Label className="text-xs">Tienda / Punto</Label>
                <Input
                  type="text"
                  value={addForm.tienda}
                  onChange={(e) => setAddForm((f) => ({ ...f, tienda: e.target.value }))}
                  placeholder="Ej. POTINASPAK o CEDIS TUXTLA"
                  className="text-base sm:text-sm"
                />
              </div>
              <div className="sm:col-span-4 space-y-1.5">
                <Label className="text-xs">ECO</Label>
                <Input
                  type="text"
                  value={addForm.eco}
                  onChange={(e) => setAddForm((f) => ({ ...f, eco: e.target.value }))}
                  placeholder="-"
                  className="text-base sm:text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-8 space-y-1.5">
                <Label className="text-xs">Región Operativa</Label>
                <Input
                  type="text"
                  value={addForm.regionOpe}
                  onChange={(e) => setAddForm((f) => ({ ...f, regionOpe: e.target.value }))}
                  placeholder={regionSoporte}
                  className="text-base sm:text-sm"
                />
              </div>
              <div className="sm:col-span-4 space-y-1.5">
                <Label className="text-xs">KM</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={addForm.km}
                  onChange={(e) => setAddForm((f) => ({ ...f, km: e.target.value }))}
                  placeholder="0"
                  className="text-base sm:text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Actividades (puedes elegir varias)</Label>
              <ActivityMultiSelect
                value={addForm.actividades}
                onChange={(lista) => setAddForm((f) => ({ ...f, actividades: lista }))}
                placeholder="Selecciona una o más actividades..."
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Detalle</Label>
              <Input
                type="text"
                value={addForm.detalle}
                onChange={(e) => setAddForm((f) => ({ ...f, detalle: e.target.value }))}
                placeholder="Ej. Atención de incidencia caja gerente, recolección de equipos..."
                className="text-base sm:text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddModal((m) => ({ ...m, open: false }))}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={confirmarAgregarItem}>
              Agregar a la agenda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

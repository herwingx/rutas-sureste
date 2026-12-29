/**
 * @fileoverview Módulo Constructor de Rutas y Control Semanal (`RouteBuilderTab.jsx`).
 *
 * Diseño de 3 zonas sin doble scroll (Single-Viewport Flex Layout):
 * 1. ZONA SUPERIOR FIJA (`shrink-0`):
 *    - Selector de modo (1. Comprobación | 2. Anticipo) + selector de fecha compacto integrado.
 *    - Tira interactiva de días de la semana.
 *    - Buscador predictivo + barra compacta de herramientas (Salida/Regreso base, Optimizar, Invertir, Copiar, Limpiar).
 * 2. ZONA CENTRAL CON SCROLL ÚNICO (`flex-1 min-h-0 overflow-y-auto`):
 *    - Lista de sucursales del recorrido con soporte Drag & Drop. Es el único elemento que hace scroll.
 * 3. DOCK INFERIOR FIJO (`shrink-0`):
 *    - Cinta unificada de 4 métricas (Distancia, Combustible, Tiempo, Litros).
 *    - Acciones primarias de guardado diario y generación de Bitácora Oficial Neto (.xlsx).
 */

import { useState, useEffect, useMemo } from 'react';
import {
  MagnifyingGlass,
  CopySimple,
  FloppyDiskBack,
  ArrowUUpLeft,
  ArrowsDownUp,
  Trash,
  DotsSixVertical,
  Path,
  GasPump,
  Receipt,
  ClipboardText,
  ShareNetwork,
  CaretUp,
  CaretDown,
  Crosshair,
  Warehouse,
  FlagCheckered,
  CompassTool,
  MapPinLine,
  FileXls,
  CheckCircle,
  ArrowRight,
  Lightning,
  NavigationArrow,
  SlidersHorizontal,
  DotsThree,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Kbd } from '@/components/ui/kbd';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ActionTooltip } from '@/components/ui/tooltip';
import {
  TypographySmall,
  TypographyMuted,
  TypographyMono,
} from '@/components/ui/typography';
import {
  cn,
  norm,
  expandirConsulta,
  pareceUbicacion,
  haversineM,
  clasificarZona,
  pesos,
  duracion,
  hoy,
  obtenerCicloOperativoNeto,
  calcularSemanaISO,
} from '@/lib/utils';

export function RouteBuilderTab({
  searchInputRef,
  tiendas,
  porNombre,
  baseTienda,
  ruta,
  tramos,
  calculando,
  totales,
  filasExcel,
  onMutateRuta,
  onUndo,
  canUndo,
  onAddStore,
  onAddBatchStores,
  onAddDetour,
  onOptimize,
  onCopyExcel,
  onCopyWhatsApp,
  onSaveDay,
  onNewRoute,
  onJumpToAudit,
  onOpenBitacora,
  historial = [],
  ingenieroActivo = '',
  modoOperativo = 'comprobacion',
  onSetModoOperativo,
  onSaveAndNext,
  onSelectDay,
  onCopyAnticipo,
  onCloneWeekAnticipo,
  onHoverLeg,
}) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [dragIdx, setDragIdx] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  const [varianteComprobacion, setVarianteComprobacion] = useState(() => {
    try {
      return localStorage.getItem('neto_variante_comprobacion') || 'lun_dom';
    } catch {
      return 'lun_dom';
    }
  });

  const [varianteAnticipo, setVarianteAnticipo] = useState(() => {
    try {
      return localStorage.getItem('neto_variante_anticipo') || 'ciclo_neto';
    } catch {
      return 'ciclo_neto';
    }
  });

  // "Lunes actual (olvido)" es una excepción puntual de una semana, nunca debe quedar pegada en localStorage
  const [incluirLunesOlvido, setIncluirLunesOlvido] = useState(() => {
    try {
      localStorage.removeItem('neto_incluir_lunes_olvido');
    } catch {}
    return false;
  });

  const [fechaSemanaBase, setFechaSemanaBase] = useState(
    () => ruta.fecha || hoy()
  );

  const varianteActiva =
    modoOperativo === 'comprobacion' ? varianteComprobacion : varianteAnticipo;

  const cicloInfo = useMemo(() => {
    return obtenerCicloOperativoNeto(fechaSemanaBase, {
      modo: modoOperativo,
      variante: varianteActiva,
      incluirLunesOlvido,
    });
  }, [fechaSemanaBase, modoOperativo, varianteActiva, incluirLunesOlvido]);

  useEffect(() => {
    if (!ruta.fecha) return;
    // Si estamos en Lun (+1) de Anticipo, no mover fechaSemanaBase (evita saltar +1 semana)
    if (modoOperativo === 'anticipo' && ruta.fecha === cicloInfo.fechaProximoLunes) return;
    const dentroDeCiclo = cicloInfo.dias.some((d) => d.fecha === ruta.fecha);
    if (!dentroDeCiclo) {
      setIncluirLunesOlvido(false);
      setFechaSemanaBase(ruta.fecha);
    }
  }, [ruta.fecha, modoOperativo, cicloInfo.dias, cicloInfo.fechaProximoLunes]);

  const semanaInfo = useMemo(() => {
    // Para Dom–Sáb o Sáb–Vie, usar el lunes contenido en el rango para la semana ISO
    const diaLunesEnCiclo = cicloInfo.dias.find((d) => d.esLunesActual)?.fecha;
    return calcularSemanaISO(diaLunesEnCiclo || cicloInfo.fechaLunesActual || fechaSemanaBase);
  }, [cicloInfo.dias, cicloInfo.fechaLunesActual, fechaSemanaBase]);
  const diasSemana = cicloInfo.dias;

  const handleCambiarVarianteComprobacion = (nueva) => {
    setVarianteComprobacion(nueva);
    try {
      localStorage.setItem('neto_variante_comprobacion', nueva);
    } catch {}
  };

  const handleCambiarVarianteAnticipo = (nueva) => {
    setVarianteAnticipo(nueva);
    // Al elegir Mar–Lun (ciclo_neto), garantizar inicio limpio en Martes sin arrastrar el Lunes previo
    const nextOlvido = nueva === 'ciclo_neto' ? false : incluirLunesOlvido;
    if (nueva === 'ciclo_neto' && incluirLunesOlvido) {
      setIncluirLunesOlvido(false);
    }
    try {
      localStorage.setItem('neto_variante_anticipo', nueva);
    } catch {}
    const nuevoCiclo = obtenerCicloOperativoNeto(cicloInfo.fechaLunesActual || fechaSemanaBase, {
      modo: 'anticipo',
      variante: nueva,
      incluirLunesOlvido: nextOlvido,
    });
    if (!nuevoCiclo.dias.some((d) => d.fecha === ruta.fecha) && nuevoCiclo.dias[0]?.fecha) {
      onSelectDay?.(nuevoCiclo.dias[0].fecha);
    }
  };

  const handleToggleLunesOlvido = () => {
    const next = !incluirLunesOlvido;
    setIncluirLunesOlvido(next);
    const nuevoCiclo = obtenerCicloOperativoNeto(cicloInfo.fechaLunesActual || fechaSemanaBase, {
      modo: 'anticipo',
      variante: varianteAnticipo,
      incluirLunesOlvido: next,
    });
    if (!nuevoCiclo.dias.some((d) => d.fecha === ruta.fecha) && nuevoCiclo.dias[0]?.fecha) {
      onSelectDay?.(nuevoCiclo.dias[0].fecha);
    }
  };

  const mapaDiasHistorial = useMemo(() => {
    const mapa = {};
    (historial || []).forEach((h) => {
      if (!h.fecha) return;
      const coincideIng = !h.ingeniero || !ingenieroActivo || h.ingeniero === ingenieroActivo;
      if (!coincideIng) return;
      const tipoRuta = h.tipo || 'comprobacion';
      if (tipoRuta === modoOperativo) {
        mapa[h.fecha] = h;
      }
    });
    return mapa;
  }, [historial, ingenieroActivo, modoOperativo]);

  const mapaAnticipos = useMemo(() => {
    const mapa = {};
    (historial || []).forEach((h) => {
      if (!h.fecha) return;
      const coincideIng = !h.ingeniero || !ingenieroActivo || h.ingeniero === ingenieroActivo;
      if (!coincideIng) return;
      if (h.tipo === 'anticipo') {
        mapa[h.fecha] = h;
      }
    });
    return mapa;
  }, [historial, ingenieroActivo]);

  const nombreDiaCorto = useMemo(() => {
    const d = new Date(ruta.fecha + 'T12:00:00');
    const nombres = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const esProx = ruta.fecha === cicloInfo.fechaProximoLunes;
    if (esProx) return 'Lun+1';
    return nombres[d.getDay()] || 'Día';
  }, [ruta.fecha, cicloInfo.fechaProximoLunes]);

  const diaMesActual = useMemo(() => {
    if (!ruta.fecha) return '';
    const parts = ruta.fecha.split('-');
    return parts[2] || '';
  }, [ruta.fecha]);

  const siguienteDiaInfo = useMemo(() => {
    if (modoOperativo === 'anticipo' && varianteAnticipo === 'ciclo_neto') {
      const idx = cicloInfo.dias.findIndex((d) => d.fecha === ruta.fecha);
      if (idx >= 0 && idx < cicloInfo.dias.length - 1) {
        const sig = cicloInfo.dias[idx + 1];
        return {
          iso: sig.fecha,
          label: `${sig.diaNombre} ${sig.diaMes}`,
          nombre: sig.esProximoLunes ? 'Lun+1' : sig.diaNombre,
          esUltimo: false,
        };
      } else if (idx === cicloInfo.dias.length - 1) {
        return {
          iso: null,
          label: 'Anticipo completo',
          nombre: 'Bitácora',
          esUltimo: true,
        };
      }
    }

    const d = new Date(ruta.fecha + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    const nombres = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const diaNum = String(d.getDate()).padStart(2, '0');
    return {
      iso: `${y}-${m}-${diaNum}`,
      label: `${nombres[d.getDay()]} ${diaNum}`,
      nombre: nombres[d.getDay()],
      esUltimo: false,
    };
  }, [ruta.fecha, modoOperativo, varianteAnticipo, cicloInfo]);

  const estaGuardado = useMemo(() => {
    if (ruta.id) return true;
    const h = mapaDiasHistorial[ruta.fecha];
    return Boolean(
      h &&
      (h.paradas || []).length === (ruta.paradas || []).length &&
      Number(h.totalKm) === Number(totales.km)
    );
  }, [ruta.id, mapaDiasHistorial, ruta.fecha, ruta.paradas, totales.km]);

  const diasListosSemana = useMemo(() => {
    return cicloInfo.dias.filter(
      (d) => mapaDiasHistorial[d.fecha] || (ruta.fecha === d.fecha && ruta.paradas.length > 0)
    );
  }, [cicloInfo.dias, mapaDiasHistorial, ruta.fecha, ruta.paradas.length]);

  const kmAcumuladoSemana = useMemo(() => {
    let sum = 0;
    cicloInfo.dias.forEach((d) => {
      if (ruta.fecha === d.fecha && totales.km > 0) {
        sum += totales.km;
      } else if (mapaDiasHistorial[d.fecha]) {
        sum += Number(mapaDiasHistorial[d.fecha].totalKm) || 0;
      }
    });
    return Math.round(sum);
  }, [cicloInfo.dias, ruta.fecha, totales.km, mapaDiasHistorial]);

  const anticipoDisponibleParaImportar = useMemo(() => {
    if (modoOperativo !== 'comprobacion') return null;
    const ant = mapaAnticipos[ruta.fecha];
    if (ant && (ant.paradas || []).length > 0 && ruta.paradas.length === 0) {
      return ant;
    }
    return null;
  }, [modoOperativo, mapaAnticipos, ruta.fecha, ruta.paradas.length]);

  const ultimoPunto = useMemo(() => {
    return ruta.paradas.at(-1) || baseTienda || tiendas[0] || null;
  }, [ruta.paradas, baseTienda, tiendas]);

  const enRutaSet = useMemo(() => new Set(ruta.paradas.map((p) => p.nombre)), [ruta.paradas]);

  const buscarTiendas = (q) => {
    const rawTrim = q.trim();
    const nq = expandirConsulta(rawTrim);
    if (!nq) return [];
    const tokens = nq.split(' ').filter(Boolean);
    const requeridos = rawTrim.split(/\s+/).length;
    const out = [];

    for (const t of tiendas) {
      // Las bases/resguardos no se agregan como paradas intermedias de ruta
      if (t.nombre?.toUpperCase().includes('RESGUARDO')) continue;

      const fullSearch = norm(
        `${t.nombre} ${t.eco || ''} ${t.ceco || ''} ${t.zona || ''} ${t.estado || ''} ${t.ingeniero || ''}`
      );
      const palabras = fullSearch.split(' ');
      let score = 0;
      let coincidencias = 0;

      if (t.eco && (t.eco === rawTrim || t.eco.startsWith(rawTrim))) score += 12;
      if (t.ceco && (t.ceco === rawTrim || t.ceco.startsWith(rawTrim))) score += 10;

      for (const tk of tokens) {
        if (palabras.some((w) => w.startsWith(tk))) {
          score += 3;
          coincidencias++;
        } else if (fullSearch.includes(tk)) {
          score += 1;
          coincidencias++;
        }
      }
      if (coincidencias < Math.min(requeridos, tokens.length) && score < 8) continue;
      if (norm(t.nombre).startsWith(nq)) score += 5;
      if (enRutaSet.has(t.nombre)) score -= 2;
      const distKm = ultimoPunto ? haversineM(ultimoPunto, t) / 1000 : 0;
      out.push({ t, score, enRuta: enRutaSet.has(t.nombre), distKm, zona: clasificarZona(t) });
    }
    return out.sort((a, b) => b.score - a.score || a.distKm - b.distKm).slice(0, 8);
  };

  const extraerLote = (texto) => {
    if (pareceUbicacion(texto)) return null;
    const partes = String(texto || '')
      .split(/[\n,;→>]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (partes.length < 2) return null;
    const encontradas = [];
    for (const p of partes) {
      const res = buscarTiendas(p);
      if (res.length && res[0].t.nombre !== baseTienda?.nombre) {
        encontradas.push(res[0].t);
      }
    }
    return encontradas.length >= 2 ? encontradas : null;
  };

  const resultados = useMemo(() => {
    if (!query.trim()) return [];
    const lote = extraerLote(query);
    if (lote) {
      return [
        {
          tipo: 'lote',
          label: `Agregar ${lote.length} tiendas en orden`,
          sub: lote.map((x) => x.nombre).join(' → '),
          tiendas: lote,
        },
      ];
    }
    if (pareceUbicacion(query)) {
      return [
        {
          tipo: 'desvio',
          label: 'Agregar desvío temporal con esta coordenada o enlace',
          texto: query,
        },
      ];
    }
    return buscarTiendas(query).map((r) => ({ tipo: 'tienda', ...r }));
  }, [query, tiendas, ultimoPunto, enRutaSet]);

  const seleccionarResultado = (item) => {
    if (!item) return;
    setQuery('');
    setDropdownOpen(false);
    setActiveIdx(0);
    if (item.tipo === 'lote') {
      onAddBatchStores(item.tiendas);
    } else if (item.tipo === 'desvio') {
      onAddDetour(item.texto);
    } else if (item.tipo === 'tienda') {
      onAddStore(item.t);
    }
  };

  const batchPreview = useMemo(() => {
    const lineas = batchText
      .split(/[\n,;→>]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return lineas.map((linea) => {
      const match = buscarTiendas(linea)[0];
      return { linea, tienda: match?.t || null };
    });
  }, [batchText, tiendas]);

  const offsetBase = ruta.baseInicio && baseTienda ? 1 : 0;

  // Enlace nativo gratuito ($0 API) para abrir toda la ruta en la app de Google Maps
  const googleMapsNavUrl = useMemo(() => {
    const pts = [];
    if (ruta.baseInicio && baseTienda?.lat != null) {
      pts.push(`${baseTienda.lat},${baseTienda.lng}`);
    }
    ruta.paradas.forEach((p) => {
      if (p.lat != null && p.lng != null) pts.push(`${p.lat},${p.lng}`);
    });
    if (ruta.baseFin && baseTienda?.lat != null && ruta.paradas.length > 0) {
      pts.push(`${baseTienda.lat},${baseTienda.lng}`);
    }
    if (pts.length < 2) return null;
    const origin = pts[0];
    const destination = pts[pts.length - 1];
    const waypoints = pts.slice(1, -1).slice(0, 9); // Límite de URL nativa de Maps
    const params = new URLSearchParams({
      api: '1',
      origin,
      destination,
      travelmode: 'driving',
    });
    if (waypoints.length) params.set('waypoints', waypoints.join('|'));
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [ruta.baseInicio, ruta.baseFin, ruta.paradas, baseTienda]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 min-w-0 overflow-y-auto overscroll-contain lg:justify-between lg:overflow-visible">
      {/* ================= 1. ZONA SUPERIOR FIJA: SEMANA + BUSCADOR + HERRAMIENTAS ================= */}
      <div className="shrink-0 space-y-2 min-w-0">
        {/* Tarjeta compacta de Control Semanal */}
        <Card className="p-2.5 space-y-2 min-w-0">
          {/* Fila 1: Selector Comprobación / Anticipo + Calendario integrado */}
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="grid grid-cols-2 gap-0.5 flex-1 p-0.5 rounded-lg bg-muted border border-border/60 min-w-0">
              <Button
                type="button"
                size="xs"
                variant={modoOperativo === 'comprobacion' ? 'default' : 'ghost'}
                onClick={() => onSetModoOperativo?.('comprobacion')}
                className="h-8 pointer-coarse:min-h-9 px-1.5 sm:px-2 text-[11px] sm:text-xs min-w-0"
              >
                <GasPump weight="duotone" className="h-3.5 w-3.5 shrink-0 hidden min-[360px]:block" />
                <span className="truncate">
                  <span className="hidden xl:inline">1. </span>
                  <span className="min-[390px]:hidden">Comprob.</span>
                  <span className="hidden min-[390px]:inline">Comprobación</span>
                </span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant={modoOperativo === 'anticipo' ? 'default' : 'ghost'}
                onClick={() => onSetModoOperativo?.('anticipo')}
                className={cn(
                  'h-8 pointer-coarse:min-h-9 px-1.5 sm:px-2 text-[11px] sm:text-xs min-w-0',
                  modoOperativo === 'anticipo' && 'bg-amber-600 hover:bg-amber-600/90 text-white'
                )}
              >
                <Receipt weight="duotone" className="h-3.5 w-3.5 shrink-0 hidden min-[360px]:block" />
                <span className="truncate">
                  <span className="hidden xl:inline">2. </span>Anticipo
                </span>
              </Button>
            </div>

            <DatePicker
              value={ruta.fecha}
              className="h-9 pointer-coarse:h-9"
              onChange={(fecha) => {
                const d = new Date(fecha + 'T12:00:00');
                if (modoOperativo === 'comprobacion') {
                  if (d.getDay() === 0 && varianteComprobacion === 'lun_dom') {
                    handleCambiarVarianteComprobacion('dom_sab');
                  }
                  setFechaSemanaBase(fecha);
                  onSelectDay?.(fecha);
                  return;
                }

                if (modoOperativo === 'anticipo' && varianteAnticipo === 'ciclo_neto') {
                  // Si eligió el Lun (+1) que cierra el ciclo actual, solo seleccionarlo sin cambiar de semana
                  if (fecha === cicloInfo.fechaProximoLunes) {
                    onSelectDay?.(fecha);
                    return;
                  }
                  // Al cambiar a otra semana, apagar "Lunes actual (olvido)" para no arrastrar el lunes anterior
                  if (incluirLunesOlvido) {
                    setIncluirLunesOlvido(false);
                  }
                  setFechaSemanaBase(fecha);
                  // Si eligió un Lunes en modo Mar–Lun, aterrizar en el Martes de esa nueva semana
                  if (d.getDay() === 1) {
                    const cicloNuevo = obtenerCicloOperativoNeto(fecha, {
                      modo: 'anticipo',
                      variante: 'ciclo_neto',
                      incluirLunesOlvido: false,
                    });
                    onSelectDay?.(cicloNuevo.dias[0]?.fecha || fecha);
                    return;
                  }
                }

                setFechaSemanaBase(fecha);
                onSelectDay?.(fecha);
              }}
            />

            {/* Popover compacto de ciclo semanal en móvil (ahorra una fila completa) */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Opciones de ciclo semanal"
                  title={`Semana ${semanaInfo.semana} · Configurar ciclo`}
                  className="sm:hidden h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <SlidersHorizontal weight="duotone" className="h-4 w-4" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Ciclo semanal</span>
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    Sem. {semanaInfo.semana}
                  </Badge>
                </div>
                {modoOperativo === 'comprobacion' ? (
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { id: 'lun_dom', label: 'Lun–Dom' },
                      { id: 'dom_sab', label: 'Dom–Sáb' },
                      { id: 'sab_sab', label: 'Sáb–Sáb' },
                    ].map((opt) => {
                      const activo =
                        varianteComprobacion === opt.id ||
                        (opt.id === 'sab_sab' && varianteComprobacion === 'sab_vie');
                      return (
                        <Button
                          key={opt.id}
                          type="button"
                          size="xs"
                          variant={activo ? 'default' : 'outline'}
                          onClick={() => handleCambiarVarianteComprobacion(opt.id)}
                          className="h-8 text-[11px]"
                        >
                          {opt.label}
                        </Button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1">
                      <Button
                        type="button"
                        size="xs"
                        variant={varianteAnticipo === 'ciclo_neto' ? 'default' : 'outline'}
                        onClick={() => handleCambiarVarianteAnticipo('ciclo_neto')}
                        className="h-8 text-[11px]"
                      >
                        Mar–Lun
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant={varianteAnticipo === 'semana_natural' ? 'default' : 'outline'}
                        onClick={() => handleCambiarVarianteAnticipo('semana_natural')}
                        className="h-8 text-[11px]"
                      >
                        Lun–Dom
                      </Button>
                    </div>
                    {varianteAnticipo === 'ciclo_neto' && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={handleToggleLunesOlvido}
                        className={cn(
                          'w-full h-8 text-[11px]',
                          incluirLunesOlvido &&
                            'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                        )}
                      >
                        {incluirLunesOlvido ? '✓ Incluir Lunes actual' : '+ Incluir Lunes actual'}
                      </Button>
                    )}
                  </div>
                )}
              </PopoverContent>
            </Popover>
          </div>

          {/* Opciones de periodo exclusivas de Anticipo (inline en sm+) */}
          {modoOperativo === 'anticipo' && (
            <div className="hidden sm:flex items-center justify-between gap-1.5 pt-1 border-t border-border/50 text-[11px]">
              <div className="inline-flex items-center gap-0.5 bg-muted p-0.5 rounded-md border border-border/60">
                <Button
                  type="button"
                  size="xs"
                  variant={varianteAnticipo === 'ciclo_neto' ? 'secondary' : 'ghost'}
                  aria-pressed={varianteAnticipo === 'ciclo_neto'}
                  onClick={() => handleCambiarVarianteAnticipo('ciclo_neto')}
                  className={cn(
                    'h-6 px-2 text-[11px]',
                    varianteAnticipo === 'ciclo_neto' &&
                      'bg-card text-foreground font-semibold shadow-2xs hover:bg-card'
                  )}
                >
                  Mar–Lun
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={varianteAnticipo === 'semana_natural' ? 'secondary' : 'ghost'}
                  aria-pressed={varianteAnticipo === 'semana_natural'}
                  onClick={() => handleCambiarVarianteAnticipo('semana_natural')}
                  className={cn(
                    'h-6 px-2 text-[11px]',
                    varianteAnticipo === 'semana_natural' &&
                      'bg-card text-foreground font-semibold shadow-2xs hover:bg-card'
                  )}
                >
                  Lun–Dom
                </Button>
              </div>

              {varianteAnticipo === 'ciclo_neto' && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-pressed={incluirLunesOlvido}
                  onClick={handleToggleLunesOlvido}
                  className={cn(
                    'h-6 px-2 text-[11px] shrink-0',
                    incluirLunesOlvido
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-500/20'
                      : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {incluirLunesOlvido ? '✓ Lunes actual' : '+ Lunes actual'}
                </Button>
              )}
            </div>
          )}

          {/* Selector de inicio de semana para Comprobación (inline en sm+) */}
          {modoOperativo === 'comprobacion' && (
            <div className="hidden sm:flex items-center justify-between gap-1.5 flex-wrap">
              <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted/70 p-0.5 border border-border/60">
                {[
                  { id: 'lun_dom', label: 'Lun–Dom' },
                  { id: 'dom_sab', label: 'Dom–Sáb' },
                  { id: 'sab_sab', label: 'Sáb–Sáb' },
                ].map((opt) => {
                  const activo =
                    varianteComprobacion === opt.id ||
                    (opt.id === 'sab_sab' && varianteComprobacion === 'sab_vie');
                  return (
                    <Button
                      key={opt.id}
                      type="button"
                      size="xs"
                      variant={activo ? 'secondary' : 'ghost'}
                      aria-pressed={activo}
                      onClick={() => handleCambiarVarianteComprobacion(opt.id)}
                      className={cn(
                        'h-6 px-2 text-[11px]',
                        activo && 'bg-card text-foreground font-semibold shadow-2xs hover:bg-card'
                      )}
                    >
                      {opt.label}
                    </Button>
                  );
                })}
              </div>
              <span className="text-[11px] text-muted-foreground font-mono">
                Sem. {semanaInfo.semana}
              </span>
            </div>
          )}

          {/* Tira interactiva de días */}
          <div
            className={cn(
              'grid gap-1',
              diasSemana.length >= 8
                ? 'grid-cols-8'
                : diasSemana.length === 7
                ? 'grid-cols-7'
                : 'grid-cols-6'
            )}
          >
            {diasSemana.map((d) => {
              const esActivo = ruta.fecha === d.fecha;
              const guardado = mapaDiasHistorial[d.fecha];
              return (
                <Button
                  key={d.fecha}
                  type="button"
                  variant="outline"
                  aria-pressed={esActivo}
                  onClick={() => onSelectDay?.(d.fecha, guardado || null)}
                  className={cn(
                    'h-auto flex-col items-center justify-center gap-0 py-1.5 px-0.5 rounded-lg text-center min-w-0',
                    esActivo
                      ? 'border-primary bg-primary/15 text-primary font-bold ring-1 ring-primary/40 hover:bg-primary/20 hover:text-primary'
                      : guardado
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                      : d.esProximoLunes
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                      : 'border-border bg-muted/35 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                  title={`${d.diaNombre} ${d.diaMes} · ${guardado ? `${guardado.totalKm} km guardados` : 'Sin guardar'}`}
                >
                  <span className="text-[11px] uppercase font-bold tracking-tight truncate max-w-full leading-none">
                    {d.esProximoLunes ? 'LUN+1' : d.diaNombre}
                  </span>
                  <span className="text-xs font-semibold tabular-nums leading-none mt-1">
                    {d.diaMes}
                  </span>
                  <span className="text-[11px] mt-0.5 leading-none font-mono truncate max-w-full">
                    {guardado ? `${Math.round(guardado.totalKm)}k` : esActivo ? '•' : '—'}
                  </span>
                </Button>
              );
            })}
          </div>
        </Card>

        {/* Banner compacto de importación rápida de Anticipo -> Comprobación (1 línea en móvil) */}
        {(() => {
          const diasClonables =
            modoOperativo === 'comprobacion'
              ? cicloInfo.dias
                  .map((d) => d.fecha)
                  .filter(
                    (f) =>
                      mapaAnticipos[f]?.paradas?.length > 0 && !mapaDiasHistorial[f]
                  )
              : [];
          if (!anticipoDisponibleParaImportar && diasClonables.length === 0) return null;
          return (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <Lightning weight="fill" className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                <span className="truncate font-medium">
                  {anticipoDisponibleParaImportar ? (
                    <>
                      <span className="sm:hidden">Anticipo ({anticipoDisponibleParaImportar.paradas.length} tdas)</span>
                      <span className="hidden sm:inline">
                        Anticipo ({anticipoDisponibleParaImportar.paradas.length} tiendas · {anticipoDisponibleParaImportar.totalKm} km)
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">
                        {diasClonables.length}d de Anticipo por pasar
                      </span>
                      <span className="hidden sm:inline">
                        {diasClonables.length} día{diasClonables.length === 1 ? '' : 's'} de Anticipo por pasar a Comprobación
                      </span>
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {anticipoDisponibleParaImportar && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="border-amber-500/40 bg-card hover:bg-amber-500/20 text-[11px] h-7 px-2"
                    onClick={() => onCopyAnticipo?.(ruta.fecha)}
                  >
                    Cargar
                  </Button>
                )}
                {diasClonables.length >= 2 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="default"
                    className="bg-amber-600 hover:bg-amber-700 text-white text-[11px] h-7 px-2.5 font-semibold"
                    onClick={() => onCloneWeekAnticipo?.(diasClonables)}
                  >
                    Clonar ({diasClonables.length}d)
                  </Button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Buscador Predictivo */}
        <div className="relative min-w-0">
          <div className="relative flex items-center min-w-0">
            <MagnifyingGlass
              weight="bold"
              className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
            />
            <Input
              ref={searchInputRef}
              size="default"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIdx(0);
                setDropdownOpen(true);
              }}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 160)}
              onPaste={(e) => {
                const txt = e.clipboardData?.getData('text') || '';
                const lote = extraerLote(txt);
                if (lote) {
                  e.preventDefault();
                  setQuery('');
                  setDropdownOpen(false);
                  onAddBatchStores(lote);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIdx((i) => (i + 1) % Math.max(resultados.length, 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIdx(
                    (i) => (i - 1 + Math.max(resultados.length, 1)) % Math.max(resultados.length, 1)
                  );
                } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  if (resultados[activeIdx]) seleccionarResultado(resultados[activeIdx]);
                } else if (e.key === 'Escape') {
                  setQuery('');
                  setDropdownOpen(false);
                } else if (e.key === 'Backspace' && !query && ruta.paradas.length > 0) {
                  onMutateRuta((r) => ({ ...r, paradas: r.paradas.slice(0, -1) }));
                }
              }}
              placeholder="Buscar tienda, ECO o coord…"
              className="pl-9 pr-20 rounded-xl bg-card text-base sm:text-sm"
            />
            <div className="absolute right-2 flex items-center gap-1">
              <ActionTooltip label="Pegar lista de tiendas desde Excel o texto">
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setBatchModalOpen(true)}
                >
                  <ClipboardText weight="duotone" className="h-3.5 w-3.5" />
                  Lote
                </Button>
              </ActionTooltip>
              <Kbd className="hidden sm:inline-flex">/</Kbd>
            </div>
          </div>

          {/* Dropdown de resultados */}
          {dropdownOpen && query.trim() && (
            <Card className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-auto border-border bg-popover p-1 shadow-xl">
              {resultados.length === 0 ? (
                <div className="px-3 py-3 text-center">
                  <TypographyMuted>
                    Sin coincidencias para <strong className="text-foreground">"{query}"</strong>.
                  </TypographyMuted>
                </div>
              ) : (
                resultados.map((r, i) => (
                  <div
                    key={i}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      seleccionarResultado(r);
                    }}
                    onMouseEnter={() => setActiveIdx(i)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs cursor-pointer transition-colors',
                      i === activeIdx ? 'bg-accent text-foreground' : 'hover:bg-accent/60'
                    )}
                  >
                    {r.tipo === 'lote' ? (
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <TypographySmall className="text-primary">{r.label}</TypographySmall>
                        <TypographyMuted className="truncate">{r.sub}</TypographyMuted>
                      </div>
                    ) : r.tipo === 'desvio' ? (
                      <TypographySmall className="flex items-center gap-1.5">
                        <MapPinLine weight="duotone" className="h-3.5 w-3.5 text-muted-foreground" />
                        {r.label}
                      </TypographySmall>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          {r.t.nombre.includes('CEDIS') && (
                            <Badge className="bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30 text-[11px] px-1 py-0 font-bold shrink-0">
                              CEDIS
                            </Badge>
                          )}
                          {(r.t.nombre.includes('CROSS') || r.t.nombre.includes('DOCK')) && (
                            <Badge className="bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30 text-[11px] px-1 py-0 font-bold shrink-0">
                              CROSS DOCK
                            </Badge>
                          )}
                          {r.t.nombre.includes('RESGUARDO') && (
                            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[11px] px-1 py-0 font-bold shrink-0">
                              BASE
                            </Badge>
                          )}
                          {r.t.eco && r.t.eco !== '0' && (
                            <Badge
                              variant="outline"
                              className="text-[11px] px-1 py-0 font-mono text-muted-foreground shrink-0"
                            >
                              {r.t.eco}
                            </Badge>
                          )}
                          <TypographySmall className="truncate font-medium">
                            {r.t.nombre}
                          </TypographySmall>
                          {r.enRuta && (
                            <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                              en ruta
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-muted-foreground hidden sm:inline">
                            {r.t.zona || r.zona.nombre}
                          </span>
                          <TypographyMono className="text-[11px] text-muted-foreground w-14 text-right tabular-nums">
                            {r.distKm < 1
                              ? `${Math.round(r.distKm * 1000)} m`
                              : `${Math.round(r.distKm)} km`}
                          </TypographyMono>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </Card>
          )}
        </div>

        {/* Barra compacta de Base (Salida/Regreso) + Herramientas de Ruta */}
        <div className="flex items-center justify-between gap-1.5 px-0.5 min-w-0">
          {baseTienda ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <ActionTooltip label={`Incluir salida desde ${baseTienda.nombre}`}>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => onMutateRuta((r) => ({ ...r, baseInicio: !r.baseInicio }))}
                  className={cn(
                    'h-8 sm:h-7 px-2.5 sm:px-2 text-xs sm:text-[11px] shrink-0',
                    ruta.baseInicio
                      ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
                      : 'border-border bg-card/60 text-muted-foreground line-through opacity-70'
                  )}
                >
                  <Warehouse weight="duotone" className="h-3.5 w-3.5 shrink-0" />
                  <span>Salida</span>
                </Button>
              </ActionTooltip>

              <ActionTooltip label={`Incluir regreso a ${baseTienda.nombre}`}>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => onMutateRuta((r) => ({ ...r, baseFin: !r.baseFin }))}
                  className={cn(
                    'h-8 sm:h-7 px-2.5 sm:px-2 text-xs sm:text-[11px] shrink-0',
                    ruta.baseFin
                      ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
                      : 'border-border bg-card/60 text-muted-foreground line-through opacity-70'
                  )}
                >
                  <FlagCheckered weight="duotone" className="h-3.5 w-3.5 shrink-0" />
                  <span>Regreso</span>
                </Button>
              </ActionTooltip>
            </div>
          ) : (
            <div />
          )}

          {/* Herramientas rápidas en móvil: Navegar + Menú Más con etiquetas claras */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0 ml-auto">
            {googleMapsNavUrl && (
              <Button
                asChild
                variant="outline"
                size="xs"
                className="h-8 px-2.5 gap-1 text-xs font-medium bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
              >
                <a href={googleMapsNavUrl} target="_blank" rel="noopener noreferrer" aria-label="Navegar en Google Maps">
                  <NavigationArrow weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Navegar</span>
                </a>
              </Button>
            )}

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-label="Más herramientas de ruta"
                  className="h-8 px-2.5 gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <DotsThree weight="bold" className="h-4 w-4" aria-hidden="true" />
                  <span>Más</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-1.5 space-y-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={ruta.paradas.length < 3}
                  onClick={onOptimize}
                  className="w-full justify-start gap-2.5 h-9 text-xs"
                >
                  <CompassTool weight="duotone" className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Optimizar orden</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={ruta.paradas.length < 2}
                  onClick={() =>
                    onMutateRuta((r) => ({
                      ...r,
                      paradas: [...r.paradas].reverse(),
                    }))
                  }
                  className="w-full justify-start gap-2.5 h-9 text-xs"
                >
                  <ArrowsDownUp weight="bold" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Invertir paradas</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!canUndo}
                  onClick={onUndo}
                  className="w-full justify-start gap-2.5 h-9 text-xs"
                >
                  <ArrowUUpLeft weight="bold" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Deshacer cambio</span>
                </Button>
                <Separator className="my-1" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={filasExcel.length === 0}
                  onClick={onCopyExcel}
                  className="w-full justify-start gap-2.5 h-9 text-xs"
                >
                  <CopySimple weight="duotone" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Copiar para Excel</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={filasExcel.length === 0}
                  onClick={onCopyWhatsApp}
                  className="w-full justify-start gap-2.5 h-9 text-xs"
                >
                  <ShareNetwork weight="duotone" className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Compartir resumen</span>
                </Button>
                {ruta.paradas.length > 0 && (
                  <>
                    <Separator className="my-1" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onNewRoute}
                      className="w-full justify-start gap-2.5 h-9 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash weight="duotone" className="h-4 w-4" aria-hidden="true" />
                      <span>Limpiar paradas del día</span>
                    </Button>
                  </>
                )}
              </PopoverContent>
            </Popover>
          </div>

          {/* Herramientas rápidas de ruta (desktop sm+) */}
          <div className="hidden sm:flex items-center gap-0.5 shrink-0 ml-auto">
            {googleMapsNavUrl && (
              <ActionTooltip label="Abrir navegación GPS completa en Google Maps ($0 costo)">
                <Button
                  asChild
                  variant="outline"
                  size="icon-xs"
                  className="bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 h-7 w-7"
                >
                  <a href={googleMapsNavUrl} target="_blank" rel="noopener noreferrer" aria-label="Navegar en Google Maps">
                    <NavigationArrow weight="fill" />
                  </a>
                </Button>
              </ActionTooltip>
            )}
            <ActionTooltip label="Optimizar orden (menor kilometraje)" shortcut="Alt+O">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={ruta.paradas.length < 3}
                onClick={onOptimize}
                className="bg-card h-7 w-7"
              >
                <CompassTool weight="duotone" />
              </Button>
            </ActionTooltip>
            <ActionTooltip label="Invertir orden de paradas">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={ruta.paradas.length < 2}
                onClick={() =>
                  onMutateRuta((r) => ({
                    ...r,
                    paradas: [...r.paradas].reverse(),
                  }))
                }
                className="bg-card h-7 w-7"
              >
                <ArrowsDownUp weight="bold" />
              </Button>
            </ActionTooltip>
            <ActionTooltip label="Deshacer último cambio" shortcut="Ctrl+Z">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={!canUndo}
                onClick={onUndo}
                className="bg-card h-7 w-7"
              >
                <ArrowUUpLeft weight="bold" />
              </Button>
            </ActionTooltip>
            <ActionTooltip label="Copiar tramos para pegar en celdas de Excel">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={filasExcel.length === 0}
                onClick={onCopyExcel}
                className="bg-card h-7 w-7"
              >
                <CopySimple weight="duotone" />
              </Button>
            </ActionTooltip>
            <ActionTooltip label="Copiar resumen con enlace a Google Maps">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={filasExcel.length === 0}
                onClick={onCopyWhatsApp}
                className="bg-card h-7 w-7"
              >
                <ShareNetwork weight="duotone" />
              </Button>
            </ActionTooltip>
            {ruta.paradas.length > 0 && (
              <ActionTooltip label="Limpiar paradas del día">
                <Button
                  variant="outline"
                  size="icon-xs"
                  onClick={onNewRoute}
                  aria-label="Limpiar paradas del día"
                  className="h-7 w-7 border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                >
                  <Trash weight="duotone" />
                </Button>
              </ActionTooltip>
            )}
          </div>
        </div>
      </div>

      {/* ================= 2. ZONA CENTRAL: LISTA DE PARADAS (SCROLL ÚNICO) ================= */}
      <div className="shrink-0 lg:shrink lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain space-y-1.5 pr-0.5 min-w-0">
        {/* Banner de pernocta heredada del día anterior (1 clic para quitar y volver a Resguardo) */}
        {!ruta.baseInicio && ruta.paradas[0]?.desdePernocta && (
          <Card className="px-2.5 py-2 border-indigo-500/35 bg-indigo-500/10 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <TypographySmall className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 truncate block">
                Salida desde {ruta.paradas[0].nombre}
              </TypographySmall>
              <TypographyMuted className="text-[11px] truncate block">
                Pernocta del día anterior · Resguardo apagado automáticamente
              </TypographyMuted>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() =>
                onMutateRuta((r) => ({
                  ...r,
                  baseInicio: true,
                  paradas: r.paradas.filter((_, idx) => !(idx === 0 && r.paradas[0]?.desdePernocta)),
                }))
              }
              className="shrink-0 h-7 px-2 text-[11px] border-indigo-500/40 hover:bg-indigo-500/15"
            >
              Quitar y salir de Resguardo
            </Button>
          </Card>
        )}

        {ruta.paradas.length === 0 ? (
          <Card className="h-full min-h-36 flex flex-col items-center justify-center border-dashed bg-card/40 px-4 py-6 text-center">
            <Path weight="duotone" className="mb-1.5 h-7 w-7 text-muted-foreground/50" />
            <TypographySmall className="text-muted-foreground font-medium">
              Sin sucursales en {nombreDiaCorto} {diaMesActual}
            </TypographySmall>
            <TypographyMuted className="mt-0.5 text-[11px] max-w-60">
              Busca por nombre o ECO arriba, o toca cualquier sucursal en el mapa.
            </TypographyMuted>
          </Card>
        ) : (
          ruta.paradas.map((p, k) => {
            const idxTramo = offsetBase + k - 1;
            const tramo = idxTramo >= 0 ? tramos[idxTramo] : null;
            const tiendaCat = porNombre.get(p.nombre);
            const zona = !p.temporal && tiendaCat ? clasificarZona(tiendaCat) : null;

            return (
              <Card
                key={`${p.nombre}-${k}`}
                draggable
                onMouseEnter={() => onHoverLeg?.(idxTramo >= 0 ? idxTramo : null)}
                onMouseLeave={() => onHoverLeg?.(null)}
                onDragStart={(e) => {
                  setDragIdx(k);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragIdx === null || dragIdx === k) return;
                  setDropTarget(k);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx === null || dragIdx === k) return;
                  onMutateRuta((r) => {
                    const arr = [...r.paradas];
                    const [item] = arr.splice(dragIdx, 1);
                    arr.splice(k, 0, item);
                    return { ...r, paradas: arr };
                  });
                  setDragIdx(null);
                  setDropTarget(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setDropTarget(null);
                }}
                className={cn(
                  'group relative flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 px-3 py-2.5 sm:px-2.5 sm:py-2 transition-all min-w-0',
                  dragIdx === k && 'opacity-40',
                  dropTarget === k
                    ? 'border-primary ring-1 ring-primary/30'
                    : 'hover:border-primary/40'
                )}
              >
                <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                  <DotsSixVertical
                    weight="bold"
                    className="hidden sm:block h-4 w-4 shrink-0 cursor-grab text-muted-foreground/45 group-hover:text-muted-foreground"
                  />
                  <span
                    className={cn(
                      'mt-0.5 sm:mt-0 flex h-6 w-6 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-xs sm:text-[11px] font-semibold tabular-nums',
                      p.desdePernocta
                        ? 'bg-indigo-600 text-white'
                        : p.temporal
                          ? 'bg-secondary text-secondary-foreground'
                          : 'bg-primary text-primary-foreground'
                    )}
                  >
                    {k + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <TypographySmall className="truncate font-semibold text-sm sm:text-xs leading-snug">
                        {p.nombre}
                      </TypographySmall>
                      {!p.temporal && tiendaCat?.verificada && (
                        <ActionTooltip label="Coordenada GPS verificada">
                          <CheckCircle
                            weight="fill"
                            className="h-3.5 w-3.5 text-emerald-500 shrink-0"
                          />
                        </ActionTooltip>
                      )}
                      {p.desdePernocta ? (
                        <Badge
                          variant="outline"
                          className="text-[11px] px-1.5 py-0 shrink-0 border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                        >
                          pernocta
                        </Badge>
                      ) : p.temporal ? (
                        <Badge variant="secondary" className="text-[11px] px-1.5 py-0 shrink-0">
                          desvío
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-[11px] text-muted-foreground min-w-0">
                      {p.desdePernocta && idxTramo < 0 && (
                        <span className="truncate">Punto de salida (pernocta)</span>
                      )}
                      {zona && <span className="truncate max-w-44 sm:max-w-28">{zona.nombre}</span>}
                      {zona && (tramo || (calculando && idxTramo >= 0)) && <span aria-hidden="true">·</span>}
                      {tramo ? (
                        <TypographyMono className="text-xs sm:text-[11px] text-muted-foreground tabular-nums shrink-0">
                          +{tramo.km} km ({duracion(tramo.segundos)})
                        </TypographyMono>
                      ) : calculando && idxTramo >= 0 ? (
                        <Skeleton className="h-3 w-20 rounded inline-block align-middle shrink-0" />
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-1 pl-8 sm:pl-0 pt-1 sm:pt-0 border-t border-border/40 sm:border-t-0 shrink-0 opacity-100 lg:opacity-75 lg:group-hover:opacity-100 transition-opacity">
                  <div>
                    {!p.temporal && tiendaCat && !tiendaCat.verificada && (
                      <ActionTooltip label="Verificar coordenada GPS en Catálogo">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="h-7 sm:h-6 px-2 sm:px-1.5 text-[11px] border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1"
                          onClick={() => onJumpToAudit(p.nombre)}
                        >
                          <Crosshair weight="duotone" className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                          <span>Verificar GPS</span>
                        </Button>
                      </ActionTooltip>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <ActionTooltip label="Subir">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Subir parada"
                        disabled={k === 0}
                        className="h-8 w-8 sm:h-6 sm:w-6"
                        onClick={() =>
                          onMutateRuta((r) => {
                            const arr = [...r.paradas];
                            [arr[k - 1], arr[k]] = [arr[k], arr[k - 1]];
                            return { ...r, paradas: arr };
                          })
                        }
                      >
                        <CaretUp weight="bold" className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </Button>
                    </ActionTooltip>
                    <ActionTooltip label="Bajar">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Bajar parada"
                        disabled={k === ruta.paradas.length - 1}
                        className="h-8 w-8 sm:h-6 sm:w-6"
                        onClick={() =>
                          onMutateRuta((r) => {
                            const arr = [...r.paradas];
                            [arr[k + 1], arr[k]] = [arr[k], arr[k + 1]];
                            return { ...r, paradas: arr };
                          })
                        }
                      >
                        <CaretDown weight="bold" className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </Button>
                    </ActionTooltip>
                    <ActionTooltip label="Quitar">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Quitar parada"
                        className="h-8 w-8 sm:h-6 sm:w-6 text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          onMutateRuta((r) => ({
                            ...r,
                            paradas: r.paradas.filter((_, idx) => idx !== k),
                          }))
                        }
                      >
                        <Trash className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </Button>
                    </ActionTooltip>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* ================= 3. DOCK INFERIOR FIJO: MÉTRICAS + GUARDADO + BITÁCORA ================= */}
      <Card className="relative overflow-hidden shrink-0 mb-1 p-2.5 space-y-2 min-w-0">
        {calculando && (
          <div
            aria-label="Calculando ruta"
            className="absolute inset-x-0 top-0 h-0.5 bg-primary/20 overflow-hidden"
          >
            <div className="h-full w-1/2 bg-primary animate-pulse rounded-full mx-auto" />
          </div>
        )}
        {/* Cinta unificada de 4 métricas */}
        <div className="grid grid-cols-4 divide-x divide-border rounded-lg border border-border/70 bg-muted/40 py-1.5 text-center">
          <div className="px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
              Distancia
            </span>
            {calculando && totales.km === 0 ? (
              <Skeleton className="h-4 w-12 mx-auto mt-0.5 rounded" />
            ) : (
              <span className={cn('text-xs font-bold tabular-nums transition-opacity', calculando && 'opacity-50')}>
                {totales.km} km
              </span>
            )}
          </div>
          <div className="px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
              Gasolina
            </span>
            {calculando && totales.costo === 0 ? (
              <Skeleton className="h-4 w-12 mx-auto mt-0.5 rounded" />
            ) : (
              <span className={cn('text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400 transition-opacity', calculando && 'opacity-50')}>
                {pesos(totales.costo).replace('.00', '')}
              </span>
            )}
          </div>
          <div className="px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
              Tiempo
            </span>
            {calculando && totales.seg === 0 ? (
              <Skeleton className="h-4 w-10 mx-auto mt-0.5 rounded" />
            ) : (
              <span className={cn('text-xs font-bold tabular-nums transition-opacity', calculando && 'opacity-50')}>
                {totales.seg ? duracion(totales.seg) : '0m'}
              </span>
            )}
          </div>
          <div className="px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
              Litros
            </span>
            {calculando && totales.litros === 0 ? (
              <Skeleton className="h-4 w-10 mx-auto mt-0.5 rounded" />
            ) : (
              <span className={cn('text-xs font-bold tabular-nums transition-opacity', calculando && 'opacity-50')}>
                {totales.litros.toFixed(1)} L
              </span>
            )}
          </div>
        </div>

        {/* Botones de guardado del día */}
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant={estaGuardado ? 'outline' : 'secondary'}
            size="sm"
            disabled={ruta.paradas.length === 0}
            onClick={() => onSaveDay?.(modoOperativo)}
            className="text-xs h-8 font-medium"
          >
            <FloppyDiskBack weight="duotone" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {estaGuardado
                ? `✓ ${nombreDiaCorto} ${diaMesActual} guardado`
                : `Guardar ${nombreDiaCorto} ${diaMesActual}`}
            </span>
          </Button>

          <Button
            variant="default"
            size="sm"
            disabled={ruta.paradas.length === 0}
            onClick={() => onSaveAndNext?.(modoOperativo)}
            className="text-xs h-8 font-semibold"
          >
            <span className="truncate">Guardar y pasar a {siguienteDiaInfo.nombre}</span>
            <ArrowRight weight="bold" className="h-3.5 w-3.5 shrink-0" />
          </Button>
        </div>

        {/* Botón compacto de Bitácora Semanal */}
        <Button
          size="sm"
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8.5 justify-between px-3"
          onClick={() => onOpenBitacora?.(modoOperativo)}
        >
          <span className="flex items-center gap-1.5 truncate">
            <FileXls weight="bold" className="h-4 w-4 shrink-0" />
            <span className="truncate">Bitácora Sem. {semanaInfo.semana} (.xlsx)</span>
          </span>
          <span className="font-mono text-[11px] bg-black/20 px-1.5 py-0.5 rounded shrink-0">
            {diasListosSemana.length}/{diasSemana.length} días · {kmAcumuladoSemana} km
          </span>
        </Button>
      </Card>

      {/* ================= MODAL DE PEGADO POR LOTE ================= */}
      <Dialog open={batchModalOpen} onOpenChange={setBatchModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agregar tiendas por lote</DialogTitle>
            <DialogDescription>
              Pega varias líneas desde Excel o texto (o sepáralas por comas).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="batch-textarea">Lista de tiendas</Label>
            <Textarea
              id="batch-textarea"
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              rows={5}
              placeholder={'Ejemplo:\ncoita centro\njiquipilas\nbarrio candelaria'}
              className="font-mono"
            />
          </div>
          {batchPreview.length > 0 && (
            <Card className="max-h-44 overflow-auto bg-muted/30 p-2 space-y-1">
              {batchPreview.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-md bg-card border border-border/60"
                >
                  <TypographyMuted className="truncate max-w-[45%]">
                    "{item.linea}"
                  </TypographyMuted>
                  {item.tienda ? (
                    <Badge variant="secondary">{item.tienda.nombre}</Badge>
                  ) : (
                    <Badge variant="destructive">Sin coincidencia</Badge>
                  )}
                </div>
              ))}
            </Card>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBatchModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={batchPreview.filter((x) => x.tienda).length === 0}
              onClick={() => {
                const validas = batchPreview.filter((x) => x.tienda).map((x) => x.tienda);
                onAddBatchStores(validas);
                setBatchText('');
                setBatchModalOpen(false);
              }}
            >
              Agregar {batchPreview.filter((x) => x.tienda).length} tiendas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

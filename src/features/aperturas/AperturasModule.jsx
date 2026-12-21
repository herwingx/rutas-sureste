/**
 * @fileoverview Módulo Integrado de Aperturas de Tiendas Neto (`AperturasModule.jsx`).
 *
 * Arquitectura UX 2026 (Hub-and-Spoke / Master-Detail):
 * - **Vista Hub (`viewMode === 'hub'`)**: Tablero de aperturas con tarjetas de avance,
 *   KPIs, búsqueda y modal limpio de «Nueva Apertura» (sin selectores confusos).
 * - **Vista Workspace (`viewMode === 'detail'`)**: Layout de 2 columnas en escritorio
 *   (stepper vertical de las 6 fases + herramientas a la izquierda; área de trabajo
 *   amplia a la derecha) y navegación ágil a una mano en móvil.
 * - **100% Offline-first + Supabase**: Auto-guardado local instantáneo + sincronización
 *   vía RPCs (`neto_get_checklist`, `neto_save_checklist`, `neto_list_checklists`,
 *   `neto_upsert_tienda_apertura`).
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ClipboardText,
  DesktopTower,
  Storefront,
  PaperPlaneTilt,
  CloudCheck,
  CloudArrowUp,
  Plus,
  CheckCircle,
  Circle,
  Crosshair,
  Copy,
  WhatsappLogo,
  Terminal,
  Warning,
  ArrowsClockwise,
  FloppyDiskBack,
  ArrowLeft,
  MagnifyingGlass,
  CalendarBlank,
  MapPin,
  Check,
  CaretRight,
  Trash,
} from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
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
} from '@/components/ui/typography';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { supabase } from '@/lib/supabase';
import { ESTADOS } from '@/lib/brand';
import { cn, api, fechaMX, hoy } from '@/lib/utils';
import { RegionZonaSelects } from '@/features/catalogo/RegionZonaSelects';
import {
  APERTURA_PHASES,
  APERTURA_STATIONS,
  APERTURA_PERIPHERALS,
  PERIPH_STATES,
  PERIPH_STATE_LABELS,
  createFreshAperturaState,
  generateSessionCode,
} from './aperturas-data';

const STORAGE_KEY = 'neto_apertura_data_v4';
const CODE_KEY = 'neto_apertura_session_code';

const STATE_STYLES = {
  Ok: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/35 hover:bg-emerald-500/25',
  NA: 'bg-muted text-muted-foreground border-border hover:bg-accent',
  Falla: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/35 hover:bg-rose-500/25',
  Sin: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/35 hover:bg-amber-500/25',
};

const TOTAL_ITEMS_ALL_PHASES = APERTURA_PHASES.reduce((acc, ph) => acc + ph.items.length, 0);

function calcProgresoData(checks = {}) {
  let done = 0;
  const porFase = {};
  APERTURA_PHASES.forEach((ph) => {
    const fTotal = ph.items.length;
    const fDone = ph.items.filter((it) => Boolean(checks?.[it.id])).length;
    done += fDone;
    porFase[ph.id] = {
      done: fDone,
      total: fTotal,
      pct: fTotal ? Math.round((fDone / fTotal) * 100) : 0,
    };
  });
  return {
    total: TOTAL_ITEMS_ALL_PHASES,
    done,
    pct: TOTAL_ITEMS_ALL_PHASES ? Math.round((done / TOTAL_ITEMS_ALL_PHASES) * 100) : 0,
    porFase,
  };
}

export function AperturasModule({
  ingenieroActivo,
  perfilActivo,
  isAdmin = false,
  onStoreCatalogUpdated,
  toast,
}) {
  // 'hub' (listado de tarjetas) | 'detail' (espacio de trabajo de 1 apertura)
  const [viewMode, setViewMode] = useState('hub');
  // En vista 'detail': 'phase:<id>' | 'equipos' | 'tienda' | 'reporte'
  const [activeSection, setActiveSection] = useState('phase:rack');
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [busquedaHub, setBusquedaHub] = useState('');
  const [filtroEstadoHub, setFiltroEstadoHub] = useState('activas'); // 'activas' | 'completadas' | 'todas'
  const [aperturaAEliminar, setAperturaAEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  // Modal de Nueva Apertura
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [nuevaForm, setNuevaForm] = useState({
    tienda: '',
    eco: '',
    ceco: '',
    estado: 'Chiapas',
    region: perfilActivo?.region || 'CHIAPAS',
    fecha: hoy(),
  });

  const [sessionCode, setSessionCode] = useState(() => {
    try {
      return localStorage.getItem(CODE_KEY) || generateSessionCode();
    } catch {
      return generateSessionCode();
    }
  });

  const [state, setState] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && saved.f) return saved;
    } catch {}
    return createFreshAperturaState(
      perfilActivo?.nombre || ingenieroActivo || '',
      perfilActivo?.region || 'CHIAPAS'
    );
  });

  const [syncStatus, setSyncStatus] = useState('synced'); // 'saving' | 'synced' | 'offline'
  const [recientes, setRecientes] = useState([]);
  const [cargandoHub, setCargandoHub] = useState(true);
  const [publicandoTienda, setPublicandoTienda] = useState(false);
  const [capturandoGps, setCapturandoGps] = useState(false);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(CODE_KEY, sessionCode);
    } catch {}
  }, [sessionCode]);

  // Cargar listado de aperturas desde Supabase
  const cargarRecientes = useCallback(async () => {
    setCargandoHub(true);
    try {
      const { data, error } = await supabase.schema('public').rpc('neto_list_checklists', {
        p_limit: 30,
      });
      if (!error && Array.isArray(data)) {
        setRecientes(data);
      }
    } catch {
    } finally {
      setCargandoHub(false);
    }
  }, []);

  useEffect(() => {
    cargarRecientes();
  }, [cargarRecientes]);

  // Guardar local + sync a Supabase con debounce
  const persistState = useCallback(
    (nextState, codeToUse = sessionCode) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {}

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setSyncStatus('saving');
      saveTimerRef.current = setTimeout(async () => {
        try {
          const { error } = await supabase.schema('public').rpc('neto_save_checklist', {
            p_code: codeToUse,
            p_data: nextState,
          });
          if (error) throw error;
          setSyncStatus('synced');
          // Refrescar tarjeta en lista local
          setRecientes((prev) => {
            const exists = prev.some((r) => r.code === codeToUse);
            const updatedRow = {
              code: codeToUse,
              data: nextState,
              updated_at: new Date().toISOString(),
            };
            return exists
              ? prev.map((r) => (r.code === codeToUse ? updatedRow : r))
              : [updatedRow, ...prev];
          });
        } catch {
          setSyncStatus('offline');
        }
      }, 900);
    },
    [sessionCode]
  );

  const mutate = useCallback(
    (updater) => {
      setState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        persistState(next);
        return next;
      });
    },
    [persistState]
  );

  const abrirApertura = async (row) => {
    if (row?.data) {
      setSessionCode(row.code);
      setState(row.data);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(row.data));
      } catch {}
      setSyncStatus('synced');
      setActiveSection('phase:rack');
      setViewMode('detail');
      return;
    }
    try {
      const { data, error } = await supabase.schema('public').rpc('neto_get_checklist', {
        p_code: row.code,
      });
      if (error || !data?.data) throw new Error('No se pudo cargar la apertura');
      setSessionCode(row.code);
      setState(data.data);
      setSyncStatus('synced');
      setActiveSection('phase:rack');
      setViewMode('detail');
    } catch (err) {
      toast?.(err.message, 'err');
    }
  };

  const crearNuevaApertura = (e) => {
    e?.preventDefault();
    const nombreClean = nuevaForm.tienda.trim().toUpperCase();
    if (!nombreClean) {
      return toast?.('Escribe el nombre de la nueva tienda', 'err');
    }
    const nuevoCodigo = generateSessionCode();
    const fresh = createFreshAperturaState(
      perfilActivo?.nombre || ingenieroActivo || '',
      nuevaForm.region || perfilActivo?.region || 'CHIAPAS'
    );
    fresh.f = {
      ...fresh.f,
      tienda: nombreClean,
      eco: nuevaForm.eco.trim(),
      ceco: nuevaForm.ceco.trim(),
      estado: nuevaForm.estado || 'Chiapas',
      region: (nuevaForm.region || 'CHIAPAS').trim().toUpperCase(),
      zona: (nuevaForm.zona || '').trim().toUpperCase(),
      fecha: nuevaForm.fecha || hoy(),
    };

    setSessionCode(nuevoCodigo);
    setState(fresh);
    persistState(fresh, nuevoCodigo);
    setNewModalOpen(false);
    setNuevaForm({
      tienda: '',
      eco: '',
      ceco: '',
      estado: 'Chiapas',
      region: perfilActivo?.region || 'CHIAPAS',
      zona: '',
      fecha: hoy(),
    });
    setActiveSection('phase:rack');
    setViewMode('detail');
    toast?.(`Apertura "${nombreClean}" creada`);
  };

  const toggleCheck = (itemId) => {
    if (navigator.vibrate) navigator.vibrate(12);
    mutate((prev) => ({
      ...prev,
      checks: { ...prev.checks, [itemId]: !prev.checks?.[itemId] },
    }));
  };

  const cyclePeriph = (stationId, periphKey) => {
    if (navigator.vibrate) navigator.vibrate(10);
    const fullKey = `${stationId}|${periphKey}`;
    mutate((prev) => {
      const curr = prev.periph?.[fullKey] || 'Ok';
      const next = PERIPH_STATES[(PERIPH_STATES.indexOf(curr) + 1) % PERIPH_STATES.length];
      return { ...prev, periph: { ...prev.periph, [fullKey]: next } };
    });
  };

  const updateField = (key, val) => {
    mutate((prev) => ({ ...prev, f: { ...prev.f, [key]: val } }));
  };

  const progreso = useMemo(() => calcProgresoData(state.checks), [state.checks]);

  // Lista enriquecida para el Hub (antes de filtro de pestaña para KPIs exactos)
  const todasAperturasHub = useMemo(() => {
    const q = busquedaHub.trim().toLowerCase();
    return (recientes || [])
      .map((r) => {
        const f = r.data?.f || {};
        const prog = calcProgresoData(r.data?.checks || {});
        return {
          code: r.code,
          updatedAt: r.updated_at,
          data: r.data,
          tienda: (f.tienda || 'SIN NOMBRE').toUpperCase(),
          eco: f.eco || '',
          ceco: f.ceco || '',
          region: (f.region || f.estado || 'SURESTE').toUpperCase(),
          ing: f.ing || 'Soporte Técnico',
          fecha: f.fecha || '',
          coords: f.coords || '',
          prog,
        };
      })
      .filter((item) => {
        if (!q) return true;
        return `${item.tienda} ${item.eco} ${item.ceco} ${item.region} ${item.ing}`
          .toLowerCase()
          .includes(q);
      });
  }, [recientes, busquedaHub]);

  const aperturasHub = useMemo(() => {
    if (filtroEstadoHub === 'activas') {
      return todasAperturasHub.filter((a) => a.prog.pct < 100);
    }
    if (filtroEstadoHub === 'completadas') {
      return todasAperturasHub.filter((a) => a.prog.pct === 100);
    }
    return todasAperturasHub;
  }, [todasAperturasHub, filtroEstadoHub]);

  const hubKpis = useMemo(() => {
    const total = todasAperturasHub.length;
    const completadas = todasAperturasHub.filter((a) => a.prog.pct === 100).length;
    const enCurso = todasAperturasHub.filter((a) => a.prog.pct < 100).length;
    return { total, completadas, enCurso };
  }, [todasAperturasHub]);

  const confirmarEliminarApertura = async () => {
    if (!aperturaAEliminar) return;
    setEliminando(true);
    try {
      const { error } = await supabase.schema('public').rpc('neto_delete_checklist', {
        p_code: aperturaAEliminar.code,
      });
      if (error) throw error;
      setRecientes((prev) => prev.filter((r) => r.code !== aperturaAEliminar.code));
      toast?.(`Apertura "${aperturaAEliminar.tienda}" eliminada`);
      setAperturaAEliminar(null);
    } catch (err) {
      toast?.('Error eliminando apertura: ' + err.message, 'err');
    } finally {
      setEliminando(false);
    }
  };

  // Capturar GPS del dispositivo
  const capturarGPS = () => {
    if (!navigator.geolocation) {
      toast?.('Geolocalización no disponible en este navegador', 'err');
      return;
    }
    setCapturandoGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(7)},${pos.coords.longitude.toFixed(7)}`;
        updateField('coords', coords);
        setCapturandoGps(false);
        toast?.(`GPS capturado: ${coords}`);
      },
      (err) => {
        setCapturandoGps(false);
        toast?.('Error obteniendo GPS: ' + err.message, 'err');
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  // Publicar tienda en rutas_sureste.tiendas
  const publicarEnCatalogoMaestro = async () => {
    const f = state.f;
    if (!f.tienda?.trim()) {
      return toast?.('Escribe el nombre de la tienda antes de publicar', 'err');
    }
    setPublicandoTienda(true);
    try {
      const { data, error } = await supabase.schema('public').rpc('neto_upsert_tienda_apertura', {
        p_eco: f.eco || '0',
        p_ceco: f.ceco || '0',
        p_nombre: f.tienda.trim().toUpperCase(),
        p_estado: f.estado || 'Chiapas',
        p_region: (f.region || 'CHIAPAS').toUpperCase(),
        p_zona: (f.zona || '').trim().toUpperCase(),
        p_ingeniero: f.ing || ingenieroActivo || '',
        p_coords: f.coords || '',
      });
      if (error) throw error;
      toast?.(
        data?.action === 'updated'
          ? `Tienda "${f.tienda}" actualizada en el Catálogo Maestro`
          : `Tienda "${f.tienda}" publicada en el Catálogo Maestro`
      );
      const freshList = await api('GET', '/api/tiendas').catch(() => null);
      if (Array.isArray(freshList) && freshList.length) {
        onStoreCatalogUpdated?.(freshList);
      }
    } catch (err) {
      toast?.('Error publicando tienda: ' + err.message, 'err');
    } finally {
      setPublicandoTienda(false);
    }
  };

  // Reporte WhatsApp / Ejecutivo
  const textoReporte = useMemo(() => {
    const f = state.f;
    const fallas = [];
    const sinEq = [];
    APERTURA_STATIONS.forEach((st) => {
      APERTURA_PERIPHERALS.forEach((p) => {
        const val = state.periph?.[`${st.id}|${p.key}`] || 'Ok';
        if (val === 'Falla') fallas.push(`- ${st.short}: ${p.label}`);
        if (val === 'Sin') sinEq.push(`- ${st.short}: ${p.label}`);
      });
    });

    return [
      `*REPORTE DE APERTURA · TIENDAS NETO*`,
      `Sucursal: *${(f.tienda || 'SIN NOMBRE').toUpperCase()}*${f.eco ? ` (ECO ${f.eco})` : ''}`,
      f.ceco ? `CECO: ${f.ceco}` : null,
      `Región: ${(f.region || 'CHIAPAS').toUpperCase()} · Fecha: ${f.fecha || ''}`,
      `Ingeniero: ${f.ing || ingenieroActivo || 'Soporte Técnico'}`,
      f.co ? `Calidad Operativa: ${f.co}` : null,
      `Avance Checklist: *${progreso.done}/${progreso.total} (${progreso.pct}%)*`,
      `ISP / Red: ${f.isp || 'N/D'} (${f.svc || 'N/D'})${f.speed ? ` · ${f.speed}` : ''}`,
      `Fortinet: ${f.fortinet || '40F'} · Imagen: ${f.imagen || '—'} · Hydra: ${f.hydra || '—'}`,
      f.coords ? `GPS: https://maps.google.com/?q=${f.coords}` : null,
      fallas.length ? `\n*Periféricos con Falla:*\n${fallas.join('\n')}` : null,
      sinEq.length ? `\n*Sin Equipo / Faltantes:*\n${sinEq.join('\n')}` : null,
      state.notas?.trim() ? `\n*Observaciones:*\n${state.notas.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }, [state, progreso, ingenieroActivo]);

  const copiarReporte = async () => {
    try {
      await navigator.clipboard.writeText(textoReporte);
      toast?.('Reporte de apertura copiado al portapapeles');
    } catch {
      toast?.('No se pudo copiar el reporte', 'err');
    }
  };

  const activePhaseId = activeSection.startsWith('phase:') ? activeSection.slice(6) : null;
  const activePhaseObj = activePhaseId
    ? APERTURA_PHASES.find((p) => p.id === activePhaseId) || APERTURA_PHASES[0]
    : null;

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 min-w-0">
      {/* =====================================================================
          VISTA 1: HUB DE APERTURAS (INDEX MODERNO CON TARJETAS)
      ===================================================================== */}
      {viewMode === 'hub' ? (
        <div className="space-y-5 min-w-0">
          {/* Cabecera Hub */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                Aperturas de Tiendas
              </h2>
              <TypographyMuted className="text-xs mt-0.5">
                Selecciona una apertura en curso o inicia una nueva para ejecutar el checklist en campo y publicarla al catálogo maestro.
              </TypographyMuted>
            </div>
            <Button
              size="sm"
              className="gap-1.5 shrink-0 self-start sm:self-auto"
              onClick={() => setNewModalOpen(true)}
            >
              <Plus weight="bold" className="h-4 w-4" />
              <span>Nueva apertura</span>
            </Button>
          </div>

          {/* 3 KPIs + Buscador */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center min-w-0">
            <div className="md:col-span-7 grid grid-cols-3 gap-2.5 min-w-0">
              <Button
                type="button"
                variant="outline"
                aria-pressed={filtroEstadoHub === 'activas'}
                onClick={() => setFiltroEstadoHub('activas')}
                className={cn(
                  'h-auto flex-col items-start justify-start gap-0.5 rounded-xl p-3 text-left whitespace-normal',
                  filtroEstadoHub === 'activas'
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/30 hover:bg-primary/15'
                    : 'border-border/80 bg-card/90 hover:border-primary/40'
                )}
              >
                <span className="text-[11px] uppercase tracking-wider text-primary font-semibold block">
                  Activas
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-primary">
                  {hubKpis.enCurso}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={filtroEstadoHub === 'completadas'}
                onClick={() => setFiltroEstadoHub('completadas')}
                className={cn(
                  'h-auto flex-col items-start justify-start gap-0.5 rounded-xl p-3 text-left whitespace-normal',
                  filtroEstadoHub === 'completadas'
                    ? 'border-emerald-500 bg-emerald-500/12 ring-1 ring-emerald-500/30 hover:bg-emerald-500/15'
                    : 'border-border/80 bg-card/90 hover:border-emerald-500/40'
                )}
              >
                <span className="text-[11px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold block">
                  Archivadas (100%)
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {hubKpis.completadas}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={filtroEstadoHub === 'todas'}
                onClick={() => setFiltroEstadoHub('todas')}
                className={cn(
                  'h-auto flex-col items-start justify-start gap-0.5 rounded-xl p-3 text-left whitespace-normal',
                  filtroEstadoHub === 'todas'
                    ? 'border-foreground/40 bg-accent ring-1 ring-border'
                    : 'border-border/80 bg-card/90 hover:border-foreground/30'
                )}
              >
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold block">
                  Todas
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-foreground">
                  {hubKpis.total}
                </span>
              </Button>
            </div>

            <div className="md:col-span-5 relative min-w-0">
              <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busquedaHub}
                onChange={(e) => setBusquedaHub(e.target.value)}
                placeholder="Buscar por tienda, ECO, región o ingeniero…"
                className="pl-9 bg-card h-10 text-xs"
              />
            </div>
          </div>

          {/* Grid de tarjetas de Aperturas */}
          {cargandoHub ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {[1, 2, 3].map((n) => (
                <Card key={n} className="h-36 p-4 animate-pulse bg-muted/30 border-border/60" />
              ))}
            </div>
          ) : aperturasHub.length === 0 ? (
            <Card className="p-10 text-center border-dashed border-border bg-card/60 space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <ClipboardText weight="duotone" className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <TypographySmall className="font-semibold text-sm block">
                  {busquedaHub ? 'Sin coincidencias' : 'No hay aperturas registradas aún'}
                </TypographySmall>
                <TypographyMuted className="text-xs max-w-md mx-auto block">
                  {busquedaHub
                    ? 'Prueba con otro nombre de tienda, ECO o región.'
                    : 'Crea tu primera apertura para llevar el checklist de Rack, Cajas, Radio Neto y darla de alta con GPS real.'}
                </TypographyMuted>
              </div>
              {!busquedaHub && (
                <Button size="sm" onClick={() => setNewModalOpen(true)} className="gap-1.5">
                  <Plus weight="bold" className="h-4 w-4" />
                  <span>Iniciar nueva apertura</span>
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 min-w-0">
              {aperturasHub.map((item) => {
                const completo = item.prog.pct === 100;
                const iniciado = item.prog.pct > 0;
                return (
                  <Card
                    key={item.code}
                    onClick={() => abrirApertura(item)}
                    className="group p-4 border-border/80 bg-card/95 hover:border-primary/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3.5 min-w-0"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                            {item.tienda}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {item.eco && (
                              <Badge variant="outline" className="font-mono text-[11px] px-1.5 py-0">
                                ECO {item.eco}
                              </Badge>
                            )}
                            <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                              {item.region}
                            </Badge>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[11px] shrink-0 font-semibold',
                              completo
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : iniciado
                                ? 'border-primary/40 bg-primary/10 text-primary'
                                : 'border-border bg-muted/50 text-muted-foreground'
                            )}
                          >
                            {completo ? 'Lista' : iniciado ? 'En curso' : 'Sin iniciar'}
                          </Badge>
                          {isAdmin && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAperturaAEliminar(item);
                              }}
                              className="h-7 w-7 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                              aria-label={`Eliminar apertura ${item.tienda}`}
                              title="Eliminar apertura (Solo Admin)"
                            >
                              <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        {item.fecha && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarBlank className="h-3.5 w-3.5 shrink-0" />
                            {fechaMX(item.fecha)}
                          </span>
                        )}
                        <span className="truncate">{item.ing.split(' ').slice(0, 2).join(' ')}</span>
                        {item.coords && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                            <MapPin weight="fill" className="h-3 w-3" />
                            GPS
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1 border-t border-border/60">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground font-mono tabular-nums">
                          {item.prog.done}/{item.prog.total} tareas
                        </span>
                        <span className="font-bold font-mono tabular-nums text-foreground flex items-center gap-1">
                          <span>{item.prog.pct}%</span>
                          <CaretRight className="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            completo ? 'bg-emerald-500' : 'bg-primary'
                          )}
                          style={{ width: `${item.prog.pct}%` }}
                        />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* =====================================================================
            VISTA 2: WORKSPACE DE APERTURA (2 COLUMNAS EN DESKTOP)
        ===================================================================== */
        <div className="space-y-4 min-w-0">
          {/* Breadcrumb + Cabecera de Apertura Activa */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/80 min-w-0">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewMode('hub')}
                className="gap-1.5 shrink-0 h-8"
              >
                <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
                <span>Aperturas</span>
              </Button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
                    {(state.f.tienda || 'NUEVA APERTURA').toUpperCase()}
                  </h2>
                  {state.f.eco && (
                    <Badge variant="outline" className="font-mono text-[11px]">
                      ECO {state.f.eco}
                    </Badge>
                  )}
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[11px] gap-1 shrink-0',
                      syncStatus === 'synced'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : syncStatus === 'saving'
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    )}
                  >
                    {syncStatus === 'synced' ? (
                      <CloudCheck weight="duotone" className="h-3.5 w-3.5" />
                    ) : (
                      <CloudArrowUp weight="duotone" className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {syncStatus === 'synced'
                        ? 'Sincronizado'
                        : syncStatus === 'saving'
                        ? 'Guardando…'
                        : 'Offline local'}
                    </span>
                  </Badge>
                </div>
                <TypographyMuted className="text-[11px] font-mono tabular-nums">
                  {state.f.region || 'CHIAPAS'} · Avance global: {progreso.done}/{progreso.total} ({progreso.pct}%)
                </TypographyMuted>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActiveSection('tienda')}
                className="gap-1.5 text-xs h-8"
              >
                <Storefront weight="duotone" className="h-3.5 w-3.5" />
                <span>Publicar tienda</span>
              </Button>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs h-8"
                onClick={() => setActiveSection('reporte')}
              >
                <WhatsappLogo weight="fill" className="h-3.5 w-3.5" />
                <span>Reporte</span>
              </Button>
            </div>
          </div>

          {/* Navegación rápida móvil (< lg) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden">
            {APERTURA_PHASES.map((ph) => {
              const st = progreso.porFase[ph.id];
              const isAct = activeSection === `phase:${ph.id}`;
              return (
                <Button
                  key={ph.id}
                  type="button"
                  size="xs"
                  variant={isAct ? 'default' : 'outline'}
                  onClick={() => setActiveSection(`phase:${ph.id}`)}
                  className="shrink-0 text-xs h-7 px-2.5 gap-1"
                >
                  <span>{ph.short}</span>
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">
                    {st.done}/{st.total}
                  </span>
                </Button>
              );
            })}
            <Button
              type="button"
              size="xs"
              variant={activeSection === 'equipos' ? 'default' : 'outline'}
              onClick={() => setActiveSection('equipos')}
              className="shrink-0 text-xs h-7 px-2.5"
            >
              Equipos
            </Button>
            <Button
              type="button"
              size="xs"
              variant={activeSection === 'tienda' ? 'default' : 'outline'}
              onClick={() => setActiveSection('tienda')}
              className="shrink-0 text-xs h-7 px-2.5"
            >
              Tienda y Red
            </Button>
          </div>

          {/* Layout 2 Columnas Desktop: Stepper Izquierdo + Área de Trabajo Amplia */}
          <div className="grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)] gap-5 items-start min-w-0">
            {/* Stepper Vertical (Desktop) */}
            <aside className="hidden lg:block sticky top-4 space-y-4">
              <Card className="p-3 border-border/80 bg-card/90 space-y-2">
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="font-semibold text-foreground">Avance Total</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {progreso.pct}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progreso.pct}%` }}
                  />
                </div>

                <div className="pt-2 space-y-1">
                  <div className="px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Fases de Instalación
                  </div>
                  {APERTURA_PHASES.map((ph, idx) => {
                    const st = progreso.porFase[ph.id];
                    const isAct = activeSection === `phase:${ph.id}`;
                    const completo = st.done === st.total;
                    return (
                      <Button
                        key={ph.id}
                        type="button"
                        variant="ghost"
                        aria-current={isAct ? 'page' : undefined}
                        onClick={() => setActiveSection(`phase:${ph.id}`)}
                        className={cn(
                          'h-auto w-full justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-left font-normal',
                          isAct
                            ? 'bg-primary/12 text-primary font-semibold ring-1 ring-primary/25 hover:bg-primary/15 hover:text-primary'
                            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold font-mono',
                              completo
                                ? 'bg-emerald-500 text-white'
                                : isAct
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {completo ? <Check weight="bold" className="h-3 w-3" aria-hidden="true" /> : idx + 1}
                          </span>
                          <span className="truncate">{ph.short}</span>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums shrink-0 opacity-80">
                          {st.done}/{st.total}
                        </span>
                      </Button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-1">
                  <div className="px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Expediente y Entrega
                  </div>
                  {[
                    { id: 'equipos', label: 'Matriz de Equipos', icon: DesktopTower },
                    { id: 'tienda', label: 'Tienda, Red y GPS', icon: Storefront },
                    { id: 'reporte', label: 'Reporte WhatsApp', icon: PaperPlaneTilt },
                  ].map(({ id, label, icon: Icon }) => {
                    const isAct = activeSection === id;
                    return (
                      <Button
                        key={id}
                        type="button"
                        variant="ghost"
                        aria-current={isAct ? 'page' : undefined}
                        onClick={() => setActiveSection(id)}
                        className={cn(
                          'h-auto w-full justify-start gap-2 rounded-lg px-2.5 py-2 text-xs text-left font-normal',
                          isAct
                            ? 'bg-primary/12 text-primary font-semibold ring-1 ring-primary/25 hover:bg-primary/15 hover:text-primary'
                            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
                        )}
                      >
                        <Icon weight={isAct ? 'fill' : 'duotone'} className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </Button>
                    );
                  })}
                </div>
              </Card>
            </aside>

            {/* Panel Principal Derecho */}
            <div className="min-w-0 space-y-3">
              {/* FASE DEL CHECKLIST */}
              {activePhaseObj && (
                <Card className="p-4 border-border/80 bg-card/95 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                    <div className="flex items-center gap-2">
                      <TypographySmall className="font-bold text-sm sm:text-base">
                        {activePhaseObj.title}
                      </TypographySmall>
                      <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
                        {progreso.porFase[activePhaseObj.id].done}/{progreso.porFase[activePhaseObj.id].total}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        id="solo-pend-switch"
                        checked={soloPendientes}
                        onCheckedChange={setSoloPendientes}
                      />
                      <Label htmlFor="solo-pend-switch" className="text-xs cursor-pointer">
                        Solo pendientes
                      </Label>
                    </div>
                  </div>

                  {activePhaseObj.note && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                      <Warning weight="duotone" className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                      <span>{activePhaseObj.note}</span>
                    </div>
                  )}

                  <div className="divide-y divide-border/60">
                    {activePhaseObj.items
                      .filter((it) => !soloPendientes || !state.checks?.[it.id])
                      .map((it) => {
                        const checked = Boolean(state.checks?.[it.id]);
                        return (
                          <Button
                            key={it.id}
                            type="button"
                            variant="ghost"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => toggleCheck(it.id)}
                            className={cn(
                              'h-auto w-full justify-start gap-3 py-2.5 px-2 text-left rounded-md font-normal whitespace-normal hover:bg-accent/50',
                              checked && 'opacity-70'
                            )}
                          >
                            {checked ? (
                              <CheckCircle weight="fill" className="h-5 w-5 shrink-0 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <Circle weight="regular" className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                            <span
                              className={cn(
                                'flex-1 text-xs sm:text-sm leading-snug',
                                checked && 'line-through text-muted-foreground'
                              )}
                            >
                              {it.label}
                            </span>
                            {it.isScript && (
                              <Badge variant="outline" className="text-[11px] gap-1 shrink-0 font-mono">
                                <Terminal className="h-3 w-3" aria-hidden="true" />
                                Script
                              </Badge>
                            )}
                            {it.isSpecial && (
                              <Badge
                                variant="outline"
                                className="text-[11px] shrink-0 border-primary/40 text-primary bg-primary/10"
                              >
                                Clave
                              </Badge>
                            )}
                          </Button>
                        );
                      })}
                  </div>
                </Card>
              )}

              {/* MATRIZ DE EQUIPOS */}
              {activeSection === 'equipos' && (
                <Card className="p-4 border-border/80 bg-card/95 space-y-3 min-w-0">
                  <div>
                    <TypographySmall className="font-bold text-sm sm:text-base block">
                      Matriz de Periféricos por Estación
                    </TypographySmall>
                    <TypographyMuted className="text-xs mt-0.5">
                      Toca cualquier estado para alternar entre Ok, N/A, Falla y Sin Equipo.
                    </TypographyMuted>
                  </div>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Matriz de periféricos por estación"
                    className="overflow-x-auto rounded-lg border border-border/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Table className="text-xs">
                      <TableHeader>
                        <TableRow className="bg-muted/40 hover:bg-muted/40">
                          <TableHead scope="col" className="sticky left-0 z-10 bg-muted/95 backdrop-blur-xs py-2.5 px-3 text-left font-semibold text-muted-foreground">
                            Periférico
                          </TableHead>
                          {APERTURA_STATIONS.map((st) => (
                            <TableHead key={st.id} scope="col" className="py-2.5 px-2 text-center font-semibold text-foreground">
                              {st.short}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {APERTURA_PERIPHERALS.map((p) => (
                          <TableRow key={p.key} className="hover:bg-accent/30">
                            <TableHead scope="row" className="sticky left-0 z-10 bg-card/95 backdrop-blur-xs py-2 px-3 font-medium text-foreground">
                              {p.label}
                            </TableHead>
                            {APERTURA_STATIONS.map((st) => {
                              const val = state.periph?.[`${st.id}|${p.key}`] || 'Ok';
                              return (
                                <TableCell key={st.id} className="py-2 px-2 text-center">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => cyclePeriph(st.id, p.key)}
                                    aria-label={`${p.label} en ${st.short}: ${PERIPH_STATE_LABELS[val] || val}`}
                                    className={cn(
                                      'h-8 min-w-16 px-2 text-[11px] font-semibold active:scale-95',
                                      STATE_STYLES[val] || STATE_STYLES.Ok
                                    )}
                                  >
                                    {PERIPH_STATE_LABELS[val] || val}
                                  </Button>
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}

              {/* TIENDA, RED Y GPS */}
              {activeSection === 'tienda' && (
                <Card className="p-4 border-border/80 bg-card/95 space-y-4 min-w-0">
                  <div>
                    <TypographySmall className="font-bold text-sm sm:text-base block">
                      Datos de Tienda, Red y Ubicación GPS
                    </TypographySmall>
                    <TypographyMuted className="text-xs mt-0.5">
                      Al publicar, la sucursal entra al catálogo maestro de Rutas Sureste con sus coordenadas reales de campo.
                    </TypographyMuted>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-xs">Nombre de la Sucursal</Label>
                      <Input
                        size="sm"
                        value={state.f.tienda || ''}
                        onChange={(e) => updateField('tienda', e.target.value)}
                        placeholder="Ej. APERTURA VILLAFLORES CENTRO"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Fecha de Apertura</Label>
                      <DatePicker
                        value={state.f.fecha || ''}
                        onChange={(iso) => updateField('fecha', iso)}
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">ECO</Label>
                      <Input
                        size="sm"
                        value={state.f.eco || ''}
                        onChange={(e) => updateField('eco', e.target.value)}
                        placeholder="Ej. 1920"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">CECO</Label>
                      <Input
                        size="sm"
                        value={state.f.ceco || ''}
                        onChange={(e) => updateField('ceco', e.target.value)}
                        placeholder="Ej. 651920"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Estado</Label>
                      <Select value={state.f.estado || 'Chiapas'} onValueChange={(v) => updateField('estado', v)}>
                        <SelectTrigger size="sm" className="bg-background text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ESTADOS.map((est) => (
                            <SelectItem key={est} value={est}>
                              {est}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <RegionZonaSelects
                    region={state.f.region || ''}
                    zona={state.f.zona || ''}
                    onRegionChange={(val) => updateField('region', val)}
                    onZonaChange={(val) => updateField('zona', val)}
                    regionLabel="Región Operativa"
                    zonaLabel="Zona / Corredor"
                    onNotify={toast}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-xs">Coordenadas GPS (Lat, Lng)</Label>
                      <div className="flex gap-1.5">
                        <Input
                          size="sm"
                          value={state.f.coords || ''}
                          onChange={(e) => updateField('coords', e.target.value)}
                          placeholder="16.7528000,-93.1147000"
                          className="font-mono"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={capturarGPS}
                          disabled={capturandoGps}
                          className="shrink-0 gap-1"
                        >
                          <Crosshair weight="bold" className="h-3.5 w-3.5" />
                          <span>{capturandoGps ? 'Ubicando…' : 'Mi GPS'}</span>
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Calidad Operativa</Label>
                      <Input
                        size="sm"
                        value={state.f.co || ''}
                        onChange={(e) => updateField('co', e.target.value)}
                        placeholder="Nombre del validador"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/60">
                    <div className="space-y-1">
                      <Label className="text-xs">Proveedor ISP</Label>
                      <Input
                        size="sm"
                        value={state.f.isp || ''}
                        onChange={(e) => updateField('isp', e.target.value)}
                        placeholder="Telmex / Starlink"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">SpeedTest</Label>
                      <Input
                        size="sm"
                        value={state.f.speed || ''}
                        onChange={(e) => updateField('speed', e.target.value)}
                        placeholder="50 / 20 Mbps"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Fortinet</Label>
                      <Input
                        size="sm"
                        value={state.f.fortinet || ''}
                        onChange={(e) => updateField('fortinet', e.target.value)}
                        placeholder="40F"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Imagen / Hydra</Label>
                      <Input
                        size="sm"
                        value={`${state.f.imagen || ''}${state.f.hydra ? ' / ' + state.f.hydra : ''}`}
                        onChange={(e) => {
                          const [img, hyd] = e.target.value.split('/').map((s) => s.trim());
                          updateField('imagen', img || '');
                          if (hyd !== undefined) updateField('hydra', hyd);
                        }}
                        placeholder="1063 / 1107"
                        className="font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border/60">
                    <Button
                      size="sm"
                      className="bg-primary text-primary-foreground gap-1.5"
                      onClick={publicarEnCatalogoMaestro}
                      disabled={publicandoTienda}
                    >
                      {publicandoTienda ? (
                        <ArrowsClockwise className="h-4 w-4 animate-spin" />
                      ) : (
                        <FloppyDiskBack weight="duotone" className="h-4 w-4" />
                      )}
                      <span>{publicandoTienda ? 'Publicando…' : 'Publicar en Catálogo Maestro'}</span>
                    </Button>
                  </div>
                </Card>
              )}

              {/* REPORTE WHATSAPP */}
              {activeSection === 'reporte' && (
                <Card className="p-4 border-border/80 bg-card/95 space-y-3 min-w-0">
                  <div className="space-y-1">
                    <Label className="text-xs">Observaciones adicionales / Hallazgos de obra</Label>
                    <Textarea
                      rows={2}
                      value={state.notas || ''}
                      onChange={(e) => mutate((prev) => ({ ...prev, notas: e.target.value }))}
                      placeholder="Ej. Falta tubería para Radio Neto, trabajos de pintura en proceso..."
                      className="text-xs resize-none"
                    />
                  </div>

                  <pre className="whitespace-pre-wrap wrap-break-word font-mono text-xs leading-relaxed text-foreground bg-muted/40 rounded-lg p-3.5 border border-border/60">
                    {textoReporte}
                  </pre>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={copiarReporte} className="gap-1.5">
                      <Copy weight="duotone" className="h-4 w-4" />
                      <span>Copiar texto</span>
                    </Button>
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      asChild
                    >
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(textoReporte)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <WhatsappLogo weight="fill" className="h-4 w-4" />
                        <span>Enviar por WhatsApp</span>
                      </a>
                    </Button>
                  </div>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CONFIRMAR ELIMINACIÓN (SOLO ADMIN) ================= */}
      <Dialog
        open={Boolean(aperturaAEliminar)}
        onOpenChange={(open) => !open && setAperturaAEliminar(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>¿Eliminar esta apertura?</DialogTitle>
            <DialogDescription>
              Se eliminará el checklist de{' '}
              <strong className="text-foreground">{aperturaAEliminar?.tienda}</strong> de la base de
              datos. Las tiendas ya publicadas en el Catálogo Maestro no se borran.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setAperturaAEliminar(null)}
              disabled={eliminando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmarEliminarApertura}
              disabled={eliminando}
            >
              {eliminando ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ================= MODAL: CREAR NUEVA APERTURA ================= */}
      <Dialog open={newModalOpen} onOpenChange={setNewModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nueva Apertura de Tienda</DialogTitle>
            <DialogDescription>
              Define el nombre y datos básicos para iniciar el checklist de instalación en campo.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={crearNuevaApertura} className="space-y-3 pt-1">
            <div className="space-y-1">
              <Label className="text-xs">Nombre de la Sucursal *</Label>
              <Input
                size="sm"
                value={nuevaForm.tienda}
                onChange={(e) => setNuevaForm((f) => ({ ...f, tienda: e.target.value }))}
                placeholder="Ej. APERTURA TUXTLA NORTE"
                autoFocus
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">ECO (opcional)</Label>
                <Input
                  size="sm"
                  value={nuevaForm.eco}
                  onChange={(e) => setNuevaForm((f) => ({ ...f, eco: e.target.value }))}
                  placeholder="Ej. 1925"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">CECO (opcional)</Label>
                <Input
                  size="sm"
                  value={nuevaForm.ceco}
                  onChange={(e) => setNuevaForm((f) => ({ ...f, ceco: e.target.value }))}
                  placeholder="Ej. 651925"
                  className="font-mono"
                />
              </div>
            </div>
            <RegionZonaSelects
              region={nuevaForm.region || ''}
              zona={nuevaForm.zona || ''}
              onRegionChange={(val) => setNuevaForm((f) => ({ ...f, region: val }))}
              onZonaChange={(val) => setNuevaForm((f) => ({ ...f, zona: val }))}
              regionLabel="Región"
              zonaLabel="Zona / Corredor"
              onNotify={toast}
            />
            <div className="space-y-1">
              <Label className="text-xs">Fecha estimada</Label>
              <DatePicker
                value={nuevaForm.fecha || ''}
                onChange={(iso) => setNuevaForm((f) => ({ ...f, fecha: iso }))}
                className="w-full"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setNewModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="gap-1.5">
                <Plus weight="bold" className="h-4 w-4" />
                <span>Crear y abrir checklist</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * @fileoverview Módulo Integrado de Aperturas de Tiendas Neto (`AperturasModule.jsx`).
 *
 * Unifica el checklist de campo de `neto-apertura` dentro de la Suite Operativa:
 * - 100% Offline-first con auto-guardado instantáneo en `localStorage` y feedback háptico.
 * - Sincronización en la nube con el esquema aislado `neto_apertura` vía RPCs de Supabase
 *   (`neto_get_checklist`, `neto_save_checklist`, `neto_list_checklists`).
 * - Alta directa de nuevas tiendas al catálogo maestro (`rutas_sureste.tiendas`) mediante
 *   `neto_upsert_tienda_apertura` con actualización en vivo del catálogo de Rutas.
 * - Generador instantáneo de Reporte WhatsApp / Ejecutivo.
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
} from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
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
  TypographyMono,
} from '@/components/ui/typography';
import { supabase } from '@/lib/supabase';
import { ESTADOS } from '@/lib/brand';
import { cn, api } from '@/lib/utils';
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

export function AperturasModule({
  ingenieroActivo,
  perfilActivo,
  onStoreCatalogUpdated,
  toast,
}) {
  const [subTab, setSubTab] = useState('checklist'); // 'checklist' | 'equipos' | 'tienda' | 'reporte'
  const [faseActiva, setFaseActiva] = useState('rack');
  const [soloPendientes, setSoloPendientes] = useState(false);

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

  const [syncStatus, setSyncStatus] = useState('local'); // 'local' | 'saving' | 'synced' | 'offline'
  const [recientes, setRecientes] = useState([]);
  const [publicandoTienda, setPublicandoTienda] = useState(false);
  const [capturandoGps, setCapturandoGps] = useState(false);
  const saveTimerRef = useRef(null);

  // Persistir código de sesión
  useEffect(() => {
    try {
      localStorage.setItem(CODE_KEY, sessionCode);
    } catch {}
  }, [sessionCode]);

  // Auto-rellenar ingeniero si está vacío
  useEffect(() => {
    const ingNombre = perfilActivo?.nombre || ingenieroActivo;
    if (ingNombre && !state.f.ing) {
      setState((prev) => ({
        ...prev,
        f: { ...prev.f, ing: ingNombre, region: prev.f.region || perfilActivo?.region || 'CHIAPAS' },
      }));
    }
  }, [perfilActivo, ingenieroActivo, state.f.ing]);

  // Guardar en localStorage y programar sync a Supabase (debounce 1.2s)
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
        } catch {
          setSyncStatus('offline');
        }
      }, 1200);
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

  // Cargar aperturas recientes desde Supabase
  const cargarRecientes = useCallback(async () => {
    try {
      const { data, error } = await supabase.schema('public').rpc('neto_list_checklists', {
        p_limit: 10,
      });
      if (!error && Array.isArray(data)) {
        setRecientes(data);
      }
    } catch {}
  }, []);

  useEffect(() => {
    cargarRecientes();
  }, [cargarRecientes]);

  const cargarApertura = async (code) => {
    try {
      const { data, error } = await supabase.schema('public').rpc('neto_get_checklist', {
        p_code: code,
      });
      if (error || !data?.data) throw new Error('No se pudo cargar el checklist');
      setSessionCode(code);
      setState(data.data);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data.data));
      setSyncStatus('synced');
      toast?.(`Apertura cargada: ${data.data?.f?.tienda || code}`);
    } catch (err) {
      toast?.(err.message, 'err');
    }
  };

  const nuevaApertura = () => {
    const nuevoCodigo = generateSessionCode();
    const fresh = createFreshAperturaState(
      perfilActivo?.nombre || ingenieroActivo || '',
      perfilActivo?.region || 'CHIAPAS'
    );
    setSessionCode(nuevoCodigo);
    setState(fresh);
    persistState(fresh, nuevoCodigo);
    toast?.('Nueva apertura iniciada');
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

  // Progreso global y por fase
  const progreso = useMemo(() => {
    let total = 0;
    let done = 0;
    const porFase = {};
    APERTURA_PHASES.forEach((ph) => {
      const fTotal = ph.items.length;
      const fDone = ph.items.filter((it) => Boolean(state.checks?.[it.id])).length;
      total += fTotal;
      done += fDone;
      porFase[ph.id] = { done: fDone, total: fTotal, pct: fTotal ? Math.round((fDone / fTotal) * 100) : 0 };
    });
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0, porFase };
  }, [state.checks]);

  const faseActualObj = useMemo(
    () => APERTURA_PHASES.find((p) => p.id === faseActiva) || APERTURA_PHASES[0],
    [faseActiva]
  );

  // Capturar GPS actual del dispositivo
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

  // Registrar tienda nueva en rutas_sureste.tiendas (catálogo maestro)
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
        p_zona: '',
        p_ingeniero: f.ing || ingenieroActivo || '',
        p_coords: f.coords || '',
      });
      if (error) throw error;
      toast?.(
        data?.action === 'updated'
          ? `Tienda "${f.tienda}" actualizada en el Catálogo Maestro`
          : `Tienda "${f.tienda}" publicada en el Catálogo Maestro`
      );
      // Refrescar catálogo de Rutas en vivo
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

  // Generador de reporte WhatsApp / Ejecutivo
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

    const lines = [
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
    ];
    return lines.filter(Boolean).join('\n');
  }, [state, progreso, ingenieroActivo]);

  const copiarReporte = async () => {
    try {
      await navigator.clipboard.writeText(textoReporte);
      toast?.('Reporte de apertura copiado al portapapeles');
    } catch {
      toast?.('No se pudo copiar el reporte', 'err');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6 min-w-0">
      {/* Cabecera de módulo + progreso */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
              {state.f.tienda ? `Apertura: ${state.f.tienda.toUpperCase()}` : 'Checklist de Apertura en Campo'}
            </h2>
            <Badge
              variant="outline"
              className={cn(
                'text-[10px] gap-1 shrink-0',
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
          <TypographyMuted className="text-xs mt-0.5 font-mono tabular-nums">
            Sesión: {sessionCode} · Avance total: {progreso.done}/{progreso.total} ({progreso.pct}%)
          </TypographyMuted>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {recientes.length > 0 && (
            <Select value={sessionCode} onValueChange={cargarApertura}>
              <SelectTrigger size="sm" className="w-[200px] text-xs bg-card">
                <SelectValue placeholder="Aperturas recientes" />
              </SelectTrigger>
              <SelectContent>
                {recientes.map((r) => (
                  <SelectItem key={r.code} value={r.code}>
                    {r.data?.f?.tienda || r.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={nuevaApertura} className="gap-1.5">
            <Plus weight="bold" className="h-3.5 w-3.5" />
            <span>Nueva apertura</span>
          </Button>
        </div>
      </div>

      {/* Barra de progreso global */}
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${progreso.pct}%` }}
        />
      </div>

      {/* Sub-navegación del módulo */}
      <Tabs value={subTab} onValueChange={setSubTab} className="w-full min-w-0">
        <TabsList className="grid w-full grid-cols-4 min-w-0">
          <TabsTrigger value="checklist" className="gap-1.5 text-xs min-w-0">
            <ClipboardText weight="duotone" className="h-4 w-4 shrink-0" />
            <span className="truncate">Checklist</span>
          </TabsTrigger>
          <TabsTrigger value="equipos" className="gap-1.5 text-xs min-w-0">
            <DesktopTower weight="duotone" className="h-4 w-4 shrink-0" />
            <span className="truncate">Equipos</span>
          </TabsTrigger>
          <TabsTrigger value="tienda" className="gap-1.5 text-xs min-w-0">
            <Storefront weight="duotone" className="h-4 w-4 shrink-0" />
            <span className="truncate">Tienda y Red</span>
          </TabsTrigger>
          <TabsTrigger value="reporte" className="gap-1.5 text-xs min-w-0">
            <PaperPlaneTilt weight="duotone" className="h-4 w-4 shrink-0" />
            <span className="truncate">Reporte</span>
          </TabsTrigger>
        </TabsList>

        {/* ================= 1. CHECKLIST POR FASES ================= */}
        <TabsContent value="checklist" className="space-y-3 pt-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {APERTURA_PHASES.map((ph) => {
                const st = progreso.porFase[ph.id];
                const active = faseActiva === ph.id;
                const completo = st.done === st.total;
                return (
                  <Button
                    key={ph.id}
                    type="button"
                    size="xs"
                    variant={active ? 'default' : 'outline'}
                    onClick={() => setFaseActiva(ph.id)}
                    className={cn(
                      'text-xs h-7 px-2.5 gap-1.5 shrink-0 font-medium',
                      !active && completo && 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                    )}
                  >
                    <span>{ph.short}</span>
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">
                      {st.done}/{st.total}
                    </span>
                  </Button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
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

          <Card className="p-3.5 border-border/80 bg-card/90 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5">
              <TypographySmall className="font-semibold text-sm">
                {faseActualObj.title}
              </TypographySmall>
              <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
                {progreso.porFase[faseActualObj.id].pct}%
              </Badge>
            </div>

            {faseActualObj.note && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <Warning weight="duotone" className="h-4 w-4 shrink-0 text-amber-500" />
                <span>{faseActualObj.note}</span>
              </div>
            )}

            <div className="divide-y divide-border/60">
              {faseActualObj.items
                .filter((it) => !soloPendientes || !state.checks?.[it.id])
                .map((it) => {
                  const checked = Boolean(state.checks?.[it.id]);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => toggleCheck(it.id)}
                      className={cn(
                        'flex w-full items-center gap-3 py-2.5 px-2 text-left transition-colors rounded-md cursor-pointer hover:bg-accent/50',
                        checked && 'opacity-70'
                      )}
                    >
                      {checked ? (
                        <CheckCircle weight="fill" className="h-5 w-5 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle weight="regular" className="h-5 w-5 shrink-0 text-muted-foreground" />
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
                        <Badge variant="outline" className="text-[10px] gap-1 shrink-0 font-mono">
                          <Terminal className="h-3 w-3" />
                          Script
                        </Badge>
                      )}
                      {it.isSpecial && (
                        <Badge
                          variant="outline"
                          className="text-[10px] shrink-0 border-primary/40 text-primary bg-primary/10"
                        >
                          Clave
                        </Badge>
                      )}
                    </button>
                  );
                })}
            </div>
          </Card>
        </TabsContent>

        {/* ================= 2. MATRIZ DE EQUIPOS / PERIFÉRICOS ================= */}
        <TabsContent value="equipos" className="space-y-3 pt-3 min-w-0">
          <TypographyMuted className="text-xs">
            Toca cualquier estado para alternar rápidamente entre Ok, N/A, Falla y Sin Equipo.
          </TypographyMuted>

          <Card className="overflow-x-auto border-border/80 bg-card/90">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">
                    Periférico
                  </th>
                  {APERTURA_STATIONS.map((st) => (
                    <th key={st.id} className="py-2.5 px-2 text-center font-semibold text-foreground">
                      {st.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {APERTURA_PERIPHERALS.map((p) => (
                  <tr key={p.key} className="hover:bg-accent/30">
                    <td className="py-2 px-3 font-medium text-foreground">{p.label}</td>
                    {APERTURA_STATIONS.map((st) => {
                      const val = state.periph?.[`${st.id}|${p.key}`] || 'Ok';
                      return (
                        <td key={st.id} className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => cyclePeriph(st.id, p.key)}
                            className={cn(
                              'inline-flex h-8 min-w-[66px] items-center justify-center rounded-md border px-2 text-[11px] font-semibold transition-all cursor-pointer active:scale-95',
                              STATE_STYLES[val] || STATE_STYLES.Ok
                            )}
                          >
                            {PERIPH_STATE_LABELS[val] || val}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        {/* ================= 3. TIENDA, RED Y ALTA EN CATÁLOGO MAESTRO ================= */}
        <TabsContent value="tienda" className="space-y-4 pt-3 min-w-0">
          <Card className="p-4 border-border/80 bg-card/90 space-y-4 min-w-0">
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
                <Input
                  size="sm"
                  type="date"
                  value={state.f.fecha || ''}
                  onChange={(e) => updateField('fecha', e.target.value)}
                  className="font-mono"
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
              <div className="space-y-1">
                <Label className="text-xs">Región</Label>
                <Input
                  size="sm"
                  value={state.f.region || ''}
                  onChange={(e) => updateField('region', e.target.value)}
                  placeholder="CHIAPAS"
                  className="uppercase"
                />
              </div>
            </div>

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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/60">
              <TypographyMuted className="text-xs">
                Al publicar, esta sucursal aparece automáticamente en el mapa y buscador de Rutas.
              </TypographyMuted>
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
        </TabsContent>

        {/* ================= 4. REPORTE WHATSAPP / EJECUTIVO ================= */}
        <TabsContent value="reporte" className="space-y-3 pt-3 min-w-0">
          <div className="space-y-1">
            <Label className="text-xs">Observaciones adicionales / Hallazgos de obra</Label>
            <Textarea
              rows={2}
              value={state.notas || ''}
              onChange={(e) => mutate((prev) => ({ ...prev, notas: e.target.value }))}
              placeholder="Ej. Falta tubería para Radio Neto, trabajos de pintura en proceso..."
              className="text-xs"
            />
          </div>

          <Card className="p-4 border-border/80 bg-card/90 space-y-3">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground bg-muted/40 rounded-lg p-3 border border-border/60">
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
        </TabsContent>
      </Tabs>
    </div>
  );
}

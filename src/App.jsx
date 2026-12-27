/**
 * @fileoverview Contenedor Raíz de la Aplicación (`App.jsx` — Rutas Sureste).
 *
 * Responsabilidades principales:
 * - Orquesta el estado global entre los 3 módulos principales:
 *   1. `RouteBuilderTab` (Armar Ruta, matriz de costos y exportación TSV).
 *   2. `CoordinateAuditTab` (Catálogo y Auditoría GPS de sucursales).
 *   3. `HistoryAnalyticsTab` (Historial de bitácoras y KPIs).
 * - Sincroniza el lienzo cartográfico interactivo (`MapCanvas`) con la pestaña activa.
 * - Administra la persistencia local de ajustes operativos (`localStorage`: rendimiento km/L,
 *   precio del litro, casetas, tipo de combustible, almacén CEDIS y preferencia de retorno).
 * - Gestiona el historial de deshacer (`Ctrl+Z`), atajos globales de teclado (`?`, `Ctrl+K`,
 *   `Alt+1/2/3`, `Esc`) y conmutación de tema Claro / Oscuro.
 */

import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { CheckCircle, WarningCircle } from '@phosphor-icons/react';
import { BrandLogo } from '@/components/ui/brand-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Kbd } from '@/components/ui/kbd';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
import { TooltipProvider } from '@/components/ui/tooltip';
import { TypographySmall, TypographyMuted } from '@/components/ui/typography';
import { RouteBuilderTab } from '@/features/rutas/RouteBuilderTab';
import { MapCanvas } from '@/features/rutas/MapCanvas';
import { AccountMenu } from '@/app/AccountMenu';
import { BottomNav } from '@/app/BottomNav';
import { AppRail } from '@/app/AppRail';
import { navVisible, tabUsesMap, NAV_ITEMS } from '@/app/nav';
import { supabase } from '@/lib/supabase';
import { BRAND, INGENIEROS } from '@/lib/brand';
import {
  cn,
  hoy,
  fechaMX,
  fechaLarga,
  pesos,
  duracion,
  parseCoords,
  coordsLocales,
  api,
  obtenerFechaInicialModo,
  esFichaCompleta,
} from '@/lib/utils';

// Code-splitting por módulo y modal (reduce el bundle inicial en >60% y evita cargar ExcelJS al arranque)
const CoordinateAuditTab = lazy(() =>
  import('@/features/catalogo/CoordinateAuditTab').then((m) => ({ default: m.CoordinateAuditTab }))
);
const HistoryAnalyticsTab = lazy(() =>
  import('@/features/rutas/HistoryAnalyticsTab').then((m) => ({ default: m.HistoryAnalyticsTab }))
);
const AdminTeamTab = lazy(() =>
  import('@/features/equipo/AdminTeamTab').then((m) => ({ default: m.AdminTeamTab }))
);
const ExecutiveDashboardTab = lazy(() =>
  import('@/features/reportes/ExecutiveDashboardTab').then((m) => ({
    default: m.ExecutiveDashboardTab,
  }))
);
const AperturasModule = lazy(() =>
  import('@/features/aperturas/AperturasModule').then((m) => ({ default: m.AperturasModule }))
);
const AgendaModule = lazy(() =>
  import('@/features/agenda/AgendaModule').then((m) => ({ default: m.AgendaModule }))
);
const BitacoraGeneratorModal = lazy(() =>
  import('@/features/rutas/BitacoraGeneratorModal').then((m) => ({
    default: m.BitacoraGeneratorModal,
  }))
);
const EngineerProfileModal = lazy(() =>
  import('@/features/equipo/EngineerProfileModal').then((m) => ({
    default: m.EngineerProfileModal,
  }))
);
const AuthScreen = lazy(() =>
  import('@/features/auth/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const NewStoreModal = lazy(() =>
  import('@/features/catalogo/NewStoreModal').then((m) => ({ default: m.NewStoreModal }))
);

function leerSesionCacheada() {
  try {
    const raw = localStorage.getItem('sb-dldttdqpcpdtribtgzsa-auth-token');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const user = parsed?.user || parsed?.currentSession?.user || null;
    if (user?.email) return user;
  } catch {}
  return null;
}

const BOOTSTRAP_CACHE_KEY = 'ruteo.bootstrap.v1';

function leerBootstrapCache() {
  try {
    const raw = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {}
  return null;
}

function actualizarHistorialEnBootstrapCache(nuevoHistorial) {
  if (!Array.isArray(nuevoHistorial)) return;
  try {
    const prev = leerBootstrapCache() || {};
    localStorage.setItem(
      BOOTSTRAP_CACHE_KEY,
      JSON.stringify({
        ...prev,
        ts: Date.now(),
        historial: nuevoHistorial.slice(0, 120),
      })
    );
  } catch {}
}

function buscarRutaEnHistorial(historial, { fecha, ingeniero, tipo = 'comprobacion' }) {
  if (!Array.isArray(historial) || !fecha) return null;
  return (
    historial.find((h) => {
      const coincideIng = !h.ingeniero || !ingeniero || h.ingeniero === ingeniero;
      const tipoRuta = h.tipo || 'comprobacion';
      return h.fecha === fecha && coincideIng && tipoRuta === tipo;
    }) || null
  );
}

/**
 * Busca la mejor ruta inicial al abrir o recargar la app:
 * 1) Hoy en Comprobación -> 2) Hoy en Anticipo ->
 * 3) Primer día guardado de la semana actual en Comprobación ->
 * 4) Primer día guardado de la semana actual en Anticipo ->
 * 5) Primer día guardado de la semana de Anticipo siguiente.
 */
function buscarRutaInicialSemana(historial, ingeniero) {
  let varianteComp = 'lun_dom';
  let varianteAnt = 'ciclo_neto';
  try {
    varianteComp = localStorage.getItem('neto_variante_comprobacion') || 'lun_dom';
    varianteAnt = localStorage.getItem('neto_variante_anticipo') || 'ciclo_neto';
  } catch {}

  const { fechaInicial, ciclo: cicloComp } = obtenerFechaInicialModo('comprobacion', {
    variante: varianteComp,
  });
  const fechaHoy = hoy();

  if (!Array.isArray(historial) || !historial.length) {
    return { fechaInicial, guardada: null };
  }

  const guardadaCompHoy = buscarRutaEnHistorial(historial, {
    fecha: fechaInicial,
    ingeniero,
    tipo: 'comprobacion',
  });
  if (guardadaCompHoy) return { fechaInicial, guardada: guardadaCompHoy };

  const guardadaAntHoy = buscarRutaEnHistorial(historial, {
    fecha: fechaHoy,
    ingeniero,
    tipo: 'anticipo',
  });
  if (guardadaAntHoy) return { fechaInicial, guardada: guardadaAntHoy };

  const guardadaCompSemana =
    (cicloComp?.dias || [])
      .map((d) =>
        buscarRutaEnHistorial(historial, {
          fecha: d.fecha,
          ingeniero,
          tipo: 'comprobacion',
        })
      )
      .find(Boolean) || null;
  if (guardadaCompSemana) return { fechaInicial, guardada: guardadaCompSemana };

  const guardadaAntSemanaActual =
    (cicloComp?.dias || [])
      .map((d) =>
        buscarRutaEnHistorial(historial, {
          fecha: d.fecha,
          ingeniero,
          tipo: 'anticipo',
        })
      )
      .find(Boolean) || null;
  if (guardadaAntSemanaActual) return { fechaInicial, guardada: guardadaAntSemanaActual };

  const { ciclo: cicloAnt } = obtenerFechaInicialModo('anticipo', { variante: varianteAnt });
  const guardadaAntSiguiente =
    (cicloAnt?.dias || [])
      .map((d) =>
        buscarRutaEnHistorial(historial, {
          fecha: d.fecha,
          ingeniero,
          tipo: 'anticipo',
        })
      )
      .find(Boolean) || null;

  return { fechaInicial, guardada: guardadaAntSiguiente };
}

function firmaPuntosRuta(puntos) {
  if (!Array.isArray(puntos) || puntos.length < 2) return '';
  return puntos
    .map((p) => {
      const lat = Number(p?.lat);
      const lng = Number(p?.lng);
      return Number.isFinite(lat) && Number.isFinite(lng)
        ? `${lat.toFixed(5)},${lng.toFixed(5)}`
        : 'nan';
    })
    .join('|');
}

function tramosValidosConPolyline(tramos, puntos) {
  if (!Array.isArray(tramos) || !Array.isArray(puntos) || puntos.length < 2) return false;
  if (tramos.length !== puntos.length - 1) return false;
  return tramos.every((t) => t && (t.km === 0 || Boolean(t.polyline)));
}

function construirPuntosParaFirma(rutaObj, baseTienda, porNombre) {
  const pts = [];
  if (rutaObj.baseInicio && baseTienda) pts.push(baseTienda);
  (rutaObj.paradas || []).forEach((p) => {
    const info = porNombre?.get?.(p.nombre);
    pts.push({ ...(info || {}), ...p });
  });
  if (rutaObj.baseFin && baseTienda && ((rutaObj.paradas || []).length > 0 || !rutaObj.baseInicio)) {
    pts.push(baseTienda);
  }
  return pts;
}

function ModuleSkeleton() {
  return (
    <div className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-6 w-44 rounded-lg" />
          <Skeleton className="h-3.5 w-64 rounded-md" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Skeleton className="h-22 rounded-xl" />
        <Skeleton className="h-22 rounded-xl" />
        <Skeleton className="h-22 rounded-xl" />
        <Skeleton className="h-22 rounded-xl" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Valores iniciales por defecto para los parámetros de cálculo de costos operativos.
 */
const AJUSTES_DEF = {
  kmPorLitro: 12.5,
  precioLitro: 23.99,
  base: '',
  separador: 'tab',
  incluirFecha: false,
  incluirTotal: false,
};

function rutaVacia(fecha = null, tipo = 'comprobacion') {
  const fechaDef = fecha || obtenerFechaInicialModo('comprobacion').fechaInicial;
  return {
    id: null,
    fecha: fechaDef,
    tipo,
    nombre: '',
    paradas: [],
    baseInicio: true,
    baseFin: true,
  };
}

export default function App() {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('ruteo.theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('ruteo.theme', dark ? 'dark' : 'light');
    // Sincronizar color de barra de estado nativa en iOS Safari / Android Chrome
    const color = dark ? '#0b1120' : '#f1f5f9';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute('content', color);
    });
  }, [dark]);

  const bootCache = useMemo(() => leerBootstrapCache(), []);
  const [mapsKey, setMapsKey] = useState(
    () => bootCache?.mapsKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [tiendasRaw, setTiendasRaw] = useState(() => bootCache?.tiendas || []);
  const [ingenieros, setIngenieros] = useState(() => bootCache?.ingenieros || []);
  const [ingenieroActivo, setIngenieroActivo] = useState(
    () => localStorage.getItem('ruteo.ingeniero') || INGENIEROS[0]
  );
  const [historial, setHistorial] = useState(() => bootCache?.historial || []);
  const [motor, setMotor] = useState(null);
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const cachedUser = useMemo(() => leerSesionCacheada(), []);
  const [userSession, setUserSession] = useState(() => cachedUser);
  // Si ya hay sesión guardada en localStorage, arranca en 0ms sin bloquear en pantalla de carga
  const [authLoading, setAuthLoading] = useState(() => !cachedUser);
  const [tab, setTab] = useState('ruta');
  const [mobileTab, setMobileTab] = useState('panel'); // 'panel' | 'mapa'
  const [railCollapsed, setRailCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ruteo.railCollapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleRail = useCallback(() => {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ruteo.railCollapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);
  const [bitacoraOpen, setBitacoraOpen] = useState(false);
  const [modoModalBitacora, setModoModalBitacora] = useState('ambas');
  const [ajustes, setAjustes] = useState(() => ({
    ...AJUSTES_DEF,
    ...JSON.parse(localStorage.getItem('ruteo.ajustes') || '{}'),
  }));

  // Hidratación síncrona (0 ms) de la ruta del día desde borrador sin guardar o bootCache
  const estadoInicialRuta = useMemo(() => {
    const { fechaInicial, ciclo } = obtenerFechaInicialModo('comprobacion');
    try {
      const borrador = JSON.parse(localStorage.getItem('ruteo.borrador') || 'null');
      const esBorradorSinGuardar =
        borrador &&
        !borrador.id &&
        Array.isArray(borrador.paradas) &&
        borrador.paradas.length > 0 &&
        borrador.fecha === fechaInicial &&
        ciclo.dias.some((d) => d.fecha === borrador.fecha) &&
        (borrador.tipo || 'comprobacion') === 'comprobacion';
      if (esBorradorSinGuardar) {
        return {
          modo: 'comprobacion',
          ruta: { ...rutaVacia(fechaInicial, 'comprobacion'), ...borrador, tipo: 'comprobacion' },
          tramos: [],
          tramosFirma: '',
          desdeBorrador: true,
        };
      }
    } catch {}

    const ingInicial = localStorage.getItem('ruteo.ingeniero') || INGENIEROS[0];
    const histCache = Array.isArray(bootCache?.historial) ? bootCache.historial : [];
    const { guardada } = buscarRutaInicialSemana(histCache, ingInicial);

    if (guardada) {
      const tiendasCache = Array.isArray(bootCache?.tiendas)
        ? bootCache.tiendas.map((t) => ({ ...t, ...parseCoords(t.coords) }))
        : [];
      const mapaCache = new Map(tiendasCache.map((t) => [t.nombre, t]));
      const rutaHidratada = {
        id: guardada.id,
        fecha: guardada.fecha,
        tipo: guardada.tipo || 'comprobacion',
        nombre: guardada.nombre || '',
        paradas: (guardada.paradas || []).map((p) => {
          if (p.temporal) return p;
          return mapaCache.get(p.nombre) || p;
        }),
        baseInicio: guardada.baseInicio !== false,
        baseFin: guardada.baseFin !== false,
      };
      const baseNombre = guardada.baseNombre || ajustes.base;
      const ingNormCache = (ingInicial || '').toUpperCase().trim();
      const baseCache =
        (baseNombre ? mapaCache.get(baseNombre) : null) ||
        tiendasCache.find(
          (t) =>
            t.nombre.toUpperCase().includes('RESGUARDO') &&
            (t.ingeniero || '').toUpperCase().trim() === ingNormCache
        ) ||
        tiendasCache.find((t) => !t.nombre.toUpperCase().includes('RESGUARDO')) ||
        null;
      const ptsCache = construirPuntosParaFirma(rutaHidratada, baseCache, mapaCache);
      const tramosCache = Array.isArray(guardada.tramos) ? guardada.tramos : [];
      const firma = tramosValidosConPolyline(tramosCache, ptsCache)
        ? firmaPuntosRuta(ptsCache)
        : '';
      return {
        modo: rutaHidratada.tipo,
        ruta: rutaHidratada,
        tramos: tramosCache,
        tramosFirma: firma,
        desdeBorrador: false,
      };
    }

    return {
      modo: 'comprobacion',
      ruta: rutaVacia(fechaInicial, 'comprobacion'),
      tramos: [],
      tramosFirma: '',
      desdeBorrador: false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [modoOperativo, setModoOperativo] = useState(estadoInicialRuta.modo);
  const [bootstrapFreshSeq, setBootstrapFreshSeq] = useState(0);
  const usuarioEditoRutaRef = useRef(estadoInicialRuta.desdeBorrador);
  const lastSyncedIngRef = useRef(ingenieroActivo);
  const [newStoreModalOpen, setNewStoreModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [isOnboardingMode, setIsOnboardingMode] = useState(false);
  const onboardingCheckedRef = useRef(false);

  const [ruta, setRuta] = useState(estadoInicialRuta.ruta);
  const [undoStack, setUndoStack] = useState([]);
  const [tramos, setTramos] = useState(estadoInicialRuta.tramos);
  const tramosRef = useRef(estadoInicialRuta.tramos);
  tramosRef.current = tramos;
  const tramosFirmaRef = useRef(estadoInicialRuta.tramosFirma);
  const [calculando, setCalculando] = useState(false);
  const [visitasCampo, setVisitasCampo] = useState([]);
  const [hoveredLegIdx, setHoveredLegIdx] = useState(null);
  const visitasCacheRef = useRef(new Map());

  useEffect(() => {
    setHoveredLegIdx(null);
  }, [ruta.fecha, ruta.paradas.length, modoOperativo]);

  useEffect(() => {
    if (!userSession || !ruta.fecha || !ingenieroActivo) {
      setVisitasCampo((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const cacheKey = `${ruta.fecha}|${ingenieroActivo}`;
    const cached = visitasCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.ts < 60_000) {
      setVisitasCampo((prev) => (prev.length === 0 && cached.rows.length === 0 ? prev : cached.rows));
      return;
    }
    let activo = true;
    const qs = new URLSearchParams({ fecha: ruta.fecha, ingeniero: ingenieroActivo });
    api('GET', `/api/visitas-campo?${qs.toString()}`)
      .then((rows) => {
        if (!activo) return;
        const lista = Array.isArray(rows) ? rows : [];
        visitasCacheRef.current.set(cacheKey, { ts: Date.now(), rows: lista });
        setVisitasCampo((prev) => (prev.length === 0 && lista.length === 0 ? prev : lista));
      })
      .catch(() => {
        if (activo) setVisitasCampo((prev) => (prev.length === 0 ? prev : []));
      });
    return () => {
      activo = false;
    };
  }, [userSession, ruta.fecha, ingenieroActivo]);

  const [sel, setSel] = useState(null);
  const [autoSaveOnPaste, setAutoSaveOnPaste] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [detourDialog, setDetourDialog] = useState({
    open: false,
    lat: null,
    lng: null,
    nombre: 'DESVÍO',
  });
  const [confirmDialog, setConfirmDialog] = useState({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirmar',
    destructive: false,
    onConfirm: null,
  });

  const [toastState, setToastState] = useState(null);
  const toastTimer = useRef(null);
  const searchInputRef = useRef(null);

  const toast = useCallback((msg, tipo = 'ok') => {
    setToastState({ msg, tipo });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState(null), tipo === 'err' ? 4200 : 2400);
  }, []);

  const tiendas = useMemo(
    () => tiendasRaw.map((t) => ({ ...t, ...parseCoords(t.coords) })),
    [tiendasRaw]
  );
  const porNombre = useMemo(() => new Map(tiendas.map((t) => [t.nombre, t])), [tiendas]);

  // La base (RESGUARDO) se asigna estrictamente según el propietario en el efecto de perfilActivo más abajo.

  useEffect(() => {
    localStorage.setItem('ruteo.ajustes', JSON.stringify(ajustes));
  }, [ajustes]);

  useEffect(() => {
    localStorage.setItem('ruteo.borrador', JSON.stringify(ruta));
  }, [ruta]);

  useEffect(() => {
    localStorage.setItem('ruteo.ingeniero', ingenieroActivo);
  }, [ingenieroActivo]);

  // Determinar si el usuario logueado es Administrador (Herwing)
  const isAdmin = useMemo(() => {
    if (!userSession?.email) return false;
    const email = userSession.email.toLowerCase().trim();
    return (
      email === 'herwing.eduardova@soyneto.com' ||
      email.includes('herwing') ||
      userSession?.user_metadata?.rol === 'admin'
    );
  }, [userSession]);

  // Escuchar sesión de Supabase Auth (con timeout de seguridad de 2.5s para nunca congelar el arranque)
  useEffect(() => {
    let active = true;
    const safetyTimer = setTimeout(() => {
      if (active) setAuthLoading(false);
    }, 2500);

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) return;
        const u = session?.user || null;
        if (u?.email) {
          setUserSession(u);
          setSupabaseConnected(true);
          const email = u.email.toLowerCase().trim();
          if (email.includes('herwing')) {
            setIngenieroActivo('HERWING EDUARDO VAZQUEZ MACIAS');
          } else if (u.user_metadata?.nombre) {
            setIngenieroActivo(u.user_metadata.nombre);
          }
        } else if (!session) {
          setUserSession(null);
        }
      })
      .catch((err) => {
        console.warn('Error verificando sesión Supabase:', err.message);
      })
      .finally(() => {
        clearTimeout(safetyTimer);
        if (active) setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const u = session?.user || null;
      setUserSession(u);
      if (u?.email) {
        setSupabaseConnected(true);
        if (u.email.includes('herwing')) {
          setIngenieroActivo('HERWING EDUARDO VAZQUEZ MACIAS');
        } else if (u.user_metadata?.nombre) {
          setIngenieroActivo(u.user_metadata.nombre);
        }
      }
      setAuthLoading(false);
    });

    return () => {
      active = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  // Sincronizar automáticamente la ficha vehicular del ingeniero logueado
  useEffect(() => {
    if (!userSession?.email || !ingenieros.length) return;
    const cleanEmail = userSession.email.toLowerCase().trim();

    if (cleanEmail.includes('herwing')) {
      const p = ingenieros.find((i) => i.nombre.includes('HERWING'));
      if (p) {
        setIngenieroActivo(p.nombre);
        if (p.base_nombre && porNombre.has(p.base_nombre)) {
          setAjustes((a) => ({ ...a, base: p.base_nombre }));
        }
      }
      return;
    }

    const match =
      ingenieros.find((i) => i.email && i.email.toLowerCase().trim() === cleanEmail) ||
      ingenieros.find((i) => i.auth_id && i.auth_id === userSession.id) ||
      (userSession.user_metadata?.nombre
        ? ingenieros.find(
            (i) => i.nombre.toUpperCase() === userSession.user_metadata.nombre.toUpperCase()
          )
        : null);

    if (match) {
      setIngenieroActivo(match.nombre);
      setAjustes((a) => ({
        ...a,
        kmPorLitro: Number(match.rendimiento) || a.kmPorLitro,
        precioLitro: Number(match.costo_litro) || a.precioLitro,
        base: match.base_nombre && porNombre.has(match.base_nombre) ? match.base_nombre : a.base,
      }));
    }
  }, [userSession, ingenieros, porNombre]);

  // Perfil del ingeniero actualmente conectado
  const perfilActivo = useMemo(() => {
    if (!ingenieros.length) return null;
    const cleanEmail = userSession?.email?.toLowerCase().trim();
    return (
      (cleanEmail ? ingenieros.find((i) => i.email && i.email.toLowerCase().trim() === cleanEmail) : null) ||
      (userSession?.id ? ingenieros.find((i) => i.auth_id === userSession.id) : null) ||
      ingenieros.find((i) => i.nombre === ingenieroActivo) ||
      ingenieros[0]
    );
  }, [ingenieros, ingenieroActivo, userSession]);

  // Guardián estricto de RESGUARDO por propietario: jamás asignar el RESGUARDO de otro ingeniero
  useEffect(() => {
    if (!tiendas.length) return;
    const ingNorm = (perfilActivo?.nombre || ingenieroActivo || '').toUpperCase().trim();
    const baseActualObj = ajustes.base ? porNombre.get(ajustes.base) : null;
    const esResguardoAjeno = Boolean(
      baseActualObj &&
        baseActualObj.nombre.toUpperCase().includes('RESGUARDO') &&
        baseActualObj.ingeniero &&
        ingNorm &&
        baseActualObj.ingeniero.toUpperCase().trim() !== ingNorm
    );

    // 1. Si el perfil tiene base_nombre asignado y existe en catálogo, asegurar que no quede pegado un resguardo ajeno ni vacío
    if (
      perfilActivo?.base_nombre &&
      porNombre.has(perfilActivo.base_nombre) &&
      (!ajustes.base || !baseActualObj || esResguardoAjeno)
    ) {
      setAjustes((a) => ({ ...a, base: perfilActivo.base_nombre }));
      return;
    }

    // 2. Si la base actual no existe o pertenece a otro ingeniero, buscar ÚNICAMENTE su propio RESGUARDO o un hub público (CEDIS/CROSS DOCK)
    if (!ajustes.base || !baseActualObj || (!isAdmin && esResguardoAjeno)) {
      const miResguardo = tiendas.find(
        (t) =>
          t.nombre.toUpperCase().includes('RESGUARDO') &&
          ingNorm &&
          (t.ingeniero || '').toUpperCase().trim() === ingNorm
      );
      const hubPublico = tiendas.find(
        (t) =>
          !t.nombre.toUpperCase().includes('RESGUARDO') &&
          (t.nombre.toUpperCase().includes('CEDIS') || t.nombre.toUpperCase().includes('CROSS'))
      );
      const def = (miResguardo || hubPublico || tiendas.find((t) => !t.nombre.toUpperCase().includes('RESGUARDO')))?.nombre || '';
      if (def && def !== ajustes.base) {
        setAjustes((a) => ({ ...a, base: def }));
      }
    }
  }, [tiendas, porNombre, ajustes.base, perfilActivo, ingenieroActivo, isAdmin]);

  const perfilCompleto = useMemo(() => {
    return esFichaCompleta(perfilActivo);
  }, [perfilActivo]);

  // Disparar onboarding guiado una sola vez si la ficha vehicular está incompleta
  useEffect(() => {
    if (!authLoading && userSession && ingenieros.length > 0 && !onboardingCheckedRef.current) {
      onboardingCheckedRef.current = true;
      if (!perfilCompleto) {
        setIsOnboardingMode(true);
        setProfileModalOpen(true);
      }
    }
  }, [authLoading, userSession, ingenieros, perfilCompleto]);

  useEffect(() => {
    // Arranque unificado en 1 sola petición HTTP (GET /api/bootstrap) con fallback resiliente
    api('GET', '/api/bootstrap')
      .then(async (boot) => {
        const cfg = boot?.config || {};
        let finalTiendas = Array.isArray(boot?.tiendas) && boot.tiendas.length > 0 ? boot.tiendas : null;
        if (!finalTiendas) {
          const { data } = await supabase.from('tiendas').select('*');
          if (data && data.length) finalTiendas = data;
        }

        let finalIng = Array.isArray(boot?.ingenieros) && boot.ingenieros.length > 0 ? boot.ingenieros : null;
        if (!finalIng) {
          const { data } = await supabase
            .from('ingenieros')
            .select(
              'id,nombre,puesto,no_empleado,tarjeta_gasolina,automovil,placas,serie,ceco,region,rendimiento,costo_litro,base_nombre,domicilio_direccion,domicilio_link,km_inicial_ultimo,updated_at,auth_id,email,rol,region_id,base_tienda_id,telegram_id'
            );
          if (data && data.length) finalIng = data;
        }

        let finalHist =
          Array.isArray(boot?.historial) && boot.historial.length > 0 ? boot.historial : null;
        if (!finalHist) {
          const { data: hData } = await supabase
            .from('rutas_historial')
            .select('*')
            .order('fecha', { ascending: false })
            .limit(150);
          if (hData && hData.length) {
            finalHist = hData.map((r) => ({
              id: r.uuid || String(r.id),
              fecha: r.fecha,
              nombre: r.nombre || '',
              tipo: r.tipo || 'comprobacion',
              ingeniero: r.ingeniero || '',
              baseNombre: r.base_nombre || '',
              paradas: r.paradas || [],
              tramos: r.tramos || [],
              baseInicio: r.base_inicio ?? true,
              baseFin: r.base_fin ?? true,
              totalKm: Number(r.total_km || 0),
              litros: Number(r.litros || 0),
              segundos: Number(r.duracion_segundos || 0),
              costo: Number(r.costo || 0),
              guardadoEn: r.created_at,
            }));
          }
        }

        const resolvedMapsKey = cfg?.mapsKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
        setMapsKey(resolvedMapsKey);
        setMotor(cfg?.motor || { motor: 'routes' });
        setSupabaseConnected(true);
        if (finalTiendas?.length) setTiendasRaw(finalTiendas);
        if (finalHist?.length) setHistorial(finalHist);
        if (finalIng?.length) setIngenieros(finalIng);
        setBootstrapFreshSeq((n) => n + 1);

        // Guardar snapshot SWR en localStorage para arranque instantáneo (<50ms) en la próxima visita
        try {
          const prevCache = leerBootstrapCache() || {};
          localStorage.setItem(
            BOOTSTRAP_CACHE_KEY,
            JSON.stringify({
              ts: Date.now(),
              mapsKey: resolvedMapsKey || prevCache.mapsKey || '',
              tiendas: finalTiendas?.length ? finalTiendas : prevCache.tiendas || [],
              ingenieros: finalIng?.length ? finalIng : prevCache.ingenieros || [],
              historial: finalHist?.length
                ? finalHist.slice(0, 120)
                : prevCache.historial || [],
            })
          );
        } catch {}

        if (!localStorage.getItem('ruteo.ajustes')) {
          setAjustes((a) => ({
            ...a,
            kmPorLitro: cfg?.kmPorLitro || 12.5,
            precioLitro: cfg?.precioLitro || 23.99,
          }));
        }
      })
      .catch((e) => toast('Error iniciando: ' + e.message, 'err'));
  }, [toast]);

  useEffect(() => {
    if (!porNombre.size) return;
    setRuta((r) => ({
      ...r,
      paradas: r.paradas.map((p) => {
        if (p.temporal) return p;
        const t = porNombre.get(p.nombre);
        return t ? { nombre: t.nombre, lat: t.lat, lng: t.lng } : { ...p, perdida: true };
      }),
    }));
  }, [porNombre]);

  const baseTienda = useMemo(() => porNombre.get(ajustes.base) || null, [porNombre, ajustes.base]);

  const puntosRuta = useMemo(() => {
    const pts = [];
    if (ruta.baseInicio && baseTienda) {
      pts.push({ ...baseTienda, tipo: 'base' });
    }
    ruta.paradas.forEach((p, idx) => {
      const infoTienda = porNombre.get(p.nombre);
      pts.push({ ...(infoTienda || {}), ...p, tipo: 'parada', idx });
    });
    if (ruta.baseFin && baseTienda && (ruta.paradas.length > 0 || !ruta.baseInicio)) {
      pts.push({ ...baseTienda, tipo: 'base' });
    }
    return pts;
  }, [ruta, baseTienda, porNombre]);

  const calcSeq = useRef(0);
  useEffect(() => {
    if (puntosRuta.length < 2) {
      tramosFirmaRef.current = '';
      setTramos([]);
      setCalculando(false);
      return;
    }
    const firmaActual = firmaPuntosRuta(puntosRuta);
    // Si los tramos ya cargados (desde historial o caché) coinciden con estas coordenadas y traen polyline, evitar POST /api/ruta
    if (tramosFirmaRef.current === firmaActual && tramosValidosConPolyline(tramosRef.current, puntosRuta)) {
      setCalculando(false);
      return;
    }
    const seq = ++calcSeq.current;
    setCalculando(true);
    const timer = setTimeout(() => {
      api('POST', '/api/ruta', {
        puntos: puntosRuta.map((p) => ({ lat: p.lat, lng: p.lng })),
      })
        .then((res) => {
          if (seq !== calcSeq.current) return;
          const nuevosTramos = res.tramos || [];
          tramosFirmaRef.current = firmaActual;
          setTramos(nuevosTramos);
          if (res.motor) setMotor(res.motor);
        })
        .catch((e) => {
          if (seq === calcSeq.current) toast('Error calculando tramos: ' + e.message, 'err');
        })
        .finally(() => {
          if (seq === calcSeq.current) setCalculando(false);
        });
    }, 90);
    return () => clearTimeout(timer);
  }, [puntosRuta, toast]);

  const totales = useMemo(() => {
    const km = tramos.reduce((s, t) => s + (t.km || 0), 0);
    const seg = tramos.reduce((s, t) => s + (t.segundos || 0), 0);
    const litros = km / (Number(ajustes.kmPorLitro) || 12.5);
    const costo = litros * (Number(ajustes.precioLitro) || 23.99);
    return { km, seg, litros, costo };
  }, [tramos, ajustes.kmPorLitro, ajustes.precioLitro]);

  const filasExcel = useMemo(() => {
    const filas = [];
    for (let i = 0; i < puntosRuta.length - 1; i++) {
      const t = tramos[i];
      const fila = [puntosRuta[i].nombre, puntosRuta[i + 1].nombre, t ? t.km : '…'];
      if (ajustes.incluirFecha) fila.unshift(fechaMX(ruta.fecha));
      filas.push(fila);
    }
    if (ajustes.incluirTotal && filas.length > 0) {
      const fila = ['TOTAL', '', totales.km];
      if (ajustes.incluirFecha) fila.unshift('');
      filas.push(fila);
    }
    return filas;
  }, [puntosRuta, tramos, ajustes.incluirFecha, ajustes.incluirTotal, ruta.fecha, totales.km]);

  const mutarRuta = useCallback((updater, opts = {}) => {
    if (!opts.esSistema) {
      usuarioEditoRutaRef.current = true;
    }
    setRuta((prev) => {
      if (!opts.sinUndo) {
        setUndoStack((u) => [...u.slice(-60), prev]);
      }
      return typeof updater === 'function' ? updater(prev) : updater;
    });
  }, []);

  const deshacer = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) {
        toast('Nada que deshacer');
        return u;
      }
      const last = u[u.length - 1];
      setRuta(last);
      toast('Cambio deshecho');
      return u.slice(0, -1);
    });
  }, [toast]);

  const agregarTienda = useCallback(
    (t) => {
      if (!t) return;
      mutarRuta((r) => ({
        ...r,
        paradas: [...r.paradas, { nombre: t.nombre, lat: t.lat, lng: t.lng }],
      }));
      toast(`${t.nombre} agregada`);
    },
    [mutarRuta, toast]
  );

  const agregarLoteTiendas = useCallback(
    (lista) => {
      if (!lista?.length) return;
      mutarRuta((r) => ({
        ...r,
        paradas: [
          ...r.paradas,
          ...lista.map((t) => ({ nombre: t.nombre, lat: t.lat, lng: t.lng })),
        ],
      }));
      toast(`${lista.length} tiendas agregadas`);
    },
    [mutarRuta, toast]
  );

  const toggleParadaMapa = useCallback(
    (nombre) => {
      const t = porNombre.get(nombre);
      if (!t) return;
      const idx = ruta.paradas.findIndex((p) => p.nombre === nombre && !p.temporal);
      if (idx >= 0) {
        mutarRuta((r) => ({
          ...r,
          paradas: r.paradas.filter((_, i) => i !== idx),
        }));
        toast(`${nombre} quitada`);
      } else {
        agregarTienda(t);
      }
    },
    [porNombre, ruta.paradas, mutarRuta, agregarTienda, toast]
  );

  const agregarDesvio = useCallback(
    async (textoOCoords) => {
      try {
        const c =
          typeof textoOCoords === 'string'
            ? coordsLocales(textoOCoords) || (await api('POST', '/api/coords', { texto: textoOCoords }))
            : textoOCoords;
        setDetourDialog({
          open: true,
          lat: c.lat,
          lng: c.lng,
          nombre: (c.nombre || 'DESVÍO').trim().toUpperCase(),
          link: c.link || '',
        });
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    [toast]
  );

  const agregarParadaPoi = useCallback(
    ({ nombre, lat, lng, link }) => {
      const cleanName = (nombre || '').trim().toUpperCase();
      if (!cleanName || lat == null || lng == null) return;
      mutarRuta((r) => ({
        ...r,
        paradas: [
          ...r.paradas,
          { nombre: cleanName, lat, lng, temporal: true, ...(link ? { link } : {}) },
        ],
      }));
      toast(`Lugar agregado a la ruta: ${cleanName}`);
    },
    [mutarRuta, toast]
  );

  const confirmarDesvio = useCallback(() => {
    const nombre = (detourDialog.nombre || '').trim().toUpperCase();
    if (!nombre || detourDialog.lat == null) return;
    mutarRuta((r) => ({
      ...r,
      paradas: [
        ...r.paradas,
        {
          nombre,
          lat: detourDialog.lat,
          lng: detourDialog.lng,
          temporal: true,
          ...(detourDialog.link ? { link: detourDialog.link } : {}),
        },
      ],
    }));
    setDetourDialog({ open: false, lat: null, lng: null, nombre: 'DESVÍO', link: '' });
    toast(`Desvío agregado: ${nombre}`);
  }, [detourDialog, mutarRuta, toast]);

  const optimizarRuta = useCallback(async () => {
    const tieneOrigenPernocta = !ruta.baseInicio && Boolean(ruta.paradas[0]?.desdePernocta);
    const paradasAOptimizar = tieneOrigenPernocta ? ruta.paradas.slice(1) : ruta.paradas;

    if (paradasAOptimizar.length < (tieneOrigenPernocta ? 2 : 3)) {
      return toast(
        tieneOrigenPernocta
          ? 'Agrega al menos 2 paradas después del hotel para optimizar'
          : 'Agrega al menos 3 paradas para optimizar'
      );
    }

    const origen = tieneOrigenPernocta
      ? { lat: ruta.paradas[0].lat, lng: ruta.paradas[0].lng }
      : ruta.baseInicio && baseTienda
        ? { lat: baseTienda.lat, lng: baseTienda.lng }
        : null;
    const destino = ruta.baseFin && baseTienda ? { lat: baseTienda.lat, lng: baseTienda.lng } : null;
    try {
      const { orden } = await api('POST', '/api/optimizar', {
        origen,
        destino,
        paradas: paradasAOptimizar,
      });
      mutarRuta((r) => {
        if (tieneOrigenPernocta) {
          const basePernocta = r.paradas[0];
          const resto = r.paradas.slice(1);
          return {
            ...r,
            paradas: [basePernocta, ...orden.map((i) => resto[i])],
          };
        }
        return {
          ...r,
          paradas: orden.map((i) => r.paradas[i]),
        };
      });
      toast('Orden optimizado');
    } catch (e) {
      toast(e.message, 'err');
    }
  }, [ruta, baseTienda, mutarRuta, toast]);

  const copiarExcel = useCallback(async () => {
    if (!filasExcel.length) return toast('Agrega al menos una parada');
    const sep = ajustes.separador === 'coma' ? ',' : '\t';
    const texto = filasExcel.map((f) => f.join(sep)).join('\n');
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: texto });
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(`Copiado: ${filasExcel.length} filas, ${totales.km} km`);
  }, [filasExcel, ajustes.separador, totales, toast]);

  const copiarWhatsApp = useCallback(async () => {
    if (!puntosRuta.length) return;
    const linkMaps =
      'https://www.google.com/maps/dir/' + puntosRuta.map((p) => `${p.lat},${p.lng}`).join('/');
    const resumen = [
      `*Ruta ${fechaMX(ruta.fecha)}*${ruta.nombre ? ` · ${ruta.nombre}` : ''}`,
      `Recorrido: ${puntosRuta.map((p) => p.nombre).join(' → ')}`,
      `Distancia: ${totales.km} km (${duracion(totales.seg)})`,
      `Combustible estimado: ${pesos(totales.costo)} (${totales.litros.toFixed(1)} L)`,
      `Mapa: ${linkMaps}`,
    ].join('\n');
    await navigator.clipboard.writeText(resumen);
    toast('Resumen copiado');
  }, [puntosRuta, ruta.fecha, ruta.nombre, totales, toast]);

  const cargarRutaDeHistorial = useCallback(
    (h, nuevaFecha = null, opts = {}) => {
      const paradasResueltas = (h.paradas || []).map((p) => {
        if (p.temporal) return p;
        const t = porNombre.get(p.nombre);
        return t || p;
      });
      const rutaNueva = {
        id: nuevaFecha ? null : h.id,
        fecha: nuevaFecha || h.fecha,
        tipo: h.tipo || 'comprobacion',
        nombre: h.nombre || '',
        paradas: paradasResueltas,
        baseInicio: h.baseInicio !== false,
        baseFin: h.baseFin !== false,
      };
      const baseEfectiva = (h.baseNombre ? porNombre.get(h.baseNombre) : null) || baseTienda;
      const ptsEsperados = construirPuntosParaFirma(rutaNueva, baseEfectiva, porNombre);

      if (Array.isArray(h.tramos) && h.tramos.length > 0 && !nuevaFecha) {
        tramosFirmaRef.current = tramosValidosConPolyline(h.tramos, ptsEsperados)
          ? firmaPuntosRuta(ptsEsperados)
          : '';
        setTramos(h.tramos);
      } else {
        tramosFirmaRef.current = '';
      }

      mutarRuta(rutaNueva, opts);
      if (h.baseNombre) {
        setAjustes((prev) => (prev.base === h.baseNombre ? prev : { ...prev, base: h.baseNombre }));
      }
    },
    [mutarRuta, porNombre, baseTienda]
  );

  // Sincronización inicial + revalidación en caliente cuando llega /api/bootstrap fresco o cambia el ingeniero
  useEffect(() => {
    if (!porNombre.size || !ingenieroActivo) return;
    const cambioIngeniero = lastSyncedIngRef.current !== ingenieroActivo;
    if (cambioIngeniero) {
      lastSyncedIngRef.current = ingenieroActivo;
      usuarioEditoRutaRef.current = false;
    }
    // Nunca sobrescribir si el usuario ya editó o cambió de día manualmente
    if (usuarioEditoRutaRef.current) return;
    if (!historial.length) return;

    const { fechaInicial, guardada: guardadaHoy } = buscarRutaInicialSemana(
      historial,
      ingenieroActivo
    );

    if (guardadaHoy) {
      const yaCargadaIgual =
        ruta.id === guardadaHoy.id &&
        ruta.fecha === guardadaHoy.fecha &&
        ruta.paradas.length === (guardadaHoy.paradas || []).length &&
        (tramosValidosConPolyline(tramosRef.current, puntosRuta) ||
          !Array.isArray(guardadaHoy.tramos) ||
          guardadaHoy.tramos.length === 0);
      if (!yaCargadaIgual) {
        setModoOperativo(guardadaHoy.tipo || 'comprobacion');
        cargarRutaDeHistorial(guardadaHoy, null, { esSistema: true, sinUndo: true });
      }
    } else if (cambioIngeniero || ruta.paradas.length === 0) {
      tramosFirmaRef.current = '';
      setTramos([]);
      setModoOperativo('comprobacion');
      setRuta(rutaVacia(fechaInicial, 'comprobacion'));
    }
  }, [
    historial,
    porNombre,
    ingenieroActivo,
    bootstrapFreshSeq,
    cargarRutaDeHistorial,
    ruta.id,
    ruta.fecha,
    ruta.paradas.length,
    puntosRuta,
  ]);

  // Si el usuario cambió de modo o día mientras historial aún estaba cargando, poblar automáticamente al llegar
  useEffect(() => {
    if (!historial.length || !porNombre.size || !ingenieroActivo) return;
    if (ruta.id || ruta.paradas.length > 0) return;
    const guardada = buscarRutaEnHistorial(historial, {
      fecha: ruta.fecha,
      ingeniero: ingenieroActivo,
      tipo: modoOperativo,
    });
    if (guardada) {
      cargarRutaDeHistorial(guardada, null, { esSistema: true, sinUndo: true });
    }
  }, [
    historial,
    porNombre,
    ingenieroActivo,
    ruta.id,
    ruta.fecha,
    ruta.paradas.length,
    modoOperativo,
    cargarRutaDeHistorial,
  ]);

  const guardarDia = useCallback(
    async (modo = modoOperativo) => {
      if (!ruta.paradas.length) return toast('La ruta está vacía');
      if (!userSession) {
        toast('Tu sesión expiró. Inicia sesión de nuevo para guardar.', 'err');
        return;
      }
      try {
        const tipoGuardar = modo || 'comprobacion';
        const item = await api('POST', '/api/historial', {
          id: ruta.id,
          fecha: ruta.fecha,
          nombre: ruta.nombre,
          tipo: tipoGuardar,
          ingeniero: ingenieroActivo,
          baseNombre: ajustes.base,
          paradas: ruta.paradas,
          tramos,
          baseInicio: ruta.baseInicio,
          baseFin: ruta.baseFin,
          totalKm: totales.km,
          litros: Math.round(totales.litros * 100) / 100,
          segundos: totales.seg,
          costo: Math.round(totales.costo * 100) / 100,
        });
        setRuta((r) => ({ ...r, id: item.id, tipo: tipoGuardar }));
        setHistorial((prev) => {
          const siguiente = [item, ...prev.filter((x) => x.id !== item.id)].sort((a, b) =>
            String(b.fecha || '').localeCompare(String(a.fecha || ''))
          );
          actualizarHistorialEnBootstrapCache(siguiente);
          return siguiente;
        });
        toast(
          `Ruta de ${tipoGuardar === 'anticipo' ? 'Anticipo' : 'Comprobación'} guardada: ${fechaLarga(
            ruta.fecha
          )}`
        );
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    [ruta, tramos, totales, ingenieroActivo, ajustes.base, userSession, modoOperativo, toast]
  );

  const detectarPernoctaDiaAnterior = useCallback(
    (fechaTarget, modoTarget, rutaRecienGuardada = null) => {
      if (!fechaTarget) return null;
      const d = new Date(fechaTarget + 'T12:00:00');
      if (Number.isNaN(d.getTime())) return null;
      d.setDate(d.getDate() - 1);
      const fechaAnterior = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;

      let rutaPrev = null;
      if (
        rutaRecienGuardada &&
        rutaRecienGuardada.fecha === fechaAnterior &&
        (rutaRecienGuardada.tipo || 'comprobacion') === modoTarget
      ) {
        rutaPrev = rutaRecienGuardada;
      } else {
        rutaPrev = buscarRutaEnHistorial(historial, {
          fecha: fechaAnterior,
          ingeniero: ingenieroActivo,
          tipo: modoTarget,
        });
      }

      // Solo si el día anterior NO regresó a su Resguardo (baseFin === false)
      if (!rutaPrev || rutaPrev.baseFin !== false) return null;
      const paradasPrev = rutaPrev.paradas || [];
      if (!paradasPrev.length) return null;
      const ultima = paradasPrev[paradasPrev.length - 1];
      if (!ultima || ultima.lat == null || ultima.lng == null) return null;

      const regexHospedaje =
        /hotel|motel|posada|hostal|hospedaje|cabana|cabaña|suites?|inn|resort|airbnb|pernocta/i;
      const esPernocta = Boolean(ultima.temporal) || regexHospedaje.test(ultima.nombre || '');
      if (!esPernocta) return null;

      return {
        nombre: ultima.nombre,
        lat: ultima.lat,
        lng: ultima.lng,
        temporal: true,
        desdePernocta: true,
        fechaPernocta: fechaAnterior,
        ...(ultima.link ? { link: ultima.link } : {}),
      };
    },
    [historial, ingenieroActivo]
  );

  const seleccionarDiaSemana = useCallback(
    (
      fechaTarget,
      guardadoDirecto = null,
      modoOverride = null,
      silencioso = false,
      rutaRecienGuardada = null
    ) => {
      const modoTarget = modoOverride || modoOperativo;
      if (guardadoDirecto) {
        cargarRutaDeHistorial(guardadoDirecto);
        if (!silencioso) toast(`Cargada ruta guardada: ${fechaMX(fechaTarget)}`);
        return;
      }

      const guardada = buscarRutaEnHistorial(historial, {
        fecha: fechaTarget,
        ingeniero: ingenieroActivo,
        tipo: modoTarget,
      });

      if (guardada) {
        cargarRutaDeHistorial(guardada);
        if (!silencioso) toast(`Cargada ruta guardada: ${fechaMX(fechaTarget)}`);
      } else {
        tramosFirmaRef.current = '';
        setTramos([]);
        const pernocta = detectarPernoctaDiaAnterior(fechaTarget, modoTarget, rutaRecienGuardada);
        mutarRuta({
          id: null,
          fecha: fechaTarget,
          tipo: modoTarget,
          nombre: '',
          paradas: pernocta ? [pernocta] : [],
          baseInicio: !pernocta,
          baseFin: true,
        });
        if (!silencioso) {
          toast(
            pernocta
              ? `Pernocta detectada: saliendo desde ${pernocta.nombre}`
              : `Iniciando ruta para ${fechaMX(fechaTarget)}`
          );
          if (window.matchMedia?.('(pointer: fine)').matches) {
            setTimeout(() => searchInputRef.current?.focus(), 40);
          }
        }
      }
    },
    [
      historial,
      ingenieroActivo,
      modoOperativo,
      cargarRutaDeHistorial,
      detectarPernoctaDiaAnterior,
      mutarRuta,
      toast,
    ]
  );

  const cambiarModoOperativo = useCallback(
    (nuevoModo) => {
      if (nuevoModo === modoOperativo) return;
      setModoOperativo(nuevoModo);

      let variante = nuevoModo === 'comprobacion' ? 'lun_dom' : 'ciclo_neto';
      const incluirLunesOlvido = false;
      try {
        if (nuevoModo === 'comprobacion') {
          variante = localStorage.getItem('neto_variante_comprobacion') || 'lun_dom';
        } else {
          variante = localStorage.getItem('neto_variante_anticipo') || 'ciclo_neto';
          localStorage.removeItem('neto_incluir_lunes_olvido');
        }
      } catch {}

      // Preservar contexto de semana: si cambias de Comprobación -> Anticipo usa la semana actual en pantalla;
      // si vuelves de Anticipo -> Comprobación retrocede 7 días para caer en su comprobación correspondiente.
      let fechaBase = ruta.fecha || hoy();
      if (nuevoModo === 'comprobacion' && modoOperativo === 'anticipo' && ruta.fecha) {
        const d = new Date(ruta.fecha + 'T12:00:00');
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() - 7);
          fechaBase = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
            d.getDate()
          ).padStart(2, '0')}`;
        }
      }

      const { fechaInicial, ciclo } = obtenerFechaInicialModo(nuevoModo, {
        variante,
        incluirLunesOlvido,
        fechaBaseComprobacion: fechaBase,
      });

      // Si hay algún día ya guardado en esa semana para ese modo, priorizar el día inicial o el primero con datos
      const guardadaInicial = buscarRutaEnHistorial(historial, {
        fecha: fechaInicial,
        ingeniero: ingenieroActivo,
        tipo: nuevoModo,
      });
      const guardadaSemana =
        guardadaInicial ||
        ciclo.dias
          .map((d) =>
            buscarRutaEnHistorial(historial, {
              fecha: d.fecha,
              ingeniero: ingenieroActivo,
              tipo: nuevoModo,
            })
          )
          .find(Boolean) ||
        null;
      const fechaDestino = guardadaSemana?.fecha || fechaInicial;

      seleccionarDiaSemana(fechaDestino, guardadaSemana, nuevoModo, true);
      toast(
        nuevoModo === 'comprobacion'
          ? `Comprobación · ${fechaMX(fechaDestino)}`
          : `Anticipo · ${fechaMX(fechaDestino)}`
      );
    },
    [modoOperativo, ruta.fecha, historial, ingenieroActivo, seleccionarDiaSemana, toast]
  );

  const guardarYPasarSiguienteDia = useCallback(
    async (modo = modoOperativo) => {
      const rutaSnapshot = {
        ...ruta,
        tipo: modo || modoOperativo,
      };
      await guardarDia(modo);
      const d = new Date(ruta.fecha + 'T12:00:00');
      d.setDate(d.getDate() + 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const diaNum = String(d.getDate()).padStart(2, '0');
      const siguienteFecha = `${y}-${m}-${diaNum}`;

      seleccionarDiaSemana(siguienteFecha, null, modo, false, rutaSnapshot);
    },
    [guardarDia, ruta, seleccionarDiaSemana, modoOperativo]
  );

  const copiarAnticipoAComprobacion = useCallback(
    (fechaTarget) => {
      const ant = (historial || []).find((h) => {
        const coincideIng = !h.ingeniero || !ingenieroActivo || h.ingeniero === ingenieroActivo;
        return h.fecha === fechaTarget && coincideIng && h.tipo === 'anticipo';
      });

      if (!ant) {
        return toast('No hay anticipo guardado para esta fecha', 'err');
      }

      mutarRuta({
        id: null,
        fecha: fechaTarget,
        tipo: 'comprobacion',
        nombre: ant.nombre ? `${ant.nombre} (Comprobación)` : 'Comprobación de ruta',
        paradas: (ant.paradas || []).map((p) => {
          if (p.temporal) return p;
          const t = porNombre.get(p.nombre);
          return t || p;
        }),
        baseInicio: ant.baseInicio !== false,
        baseFin: ant.baseFin !== false,
      });
      toast(`Tiendas importadas de Anticipo para ${fechaMX(fechaTarget)}. Revisa paradas y odómetros.`);
    },
    [historial, ingenieroActivo, porNombre, mutarRuta, toast]
  );

  const clonarSemanaAnticipoAComprobacion = useCallback(
    async (fechasSemana = []) => {
      if (!userSession) {
        toast('Tu sesión expiró. Inicia sesión de nuevo para clonar.', 'err');
        return;
      }
      const pendientes = fechasSemana
        .map((fecha) => {
          const ant = buscarRutaEnHistorial(historial, {
            fecha,
            ingeniero: ingenieroActivo,
            tipo: 'anticipo',
          });
          const comp = buscarRutaEnHistorial(historial, {
            fecha,
            ingeniero: ingenieroActivo,
            tipo: 'comprobacion',
          });
          return ant && (ant.paradas || []).length > 0 && !comp ? ant : null;
        })
        .filter(Boolean);

      if (!pendientes.length) {
        return toast('Todos los días con Anticipo ya están en Comprobación');
      }

      try {
        const creados = await Promise.all(
          pendientes.map((ant) =>
            api('POST', '/api/historial', {
              id: null,
              fecha: ant.fecha,
              nombre: ant.nombre || '',
              tipo: 'comprobacion',
              ingeniero: ingenieroActivo,
              baseNombre: ant.baseNombre || ajustes.base,
              paradas: ant.paradas || [],
              tramos: ant.tramos || [],
              baseInicio: ant.baseInicio !== false,
              baseFin: ant.baseFin !== false,
              totalKm: Number(ant.totalKm || 0),
              litros: Number(ant.litros || 0),
              segundos: Number(ant.segundos || 0),
              costo: Number(ant.costo || 0),
            })
          )
        );

        setHistorial((prev) => {
          const idsNuevos = new Set(creados.map((c) => c.id));
          const siguiente = [...creados, ...prev.filter((x) => !idsNuevos.has(x.id))].sort((a, b) =>
            String(b.fecha || '').localeCompare(String(a.fecha || ''))
          );
          actualizarHistorialEnBootstrapCache(siguiente);
          return siguiente;
        });

        const delDiaActual = creados.find((c) => c.fecha === ruta.fecha) || creados[0];
        if (delDiaActual && (!ruta.id || ruta.paradas.length === 0)) {
          cargarRutaDeHistorial(delDiaActual);
        }

        toast(
          `${creados.length} día${creados.length === 1 ? '' : 's'} clonado${
            creados.length === 1 ? '' : 's'
          } de Anticipo → Comprobación`
        );
      } catch (e) {
        toast('Error clonando semana: ' + e.message, 'err');
      }
    },
    [
      userSession,
      historial,
      ingenieroActivo,
      ajustes.base,
      ruta.fecha,
      ruta.id,
      ruta.paradas.length,
      cargarRutaDeHistorial,
      toast,
    ]
  );

  const abrirBitacoraConModo = useCallback((modo = 'ambas') => {
    setModoModalBitacora(modo);
    setBitacoraOpen(true);
  }, []);

  const nuevaRuta = useCallback(() => {
    const limpiar = () => {
      setTramos([]);
      mutarRuta((r) => rutaVacia(r.fecha, modoOperativo));
      if (window.matchMedia?.('(pointer: fine)').matches) {
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    if (ruta.paradas.length && !ruta.id) {
      setConfirmDialog({
        open: true,
        title: '¿Empezar una ruta nueva?',
        description:
          'Tienes paradas en curso sin guardar en el historial. Puedes limpiar la ruta actual o cancelar para guardarla primero.',
        confirmLabel: 'Limpiar y empezar nueva',
        destructive: false,
        onConfirm: limpiar,
      });
      return;
    }
    limpiar();
  }, [ruta.paradas.length, ruta.id, modoOperativo, mutarRuta]);

  // ================= ACCIONES DE CATÁLOGO Y COORDENADAS =================
  const seleccionarTiendaAudit = useCallback(
    (nombre) => {
      const t = porNombre.get(nombre);
      if (!t) return;
      setSel({
        nombre: t.nombre,
        nombreEdit: t.nombre,
        estado: t.estado || 'Chiapas',
        eco: t.eco || '0',
        ceco: t.ceco || '0',
        zona: t.zona || '',
        ingeniero: t.ingeniero || '',
        verificada: Boolean(t.verificada),
        desbloqueada: false,
        lat: t.lat,
        lng: t.lng,
        orig: { lat: t.lat, lng: t.lng },
      });
    },
    [porNombre]
  );

  const siguientePendiente = useCallback(
    (despuesDe) => {
      const pend = tiendas.filter((t) => !t.verificada);
      if (!pend.length) {
        setSel(null);
        return toast('No hay tiendas pendientes de revisión');
      }
      const ref = despuesDe !== undefined ? despuesDe : sel?.nombre || '';
      const sig = pend.find((t) => t.nombre.localeCompare(ref, 'es') > 0) || pend[0];
      seleccionarTiendaAudit(sig.nombre);
    },
    [tiendas, sel?.nombre, seleccionarTiendaAudit, toast]
  );

  const guardarSeleccionAudit = useCallback(
    async (overrideCoords = null) => {
      const actual = overrideCoords ? { ...sel, ...overrideCoords } : sel;
      if (!actual) return;
      if (actual.lat == null)
        return toast('Primero ubica la tienda en el mapa o pega sus coordenadas', 'err');
      const nombreNuevo = (actual.nombreEdit ?? actual.nombre ?? '').trim();
      const estadoFinal = (actual.estado || 'Chiapas').trim();
      try {
        let nuevaLista;
        if (actual.nueva) {
          if (!nombreNuevo) return toast('Escribe el nombre de la nueva tienda', 'err');
          nuevaLista = await api('POST', '/api/tiendas', {
            nombre: nombreNuevo,
            estado: estadoFinal,
            lat: actual.lat,
            lng: actual.lng,
            verificada: true,
            ...(actual.eco !== undefined ? { eco: actual.eco } : {}),
            ...(actual.ceco !== undefined ? { ceco: actual.ceco } : {}),
            ...(actual.zona !== undefined ? { zona: actual.zona } : {}),
            ...(actual.region !== undefined ? { region: actual.region } : {}),
            ...(actual.ingeniero !== undefined ? { ingeniero: actual.ingeniero } : {}),
            ...(actual.ingeniero_id !== undefined ? { ingeniero_id: actual.ingeniero_id } : {}),
          });
          toast(`Tienda creada: ${nombreNuevo.toUpperCase()}`);
        } else {
          nuevaLista = await api('PATCH', '/api/tiendas', {
            nombreOriginal: actual.nombre,
            nombre: nombreNuevo || actual.nombre,
            estado: estadoFinal,
            lat: actual.lat,
            lng: actual.lng,
            verificada: true,
            ...(actual.eco !== undefined ? { eco: actual.eco } : {}),
            ...(actual.ceco !== undefined ? { ceco: actual.ceco } : {}),
            ...(actual.zona !== undefined ? { zona: actual.zona } : {}),
            ...(actual.region !== undefined ? { region: actual.region } : {}),
            ...(actual.ingeniero !== undefined ? { ingeniero: actual.ingeniero } : {}),
          });
          toast(`${nombreNuevo || actual.nombre} actualizada`);
        }
        setTiendasRaw(nuevaLista);
        setSel(null);
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    [sel, toast]
  );

  const aplicarTextoCoordsAudit = useCallback(
    async (texto, { desdePegar = false } = {}) => {
      if (!sel || !String(texto || '').trim()) return;
      try {
        const c = coordsLocales(texto) || (await api('POST', '/api/coords', { texto }));
        setSel((prev) => (prev ? { ...prev, lat: c.lat, lng: c.lng } : prev));
        if (desdePegar && autoSaveOnPaste && (!sel.nueva || (sel.nombreEdit || '').trim())) {
          await guardarSeleccionAudit({ lat: c.lat, lng: c.lng });
        } else {
          toast('Ubicación detectada. Presiona Enter para guardar');
        }
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    [sel, autoSaveOnPaste, guardarSeleccionAudit, toast]
  );

  const patchTiendaSimple = useCallback(
    async (cambios, mensaje) => {
      if (!sel) return;
      try {
        const nuevaLista = await api('PATCH', '/api/tiendas', {
          nombreOriginal: sel.nombre,
          ...cambios,
        });
        setTiendasRaw(nuevaLista);
        toast(mensaje);
      } catch (e) {
        toast(e.message, 'err');
      }
    },
    [sel, toast]
  );

  const eliminarSeleccionAudit = useCallback(() => {
    if (!sel || sel.nueva) return;
    const nombreEliminar = sel.nombre;
    setConfirmDialog({
      open: true,
      title: `¿Eliminar "${nombreEliminar}"?`,
      description:
        'La tienda se eliminará del catálogo activo. Se conserva un respaldo automático en data/backups.',
      confirmLabel: 'Eliminar tienda',
      destructive: true,
      onConfirm: async () => {
        try {
          const nuevaLista = await api('DELETE', '/api/tiendas', { nombre: nombreEliminar });
          setTiendasRaw(nuevaLista);
          setSel(null);
          toast('Tienda eliminada');
        } catch (e) {
          toast(e.message, 'err');
        }
      },
    });
  }, [sel, toast]);

  const exportarJson = useCallback(() => {
    try {
      const dataStr = JSON.stringify(tiendasRaw, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tiendas-sureste-${hoy()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Respaldo descargado: ${tiendasRaw.length} tiendas`);
    } catch (e) {
      toast('Error descargando JSON: ' + e.message, 'err');
    }
  }, [tiendasRaw, toast]);

  useEffect(() => {
    const onPaste = (e) => {
      const enCampo =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable;
      if (tab !== 'corregir' || !sel || enCampo) return;
      e.preventDefault();
      aplicarTextoCoordsAudit(e.clipboardData.getData('text'), { desdePegar: true });
    };

    const onKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const enCampo =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable;

      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        setTab(['ruta', 'corregir', 'historial'][Number(e.key) - 1]);
        return;
      }
      if (mod && e.key === 'Enter' && tab === 'ruta') {
        e.preventDefault();
        copiarExcel();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (tab === 'corregir') guardarSeleccionAudit();
        else guardarDia();
        return;
      }
      if (mod && e.key.toLowerCase() === 'z' && tab === 'ruta' && !(enCampo && e.target.value)) {
        e.preventDefault();
        deshacer();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'o' && tab === 'ruta') {
        e.preventDefault();
        optimizarRuta();
        return;
      }
      if (!enCampo && (e.key === '/' || (mod && e.key.toLowerCase() === 'k'))) {
        e.preventDefault();
        setTab('ruta');
        setTimeout(() => searchInputRef.current?.focus(), 20);
        return;
      }
      if (!enCampo && tab === 'corregir') {
        if (e.key === 'Enter' && sel) {
          e.preventDefault();
          guardarSeleccionAudit();
        } else if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          siguientePendiente();
        } else if (e.key === 'Escape') {
          setSel(null);
        }
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    tab,
    sel,
    aplicarTextoCoordsAudit,
    copiarExcel,
    guardarSeleccionAudit,
    guardarDia,
    deshacer,
    optimizarRuta,
    siguientePendiente,
  ]);

  // 1. Pantalla de carga nativa App-Shell con shadcn Skeleton (0 CLS al hidratar)
  if (authLoading) {
    return (
      <div className="h-dvh w-full flex flex-col bg-background text-foreground pt-safe overflow-hidden">
        <div className="flex h-15 shrink-0 items-center justify-between border-b border-border bg-card/90 px-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" />
            <div className="space-y-1">
              <Skeleton className="h-3.5 w-28 rounded" />
              <Skeleton className="h-2.5 w-20 rounded" />
            </div>
          </div>
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="flex-1 flex flex-col gap-3 p-3.5 max-w-md w-full mx-auto lg:mx-0">
          <Card className="p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 flex-1 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 7 }).map((_, idx) => (
                <Skeleton key={idx} className="h-12 rounded-lg" />
              ))}
            </div>
          </Card>
          <Skeleton className="h-10 w-full rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
          <Card className="p-2.5 space-y-2">
            <Skeleton className="h-11 w-full rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-9 rounded-lg" />
              <Skeleton className="h-9 rounded-lg" />
            </div>
            <Skeleton className="h-9 w-full rounded-lg" />
          </Card>
        </div>
        <div className="h-14 shrink-0 border-t border-border bg-card/90 pb-safe lg:hidden grid grid-cols-5 items-center px-3 gap-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-8 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  // 2. BARRERA DE AUTENTICACIÓN ESTRICTA: No se muestra la plataforma antes de loguearse
  if (!userSession) {
    return (
      <TooltipProvider delayDuration={200}>
        <Suspense fallback={<ModuleSkeleton />}>
          <AuthScreen
            onAuthSuccess={async (user) => {
              setUserSession(user);
              if (user?.email?.includes('herwing')) {
                setIngenieroActivo('HERWING EDUARDO VAZQUEZ MACIAS');
              } else if (user?.user_metadata?.nombre) {
                setIngenieroActivo(user.user_metadata.nombre);
              }
              try {
                const boot = await api('GET', '/api/bootstrap').catch(() => null);
                if (Array.isArray(boot?.ingenieros) && boot.ingenieros.length)
                  setIngenieros(boot.ingenieros);
                if (Array.isArray(boot?.historial)) setHistorial(boot.historial);
              } catch {}
            }}
            toast={toast}
            ingenierosExistentes={ingenieros}
          />
        </Suspense>
        {toastState && (
          <Card
            className={cn(
              'fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg px-3.5 py-2 shadow-lg transition-all',
              toastState.tipo === 'err'
                ? 'border-destructive bg-destructive text-destructive-foreground'
                : 'border-border bg-foreground text-background'
            )}
          >
            {toastState.tipo === 'err' ? (
              <WarningCircle weight="fill" className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle weight="fill" className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <TypographySmall className="text-current">{toastState.msg}</TypographySmall>
          </Card>
        )}
      </TooltipProvider>
    );
  }

  const usesMap = tabUsesMap(tab);
  const activeNavItem = NAV_ITEMS.find((i) => i.id === tab) || NAV_ITEMS[0];

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
        {/* ================= RAIL LATERAL ERP (SOLO ESCRITORIO lg+) ================= */}
        <AppRail
          items={navVisible({ isAdmin, mobile: false })}
          active={tab}
          collapsed={railCollapsed}
          onToggleCollapse={toggleRail}
          onSelect={(id) => {
            setTab(id);
            setMobileTab('panel');
          }}
          baseNombre={ajustes.base}
          isAdmin={isAdmin}
        />

        {/* ================= CONTENEDOR PRINCIPAL (TOPBAR + WORKSPACE + BOTTOM NAV) ================= */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Cabecera unificada de la Suite */}
          <header className="flex h-15 shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-border bg-card/95 backdrop-blur-md px-2.5 sm:px-5 pt-safe shadow-2xs z-10">
            <div className="flex min-w-0 items-center gap-2">
              <div className="shrink-0 lg:hidden">
                <BrandLogo className="h-8 w-8 shrink-0" />
              </div>
              <div className="hidden min-[430px]:block min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="truncate text-sm font-bold leading-tight tracking-tight text-foreground">
                    <span className="lg:hidden">{BRAND.nombre}</span>
                    <span className="hidden lg:inline">{activeNavItem.label}</span>
                  </h1>
                  <span className="hidden sm:inline-block text-[11px] text-muted-foreground/70">·</span>
                  <p className="hidden sm:block truncate text-[11px] leading-tight text-muted-foreground">
                    {ajustes.base || 'Sin base asignada'}
                  </p>
                </div>
                <p className="truncate text-[11px] leading-tight text-muted-foreground sm:hidden mt-0.5">
                  {ajustes.base || BRAND.subtitulo}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Accesos rápidos móviles a vistas secundarias (Agenda / Historial / Admin) */}
              <div className="flex items-center gap-0.5 sm:gap-1 lg:hidden">
                <Button
                  type="button"
                  size="xs"
                  variant={tab === 'agenda' && mobileTab === 'panel' ? 'default' : 'ghost'}
                  onClick={() => {
                    setTab('agenda');
                    setMobileTab('panel');
                  }}
                  className="text-[11px] h-7 px-1.5 sm:px-2"
                >
                  Agenda
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={tab === 'historial' && mobileTab === 'panel' ? 'default' : 'ghost'}
                  onClick={() => {
                    setTab('historial');
                    setMobileTab('panel');
                  }}
                  className="text-[11px] h-7 px-1.5 sm:px-2"
                >
                  Historial
                </Button>
                {isAdmin && (
                  <Button
                    type="button"
                    size="xs"
                    variant={tab === 'admin' && mobileTab === 'panel' ? 'default' : 'ghost'}
                    onClick={() => {
                      setTab('admin');
                      setMobileTab('panel');
                    }}
                    className="text-[11px] h-7 px-1.5 sm:px-2"
                  >
                    Admin
                  </Button>
                )}
              </div>

              <AccountMenu
                email={userSession.email}
                nombre={perfilActivo?.nombre || ingenieroActivo}
                isAdmin={isAdmin}
                perfilCompleto={perfilCompleto}
                dark={dark}
                onToggleTheme={() => setDark((d) => !d)}
                onOpenProfile={() => {
                  setIsOnboardingMode(false);
                  setProfileModalOpen(true);
                }}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenShortcuts={() => setShortcutsOpen(true)}
                onSignOut={async () => {
                  await supabase.auth.signOut();
                  setUserSession(null);
                  toast('Sesión cerrada');
                }}
              />
            </div>
          </header>

          {/* ================= WORKSPACE ADAPTATIVO (SPLIT MAPA vs FULL-WIDTH ERP) ================= */}
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
              usesMap ? 'lg:grid lg:grid-cols-[430px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]' : 'lg:flex lg:flex-row'
            )}
          >
            {/* Panel del módulo activo */}
            <section
              className={cn(
                'min-h-0 min-w-0 flex-1 flex-col bg-background',
                usesMap && 'lg:border-r lg:border-border',
                mobileTab === 'mapa' ? 'hidden lg:flex' : 'flex'
              )}
            >
              {tab === 'ruta' && (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3.5 py-3">
                  <RouteBuilderTab
                    searchInputRef={searchInputRef}
                    tiendas={tiendas}
                    porNombre={porNombre}
                    baseTienda={baseTienda}
                    ruta={ruta}
                    tramos={tramos}
                    calculando={calculando}
                    totales={totales}
                    filasExcel={filasExcel}
                    onMutateRuta={mutarRuta}
                    onUndo={deshacer}
                    canUndo={undoStack.length > 0}
                    onAddStore={agregarTienda}
                    onAddBatchStores={agregarLoteTiendas}
                    onAddDetour={agregarDesvio}
                    onOptimize={optimizarRuta}
                    onCopyExcel={copiarExcel}
                    onCopyWhatsApp={copiarWhatsApp}
                    onSaveDay={guardarDia}
                    onNewRoute={nuevaRuta}
                    onJumpToAudit={(nombre) => {
                      setTab('corregir');
                      seleccionarTiendaAudit(nombre);
                    }}
                    onShowMap={() => setMobileTab('mapa')}
                    onOpenBitacora={abrirBitacoraConModo}
                    historial={historial}
                    ingenieroActivo={ingenieroActivo}
                    modoOperativo={modoOperativo}
                    onSetModoOperativo={cambiarModoOperativo}
                    onSaveAndNext={guardarYPasarSiguienteDia}
                    onSelectDay={seleccionarDiaSemana}
                    onCopyAnticipo={copiarAnticipoAComprobacion}
                    onCloneWeekAnticipo={clonarSemanaAnticipoAComprobacion}
                    onHoverLeg={setHoveredLegIdx}
                    visitasCampo={visitasCampo}
                  />
                </div>
              )}

              {tab === 'corregir' && (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3.5 py-3">
                  <Suspense fallback={<ModuleSkeleton />}>
                    <CoordinateAuditTab
                      tiendas={tiendas}
                      porNombre={porNombre}
                      ingenieros={ingenieros}
                      sel={sel}
                      autoSaveOnPaste={autoSaveOnPaste}
                      onToggleAutoSaveOnPaste={setAutoSaveOnPaste}
                      onSelectStore={seleccionarTiendaAudit}
                      onOpenNewStoreModal={() => setNewStoreModalOpen(true)}
                      onStartNewStore={() => setNewStoreModalOpen(true)}
                      onUpdateSelectedName={(val) =>
                        setSel((prev) => (prev ? { ...prev, nombreEdit: val } : prev))
                      }
                      onUpdateSelectedState={(estado) =>
                        setSel((prev) => (prev ? { ...prev, estado } : prev))
                      }
                      onUnlockSelected={(desbloqueada) =>
                        setSel((prev) => (prev ? { ...prev, desbloqueada } : prev))
                      }
                      onMoveSelected={(lat, lng) =>
                        setSel((prev) => (prev ? { ...prev, lat, lng } : prev))
                      }
                      onApplyTextCoords={aplicarTextoCoordsAudit}
                      onSaveSelected={guardarSeleccionAudit}
                      onNextPending={siguientePendiente}
                      onPatchStore={patchTiendaSimple}
                      onDeleteSelected={eliminarSeleccionAudit}
                      onExportJson={exportarJson}
                      onShowMap={() => setMobileTab('mapa')}
                      isAdmin={isAdmin}
                      userSession={userSession}
                      onStoreUpdated={(nuevaLista) => setTiendasRaw(nuevaLista)}
                      toast={toast}
                    />
                  </Suspense>
                </div>
              )}

              {tab === 'agenda' && (
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <Suspense fallback={<ModuleSkeleton />}>
                    <AgendaModule
                      historial={historial}
                      tiendas={tiendas}
                      ingenieros={ingenieros}
                      ingenieroActivo={ingenieroActivo}
                      perfilActivo={perfilActivo}
                      baseDefault={ajustes.base}
                      isAdmin={isAdmin}
                      toast={toast}
                    />
                  </Suspense>
                </div>
              )}

              {tab === 'aperturas' && (
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <Suspense fallback={<ModuleSkeleton />}>
                    <AperturasModule
                      ingenieroActivo={ingenieroActivo}
                      perfilActivo={perfilActivo}
                      isAdmin={isAdmin}
                      onStoreCatalogUpdated={(nuevaLista) => setTiendasRaw(nuevaLista)}
                      toast={toast}
                    />
                  </Suspense>
                </div>
              )}

              {tab === 'reportes' && (
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <Suspense fallback={<ModuleSkeleton />}>
                    <ExecutiveDashboardTab
                      historial={historial}
                      ingenieros={ingenieros}
                      onOpenBitacora={abrirBitacoraConModo}
                      toast={toast}
                    />
                  </Suspense>
                </div>
              )}

              {tab === 'historial' && (
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
                    <Suspense fallback={<ModuleSkeleton />}>
                      <HistoryAnalyticsTab
                        historial={
                          isAdmin
                            ? historial
                            : historial.filter((h) => h.ingeniero === ingenieroActivo)
                        }
                        onOpenBitacora={abrirBitacoraConModo}
                        onLoadHistory={(h, comoNueva) => {
                          cargarRutaDeHistorial(h, comoNueva ? hoy() : null);
                          setModoOperativo(h.tipo || 'comprobacion');
                          setTab('ruta');
                          toast(comoNueva ? 'Ruta cargada con fecha de hoy' : 'Editando ruta guardada');
                        }}
                        onDeleteHistory={(h) => {
                          setConfirmDialog({
                            open: true,
                            title: `¿Borrar la ruta del ${fechaLarga(h.fecha)}?`,
                            description: 'Esta acción eliminará el registro seleccionado del historial de rutas.',
                            confirmLabel: 'Eliminar del historial',
                            destructive: true,
                            onConfirm: async () => {
                              await api('DELETE', '/api/historial', { id: h.id });
                              setHistorial((prev) => {
                                const siguiente = prev.filter((x) => x.id !== h.id);
                                actualizarHistorialEnBootstrapCache(siguiente);
                                return siguiente;
                              });
                              toast('Ruta eliminada');
                            },
                          });
                        }}
                      />
                    </Suspense>
                  </div>
                </div>
              )}

              {isAdmin && tab === 'admin' && (
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
                    <Suspense fallback={<ModuleSkeleton />}>
                      <AdminTeamTab
                        ingenieros={ingenieros}
                        onUpdateIngeniero={(actualizado) => {
                          setIngenieros((prev) =>
                            prev.map((i) => (i.nombre === actualizado.nombre ? actualizado : i))
                          );
                        }}
                        onResguardoCreated={(res) => {
                          if (Array.isArray(res?.tiendas) && res.tiendas.length) {
                            setTiendasRaw(res.tiendas);
                          }
                          if (Array.isArray(res?.ingenieros) && res.ingenieros.length) {
                            setIngenieros(res.ingenieros);
                          }
                          if (
                            res?.resguardo?.nombre &&
                            res?.resguardo?.ingeniero === ingenieroActivo
                          ) {
                            setAjustes((a) => ({ ...a, base: res.resguardo.nombre }));
                          }
                        }}
                        tiendas={tiendas}
                        toast={toast}
                        onOpenBitacoraModal={() => setBitacoraOpen(true)}
                        porNombre={porNombre}
                        ajustes={ajustes}
                      />
                    </Suspense>
                  </div>
                </div>
              )}
            </section>

            {/* ================= MAPA (Mantenido en caché DOM para 0 recargas de Google Maps) ================= */}
            <main
              className={cn(
                'relative min-h-0 min-w-0 flex-1',
                usesMap ? 'lg:block' : 'lg:hidden',
                mobileTab === 'mapa' ? 'block' : 'hidden'
              )}
            >
              <MapCanvas
                mapsKey={mapsKey}
                tiendas={tiendas}
                baseNombre={ajustes.base}
                ruta={ruta}
                puntos={puntosRuta}
                tramos={tramos}
                totales={totales}
                tab={tab}
                sel={sel}
                dark={dark}
                isAdmin={isAdmin}
                ingenieroActivo={ingenieroActivo}
                historial={historial}
                hoveredLegIdx={hoveredLegIdx}
                onToggleStop={toggleParadaMapa}
                onAddMultipleStops={(nombres) => {
                  if (!Array.isArray(nombres) || !nombres.length) return;
                  mutarRuta((r) => {
                    const existentes = new Set(r.paradas.map((p) => p.nombre));
                    const nuevas = nombres
                      .filter((n) => !existentes.has(n))
                      .map((n) => porNombre.get(n))
                      .filter(Boolean);
                    if (!nuevas.length) return r;
                    return { ...r, paradas: [...r.paradas, ...nuevas] };
                  });
                  toast(`${nombres.length} tiendas en radio agregadas a la ruta`);
                }}
                onAddDetour={agregarDesvio}
                onAddPoiStop={agregarParadaPoi}
                onSelectStore={seleccionarTiendaAudit}
                onUnlockSelected={(desbloqueada) =>
                  setSel((prev) => (prev ? { ...prev, desbloqueada } : prev))
                }
                onMoveSelected={(lat, lng) =>
                  setSel((prev) => (prev ? { ...prev, lat, lng } : prev))
                }
                onSaveSelected={guardarSeleccionAudit}
              />
            </main>
          </div>

          <BottomNav
            items={navVisible({ isAdmin, mobile: true })}
            active={mobileTab === 'mapa' ? 'mapa' : tab}
            onSelect={(id) => {
              if (id === 'mapa') {
                setMobileTab('mapa');
              } else {
                setTab(id);
                setMobileTab('panel');
              }
            }}
          />
        </div>

        {/* ================= MODAL DE BITÁCORA OFICIAL NETO (.XLSX) ================= */}
        {bitacoraOpen && (
          <Suspense fallback={null}>
            <BitacoraGeneratorModal
              open={bitacoraOpen}
              onOpenChange={setBitacoraOpen}
              ingenieros={ingenieros}
              ingenieroActivo={ingenieroActivo}
              onSelectIngeniero={(nombre) => {
                setIngenieroActivo(nombre);
                const p = ingenieros.find((i) => i.nombre === nombre);
                if (p) {
                  setAjustes((a) => ({
                    ...a,
                    kmPorLitro: Number(p.rendimiento) || a.kmPorLitro,
                    precioLitro: Number(p.costo_litro) || a.precioLitro,
                    base: p.base_nombre && porNombre.has(p.base_nombre) ? p.base_nombre : a.base,
                  }));
                }
              }}
              onSaveIngeniero={(listaNueva, ingGuardado) => {
                setIngenieros(listaNueva);
                if (ingGuardado) {
                  setAjustes((a) => ({
                    ...a,
                    kmPorLitro: Number(ingGuardado.rendimiento) || a.kmPorLitro,
                    precioLitro: Number(ingGuardado.costo_litro) || a.precioLitro,
                  }));
                }
              }}
              rutaActual={ruta}
              tramosActuales={tramos}
              baseNombre={ajustes.base}
              porNombre={porNombre}
              historial={historial}
              ajustes={ajustes}
              toast={toast}
              isAdmin={isAdmin}
              modoInicial={modoModalBitacora}
              onOpenProfile={() => {
                setIsOnboardingMode(false);
                setProfileModalOpen(true);
              }}
            />
          </Suspense>
        )}

        {/* ================= MODAL DE FICHA VEHICULAR / ONBOARDING ================= */}
        {profileModalOpen && (
          <Suspense fallback={null}>
            <EngineerProfileModal
              open={profileModalOpen}
              onOpenChange={(v) => {
                setProfileModalOpen(v);
                if (!v) setIsOnboardingMode(false);
              }}
              perfil={
                perfilActivo || {
                  nombre: ingenieroActivo,
                  email: userSession?.email,
                  auth_id: userSession?.id,
                }
              }
              isOnboarding={isOnboardingMode}
              tiendas={tiendas}
              toast={toast}
              onResguardoCreated={(res) => {
                if (Array.isArray(res?.tiendas) && res.tiendas.length) {
                  setTiendasRaw(res.tiendas);
                }
                if (Array.isArray(res?.ingenieros) && res.ingenieros.length) {
                  setIngenieros(res.ingenieros);
                }
                if (res?.resguardo?.nombre) {
                  setAjustes((a) => ({ ...a, base: res.resguardo.nombre }));
                }
              }}
              onSaveSuccess={(nuevoPerfil) => {
                setIngenieros((prev) => {
                  const idx = prev.findIndex((i) => i.nombre === nuevoPerfil.nombre);
                  if (idx >= 0) {
                    const copia = [...prev];
                    copia[idx] = { ...copia[idx], ...nuevoPerfil };
                    return copia;
                  }
                  return [...prev, nuevoPerfil];
                });
                setAjustes((a) => ({
                  ...a,
                  kmPorLitro: Number(nuevoPerfil.rendimiento) || a.kmPorLitro,
                  precioLitro: Number(nuevoPerfil.costo_litro) || a.precioLitro,
                  base: nuevoPerfil.base_nombre || a.base,
                }));
              }}
            />
          </Suspense>
        )}

        {/* ================= MODAL DE REGISTRAR NUEVA TIENDA ================= */}
        {newStoreModalOpen && (
          <Suspense fallback={null}>
            <NewStoreModal
              open={newStoreModalOpen}
              onOpenChange={setNewStoreModalOpen}
              onStoreCreated={(nuevaLista) => {
                setTiendasRaw(nuevaLista);
              }}
              toast={toast}
            />
          </Suspense>
        )}

        {/* ================= MODAL DE AJUSTES ================= */}
        <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogContent className="max-w-md w-[calc(100%-1.5rem)] p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle>Configuración</DialogTitle>
              <DialogDescription>
                Punto base de operación, rendimiento de combustible y formato de salida para Excel.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Punto base (salida / regreso)</Label>
                <Select
                  value={ajustes.base}
                  onValueChange={(v) => setAjustes((a) => ({ ...a, base: v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona tienda base" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {tiendas
                      .filter((t) => {
                        if (isAdmin) return true;
                        if (!t.nombre.toUpperCase().includes('RESGUARDO')) return true;
                        const dueno = (t.ingeniero || '').toUpperCase().trim();
                        const ingNorm = (perfilActivo?.nombre || ingenieroActivo || '')
                          .toUpperCase()
                          .trim();
                        return !dueno || (ingNorm && dueno === ingNorm);
                      })
                      .map((t) => (
                        <SelectItem key={t.nombre} value={t.nombre}>
                          {t.nombre}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Inputs de rendimiento y combustible adaptados a mobile */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="input-rendimiento" className="text-xs font-medium">
                    Rendimiento vehicular
                  </Label>
                  <div className="relative">
                    <Input
                      id="input-rendimiento"
                      type="number"
                      step="0.1"
                      value={ajustes.kmPorLitro}
                      onChange={(e) =>
                        setAjustes((a) => ({
                          ...a,
                          kmPorLitro: parseFloat(e.target.value) || 12.5,
                        }))
                      }
                      className="pr-14"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono">
                      km / L
                    </span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="input-precio" className="text-xs font-medium">
                    Precio gasolina
                  </Label>
                  <div className="relative">
                    <Input
                      id="input-precio"
                      type="number"
                      step="0.01"
                      value={ajustes.precioLitro}
                      onChange={(e) =>
                        setAjustes((a) => ({
                          ...a,
                          precioLitro: parseFloat(e.target.value) || 23.99,
                        }))
                      }
                      className="pr-16"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono">
                      $ MXN/L
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Separador al copiar para Excel</Label>
                <Select
                  value={ajustes.separador}
                  onValueChange={(v) => setAjustes((a) => ({ ...a, separador: v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tab">
                      Tabuladores TSV (pegar directo en celdas de Excel)
                    </SelectItem>
                    <SelectItem value="coma">
                      Comas CSV (archivo delimitado por comas)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground leading-tight">
                  Con Tabuladores copias desde la barra de ruta y pegas directamente con <kbd className="rounded border bg-muted px-1 font-mono text-[11px]">Ctrl+V</kbd> en Excel o Google Sheets.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <Card className="flex items-center justify-between p-3 gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <Label htmlFor="switch-incluir-fecha" className="text-xs font-medium cursor-pointer block truncate">
                      Incluir columna de fecha
                    </Label>
                    <p className="text-[11px] text-muted-foreground leading-tight">
                      Agrega la fecha al inicio de cada fila copiada
                    </p>
                  </div>
                  <Switch
                    id="switch-incluir-fecha"
                    checked={ajustes.incluirFecha}
                    onCheckedChange={(v) => setAjustes((a) => ({ ...a, incluirFecha: v }))}
                  />
                </Card>

                <Card className="flex items-center justify-between p-3 gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <Label htmlFor="switch-incluir-total" className="text-xs font-medium cursor-pointer block truncate">
                      Fila de TOTAL al final
                    </Label>
                    <p className="text-[11px] text-muted-foreground leading-tight">
                      Inserta suma total de km e importe al pegar
                    </p>
                  </div>
                  <Switch
                    id="switch-incluir-total"
                    checked={ajustes.incluirTotal}
                    onCheckedChange={(v) => setAjustes((a) => ({ ...a, incluirTotal: v }))}
                  />
                </Card>
              </div>
            </div>
            <DialogFooter className="pt-2">
              <Button onClick={() => setSettingsOpen(false)} className="w-full sm:w-auto">
                Listo
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ================= MODAL DE DESVÍO TEMPORAL ================= */}
        <Dialog
          open={detourDialog.open}
          onOpenChange={(open) => setDetourDialog((d) => ({ ...d, open }))}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Desvío temporal</DialogTitle>
              <DialogDescription>
                Asigna una etiqueta para identificar este punto en la ruta (ej. HOTEL, CASETA, PROVEEDOR).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-1">
              <Label htmlFor="input-detour-name">Nombre del punto</Label>
              <Input
                id="input-detour-name"
                value={detourDialog.nombre}
                onChange={(e) => setDetourDialog((d) => ({ ...d, nombre: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    confirmarDesvio();
                  }
                }}
                placeholder="Ej. HOTEL VILLAHERMOSA"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setDetourDialog({ open: false, lat: null, lng: null, nombre: 'DESVÍO' })}
              >
                Cancelar
              </Button>
              <Button onClick={confirmarDesvio}>Agregar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ================= MODAL DE CONFIRMACIÓN ================= */}
        <Dialog
          open={confirmDialog.open}
          onOpenChange={(open) => setConfirmDialog((c) => ({ ...c, open }))}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{confirmDialog.title}</DialogTitle>
              <DialogDescription>{confirmDialog.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setConfirmDialog((c) => ({ ...c, open: false }))}
              >
                Cancelar
              </Button>
              <Button
                variant={confirmDialog.destructive ? 'destructive' : 'default'}
                onClick={async () => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog((c) => ({ ...c, open: false }));
                  if (fn) await fn();
                }}
              >
                {confirmDialog.confirmLabel}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ================= MODAL DE ATAJOS DE TECLADO ================= */}
        <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Atajos de teclado</DialogTitle>
              <DialogDescription>
                Navegación rápida para armado de rutas y edición de catálogo.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-1.5">
              {[
                ['/', 'Enfocar buscador de tiendas'],
                ['Enter', 'Agregar tienda buscada / Guardar coordenada'],
                ['Backspace (en vacío)', 'Quitar la última parada agregada'],
                ['Ctrl + Enter', 'Copiar tabla para Excel'],
                ['Alt + O', 'Optimizar orden de paradas'],
                ['Ctrl + S', 'Guardar ruta en el historial'],
                ['Ctrl + Z', 'Deshacer último cambio'],
                ['Ctrl + V (en Catálogo)', 'Pegar link de Google Maps o coordenadas'],
                ['N (en Catálogo)', 'Saltar a la siguiente tienda pendiente'],
                ['Alt + 1 / 2 / 3', 'Cambiar entre Ruta, Catálogo e Historial'],
              ].map(([k, desc]) => (
                <Card
                  key={k}
                  className="flex items-center justify-between bg-muted/30 px-3 py-1.5"
                >
                  <TypographyMuted className="text-xs">{desc}</TypographyMuted>
                  <Kbd>{k}</Kbd>
                </Card>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* ================= TOAST FLOTANTE ================= */}
        {toastState && (
          <Card
            className={cn(
              'fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg px-3.5 py-2 shadow-lg transition-all',
              toastState.tipo === 'err'
                ? 'border-destructive bg-destructive text-destructive-foreground'
                : 'border-border bg-foreground text-background'
            )}
          >
            {toastState.tipo === 'err' ? (
              <WarningCircle weight="fill" className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle weight="fill" className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <TypographySmall className="text-current">{toastState.msg}</TypographySmall>
          </Card>
        )}
      </div>
    </TooltipProvider>
  );
}

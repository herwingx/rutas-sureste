/**
 * @fileoverview Lienzo Cartográfico Interactivo (`MapCanvas.jsx`).
 *
 * Construido sobre `@vis.gl/react-google-maps` (Google Maps JavaScript API v3 + Advanced Markers):
 * - En modo **Armar Ruta (`tab === 'ruta'`)**:
 *   Renderiza marcadores numerados para cada parada, el pin del Almacén CEDIS, polilíneas reales
 *   decodificadas por carretera (`RoutePolylines`) y permite agregar paradas haciendo clic en el mapa.
 * - En modo **Catálogo de Tiendas (`tab === 'auditoria'`)**:
 *   Renderiza los pines de todas las sucursales diferenciando verificadas vs. pendientes, permite
 *   arrastrar el marcador seleccionado (`draggable`) para corregir su ubicación, muestra una línea
 *   punteada desde la coordenada original de catálogo e integra Google Street View (`StreetViewModal`)
 *   con orientación automática (`computeHeading`) hacia el pin de la sucursal.
 */

import { useEffect, useState, useRef, useMemo, memo } from 'react';
import { APIProvider, Map, AdvancedMarker, useMap, ColorScheme } from '@vis.gl/react-google-maps';
import {
  CornersOut,
  MapTrifold,
  GlobeHemisphereWest,
  TagSimple,
  ArrowSquareOut,
  CheckCircle,
  Warning,
  Crosshair,
  Binoculars,
  X,
  ArrowClockwise,
  Warehouse,
  MapPinPlus,
  LockKey,
  LockKeyOpen,
  Moon,
  Sun,
  Storefront,
  Plus,
  PencilSimple,
  SpinnerGap,
  MagnifyingGlass,
  Stack,
  TrafficSignal,
  Mountains,
  Target,
  Path,
  Cube,
  CirclesThreePlus,
  List,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { ActionTooltip } from '@/components/ui/tooltip';
import {
  TrafficLayerOverlay,
  TiltController,
  RouteLegBadges,
  RadiusSelectionOverlay,
  ClusterMarker,
} from '@/features/rutas/MapLayers';
import {
  construirMapaUltimaVisita,
  clasificarSemaforoVisita,
  encontrarTiendasDePaso,
  encontrarTiendasEnRadio,
  agruparTiendasEnClusters,
} from '@/lib/map-analytics';
import {
  TypographySmall,
  TypographyMuted,
  TypographyMono,
} from '@/components/ui/typography';
import { cn, decodePolyline, haversineM, rumboCardinal, pesos, duracion, api } from '@/lib/utils';

/**
 * Subcomponente que dibuja las polilíneas de la ruta activa o el vector de corrección GPS
 * directamente sobre la instancia nativa de Google Maps.
 */
const polylineDecodeCache = new globalThis.Map();
function decodePolylineCached(encoded) {
  if (!encoded) return [];
  const cached = polylineDecodeCache.get(encoded);
  if (cached) return cached;
  const path = decodePolyline(encoded);
  if (polylineDecodeCache.size > 200) polylineDecodeCache.clear();
  polylineDecodeCache.set(encoded, path);
  return path;
}

function RoutePolylines({ puntos, tramos, tab, sel, dark, hoveredLegIdx = null }) {
  const map = useMap();
  const linesRef = useRef([]);

  useEffect(() => {
    linesRef.current.forEach((l) => l.setMap(null));
    linesRef.current = [];
    if (!map || !window.google?.maps) return;

    if (tab === 'ruta' && puntos.length >= 2) {
      const idaColor = dark ? '#38bdf8' : '#1d4ed8';
      const regresoColor = dark ? '#34d399' : '#059669';
      const highlightColor = '#f59e0b';
      const hayHover = hoveredLegIdx !== null && hoveredLegIdx >= 0;

      for (let i = 0; i < puntos.length - 1; i++) {
        const t = tramos[i];
        const path = t?.polyline
          ? decodePolylineCached(t.polyline)
          : [
              { lat: puntos[i].lat, lng: puntos[i].lng },
              { lat: puntos[i + 1].lat, lng: puntos[i + 1].lng },
            ];
        const recta = !t?.polyline;
        const esRegreso =
          i === puntos.length - 2 && puntos[i + 1]?.tipo === 'base' && puntos.length > 2;
        const esHover = hayHover && i === hoveredLegIdx;
        const strokeColor = esHover ? highlightColor : esRegreso ? regresoColor : idaColor;
        const baseOpacity = hayHover ? (esHover ? 1 : 0.35) : 0.92;

        const arrowIcon = window.google.maps.SymbolPath?.FORWARD_CLOSED_ARROW
          ? [
              {
                icon: {
                  path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                  scale: esHover ? 3.2 : 2.4,
                  strokeColor: '#ffffff',
                  strokeWeight: 1,
                  fillColor: strokeColor,
                  fillOpacity: baseOpacity,
                },
                offset: '50%',
                repeat: '160px',
              },
            ]
          : [];

        const poly = new window.google.maps.Polyline({
          map,
          path,
          strokeColor,
          strokeOpacity: recta ? 0 : baseOpacity,
          strokeWeight: esHover ? 6 : esRegreso ? 3.5 : 4,
          zIndex: esHover ? 50 : esRegreso ? 10 : 20,
          icons: recta
            ? [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeOpacity: baseOpacity,
                    strokeColor,
                    scale: 3,
                  },
                  offset: '0',
                  repeat: '14px',
                },
              ]
            : arrowIcon,
        });
        linesRef.current.push(poly);
      }
    }

    if (tab === 'corregir' && sel?.orig && sel?.lat != null && haversineM(sel.orig, sel) > 1) {
      const line = new window.google.maps.Polyline({
        map,
        path: [sel.orig, { lat: sel.lat, lng: sel.lng }],
        strokeOpacity: 0,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 1,
              strokeColor: '#f59e0b',
              scale: 3,
            },
            offset: '0',
            repeat: '10px',
          },
        ],
      });
      linesRef.current.push(line);
    }

    return () => {
      linesRef.current.forEach((l) => l.setMap(null));
      linesRef.current = [];
    };
  }, [map, puntos, tramos, tab, sel, dark, hoveredLegIdx]);

  return null;
}

function MapCameraController({ tiendas, puntos, baseNombre, tab, sel, fitTrigger, hasCustomCamera }) {
  const map = useMap();
  const lastSelName = useRef(null);
  const initialFitDone = useRef(false);
  const lastBaseRef = useRef(baseNombre);

  useEffect(() => {
    if (!map || !window.google?.maps) return;

    // Si cambió la base asignada al ingeniero y no hay ruta armada, centrar en su nueva base
    if (lastBaseRef.current !== baseNombre && baseNombre && puntos.length < 2) {
      lastBaseRef.current = baseNombre;
      const base = tiendas.find((x) => x.nombre === baseNombre);
      if (base?.lat != null && base?.lng != null) {
        map.panTo({ lat: base.lat, lng: base.lng });
        map.setZoom(12);
        return;
      }
    }

    // Si se oprimió el botón manual de encuadrar (CornersOut)
    if (fitTrigger > 0) {
      if (tab === 'ruta' && puntos.length >= 2) {
        const bounds = new window.google.maps.LatLngBounds();
        puntos.forEach((p) => {
          if (p.lat != null && p.lng != null) bounds.extend({ lat: p.lat, lng: p.lng });
        });
        map.fitBounds(bounds, 56);
      } else {
        const bounds = new window.google.maps.LatLngBounds();
        tiendas.forEach((p) => {
          if (p.lat != null && p.lng != null) bounds.extend({ lat: p.lat, lng: p.lng });
        });
        map.fitBounds(bounds, 56);
      }
      return;
    }

    // Encuadre inicial o cambio de ruta activa
    if (!initialFitDone.current) {
      initialFitDone.current = true;
      if (hasCustomCamera) return;

      if (tab === 'ruta' && puntos.length >= 2) {
        const bounds = new window.google.maps.LatLngBounds();
        puntos.forEach((p) => {
          if (p.lat != null && p.lng != null) bounds.extend({ lat: p.lat, lng: p.lng });
        });
        map.fitBounds(bounds, 56);
      } else if (tab === 'ruta' && puntos.length === 1 && puntos[0].lat != null) {
        map.panTo({ lat: puntos[0].lat, lng: puntos[0].lng });
        map.setZoom(13);
      } else {
        // Enfoque inicial centrado en el Sureste (Tuxtla Gutiérrez / Base operativa)
        const base =
          tiendas.find((x) => x.nombre === baseNombre) ||
          tiendas.find((x) => x.nombre.includes('RESGUARDO') || x.nombre.includes('TUXTLA')) ||
          tiendas[0];
        if (base?.lat != null && base?.lng != null) {
          map.panTo({ lat: base.lat, lng: base.lng });
          map.setZoom(12);
        } else {
          map.panTo({ lat: 16.7528, lng: -93.1147 });
          map.setZoom(12);
        }
      }
    } else if (tab === 'ruta' && puntos.length >= 2) {
      // Si el usuario agrega paradas en vivo, ajustamos la vista para mostrar la ruta completa
      const bounds = new window.google.maps.LatLngBounds();
      puntos.forEach((p) => {
        if (p.lat != null && p.lng != null) bounds.extend({ lat: p.lat, lng: p.lng });
      });
      map.fitBounds(bounds, 56);
    }
  }, [map, tiendas, puntos, baseNombre, tab, fitTrigger, hasCustomCamera]);

  useEffect(() => {
    if (!map || tab !== 'corregir' || !sel || sel.lat == null) return;
    if (lastSelName.current !== sel.nombre) {
      lastSelName.current = sel.nombre;
      map.panTo({ lat: sel.lat, lng: sel.lng });
      if ((map.getZoom() || 8) < 18) map.setZoom(18);
    } else {
      map.panTo({ lat: sel.lat, lng: sel.lng });
    }
  }, [map, tab, sel?.nombre, sel?.lat, sel?.lng]);

  return null;
}

export const MapCanvas = memo(function MapCanvas({
  mapsKey,
  tiendas,
  baseNombre,
  ruta,
  puntos,
  tramos,
  totales,
  tab,
  sel,
  dark,
  isAdmin = false,
  ingenieroActivo = '',
  historial = [],
  hoveredLegIdx = null,
  onToggleStop,
  onAddMultipleStops,
  onAddDetour,
  onAddPoiStop,
  onSelectStore,
  onUnlockSelected,
  onMoveSelected,
  onSaveSelected,
}) {
  const [authError, setAuthError] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(true);
  const [mapType, setMapType] = useState('roadmap');
  const [showLabels, setShowLabels] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [showSemaforo, setShowSemaforo] = useState(false);
  const [showDePaso, setShowDePaso] = useState(false);
  const [dePasoRadioKm, setDePasoRadioKm] = useState(5);
  const [showLegBadges, setShowLegBadges] = useState(true);
  const [enableClustering, setEnableClustering] = useState(true);
  const [tilt3D, setTilt3D] = useState(false);
  const [radiusMode, setRadiusMode] = useState(false);
  const [radiusCenter, setRadiusCenter] = useState(null);
  const [radiusKm, setRadiusKm] = useState(15);
  const [liveZoom, setLiveZoom] = useState(12);
  const [soloMisTiendas, setSoloMisTiendas] = useState(() => {
    try {
      const saved = localStorage.getItem('ruteo.mapaSoloMisTiendas');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [fitTrigger, setFitTrigger] = useState(0);
  const [selectedPoi, setSelectedPoi] = useState(null);
  const poiReqRef = useRef(0);

  const misTiendasCount = useMemo(() => {
    if (!ingenieroActivo) return 0;
    return tiendas.filter((t) => t.ingeniero === ingenieroActivo).length;
  }, [tiendas, ingenieroActivo]);
  const filtroMisTiendasActivo = tab === 'ruta' && soloMisTiendas && misTiendasCount > 0;

  // Buscador rápido de negocios/hoteles/gasolineras en Google Maps (Places API New)
  const [poiSearchOpen, setPoiSearchOpen] = useState(false);
  const [menuMovilOpen, setMenuMovilOpen] = useState(false);
  const [poiQuery, setPoiQuery] = useState('');
  const [poiSuggestions, setPoiSuggestions] = useState([]);
  const [poiSearching, setPoiSearching] = useState(false);
  const googlePlacesBlockedRef = useRef(false);
  const sessionTokenRef = useRef(null);
  const mapTrackedRef = useRef(false);

  // Registrar 1 carga de Dynamic Maps por sesión de mapa para telemetría Admin
  useEffect(() => {
    if (mapsKey && !authError && !mapTrackedRef.current) {
      mapTrackedRef.current = true;
      api('POST', '/api/usage', { sku: 'dynamic_maps', delta: 1 }).catch(() => {});
    }
  }, [mapsKey, authError]);

  // Limpiar selección de negocio y modo radio al cambiar de pestaña
  useEffect(() => {
    if (tab !== 'ruta') {
      setSelectedPoi(null);
      setPoiSearchOpen(false);
      setPoiSuggestions([]);
      setRadiusMode(false);
      setRadiusCenter(null);
    }
  }, [tab]);

  // Analítica local ($0 Google API): semáforo de última visita, tiendas de paso y selección por radio
  const mapaUltimaVisita = useMemo(
    () => (showSemaforo ? construirMapaUltimaVisita(historial) : new globalThis.Map()),
    [showSemaforo, historial]
  );

  const tiendasDePasoMap = useMemo(
    () => (showDePaso && tab === 'ruta' ? encontrarTiendasDePaso(tiendas, tramos, puntos, dePasoRadioKm) : new globalThis.Map()),
    [showDePaso, tab, tiendas, tramos, puntos, dePasoRadioKm]
  );

  const tiendasEnRadio = useMemo(() => {
    if (!radiusMode || !radiusCenter || tab !== 'ruta') return [];
    const baseList = filtroMisTiendasActivo
      ? tiendas.filter((t) => t.ingeniero === ingenieroActivo)
      : tiendas;
    return encontrarTiendasEnRadio(baseList, radiusCenter, radiusKm);
  }, [radiusMode, radiusCenter, tab, filtroMisTiendasActivo, tiendas, ingenieroActivo, radiusKm]);

  const capasActivasCount =
    (showTraffic ? 1 : 0) +
    (showSemaforo ? 1 : 0) +
    (showDePaso ? 1 : 0) +
    (radiusMode ? 1 : 0) +
    (tilt3D ? 1 : 0);

  // Autocompletado de lugares: Places API (New) con fallback automático gratuito (OSM Nominatim)
  useEffect(() => {
    if (tab !== 'ruta' || !poiSearchOpen) return;
    const q = poiQuery.trim();
    if (q.length < 3) {
      setPoiSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPoiSearching(true);
      const center = cameraCenterRef.current || { lat: 16.7528, lng: -93.1147 };
      try {
        if (!googlePlacesBlockedRef.current && window.google?.maps?.importLibrary) {
          try {
            const { AutocompleteSuggestion, AutocompleteSessionToken } =
              await window.google.maps.importLibrary('places');
            if (!sessionTokenRef.current) {
              sessionTokenRef.current = new AutocompleteSessionToken();
            }
            const d = 0.5;
            const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
              input: q,
              sessionToken: sessionTokenRef.current,
              includedRegionCodes: ['mx'],
              locationBias: {
                west: center.lng - d,
                east: center.lng + d,
                south: center.lat - d,
                north: center.lat + d,
              },
            });
            if (!cancelled) {
              setPoiSuggestions(
                (suggestions || [])
                  .map((s) => s.placePrediction)
                  .filter(Boolean)
                  .slice(0, 5)
                  .map((pred) => ({
                    placeId: pred.placeId,
                    source: 'google',
                    name: pred.mainText?.text || pred.text?.text || q,
                    address: pred.secondaryText?.text || '',
                    rawPrediction: pred,
                  }))
              );
            }
            return;
          } catch {
            // Places API (New) no habilitada en la llave -> latch para no reintentar y usar respaldo gratuito
            googlePlacesBlockedRef.current = true;
          }
        }

        // Respaldo gratuito 100% funcional vía OpenStreetMap Nominatim
        const osmRows = await api('POST', '/api/places-search', {
          q,
          lat: center.lat,
          lng: center.lng,
        });
        if (!cancelled) {
          setPoiSuggestions(Array.isArray(osmRows) ? osmRows.slice(0, 5) : []);
        }
      } catch {
        if (!cancelled) setPoiSuggestions([]);
      } finally {
        if (!cancelled) setPoiSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [poiQuery, poiSearchOpen, tab]);

  const handleSelectPrediction = async (item) => {
    if (!item) return;
    setPoiSuggestions([]);
    setPoiQuery('');
    setPoiSearchOpen(false);

    // Si proviene del respaldo gratuito OSM ya trae coordenadas exactas
    if (item.source === 'osm' && item.lat != null && item.lng != null) {
      cameraCenterRef.current = { lat: item.lat, lng: item.lng };
      setSelectedPoi({
        loading: false,
        placeId: item.placeId,
        name: item.name,
        address: item.address,
        lat: item.lat,
        lng: item.lng,
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`,
      });
      return;
    }

    const prediction = item.rawPrediction;
    if (!prediction) return;
    const reqId = ++poiReqRef.current;
    setSelectedPoi({
      loading: true,
      placeId: item.placeId,
      name: item.name || 'Consultando lugar…',
      address: item.address || '',
      lat: null,
      lng: null,
      googleMapsUri: '',
    });
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
      });
      sessionTokenRef.current = null;
      api('POST', '/api/usage', { sku: 'places_autocomplete', delta: 1 }).catch(() => {});
      if (poiReqRef.current !== reqId) return;
      const loc = place.location;
      const lat = typeof loc?.lat === 'function' ? loc.lat() : (loc?.lat ?? null);
      const lng = typeof loc?.lng === 'function' ? loc.lng() : (loc?.lng ?? null);
      if (lat != null && lng != null) {
        cameraCenterRef.current = { lat, lng };
      }
      setSelectedPoi({
        loading: false,
        placeId: item.placeId,
        name: place.displayName || item.name || 'LUGAR GOOGLE MAPS',
        address: place.formattedAddress || item.address || '',
        lat,
        lng,
        googleMapsUri:
          place.googleMapsURI ||
          (lat != null && lng != null
            ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
            : ''),
      });
    } catch {
      if (poiReqRef.current === reqId) setSelectedPoi(null);
    }
  };

  // Tema del mapa: sincronizado por defecto con el dark mode de la app, con toggle manual
  const [isDarkMap, setIsDarkMap] = useState(() => Boolean(dark));
  useEffect(() => {
    setIsDarkMap(Boolean(dark));
  }, [dark]);

  // Persistir última posición y nivel de zoom para que el cambio de tema no desplace la vista
  const cameraCenterRef = useRef({ lat: 16.7528, lng: -93.1147 });
  const cameraZoomRef = useRef(12);
  const hasUserMovedCameraRef = useRef(false);

  useEffect(() => {
    setMapType(tab === 'corregir' ? 'hybrid' : 'roadmap');
  }, [tab]);

  useEffect(() => {
    if (!mapsKey) return;
    setAuthError(false);
    const prev = window.gm_authFailure;
    window.gm_authFailure = () => setAuthError(true);
    return () => {
      window.gm_authFailure = prev;
    };
  }, [mapsKey]);

  const paradasPorNombre = useMemo(() => {
    const m = new globalThis.Map();
    ruta.paradas.forEach((p, idx) => {
      if (!p.temporal) {
        const prev = m.get(p.nombre) || [];
        m.set(p.nombre, [...prev, idx + 1]);
      }
    });
    return m;
  }, [ruta.paradas]);

  const googleMapsRouteUrl = useMemo(() => {
    if (puntos.length < 2) return null;
    return 'https://www.google.com/maps/dir/' + puntos.map((p) => `${p.lat},${p.lng}`).join('/');
  }, [puntos]);

  const fallbackEmbedUrl = useMemo(() => {
    let lat = 16.752,
      lng = -93.116,
      z = 12,
      t = mapType === 'hybrid' ? 'h' : 'm';
    if (tab === 'corregir' && sel && sel.lat != null) {
      lat = sel.lat;
      lng = sel.lng;
      z = 19;
      t = 'h';
    } else if (ruta.paradas.length) {
      const u = ruta.paradas.at(-1);
      lat = u.lat;
      lng = u.lng;
      z = 14;
    } else {
      const b = tiendas.find((x) => x.nombre === baseNombre) || tiendas[0];
      if (b) {
        lat = b.lat;
        lng = b.lng;
        z = 13;
      }
    }
    return `https://www.google.com/maps?q=${lat},${lng}&hl=es&z=${z}&t=${t}&output=embed`;
  }, [tab, sel?.lat, sel?.lng, ruta.paradas, tiendas, baseNombre, mapType]);

  const selBloqueada = !isAdmin || Boolean(sel && !sel.nueva && sel.verificada && !sel.desbloqueada);
  const deltaMeters = sel?.orig && sel?.lat != null ? haversineM(sel.orig, sel) : 0;
  const rumbo = sel?.orig && sel?.lat != null ? rumboCardinal(sel.orig, sel) : '';

  const capasPanel = (
    <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Capas del mapa</span>
                    <Badge variant="outline" className="text-[11px] font-mono">
                      Costo $0
                    </Badge>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="layer-traffic" className="flex items-center gap-2 text-xs cursor-pointer">
                        <TrafficSignal weight="duotone" className="h-4 w-4 text-amber-500 shrink-0" />
                        <span>Tráfico en vivo</span>
                      </Label>
                      <Switch id="layer-traffic" checked={showTraffic} onCheckedChange={setShowTraffic} />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="layer-semaforo" className="flex items-center gap-2 text-xs cursor-pointer">
                        <Target weight="duotone" className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span>Semáforo última visita</span>
                      </Label>
                      <Switch id="layer-semaforo" checked={showSemaforo} onCheckedChange={setShowSemaforo} />
                    </div>

                    {tab === 'ruta' && (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="layer-depaso" className="flex items-center gap-2 text-xs cursor-pointer">
                              <Path weight="duotone" className="h-4 w-4 text-sky-500 shrink-0" />
                              <span>Tiendas de paso</span>
                            </Label>
                            <Switch id="layer-depaso" checked={showDePaso} onCheckedChange={setShowDePaso} />
                          </div>
                          {showDePaso && (
                            <div className="flex items-center gap-1 pl-6">
                              {[5, 10].map((km) => (
                                <Button
                                  key={km}
                                  type="button"
                                  size="xs"
                                  variant={dePasoRadioKm === km ? 'default' : 'outline'}
                                  onClick={() => setDePasoRadioKm(km)}
                                  className="h-6 text-[11px]"
                                >
                                  ≤ {km} km
                                </Button>
                              ))}
                              <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
                                {tiendasDePasoMap.size} cerca
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="layer-radio" className="flex items-center gap-2 text-xs cursor-pointer">
                            <CirclesThreePlus weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                            <span>Selección por radio</span>
                          </Label>
                          <Switch
                            id="layer-radio"
                            checked={radiusMode}
                            onCheckedChange={(v) => {
                              setRadiusMode(v);
                              if (v && !radiusCenter) {
                                setRadiusCenter(cameraCenterRef.current || { lat: 16.7528, lng: -93.1147 });
                              } else if (!v) {
                                setRadiusCenter(null);
                              }
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="layer-badges" className="flex items-center gap-2 text-xs cursor-pointer">
                            <TagSimple weight="duotone" className="h-4 w-4 text-blue-500 shrink-0" />
                            <span>Badges km/min por tramo</span>
                          </Label>
                          <Switch id="layer-badges" checked={showLegBadges} onCheckedChange={setShowLegBadges} />
                        </div>
                      </>
                    )}

                    <Separator />

                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="layer-cluster" className="flex items-center gap-2 text-xs cursor-pointer">
                        <Storefront weight="duotone" className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span>Agrupar pines (zoom bajo)</span>
                      </Label>
                      <Switch id="layer-cluster" checked={enableClustering} onCheckedChange={setEnableClustering} />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="layer-3d" className="flex items-center gap-2 text-xs cursor-pointer">
                        <Cube weight="duotone" className="h-4 w-4 text-purple-500 shrink-0" />
                        <span>Vista inclinada 3D</span>
                      </Label>
                      <Switch
                        id="layer-3d"
                        checked={tilt3D}
                        onCheckedChange={(v) => {
                          setTilt3D(v);
                          if (v && mapType === 'terrain') {
                            setMapType('roadmap');
                          }
                        }}
                      />
                    </div>

                  </div>
    </>
  );

  return (
    <div className="relative h-full w-full bg-muted/40 overflow-hidden select-none">
      {/* ================= HUD SUPERIOR UNIFICADO (0 SOLAPAMIENTO EN MÓVIL Y ESCRITORIO) ================= */}
      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 sm:inset-x-3 sm:top-3 z-20 flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
        {/* CONTROLES DE VISTA Y TEMA (En móvil arriba full-width deslizable; en desktop arriba derecha) */}
        <Card className="pointer-events-auto lg:order-2 hidden sm:flex items-center gap-1 border-border/80 bg-card/95 p-1 shadow-md backdrop-blur-md max-w-full overflow-x-auto scrollbar-none self-start lg:self-auto shrink-0">
          <ActionTooltip label="Mapa de carreteras">
            <Button
              variant={mapType === 'roadmap' ? 'default' : 'ghost'}
              size="xs"
              className="h-7 pointer-coarse:min-h-8 shrink-0"
              onClick={() => setMapType('roadmap')}
            >
              <MapTrifold weight={mapType === 'roadmap' ? 'duotone' : 'regular'} />
              <span>Mapa</span>
            </Button>
          </ActionTooltip>
          <ActionTooltip label="Vista satelital con calles">
            <Button
              variant={mapType === 'hybrid' ? 'default' : 'ghost'}
              size="xs"
              className="h-7 pointer-coarse:min-h-8 shrink-0"
              onClick={() => setMapType('hybrid')}
            >
              <GlobeHemisphereWest weight={mapType === 'hybrid' ? 'duotone' : 'regular'} />
              <span>Satélite</span>
            </Button>
          </ActionTooltip>
          <ActionTooltip label="Vista topográfica de relieve y sierra">
            <Button
              variant={mapType === 'terrain' ? 'default' : 'ghost'}
              size="xs"
              className="h-7 pointer-coarse:min-h-8 shrink-0 hidden sm:inline-flex"
              onClick={() => setMapType('terrain')}
            >
              <Mountains weight={mapType === 'terrain' ? 'duotone' : 'regular'} />
              <span>Relieve</span>
            </Button>
          </ActionTooltip>
          <ActionTooltip label={isDarkMap ? 'Cambiar mapa a modo claro' : 'Cambiar mapa a modo oscuro (noche)'}>
            <Button
              variant={isDarkMap ? 'secondary' : 'ghost'}
              size="icon-xs"
              className="h-7 w-7 pointer-coarse:h-8 pointer-coarse:w-8 shrink-0"
              onClick={() => setIsDarkMap((v) => !v)}
              aria-label="Tema del mapa"
            >
              {isDarkMap ? (
                <Moon weight="duotone" className="h-3.5 w-3.5 text-blue-400" />
              ) : (
                <Sun weight="duotone" className="h-3.5 w-3.5 text-amber-500" />
              )}
            </Button>
          </ActionTooltip>
          {!authError && (
            <>
              {tab === 'ruta' && misTiendasCount > 0 && (
                <ActionTooltip
                  label={
                    soloMisTiendas
                      ? `Mostrando tus ${misTiendasCount} tiendas (clic para ver las ${tiendas.length})`
                      : `Mostrando todas las ${tiendas.length} tiendas (clic para filtrar solo tus ${misTiendasCount})`
                  }
                >
                  <Button
                    variant={soloMisTiendas ? 'secondary' : 'ghost'}
                    size="xs"
                    className="h-7 pointer-coarse:min-h-8 shrink-0"
                    onClick={() =>
                      setSoloMisTiendas((v) => {
                        const next = !v;
                        try {
                          localStorage.setItem('ruteo.mapaSoloMisTiendas', next ? '1' : '0');
                        } catch {}
                        return next;
                      })
                    }
                  >
                    <Storefront weight={soloMisTiendas ? 'duotone' : 'regular'} />
                    <span className="hidden min-[380px]:inline">
                      {soloMisTiendas ? `Mías (${misTiendasCount})` : 'Todas'}
                    </span>
                  </Button>
                </ActionTooltip>
              )}
              <ActionTooltip label="Mostrar u ocultar todos los nombres de tiendas">
                <Button
                  variant={showLabels ? 'secondary' : 'ghost'}
                  size="xs"
                  className="h-7 pointer-coarse:min-h-8 shrink-0"
                  onClick={() => setShowLabels((v) => !v)}
                >
                  <TagSimple weight={showLabels ? 'duotone' : 'regular'} />
                  <span className="hidden min-[380px]:inline">Nombres</span>
                </Button>
              </ActionTooltip>

              {/* Menú unificado de Capas Inteligentes ($0 Google Maps API) */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant={capasActivasCount > 0 ? 'secondary' : 'ghost'}
                    size="xs"
                    className="h-7 pointer-coarse:min-h-8 shrink-0 gap-1"
                  >
                    <Stack weight={capasActivasCount > 0 ? 'duotone' : 'regular'} className="h-3.5 w-3.5" />
                    <span className="hidden min-[380px]:inline">Capas</span>
                    {capasActivasCount > 0 && (
                      <Badge variant="default" className="h-4 px-1 text-[11px] leading-none tabular-nums">
                        {capasActivasCount}
                      </Badge>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" collisionPadding={12} className="w-76 max-w-[calc(100vw-1.5rem)] max-h-[min(70dvh,32rem)] overflow-y-auto overscroll-contain p-3 space-y-3">
                  {capasPanel}
                </PopoverContent>
              </Popover>
              <ActionTooltip label="Encuadrar mapa">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="h-7 w-7 pointer-coarse:h-8 pointer-coarse:w-8 shrink-0"
                  onClick={() => setFitTrigger((c) => c + 1)}
                  aria-label="Encuadrar mapa"
                >
                  <CornersOut weight="bold" />
                </Button>
              </ActionTooltip>
            </>
          )}
          {googleMapsRouteUrl && (
            <ActionTooltip label="Abrir recorrido en Google Maps">
              <Button asChild variant="ghost" size="xs" className="h-7 pointer-coarse:min-h-8 shrink-0">
                <a href={googleMapsRouteUrl} target="_blank" rel="noopener noreferrer">
                  <ArrowSquareOut weight="bold" />
                  <span className="hidden sm:inline">Maps</span>
                </a>
              </Button>
            </ActionTooltip>
          )}
        </Card>

        {/* MENÚ MÓVIL (hamburguesa → Sheet inferior shadcn): agrupa todo lo que no cabe en pantallas chicas */}
        <Card className="pointer-events-auto lg:order-2 flex sm:hidden items-center gap-1 border-border/80 bg-card/95 p-1 shadow-md backdrop-blur-md self-start shrink-0">
          <Button
            variant="ghost"
            size="xs"
            className="h-8 pointer-coarse:min-h-10 shrink-0 gap-1.5"
            onClick={() => setMenuMovilOpen(true)}
            aria-label="Abrir menú del mapa"
          >
            <List weight="bold" className="h-4 w-4" />
            <span>Menú</span>
            {capasActivasCount > 0 && (
              <Badge variant="default" className="h-4 px-1 text-[11px] leading-none tabular-nums">
                {capasActivasCount}
              </Badge>
            )}
          </Button>
          <Button
            variant={mapType === 'roadmap' ? 'default' : 'ghost'}
            size="xs"
            className="h-8 pointer-coarse:min-h-10 shrink-0"
            onClick={() => setMapType('roadmap')}
          >
            <MapTrifold weight={mapType === 'roadmap' ? 'duotone' : 'regular'} />
            <span>Mapa</span>
          </Button>
          <Button
            variant={mapType === 'hybrid' ? 'default' : 'ghost'}
            size="xs"
            className="h-8 pointer-coarse:min-h-10 shrink-0"
            onClick={() => setMapType('hybrid')}
          >
            <GlobeHemisphereWest weight={mapType === 'hybrid' ? 'duotone' : 'regular'} />
            <span>Satélite</span>
          </Button>
        </Card>

        <Sheet open={menuMovilOpen} onOpenChange={setMenuMovilOpen}>
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>Opciones del mapa</SheetTitle>
              <SheetDescription>Vista, filtros y capas · Costo $0</SheetDescription>
            </SheetHeader>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tipo de mapa</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  ['roadmap', 'Mapa', MapTrifold],
                  ['hybrid', 'Satélite', GlobeHemisphereWest],
                  ['terrain', 'Relieve', Mountains],
                ].map(([id, label, Icon]) => (
                  <Button
                    key={id}
                    variant={mapType === id ? 'default' : 'outline'}
                    className="h-10 pointer-coarse:min-h-11 gap-1.5"
                    onClick={() => {
                      setMapType(id);
                      if (id === 'terrain') setTilt3D(false);
                    }}
                  >
                    <Icon weight={mapType === id ? 'duotone' : 'regular'} className="h-4 w-4" />
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="m-tema" className="flex items-center gap-2 text-sm cursor-pointer">
                  {isDarkMap ? (
                    <Moon weight="duotone" className="h-4 w-4 text-blue-400 shrink-0" />
                  ) : (
                    <Sun weight="duotone" className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                  <span>Mapa en modo noche</span>
                </Label>
                <Switch id="m-tema" checked={isDarkMap} onCheckedChange={setIsDarkMap} />
              </div>
              {!authError && (
                <>
                  {tab === 'ruta' && misTiendasCount > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="m-mias" className="flex items-center gap-2 text-sm cursor-pointer">
                        <Storefront weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                        <span>Solo mis tiendas ({misTiendasCount})</span>
                      </Label>
                      <Switch
                        id="m-mias"
                        checked={soloMisTiendas}
                        onCheckedChange={(next) => {
                          setSoloMisTiendas(next);
                          try {
                            localStorage.setItem('ruteo.mapaSoloMisTiendas', next ? '1' : '0');
                          } catch {}
                        }}
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="m-nombres" className="flex items-center gap-2 text-sm cursor-pointer">
                      <TagSimple weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                      <span>Mostrar nombres</span>
                    </Label>
                    <Switch id="m-nombres" checked={showLabels} onCheckedChange={setShowLabels} />
                  </div>
                </>
              )}
            </div>

            <Separator />
            {capasPanel}
            <Separator />

            <div className="grid grid-cols-2 gap-1.5">
              {!authError && (
                <Button
                  variant="outline"
                  className="h-10 pointer-coarse:min-h-11 gap-1.5"
                  onClick={() => {
                    setFitTrigger((c) => c + 1);
                    setMenuMovilOpen(false);
                  }}
                >
                  <CornersOut weight="bold" className="h-4 w-4" />
                  Encuadrar
                </Button>
              )}
              {googleMapsRouteUrl && (
                <Button asChild variant="outline" className="h-10 pointer-coarse:min-h-11 gap-1.5">
                  <a href={googleMapsRouteUrl} target="_blank" rel="noopener noreferrer">
                    <ArrowSquareOut weight="bold" className="h-4 w-4" />
                    Google Maps
                  </a>
                </Button>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {/* RESUMEN DE RUTA + BUSCADOR DE LUGARES GOOGLE MAPS (En móvil debajo sin chocar; en desktop izquierda) */}
        {tab === 'ruta' && (
          <div className="pointer-events-none lg:order-1 flex flex-col items-start gap-2 w-full sm:max-w-96 min-w-0">
            {ruta.paradas.length > 0 && (
              <Card className="pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-border/80 bg-card/95 px-2.5 sm:px-3 py-1.5 shadow-md backdrop-blur-md max-w-full">
                <TypographySmall className="font-semibold tabular-nums">
                  {totales.km} km
                </TypographySmall>
                <Separator orientation="vertical" className="h-3.5" />
                <TypographyMuted className="tabular-nums text-[11px] sm:text-xs">
                  {totales.seg ? duracion(totales.seg) : '0 min'}
                </TypographyMuted>
                <Separator orientation="vertical" className="h-3.5" />
                <TypographyMuted className="tabular-nums text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  {pesos(totales.costo)}
                </TypographyMuted>
                <Separator orientation="vertical" className="h-3.5 hidden min-[360px]:block" />
                <span className="text-[11px] sm:text-xs font-medium text-muted-foreground tabular-nums hidden min-[360px]:inline">
                  {ruta.paradas.length} {ruta.paradas.length === 1 ? 'parada' : 'paradas'}
                </span>
              </Card>
            )}

            {/* Buscador rápido de hoteles, gasolineras y negocios */}
            <div className="pointer-events-auto relative w-full sm:w-auto">
              {!poiSearchOpen ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setPoiSearchOpen(true)}
                  className="bg-card/95 backdrop-blur-md border-border/80 shadow-md h-8 pointer-coarse:min-h-9 px-2.5 gap-1.5 text-xs font-medium"
                >
                  <MagnifyingGlass weight="bold" className="h-3.5 w-3.5 text-primary" />
                  <span>Buscar hotel / negocio</span>
                </Button>
              ) : (
                <Card className="w-full sm:w-80 border-primary/40 bg-card/95 p-1.5 shadow-xl backdrop-blur-md">
                  <div className="flex items-center gap-1.5 px-1">
                    {poiSearching ? (
                      <SpinnerGap className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                    ) : (
                      <MagnifyingGlass weight="bold" className="h-3.5 w-3.5 text-primary shrink-0" />
                    )}
                    <Input
                      type="text"
                      size="sm"
                      value={poiQuery}
                      onChange={(e) => setPoiQuery(e.target.value)}
                      placeholder="Hotel, gasolinera, restaurante…"
                      autoFocus
                      className="h-8 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setPoiSearchOpen(false);
                        setPoiQuery('');
                        setPoiSuggestions([]);
                      }}
                      className="h-7 w-7 shrink-0"
                      aria-label="Cerrar buscador de lugares"
                    >
                      <X weight="bold" className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  {poiSuggestions.length > 0 && (
                    <div className="mt-1.5 divide-y divide-border/60 border-t border-border/60 max-h-52 overflow-y-auto">
                      {poiSuggestions.map((item) => (
                        <Button
                          key={item.placeId}
                          type="button"
                          variant="ghost"
                          onClick={() => handleSelectPrediction(item)}
                          className="h-auto w-full items-start justify-start gap-2 rounded-none px-2 py-2.5 text-left font-normal whitespace-normal hover:bg-accent/70"
                        >
                          <Storefront weight="duotone" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-foreground">
                              {item.name}
                            </div>
                            {item.address && (
                              <div className="truncate text-[11px] text-muted-foreground">
                                {item.address}
                              </div>
                            )}
                          </div>
                        </Button>
                      ))}
                    </div>
                  )}

                  {!poiSearching && poiQuery.trim().length >= 3 && poiSuggestions.length === 0 && (
                    <div className="mt-1.5 border-t border-border/60 px-2 py-2 text-[11px] text-muted-foreground">
                      Sin resultados. Prueba agregando ciudad (ej. &quot;Hotel Palenque Chiapas&quot;).
                    </div>
                  )}
                </Card>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ================= BARRA FLOTANTE AL EDITAR COORDENADA ================= */}
      {tab === 'corregir' && sel && (
        <Card className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg border-border bg-card/95 px-3.5 py-2 shadow-lg backdrop-blur-md max-w-[92%]">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {sel.eco && sel.eco !== '0' && (
                <Badge variant="outline" className="font-mono text-[11px] px-1 py-0 text-muted-foreground">
                  ECO {sel.eco}
                </Badge>
              )}
              <TypographySmall className="truncate font-semibold">
                {sel.nombre || 'Nueva tienda'}
              </TypographySmall>
              {selBloqueada && (
                <Badge
                  variant="secondary"
                  className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px] gap-1"
                >
                  <LockKey weight="fill" className="h-3 w-3" />
                  Verificada
                </Badge>
              )}
              {sel.zona && (
                <span className="text-[11px] text-muted-foreground font-normal">
                  ({sel.zona})
                </span>
              )}
              {deltaMeters > 1 && (
                <Badge variant="secondary" className="text-[11px]">
                  {deltaMeters < 1000
                    ? `${Math.round(deltaMeters)} m`
                    : `${(deltaMeters / 1000).toFixed(2)} km`}{' '}
                  ({rumbo})
                </Badge>
              )}
            </div>
            <TypographyMono className="text-[11px] text-muted-foreground tabular-nums">
              {sel.lat != null
                ? `${sel.lat.toFixed(6)}, ${sel.lng.toFixed(6)}`
                : 'Haz clic en el mapa para ubicar'}
            </TypographyMono>
          </div>
          {sel.lat != null && (
            <div className="flex items-center gap-1.5">
              <Button asChild variant="outline" size="xs">
                <a
                  href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${sel.lat},${sel.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Binoculars weight="duotone" />
                  Street View
                </a>
              </Button>
              {isAdmin &&
                (selBloqueada ? (
                  <Button variant="secondary" size="xs" onClick={() => onUnlockSelected?.(true)}>
                    <LockKeyOpen weight="duotone" />
                    Desbloquear pin
                  </Button>
                ) : (
                  <Button size="xs" onClick={() => onSaveSelected()}>
                    <CheckCircle weight="duotone" />
                    Guardar
                  </Button>
                ))}
            </div>
          )}
        </Card>
      )}

      {/* ================= TARJETA DE LUGAR DE GOOGLE MAPS (POI) ================= */}
      {tab === 'ruta' && selectedPoi && (
        <Card className="pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 border-primary/35 bg-card/95 p-3 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                {selectedPoi.loading ? (
                  <SpinnerGap weight="bold" className="h-4 w-4 animate-spin" />
                ) : (
                  <Storefront weight="duotone" className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <TypographySmall className="font-semibold text-xs truncate">
                    {selectedPoi.name}
                  </TypographySmall>
                  <Badge
                    variant="outline"
                    className="text-[11px] px-1.5 py-0 h-4 shrink-0 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
                  >
                    Google Maps
                  </Badge>
                </div>
                {selectedPoi.address ? (
                  <TypographyMuted className="text-[11px] truncate block mt-0.5">
                    {selectedPoi.address}
                  </TypographyMuted>
                ) : selectedPoi.lat != null ? (
                  <TypographyMono className="text-[11px] text-muted-foreground block mt-0.5">
                    {selectedPoi.lat.toFixed(6)}, {selectedPoi.lng.toFixed(6)}
                  </TypographyMono>
                ) : null}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon-xs"
              className="shrink-0"
              onClick={() => setSelectedPoi(null)}
              aria-label="Cerrar lugar seleccionado"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </Button>
          </div>

          {!selectedPoi.loading && (
            <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5">
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  const p = selectedPoi;
                  setSelectedPoi(null);
                  onAddDetour?.({
                    lat: p.lat,
                    lng: p.lng,
                    nombre: p.name,
                    link: p.googleMapsUri,
                  });
                }}
              >
                <PencilSimple weight="bold" className="h-3.5 w-3.5" />
                <span>Editar nombre</span>
              </Button>
              <Button
                size="xs"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => {
                  const p = selectedPoi;
                  setSelectedPoi(null);
                  if (onAddPoiStop) {
                    onAddPoiStop({
                      nombre: p.name,
                      lat: p.lat,
                      lng: p.lng,
                      link: p.googleMapsUri,
                    });
                  } else {
                    onAddDetour?.({
                      lat: p.lat,
                      lng: p.lng,
                      nombre: p.name,
                      link: p.googleMapsUri,
                    });
                  }
                }}
              >
                <Plus weight="bold" className="h-3.5 w-3.5" />
                <span>Agregar a la ruta</span>
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* ================= LIENZO DE GOOGLE MAPS ================= */}
      {!mapsKey ? (
        <div className="flex h-full w-full items-center justify-center">
          <TypographyMuted>Cargando mapa…</TypographyMuted>
        </div>
      ) : authError ? (
        <div className="flex h-full w-full flex-col pt-14">
          {bannerOpen && (
            <Card className="mx-3 mb-2 flex flex-wrap items-center gap-2 border-border bg-card/95 px-3.5 py-2 shadow-sm">
              <Warning weight="duotone" className="h-4 w-4 text-amber-500 shrink-0" />
              <TypographyMuted>
                <strong className="text-foreground">Propagando Maps JavaScript API…</strong> Presiona
                Reintentar para cargar el mapa interactivo:
              </TypographyMuted>
              <Button size="xs" onClick={() => setAuthError(false)}>
                <ArrowClockwise weight="bold" />
                Reintentar
              </Button>
              <ActionTooltip label="Ocultar aviso">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="ml-auto"
                  onClick={() => setBannerOpen(false)}
                >
                  <X weight="bold" />
                </Button>
              </ActionTooltip>
            </Card>
          )}
          <iframe
            src={fallbackEmbedUrl}
            className="h-full w-full flex-1 border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            title="Google Maps Sureste"
          />
        </div>
      ) : (
        <APIProvider apiKey={mapsKey} language="es" region="MX" version="weekly">
          <div className="h-full w-full">
            <Map
              key={isDarkMap ? 'map-dark' : 'map-light'}
              colorScheme={isDarkMap ? ColorScheme.DARK : ColorScheme.LIGHT}
              defaultCenter={cameraCenterRef.current}
              defaultZoom={cameraZoomRef.current}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapType}
              gestureHandling="greedy"
              disableDefaultUI={false}
              mapTypeControl={false}
              fullscreenControl={false}
              streetViewControl={true}
              clickableIcons={tab === 'ruta'}
              internalUsageAttributionIds={['gmp_git_agentskills_v1']}
              onCameraChanged={(e) => {
                if (e.detail?.center) {
                  cameraCenterRef.current = e.detail.center;
                  hasUserMovedCameraRef.current = true;
                }
                if (e.detail?.zoom) {
                  cameraZoomRef.current = e.detail.zoom;
                  setLiveZoom((prev) => (Math.round(prev) === Math.round(e.detail.zoom) ? prev : Math.round(e.detail.zoom)));
                  hasUserMovedCameraRef.current = true;
                }
              }}
              onClick={async (e) => {
                if (tab === 'corregir' && sel && !selBloqueada && e.detail?.latLng) {
                  onMoveSelected(e.detail.latLng.lat, e.detail.latLng.lng);
                  return;
                }
                if (tab === 'ruta' && radiusMode && e.detail?.latLng) {
                  setRadiusCenter({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
                  return;
                }
                if (tab === 'ruta') {
                  const placeId = e.detail?.placeId;
                  const latLng = e.detail?.latLng;
                  if (placeId) {
                    // Evita el popup blanco nativo de Google para mostrar nuestra tarjeta rápida
                    e.stop?.();
                    const reqId = ++poiReqRef.current;
                    const fallbackLat = latLng?.lat ?? null;
                    const fallbackLng = latLng?.lng ?? null;
                    setSelectedPoi({
                      loading: true,
                      placeId,
                      name: 'Detectando negocio en Google Maps…',
                      address: '',
                      lat: fallbackLat,
                      lng: fallbackLng,
                      googleMapsUri: '',
                    });
                    try {
                      const { Place } = await window.google.maps.importLibrary('places');
                      const place = new Place({ id: placeId });
                      await place.fetchFields({
                        fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
                      });
                      api('POST', '/api/usage', { sku: 'places_details', delta: 1 }).catch(() => {});
                      if (poiReqRef.current !== reqId) return;
                      const loc = place.location;
                      const lat = typeof loc?.lat === 'function' ? loc.lat() : (loc?.lat ?? fallbackLat);
                      const lng = typeof loc?.lng === 'function' ? loc.lng() : (loc?.lng ?? fallbackLng);
                      setSelectedPoi({
                        loading: false,
                        placeId,
                        name: place.displayName || 'LUGAR GOOGLE MAPS',
                        address: place.formattedAddress || '',
                        lat,
                        lng,
                        googleMapsUri:
                          place.googleMapsURI ||
                          (lat != null && lng != null
                            ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${placeId}`
                            : ''),
                      });
                    } catch {
                      if (poiReqRef.current !== reqId) return;
                      setSelectedPoi(null);
                      if (fallbackLat != null && fallbackLng != null) {
                        onAddDetour?.({ lat: fallbackLat, lng: fallbackLng });
                      }
                    }
                  } else if (selectedPoi) {
                    setSelectedPoi(null);
                  }
                }
              }}
              onContextmenu={(e) => {
                if (tab === 'ruta' && e.detail?.latLng) {
                  onAddDetour({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
                }
              }}
              className="h-full w-full"
            >
              <MapCameraController
                tiendas={tiendas}
                puntos={puntos}
                baseNombre={baseNombre}
                tab={tab}
                sel={sel}
                fitTrigger={fitTrigger}
                hasCustomCamera={hasUserMovedCameraRef.current}
              />
              <RoutePolylines
                puntos={puntos}
                tramos={tramos}
                tab={tab}
                sel={sel}
                dark={isDarkMap}
                hoveredLegIdx={hoveredLegIdx}
              />
              <TrafficLayerOverlay active={showTraffic} />
              <TiltController enabled={tilt3D} />
              <RouteLegBadges
                puntos={puntos}
                tramos={tramos}
                visible={tab === 'ruta' && showLegBadges}
                dark={isDarkMap}
              />
              <RadiusSelectionOverlay
                active={tab === 'ruta' && radiusMode}
                center={radiusCenter}
                radiusKm={radiusKm}
                dark={isDarkMap}
                onMoveCenter={setRadiusCenter}
              />

              {/* Marcadores de tiendas (con clustering inteligente en zoom bajo y semáforo de última visita) */}
              {(() => {
                const visibles = [];
                const siempreIndividuales = [];

                for (const t of tiendas) {
                  const esSel = tab === 'corregir' && sel?.nombre === t.nombre;
                  const nums = tab !== 'corregir' ? paradasPorNombre.get(t.nombre) : null;
                  const esBase = tab !== 'corregir' && t.nombre === baseNombre;
                  const esCedis = Boolean(
                    t.nombre?.toUpperCase().includes('CEDIS') ||
                    t.nombre?.toUpperCase().includes('ALMACEN')
                  );
                  const esCrossDock = Boolean(
                    t.nombre?.toUpperCase().includes('CROSS') ||
                    t.nombre?.toUpperCase().includes('DOCK')
                  );
                  const esResguardo = Boolean(t.nombre?.toUpperCase().includes('RESGUARDO'));
                  if (tab !== 'corregir' && esResguardo && !esBase) continue;

                  const esHubLogistico = esCedis || esCrossDock || esResguardo || esBase;
                  if (
                    filtroMisTiendasActivo &&
                    !nums &&
                    !esHubLogistico &&
                    t.ingeniero !== ingenieroActivo
                  ) {
                    continue;
                  }

                  const pos =
                    esSel && Number.isFinite(sel.lat) && Number.isFinite(sel.lng)
                      ? { lat: sel.lat, lng: sel.lng }
                      : { lat: t.lat, lng: t.lng };
                  if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) continue;

                  const dePasoInfo = tiendasDePasoMap.get(t.nombre);
                  if (esSel || nums || esHubLogistico || dePasoInfo) {
                    siempreIndividuales.push(t);
                  } else {
                    visibles.push(t);
                  }
                }

                const { singles, clusters } = enableClustering
                  ? agruparTiendasEnClusters(visibles, liveZoom)
                  : { singles: visibles, clusters: [] };

                const todosIndividuales = [...singles, ...siempreIndividuales];

                return (
                  <>
                    {clusters.map((cl) => (
                      <ClusterMarker key={cl.id} cluster={cl} dark={isDarkMap} />
                    ))}

                    {todosIndividuales.map((t) => {
                      const esSel = tab === 'corregir' && sel?.nombre === t.nombre;
                      const nums = tab !== 'corregir' ? paradasPorNombre.get(t.nombre) : null;
                      const esBase = tab !== 'corregir' && t.nombre === baseNombre;
                      const esCedis = Boolean(
                        t.nombre?.toUpperCase().includes('CEDIS') ||
                        t.nombre?.toUpperCase().includes('ALMACEN')
                      );
                      const esCrossDock = Boolean(
                        t.nombre?.toUpperCase().includes('CROSS') ||
                        t.nombre?.toUpperCase().includes('DOCK')
                      );
                      const esResguardo = Boolean(t.nombre?.toUpperCase().includes('RESGUARDO'));
                      const esHubLogistico = esCedis || esCrossDock || esResguardo || esBase;
                      const dePasoInfo = tiendasDePasoMap.get(t.nombre);
                      const visitaInfo = showSemaforo ? mapaUltimaVisita.get(t.nombre) : null;
                      const sem = showSemaforo && !esHubLogistico && !nums ? clasificarSemaforoVisita(visitaInfo) : null;

                      const pos =
                        esSel && Number.isFinite(sel.lat) && Number.isFinite(sel.lng)
                          ? { lat: sel.lat, lng: sel.lng }
                          : { lat: t.lat, lng: t.lng };
                      const mostrarLbl = showLabels || esSel || Boolean(nums) || esHubLogistico || Boolean(dePasoInfo);
                      const titleExtra = dePasoInfo
                        ? ` · De paso (+${dePasoInfo.kmDesvio} km)`
                        : showSemaforo && !esHubLogistico
                          ? visitaInfo
                            ? ` · Última visita: ${visitaInfo.fecha} (hace ${visitaInfo.diasDesde}d)`
                            : ' · Sin visitas registradas'
                          : '';

                      return (
                        <AdvancedMarker
                          key={t.nombre}
                          position={pos}
                          title={`${t.nombre}${titleExtra}`}
                          draggable={esSel && !selBloqueada}
                          zIndex={esSel ? 1000 : nums ? 500 : dePasoInfo ? 460 : esBase ? 450 : esCedis ? 440 : esCrossDock ? 435 : esResguardo ? 430 : 25}
                          onClick={() => {
                            if (tab === 'corregir') {
                              if (!sel?.nueva) onSelectStore(t.nombre);
                            } else {
                              onToggleStop(t.nombre);
                            }
                          }}
                          onDragEnd={(e) => {
                            if (esSel && !selBloqueada && e.latLng) {
                              onMoveSelected(e.latLng.lat(), e.latLng.lng());
                            }
                          }}
                        >
                          <div
                            className={cn(
                              'group relative flex items-center cursor-pointer transition-transform',
                              tab === 'corregir' && sel && !esSel && 'opacity-50 hover:opacity-100'
                            )}
                          >
                            {/* Marcador Visual del Pin */}
                            <div
                              className={cn(
                                'flex items-center justify-center rounded-full font-semibold shadow-md transition-all',
                                esSel
                                  ? 'h-7.5 w-7.5 bg-blue-600 text-white border-2 border-white ring-4 ring-blue-500/40 scale-110 shadow-lg'
                                  : nums
                                    ? isDarkMap
                                      ? 'h-6.5 min-w-6.5 px-1.5 bg-sky-500 text-slate-950 border-2 border-slate-950 ring-2 ring-sky-400/40 shadow-lg text-[11px] font-bold'
                                      : 'h-6.5 min-w-6.5 px-1.5 bg-blue-600 text-white border-2 border-white ring-2 ring-blue-500/35 shadow-lg text-[11px] font-bold'
                                    : dePasoInfo
                                      ? 'h-5.5 w-5.5 bg-cyan-500 text-slate-950 border-2 border-white ring-4 ring-cyan-400/45 shadow-lg scale-110'
                                      : esCedis
                                        ? isDarkMap
                                          ? 'h-7 w-7 bg-orange-500 text-white border-2 border-slate-950 ring-4 ring-orange-500/40 shadow-orange-500/40'
                                          : 'h-7 w-7 bg-orange-600 text-white border-2 border-white ring-4 ring-orange-500/35 shadow-orange-600/30'
                                        : esCrossDock
                                          ? isDarkMap
                                            ? 'h-7 w-7 bg-purple-500 text-white border-2 border-slate-950 ring-4 ring-purple-500/40 shadow-purple-500/40'
                                            : 'h-7 w-7 bg-purple-600 text-white border-2 border-white ring-4 ring-purple-500/35 shadow-purple-600/30'
                                          : esBase || esResguardo
                                            ? isDarkMap
                                              ? 'h-7 w-7 bg-amber-500 text-white border-2 border-slate-950 ring-4 ring-amber-500/40 shadow-amber-500/40'
                                              : 'h-7 w-7 bg-amber-600 text-white border-2 border-white ring-4 ring-amber-500/35 shadow-amber-600/30'
                                            : sem === 'reciente'
                                              ? 'h-4.5 w-4.5 bg-emerald-500 border-2 border-white ring-2 ring-emerald-500/40 shadow-md group-hover:scale-135'
                                              : sem === 'atencion'
                                                ? 'h-4.5 w-4.5 bg-amber-500 border-2 border-white ring-2 ring-amber-500/40 shadow-md group-hover:scale-135'
                                                : sem === 'urgente'
                                                  ? 'h-4.5 w-4.5 bg-rose-600 border-2 border-white ring-2 ring-rose-500/50 shadow-md group-hover:scale-135'
                                                  : isDarkMap
                                                    ? 'h-4 w-4 bg-rose-500 border-2 border-slate-950 ring-2 ring-rose-400/35 shadow-md hover:bg-rose-400 group-hover:scale-135'
                                                    : 'h-4 w-4 bg-rose-600 border-2 border-white ring-2 ring-rose-500/30 shadow-md hover:bg-rose-500 group-hover:scale-135'
                              )}
                            >
                              {nums ? (
                                nums.join(',')
                              ) : esSel ? (
                                <Crosshair weight="bold" className="h-4 w-4 text-white" />
                              ) : dePasoInfo ? (
                                <Plus weight="bold" className="h-3 w-3 text-slate-950" />
                              ) : esCedis || esCrossDock || esResguardo || esBase ? (
                                <Warehouse weight="fill" className="h-4 w-4 text-white" />
                              ) : null}
                            </div>

                            {/* Píldora de Nombre y Badge Adaptada al Tema del Mapa */}
                            <span
                              className={cn(
                                'pointer-events-none absolute left-full ml-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] shadow-md border flex items-center gap-1.5 transition-all max-w-55',
                          mostrarLbl ? 'inline-flex' : 'hidden group-hover:inline-flex group-hover:z-50',
                          (esSel || nums)
                            ? isDarkMap
                              ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold shadow-sky-500/30'
                              : 'bg-blue-600 text-white border-blue-500 font-semibold shadow-blue-500/20'
                            : esCedis
                              ? isDarkMap
                                ? 'bg-slate-900/95 text-slate-100 border-orange-500/80 ring-1 ring-orange-500/30 font-semibold shadow-black/50'
                                : 'bg-white/95 text-slate-900 border-orange-500 ring-1 ring-orange-500/30 font-semibold shadow-slate-900/15'
                              : esCrossDock
                                ? isDarkMap
                                  ? 'bg-slate-900/95 text-slate-100 border-purple-500/80 ring-1 ring-purple-500/30 font-semibold shadow-black/50'
                                  : 'bg-white/95 text-slate-900 border-purple-500 ring-1 ring-purple-500/30 font-semibold shadow-slate-900/15'
                                : esBase || esResguardo
                                  ? isDarkMap
                                    ? 'bg-slate-900/95 text-slate-100 border-amber-500/80 ring-1 ring-amber-500/30 font-semibold shadow-black/50'
                                    : 'bg-white/95 text-slate-900 border-amber-500 ring-1 ring-amber-500/30 font-semibold shadow-slate-900/15'
                                  : isDarkMap
                                    ? 'bg-slate-900/95 text-slate-200 border-slate-700/80 shadow-md shadow-black/40 font-medium'
                                    : 'bg-white/95 text-slate-800 border-slate-300 shadow-sm shadow-slate-900/10 font-medium'
                        )}
                      >
                        {esCedis && (
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider shrink-0 shadow-xs',
                              esSel || nums
                                ? isDarkMap
                                  ? 'bg-orange-600 text-white'
                                  : 'bg-orange-500 text-white ring-1 ring-white/40'
                                : 'bg-orange-600 text-white'
                            )}
                          >
                            CEDIS
                          </span>
                        )}
                        {esCrossDock && !esCedis && (
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider shrink-0 shadow-xs',
                              esSel || nums
                                ? isDarkMap
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-purple-500 text-white ring-1 ring-white/40'
                                : 'bg-purple-600 text-white'
                            )}
                          >
                            CROSS DOCK
                          </span>
                        )}
                        {(esResguardo || esBase) && !esCedis && !esCrossDock && (
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider shrink-0 shadow-xs',
                              esSel || nums
                                ? isDarkMap
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-amber-500 text-white ring-1 ring-white/40'
                                : 'bg-amber-600 text-white'
                            )}
                          >
                            BASE
                          </span>
                        )}
                        {dePasoInfo && (
                          <span className="rounded bg-cyan-500 px-1 py-0.5 text-[11px] font-bold text-slate-950 shrink-0 tabular-nums">
                            +{dePasoInfo.kmDesvio} km
                          </span>
                        )}
                        <span className="truncate tracking-tight">{t.nombre}</span>
                      </span>
                    </div>
                  </AdvancedMarker>
                      );
                    })}
                  </>
                );
              })()}

              {tab === 'corregir' &&
                sel?.orig &&
                sel?.lat != null &&
                haversineM(sel.orig, sel) > 1 && (
                  <AdvancedMarker position={sel.orig} zIndex={850}>
                    <div className="flex items-center gap-1">
                      <span className="h-3 w-3 rounded-full border-2 border-dashed border-amber-400 bg-amber-500/20" />
                      <span className="rounded bg-black/75 px-1.5 py-0.5 text-[11px] text-amber-300">
                        anterior
                      </span>
                    </div>
                  </AdvancedMarker>
                )}

              {tab === 'corregir' && sel?.nueva && sel.lat != null && (
                <AdvancedMarker
                  position={{ lat: sel.lat, lng: sel.lng }}
                  draggable={true}
                  zIndex={1000}
                  onDragEnd={(e) => {
                    if (e.latLng) onMoveSelected(e.latLng.lat(), e.latLng.lng());
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-md ring-4 ring-blue-500/35">
                      <MapPinPlus weight="fill" className="h-3.5 w-3.5" />
                    </div>
                    <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white shadow-sm">
                      {sel.nombreEdit || 'Nueva tienda'}
                    </span>
                  </div>
                </AdvancedMarker>
              )}

              {tab === 'ruta' && selectedPoi?.lat != null && selectedPoi?.lng != null && (
                <AdvancedMarker
                  position={{ lat: selectedPoi.lat, lng: selectedPoi.lng }}
                  zIndex={950}
                >
                  <div className="flex items-center gap-1.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-lg ring-4 ring-emerald-500/35">
                      <Storefront weight="fill" className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </AdvancedMarker>
              )}

              {tab === 'ruta' &&
                ruta.paradas.map((p, idx) =>
                  p.temporal && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? (
                    <AdvancedMarker
                      key={`temp-${idx}`}
                      position={{ lat: p.lat, lng: p.lng }}
                      zIndex={650}
                    >
                      <div className="flex items-center gap-1">
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-slate-800 px-1 text-[11px] font-semibold text-white shadow-sm">
                          {idx + 1}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-white shadow-xs">
                          {p.nombre}
                        </span>
                      </div>
                    </AdvancedMarker>
                  ) : null
                )}
            </Map>
          </div>
        </APIProvider>
      )}

      {/* ================= HUD INFERIOR: LEYENDA SEMÁFORO Y SELECCIÓN POR RADIO ================= */}
      {!authError && (showSemaforo || (tab === 'ruta' && radiusMode)) && (
        <div className="pointer-events-none absolute inset-x-2.5 bottom-3 sm:inset-x-3 z-20 flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between">
          {showSemaforo && (
            <Card className="pointer-events-auto flex flex-wrap items-center gap-2.5 border-border/80 bg-card/95 px-3 py-1.5 shadow-md backdrop-blur-md text-[11px]">
              <span className="font-semibold text-foreground">Última visita:</span>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> ≤30d
              </span>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> 31–60d
              </span>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> &gt;60d / sin visita
              </span>
            </Card>
          )}

          {tab === 'ruta' && radiusMode && (
            <Card className="pointer-events-auto ml-auto flex flex-wrap items-center gap-2 border-border/80 bg-card/95 px-3 py-2 shadow-lg backdrop-blur-md max-w-[calc(100vw-1.5rem)]">
              <div className="flex items-center gap-1">
                {[5, 10, 15, 25].map((km) => (
                  <Button
                    key={km}
                    type="button"
                    size="xs"
                    variant={radiusKm === km ? 'default' : 'outline'}
                    onClick={() => setRadiusKm(km)}
                    className="h-7 px-2 text-[11px] tabular-nums"
                  >
                    {km} km
                  </Button>
                ))}
              </div>
              <Separator orientation="vertical" className="h-5" />
              <span className="text-xs font-medium text-foreground tabular-nums">
                {tiendasEnRadio.length} tiendas
              </span>
              <Button
                type="button"
                size="xs"
                disabled={tiendasEnRadio.length === 0}
                onClick={() => {
                  const nombres = tiendasEnRadio.map((x) => x.tienda.nombre);
                  if (onAddMultipleStops) {
                    onAddMultipleStops(nombres);
                  } else {
                    nombres.forEach((n) => onToggleStop?.(n));
                  }
                  setRadiusMode(false);
                  setRadiusCenter(null);
                }}
                className="h-7 text-[11px] font-semibold gap-1"
              >
                <Plus weight="bold" className="h-3.5 w-3.5" />
                Agregar ({tiendasEnRadio.length})
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Cerrar selección por radio"
                onClick={() => {
                  setRadiusMode(false);
                  setRadiusCenter(null);
                }}
                className="h-7 w-7 text-muted-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </Card>
          )}
        </div>
      )}
    </div>
  );
});

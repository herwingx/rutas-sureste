/**
 * @fileoverview Capas interactivas modulares para Google Maps JavaScript API v3 (`MapLayers.jsx`).
 *
 * Todas las capas operan a costo `$0` adicional (incluidas en Maps JavaScript API v3):
 * - `TrafficLayerOverlay`: tráfico en vivo (`google.maps.TrafficLayer`).
 * - `TiltController`: vista 3D inclinada (`map.setTilt(45)`).
 * - `RouteLegBadges`: badges flotantes `km · min` por tramo con clic para enfocar tramo.
 * - `RadiusSelectionOverlay`: círculo arrastrable (`google.maps.Circle`) para armar rutas por radio.
 * - `ClusterMarker`: burbujas agrupadoras nativas de `AdvancedMarker` que hacen `fitBounds` al clic.
 */

import { useEffect, useMemo, useRef, memo } from 'react';
import { AdvancedMarker, useMap } from '@vis.gl/react-google-maps';
import { Crosshair } from '@phosphor-icons/react';
import { cn, decodePolyline, duracion } from '@/lib/utils';
import { puntoMedioPolilinea } from '@/lib/map-analytics';

/**
 * Activa/desactiva la capa nativa de Tráfico en vivo de Google Maps.
 */
export function TrafficLayerOverlay({ active }) {
  const map = useMap();
  const layerRef = useRef(null);

  useEffect(() => {
    if (!map || !window.google?.maps?.TrafficLayer) return;
    if (active) {
      if (!layerRef.current) {
        layerRef.current = new window.google.maps.TrafficLayer();
      }
      layerRef.current.setMap(map);
    } else if (layerRef.current) {
      layerRef.current.setMap(null);
    }
    return () => {
      if (layerRef.current) {
        layerRef.current.setMap(null);
      }
    };
  }, [map, active]);

  return null;
}

/**
 * Controla la inclinación 3D (`tilt: 45`, `heading: 25`) del Vector Map.
 * Google Maps solo aplica inclinación 3D a partir de zoom >= 15 en mapas vectoriales (`roadmap`/`hybrid`),
 * por lo que al activar 3D acerca suavemente a zoom 16 si el usuario estaba muy alejado.
 */
export function TiltController({ enabled }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    try {
      const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : 12;
      if (enabled) {
        const targetZoom = Math.max(currentZoom || 12, 16);
        if (typeof map.moveCamera === 'function') {
          map.moveCamera({ tilt: 45, heading: 25, zoom: targetZoom });
        } else {
          if (currentZoom < 16 && typeof map.setZoom === 'function') map.setZoom(16);
          if (typeof map.setTilt === 'function') map.setTilt(45);
          if (typeof map.setHeading === 'function') map.setHeading(25);
        }
      } else if (typeof map.moveCamera === 'function') {
        map.moveCamera({ tilt: 0, heading: 0 });
      } else {
        if (typeof map.setTilt === 'function') map.setTilt(0);
        if (typeof map.setHeading === 'function') map.setHeading(0);
      }
    } catch {}
  }, [map, enabled]);

  return null;
}

/**
 * Badges flotantes con distancia y tiempo en el punto medio de cada tramo de la ruta.
 * Al hacer clic en un badge, enfoca suavemente ese segmento en el mapa.
 */
export const RouteLegBadges = memo(function RouteLegBadges({
  puntos,
  tramos,
  visible,
  dark,
}) {
  const map = useMap();

  const badges = useMemo(() => {
    if (!visible || !Array.isArray(puntos) || puntos.length < 2) return [];
    const list = [];
    for (let i = 0; i < puntos.length - 1; i++) {
      const a = puntos[i];
      const b = puntos[i + 1];
      const t = tramos?.[i];
      if (!t || a?.lat == null || b?.lat == null) continue;
      const path = t.polyline ? decodePolyline(t.polyline) : null;
      const mid = puntoMedioPolilinea(path, a, b);
      if (!mid) continue;
      const esRegreso = i === puntos.length - 2 && b.esBase;
      const kmVal = t.km != null ? Number(t.km) : (t.metros || 0) / 1000;
      const segVal = t.seg != null ? Number(t.seg) : Number(t.segundos || 0);
      list.push({
        idx: i,
        pos: mid,
        a,
        b,
        esRegreso,
        kmText: `${Math.round(kmVal * 10) / 10} km`,
        timeText: segVal > 0 ? duracion(segVal) : '',
      });
    }
    return list;
  }, [puntos, tramos, visible]);

  if (!badges.length) return null;

  const focusLeg = (a, b) => {
    if (!map || !window.google?.maps) return;
    const bounds = new window.google.maps.LatLngBounds();
    bounds.extend({ lat: a.lat, lng: a.lng });
    bounds.extend({ lat: b.lat, lng: b.lng });
    map.fitBounds(bounds, { top: 88, bottom: 72, left: 48, right: 48 });
  };

  return (
    <>
      {badges.map((bg) => (
        <AdvancedMarker
          key={`leg-badge-${bg.idx}`}
          position={bg.pos}
          zIndex={620}
          onClick={() => focusLeg(bg.a, bg.b)}
        >
          <button
            type="button"
            title={`Tramo ${bg.idx + 1}: ${bg.a.nombre} → ${bg.b.nombre} (clic para enfocar)`}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow-md backdrop-blur-md transition-transform hover:scale-105 tabular-nums cursor-pointer',
              bg.esRegreso
                ? dark
                  ? 'border-emerald-400/50 bg-slate-950/90 text-emerald-300'
                  : 'border-emerald-600/40 bg-white/95 text-emerald-700'
                : dark
                  ? 'border-sky-400/50 bg-slate-950/90 text-sky-300'
                  : 'border-blue-600/40 bg-white/95 text-blue-700'
            )}
          >
            <span>{bg.kmText}</span>
            {bg.timeText && <span className="opacity-75">· {bg.timeText}</span>}
          </button>
        </AdvancedMarker>
      ))}
    </>
  );
});

/**
 * Círculo interactivo arrastrable para selección por radio ("Armar ruta por zona").
 */
export function RadiusSelectionOverlay({
  active,
  center,
  radiusKm,
  dark,
  onMoveCenter,
}) {
  const map = useMap();
  const circleRef = useRef(null);

  useEffect(() => {
    if (!map || !window.google?.maps?.Circle) return;

    if (active && center && center.lat != null && center.lng != null) {
      if (!circleRef.current) {
        circleRef.current = new window.google.maps.Circle({
          map,
          clickable: false,
          strokeWeight: 2,
          strokeOpacity: 0.9,
          fillOpacity: 0.14,
        });
      }
      const color = dark ? '#38bdf8' : '#2563eb';
      circleRef.current.setOptions({
        map,
        center,
        radius: radiusKm * 1000,
        strokeColor: color,
        fillColor: color,
      });
    } else if (circleRef.current) {
      circleRef.current.setMap(null);
    }

    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
      }
    };
  }, [map, active, center, radiusKm, dark]);

  if (!active || !center || center.lat == null) return null;

  return (
    <AdvancedMarker
      position={center}
      draggable
      zIndex={780}
      onDragEnd={(e) => {
        const lat = e.latLng?.lat?.();
        const lng = e.latLng?.lng?.();
        if (lat != null && lng != null) {
          onMoveCenter?.({ lat, lng });
        }
      }}
    >
      <div
        title="Arrastra para mover el radio de selección"
        className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-primary text-primary-foreground shadow-lg cursor-grab active:cursor-grabbing"
      >
        <Crosshair weight="bold" className="h-4 w-4" />
      </div>
    </AdvancedMarker>
  );
}

/**
 * Burbuja de clúster nativa (`AdvancedMarker`) que acerca el zoom al grupo de tiendas al hacer clic.
 */
export const ClusterMarker = memo(function ClusterMarker({ cluster, dark }) {
  const map = useMap();

  const handleZoom = () => {
    if (!map || !window.google?.maps || !cluster.items?.length) return;
    const bounds = new window.google.maps.LatLngBounds();
    cluster.items.forEach((t) => {
      if (t.lat != null && t.lng != null) bounds.extend({ lat: t.lat, lng: t.lng });
    });
    map.fitBounds(bounds, { top: 80, bottom: 72, left: 48, right: 48 });
  };

  const sizeClass =
    cluster.count >= 25
      ? 'h-10 w-10 text-xs'
      : cluster.count >= 10
        ? 'h-9 w-9 text-xs'
        : 'h-8 w-8 text-[11px]';

  return (
    <AdvancedMarker position={{ lat: cluster.lat, lng: cluster.lng }} zIndex={500} onClick={handleZoom}>
      <button
        type="button"
        title={`${cluster.count} tiendas en esta zona (clic para acercar)`}
        className={cn(
          'flex items-center justify-center rounded-full border-2 font-bold shadow-lg transition-transform hover:scale-110 tabular-nums cursor-pointer',
          sizeClass,
          dark
            ? 'border-slate-900 bg-sky-500/90 text-slate-950 ring-2 ring-sky-400/40'
            : 'border-white bg-primary text-primary-foreground ring-2 ring-primary/30'
        )}
      >
        {cluster.count}
      </button>
    </AdvancedMarker>
  );
});

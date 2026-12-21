/**
 * @fileoverview Selector unificado de Región y Zona/Corredor (`RegionZonaSelects.jsx`).
 *
 * - Carga el catálogo oficial desde `GET /api/regiones-zonas` (`rutas_sureste.regiones` y `zonas`)
 *   con caché en memoria de módulo para respuesta instantánea entre modales y pestañas.
 * - Filtra automáticamente las Zonas disponibles según la Región elegida.
 * - Permite dar de alta una nueva Región o una nueva Zona en caliente (`POST /api/regiones-zonas`)
 *   sin salir del formulario de Apertura o Alta/Edición de Tienda.
 */

import { useState, useEffect, useMemo } from 'react';
import { Plus, Check, X } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { api } from '@/lib/utils';

const NEW_REGION_VAL = '__NUEVA_REGION__';
const NEW_ZONA_VAL = '__NUEVA_ZONA__';
const EMPTY_ZONA_VAL = '__SIN_ZONA__';

let cachedRegiones = null;
let inflightPromise = null;

async function fetchRegionesZonas(force = false) {
  if (!force && Array.isArray(cachedRegiones) && cachedRegiones.length > 0) {
    return cachedRegiones;
  }
  if (!force && inflightPromise) return inflightPromise;
  inflightPromise = api('GET', '/api/regiones-zonas')
    .then((res) => {
      const list = Array.isArray(res?.regiones) ? res.regiones : [];
      if (list.length > 0) cachedRegiones = list;
      return list;
    })
    .catch(() => cachedRegiones || [])
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
}

export function RegionZonaSelects({
  region = '',
  zona = '',
  onRegionChange,
  onZonaChange,
  regionLabel = 'Región',
  zonaLabel = 'Zona / Corredor',
  layout = 'grid', // 'grid' | 'stack'
  onNotify,
}) {
  const [catalogo, setCatalogo] = useState(() => cachedRegiones || []);
  const [creandoRegion, setCreandoRegion] = useState(false);
  const [nuevaRegionTxt, setNuevaRegionTxt] = useState('');
  const [creandoZona, setCreandoZona] = useState(false);
  const [nuevaZonaTxt, setNuevaZonaTxt] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    fetchRegionesZonas().then((list) => {
      if (activo && list.length > 0) setCatalogo(list);
    });
    return () => {
      activo = false;
    };
  }, []);

  const regionNorm = String(region || '').trim().toUpperCase();
  const zonaNorm = String(zona || '').trim().toUpperCase();

  const listaRegiones = useMemo(() => {
    const names = catalogo.map((r) => r.nombre);
    if (regionNorm && !names.includes(regionNorm)) {
      return [regionNorm, ...names];
    }
    return names;
  }, [catalogo, regionNorm]);

  const listaZonas = useMemo(() => {
    const regObj = catalogo.find((r) => r.nombre === regionNorm);
    const zList = regObj ? [...regObj.zonas] : [];
    if (zonaNorm && !zList.includes(zonaNorm)) {
      zList.unshift(zonaNorm);
    }
    return zList;
  }, [catalogo, regionNorm, zonaNorm]);

  const handleGuardarNuevaRegion = async () => {
    const nombre = nuevaRegionTxt.trim().toUpperCase();
    if (!nombre) return;
    setGuardando(true);
    try {
      const res = await api('POST', '/api/regiones-zonas', { region: nombre });
      if (Array.isArray(res?.regiones)) {
        cachedRegiones = res.regiones;
        setCatalogo(res.regiones);
      }
      onRegionChange?.(nombre);
      onZonaChange?.('');
      setNuevaRegionTxt('');
      setCreandoRegion(false);
      onNotify?.(`Región "${nombre}" agregada al catálogo`);
    } catch (err) {
      onNotify?.('No se pudo crear la región: ' + err.message, 'err');
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarNuevaZona = async () => {
    const zNombre = nuevaZonaTxt.trim().toUpperCase();
    const rNombre = regionNorm || listaRegiones[0] || 'CHIAPAS';
    if (!zNombre) return;
    setGuardando(true);
    try {
      const res = await api('POST', '/api/regiones-zonas', {
        region: rNombre,
        zona: zNombre,
      });
      if (Array.isArray(res?.regiones)) {
        cachedRegiones = res.regiones;
        setCatalogo(res.regiones);
      }
      if (!regionNorm) onRegionChange?.(rNombre);
      onZonaChange?.(zNombre);
      setNuevaZonaTxt('');
      setCreandoZona(false);
      onNotify?.(`Zona "${zNombre}" agregada a ${rNombre}`);
    } catch (err) {
      onNotify?.('No se pudo crear la zona: ' + err.message, 'err');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      className={
        layout === 'stack'
          ? 'space-y-2.5'
          : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
      }
    >
      {/* Selector de Región */}
      <div className="space-y-1">
        <Label className="text-xs">{regionLabel}</Label>
        {creandoRegion ? (
          <div className="flex items-center gap-1">
            <Input
              size="sm"
              autoFocus
              value={nuevaRegionTxt}
              onChange={(e) => setNuevaRegionTxt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleGuardarNuevaRegion();
                } else if (e.key === 'Escape') {
                  setCreandoRegion(false);
                  setNuevaRegionTxt('');
                }
              }}
              placeholder="Ej. OAXACA ISTMO"
              className="uppercase text-xs"
              disabled={guardando}
            />
            <Button
              type="button"
              size="icon-xs"
              variant="default"
              className="h-8 w-8 shrink-0"
              onClick={handleGuardarNuevaRegion}
              disabled={guardando || !nuevaRegionTxt.trim()}
              aria-label="Guardar nueva región"
            >
              <Check weight="bold" className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              className="h-8 w-8 shrink-0"
              onClick={() => {
                setCreandoRegion(false);
                setNuevaRegionTxt('');
              }}
              aria-label="Cancelar"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <Select
            value={regionNorm || undefined}
            onValueChange={(val) => {
              if (val === NEW_REGION_VAL) {
                setCreandoRegion(true);
                return;
              }
              onRegionChange?.(val);
              const regObj = catalogo.find((r) => r.nombre === val);
              if (zonaNorm && regObj && !regObj.zonas.includes(zonaNorm)) {
                onZonaChange?.('');
              }
            }}
          >
            <SelectTrigger size="sm" className="bg-card text-xs">
              <SelectValue placeholder="Selecciona región…" />
            </SelectTrigger>
            <SelectContent>
              {listaRegiones.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
              <SelectItem value={NEW_REGION_VAL} className="text-primary font-medium">
                <span className="inline-flex items-center gap-1">
                  <Plus weight="bold" className="h-3 w-3" />
                  Nueva región…
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Selector de Zona / Corredor */}
      <div className="space-y-1">
        <Label className="text-xs">{zonaLabel}</Label>
        {creandoZona ? (
          <div className="flex items-center gap-1">
            <Input
              size="sm"
              autoFocus
              value={nuevaZonaTxt}
              onChange={(e) => setNuevaZonaTxt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleGuardarNuevaZona();
                } else if (e.key === 'Escape') {
                  setCreandoZona(false);
                  setNuevaZonaTxt('');
                }
              }}
              placeholder="Ej. TUXTLA NORTE"
              className="uppercase text-xs"
              disabled={guardando}
            />
            <Button
              type="button"
              size="icon-xs"
              variant="default"
              className="h-8 w-8 shrink-0"
              onClick={handleGuardarNuevaZona}
              disabled={guardando || !nuevaZonaTxt.trim()}
              aria-label="Guardar nueva zona"
            >
              <Check weight="bold" className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              className="h-8 w-8 shrink-0"
              onClick={() => {
                setCreandoZona(false);
                setNuevaZonaTxt('');
              }}
              aria-label="Cancelar"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <Select
            value={zonaNorm || EMPTY_ZONA_VAL}
            onValueChange={(val) => {
              if (val === NEW_ZONA_VAL) {
                setCreandoZona(true);
                return;
              }
              onZonaChange?.(val === EMPTY_ZONA_VAL ? '' : val);
            }}
          >
            <SelectTrigger size="sm" className="bg-card text-xs">
              <SelectValue placeholder="Selecciona zona…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EMPTY_ZONA_VAL} className="text-muted-foreground">
                Sin zona asignada
              </SelectItem>
              {listaZonas.map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
              <SelectItem value={NEW_ZONA_VAL} className="text-primary font-medium">
                <span className="inline-flex items-center gap-1">
                  <Plus weight="bold" className="h-3 w-3" />
                  Nueva zona en {regionNorm || 'región'}…
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}

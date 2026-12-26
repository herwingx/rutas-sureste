/**
 * @fileoverview Formulario inline reutilizable para crear o actualizar el RESGUARDO personal
 * (ECO 0) de un ingeniero desde el Onboarding (`EngineerProfileModal`) o desde Admin (`AdminTeamTab`).
 *
 * Acepta:
 * - Enlace de Google Maps (corto `maps.app.goo.gl/...` o completo),
 * - Coordenadas decimales (`lat, lng`) o DMS,
 * - Botón "Usar mi GPS" (`navigator.geolocation`).
 */

import { useState } from 'react';
import { Crosshair, HouseLine, Check, X } from '@phosphor-icons/react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/utils';

export function ResguardoInlineForm({
  ingenieroNombre = '',
  region = 'CHIAPAS',
  defaultName = '',
  onCreated,
  onCancel,
  toast,
}) {
  const primerNombre = String(ingenieroNombre || '').trim().split(/\s+/)[0] || '';
  const sugerido =
    defaultName ||
    (primerNombre ? `RESGUARDO ${primerNombre.toUpperCase()}` : 'RESGUARDO');

  const [nombre, setNombre] = useState(sugerido);
  const [textoCoords, setTextoCoords] = useState('');
  const [gpsCoords, setGpsCoords] = useState(null);
  const [ubicando, setUbicando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const usarMiGps = () => {
    if (!navigator.geolocation) {
      setError('Tu navegador no soporta geolocalización. Pega un enlace de Google Maps.');
      return;
    }
    setError('');
    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setGpsCoords({ lat, lng });
        setTextoCoords(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
        setUbicando(false);
        toast?.('Ubicación GPS capturada');
      },
      (err) => {
        setUbicando(false);
        setError('No se pudo obtener tu GPS (' + err.message + '). Pega un enlace de Google Maps.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleGuardar = async () => {
    setError('');
    if (!ingenieroNombre) {
      setError('No se identificó el nombre del ingeniero.');
      return;
    }
    if (!gpsCoords && !textoCoords.trim()) {
      setError('Pega un enlace de Google Maps, coordenadas (lat, lng) o pulsa "Mi GPS".');
      return;
    }
    setGuardando(true);
    try {
      const payload = {
        ingeniero: ingenieroNombre,
        nombre: nombre.trim().toUpperCase(),
        region: String(region || 'CHIAPAS').trim().toUpperCase(),
        texto: textoCoords.trim(),
        ...(gpsCoords ? { lat: gpsCoords.lat, lng: gpsCoords.lng } : {}),
      };
      const res = await api('POST', '/api/mi-resguardo', payload);
      toast?.(`Resguardo "${res.resguardo.nombre}" guardado y asignado`);
      onCreated?.(res);
    } catch (err) {
      setError(err.message || 'No se pudo registrar el resguardo');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Card className="p-3 border-primary/35 bg-primary/5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
          <HouseLine weight="duotone" className="h-4 w-4 shrink-0" aria-hidden="true" />
          Registrar Resguardo / Domicilio (ECO 0)
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onCancel}
          aria-label="Cerrar formulario de resguardo"
          className="h-6 w-6 text-muted-foreground"
        >
          <X weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {error && (
        <p className="text-[11px] text-destructive font-medium leading-snug">{error}</p>
      )}

      <div className="space-y-1">
        <Label className="text-[11px]">Nombre del Resguardo</Label>
        <Input
          size="sm"
          value={nombre}
          onChange={(e) => setNombre(e.target.value.toUpperCase())}
          placeholder="Ej. RESGUARDO TAPACHULA"
          className="text-xs uppercase bg-card"
          disabled={guardando}
        />
      </div>

      <div className="space-y-1">
        <Label className="text-[11px]">Enlace de Google Maps o Coordenadas (lat, lng)</Label>
        <div className="flex items-center gap-1.5">
          <Input
            size="sm"
            value={textoCoords}
            onChange={(e) => {
              setTextoCoords(e.target.value);
              setGpsCoords(null);
            }}
            placeholder="https://maps.app.goo.gl/... o 14.9069, -92.2618"
            className="text-xs font-mono bg-card flex-1"
            disabled={guardando}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={usarMiGps}
            disabled={ubicando || guardando}
            className="shrink-0 gap-1 text-xs"
          >
            <Crosshair weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ubicando ? 'Ubicando…' : 'Mi GPS'}</span>
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 pt-0.5">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={onCancel}
          disabled={guardando}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="default"
          size="xs"
          onClick={handleGuardar}
          disabled={guardando || (!gpsCoords && !textoCoords.trim())}
          className="gap-1"
        >
          <Check weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{guardando ? 'Guardando…' : 'Guardar Resguardo'}</span>
        </Button>
      </div>
    </Card>
  );
}

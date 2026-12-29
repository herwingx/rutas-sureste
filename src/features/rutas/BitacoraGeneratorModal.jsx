/**
 * @fileoverview Modal Generador y Gestor de Bitácoras Semanales Tiendas Neto (`BitacoraGeneratorModal.jsx`).
 *
 * Características mejoradas:
 * 1. **Cálculo automático inteligente de Semana**: Al seleccionar cualquier fecha o ruta,
 *    se calcula automáticamente la semana del año (`ISO 8601`) y el rango de días (`Lunes a Domingo`).
 * 2. **Soporte para hojas en el mismo archivo `.xlsx`**:
 *    - Pestaña `ANTICIPO`
 *    - Pestaña `COMPROBACION`
 *    - Opción recomendada: **Ambas hojas en el mismo archivo** (como en tu plantilla original).
 * 3. **Persistencia y consulta en Supabase**:
 *    - Permite guardar la bitácora de la semana en `rutas_sureste.bitacoras_semanales`.
 *    - Pestaña de historial de bitácoras por semana para descargar cualquier semana pasada en cualquier momento.
 * 4. **Asignación de días independiente o sincronizada**: Permite elegir qué rutas pertenecen a la
 *    proyección de Anticipo y cuáles a la Comprobación real de gastos.
 */

import { useState, useEffect, useMemo } from 'react';
import {
  FileXls,
  UserGear,
  CalendarCheck,
  FloppyDiskBack,
  Trash,
  GasPump,
  Receipt,
  CarProfile,
  ClockCounterClockwise,
  DownloadSimple,
  Stack,
  WarningCircle,
  CheckCircle,
  Info,
  Sparkle,
  Camera,
  X,
} from '@phosphor-icons/react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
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
import { calcularSemanaISO, descargarBitacoraNetoExcel } from '@/lib/bitacora-excel';
import {
  cn,
  fechaMX,
  pesos,
  api,
  obtenerLunesDeSemanaISO,
  obtenerCicloOperativoNeto,
} from '@/lib/utils';

function comprimirFotoParaExcel(file, maxDim = 1200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no soportado'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          dataUrl,
          width: w,
          height: h,
          extension: 'jpeg',
          name: file.name || 'foto.jpg',
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function construirTramosDeRuta(item, porNombre, baseDefault) {
  const baseNombre = item.baseNombre || baseDefault || 'RESGUARDO';
  const baseTienda = porNombre.get(baseNombre);
  const pts = [];
  if (item.baseInicio !== false && baseTienda) {
    pts.push({ nombre: baseTienda.nombre, lat: baseTienda.lat, lng: baseTienda.lng });
  }
  (item.paradas || []).forEach((p) => pts.push(p));
  if (
    item.baseFin !== false &&
    baseTienda &&
    ((item.paradas || []).length > 0 || !item.baseInicio)
  ) {
    pts.push({ nombre: baseTienda.nombre, lat: baseTienda.lat, lng: baseTienda.lng });
  }

  const tramosOut = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const tGuardado = item.tramos?.[i];
    let km = tGuardado?.km;
    if (km == null && pts[i].lat != null && pts[i + 1].lat != null) {
      const R = 6371;
      const dLat = ((pts[i + 1].lat - pts[i].lat) * Math.PI) / 180;
      const dLng = ((pts[i + 1].lng - pts[i].lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((pts[i].lat * Math.PI) / 180) *
          Math.cos((pts[i + 1].lat * Math.PI) / 180) *
          Math.sin(dLng / 2) ** 2;
      km = Math.max(1, Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.32));
    }
    tramosOut.push({
      origen: pts[i].nombre,
      destino: pts[i + 1].nombre,
      km: Math.round(Number(km) || 0),
    });
  }
  return tramosOut;
}

export function BitacoraGeneratorModal({
  open,
  onOpenChange,
  ingenieros,
  ingenieroActivo,
  onSelectIngeniero,
  onSaveIngeniero,
  rutaActual,
  tramosActuales,
  baseNombre,
  porNombre,
  historial,
  ajustes,
  toast,
  isAdmin = false,
  onOpenProfile,
  modoInicial = 'ambas',
}) {
  const perfilActual = useMemo(() => {
    return (
      ingenieros.find((i) => i.nombre === ingenieroActivo) || {
        nombre: ingenieroActivo || '',
        puesto: 'INGENIERO DE SOPORTE TECNICO',
        no_empleado: '',
        tarjeta_gasolina: '',
        automovil: '',
        placas: '',
        serie: '',
        ceco: '',
        region: 'SURESTE',
        rendimiento: ajustes.kmPorLitro || 12.5,
        costo_litro: ajustes.precioLitro || 23.99,
        base_nombre: baseNombre || '',
        domicilio_direccion: '',
        domicilio_link: '',
        km_inicial_ultimo: 0,
      }
    );
  }, [ingenieros, ingenieroActivo, ajustes, baseNombre]);

  const [modalTab, setModalTab] = useState('generador'); // 'generador' | 'guardadas'
  const [formIng, setFormIng] = useState(perfilActual);
  const [editandoPerfil, setEditandoPerfil] = useState(false);
  const [guardandoPerfil, setGuardandoPerfil] = useState(false);

  // Tipo de archivo: Normal (COMPROBACION / ANTICIPO) o Complemento de Jueves (COMPROBACION COMPLEMENTO / ANTICIPO COMPLEMENTO)
  const [esComplemento, setEsComplemento] = useState(false);
  // Excepción controlada: solo aplica cuando exactamente una de las dos hojas no tiene actividad real (vacaciones / primer ingreso)
  const [excepcionHojaVacia, setExcepcionHojaVacia] = useState(false);
  const [motivoExcepcion, setMotivoExcepcion] = useState('');

  // Cálculo automático de semana ISO y año (Comprobación = semana actual; Anticipo = semana siguiente)
  const fechaHoyComp = new Date().toLocaleDateString('en-CA');
  const fechaRefComp =
    rutaActual?.fecha && rutaActual?.tipo !== 'anticipo' ? rutaActual.fecha : fechaHoyComp;
  const calcDef = useMemo(() => calcularSemanaISO(fechaRefComp), [fechaRefComp]);
  const [semana, setSemana] = useState(calcDef.semana);
  const [anio, setAnio] = useState(calcDef.anio);

  const [kmInicial, setKmInicial] = useState(Number(perfilActual.km_inicial_ultimo || 0));
  const [dispersion, setDispersion] = useState(0);
  const [complementos, setComplementos] = useState(0);

  // Lunes base del ciclo para la semana de Comprobación seleccionada
  const fechaLunesBase = useMemo(() => {
    return obtenerLunesDeSemanaISO(semana, anio);
  }, [semana, anio]);

  // Opciones de ciclo para el anticipo: 'ciclo_neto' (Mar -> Lun próx) o 'semana_natural' (Lun -> Sáb)
  const [varianteAnticipo, setVarianteAnticipo] = useState('ciclo_neto');
  // Flag por si al ingeniero se le olvidó pedir el lunes anterior y lo incluye ahora
  const [incluirLunesOlvido, setIncluirLunesOlvido] = useState(false);

  // Ciclo base de Comprobación (Semana actual)
  const cicloNetoModal = useMemo(() => {
    return obtenerCicloOperativoNeto(fechaLunesBase, {
      modo: 'anticipo',
      variante: varianteAnticipo,
      incluirLunesOlvido,
    });
  }, [fechaLunesBase, varianteAnticipo, incluirLunesOlvido]);

  // Ciclo de Anticipo (Semana siguiente automática: +7 días respecto al lunes de comprobación)
  const fechaLunesAnticipo = cicloNetoModal.fechaProximoLunes || fechaLunesBase;
  const semanaAnticipo = useMemo(
    () => calcularSemanaISO(fechaLunesAnticipo).semana,
    [fechaLunesAnticipo]
  );
  const cicloNetoAnticipo = useMemo(() => {
    return obtenerCicloOperativoNeto(fechaLunesAnticipo, {
      modo: 'anticipo',
      variante: varianteAnticipo,
      incluirLunesOlvido,
    });
  }, [fechaLunesAnticipo, varianteAnticipo, incluirLunesOlvido]);

  const [obsAnticipo, setObsAnticipo] = useState(
    () =>
      `ANTICIPO PARA LA SEMANA ${semanaAnticipo} SE REALIZARAN MANTENIMIENTOS PREVENTIVOS Y ATENCIÓN A SUCURSALES EN REGIÓN ${perfilActual.region || 'SURESTE'}.`
  );
  const [obsComprobacion, setObsComprobacion] = useState(
    () =>
      `COMPROBACION DE RUTA SEMANA ${calcDef.semana} POR MANTENIMIENTOS PREVENTIVOS Y ATENCIÓN A SUCURSALES EN REGIÓN ${perfilActual.region || 'SURESTE'}.`
  );

  useEffect(() => {
    const regObs = formIng.region || perfilActual.region || 'SURESTE';
    setObsComprobacion(
      `COMPROBACION DE RUTA SEMANA ${semana} POR MANTENIMIENTOS PREVENTIVOS Y ATENCIÓN A SUCURSALES EN REGIÓN ${regObs}.`
    );
    setObsAnticipo(
      `ANTICIPO PARA LA SEMANA ${semanaAnticipo} SE REALIZARAN MANTENIMIENTOS PREVENTIVOS Y ATENCIÓN A SUCURSALES EN REGIÓN ${regObs}.`
    );
  }, [semana, semanaAnticipo, formIng.region, perfilActual.region]);

  const [incluirRutaActual, setIncluirRutaActual] = useState(true);
  const [mostrarTodasRutas, setMostrarTodasRutas] = useState(false);
  const [idsComprobacionSel, setIdsComprobacionSel] = useState([]);
  const [idsAnticipoSel, setIdsAnticipoSel] = useState([]);
  const [subTabDias, setSubTabDias] = useState('comprobacion'); // 'comprobacion' | 'anticipo'

  const [puntosNuevosExtra, setPuntosNuevosExtra] = useState([]);
  const [descargando, setDescargando] = useState(false);
  const [guardandoSupabase, setGuardandoSupabase] = useState(false);
  const [fotosEvidencia, setFotosEvidencia] = useState({
    odometro: null,
    rendimiento: null,
    ticket: null,
  });

  const handleSubirFoto = async (clave, file) => {
    if (!file) return;
    try {
      const comprimida = await comprimirFotoParaExcel(file);
      setFotosEvidencia((prev) => ({ ...prev, [clave]: comprimida }));
      toast?.('Foto lista para incrustar en el Excel');
    } catch (err) {
      toast?.(err.message || 'No se pudo procesar la foto', 'err');
    }
  };

  // Lista de bitácoras guardadas en Supabase / local
  const [bitacorasGuardadas, setBitacorasGuardadas] = useState([]);

  // Validación estricta: Ficha vehicular obligatoria para poder generar/descargar bitácora
  const perfilCompleto = useMemo(() => {
    return Boolean(
      String(formIng.no_empleado || '').trim() &&
      String(formIng.placas || '').trim() &&
      String(formIng.tarjeta_gasolina || '').trim() &&
      String(formIng.automovil || '').trim()
    );
  }, [formIng]);

  // Historial estrictamente aislado al ingeniero seleccionado en el modal
  const historialDelIngeniero = useMemo(() => {
    const ingObj = String(formIng.nombre || '').trim();
    if (!ingObj) return [];
    return (historial || []).filter((h) => h.ingeniero === ingObj);
  }, [historial, formIng.nombre]);

  // Base operativa real del ingeniero seleccionado (nunca usar la base de otro usuario)
  const baseEfectiva = formIng.base_nombre || baseNombre || 'RESGUARDO';
  const esMismoIngenieroEnCanvas =
    Boolean(formIng.nombre) && formIng.nombre === ingenieroActivo;

  useEffect(() => {
    setFormIng(perfilActual);
    setKmInicial(Number(perfilActual.km_inicial_ultimo || 0));
  }, [perfilActual]);

  useEffect(() => {
    if (!rutaActual?.fecha) return;
    if (rutaActual?.tipo === 'anticipo') {
      // Si la ruta activa es de Anticipo (semana siguiente), la base de Comprobación es la semana previa (-7 días)
      const d = new Date(rutaActual.fecha + 'T12:00:00');
      d.setDate(d.getDate() - 7);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dia = String(d.getDate()).padStart(2, '0');
      const c = calcularSemanaISO(`${y}-${m}-${dia}`);
      setSemana(c.semana);
      setAnio(c.anio);
    } else {
      const c = calcularSemanaISO(rutaActual.fecha);
      setSemana(c.semana);
      setAnio(c.anio);
    }
  }, [rutaActual?.fecha, rutaActual?.tipo]);

  // Cargar lista de bitácoras guardadas al abrir el modal y auto-seleccionar días del ingeniero activo
  useEffect(() => {
    if (open) {
      setSubTabDias(modoInicial === 'anticipo' ? 'anticipo' : 'comprobacion');
      setExcepcionHojaVacia(false);
      setMotivoExcepcion('');
      api('GET', '/api/bitacoras')
        .then((data) => {
          if (Array.isArray(data)) setBitacorasGuardadas(data);
        })
        .catch(() => {});

      // 1. Auto-seleccionar rutas para Comprobación (Semana completa Lunes a Domingo + Lunes próx si aplica)
      const fechasCompValidas = new Set([
        ...cicloNetoModal.diasSemanaNatural.map((d) => d.fecha),
        ...(cicloNetoModal.fechaProximoLunes ? [cicloNetoModal.fechaProximoLunes] : []),
      ]);
      const rutasComp = historialDelIngeniero.filter((h) => {
        if (!h.fecha) return false;
        const tipoComp = h.tipo === 'comprobacion' || !h.tipo;
        return tipoComp && fechasCompValidas.has(h.fecha);
      });
      setIdsComprobacionSel(rutasComp.map((h) => h.id));

      // 2. Auto-seleccionar rutas para Anticipo (Semana siguiente: Ciclo Neto Mar a Sáb + Lunes próx)
      const fechasAntSiguiente = new Set(cicloNetoAnticipo.dias.map((d) => d.fecha));
      const fechasAntActual = new Set(cicloNetoModal.dias.map((d) => d.fecha));
      const rutasAntSig = historialDelIngeniero.filter((h) => {
        if (!h.fecha) return false;
        return h.tipo === 'anticipo' && fechasAntSiguiente.has(h.fecha);
      });
      const rutasAntFallback =
        rutasAntSig.length > 0
          ? rutasAntSig
          : historialDelIngeniero.filter((h) => {
              if (!h.fecha) return false;
              return h.tipo === 'anticipo' && fechasAntActual.has(h.fecha);
            });
      setIdsAnticipoSel(rutasAntFallback.map((h) => h.id));
    }
  }, [open, modoInicial, semana, anio, historialDelIngeniero, cicloNetoModal, cicloNetoAnticipo]);

  // Días consolidados para COMPROBACION (hasta 7 días por hoja)
  const diasComprobacion = useMemo(() => {
    const lista = [];

    if (
      esMismoIngenieroEnCanvas &&
      incluirRutaActual &&
      rutaActual?.paradas?.length > 0 &&
      rutaActual?.tipo !== 'anticipo'
    ) {
      const tramosAct = construirTramosDeRuta(
        { ...rutaActual, baseNombre: baseEfectiva, tramos: tramosActuales },
        porNombre,
        baseEfectiva
      );
      lista.push({
        id: 'actual_comp',
        fecha: rutaActual.fecha,
        nombre: rutaActual.nombre || 'Ruta activa',
        paradas: rutaActual.paradas,
        tramos: tramosAct,
      });
    }

    for (const id of idsComprobacionSel) {
      const h = historialDelIngeniero.find((x) => x.id === id);
      if (!h) continue;
      if (esMismoIngenieroEnCanvas && incluirRutaActual && rutaActual?.id && rutaActual.id === h.id) continue;
      const tramosH = construirTramosDeRuta(h, porNombre, baseEfectiva);
      lista.push({
        id: h.id,
        fecha: h.fecha,
        nombre: h.nombre || 'Ruta guardada',
        paradas: h.paradas || [],
        tramos: tramosH,
      });
    }

    return lista.sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 7);
  }, [
    esMismoIngenieroEnCanvas,
    incluirRutaActual,
    rutaActual,
    tramosActuales,
    idsComprobacionSel,
    historialDelIngeniero,
    porNombre,
    baseEfectiva,
  ]);

  // Días consolidados para ANTICIPO (Ciclo Neto con próximo lunes incluido)
  const diasAnticipo = useMemo(() => {
    const lista = [];

    if (
      esMismoIngenieroEnCanvas &&
      incluirRutaActual &&
      rutaActual?.paradas?.length > 0 &&
      rutaActual?.tipo === 'anticipo'
    ) {
      const tramosAct = construirTramosDeRuta(
        { ...rutaActual, baseNombre: baseEfectiva, tramos: tramosActuales },
        porNombre,
        baseEfectiva
      );
      lista.push({
        id: 'actual_ant',
        fecha: rutaActual.fecha,
        nombre: rutaActual.nombre || 'Ruta activa (Anticipo)',
        paradas: rutaActual.paradas,
        tramos: tramosAct,
      });
    }

    for (const id of idsAnticipoSel) {
      const h = historialDelIngeniero.find((x) => x.id === id);
      if (!h) continue;
      if (esMismoIngenieroEnCanvas && incluirRutaActual && rutaActual?.id && rutaActual.id === h.id) continue;
      const tramosH = construirTramosDeRuta(h, porNombre, baseEfectiva);
      lista.push({
        id: h.id,
        fecha: h.fecha,
        nombre: h.nombre || 'Ruta de anticipo',
        paradas: h.paradas || [],
        tramos: tramosH,
      });
    }

    return lista.sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 7);
  }, [
    esMismoIngenieroEnCanvas,
    incluirRutaActual,
    rutaActual,
    tramosActuales,
    idsAnticipoSel,
    historialDelIngeniero,
    porNombre,
    baseEfectiva,
  ]);

  // Detección automática de puntos especiales combinando ambas listas
  const puntosNuevosDetectados = useMemo(() => {
    const mapa = new Map();
    const todosDias = [...diasComprobacion, ...diasAnticipo];
    todosDias.forEach((d) => {
      (d.paradas || []).forEach((p) => {
        const nom = (p.nombre || '').toUpperCase();
        const esEspecial =
          p.temporal ||
          nom.includes('APERTURA') ||
          nom.includes('HOTEL') ||
          nom.includes('NUEVA');
        if (esEspecial && !mapa.has(nom)) {
          const link =
            p.link ||
            (p.lat != null && p.lng != null
              ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
              : '');
          mapa.set(nom, { nombre: nom, link });
        }
      });
    });
    puntosNuevosExtra.forEach((p) => {
      if (p.nombre.trim()) {
        mapa.set(p.nombre.trim().toUpperCase(), {
          nombre: p.nombre.trim().toUpperCase(),
          link: p.link.trim(),
        });
      }
    });
    return Array.from(mapa.values()).slice(0, 9);
  }, [diasComprobacion, diasAnticipo, puntosNuevosExtra]);

  const rend = Number(formIng.rendimiento) || 12.5;
  const precio = Number(formIng.costo_litro) || 23.99;

  const resumenComprobacion = useMemo(() => {
    const km = diasComprobacion.reduce(
      (acc, d) => acc + d.tramos.reduce((s, t) => s + (t.km || 0), 0),
      0
    );
    const litros = km / rend;
    const importe = litros * precio;
    return { km, litros, importe, kmFinal: (Number(kmInicial) || 0) + km };
  }, [diasComprobacion, rend, precio, kmInicial]);

  const resumenAnticipo = useMemo(() => {
    const km = diasAnticipo.reduce(
      (acc, d) => acc + d.tramos.reduce((s, t) => s + (t.km || 0), 0),
      0
    );
    const litros = km / rend;
    const importe = litros * precio;
    return { km, litros, importe, kmFinal: (Number(kmInicial) || 0) + km };
  }, [diasAnticipo, rend, precio, kmInicial]);

  // Validación de integridad: exige ambas hojas (Comprobación + Anticipo), con excepción justificada solo si 1 hoja está vacía
  const tieneComprobacion = diasComprobacion.length > 0;
  const tieneAnticipo = diasAnticipo.length > 0;
  const hojaFaltante =
    !tieneComprobacion && !tieneAnticipo
      ? 'ambas'
      : !tieneComprobacion
      ? 'comprobacion'
      : !tieneAnticipo
      ? 'anticipo'
      : null;

  useEffect(() => {
    if (!hojaFaltante || hojaFaltante === 'ambas') {
      setExcepcionHojaVacia(false);
    }
  }, [hojaFaltante]);

  const motivoExcepcionLimpio = motivoExcepcion.trim();
  const excepcionValida =
    (hojaFaltante === 'comprobacion' || hojaFaltante === 'anticipo') &&
    excepcionHojaVacia &&
    motivoExcepcionLimpio.length >= 10;
  const hojasListasParaExportar = (tieneComprobacion && tieneAnticipo) || excepcionValida;
  const puedeExportar = perfilCompleto && hojasListasParaExportar;

  const obsComprobacionFinal =
    excepcionValida && hojaFaltante === 'comprobacion'
      ? `${obsComprobacion} [SIN ACTIVIDAD JUSTIFICADA: ${motivoExcepcionLimpio.toUpperCase()}]`
      : obsComprobacion;
  const obsAnticipoFinal =
    excepcionValida && hojaFaltante === 'anticipo'
      ? `${obsAnticipo} [SIN ACTIVIDAD JUSTIFICADA: ${motivoExcepcionLimpio.toUpperCase()}]`
      : obsAnticipo;

  const guardarPerfil = async () => {
    setGuardandoPerfil(true);
    try {
      const payload = {
        ...formIng,
        rendimiento: Number(formIng.rendimiento) || 12.5,
        costo_litro: Number(formIng.costo_litro) || 23.99,
        km_inicial_ultimo: Number(kmInicial) || 0,
      };
      const listaActualizada = await api('PATCH', '/api/ingenieros', payload);
      onSaveIngeniero(listaActualizada, payload);
      setEditandoPerfil(false);
      toast('Ficha vehicular, combustible y kilometraje guardados');
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setGuardandoPerfil(false);
    }
  };

  const guardarEnSupabase = async () => {
    if (!perfilCompleto) {
      toast('Completa tu ficha vehicular antes de archivar la bitácora', 'err');
      onOpenProfile?.();
      return;
    }
    if (!hojasListasParaExportar) {
      const msg =
        hojaFaltante === 'ambas'
          ? 'Captura al menos 1 día en Comprobación y 1 día en Anticipo antes de archivar'
          : hojaFaltante === 'comprobacion'
          ? `Falta capturar Comprobación S${semana} (o justificar excepción)`
          : `Falta capturar Anticipo S${semanaAnticipo} (o justificar excepción)`;
      return toast(msg, 'err');
    }

    setGuardandoSupabase(true);
    try {
      const payload = {
        ingeniero: formIng.nombre,
        semana,
        anio,
        tipo: 'ambas',
        km_inicial: Number(kmInicial) || 0,
        rendimiento: formIng.rendimiento,
        costo_litro: formIng.costo_litro,
        dispersion,
        complementos,
        observaciones_anticipo: obsAnticipoFinal,
        observaciones_comprobacion: obsComprobacionFinal,
        dias_anticipo: diasAnticipo,
        dias_comprobacion: diasComprobacion,
        puntos_nuevos: puntosNuevosDetectados,
        total_km: resumenComprobacion.km,
        total_importe: Math.round(resumenComprobacion.importe * 100) / 100,
      };
      await api('POST', '/api/bitacoras', payload);
      const lista = await api('GET', '/api/bitacoras');
      setBitacorasGuardadas(lista);
      toast(`Bitácora Semana ${semana} (${anio}) archivada en el servidor`);
    } catch (e) {
      toast('Error guardando bitácora: ' + e.message, 'err');
    } finally {
      setGuardandoSupabase(false);
    }
  };

  const handleDescargarExcel = async (overrideData = null) => {
    if (!overrideData && !perfilCompleto) {
      toast(
        'No se puede generar la bitácora: Ficha vehicular incompleta. Configura tus datos primero.',
        'err'
      );
      onOpenProfile?.();
      return;
    }

    if (!overrideData && !hojasListasParaExportar) {
      const msg =
        hojaFaltante === 'ambas'
          ? 'Agrega al menos 1 día en Comprobación y 1 día en Anticipo para descargar el Excel'
          : hojaFaltante === 'comprobacion'
          ? `Falta capturar Comprobación S${semana} (o justificar excepción)`
          : `Falta capturar Anticipo S${semanaAnticipo} (o justificar excepción)`;
      return toast(msg, 'err');
    }

    const dataUsar = overrideData || {
      modo: 'ambas',
      esComplemento,
      ingeniero: formIng,
      semana,
      semanaComprobacion: semana,
      semanaAnticipo,
      kmInicial,
      rendimiento: formIng.rendimiento,
      costoLitro: formIng.costo_litro,
      dispersion,
      complementos,
      observacionesAnticipo: obsAnticipoFinal,
      observacionesComprobacion: obsComprobacionFinal,
      diasComprobacion,
      diasAnticipo,
      dias: diasComprobacion,
      puntosNuevos: puntosNuevosDetectados,
      fotos: fotosEvidencia,
    };

    setDescargando(true);
    try {
      if (!overrideData) {
        guardarEnSupabase().catch(() => {});
        // Persistir último km inicial + rendimiento/costo editados en el perfil
        const kmFinalGuardar = (Number(kmInicial) || 0) + resumenComprobacion.km;
        api('PATCH', '/api/ingenieros', {
          ...formIng,
          rendimiento: Number(formIng.rendimiento) || 12.5,
          costo_litro: Number(formIng.costo_litro) || 23.99,
          km_inicial_ultimo: kmFinalGuardar,
        })
          .then((lista) => onSaveIngeniero?.(lista, { ...formIng, km_inicial_ultimo: kmFinalGuardar }))
          .catch(() => {});
      }

      const archivo = await descargarBitacoraNetoExcel(dataUsar);
      toast(`Bitácora descargada: ${archivo}`);
    } catch (e) {
      toast('Error generando Excel: ' + e.message, 'err');
    } finally {
      setDescargando(false);
    }
  };

  const toggleComprobacionId = (id) => {
    setIdsComprobacionSel((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAnticipoId = (id) => {
    setIdsAnticipoSel((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.25rem)] max-w-3xl max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 min-w-0">
        <DialogHeader className="min-w-0">
          <div className="flex items-start gap-3 pr-8 min-w-0">
            <img
              src="/logo-app.png"
              alt="Tiendas Neto"
              className="h-9 w-9 shrink-0 rounded-xl object-contain bg-white p-0.5 border border-border/50 shadow-xs"
            />
            <div className="min-w-0 flex-1">
              <DialogTitle className="flex flex-wrap items-center gap-2 text-sm sm:text-base">
                <span className="truncate">Bitácora Oficial de Combustible</span>
                <Badge
                  variant="secondary"
                  className="text-[11px] font-mono tabular-nums px-2 py-0.5 shrink-0"
                >
                  Sem {semana} · {anio}
                </Badge>
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs leading-relaxed">
                Formato corporativo Tiendas Neto con fórmulas de odómetro, Comprobación y Anticipo.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={modalTab} onValueChange={setModalTab} className="w-full min-w-0">
          <TabsList className="grid w-full grid-cols-2 min-w-0">
            <TabsTrigger value="generador" className="gap-1.5 text-xs min-w-0 truncate">
              <Stack weight="duotone" className="h-4 w-4 shrink-0" />
              <span className="truncate">Generar Semana {semana}</span>
            </TabsTrigger>
            <TabsTrigger value="guardadas" className="gap-1.5 text-xs min-w-0 truncate">
              <ClockCounterClockwise weight="duotone" className="h-4 w-4 shrink-0" />
              <span className="truncate">Guardadas ({bitacorasGuardadas.length})</span>
            </TabsTrigger>
          </TabsList>

          {/* ================= PESTAÑA 1: GENERADOR ACTIVO ================= */}
          <TabsContent value="generador" className="space-y-3.5 pt-2.5 min-w-0">
            {!perfilCompleto && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-start justify-between gap-3 animate-in fade-in min-w-0">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <WarningCircle weight="fill" className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <span className="font-semibold text-sm block">Ficha vehicular pendiente</span>
                    <p className="text-muted-foreground text-xs leading-normal">
                      Configura tu No. de Empleado, Placas, Modelo y Tarjeta de Gasolina para emitir la bitácora oficial.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white shrink-0 text-xs gap-1.5"
                  onClick={() => onOpenProfile?.()}
                >
                  <CarProfile weight="bold" className="h-4 w-4" />
                  Configurar Ficha
                </Button>
              </div>
            )}

            {/* 1. SELECCIÓN DE HOJAS Y TIPO DE BITÁCORA (NORMAL VS COMPLEMENTO) */}
            <Card className="p-3 bg-primary/5 border-primary/25 space-y-2.5 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <FileXls weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                  <Label className="text-xs font-semibold">
                    Hojas en el archivo Excel (.xlsx)
                  </Label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <div className="inline-flex items-center gap-0.5 rounded-lg bg-background/70 p-0.5 border border-border/60">
                    <Button
                      type="button"
                      variant={!esComplemento ? 'default' : 'ghost'}
                      size="xs"
                      onClick={() => setEsComplemento(false)}
                      className="text-[11px] h-7 px-2 font-medium"
                    >
                      Normal
                    </Button>
                    <Button
                      type="button"
                      variant={esComplemento ? 'default' : 'ghost'}
                      size="xs"
                      onClick={() => {
                        setEsComplemento(true);
                        setMostrarTodasRutas(true);
                      }}
                      className={cn(
                        'text-[11px] h-7 px-2 font-medium',
                        esComplemento && 'bg-amber-600 hover:bg-amber-700 text-white'
                      )}
                    >
                      Complemento (Jue)
                    </Button>
                  </div>
                  <Badge
                    variant="outline"
                    className="h-7 px-2.5 text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 shrink-0"
                  >
                    Ambas hojas · S{semana} + S{semanaAnticipo}
                  </Badge>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <CheckCircle weight="duotone" className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>
                  {esComplemento
                    ? 'Formato único con 2 pestañas ("COMPROBACION COMPLEMENTO" y "ANTICIPO COMPLEMENTO"). Requiere ambas hojas para mantener reportes íntegros.'
                    : 'Formato único con 2 pestañas ("COMPROBACION" y "ANTICIPO") y continuidad automática de odómetro. Ambas hojas son requeridas.'}
                </span>
              </div>
            </Card>

            {/* 2. SELECTOR DE INGENIERO Y DATOS DE CABECERA */}
            <Card className="p-3 bg-muted/20 border-border/80 space-y-3 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <UserGear weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <Label className="text-[11px] text-muted-foreground">Ingeniero responsable</Label>
                    {!isAdmin ? (
                      <div className="flex items-center gap-2 mt-0.5 min-w-0">
                        <div className="font-semibold text-xs px-2.5 py-1.5 rounded-md bg-card border border-border/60 flex-1 truncate min-w-0">
                          {ingenieroActivo}
                        </div>
                        <Badge variant="outline" className="text-[11px] text-emerald-600 border-emerald-500/30 shrink-0">
                          Ficha Oficial
                        </Badge>
                      </div>
                    ) : (
                      <Select
                        value={ingenieroActivo}
                        onValueChange={(val) => onSelectIngeniero(val)}
                      >
                        <SelectTrigger size="sm" className="mt-0.5 bg-card font-semibold w-full min-w-0">
                          <SelectValue placeholder="Selecciona un ingeniero" />
                        </SelectTrigger>
                        <SelectContent>
                          {ingenieros.map((ing) => (
                            <SelectItem key={ing.nombre} value={ing.nombre}>
                              {ing.nombre} ({ing.region || 'SURESTE'})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                <Button
                  type="button"
                  variant={editandoPerfil ? 'secondary' : 'outline'}
                  size="xs"
                  onClick={() => setEditandoPerfil((v) => !v)}
                  className="shrink-0 self-start sm:self-end h-8"
                >
                  <CarProfile weight="duotone" className="h-3.5 w-3.5" />
                  <span>{editandoPerfil ? 'Ocultar editor' : 'Editar auto / combustible'}</span>
                </Button>
              </div>

              {!editandoPerfil ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5 text-xs min-w-0">
                  <div className="rounded-lg bg-card/80 px-2.5 py-2 border border-border/60 min-w-0">
                    <span className="text-[11px] text-muted-foreground block truncate">No. Empleado · CECO</span>
                    <TypographyMono className="font-semibold text-xs tabular-nums truncate block mt-0.5">
                      {formIng.no_empleado || 'S/N'} · {formIng.ceco || 'S/N'}
                    </TypographyMono>
                  </div>
                  <div className="rounded-lg bg-card/80 px-2.5 py-2 border border-border/60 min-w-0">
                    <span className="text-[11px] text-muted-foreground block truncate">Vehículo · Placas</span>
                    <TypographyMono className="font-semibold text-xs truncate block mt-0.5">
                      {formIng.automovil || '—'} · {formIng.placas || '—'}
                    </TypographyMono>
                  </div>
                  <div className="rounded-lg bg-card/80 px-2.5 py-2 border border-border/60 min-w-0">
                    <span className="text-[11px] text-muted-foreground block truncate">Tarjeta Gasolina</span>
                    <TypographyMono className="font-semibold text-xs tabular-nums truncate block mt-0.5">
                      {formIng.tarjeta_gasolina || '—'}
                    </TypographyMono>
                  </div>
                  <div className="rounded-lg bg-card/80 px-2.5 py-2 border border-border/60 min-w-0">
                    <span className="text-[11px] text-muted-foreground block truncate">Rendimiento · Precio/L</span>
                    <TypographyMono className="font-semibold text-xs tabular-nums truncate block mt-0.5">
                      {formIng.rendimiento || 12.5} km/L · ${formIng.costo_litro || 23.99}
                    </TypographyMono>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 pt-2.5 border-t border-border/60 min-w-0">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <Label className="text-[11px]">No. Empleado</Label>
                      <Input
                        size="sm"
                        value={formIng.no_empleado || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, no_empleado: e.target.value }))}
                        className="bg-card font-mono"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">No. Tarjeta Gasolina</Label>
                      <Input
                        size="sm"
                        value={formIng.tarjeta_gasolina || ''}
                        onChange={(e) =>
                          setFormIng((f) => ({ ...f, tarjeta_gasolina: e.target.value }))
                        }
                        className="bg-card font-mono"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">CECO</Label>
                      <Input
                        size="sm"
                        value={formIng.ceco || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, ceco: e.target.value }))}
                        className="bg-card font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <Label className="text-[11px]">Automóvil</Label>
                      <Input
                        size="sm"
                        value={formIng.automovil || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, automovil: e.target.value }))}
                        className="bg-card"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">Placas</Label>
                      <Input
                        size="sm"
                        value={formIng.placas || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, placas: e.target.value }))}
                        className="bg-card font-mono"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">No. Serie Vehicular (VIN)</Label>
                      <Input
                        size="sm"
                        value={formIng.serie || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, serie: e.target.value }))}
                        className="bg-card font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="min-w-0">
                      <Label className="text-[11px]">Rendimiento (km/L)</Label>
                      <Input
                        size="sm"
                        type="number"
                        step="0.1"
                        value={formIng.rendimiento ?? ''}
                        onChange={(e) =>
                          setFormIng((f) => ({
                            ...f,
                            rendimiento: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="bg-card font-mono tabular-nums"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">Costo por Litro ($ MXN)</Label>
                      <Input
                        size="sm"
                        type="number"
                        step="0.01"
                        value={formIng.costo_litro ?? ''}
                        onChange={(e) =>
                          setFormIng((f) => ({
                            ...f,
                            costo_litro: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="bg-card font-mono tabular-nums"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-[11px]">Región</Label>
                      <Input
                        size="sm"
                        value={formIng.region || ''}
                        onChange={(e) => setFormIng((f) => ({ ...f, region: e.target.value }))}
                        className="bg-card uppercase"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle weight="fill" className="h-3.5 w-3.5 shrink-0" />
                      <span>Cualquier edición aquí se pinta en el Excel al instante.</span>
                    </span>
                    <Button size="xs" onClick={guardarPerfil} disabled={guardandoPerfil}>
                      <FloppyDiskBack weight="duotone" />
                      {guardandoPerfil ? 'Guardando…' : 'Guardar en Supabase'}
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {/* 3. SEMANA LIBRE, ODÓMETRO, DISPERSIÓN Y COMPLEMENTO */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 min-w-0">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <Label className="text-xs truncate">Semana</Label>
                  <span className="text-[11px] text-primary font-medium shrink-0">Libre</span>
                </div>
                <Input
                  size="sm"
                  type="number"
                  min="1"
                  max="53"
                  value={semana}
                  onChange={(e) => setSemana(Number(e.target.value) || 1)}
                  className="font-mono font-semibold tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <Label className="text-xs truncate block">Km Inicial</Label>
                <Input
                  size="sm"
                  type="number"
                  value={kmInicial}
                  onChange={(e) => setKmInicial(Number(e.target.value) || 0)}
                  className="font-mono font-semibold tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <Label className="text-xs truncate">Km Final</Label>
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold shrink-0 tabular-nums">
                    +{resumenComprobacion.km}
                  </span>
                </div>
                <Input
                  size="sm"
                  value={resumenComprobacion.kmFinal.toLocaleString('es-MX')}
                  readOnly
                  className="font-mono bg-muted/50 tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <Label className="text-xs truncate block">Dispersión ($)</Label>
                <Input
                  size="sm"
                  type="number"
                  step="0.01"
                  value={dispersion || ''}
                  onChange={(e) => setDispersion(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0 col-span-2 sm:col-span-1">
                <Label className="text-xs truncate block">Complemento ($)</Label>
                <Input
                  size="sm"
                  type="number"
                  step="0.01"
                  value={complementos || ''}
                  onChange={(e) => setComplementos(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            {/* 4. DÍAS INCLUIDOS (SEPARADOS POR COMPROBACIÓN Y ANTICIPO) */}
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <Label className="text-xs flex items-center gap-1.5 font-semibold">
                  <CalendarCheck weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                  <span>Días incluidos para la bitácora (Lun a Dom)</span>
                </Label>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-pressed={mostrarTodasRutas}
                  onClick={() => setMostrarTodasRutas((v) => !v)}
                  className={cn(
                    'h-6 pointer-coarse:min-h-8 text-[11px] px-2 shrink-0',
                    mostrarTodasRutas
                      ? 'border-primary/40 bg-primary/10 text-primary font-semibold hover:bg-primary/15'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  )}
                >
                  {mostrarTodasRutas ? '✓ Mostrando todas las fechas' : 'Mostrar todas las fechas'}
                </Button>
              </div>

              {/* Selector de pestaña de días: Comprobación + Anticipo (ambas requeridas) */}
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-muted/60 border border-border/50 text-xs min-w-0">
                <Button
                  type="button"
                  size="xs"
                  variant={subTabDias === 'comprobacion' ? 'default' : 'ghost'}
                  aria-pressed={subTabDias === 'comprobacion'}
                  onClick={() => setSubTabDias('comprobacion')}
                  className={cn(
                    'h-8 min-w-0 justify-between px-2.5',
                    subTabDias === 'comprobacion'
                      ? 'bg-blue-600 text-white font-semibold hover:bg-blue-700 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <GasPump weight="duotone" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Comprobación ({diasComprobacion.length})</span>
                  </span>
                  {tieneComprobacion ? (
                    <CheckCircle
                      weight="fill"
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        subTabDias === 'comprobacion' ? 'text-emerald-200' : 'text-emerald-500'
                      )}
                      aria-label="Comprobación completa"
                    />
                  ) : (
                    <span
                      className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0',
                        subTabDias === 'comprobacion'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      )}
                    >
                      Falta
                    </span>
                  )}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={subTabDias === 'anticipo' ? 'default' : 'ghost'}
                  aria-pressed={subTabDias === 'anticipo'}
                  onClick={() => setSubTabDias('anticipo')}
                  className={cn(
                    'h-8 min-w-0 justify-between px-2.5',
                    subTabDias === 'anticipo'
                      ? 'bg-amber-600 text-white font-semibold hover:bg-amber-700 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Receipt weight="duotone" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Anticipo ({diasAnticipo.length})</span>
                  </span>
                  {tieneAnticipo ? (
                    <CheckCircle
                      weight="fill"
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        subTabDias === 'anticipo' ? 'text-emerald-200' : 'text-emerald-500'
                      )}
                      aria-label="Anticipo completo"
                    />
                  ) : (
                    <span
                      className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0',
                        subTabDias === 'anticipo'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      )}
                    >
                      Falta
                    </span>
                  )}
                </Button>
              </div>

              {/* LISTA COMPROBACIÓN */}
              {subTabDias === 'comprobacion' && (
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground min-w-0">
                    <span className="text-[11px] truncate">
                      Comprobación semana {semana} (Lunes a Domingo + Lun próx)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-[11px] h-6 px-1.5 text-muted-foreground shrink-0"
                      onClick={() => setIdsComprobacionSel([])}
                    >
                      Limpiar
                    </Button>
                  </div>

                  <Card className="divide-y divide-border max-h-48 overflow-y-auto overflow-x-hidden min-w-0">
                    {esMismoIngenieroEnCanvas && rutaActual?.paradas?.length > 0 && rutaActual?.tipo !== 'anticipo' && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-primary/5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Switch
                            checked={incluirRutaActual}
                            onCheckedChange={setIncluirRutaActual}
                            className="shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="default" className="text-[11px] px-1.5 py-0">
                                Ruta activa
                              </Badge>
                              <TypographySmall className="font-semibold text-xs">
                                {fechaMX(rutaActual.fecha)}
                              </TypographySmall>
                            </div>
                            <TypographyMuted className="text-[11px] truncate block">
                              {rutaActual.paradas.map((p) => p.nombre).join(' → ')}
                            </TypographyMuted>
                          </div>
                        </div>
                      </div>
                    )}

                    {historialDelIngeniero
                      .filter((h) => {
                        if (mostrarTodasRutas) return true;
                        const fechasCompValidas = new Set([
                          ...cicloNetoModal.diasSemanaNatural.map((d) => d.fecha),
                          ...(cicloNetoModal.fechaProximoLunes ? [cicloNetoModal.fechaProximoLunes] : []),
                        ]);
                        return fechasCompValidas.has(h.fecha) && (h.tipo === 'comprobacion' || !h.tipo);
                      })
                      .map((h) => {
                        const esMismaActual =
                          incluirRutaActual &&
                          rutaActual?.id === h.id &&
                          rutaActual?.tipo !== 'anticipo';
                        const checked = esMismaActual || idsComprobacionSel.includes(h.id);
                        return (
                          <div
                            key={h.id}
                            onClick={() => !esMismaActual && toggleComprobacionId(h.id)}
                            className={cn(
                              'flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors hover:bg-accent/50 min-w-0',
                              checked && 'bg-blue-500/10'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <Switch
                                checked={checked}
                                disabled={esMismaActual}
                                onCheckedChange={() => !esMismaActual && toggleComprobacionId(h.id)}
                                className="shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <TypographySmall className="font-medium">
                                    {fechaMX(h.fecha)}
                                  </TypographySmall>
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] uppercase px-1 py-0 text-blue-600 border-blue-500/40 bg-blue-500/10"
                                  >
                                    Comprobación
                                  </Badge>
                                  {h.nombre && (
                                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 truncate max-w-28">
                                      {h.nombre}
                                    </Badge>
                                  )}
                                </div>
                                <TypographyMuted className="text-[11px] truncate block">
                                  {(h.paradas || []).map((p) => p.nombre).join(' → ')}
                                </TypographyMuted>
                              </div>
                            </div>
                            <TypographyMono className="text-[11px] text-muted-foreground shrink-0 font-semibold tabular-nums">
                              {h.totalKm} km
                            </TypographyMono>
                          </div>
                        );
                      })}
                  </Card>
                </div>
              )}

              {/* LISTA ANTICIPO */}
              {subTabDias === 'anticipo' && (
                <div className="space-y-2 min-w-0">
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1 bg-background/80 p-0.5 rounded-md border border-amber-500/30 text-xs">
                        <Button
                          type="button"
                          size="xs"
                          variant={varianteAnticipo === 'ciclo_neto' ? 'default' : 'ghost'}
                          aria-pressed={varianteAnticipo === 'ciclo_neto'}
                          onClick={() => setVarianteAnticipo('ciclo_neto')}
                          className={cn(
                            'h-6 pointer-coarse:min-h-8 px-2 text-[11px] font-semibold',
                            varianteAnticipo === 'ciclo_neto'
                              ? 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                          title="Martes a Sábado + Lunes siguiente"
                        >
                          <Sparkle weight="fill" className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Ciclo Neto (Mar → Lun próx)</span>
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant={varianteAnticipo === 'semana_natural' ? 'default' : 'ghost'}
                          aria-pressed={varianteAnticipo === 'semana_natural'}
                          onClick={() => setVarianteAnticipo('semana_natural')}
                          className={cn(
                            'h-6 pointer-coarse:min-h-8 px-2 text-[11px] font-semibold',
                            varianteAnticipo === 'semana_natural'
                              ? 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                          title="Lunes a Sábado de esta semana"
                        >
                          Semana Natural (Lun → Sáb)
                        </Button>
                      </div>

                      {varianteAnticipo === 'ciclo_neto' && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          aria-pressed={incluirLunesOlvido}
                          onClick={() => setIncluirLunesOlvido((p) => !p)}
                          className={cn(
                            'h-6 pointer-coarse:min-h-8 px-2 text-[11px] shrink-0',
                            incluirLunesOlvido
                              ? 'border-amber-500 bg-amber-500/20 text-amber-800 dark:text-amber-200 font-bold hover:bg-amber-500/25'
                              : 'border-border/70 bg-background/80 text-muted-foreground hover:text-foreground'
                          )}
                          title="¿Se te olvidó pedir el lunes la semana pasada? Actívalo aquí para incluirlo en este anticipo"
                        >
                          <span>{incluirLunesOlvido ? '✓ Incluye LUN actual' : '+ LUN actual (olvido)'}</span>
                        </Button>
                      )}
                    </div>

                    <div className="text-[11px] text-amber-800 dark:text-amber-300 leading-tight flex items-center gap-1.5">
                      <Info weight="duotone" className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {varianteAnticipo === 'ciclo_neto'
                          ? 'El depósito cae lunes tarde. Este anticipo contempla hasta el lunes siguiente para arrancar con saldo.'
                          : 'Anticipo configurado por semana natural (Lunes a Sábado).'}
                      </span>
                    </div>
                  </div>

                  <Card className="divide-y divide-border max-h-48 overflow-y-auto overflow-x-hidden min-w-0">
                    {esMismoIngenieroEnCanvas && rutaActual?.paradas?.length > 0 && rutaActual?.tipo === 'anticipo' && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-500/10 min-w-0">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Switch
                            checked={incluirRutaActual}
                            onCheckedChange={setIncluirRutaActual}
                            className="shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="default" className="text-[11px] px-1.5 py-0 bg-amber-600 text-white">
                                Ruta activa
                              </Badge>
                              <TypographySmall className="font-semibold text-xs">
                                {fechaMX(rutaActual.fecha)}
                              </TypographySmall>
                            </div>
                            <TypographyMuted className="text-[11px] truncate block">
                              {rutaActual.paradas.map((p) => p.nombre).join(' → ')}
                            </TypographyMuted>
                          </div>
                        </div>
                      </div>
                    )}

                    {historialDelIngeniero
                      .filter((h) => {
                        if (mostrarTodasRutas) return true;
                        const fechasAntValidas = new Set([
                          ...cicloNetoAnticipo.dias.map((d) => d.fecha),
                          ...cicloNetoModal.dias.map((d) => d.fecha),
                          ...cicloNetoAnticipo.diasSemanaNatural.map((d) => d.fecha),
                        ]);
                        return fechasAntValidas.has(h.fecha) && h.tipo === 'anticipo';
                      })
                      .map((h) => {
                        const esMismaActual =
                          incluirRutaActual &&
                          rutaActual?.id === h.id &&
                          rutaActual?.tipo === 'anticipo';
                        const checked = esMismaActual || idsAnticipoSel.includes(h.id);
                        const esProx =
                          h.fecha === cicloNetoAnticipo.fechaProximoLunes ||
                          h.fecha === cicloNetoModal.fechaProximoLunes;
                        return (
                          <div
                            key={h.id}
                            onClick={() => !esMismaActual && toggleAnticipoId(h.id)}
                            className={cn(
                              'flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors hover:bg-accent/50 min-w-0',
                              checked && 'bg-amber-500/10'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <Switch
                                checked={checked}
                                disabled={esMismaActual}
                                onCheckedChange={() => !esMismaActual && toggleAnticipoId(h.id)}
                                className="shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <TypographySmall className="font-medium">
                                    {fechaMX(h.fecha)}
                                  </TypographySmall>
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] uppercase px-1 py-0 text-amber-600 border-amber-500/40 bg-amber-500/10"
                                  >
                                    Anticipo
                                  </Badge>
                                  {esProx && (
                                    <Badge variant="secondary" className="text-[11px] px-1 py-0 bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                                      Lun próx (Sem +1)
                                    </Badge>
                                  )}
                                  {h.nombre && (
                                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 truncate max-w-28">
                                      {h.nombre}
                                    </Badge>
                                  )}
                                </div>
                                <TypographyMuted className="text-[11px] truncate block">
                                  {(h.paradas || []).map((p) => p.nombre).join(' → ')}
                                </TypographyMuted>
                              </div>
                            </div>
                            <TypographyMono className="text-[11px] text-muted-foreground shrink-0 font-semibold tabular-nums">
                              {h.totalKm} km
                            </TypographyMono>
                          </div>
                        );
                      })}
                  </Card>
                </div>
              )}
            </div>

            {/* 5. OBSERVACIONES POR HOJA */}
            <div className="grid grid-cols-1 gap-2.5 min-w-0">
              <div className="space-y-1 min-w-0">
                <Label className="text-xs">Observaciones Anticipo (Semana {semanaAnticipo})</Label>
                <Textarea
                  rows={2}
                  value={obsAnticipo}
                  onChange={(e) => setObsAnticipo(e.target.value)}
                  className="text-xs resize-none w-full"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <Label className="text-xs">Observaciones Comprobación (Semana {semana})</Label>
                <Textarea
                  rows={2}
                  value={obsComprobacion}
                  onChange={(e) => setObsComprobacion(e.target.value)}
                  className="text-xs resize-none w-full"
                />
              </div>
            </div>

            {/* 5.5 EVIDENCIAS FOTOGRÁFICAS (OPCIONAL — SE INCRUSTAN EN LOS RECUADROS DEL EXCEL) */}
            <Card className="p-3 bg-muted/20 border-border/70 space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Camera weight="duotone" className="h-4 w-4 text-primary shrink-0" />
                  <TypographySmall className="font-semibold text-xs">
                    Evidencias fotográficas para el Excel (opcional)
                  </TypographySmall>
                </div>
                <Badge variant="outline" className="text-[11px] font-mono">
                  {[fotosEvidencia.odometro, fotosEvidencia.rendimiento, fotosEvidencia.ticket].filter(Boolean).length}/3 listas
                </Badge>
              </div>
              <TypographyMuted className="text-[11px] block">
                Se comprimen automáticamente y se incrustan sin deformarse en los recuadros oficiales (`Odómetro`, `Rendimiento`, `Ticket`) de ambas hojas (`Comprobación` y `Anticipo`).
              </TypographyMuted>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                {[
                  { key: 'odometro', label: 'Foto Odómetro', celda: 'I19:K31' },
                  { key: 'rendimiento', label: 'Foto Rendimiento', celda: 'I34:K46' },
                  { key: 'ticket', label: 'Foto Ticket', celda: 'M19:O42' },
                ].map((slot) => {
                  const foto = fotosEvidencia[slot.key];
                  const inputId = `bitacora-foto-${slot.key}`;
                  return (
                    <div
                      key={slot.key}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer?.files?.[0];
                        if (f) handleSubirFoto(slot.key, f);
                      }}
                      className="rounded-lg border border-dashed border-border/80 bg-card/70 p-2 flex flex-col gap-1.5 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold truncate">{slot.label}</span>
                        <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                          {slot.celda}
                        </span>
                      </div>

                      {foto ? (
                        <div className="relative rounded-md overflow-hidden border border-border/60 bg-background h-24">
                          <img
                            src={foto.dataUrl}
                            alt={slot.label}
                            className="h-full w-full object-contain"
                          />
                          <Button
                            type="button"
                            variant="destructive"
                            size="icon-xs"
                            aria-label={`Quitar ${slot.label}`}
                            onClick={() =>
                              setFotosEvidencia((prev) => ({ ...prev, [slot.key]: null }))
                            }
                            className="absolute top-1 right-1 h-6 w-6"
                          >
                            <X weight="bold" className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : (
                        <label
                          htmlFor={inputId}
                          className="h-24 rounded-md bg-muted/40 hover:bg-muted/70 transition-colors cursor-pointer flex flex-col items-center justify-center gap-1 text-center px-2"
                        >
                          <Camera weight="duotone" className="h-5 w-5 text-muted-foreground" />
                          <span className="text-[11px] text-muted-foreground">
                            Subir o tomar foto
                          </span>
                        </label>
                      )}

                      <Input
                        id={inputId}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSubirFoto(slot.key, f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* 5.8 VALIDACIÓN DE INTEGRIDAD Y EXCEPCIÓN CONTROLADA */}
            {hojaFaltante && (
              <Card className="p-3 bg-amber-500/10 border-amber-500/35 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <WarningCircle weight="duotone" className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <TypographySmall className="font-semibold text-xs text-amber-800 dark:text-amber-300 block">
                        {hojaFaltante === 'ambas'
                          ? 'Faltan rutas en Comprobación y Anticipo'
                          : hojaFaltante === 'comprobacion'
                          ? `Falta capturar Comprobación (Semana ${semana})`
                          : `Falta capturar Anticipo (Semana ${semanaAnticipo})`}
                      </TypographySmall>
                      <TypographyMuted className="text-[11px] block">
                        {hojaFaltante === 'ambas'
                          ? 'Selecciona al menos 1 día en cada pestaña para generar el Excel con ambas hojas.'
                          : 'Para mantener reportes y varianzas exactas, el Excel requiere ambas hojas con rutas.'}
                      </TypographyMuted>
                    </div>
                  </div>
                  {hojaFaltante !== 'ambas' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="h-7 text-[11px] border-amber-500/40 bg-background/80 hover:bg-background shrink-0"
                      onClick={() => setSubTabDias(hojaFaltante)}
                    >
                      Ir a {hojaFaltante === 'comprobacion' ? 'Comprobación' : 'Anticipo'}
                    </Button>
                  )}
                </div>

                {hojaFaltante !== 'ambas' && (
                  <div className="pt-2 border-t border-amber-500/20 space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] font-medium text-foreground/90">
                        Excepción justificada (vacaciones, incapacidad o primer ingreso)
                      </span>
                      <Switch
                        checked={excepcionHojaVacia}
                        onCheckedChange={(checked) => setExcepcionHojaVacia(Boolean(checked))}
                      />
                    </label>
                    {excepcionHojaVacia && (
                      <div className="space-y-1">
                        <Input
                          value={motivoExcepcion}
                          onChange={(e) => setMotivoExcepcion(e.target.value)}
                          placeholder="Ej. Vacaciones programadas del 29 dic al 3 ene / Primer ingreso sin semana previa"
                          className="h-8 text-xs bg-background"
                          maxLength={180}
                        />
                        <div className="flex items-center justify-between text-[11px]">
                          <span
                            className={
                              excepcionValida
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-amber-700 dark:text-amber-300'
                            }
                          >
                            {excepcionValida
                              ? '✓ Excepción válida — se anexará en Observaciones del Excel y Supabase'
                              : `Escribe un motivo claro (mínimo 10 caracteres · ${motivoExcepcionLimpio.length}/10)`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            )}

            {/* 6. RESUMEN Y BOTONES DE ACCIÓN */}
            <Card className="p-3 bg-primary/5 border-primary/25 flex flex-wrap items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <GasPump weight="duotone" className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="space-y-0.5 min-w-0">
                    <TypographySmall className="font-semibold block text-xs tabular-nums">
                      Comprobación: {resumenComprobacion.km} km · {resumenComprobacion.litros.toFixed(1)} L · {pesos(resumenComprobacion.importe)} ({diasComprobacion.length}d)
                    </TypographySmall>
                    <TypographySmall className="font-semibold block text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                      Anticipo: {resumenAnticipo.km} km · {resumenAnticipo.litros.toFixed(1)} L · {pesos(resumenAnticipo.importe)} ({diasAnticipo.length}d)
                    </TypographySmall>
                    <TypographyMuted className="text-[11px] tabular-nums block">
                      Odómetro Comp: {Number(kmInicial).toLocaleString('es-MX')} → {resumenComprobacion.kmFinal.toLocaleString('es-MX')} km · Ant inicia en {resumenComprobacion.kmFinal.toLocaleString('es-MX')} km
                    </TypographyMuted>
                  </div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={guardarEnSupabase}
                disabled={guardandoSupabase || !puedeExportar}
              >
                <FloppyDiskBack weight="duotone" />
                <span>{guardandoSupabase ? 'Archivando…' : 'Archivar'}</span>
              </Button>
            </Card>
          </TabsContent>

          {/* ================= PESTAÑA 2: HISTORIAL DE SEMANAS GUARDADAS ================= */}
          <TabsContent value="guardadas" className="space-y-3 pt-2">
            {(() => {
              const bitacorasVisibles = bitacorasGuardadas.filter(
                (b) => !formIng.nombre || b.ingeniero === formIng.nombre
              );
              if (bitacorasVisibles.length === 0) {
                return (
                  <Card className="p-8 text-center bg-muted/15 border-dashed">
                    <TypographyMuted className="text-xs">
                      No hay bitácoras semanales archivadas todavía para {formIng.nombre || 'este ingeniero'}.
                      Al generar o presionar "Archivar" se guardarán aquí para descargarlas cuando quieras.
                    </TypographyMuted>
                  </Card>
                );
              }
              return (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {bitacorasVisibles.map((b) => {
                    const perfilBitacora =
                      ingenieros.find((i) => i.nombre === b.ingeniero) || {
                        ...formIng,
                        nombre: b.ingeniero,
                      };
                    return (
                      <Card key={`${b.ingeniero}-${b.anio}-${b.semana}`} className="p-3 hover:border-primary/40 transition-colors">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <TypographySmall className="font-semibold">
                                Semana {b.semana} ({b.anio})
                              </TypographySmall>
                              <Badge variant="outline" className="text-[11px]">
                                {b.tipo === 'ambas'
                                  ? 'Anticipo + Comprobación'
                                  : b.tipo.toUpperCase()}
                              </Badge>
                              <span className="text-xs text-muted-foreground truncate">
                                {b.ingeniero.split(' ')[0]}
                              </span>
                            </div>
                            <TypographyMuted className="text-[11px] mt-0.5">
                              {b.total_km} km recorridos · {pesos(b.total_importe || 0)} · Odómetro ini: {Number(b.km_inicial || 0).toLocaleString()}
                            </TypographyMuted>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              size="xs"
                              onClick={() => {
                                handleDescargarExcel({
                                  modo: b.tipo || 'ambas',
                                  ingeniero: perfilBitacora,
                                  semana: b.semana,
                                  kmInicial: b.km_inicial,
                                  rendimiento: b.rendimiento,
                                  costoLitro: b.costo_litro,
                                  dispersion: b.dispersion,
                                  complementos: b.complementos,
                                  observacionesAnticipo: b.observaciones_anticipo,
                                  observacionesComprobacion: b.observaciones_comprobacion,
                                  diasAnticipo: b.dias_anticipo || [],
                                  diasComprobacion: b.dias_comprobacion || [],
                                  puntosNuevos: b.puntos_nuevos || [],
                                });
                              }}
                            >
                              <DownloadSimple weight="bold" />
                              Descargar .xlsx
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={async () => {
                                await api('DELETE', '/api/bitacoras', {
                                  ingeniero: b.ingeniero,
                                  semana: b.semana,
                                  anio: b.anio,
                                });
                                setBitacorasGuardadas((prev) =>
                                  prev.filter(
                                    (x) =>
                                      !(
                                        x.ingeniero === b.ingeniero &&
                                        x.semana === b.semana &&
                                        x.anio === b.anio
                                      )
                                  )
                                );
                                toast(`Bitácora Semana ${b.semana} eliminada`);
                              }}
                            >
                              <Trash className="text-muted-foreground hover:text-destructive" />
                            </Button>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              );
            })()}
          </TabsContent>
        </Tabs>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          {modalTab === 'generador' && (
            <Button
              size="lg"
              className={cn(
                'text-white',
                puedeExportar
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-muted-foreground/50 cursor-not-allowed opacity-75'
              )}
              onClick={() => {
                if (!perfilCompleto) {
                  toast('Debes completar tu ficha vehicular antes de descargar la bitácora', 'err');
                  onOpenProfile?.();
                  return;
                }
                handleDescargarExcel();
              }}
              disabled={descargando || !puedeExportar}
            >
              <FileXls weight="duotone" className="h-4 w-4" />
              <span>
                {!perfilCompleto
                  ? 'Configura tu ficha vehicular para descargar'
                  : descargando
                  ? 'Generando archivo Excel…'
                  : !hojasListasParaExportar
                  ? hojaFaltante === 'ambas'
                    ? 'Agrega rutas en Comprobación y Anticipo'
                    : hojaFaltante === 'comprobacion'
                    ? `Falta Comprobación S${semana}`
                    : `Falta Anticipo S${semanaAnticipo}`
                  : 'Descargar Excel (Comprobación + Anticipo)'}
              </span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

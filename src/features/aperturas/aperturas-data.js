/**
 * @fileoverview Catálogo de fases, tareas y matriz de periféricos para el Módulo de Aperturas.
 * Conserva exactamente los IDs y claves de estado compatibles con `neto_apertura.checklists`
 * en Supabase y los bots de Telegram/Slack.
 */

export const APERTURA_PHASES = [
  {
    id: 'rack',
    short: 'Rack',
    title: '1 · Rack de Comunicaciones y Red',
    items: [
      { id: 'r1', label: 'Instalación de Fortinet y Switch en rack de comunicaciones', rep: 'Acomodo e instalación de equipos en rack de comunicaciones' },
      { id: 'r2', label: 'Peinado y encinchado del rack de comunicaciones', rep: 'Peinado y encinchado de cableado en rack' },
      { id: 'r3', label: 'Configuración de Fortinet', rep: 'Configuración de Fortinet' },
      { id: 'r4', label: 'Conexión con proveedor de internet o módem provisional', rep: 'Enlace con proveedor de internet' },
      { id: 'r5', label: 'Instalación de No-Break en rack de comunicaciones', rep: 'Instalación de No-Break en rack' },
    ],
  },
  {
    id: 'ger',
    short: 'Gerente',
    title: '2 · WS_GERENTE (Caja Gerente)',
    items: [
      { id: 'g1', label: 'Instalación de caja gerente y No-Break', rep: 'Instalación de caja gerente con No-Break' },
      { id: 'g2', label: 'Peinado de cables en caja gerente', rep: 'Peinado y acomodo de cables en caja gerente' },
      { id: 'g3', label: 'Carga de imagen del SO', rep: null },
      { id: 'g4', label: 'Configuración de impresora y cajón de dinero', rep: 'Prueba de impresión y apertura de gaveta en Gerente' },
      { id: 'g5', label: 'Instalación de antivirus', rep: 'Instalación de antivirus en WS_GERENTE' },
      { id: 'g6', label: 'Script: Correr para eliminar usuario cambios', rep: null, isScript: true },
      { id: 'g7', label: 'Script: Crear usuario cambios', rep: null, isScript: true },
      { id: 'g8', label: 'Script: Desbloquear usuario cambios', rep: null, isScript: true },
      { id: 'g9', label: 'Solicitar activación de tienda', rep: 'Activación de tienda solicitada' },
      { id: 'g10', label: 'Instalar Hydra y bajar cambios en Hydra', rep: 'Cambios Hydra aplicados en Gerente' },
      { id: 'g11', label: 'Validar acceso a Slack', rep: 'Slack validado en Gerente' },
      { id: 'g12', label: 'Imprimir manual de escáner para configuración', rep: null },
      { id: 'g13', label: 'Asignar dirección IP y DNS', rep: 'IP y DNS configurados en Gerente' },
      { id: 'g14', label: 'Cambiar fecha y hora por internet', rep: 'Fecha y hora sincronizadas por internet' },
      { id: 'g15', label: 'Desactivar ahorro de energía controladora USB 3.0', rep: null },
      { id: 'g16', label: 'Script: Correr para activación de terminales PAX', rep: 'Activación de terminales PAX', isScript: true },
      { id: 'g17', label: 'Script: Correr previo al instalador de POS', rep: null, isScript: true },
      { id: 'g18', label: 'Correr instalador de POS y config. de tienda (Coord. Sistemas)', rep: 'Instalación y config. de POS tienda apertura', isSpecial: true },
      { id: 'g19', label: 'Script: Correr para después del instalador', rep: null, isScript: true },
      { id: 'g20', label: 'Verificar funcionalidad de POS con Calidad Operativa', rep: 'Funcionalidad de POS validada con Calidad Operativa', isSpecial: true },
      { id: 'g21', label: 'Si faltan recargas: bajar cambios desde 1060', rep: null },
      { id: 'g22', label: 'Script: Correr para finalizar instalación', rep: null, isScript: true },
    ],
  },
  {
    id: 'c1',
    short: 'Caja 1',
    title: '3 · WS_CAJA01 (Caja 1)',
    items: [
      { id: 'c1_1', label: 'Instalación de caja 1 y No-Break', rep: 'Instalación de caja 1 con No-Break' },
      { id: 'c1_2', label: 'Instalación de base y orificio para terminal PAX', rep: 'Base y orificio para terminal PAX en Caja 1' },
      { id: 'c1_3', label: 'Peinado de cables en caja 1', rep: 'Peinado de cables en Caja 1' },
      { id: 'c1_4', label: 'Configuración de escáner (hoja impresa en Gerente)', rep: 'Escáner configurado con plantilla en Caja 1' },
      { id: 'c1_5', label: 'Carga de imagen del SO', rep: null },
      { id: 'c1_6', label: 'Configuración de impresora y cajón de dinero', rep: 'Prueba de impresión y cajón en Caja 1' },
      { id: 'c1_7', label: 'Instalación de antivirus', rep: 'Antivirus instalado en Caja 1' },
      { id: 'c1_8', label: 'Instalar Hydra y bajar cambios en Hydra', rep: 'Cambios Hydra aplicados en Caja 1' },
      { id: 'c1_9', label: 'Validar acceso a Slack', rep: 'Slack validado en Caja 1' },
      { id: 'c1_10', label: 'Asignar dirección IP y DNS', rep: 'IP y DNS configurados en Caja 1' },
      { id: 'c1_11', label: 'Cambiar fecha y hora por internet', rep: null },
      { id: 'c1_12', label: 'Desactivar ahorro de energía controladora USB 3.0', rep: null },
      { id: 'c1_13', label: 'Configuración de terminal PAX config', rep: null },
      { id: 'c1_14', label: 'Correr componente transaccional', rep: null },
      { id: 'c1_15', label: 'Reiniciar servicio PAX', rep: null },
      { id: 'c1_16', label: 'Paydroid Software Refresh y cargar APK más reciente (Hydra)', rep: 'APK PAX actualizada vía Paydroid en Caja 1' },
      { id: 'c1_17', label: 'Correr instalador de POS', rep: 'POS instalado en Caja 1', isSpecial: true },
      { id: 'c1_18', label: 'Verificar funcionalidad de POS con Calidad Operativa', rep: 'POS Caja 1 validado con Calidad Operativa', isSpecial: true },
      { id: 'c1_19', label: 'Script: Correr para finalizar instalación', rep: null, isScript: true },
    ],
  },
  {
    id: 'c2',
    short: 'Caja 2',
    title: '4 · WS_CAJA02 (Caja 2)',
    note: 'Por diseño arquitectónico y eléctrico, esta caja NO lleva No-Break.',
    items: [
      { id: 'c2_1', label: 'Instalación de caja 2 (sin no-break por diseño)', rep: 'Instalación de caja 2' },
      { id: 'c2_2', label: 'Instalación de base y orificio para terminal PAX', rep: 'Base y orificio para terminal PAX en Caja 2' },
      { id: 'c2_3', label: 'Peinado de cables en caja 2', rep: 'Peinado de cables en Caja 2' },
      { id: 'c2_4', label: 'Configuración de escáner (hoja impresa en Gerente)', rep: 'Escáner configurado con plantilla en Caja 2' },
      { id: 'c2_5', label: 'Carga de imagen del SO', rep: null },
      { id: 'c2_6', label: 'Configuración de impresora y cajón de dinero', rep: 'Prueba de impresión y cajón en Caja 2' },
      { id: 'c2_7', label: 'Instalación de antivirus', rep: 'Antivirus instalado en Caja 2' },
      { id: 'c2_8', label: 'Instalar Hydra y bajar cambios en Hydra', rep: 'Cambios Hydra aplicados en Caja 2' },
      { id: 'c2_9', label: 'Validar acceso a Slack', rep: 'Slack validado en Caja 2' },
      { id: 'c2_10', label: 'Asignar dirección IP y DNS', rep: 'IP y DNS configurados en Caja 2' },
      { id: 'c2_11', label: 'Cambiar fecha y hora por internet', rep: null },
      { id: 'c2_12', label: 'Desactivar ahorro de energía controladora USB 3.0', rep: null },
      { id: 'c2_13', label: 'Configuración de terminal PAX config', rep: null },
      { id: 'c2_14', label: 'Correr componente transaccional', rep: null },
      { id: 'c2_15', label: 'Reiniciar servicio PAX', rep: null },
      { id: 'c2_16', label: 'Paydroid Software Refresh y cargar APK más reciente (Hydra)', rep: 'APK PAX actualizada vía Paydroid en Caja 2' },
      { id: 'c2_17', label: 'Correr instalador de POS', rep: 'POS instalado en Caja 2', isSpecial: true },
      { id: 'c2_18', label: 'Verificar funcionalidad de POS con Calidad Operativa', rep: 'POS Caja 2 validado con Calidad Operativa', isSpecial: true },
      { id: 'c2_19', label: 'Script: Correr para finalizar instalación', rep: null, isScript: true },
    ],
  },
  {
    id: 'radio',
    short: 'Radio',
    title: '5 · Radio Neto',
    items: [
      { id: 'rad1', label: 'Colocación de bocinas de Radio Neto', rep: 'Bocinas de Radio Neto instaladas' },
      { id: 'rad2', label: 'Cableado de bocinas hasta amplificador en caja', rep: 'Cableado de audio a amplificador' },
      { id: 'rad3', label: 'Prueba de audio y validación de transmisión', rep: 'Prueba de audio Radio Neto validada' },
    ],
  },
  {
    id: 'cierre',
    short: 'Cierre',
    title: '6 · Cierre y Resguardo de Equipos',
    items: [
      { id: 'cie1', label: 'Cubrir equipos después de instalación y validación con Calidad Operativa', rep: 'Equipos cubiertos y protegidos tras validación' },
      { id: 'cie2', label: 'Apagar equipos y desconectar de la corriente eléctrica', rep: 'Equipos apagados y desconectados para entrega de obra' },
    ],
  },
];

export const APERTURA_STATIONS = [
  { id: 'GT', name: 'Gerente (WS_GERENTE)', short: 'Gerente' },
  { id: 'C01', name: 'Caja 1 (WS_CAJA01)', short: 'Caja 1' },
  { id: 'C02', name: 'Caja 2 (WS_CAJA02)', short: 'Caja 2' },
];

/** Claves preservadas para 100% compatibilidad con Supabase & Bots */
export const APERTURA_PERIPHERALS = [
  { key: '🔌 No-break', label: 'No-Break (UPS)' },
  { key: '💵 Gaveta de dinero', label: 'Gaveta de dinero' },
  { key: '💳 Pinpad PAX', label: 'Pinpad PAX' },
  { key: '🖨️ Impresora térmica', label: 'Impresora térmica' },
  { key: '⌨️ Teclado y mouse', label: 'Teclado y mouse' },
  { key: '👆 Lector de huella', label: 'Lector de huella' },
  { key: '🖥️ Monitor', label: 'Monitor' },
  { key: '🖲️ Escáner', label: 'Escáner de códigos' },
];

export const PERIPH_STATES = ['Ok', 'NA', 'Falla', 'Sin'];
export const PERIPH_STATE_LABELS = { Ok: 'Ok', NA: 'N/A', Falla: 'Falla', Sin: 'Sin Eq.' };

export function createFreshAperturaState(ingenieroNombre = '', region = 'CHIAPAS') {
  const periph = {};
  APERTURA_STATIONS.forEach((s) =>
    APERTURA_PERIPHERALS.forEach((p) => {
      periph[`${s.id}|${p.key}`] = 'Ok';
    })
  );
  periph['GT|💳 Pinpad PAX'] = 'NA';
  periph['C02|🔌 No-break'] = 'NA';

  const ahoraLocal = new Date();
  const fechaLocal = `${ahoraLocal.getFullYear()}-${String(ahoraLocal.getMonth() + 1).padStart(2, '0')}-${String(ahoraLocal.getDate()).padStart(2, '0')}`;

  return {
    f: {
      fecha: fechaLocal,
      eco: '',
      ceco: '',
      tienda: '',
      estado: 'Chiapas',
      sian: '',
      region: region || 'CHIAPAS',
      coords: '',
      isp: 'Telmex',
      svc: 'Fibra Óptica',
      speed: '',
      fortinet: '40F',
      imagen: '1063',
      hydra: '1107',
      ing: ingenieroNombre || '',
      co: '',
      rack: 'Ok',
    },
    checks: {},
    periph,
    notas: '',
  };
}

export function generateSessionCode() {
  return 'NETO-' + Math.random().toString(36).substring(2, 8).toUpperCase() + '-APERTURA';
}

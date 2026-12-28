/**
 * Rutas de la aplicación. Cada vista tiene una URL para enlaces compartibles y botón atrás.
 */

export type ViewType =
  | 'dashboard'
  | 'transactions'
  | 'cashflow'
  | 'pnl'
  | 'mgrPnl'
  | 'config'
  | 'reports'
  | 'analytics'
  | 'audit'
  | 'providers'
  | 'accounting'
  | 'requests'
  | 'users'
  | 'menuConfig'
  | 'menuAssignment'
  | 'pettycash'
  | 'costCenters'
  | 'treasury'
  | 'fees'
  | 'alerts'
  | 'products'
  | 'fleet'
  | 'inventory'
  | 'asistencia'
  | 'turnos'
  | 'accidentes'
  | 'uniformes'
  | 'marketingEventos'
  | 'cashback'
  | 'descuentosClinica'
  | 'postgrados'
  | 'extornos'
  | 'prestamos'
  | 'nominaDescuentos'
  | 'bancoFirmas'
  | 'telefonos'
  | 'rrhh'
  | 'rrhhAreas'
  | 'rrhhPuestos'
  | 'rrhhTurnosCatalog'
  | 'descansosCitas'
  | 'reconciliation'
  | 'profile';

/** Path por defecto (raíz) */
export const DEFAULT_VIEW: ViewType = 'dashboard';

/** Hostinger y Vite sirven la app bajo `/grooflow`. En Vercel la URL pública es `/`. */
export const HOSTINGER_BASENAME = '/grooflow';

export function getRouterBasename(pathname?: string): string {
  const path =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : HOSTINGER_BASENAME);
  if (path === HOSTINGER_BASENAME || path.startsWith(`${HOSTINGER_BASENAME}/`)) {
    return HOSTINGER_BASENAME;
  }
  return '/';
}

/** Mapa vista → path (una sola ruta por vista) */
export const VIEW_TO_PATH: Record<ViewType, string> = {
  dashboard: '/',
  alerts: '/alertas',
  analytics: '/analitica',
  treasury: '/tesoreria',
  transactions: '/transacciones',
  cashflow: '/flujo-caja',
  pnl: '/estado-resultados',
  mgrPnl: '/pnl-gerencial',
  reports: '/reportes',
  pettycash: '/caja-chica',
  costCenters: '/centros-costos',
  fees: '/honorarios',
  providers: '/proveedores',
  accounting: '/contabilidad',
  products: '/productos',
  requests: '/solicitudes',
  audit: '/auditoria',
  users: '/usuarios',
  menuConfig: '/config/menu',
  menuAssignment: '/config/asignacion-menu',
  config: '/configuracion',
  fleet: '/flota-clinica',
  inventory: '/inventario-equipos',
  asistencia: '/asistencia',
  turnos: '/turnos',
  accidentes: '/accidentes-trabajo',
  uniformes: '/entrega-uniformes',
  marketingEventos: '/marketing-eventos',
  cashback: '/cashback',
  descuentosClinica: '/descuentos-clinica',
  postgrados: '/postgrados',
  extornos: '/extornos',
  prestamos: '/prestamos',
  nominaDescuentos: '/descuentos-nomina',
  bancoFirmas: '/banco-firmas',
  telefonos: '/directorio-telefonico',
  rrhh: '/recursos-humanos',
  rrhhAreas: '/catalogo/areas',
  rrhhPuestos: '/catalogo/puestos',
  rrhhTurnosCatalog: '/catalogo/turnos',
  descansosCitas: '/descansos-citas',
  reconciliation: '/conciliacion',
  profile: '/perfil',
};

/** Path → vista (para leer la URL) */
const PATH_TO_VIEW = Object.fromEntries(
  (Object.entries(VIEW_TO_PATH) as [ViewType, string][]).map(([v, p]) => [p, v])
) as Record<string, ViewType>;

/** Normaliza pathname relativo al basename (Hostinger `/grooflow` o Vercel `/`). */
export function normalizeAppPath(pathname: string): string {
  let normalized = pathname.replace(/\/$/, '') || '/';
  if (normalized === '/grooflow') normalized = '/';
  else if (normalized.startsWith('/grooflow/')) {
    normalized = normalized.slice('/grooflow'.length) || '/';
  }
  return normalized;
}

/**
 * Path → vista. Si la ruta no está en el catálogo, `null` (mostrar 404).
 * Ya no cae en Dashboard en silencio.
 */
export function pathToView(pathname: string): ViewType | null {
  return PATH_TO_VIEW[normalizeAppPath(pathname)] ?? null;
}

export function isKnownAppPath(pathname: string): boolean {
  return (
    pathToView(pathname) !== null ||
    parseEquipmentPublicCode(pathname) !== null ||
    parseRrhhPortalMode(pathname) !== null
  );
}

/** Portal público de descansos y citas (QR, sin login). */
export function parseRrhhPortalMode(pathname: string): 'solicitudes' | 'seguimiento' | null {
  const normalized = normalizeAppPath(pathname);
  if (normalized === '/portal/rrhh/solicitudes' || normalized === '/portal/rrhh') return 'solicitudes';
  if (normalized === '/portal/rrhh/seguimiento') return 'seguimiento';
  return null;
}

/** Código de equipo desde ruta pública `/e/{CODIGO}` (ficha QR sin login). */
export function parseEquipmentPublicCode(pathname: string): string | null {
  const normalized = normalizeAppPath(pathname);
  const match = normalized.match(/^\/e\/([^/]+)$/i);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim().toUpperCase() || null;
  } catch {
    return match[1].trim().toUpperCase() || null;
  }
}

export function viewToPath(view: ViewType): string {
  return VIEW_TO_PATH[view];
}

/**
 * Módulo RBAC requerido por vista (alineado con `NavButton` en App).
 * Evita abrir módulos por URL sin el permiso correspondiente.
 */
export const VIEW_REQUIRED_MODULE: Record<ViewType, string> = {
  dashboard: 'Dashboard',
  alerts: 'Alertas',
  analytics: 'Analítica',
  treasury: 'Tesorería',
  transactions: 'Transacciones',
  cashflow: 'Flujo de Caja',
  pnl: 'Resultado por Flujo',
  mgrPnl: 'P&L Gerencial',
  reports: 'Reportes',
  pettycash: 'Caja Chica',
  costCenters: 'Centros de Costos',
  fees: 'Honorarios',
  providers: 'Proveedores',
  accounting: 'Contabilidad',
  products: 'Productos',
  requests: 'Compras',
  audit: 'Auditoría',
  users: 'Usuarios',
  menuConfig: 'Admin Menú GrooFlow',
  menuAssignment: 'Asignación Menú GrooFlow',
  config: 'Configuración',
  fleet: 'Gestión Vehicular',
  inventory: 'Gestión de Inventario',
  asistencia: 'Asistencia',
  turnos: 'Turnos',
  accidentes: 'Accidentes de Trabajo',
  uniformes: 'Entrega de Uniformes',
  marketingEventos: 'Marketing Eventos',
  cashback: 'Cashback',
  descuentosClinica: 'Descuentos Clínica',
  postgrados: 'Postgrados',
  extornos: 'Extornos',
  prestamos: 'Préstamos',
  nominaDescuentos: 'Descuentos Nómina',
  bancoFirmas: 'Banco de Firmas',
  telefonos: 'Directorio Telefónico',
  rrhh: 'Recursos Humanos',
  rrhhAreas: 'Catálogo Áreas',
  rrhhPuestos: 'Catálogo Puestos',
  rrhhTurnosCatalog: 'Catálogo Turnos',
  descansosCitas: 'Descansos y Citas',
  reconciliation: 'Conciliación',
  profile: '',
};

/**
 * Orden de búsqueda al redirigir: vistas más "seguras" o centrales primero.
 */
export const VIEW_REDIRECT_PRIORITY: ViewType[] = [
  'dashboard',
  'profile',
  'alerts',
  'pettycash',
  'costCenters',
  'treasury',
  'transactions',
  'cashflow',
  'pnl',
  'mgrPnl',
  'reports',
  'fees',
  'providers',
  'accounting',
  'products',
  'requests',
  'audit',
  'analytics',
  'menuConfig',
  'menuAssignment',
  'config',
  'fleet',
  'inventory',
  'asistencia',
  'turnos',
  'accidentes',
  'uniformes',
  'marketingEventos',
  'cashback',
  'descuentosClinica',
  'postgrados',
  'extornos',
  'prestamos',
  'nominaDescuentos',
  'bancoFirmas',
  'telefonos',
  'rrhh',
  'rrhhAreas',
  'rrhhPuestos',
  'rrhhTurnosCatalog',
  'descansosCitas',
  'reconciliation',
];

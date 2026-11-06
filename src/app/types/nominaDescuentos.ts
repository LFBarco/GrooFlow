export type NominaEstado = 'borrador' | 'enviado' | 'aprobado' | 'en_planilla' | 'cerrado' | 'anulado';
export type CuotaEstado = 'pendiente' | 'descontada' | 'liquidada' | 'absorbida';

export type NominaCuota = {
  id: string;
  nro: number;
  periodo: string;
  monto: number;
  estado: CuotaEstado;
  marcadaAt?: string | null;
  marcadaPor?: string | null;
  nota?: string | null;
};

export type NominaLinea = {
  id: string;
  bukId: string;
  nombre: string;
  documento?: string | null;
  cargo?: string | null;
  sede?: string | null;
  montoTotal: number;
  nCuotas: number;
  inicioPeriodo?: string | null;
  estado: string;
  liquidacionFecha?: string | null;
  liquidacionNota?: string | null;
  cuotas: NominaCuota[];
};

export type NominaCaso = {
  id: string;
  codigo: string;
  estado: NominaEstado;
  origen: 'manual' | 'extorno';
  extornoId?: string | null;
  concepto: string;
  observaciones?: string | null;
  boletaRef?: string | null;
  /** Planilla de autorización de descuento firmada por el trabajador. */
  autorizacionFirmada?: boolean | null;
  sede?: string | null;
  firmaAutorizada: boolean;
  firmaPor?: string | null;
  createdByNombre?: string | null;
  createdAt: string;
  updatedAt: string;
  lineas: NominaLinea[];
};

export type NominaStats = {
  periodo: string;
  estePeriodo: number;
  descontadoMes: number;
  pendiente: number;
  vencidas: number;
  vencidasCount: number;
  casosActivos: number;
  colaboradores: number;
  porSede: { sede: string; pendiente: number; descontado: number }[];
  porConcepto: { concepto: string; monto: number; pendiente: number }[];
};

export type NominaCapabilities = {
  canView: boolean;
  canCreate: boolean;
  canApprove: boolean;
  canOperate: boolean;
  canEdit?: boolean;
  canDelete: boolean;
  conceptos: string[];
};

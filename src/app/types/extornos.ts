export type ExtornoEstado =
  | 'borrador'
  | 'enviado'
  | 'observado'
  | 'aprobado'
  | 'rechazado'
  | 'pagado'
  | 'anulado';

export type ExtornoMetodoPago = 'transferencia' | 'visa' | 'efectivo' | 'otro';

export type ExtornoFieldType = 'text' | 'email' | 'date' | 'money' | 'textarea' | 'select' | 'sede';

export type ExtornoFieldSection = 'admin' | 'auditoria' | 'finanzas';

export interface ExtornoTemplateField {
  key: string;
  label: string;
  type: ExtornoFieldType;
  section: ExtornoFieldSection;
  required: boolean;
  enabled: boolean;
  orden: number;
  options?: string[] | null;
  custom?: boolean;
  placeholder?: string | null;
}

export interface ExtornoTemplate {
  id?: string;
  nombre?: string;
  version: number;
  title: string;
  fields: ExtornoTemplateField[];
  esDefault?: boolean;
  descripcion?: string | null;
}

export interface ExtornoPlantilla {
  id: string;
  nombre: string;
  titulo: string;
  descripcion: string | null;
  activo: boolean;
  esDefault: boolean;
  version: number;
  fields: ExtornoTemplateField[];
  camposActivos: number;
  updatedAt: string;
  createdAt: string;
}

export interface ExtornoAdjuntoMeta {
  id: string;
  tipo: string;
  nombre: string;
  mime: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ExtornoHistorialItem {
  id: string;
  fromEstado: string | null;
  toEstado: string;
  accion: string;
  nota: string | null;
  userNombre: string | null;
  createdAt: string;
}

export interface ExtornoSolicitud {
  id: string;
  codigo: string;
  estado: ExtornoEstado;
  plantillaVersion: number;
  plantillaId?: string | null;
  camposExtra?: Record<string, string>;
  sede: string;
  fechaSolicitud: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteCorreo: string | null;
  mascotaNombre: string;
  parentesco: string | null;
  boleta: string;
  monto: number;
  motivo: string;
  cuentaBancaria: string | null;
  entidadBancaria: string | null;
  metodoPagoSolicitado: ExtornoMetodoPago | string | null;
  adminSolicitaNombre: string;
  fechaRecepcion: string | null;
  validacionNota: string | null;
  auditorNombre: string | null;
  fechaProceso: string | null;
  metodoPagoReal: ExtornoMetodoPago | string | null;
  autorizadoPor: string | null;
  referenciaPago: string | null;
  notaObservacion: string | null;
  notaRechazo: string | null;
  tieneFirmaAuditor: boolean;
  firmaAuditorAt: string | null;
  firmaAuditorByNombre: string | null;
  firmaAuditorCargo?: string | null;
  firmaAuditorDataUrl?: string;
  firmaModo?: string | null;
  firmaElectronica?: {
    nombre: string;
    documento: string;
    email: string;
    fecha: string;
    ip: string;
    token: string;
  } | null;
  revisadoByNombre: string | null;
  revisadoAt: string | null;
  pagadoByNombre: string | null;
  pagadoAt: string | null;
  createdByNombre: string | null;
  createdAt: string;
  updatedAt: string;
  adjuntos: ExtornoAdjuntoMeta[];
  historial?: ExtornoHistorialItem[];
}

export interface ExtornoStats {
  total: number;
  borradores: number;
  enviados: number;
  observados: number;
  aprobados: number;
  rechazados: number;
  pagados: number;
  anulados: number;
  montoPagado: number;
  montoPendiente: number;
  montoTotal: number;
  porSede: Array<{ sede: string; total: number; pagados: number; montoPagado: number }>;
}

export interface ExtornoCapabilities {
  canVer: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canReview: boolean;
  canPay: boolean;
  canConfigure: boolean;
  canExport: boolean;
}

export type ExtornoDraft = {
  sede: string;
  fechaSolicitud: string;
  clienteNombre: string;
  clienteDocumento: string;
  clienteCorreo: string;
  mascotaNombre: string;
  parentesco: string;
  boleta: string;
  monto: string;
  motivo: string;
  cuentaBancaria: string;
  entidadBancaria: string;
  metodoPagoSolicitado: string;
  adminSolicitaNombre: string;
  boletaAdjunto?: string;
  boletaAdjuntoNombre?: string;
};

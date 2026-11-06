export type CashbackCalcMode = 'pct_igv' | 'pct_total' | 'flat';

export type CashbackPayoutTreatment = 'reembolso' | 'remuneracion';

export type CashbackInvoiceState = 'en_revision' | 'observada' | 'aprobada' | 'rechazada' | 'liquidada';

export type CashbackCategory = {
  id: string;
  label: string;
  enabled: boolean;
};

export type CashbackSettings = {
  companyRucs: string[];
  calcMode: CashbackCalcMode;
  pctIgv: number;
  pctTotal: number;
  flatAmount: number;
  capAtIgv: boolean;
  releaseThreshold: number;
  maxDaysOld: number;
  payoutTreatment: CashbackPayoutTreatment;
  essaludRate: number;
  categories: CashbackCategory[];
  excludedNote: string;
  updatedAt?: string | null;
};

/** Desglose opcional alineado al resumen SUNAT (montos en soles). */
export type CashbackSunatExtras = {
  descuentoGlobal: number;
  ventaGratuita: number;
  ventaExportacion: number;
  otrosTributos: number;
  isc: number;
  icbper: number;
};

export type CashbackInvoice = {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  colaboradorBukId: number | null;
  colaboradorDoc: string | null;
  sede: string | null;
  emisorRuc: string;
  emisorNombre: string | null;
  emisorEstado: string | null;
  emisorCondicion: string | null;
  tipoDoc: string;
  serie: string;
  numero: string;
  fechaEmision: string;
  periodo: string;
  base: number;
  igv: number;
  /** Operaciones exoneradas (no generan IGV ni cashback). */
  exonerado: number;
  /** Operaciones inafectas (no generan IGV ni cashback). */
  inafecto: number;
  /** Sumatoria otros cargos (SUNAT); no es op. exonerada. */
  otrosCargos: number;
  /** Conceptos SUNAT opcionales (descuentos, ISC, ICBPER, etc.). */
  sunatExtras: CashbackSunatExtras;
  total: number;
  compradorRuc: string | null;
  categoria: string;
  motivo: string;
  centroCosto: string | null;
  /** Cuenta de gasto (del proveedor, corregible por Contabilidad al aprobar). */
  cuentaContable: string | null;
  alertas: string[];
  estado: CashbackInvoiceState;
  cashbackMonto: number | null;
  revisorNombre: string | null;
  revisadoAt: string | null;
  notaRevision: string | null;
  liquidacionId: string | null;
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CashbackBalance = {
  acumulado: number;
  umbral: number;
  faltante: number;
  liberable: boolean;
  enRevision: number;
  observadas: number;
  aprobadas: number;
  rechazadas: number;
  /** Montos ya pagados (lote marcado como pagado). */
  liquidado: number;
  recibido?: number;
  /** Incluido en un lote aún no pagado. */
  enLiquidacion?: number;
};

export type CashbackColaboradorLink = {
  linked: boolean;
  bukId: number | null;
  nombre: string | null;
  documento: string | null;
  sede: string | null;
  area: string | null;
};

export type CashbackCapabilities = {
  submit: boolean;
  review: boolean;
  export: boolean;
  configure: boolean;
};

export type CashbackMeResponse = {
  invoices: CashbackInvoice[];
  balance: CashbackBalance;
  colaborador: CashbackColaboradorLink;
  settings: CashbackSettings;
  capabilities: CashbackCapabilities;
};

export type CashbackInvoiceDraft = {
  emisorRuc: string;
  emisorNombre: string;
  emisorEstado: string;
  emisorCondicion: string;
  tipoDoc: string;
  serie: string;
  numero: string;
  fechaEmision: string;
  base: string;
  igv: string;
  exonerado: string;
  inafecto: string;
  otrosCargos: string;
  descuentoGlobal: string;
  ventaGratuita: string;
  ventaExportacion: string;
  otrosTributos: string;
  isc: string;
  icbper: string;
  total: string;
  compradorRuc: string;
  categoria: string;
  motivo: string;
  centroCosto: string;
  declaraSinExcluidos: boolean;
  qrRaw: string;
  photo: string;
};

export type CashbackUserBalanceRow = {
  usuarioId: string;
  usuarioNombre: string;
  colaboradorDoc: string | null;
  sede: string | null;
  vinculado: boolean;
  acumulado: number;
  igvAcumulado: number;
  aprobadas: number;
  pendientes: number;
  liquidado: number;
  enLiquidacion?: number;
  faltante: number;
  liberable: boolean;
};

export type CashbackLiquidationLine = {
  usuarioId: string;
  usuarioNombre: string;
  colaboradorDoc: string | null;
  sede: string | null;
  facturaIds: number[];
  facturas: number;
  igv: number;
  total: number;
  monto: number;
  essalud: number;
};

export type CashbackLiquidation = {
  id: string;
  periodo: string;
  estado: 'generada' | 'pagada';
  tratamiento: CashbackPayoutTreatment;
  colaboradores: number;
  facturas: number;
  igvTotal: number;
  montoTotal: number;
  essaludTotal: number;
  creadoPorNombre: string | null;
  pagadoAt: string | null;
  nota: string | null;
  createdAt: string;
  lineas?: CashbackLiquidationLine[];
};

export type CashbackAggRow = {
  facturas: number;
  base: number;
  igv: number;
  total: number;
  cashback: number;
  colaboradores?: number;
};

export type CashbackReport = {
  byEstado: Array<CashbackAggRow & { estado: CashbackInvoiceState }>;
  monthly: Array<CashbackAggRow & { periodo: string }>;
  byCategoria: Array<CashbackAggRow & { categoria: string }>;
  bySede: Array<CashbackAggRow & { sede: string }>;
  topEmisores: Array<CashbackAggRow & { ruc: string; nombre: string | null }>;
  topColaboradores: Array<CashbackAggRow & { usuarioId: string; nombre: string }>;
  settings: CashbackSettings;
};

export type CashbackReviewAction = 'approve' | 'observe' | 'reject' | 'reopen' | 'correct';

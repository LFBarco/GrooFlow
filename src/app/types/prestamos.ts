export type PrestamoEstado = 'ACTIVO' | 'CANCELADO' | 'LIQUIDADO' | 'VENCIDO';
export type PrestamoTipo = 'TERCEROS' | 'SOCIO';
export type PrestamoMoneda = 'SOLES' | 'DOLARES';
/** auto = % sobre saldo; manual = monto fijo; none = sin seguro */
export type PrestamoSeguroModo = 'auto' | 'manual' | 'none';
/** fijo = mismo día del mes (BCP); habil = traslada a día hábil (BBVA) */
export type PrestamoReglaVencimiento = 'fijo' | 'habil';
/** parcial = solo interés+seguro; total = capitaliza en saldo */
export type PrestamoGraciaTipo = 'parcial' | 'total';
/** incluido = dentro de cuota constante; adicional = se suma encima */
export type PrestamoSeguroModalidad = 'incluido' | 'adicional';

export type PrestamoCuota = {
  id: string;
  prestamoId: string;
  nroCuota: number;
  fechaVencimiento: string;
  mesVencimiento: string;
  anio: number;
  /** Saldo de capital tras amortizar esta cuota (estilo cronograma banco). */
  saldoCapital: number;
  amortizacion: number;
  interes: number;
  seguroDesgravamen: number;
  cuota: number;
  /**
   * Fila histórica bloqueada (reprogramación / gracia irregular).
   * “Recalcular cuota constante” no la sobrescribe.
   */
  locked?: boolean;
  pagado: boolean;
  pagadoAt?: string | null;
  pagadoByNombre?: string | null;
  /** Iniciales de quien marcó el pago (ej. JP). */
  pagadoByIniciales?: string | null;
  nota?: string | null;
  enGracia?: boolean;
  /** Campos enriquecidos en vista cronograma */
  nroCredito?: number;
  estado?: PrestamoEstado | string;
  motivo?: string;
  nombre?: string;
  tipo?: PrestamoTipo | string;
  plazo?: string;
  plazoMeses?: number;
  /** Tasa ANUAL (%) */
  tasaAnual?: number;
  /** Aprox. anual/12 (solo display) */
  tasaMensual?: number;
  monto?: number;
  moneda?: PrestamoMoneda | string;
  fechaInicio?: string | null;
  pagadoLabel?: 'PAGADO' | 'PENDIENTE' | string;
};

export type PrestamoCronogramaPdfMeta = {
  nombre?: string | null;
  mime?: string | null;
  size?: number | null;
  hash?: string | null;
  uploadedAt?: string | null;
};

export type PrestamoCronogramaPdf = PrestamoCronogramaPdfMeta & {
  dataUrl: string;
  updatedAt?: string | null;
};

export type Prestamo = {
  id: string;
  nroCredito: number;
  estado: PrestamoEstado | string;
  motivo: string;
  nombre: string;
  tipo: PrestamoTipo | string;
  plazoMeses: number;
  plazo: string;
  /** Tasa ANUAL (%). Columna DB histórica: tasa_mensual. */
  tasaAnual: number;
  /** Display opcional ≈ tasaAnual/12 */
  tasaMensual?: number;
  monto: number;
  moneda: PrestamoMoneda | string;
  fechaInicio?: string | null;
  fechaDesembolso?: string | null;
  /**
   * Saldo al inicio del cronograma vigente (corte/reprogramación).
   * Si es null, se usa `monto` (desembolso).
   */
  saldoInicialCorte?: number | null;
  /** Último vencimiento previo al tramo visible (inicio de cómputo de días). */
  fechaUltimoVencimientoPrevio?: string | null;
  /**
   * Fecha de la cuota donde inicia el corte/reprogramación parcial (ej. 2024-06-07 = cuota 4/36).
   * Cuotas anteriores mantienen cálculo original; desde aquí se recalcula con `saldoInicialCorte`.
   */
  fechaCuotaCorte?: string | null;
  /**
   * Días comerciales opcionales para el interés de la 1.ª cuota del corte (ej. 30 cuando el banco
   * cobra 31 días de seguro pero 30 días de interés en la cuota de corte).
   */
  diasInteresCorte?: number | null;
  periodoGraciaMeses?: number;
  graciaTipo?: PrestamoGraciaTipo | string;
  reglaVencimiento?: PrestamoReglaVencimiento | string;
  tasaSeguroMensual?: number;
  seguroModo?: PrestamoSeguroModo | string;
  seguroModalidad?: PrestamoSeguroModalidad | string;
  seguroFijo?: number;
  seguroMensual?: number;
  hasCronogramaPdf?: boolean;
  cronogramaPdf?: PrestamoCronogramaPdfMeta | null;
  notas?: string | null;
  /** Si true, las cuotas se proyectan como egresos en el flujo de caja. */
  cashFlowSync?: boolean;
  cashFlowCategory?: string | null;
  cashFlowSubcategory?: string | null;
  cashFlowConcept?: string | null;
  createdByNombre?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  cuotas: PrestamoCuota[];
  cuotasPagadas: number;
  cuotasPendientes: number;
  saldoCapital: number;
  totalCuotas: number;
  totalInteres: number;
  totalAmortizacion: number;
  proximoVencimiento?: string | null;
  proximaCuotaNro?: number | null;
  proximaCuotaMonto?: number | null;
};

/** Convención / motor de cálculo del cronograma. */
export type PrestamoTasaConvencion = 'sbs' | 'tea_compuesta' | 'nominal_12';

export type PrestamoCuotaDraft = {
  nroCuota: number;
  fechaVencimiento: string;
  saldoCapital: number;
  amortizacion: number;
  interes: number;
  seguroDesgravamen: number;
  cuota: number;
  dias?: number;
  mesVencimiento?: string;
  anio?: number;
  enGracia?: boolean;
  /** Bloqueo manual: conserva la fila al recalcular el tramo restante. */
  locked?: boolean;
};

export type PrestamoDraft = {
  nroCredito?: number;
  estado?: PrestamoEstado | string;
  motivo: string;
  nombre: string;
  tipo: PrestamoTipo | string;
  plazoMeses: number;
  /** Tasa ANUAL (%) */
  tasaAnual: number;
  /** @deprecated usar tasaAnual; se acepta en API por compat */
  tasaMensual?: number;
  /**
   * sbs = motor SBS Perú (días reales / TEA 360) — default.
   * tea_compuesta / nominal_12 = legado mensual fijo.
   */
  tasaConvencion?: PrestamoTasaConvencion | string;
  monto: number;
  moneda: PrestamoMoneda | string;
  fechaInicio?: string;
  fechaDesembolso?: string;
  /** Saldo del tramo vigente (opcional; default = monto). */
  saldoInicialCorte?: number | null;
  /** Fecha de cómputo de la 1.ª cuota del tramo de corte (opcional; default = fechaDesembolso). */
  fechaUltimoVencimientoPrevio?: string | null;
  /** Fecha de la cuota donde arranca el corte/reprogramación parcial (opcional). */
  fechaCuotaCorte?: string | null;
  /** Días opcionales para el interés de la cuota de corte (ej. 30 mes comercial; seguro mantiene días reales). */
  diasInteresCorte?: number | null;
  periodoGraciaMeses?: number;
  graciaTipo?: PrestamoGraciaTipo | string;
  reglaVencimiento?: PrestamoReglaVencimiento | string;
  tasaSeguroMensual?: number;
  seguroModo?: PrestamoSeguroModo | string;
  seguroModalidad?: PrestamoSeguroModalidad | string;
  /** Monto fijo de seguro cuando seguroModo=manual */
  seguroFijo?: number;
  /** Alias de seguroFijo */
  seguroMensual?: number;
  /** Si viene del banco/PDF o SBS, se guarda tal cual. */
  cuotas?: PrestamoCuotaDraft[];
  notas?: string;
  cashFlowSync?: boolean;
  cashFlowCategory?: string;
  cashFlowSubcategory?: string;
  cashFlowConcept?: string;
};

export type PrestamoCapabilities = {
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canConfigure: boolean;
  estados: string[];
  tipos: string[];
  monedas: string[];
};

export type PrestamoStats = {
  activos: number;
  total: number;
  saldoPorMoneda: Record<string, number>;
  cuotasMes: Record<string, { n: number; monto: number }>;
  cuotasVencidas: number;
  cuotasProximos7: number;
  porTipo: Array<{ tipo: string; n: number }>;
  periodo: string;
};

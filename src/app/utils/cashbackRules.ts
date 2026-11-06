import type {
  CashbackInvoiceDraft,
  CashbackInvoiceState,
  CashbackSettings,
} from '../types/cashback';
import type { ParsedSunatQr } from './sunatQr';

export { parseSunatQr, type ParsedSunatQr } from './sunatQr';

export const IGV_RATE = 0.18;
/** Tasa reducida (p. ej. hospedaje / algunos servicios). */
export const IGV_RATE_10_5 = 0.105;
/** IGV contenido en un total con IGV incluido (18/118). */
export const IGV_SHARE_OF_TOTAL = IGV_RATE / (1 + IGV_RATE);
/** IGV contenido en un total con IGV 10.5% incluido (10.5/110.5). */
export const IGV_SHARE_OF_TOTAL_10_5 = IGV_RATE_10_5 / (1 + IGV_RATE_10_5);

export const CASHBACK_STATE_LABEL: Record<CashbackInvoiceState, string> = {
  en_revision: 'En revisión',
  observada: 'Observada',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  liquidada: 'En liquidación',
};

export const CASHBACK_STATE_TONE: Record<CashbackInvoiceState, string> = {
  en_revision: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  observada: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  aprobada: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  rechazada: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  liquidada: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
};

export function defaultCashbackSettings(): CashbackSettings {
  return {
    companyRucs: [],
    calcMode: 'pct_igv',
    pctIgv: 50,
    pctTotal: 5,
    flatAmount: 3,
    capAtIgv: true,
    releaseThreshold: 50,
    maxDaysOld: 45,
    payoutTreatment: 'reembolso',
    essaludRate: 0,
    categories: [
      { id: 'alimentacion', label: 'Alimentación', enabled: true },
      { id: 'traslados', label: 'Traslados', enabled: true },
      { id: 'oficina', label: 'Artículos de oficina', enabled: true },
      { id: 'mantenimiento', label: 'Equipos de mantenimiento', enabled: true },
      { id: 'limpieza', label: 'Limpieza', enabled: true },
    ],
    excludedNote: 'No se aceptan facturas con bebidas alcohólicas ni bienes de uso personal.',
  };
}

export function emptyCashbackDraft(settings?: CashbackSettings | null): CashbackInvoiceDraft {
  return {
    emisorRuc: '',
    emisorNombre: '',
    emisorEstado: '',
    emisorCondicion: '',
    tipoDoc: '01',
    serie: '',
    numero: '',
    fechaEmision: '',
    base: '',
    igv: '',
    exonerado: '',
    inafecto: '',
    otrosCargos: '',
    descuentoGlobal: '',
    ventaGratuita: '',
    ventaExportacion: '',
    otrosTributos: '',
    isc: '',
    icbper: '',
    total: '',
    compradorRuc: settings?.companyRucs[0] ?? '',
    categoria: '',
    motivo: '',
    centroCosto: '',
    declaraSinExcluidos: false,
    qrRaw: '',
    photo: '',
  };
}

export type CashbackAmountParts = {
  base: number;
  igv: number;
  exonerado: number;
  inafecto: number;
  otrosCargos: number;
  descuentoGlobal: number;
  ventaGratuita: number;
  ventaExportacion: number;
  otrosTributos: number;
  isc: number;
  icbper: number;
  total: number;
};

function moneyOr0(value: string | number | null | undefined): number {
  const n = parseMoney(value);
  return n === null ? 0 : Math.max(0, n);
}

/** Partes numéricas del desglose SUNAT desde el borrador (o montos sueltos). */
export function parseCashbackAmountParts(
  src: Partial<
    Pick<
      CashbackInvoiceDraft,
      | 'base'
      | 'igv'
      | 'exonerado'
      | 'inafecto'
      | 'otrosCargos'
      | 'descuentoGlobal'
      | 'ventaGratuita'
      | 'ventaExportacion'
      | 'otrosTributos'
      | 'isc'
      | 'icbper'
      | 'total'
    >
  >
): CashbackAmountParts {
  const total = moneyOr0(src.total);
  const igv = moneyOr0(src.igv);
  const exonerado = moneyOr0(src.exonerado);
  const inafecto = moneyOr0(src.inafecto);
  const otrosCargos = moneyOr0(src.otrosCargos);
  const descuentoGlobal = moneyOr0(src.descuentoGlobal);
  const ventaGratuita = moneyOr0(src.ventaGratuita);
  const ventaExportacion = moneyOr0(src.ventaExportacion);
  const otrosTributos = moneyOr0(src.otrosTributos);
  const isc = moneyOr0(src.isc);
  const icbper = moneyOr0(src.icbper);
  const parsedBase = parseMoney(src.base);
  const additives =
    exonerado + inafecto + otrosCargos + ventaGratuita + ventaExportacion + otrosTributos + isc + icbper;
  const base =
    parsedBase !== null && parsedBase >= 0
      ? parsedBase
      : round2(Math.max(0, total - igv - additives + descuentoGlobal));
  return {
    base,
    igv,
    exonerado,
    inafecto,
    otrosCargos,
    descuentoGlobal,
    ventaGratuita,
    ventaExportacion,
    otrosTributos,
    isc,
    icbper,
    total,
  };
}

/** Sumatoria SUNAT (sin el importe total): gravado + no gravados + tributos + cargos − descuentos. */
export function sumCashbackSunatParts(p: CashbackAmountParts): number {
  return round2(
    p.base +
      p.igv +
      p.exonerado +
      p.inafecto +
      p.otrosCargos +
      p.ventaGratuita +
      p.ventaExportacion +
      p.otrosTributos +
      p.isc +
      p.icbper -
      p.descuentoGlobal
  );
}

/** ¿Hay conceptos opcionales distintos de 0? (abre el desplegable). */
export function cashbackHasOptionalSunatParts(p: CashbackAmountParts): boolean {
  return (
    p.exonerado > 0 ||
    p.inafecto > 0 ||
    p.otrosCargos > 0 ||
    p.descuentoGlobal > 0 ||
    p.ventaGratuita > 0 ||
    p.ventaExportacion > 0 ||
    p.otrosTributos > 0 ||
    p.isc > 0 ||
    p.icbper > 0
  );
}

/** IGV ≈ 18% o 10.5% de la base (tolerancia en soles, no solo ratio). */
export function cashbackIgvRateLooksOk(base: number, igv: number): boolean {
  if (base <= 0 || igv <= 0) return false;
  const near = (rate: number) => Math.abs(igv - round2(base * rate)) <= 0.06;
  return near(0.18) || near(0.105);
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parseMoney(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : null;
  const cleaned = value.replace(/S\/|\s/gi, '').replace(/,/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? round2(n) : null;
}

export function formatPen(n: number | null | undefined): string {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return `S/ ${v.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Monto de cashback para una factura según la regla vigente (mismo cálculo que el backend). */
export function computeCashback(
  settings: Pick<CashbackSettings, 'calcMode' | 'pctIgv' | 'pctTotal' | 'flatAmount' | 'capAtIgv'>,
  igv: number,
  total: number
): number {
  let amount: number;
  if (settings.calcMode === 'pct_total') amount = (total * settings.pctTotal) / 100;
  else if (settings.calcMode === 'flat') amount = settings.flatAmount;
  else amount = (igv * settings.pctIgv) / 100;
  if (settings.capAtIgv) amount = Math.min(amount, igv);
  return Math.max(0, round2(amount));
}

/**
 * Monto a mostrar: persistido si ya hay cashback_monto; si no (en revisión/observada),
 * estima con la regla vigente para que un cambio de reglas se vea al instante.
 */
export function displayCashbackAmount(
  settings: Pick<CashbackSettings, 'calcMode' | 'pctIgv' | 'pctTotal' | 'flatAmount' | 'capAtIgv'>,
  inv: { cashbackMonto: number | null; igv: number; total: number; estado: string }
): { amount: number | null; estimated: boolean } {
  if (inv.cashbackMonto !== null && inv.cashbackMonto !== undefined) {
    return { amount: inv.cashbackMonto, estimated: false };
  }
  if (inv.estado === 'en_revision' || inv.estado === 'observada') {
    return { amount: computeCashback(settings, inv.igv, inv.total), estimated: true };
  }
  return { amount: null, estimated: false };
}

export function describeCashbackRule(settings: CashbackSettings): string {
  const cap = settings.capAtIgv ? ' (tope: el IGV de la factura)' : '';
  if (settings.calcMode === 'pct_total') return `${settings.pctTotal}% del total de cada factura${cap}`;
  if (settings.calcMode === 'flat') return `${formatPen(settings.flatAmount)} por factura aprobada${cap}`;
  return `${settings.pctIgv}% del IGV de cada factura${cap}`;
}

/** Advertencias de configuración: reglas que pagan más IGV del que se recupera. */
export function cashbackRuleWarnings(settings: CashbackSettings, avgTicket = 40): string[] {
  const warnings: string[] = [];
  const shareOfTotalPct = IGV_SHARE_OF_TOTAL * 100;
  if (settings.calcMode === 'pct_igv' && settings.pctIgv > 100 && !settings.capAtIgv) {
    warnings.push('Devolver más del 100% del IGV genera pérdida en cada factura.');
  }
  if (settings.calcMode === 'pct_total' && settings.pctTotal > shareOfTotalPct) {
    warnings.push(
      `Un ${settings.pctTotal}% del total supera el IGV contenido (${shareOfTotalPct.toFixed(2)}%): ` +
        (settings.capAtIgv ? 'el tope por IGV recortará el pago.' : 'la empresa pierde dinero por factura.')
    );
  }
  if (settings.calcMode === 'flat') {
    const avgIgv = avgTicket * IGV_SHARE_OF_TOTAL;
    if (settings.flatAmount > avgIgv) {
      warnings.push(
        `El monto fijo (${formatPen(settings.flatAmount)}) supera el IGV de un ticket promedio de ${formatPen(avgTicket)} ` +
          `(${formatPen(avgIgv)}).` +
          (settings.capAtIgv ? ' El tope por IGV limitará el pago en facturas pequeñas.' : '')
      );
    }
  }
  if (settings.companyRucs.length === 0) {
    warnings.push('Configura el RUC de la empresa para validar que las facturas estén a su nombre.');
  }
  return warnings;
}

export function applyQrToDraft(draft: CashbackInvoiceDraft, qr: ParsedSunatQr, raw: string): CashbackInvoiceDraft {
  const total = qr.total ?? parseMoney(draft.total);
  const igv = qr.igv ?? parseMoney(draft.igv);
  const base = total !== null && igv !== null ? round2(total - igv) : null;
  return {
    ...draft,
    emisorRuc: qr.emisorRuc,
    tipoDoc: qr.tipoDoc || '01',
    serie: qr.serie,
    numero: qr.numero,
    igv: igv !== null ? igv.toFixed(2) : draft.igv,
    total: total !== null ? total.toFixed(2) : draft.total,
    base: base !== null ? base.toFixed(2) : draft.base,
    fechaEmision: qr.fechaEmision || draft.fechaEmision,
    compradorRuc: qr.compradorDoc.length === 11 ? qr.compradorDoc : draft.compradorRuc,
    qrRaw: raw.slice(0, 500),
  };
}

export type CashbackDraftCheck = {
  errors: Partial<Record<keyof CashbackInvoiceDraft, string>>;
  warnings: string[];
};

function isoToday(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Validación previa en el navegador (el backend repite estas reglas). */
export function checkCashbackDraft(
  draft: CashbackInvoiceDraft,
  settings: CashbackSettings,
  now: Date = new Date()
): CashbackDraftCheck {
  const errors: CashbackDraftCheck['errors'] = {};
  const warnings: string[] = [];

  const ruc = draft.emisorRuc.replace(/\D/g, '');
  if (ruc.length !== 11 || !['10', '15', '17', '20'].includes(ruc.slice(0, 2))) {
    errors.emisorRuc = 'RUC del emisor inválido (11 dígitos).';
  }

  const serie = draft.serie.trim().toUpperCase();
  if (draft.tipoDoc === '03' || serie.startsWith('B')) {
    errors.serie = 'Es una boleta: no sirve. Pide factura con el RUC de la empresa.';
  } else if (draft.tipoDoc !== '01') {
    errors.serie = 'Solo se aceptan facturas.';
  } else if (!/^(F[A-Z0-9]{3}|E001|\d{4})$/.test(serie)) {
    errors.serie = 'Serie inválida (ej. F001).';
  }

  const numero = draft.numero.replace(/\D/g, '').replace(/^0+/, '');
  if (!numero || numero.length > 8) errors.numero = 'Número inválido.';

  const fecha = draft.fechaEmision;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    errors.fechaEmision = 'Indica la fecha de emisión.';
  } else {
    const today = isoToday(now);
    const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() - settings.maxDaysOld);
    if (fecha > today) errors.fechaEmision = 'La fecha no puede ser futura.';
    else if (fecha < isoToday(limit)) {
      errors.fechaEmision = `Supera los ${settings.maxDaysOld} días permitidos.`;
    }
  }

  for (const key of [
    'exonerado',
    'inafecto',
    'otrosCargos',
    'descuentoGlobal',
    'ventaGratuita',
    'ventaExportacion',
    'otrosTributos',
    'isc',
    'icbper',
  ] as const) {
    const raw = parseMoney(draft[key]);
    if (raw !== null && raw < 0) errors[key] = 'No puede ser negativo.';
  }
  const parts = parseCashbackAmountParts(draft);
  if (parts.total <= 0) errors.total = 'Ingresa el total.';
  if (parts.igv <= 0) errors.igv = 'La factura debe tener IGV (solo el IGV genera cashback).';
  if (parts.total > 0 && parts.igv > 0) {
    if (parts.igv >= parts.total) errors.igv = 'El IGV no puede ser mayor o igual al total.';
    else {
      if (!cashbackIgvRateLooksOk(parts.base, parts.igv)) {
        const ratePct = parts.base > 0 ? (parts.igv / parts.base) * 100 : 0;
        warnings.push(
          `El IGV no parece 18% ni 10.5% de la base (${ratePct.toFixed(1)}%). Revisa los montos.`
        );
      }
      const suma = sumCashbackSunatParts(parts);
      if (Math.abs(suma - parts.total) > 0.1) {
        errors.total = `La sumatoria SUNAT (${suma.toFixed(2)}) debe coincidir con el importe total (${parts.total.toFixed(2)}).`;
      }
    }
  }

  const buyer = draft.compradorRuc.replace(/\D/g, '');
  if (settings.companyRucs.length === 0) {
    errors.compradorRuc = 'Configura el RUC de la empresa en Cashback → Reglas antes de registrar facturas.';
  } else if (!settings.companyRucs.includes(buyer)) {
    errors.compradorRuc = `La factura debe estar a nombre de la empresa (RUC ${settings.companyRucs.join(' / ')}).`;
  }
  if (ruc.length === 11 && settings.companyRucs.includes(ruc)) {
    errors.emisorRuc = 'El RUC del emisor no puede ser el de la empresa (adquirente).';
  }

  if (!settings.categories.some((c) => c.enabled && c.id === draft.categoria)) {
    errors.categoria = 'Elige una categoría.';
  }
  if (draft.motivo.trim().length < 4) errors.motivo = 'Describe brevemente el consumo.';
  if (!draft.declaraSinExcluidos) errors.declaraSinExcluidos = 'Confirma la declaración.';
  if (!draft.photo) errors.photo = 'Adjunta la foto de la factura.';

  const estado = draft.emisorEstado.trim().toUpperCase();
  const condicion = draft.emisorCondicion.trim().toUpperCase();
  if (estado && estado !== 'ACTIVO') warnings.push(`El emisor figura ${estado} en SUNAT.`);
  if (condicion && condicion !== 'HABIDO') warnings.push(`El emisor figura ${condicion} en SUNAT.`);

  return { errors, warnings };
}

export type CashbackSimulationInput = {
  colaboradores: number;
  facturasPorColaboradorMes: number;
  ticketPromedio: number;
};

export type CashbackSimulationResult = {
  facturasMes: number;
  comprasMes: number;
  igvMes: number;
  cashbackMes: number;
  essaludMes: number;
  beneficioNetoMes: number;
  beneficioNetoAnual: number;
  cashbackPorColaboradorMes: number;
  mesesParaLiberar: number | null;
  /** Qué parte del IGV recuperado se queda la empresa. */
  retencionIgvPct: number;
};

/** Simula el efecto mensual: IGV que recupera la empresa vs. lo que paga en cashback. */
export function simulateCashback(
  settings: CashbackSettings,
  input: CashbackSimulationInput
): CashbackSimulationResult {
  const colaboradores = Math.max(0, input.colaboradores);
  const perUser = Math.max(0, input.facturasPorColaboradorMes);
  const ticket = Math.max(0, input.ticketPromedio);
  const igvPorFactura = round2(ticket * IGV_SHARE_OF_TOTAL);
  const cbPorFactura = computeCashback(settings, igvPorFactura, ticket);
  const facturasMes = colaboradores * perUser;
  const igvMes = round2(igvPorFactura * facturasMes);
  const cashbackMes = round2(cbPorFactura * facturasMes);
  // Producto: solo reembolso (EsSalud desactivado).
  const essaludMes = 0;
  const beneficioNetoMes = round2(igvMes - cashbackMes - essaludMes);
  const cashbackPorColaboradorMes = round2(cbPorFactura * perUser);
  return {
    facturasMes,
    comprasMes: round2(ticket * facturasMes),
    igvMes,
    cashbackMes,
    essaludMes,
    beneficioNetoMes,
    beneficioNetoAnual: round2(beneficioNetoMes * 12),
    cashbackPorColaboradorMes,
    mesesParaLiberar:
      cashbackPorColaboradorMes > 0 ? Math.ceil(settings.releaseThreshold / cashbackPorColaboradorMes) : null,
    retencionIgvPct: igvMes > 0 ? round2((beneficioNetoMes / igvMes) * 100) : 0,
  };
}

/** Efecto neto real a partir de montos acumulados (reportes). */
export function cashbackNetEffect(
  _settings: Pick<CashbackSettings, 'payoutTreatment' | 'essaludRate'>,
  igv: number,
  cashback: number
): { essalud: number; neto: number; retencionPct: number } {
  const essalud = 0;
  const neto = round2(igv - cashback);
  return { essalud, neto, retencionPct: igv > 0 ? round2((neto / igv) * 100) : 0 };
}

export function categoryLabel(settings: CashbackSettings, id: string): string {
  return settings.categories.find((c) => c.id === id)?.label ?? id;
}

export function currentPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftPeriod(period: string, months: number): string {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(y, m - 1 + months, 1);
  return currentPeriod(d);
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function periodLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  return `${MONTHS[m - 1]} ${y}`;
}

/**
 * Motor SBS / banca Perú — cronogramas con cuota fija constante
 * (capital + interés + seguro desgravamen) vía tasa diaria combinada
 * y factores de actualización por días acumulados (base TEA 360).
 */

export type ReglaVencimiento = 'fijo' | 'habil';
export type GraciaTipo = 'parcial' | 'total';
export type SeguroModalidad = 'incluido' | 'adicional';
export type SeguroModoCalc = 'auto' | 'manual' | 'none';

/** Default BCP Crédito Negocios (editable en formulario). */
export const DEFAULT_TASA_SEGURO_BCP = 0.0075;

export type PrestamoScheduleParams = {
  /**
   * Monto desembolsado original (cabecera). Si no hay corte, financia este monto.
   * Con cronograma vigente/reprogramado, el capital a amortizar es `saldoInicialCorte`.
   */
  monto: number;
  tasaAnual: number; // TEA %
  /** Plazo remanente visible (meses del cronograma a generar). */
  plazoMeses: number;
  /**
   * Inicio de cómputo de días de la 1.ª cuota:
   * desembolso, o fecha del último vencimiento previo al corte (cronograma vigente).
   */
  fechaDesembolso: string; // YYYY-MM-DD
  fechaPrimeraCuota: string; // YYYY-MM-DD
  /**
   * Saldo capital al inicio del tramo de corte (corte/reprogramación BCP).
   * Si se omite, se usa `monto`.
   */
  saldoInicialCorte?: number;
  /** Último vencimiento previo al corte (inicio de cómputo de días del tramo de corte). */
  fechaUltimoVencimientoPrevio?: string;
  /**
   * Fecha de la cuota en la que se aplica el corte parcial (ej. 2024-06-07 = cuota 4 de 36).
   * Si se define junto a `saldoInicialCorte`, las cuotas anteriores conservan el cálculo original
   * y desde esa cuota en adelante se recalcula el saldo remanente hasta completar `plazoMeses`.
   */
  fechaCuotaCorte?: string;
  /**
   * Días comerciales opcionales para calcular el interés de la 1.ª cuota del corte
   * (ej. 30 días de interés mientras el seguro mantiene los 31 días reales).
   */
  diasInteresCorte?: number;
  periodoGraciaMeses?: number;
  graciaTipo?: GraciaTipo;
  reglaVencimiento?: ReglaVencimiento;
  /** % mensual sobre saldo (BCP Negocios ≈ 0.0075; PETMAX seguro 25.28 → 0.00732). */
  tasaSeguroMensual?: number;
  seguroModo?: SeguroModoCalc;
  seguroModalidad?: SeguroModalidad;
  seguroFijo?: number;
  /** Fechas editadas manualmente (índice = cuota-1). */
  fechasOverride?: Array<string | null | undefined>;
};

export type PrestamoScheduleRow = {
  nroCuota: number;
  fechaVencimiento: string;
  dias: number;
  /**
   * Saldo de capital DESPUÉS de aplicar la amortización de esta cuota
   * (mismo criterio que cronogramas BBVA/BCP).
   */
  saldoCapital: number;
  /** Saldo al inicio del período (antes de amortizar). */
  saldoInicio?: number;
  amortizacion: number;
  interes: number;
  seguroDesgravamen: number;
  cuota: number;
  enGracia: boolean;
  /** True si la cuota es anterior al corte parcial (cálculo original). */
  esHistorica?: boolean;
  /** True en la cuota exacta donde se aplicó el saldo de corte. */
  esCorte?: boolean;
};

export function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

export function parseYmd(ymd: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) throw new Error(`Fecha inválida: ${ymd}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function diffDays(a: Date, b: Date): number {
  const ms =
    Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
    Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  return Math.round(ms / 86400000);
}

const FERIADOS_FIJOS = [
  '01-01',
  '05-01',
  '06-29',
  '07-28',
  '07-29',
  '08-30',
  '10-08',
  '11-01',
  '12-08',
  '12-09',
  '12-25',
];

const SEMANA_SANTA: Record<number, [string, string]> = {
  2024: ['2024-03-28', '2024-03-29'],
  2025: ['2025-04-17', '2025-04-18'],
  2026: ['2026-04-02', '2026-04-03'],
  2027: ['2027-03-25', '2027-03-26'],
  2028: ['2028-04-13', '2028-04-14'],
  2029: ['2029-03-29', '2029-03-30'],
  2030: ['2030-04-18', '2030-04-19'],
  2031: ['2031-04-10', '2031-04-11'],
  2032: ['2032-03-25', '2032-03-26'],
};

export function isPeruHoliday(d: Date): boolean {
  const ymd = formatYmd(d);
  const md = ymd.slice(5);
  if (FERIADOS_FIJOS.includes(md)) return true;
  const ss = SEMANA_SANTA[d.getFullYear()];
  return Boolean(ss && (ymd === ss[0] || ymd === ss[1]));
}

export function isBusinessDay(d: Date): boolean {
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return false;
  return !isPeruHoliday(d);
}

export function nextBusinessDay(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  while (!isBusinessDay(out)) out.setDate(out.getDate() + 1);
  return out;
}

/**
 * BBVA: solo traslada sábado/domingo al lunes siguiente.
 * El mes siguiente vuelve a usar el día base (ej. 12), no el lunes corrido.
 */
export function adjustWeekendToMonday(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = out.getDay(); // 0=dom … 6=sáb
  if (wd === 6) out.setDate(out.getDate() + 2);
  else if (wd === 0) out.setDate(out.getDate() + 1);
  return out;
}

export function addMonthsKeepDay(base: Date, months: number, dayOfMonth: number): Date {
  const y = base.getFullYear();
  const m0 = base.getMonth() + months;
  const last = new Date(y, m0 + 1, 0).getDate();
  return new Date(y, m0, Math.min(dayOfMonth, last));
}

/** Tasa efectiva diaria (TED) — base 360. */
export function tedFromTea(teaPct: number): number {
  const tea = teaPct / 100;
  if (tea <= 0) return 0;
  return Math.pow(1 + tea, 1 / 360) - 1;
}

/** Tasa diaria de seguro desgravamen a partir del % mensual. */
export function tasaSeguroDiariaFromMensual(tasaSeguroMensualPct: number): number {
  if (tasaSeguroMensualPct <= 0) return 0;
  return tasaSeguroMensualPct / 100 / 30;
}

/** Compat: TEP del período = (1+TED)^días − 1 ≡ (1+TEA)^(días/360) − 1. */
export function tepFromTea(teaPct: number, dias: number): number {
  if (dias <= 0) return 0;
  const ted = tedFromTea(teaPct);
  if (ted <= 0) return 0;
  return Math.pow(1 + ted, dias) - 1;
}

export function calcInteres(saldo: number, teaPct: number, dias: number): number {
  if (dias <= 0 || saldo <= 0) return 0;
  const ted = tedFromTea(teaPct);
  if (ted <= 0) return 0;
  return round2(saldo * (Math.pow(1 + ted, dias) - 1));
}

/**
 * Seguro desgravamen por cuota.
 * BCP: Saldo × (tasa%/100) × (días/30).
 * Equiv. compuesto a 1ª orden: Saldo × ((1 + tasa%/100)^(días/30) − 1).
 */
export function calcSeguro(
  saldo: number,
  dias: number,
  modo: SeguroModoCalc,
  tasaMensualPct: number,
  fijo: number,
  opts?: { compuesto?: boolean }
): number {
  if (modo === 'none' || dias <= 0 || saldo <= 0) return 0;
  if (modo === 'manual') return round2(fijo);
  const t = tasaMensualPct / 100;
  if (t <= 0) return 0;
  if (opts?.compuesto) {
    return round2(saldo * (Math.pow(1 + t, dias / 30) - 1));
  }
  return round2(saldo * t * (dias / 30));
}

/**
 * Cuota fija constante vía factores de descuento por días acumulados
 * desde el origen del tramo amortizable:
 *   factor_k = 1 / (1 + tasaCombinadaDiaria)^diasAcumulados_k
 *   cuota = monto / Σ factores
 */
export function cuotaFijaPorFactoresAcumulados(
  monto: number,
  diasAcumulados: number[],
  tasaCombinadaDiaria: number
): number {
  if (monto <= 0 || diasAcumulados.length === 0) return 0;
  let sumaFactores = 0;
  for (const D of diasAcumulados) {
    const dias = Math.max(0, D);
    if (tasaCombinadaDiaria <= 0) {
      sumaFactores += 1;
    } else {
      sumaFactores += 1 / Math.pow(1 + tasaCombinadaDiaria, dias);
    }
  }
  if (sumaFactores <= 0) return 0;
  return round2(monto / sumaFactores);
}

/** @deprecated Preferir cuotaFijaPorFactoresAcumulados (método BCP/SBS). */
export function cuotaConstanteVariable(saldo: number, rates: number[]): number {
  if (saldo <= 0 || rates.length === 0) return 0;
  let factor = 1;
  let sumInv = 0;
  for (const r of rates) {
    factor *= 1 + Math.max(-0.999999, r);
    if (factor <= 0) return 0;
    sumInv += 1 / factor;
  }
  if (sumInv <= 0) return 0;
  return round2(saldo / sumInv);
}

export function buildDueDates(params: PrestamoScheduleParams): string[] {
  const n = params.plazoMeses;
  const first = parseYmd(params.fechaPrimeraCuota);
  const day = first.getDate();
  const regla = params.reglaVencimiento || 'fijo';
  const overrides = params.fechasOverride ?? [];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const ov = overrides[i];
    if (ov && /^\d{4}-\d{2}-\d{2}$/.test(ov)) {
      // Override explícito: si regla hábil, aún corrige fin de semana del override.
      let d = parseYmd(ov);
      if (regla === 'habil') d = adjustWeekendToMonday(d);
      out.push(formatYmd(d));
      continue;
    }
    // Siempre desde el día base de la 1.ª cuota (no arrastra el lunes corrido).
    let d = addMonthsKeepDay(first, i, day);
    if (regla === 'habil') d = adjustWeekendToMonday(d);
    out.push(formatYmd(d));
  }
  return out;
}

export function buildScheduleSbs(params: PrestamoScheduleParams): PrestamoScheduleRow[] {
  const n = Math.max(1, Math.min(Math.floor(params.plazoMeses), 360));
  const gracia = Math.max(0, Math.min(params.periodoGraciaMeses ?? 0, n));
  const graciaTipo: GraciaTipo = params.graciaTipo === 'total' ? 'total' : 'parcial';
  const seguroModo: SeguroModoCalc = params.seguroModo || 'auto';
  const modalidad: SeguroModalidad = params.seguroModalidad === 'adicional' ? 'adicional' : 'incluido';
  const tea = params.tasaAnual;
  const tasaSeg = params.tasaSeguroMensual ?? 0;
  const fijo = params.seguroFijo ?? 0;
  const hasCorte = params.saldoInicialCorte != null && params.saldoInicialCorte > 0;
  const fechaCuotaCorte = (params.fechaCuotaCorte || '').trim();
  const diasIntCorte =
    params.diasInteresCorte != null &&
    Number.isFinite(params.diasInteresCorte) &&
    params.diasInteresCorte > 0
      ? Math.round(params.diasInteresCorte)
      : null;

  const ted = tedFromTea(tea);
  const tasaSegDiaria = seguroModo === 'auto' ? tasaSeguroDiariaFromMensual(tasaSeg) : 0;
  /** Incluir seguro en la tasa combinada solo si va dentro de la cuota constante. */
  const tasaCombinadaDiaria =
    modalidad === 'incluido' && seguroModo === 'auto' ? ted + tasaSegDiaria : ted;

  const dues = buildDueDates({ ...params, plazoMeses: n });

  // Corte parcial en medio del cronograma: cuotas < cutIdx mantienen cálculo original;
  // desde cutIdx en adelante se reemplaza saldo por saldoInicialCorte y se resuelve C solo para el resto.
  const cutIdx =
    hasCorte && /^\d{4}-\d{2}-\d{2}$/.test(fechaCuotaCorte)
      ? dues.findIndex((d) => d >= fechaCuotaCorte)
      : -1;

  if (hasCorte && cutIdx > 0) {
    const startOrig = parseYmd(params.fechaDesembolso);
    const diasOrig: number[] = [];
    for (let i = 0; i < n; i++) {
      const prev = i === 0 ? startOrig : parseYmd(dues[i - 1]!);
      diasOrig.push(Math.max(0, diffDays(prev, parseYmd(dues[i]!))));
    }

    const montoOrig = round2(params.monto);
    let saldoPostOrig = montoOrig;
    for (let i = 0; i < gracia; i++) {
      const d = diasOrig[i]!;
      const interes = calcInteres(saldoPostOrig, tea, d);
      const seguro = calcSeguro(saldoPostOrig, d, seguroModo, tasaSeg, fijo);
      if (graciaTipo === 'total') saldoPostOrig = round2(saldoPostOrig + interes + seguro);
    }

    const amortOrigenOrig = gracia === 0 ? startOrig : parseYmd(dues[gracia - 1]!);
    const amortIdxOrig = [...Array(n - gracia).keys()].map((k) => gracia + k);
    const diasAcumOrig = amortIdxOrig.map((i) =>
      Math.max(0, diffDays(amortOrigenOrig, parseYmd(dues[i]!)))
    );
    const cOrig =
      amortIdxOrig.length > 0
        ? cuotaFijaPorFactoresAcumulados(saldoPostOrig, diasAcumOrig, tasaCombinadaDiaria)
        : 0;

    const rows: PrestamoScheduleRow[] = [];
    let saldoOrig = montoOrig;

    // Tramo 1: cuotas históricas (0 .. cutIdx - 1) con cálculo original
    for (let i = 0; i < cutIdx; i++) {
      const d = diasOrig[i]!;
      const enGracia = i < gracia;
      const saldoInicio = saldoOrig;
      const interes = calcInteres(saldoInicio, tea, d);
      const seguro = calcSeguro(saldoInicio, d, seguroModo, tasaSeg, fijo);
      let amort = 0;
      let cuota = 0;

      if (enGracia) {
        if (graciaTipo === 'total') {
          cuota = 0;
          saldoOrig = round2(saldoInicio + interes + seguro);
        } else {
          cuota = round2(interes + seguro);
          saldoOrig = saldoInicio;
        }
      } else {
        amort =
          modalidad === 'incluido'
            ? round2(cOrig - interes - seguro)
            : round2(cOrig - interes);
        if (amort < 0) amort = 0;
        if (amort > saldoInicio) amort = round2(saldoInicio);
        cuota = round2(amort + interes + seguro);
        saldoOrig = round2(Math.max(0, saldoInicio - amort));
      }

      rows.push({
        nroCuota: i + 1,
        fechaVencimiento: dues[i]!,
        dias: d,
        saldoInicio,
        saldoCapital: saldoOrig,
        amortizacion: amort,
        interes,
        seguroDesgravamen: seguro,
        cuota,
        enGracia,
        esHistorica: true,
      });
    }

    // Tramo 2: corte / reprogramación (cutIdx .. n - 1) desde saldoInicialCorte
    const prevCutYmd =
      params.fechaUltimoVencimientoPrevio && /^\d{4}-\d{2}-\d{2}$/.test(params.fechaUltimoVencimientoPrevio)
        ? params.fechaUltimoVencimientoPrevio
        : dues[cutIdx - 1]!;
    const prevCutDate = parseYmd(prevCutYmd);

    const diasCorte: number[] = [];
    for (let i = cutIdx; i < n; i++) {
      const prev = i === cutIdx ? prevCutDate : parseYmd(dues[i - 1]!);
      diasCorte.push(Math.max(0, diffDays(prev, parseYmd(dues[i]!))));
    }
    const diasIntCorteArr = diasCorte.map((d, k) => (k === 0 && diasIntCorte != null ? diasIntCorte : d));

    const graciaRest = Math.max(0, gracia - cutIdx);
    const saldoCorteInicial = round2(params.saldoInicialCorte!);
    let saldoPostCorte = saldoCorteInicial;
    for (let k = 0; k < graciaRest; k++) {
      const dSeg = diasCorte[k]!;
      const dInt = diasIntCorteArr[k]!;
      const interes = calcInteres(saldoPostCorte, tea, dInt);
      const seguro = calcSeguro(saldoPostCorte, dSeg, seguroModo, tasaSeg, fijo);
      if (graciaTipo === 'total') saldoPostCorte = round2(saldoPostCorte + interes + seguro);
    }

    const remLen = n - cutIdx;
    const diasAcumCorte: number[] = [];
    let accCorte = 0;
    for (let k = graciaRest; k < remLen; k++) {
      accCorte += diasIntCorteArr[k]!;
      diasAcumCorte.push(accCorte);
    }
    const cCorte =
      diasAcumCorte.length > 0
        ? cuotaFijaPorFactoresAcumulados(saldoPostCorte, diasAcumCorte, tasaCombinadaDiaria)
        : 0;

    let saldoCorte = saldoCorteInicial;
    for (let k = 0; k < remLen; k++) {
      const i = cutIdx + k;
      const dSeg = diasCorte[k]!;
      const dInt = diasIntCorteArr[k]!;
      const enGracia = k < graciaRest;
      const saldoInicio = saldoCorte;
      const interes = calcInteres(saldoInicio, tea, dInt);
      const seguro = calcSeguro(saldoInicio, dSeg, seguroModo, tasaSeg, fijo);
      let amort = 0;
      let cuota = 0;

      if (enGracia) {
        if (graciaTipo === 'total') {
          cuota = 0;
          saldoCorte = round2(saldoInicio + interes + seguro);
        } else {
          cuota = round2(interes + seguro);
          saldoCorte = saldoInicio;
        }
      } else {
        const isLast = i === n - 1;
        if (isLast) {
          amort = round2(saldoInicio);
          cuota = round2(amort + interes + seguro);
        } else if (modalidad === 'incluido') {
          amort = round2(cCorte - interes - seguro);
          if (amort < 0) amort = 0;
          if (amort > saldoInicio) amort = round2(saldoInicio);
          cuota = round2(amort + interes + seguro);
        } else {
          amort = round2(cCorte - interes);
          if (amort < 0) amort = 0;
          if (amort > saldoInicio) amort = round2(saldoInicio);
          cuota = round2(amort + interes + seguro);
        }
        saldoCorte = round2(Math.max(0, saldoInicio - amort));
      }

      rows.push({
        nroCuota: i + 1,
        fechaVencimiento: dues[i]!,
        dias: dSeg,
        saldoInicio,
        saldoCapital: saldoCorte,
        amortizacion: amort,
        interes,
        seguroDesgravamen: seguro,
        cuota,
        enGracia,
        esCorte: k === 0,
      });
    }

    return rows;
  }

  /** Capital del tramo: corte desde cuota 1 o monto desembolsado. */
  const capitalTramo = round2(hasCorte ? params.saldoInicialCorte! : params.monto);
  const startYmd =
    params.fechaUltimoVencimientoPrevio || params.fechaDesembolso;
  const start = parseYmd(startYmd);

  const diasArr: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? start : parseYmd(dues[i - 1]!);
    diasArr.push(Math.max(0, diffDays(prev, parseYmd(dues[i]!))));
  }
  const diasIntArr = diasArr.map((d, i) => (hasCorte && i === 0 && diasIntCorte != null ? diasIntCorte : d));

  // Saldo post-gracia (capitalización si gracia total)
  let saldoPost = capitalTramo;
  for (let i = 0; i < gracia; i++) {
    const dSeg = diasArr[i]!;
    const dInt = diasIntArr[i]!;
    const interes = calcInteres(saldoPost, tea, dInt);
    const seguro = calcSeguro(saldoPost, dSeg, seguroModo, tasaSeg, fijo);
    if (graciaTipo === 'total') saldoPost = round2(saldoPost + interes + seguro);
  }

  // Días acumulados para el solver desde el origen del tramo amortizable
  const diasAcumuladosAmort: number[] = [];
  let accAmort = 0;
  for (let i = gracia; i < n; i++) {
    accAmort += diasIntArr[i]!;
    diasAcumuladosAmort.push(accAmort);
  }
  const C =
    diasAcumuladosAmort.length > 0
      ? cuotaFijaPorFactoresAcumulados(saldoPost, diasAcumuladosAmort, tasaCombinadaDiaria)
      : 0;

  const rows: PrestamoScheduleRow[] = [];
  let saldo = capitalTramo;

  for (let i = 0; i < n; i++) {
    const dSeg = diasArr[i]!;
    const dInt = diasIntArr[i]!;
    const enGracia = i < gracia;
    const saldoInicio = saldo;
    const interes = calcInteres(saldoInicio, tea, dInt);
    const seguro = calcSeguro(saldoInicio, dSeg, seguroModo, tasaSeg, fijo);
    let amort = 0;
    let cuota = 0;

    if (enGracia) {
      if (graciaTipo === 'total') {
        cuota = 0;
        saldo = round2(saldoInicio + interes + seguro);
      } else {
        cuota = round2(interes + seguro);
        saldo = saldoInicio;
      }
    } else {
      const isLast = i === n - 1;
      if (isLast) {
        // Cierra saldo en 0.00 exacto
        amort = round2(saldoInicio);
        cuota = round2(amort + interes + seguro);
      } else if (modalidad === 'incluido') {
        amort = round2(C - interes - seguro);
        if (amort < 0) amort = 0;
        if (amort > saldoInicio) amort = round2(saldoInicio);
        cuota = round2(amort + interes + seguro);
      } else {
        // Seguro adicional: C cubre capital + interés
        amort = round2(C - interes);
        if (amort < 0) amort = 0;
        if (amort > saldoInicio) amort = round2(saldoInicio);
        cuota = round2(amort + interes + seguro);
      }
      saldo = round2(Math.max(0, saldoInicio - amort));
    }

    rows.push({
      nroCuota: i + 1,
      fechaVencimiento: dues[i]!,
      dias: dSeg,
      saldoInicio,
      // Columna "Saldo" estilo banco: capital restante tras esta cuota
      saldoCapital: saldo,
      amortizacion: amort,
      interes,
      seguroDesgravamen: seguro,
      cuota,
      enGracia,
      esCorte: hasCorte && i === 0 ? true : undefined,
    });
  }

  return rows;
}

export function recalcRowAmounts(
  saldoInicio: number,
  dias: number,
  teaPct: number,
  seguroModo: SeguroModoCalc,
  tasaSeguroMensual: number,
  seguroFijo: number
): { interes: number; seguroDesgravamen: number; dias: number } {
  return {
    dias,
    interes: calcInteres(saldoInicio, teaPct, dias),
    seguroDesgravamen: calcSeguro(saldoInicio, dias, seguroModo, tasaSeguroMensual, seguroFijo),
  };
}

/**
 * Depreciación tributaria Perú — tasas máximas vigentes 2026
 * (Art. 39 LIR + Art. 22 Reglamento LIR, DS 122-94-EF y modificatorias).
 * Son topes máximos (salvo edificios: tasa fija 5% línea recta).
 */

export type PeruDepreciationClassId =
  | 'edificios'
  | 'ganado_redes'
  | 'vehiculos_hornos'
  | 'maq_minera'
  | 'equipos_datos'
  | 'maq_equipo'
  | 'otros';

export type PeruDepreciationClass = {
  id: PeruDepreciationClassId;
  label: string;
  /** Porcentaje anual (máximo, o fijo en edificios). */
  annualPct: number;
  /** true = tasa fija (edificios); false = tope máximo. */
  fixedRate: boolean;
  legalRef: string;
  examples: string;
  /** Vida útil referencial = 100 / annualPct. */
  usefulLifeYears: number;
};

export const PERU_DEPRECIATION_YEAR = 2026;

export const PERU_DEPRECIATION_TABLE: PeruDepreciationClass[] = [
  {
    id: 'edificios',
    label: 'Edificios y construcciones',
    annualPct: 5,
    fixedRate: true,
    legalRef: 'Art. 39 LIR',
    examples: 'Locales, obras civiles, mejoras en inmuebles',
    usefulLifeYears: 20,
  },
  {
    id: 'ganado_redes',
    label: 'Ganado de trabajo y reproducción; redes de pesca',
    annualPct: 25,
    fixedRate: false,
    legalRef: 'Art. 22.b.1 Reglamento LIR',
    examples: 'Ganado reproductor, redes',
    usefulLifeYears: 4,
  },
  {
    id: 'vehiculos_hornos',
    label: 'Vehículos de transporte terrestre; hornos',
    annualPct: 20,
    fixedRate: false,
    legalRef: 'Art. 22.b.2 Reglamento LIR',
    examples: 'Autos, camionetas, ambulancia (excepto ferrocarriles); hornos',
    usefulLifeYears: 5,
  },
  {
    id: 'maq_minera',
    label: 'Maquinaria y equipo minera / petrolera / construcción',
    annualPct: 20,
    fixedRate: false,
    legalRef: 'Art. 22.b.3 Reglamento LIR',
    examples: 'Solo si se usa exclusivamente en minería, petróleo o construcción',
    usefulLifeYears: 5,
  },
  {
    id: 'equipos_datos',
    label: 'Equipos de procesamiento de datos',
    annualPct: 25,
    fixedRate: false,
    legalRef: 'Art. 22.b.4 Reglamento LIR',
    examples: 'Computadoras, servidores, impresoras de cómputo, tablets',
    usefulLifeYears: 4,
  },
  {
    id: 'maq_equipo',
    label: 'Maquinaria y equipo general (desde 01.01.1991)',
    annualPct: 10,
    fixedRate: false,
    legalRef: 'Art. 22.b.5 Reglamento LIR',
    examples: 'Equipos médicos, clínicos, industriales (no minera)',
    usefulLifeYears: 10,
  },
  {
    id: 'otros',
    label: 'Otros bienes del activo fijo',
    annualPct: 10,
    fixedRate: false,
    legalRef: 'Art. 22.b.6 Reglamento LIR',
    examples: 'Muebles, enseres, equipos de oficina y demás AF',
    usefulLifeYears: 10,
  },
];

const CLASS_BY_ID = Object.fromEntries(
  PERU_DEPRECIATION_TABLE.map((c) => [c.id, c])
) as Record<PeruDepreciationClassId, PeruDepreciationClass>;

export function getPeruDepreciationClass(
  id?: string | null
): PeruDepreciationClass | undefined {
  if (!id) return undefined;
  return CLASS_BY_ID[id as PeruDepreciationClassId];
}

export function isPeruDepreciationClassId(id: string): id is PeruDepreciationClassId {
  return id in CLASS_BY_ID;
}

/** Clasificación SUNAT sugerida según categoría de inventario. */
export function defaultDepreciationClassForCategory(
  categoryId: string
): PeruDepreciationClassId {
  const t = (categoryId || '').toLowerCase();
  if (
    t.includes('comput') ||
    t.includes('inform') ||
    t.includes('pc') ||
    t.includes('laptop') ||
    t.includes('datos')
  ) {
    return 'equipos_datos';
  }
  if (t.includes('vehic') || t.includes('auto') || t.includes('flota') || t.includes('ambul')) {
    return 'vehiculos_hornos';
  }
  if (t.includes('mueble') || t.includes('oficina') || t.includes('enser')) {
    return 'otros';
  }
  if (t.includes('edific') || t.includes('obra') || t.includes('local')) {
    return 'edificios';
  }
  if (
    t.includes('imag') ||
    t.includes('anest') ||
    t.includes('lab') ||
    t.includes('monit') ||
    t.includes('cirug') ||
    t.includes('consul') ||
    t.includes('medic')
  ) {
    return 'maq_equipo';
  }
  if (t.includes('oper') || t.includes('otro')) return 'otros';
  return 'maq_equipo';
}

export type DepreciationCalcInput = {
  purchaseValue: number;
  purchaseDate?: string;
  annualPct: number;
  /** Fecha de corte (por defecto hoy). */
  asOf?: Date;
};

export type DepreciationCalcResult = {
  annualPct: number;
  usefulLifeYears: number;
  yearsElapsed: number;
  monthsElapsed: number;
  accumulatedDepreciation: number;
  bookValue: number;
  fullyDepreciated: boolean;
};

/**
 * Línea recta desde el mes de puesta en uso (Art. 22.c Reglamento LIR).
 * bookValue = max(0, costo − acumulada).
 */
export function calculateStraightLineDepreciation(
  input: DepreciationCalcInput
): DepreciationCalcResult {
  const purchaseValue = Math.max(0, Number(input.purchaseValue) || 0);
  const annualPct = Math.max(0, Number(input.annualPct) || 0);
  const usefulLifeYears = annualPct > 0 ? Math.round((100 / annualPct) * 100) / 100 : 0;
  const asOf = input.asOf ?? new Date();

  if (!input.purchaseDate || purchaseValue <= 0 || annualPct <= 0) {
    return {
      annualPct,
      usefulLifeYears,
      yearsElapsed: 0,
      monthsElapsed: 0,
      accumulatedDepreciation: 0,
      bookValue: purchaseValue,
      fullyDepreciated: false,
    };
  }

  const start = parseYearMonth(input.purchaseDate);
  if (!start) {
    return {
      annualPct,
      usefulLifeYears,
      yearsElapsed: 0,
      monthsElapsed: 0,
      accumulatedDepreciation: 0,
      bookValue: purchaseValue,
      fullyDepreciated: false,
    };
  }

  const endY = asOf.getFullYear();
  const endM = asOf.getMonth(); // 0-based
  // Incluye el mes de adquisición (puesta en uso).
  let months = (endY - start.y) * 12 + (endM - start.m) + 1;
  if (months < 0) months = 0;

  const yearsElapsed = months / 12;
  const rawAccum = purchaseValue * (annualPct / 100) * yearsElapsed;
  const accumulatedDepreciation = Math.min(purchaseValue, Math.round(rawAccum * 100) / 100);
  const bookValue = Math.max(0, Math.round((purchaseValue - accumulatedDepreciation) * 100) / 100);

  return {
    annualPct,
    usefulLifeYears,
    yearsElapsed: Math.round(yearsElapsed * 1000) / 1000,
    monthsElapsed: months,
    accumulatedDepreciation,
    bookValue,
    fullyDepreciated: bookValue <= 0 && purchaseValue > 0,
  };
}

function parseYearMonth(isoDate: string): { y: number; m: number } | null {
  const m = /^(\d{4})-(\d{2})/.exec(isoDate.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const month = Number(m[2]) - 1;
  if (!Number.isFinite(y) || month < 0 || month > 11) return null;
  return { y, m: month };
}

export const WRITE_OFF_REASON_OPTIONS = [
  { id: 'obsolescence', label: 'Obsolescencia tecnológica' },
  { id: 'damage', label: 'Daño irreparable / siniestro' },
  { id: 'lost', label: 'Pérdida / extravío' },
  { id: 'sale', label: 'Venta / transferencia' },
  { id: 'return_consignment', label: 'Devolución a consignante' },
  { id: 'end_of_life', label: 'Fin de vida útil' },
  { id: 'other', label: 'Otro motivo' },
] as const;

export type WriteOffReasonId = (typeof WRITE_OFF_REASON_OPTIONS)[number]['id'];

export function writeOffReasonLabel(id?: string): string {
  return WRITE_OFF_REASON_OPTIONS.find((r) => r.id === id)?.label ?? id ?? '';
}

import type { PettyCashPrintFormCounters, SystemSettings } from '../types';
import { mergePettyCashPrintCounters } from '../data/initialData';

/** Correlativos globales de recibo/planilla (todas las sedes y usuarios). */
export const PETTY_CASH_PRINT_COUNTERS_KV_KEY = 'data:pettyCashPrintCounters' as const;

export function normalizePettyCashPrintCounters(
  raw: unknown
): PettyCashPrintFormCounters {
  if (!raw || typeof raw !== 'object') {
    return mergePettyCashPrintCounters(null);
  }
  return mergePettyCashPrintCounters(raw as Partial<PettyCashPrintFormCounters>);
}

/** Une dos estados tomando el mayor correlativo siguiente (evita reinicios entre usuarios). */
export function mergePettyCashPrintCountersMax(
  a: Partial<PettyCashPrintFormCounters> | null | undefined,
  b: Partial<PettyCashPrintFormCounters> | null | undefined
): PettyCashPrintFormCounters {
  const left = mergePettyCashPrintCounters(a);
  const right = mergePettyCashPrintCounters(b);
  return {
    simpleReceiptSerie: (right.simpleReceiptSerie || left.simpleReceiptSerie || 'RCC').trim() || 'RCC',
    simpleReceiptNext: Math.max(1, left.simpleReceiptNext, right.simpleReceiptNext),
    mobilitySerie: (right.mobilitySerie || left.mobilitySerie || 'MOV').trim() || 'MOV',
    mobilityNext: Math.max(1, left.mobilityNext, right.mobilityNext),
  };
}

export function mergePrintCountersIntoSettings(
  settings: SystemSettings,
  counters: PettyCashPrintFormCounters
): SystemSettings {
  const current = mergePettyCashPrintCounters(settings.pettyCash?.printCounters);
  const merged = mergePettyCashPrintCountersMax(current, counters);
  return {
    ...settings,
    pettyCash: {
      ...settings.pettyCash,
      printCounters: merged,
    },
  };
}

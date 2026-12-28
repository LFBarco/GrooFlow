import type {
  PettyCashFundDelivery,
  PettyCashTransaction,
  PettyCashWeekClosure,
  PettyCashWeekPreClosure,
  PettyCashWeekReopen,
} from '../types';
import type { PettyCashWeekMetaPayload } from './pettyCashMeta';
import {
  isPettyCashWeekKeySchemeIso,
  migrateLegacyLocalWeekKeyToIso,
  PETTY_CASH_WEEK_KEY_SCHEME,
} from './pettyCashWeekKey';

function remapWeekNumber(raw: string | number | null | undefined): string {
  return migrateLegacyLocalWeekKeyToIso(raw);
}

export function migratePettyCashTransactionsToIsoWeeks(
  transactions: PettyCashTransaction[]
): PettyCashTransaction[] {
  let changed = false;
  const next = transactions.map((t) => {
    const weekNumber = remapWeekNumber(t.weekNumber);
    if (String(t.weekNumber) === weekNumber) return t;
    changed = true;
    return { ...t, weekNumber };
  });
  return changed ? next : transactions;
}

function remapMetaRows<T extends { weekNumber: string }>(rows: T[] | undefined): T[] {
  return (rows ?? []).map((row) => {
    const weekNumber = remapWeekNumber(row.weekNumber);
    return weekNumber === row.weekNumber ? row : { ...row, weekNumber };
  });
}

export function migratePettyCashMetaToIsoWeeks(
  meta: PettyCashWeekMetaPayload
): PettyCashWeekMetaPayload {
  if (isPettyCashWeekKeySchemeIso(meta.weekKeyScheme)) return meta;
  return {
    ...meta,
    weekClosures: remapMetaRows<PettyCashWeekClosure>(meta.weekClosures),
    weekPreClosures: remapMetaRows<PettyCashWeekPreClosure>(meta.weekPreClosures),
    fundDeliveries: remapMetaRows<PettyCashFundDelivery>(meta.fundDeliveries),
    weekReopens: remapMetaRows<PettyCashWeekReopen>(meta.weekReopens),
    weekKeyScheme: PETTY_CASH_WEEK_KEY_SCHEME,
  };
}

export function pettyCashWeekSchemeNeedsMigration(
  meta: PettyCashWeekMetaPayload | null | undefined
): boolean {
  return !isPettyCashWeekKeySchemeIso(meta?.weekKeyScheme);
}

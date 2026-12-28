import { endOfWeek, format, setWeek, setWeekYear, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import type { PettyCashTransaction } from '../types';
import {
  PETTY_CASH_WEEK_OPTS,
  parsePettyCashWeekKey,
  weekKeyMatches,
} from './pettyCashWeekKey';

/** Rango según fechas reales de movimientos de esa semana (más fiable que el calendario). */
export function weekRangeFromTransactions(
  txs: PettyCashTransaction[],
  weekStr: string
): string | null {
  const active = txs.filter(
    (e) =>
      weekKeyMatches(e.weekNumber, weekStr) &&
      e.status !== 'voided' &&
      e.status !== 'rejected'
  );
  if (active.length === 0) return null;
  const times = active.map((e) => new Date(e.date).getTime());
  const min = new Date(Math.min(...times));
  const max = new Date(Math.max(...times));
  if (min.getTime() === max.getTime()) {
    return format(min, 'dd/MM/yyyy', { locale: es });
  }
  return `${format(min, 'dd/MM/yyyy', { locale: es })} – ${format(max, 'dd/MM/yyyy', { locale: es })}`;
}

/**
 * Rango calendario para `weekNumber` (nuevo `YYYY-Www` o legado `1..53`).
 */
export function weekRangeFromCalendarWeek(weekStr: string, referenceYear?: number): string {
  const parsed = parsePettyCashWeekKey(weekStr);
  const wn = parsed.week ?? parseInt(weekStr, 10);
  if (!Number.isFinite(wn)) return '';
  const year = parsed.year ?? referenceYear ?? new Date().getFullYear();
  let d = setWeekYear(new Date(year, 0, 4), year, PETTY_CASH_WEEK_OPTS);
  d = setWeek(d, wn, PETTY_CASH_WEEK_OPTS);
  const start = startOfWeek(d, PETTY_CASH_WEEK_OPTS);
  const end = endOfWeek(d, PETTY_CASH_WEEK_OPTS);
  return `${format(start, 'dd/MM/yyyy', { locale: es })} – ${format(end, 'dd/MM/yyyy', { locale: es })}`;
}

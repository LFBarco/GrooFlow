import { addWeeks, getWeek, getWeekYear, setWeek, setWeekYear, subWeeks } from 'date-fns';

/**
 * Semana ISO: lunes a domingo.
 * La semana 1 es la que contiene el 4 de enero (primer jueves del año).
 * Así 2027-W01 = 04/01/2027 – 10/01/2027.
 */
export const PETTY_CASH_WEEK_OPTS = {
  weekStartsOn: 1 as const,
  firstWeekContainsDate: 4 as const,
};

const LEGACY_LOCAL_WEEK_OPTS = { weekStartsOn: 1 as const };

export const PETTY_CASH_WEEK_KEY_SCHEME = 'iso' as const;
export type PettyCashWeekKeyScheme = typeof PETTY_CASH_WEEK_KEY_SCHEME;

type ParsedWeekKey = {
  year: number | null;
  week: number | null;
  normalized: string;
  isLegacy: boolean;
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Formato canónico: YYYY-Www (ej. 2026-W01). */
export function getPettyCashWeekKey(date: Date): string {
  const year = getWeekYear(date, PETTY_CASH_WEEK_OPTS);
  const week = getWeek(date, PETTY_CASH_WEEK_OPTS);
  return `${year}-W${pad2(week)}`;
}

function dateInLegacyLocalWeek(year: number, week: number): Date {
  let d = setWeekYear(new Date(year, 0, 4), year, LEGACY_LOCAL_WEEK_OPTS);
  d = setWeek(d, week, LEGACY_LOCAL_WEEK_OPTS);
  return d;
}

/**
 * Convierte una clave guardada con la numeración anterior
 * (semana 1 = semana que contiene el 1 de enero) a semana ISO.
 * Las claves `YYYY-Www` de 2026 no cambian; 2027-W01 pasa a 2026-W53.
 */
export function migrateLegacyLocalWeekKeyToIso(
  raw: string | number | null | undefined
): string {
  const parsed = parsePettyCashWeekKey(raw);
  if (parsed.week == null) return String(raw ?? '').trim();
  if (parsed.year == null) return parsed.normalized;
  return getPettyCashWeekKey(dateInLegacyLocalWeek(parsed.year, parsed.week));
}

export function isPettyCashWeekKeySchemeIso(
  scheme: string | null | undefined
): boolean {
  return scheme === PETTY_CASH_WEEK_KEY_SCHEME;
}

export function parsePettyCashWeekKey(raw: string | number | null | undefined): ParsedWeekKey {
  const text = String(raw ?? '').trim();
  const m = text.match(/^(\d{4})-W(\d{1,2})$/i);
  if (m) {
    const year = parseInt(m[1], 10);
    const week = parseInt(m[2], 10);
    if (Number.isFinite(year) && Number.isFinite(week) && week >= 1 && week <= 53) {
      return { year, week, normalized: `${year}-W${pad2(week)}`, isLegacy: false };
    }
  }
  const legacyWeek = parseInt(text, 10);
  if (Number.isFinite(legacyWeek) && legacyWeek >= 1 && legacyWeek <= 53) {
    return { year: null, week: legacyWeek, normalized: String(legacyWeek), isLegacy: true };
  }
  return { year: null, week: null, normalized: text, isLegacy: true };
}

/**
 * Compatibilidad:
 * - Nuevo vs nuevo: igualdad exacta de YYYY-Www.
 * - Si alguna parte es legado numérico: compara por número de semana.
 */
export function weekKeyMatches(
  a: string | number | null | undefined,
  b: string | number | null | undefined
): boolean {
  const pa = parsePettyCashWeekKey(a);
  const pb = parsePettyCashWeekKey(b);
  if (pa.week == null || pb.week == null) return false;
  if (!pa.isLegacy && !pb.isLegacy) return pa.normalized === pb.normalized;
  return pa.week === pb.week;
}

export function getPreviousWeekKey(key: string): string | null {
  const parsed = parsePettyCashWeekKey(key);
  if (parsed.week == null) return null;
  if (parsed.year == null) {
    // Legado: conserva comportamiento antiguo numérico.
    const prev = parsed.week - 1;
    return prev >= 1 ? String(prev) : null;
  }
  let d = setWeekYear(new Date(parsed.year, 0, 4), parsed.year, PETTY_CASH_WEEK_OPTS);
  d = setWeek(d, parsed.week, PETTY_CASH_WEEK_OPTS);
  return getPettyCashWeekKey(subWeeks(d, 1));
}

export function getNextWeekKey(key: string): string | null {
  const parsed = parsePettyCashWeekKey(key);
  if (parsed.week == null) return null;
  if (parsed.year == null) {
    const next = parsed.week + 1;
    return next <= 53 ? String(next) : null;
  }
  let d = setWeekYear(new Date(parsed.year, 0, 4), parsed.year, PETTY_CASH_WEEK_OPTS);
  d = setWeek(d, parsed.week, PETTY_CASH_WEEK_OPTS);
  return getPettyCashWeekKey(addWeeks(d, 1));
}

/** Orden cronológico ascendente (semana antigua primero). */
export function comparePettyCashWeekKeys(a: string, b: string): number {
  const pa = parsePettyCashWeekKey(a);
  const pb = parsePettyCashWeekKey(b);
  if (pa.year != null && pb.year != null && pa.year !== pb.year) return pa.year - pb.year;
  return (pa.week ?? 0) - (pb.week ?? 0);
}


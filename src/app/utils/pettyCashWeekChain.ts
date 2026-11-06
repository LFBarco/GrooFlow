import type { PettyCashFundDelivery, PettyCashTransaction, PettyCashWeekClosure } from '../types';
import type { OpeningCarryUserState } from './pettyCashOpeningCarry';
import { getPettyCashRowType, isFundDeliveryIncome } from './pettyCashAudit';
import { comparePettyCashWeekKeys, parsePettyCashWeekKey, weekKeyMatches } from './pettyCashWeekKey';

export type WeekChainSnapshot = {
  week: string;
  /** Arrastre con el que abre la semana. En la primera, el saldo inicial del fondo. */
  carryIn: number;
  delivery: number;
  opening: number;
  expenses: number;
  income: number;
  closing: number;
  /** Primera semana con movimientos de este fondo. Ahí sí entra el arrastre inicial. */
  isFirst: boolean;
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isActive(t: PettyCashTransaction): boolean {
  return t.status !== 'voided' && t.status !== 'rejected';
}

function weekLabel(raw: string | number | null | undefined): string {
  const parsed = parsePettyCashWeekKey(raw);
  return parsed.normalized || String(raw ?? '').trim();
}

function findDelivery(
  custodianId: string,
  week: string,
  deliveries: PettyCashFundDelivery[]
): PettyCashFundDelivery | undefined {
  return deliveries.find(
    (d) => d.custodianId === custodianId && weekKeyMatches(d.weekNumber, week)
  );
}

function findClosure(
  custodianId: string,
  week: string,
  closures: PettyCashWeekClosure[]
): PettyCashWeekClosure | undefined {
  return closures.find(
    (c) => c.custodianId === custodianId && weekKeyMatches(c.weekNumber, week)
  );
}

/**
 * Saldo semana a semana de un fondo.
 * Una semana sin dotación no reinicia el periodo: abre con lo que dejó la anterior.
 * El arrastre inicial (ej. cierre del año pasado) entra solo en la primera semana.
 */
export function buildCustodianWeekChain(params: {
  custodianId: string;
  transactions: PettyCashTransaction[];
  deliveries: PettyCashFundDelivery[] | undefined;
  closures: PettyCashWeekClosure[] | undefined;
  openingCarry?: OpeningCarryUserState;
  focusWeek?: string;
}): Map<string, WeekChainSnapshot> {
  const { custodianId, transactions, openingCarry, focusWeek } = params;
  const deliveries = params.deliveries ?? [];
  const closures = params.closures ?? [];
  const labels = new Set<string>();

  const remember = (raw: string | number | null | undefined) => {
    const label = weekLabel(raw);
    if (label) labels.add(label);
  };

  for (const t of transactions) {
    if (t.custodianId !== custodianId || !isActive(t)) continue;
    remember(t.weekNumber);
  }
  for (const d of deliveries) {
    if (d.custodianId !== custodianId) continue;
    remember(d.weekNumber);
  }
  for (const c of closures) {
    if (c.custodianId !== custodianId) continue;
    remember(c.weekNumber);
  }
  if (focusWeek) remember(focusWeek);

  const weeks = [...labels].sort(comparePettyCashWeekKeys);
  const map = new Map<string, WeekChainSnapshot>();
  let prevClose = 0;
  let started = false;

  for (const week of weeks) {
    const deliveryRow = findDelivery(custodianId, week, deliveries);
    const delivery = deliveryRow ? Math.max(0, Number(deliveryRow.deliveredAmount) || 0) : 0;
    let expenses = 0;
    let income = 0;
    for (const t of transactions) {
      if (t.custodianId !== custodianId || !isActive(t) || !weekKeyMatches(t.weekNumber, week)) {
        continue;
      }
      const amount = Number(t.amount) || 0;
      if (getPettyCashRowType(t) === 'expense') expenses += amount;
      else if (!isFundDeliveryIncome(t)) income += amount;
    }
    expenses = round2(expenses);
    income = round2(income);

    let carryIn = 0;
    const isFirst = !started;
    if (!started) {
      const closure = findClosure(custodianId, week, closures);
      if (closure) {
        carryIn = round2(Math.max(0, Number(closure.openingFund) - delivery));
      } else if (deliveryRow?.openingCarryAmount != null) {
        carryIn = round2(Math.max(0, Number(deliveryRow.openingCarryAmount) || 0));
      } else {
        carryIn = round2(Math.max(0, openingCarry?.availableSuggested ?? openingCarry?.suggested ?? 0));
      }
      started = true;
    } else {
      carryIn = prevClose;
    }

    const opening = round2(carryIn + delivery);
    const closing = round2(opening - expenses + income);
    map.set(week, {
      week,
      carryIn,
      delivery,
      opening,
      expenses,
      income,
      closing,
      isFirst,
    });
    prevClose = closing;
  }

  return map;
}

export function findWeekChainSnapshot(
  chain: Map<string, WeekChainSnapshot>,
  weekStr: string
): WeekChainSnapshot | undefined {
  const direct = chain.get(weekLabel(weekStr));
  if (direct) return direct;
  for (const snap of chain.values()) {
    if (weekKeyMatches(snap.week, weekStr)) return snap;
  }
  return undefined;
}

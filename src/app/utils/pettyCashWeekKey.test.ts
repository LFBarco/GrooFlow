import { describe, expect, it } from 'vitest';

import {
  getNextWeekKey,
  getPettyCashWeekKey,
  getPreviousWeekKey,
  migrateLegacyLocalWeekKeyToIso,
} from './pettyCashWeekKey';
import { weekRangeFromCalendarWeek } from './pettyCashWeekRange';
import {
  migratePettyCashMetaToIsoWeeks,
  migratePettyCashTransactionsToIsoWeeks,
} from './pettyCashWeekSchemeMigrate';

describe('pettyCashWeekKey ISO', () => {
  it('2027-W01 va del 4 al 10 de enero', () => {
    expect(getPettyCashWeekKey(new Date(2027, 0, 4))).toBe('2027-W01');
    expect(getPettyCashWeekKey(new Date(2027, 0, 10))).toBe('2027-W01');
    expect(weekRangeFromCalendarWeek('2027-W01')).toBe('04/01/2027 – 10/01/2027');
  });

  it('del 28 de diciembre 2026 al 3 de enero 2027 es 2026-W53', () => {
    expect(getPettyCashWeekKey(new Date(2026, 11, 28))).toBe('2026-W53');
    expect(getPettyCashWeekKey(new Date(2027, 0, 1))).toBe('2026-W53');
    expect(getPettyCashWeekKey(new Date(2027, 0, 3))).toBe('2026-W53');
    expect(getPreviousWeekKey('2027-W01')).toBe('2026-W53');
    expect(getNextWeekKey('2026-W53')).toBe('2027-W01');
  });

  it('conserva la numeración ISO ya usada en 2026', () => {
    expect(getPettyCashWeekKey(new Date(2026, 0, 1))).toBe('2026-W01');
    expect(getPettyCashWeekKey(new Date(2026, 0, 5))).toBe('2026-W02');
    expect(weekRangeFromCalendarWeek('2026-W01')).toBe('29/12/2025 – 04/01/2026');
  });

  it('migra claves antiguas de 2027 a ISO', () => {
    expect(migrateLegacyLocalWeekKeyToIso('2027-W01')).toBe('2026-W53');
    expect(migrateLegacyLocalWeekKeyToIso('2027-W02')).toBe('2027-W01');
    expect(migrateLegacyLocalWeekKeyToIso('2026-W52')).toBe('2026-W52');
    expect(migrateLegacyLocalWeekKeyToIso('12')).toBe('12');
  });

  it('reasigna movimientos y cierres antiguos de 2027-W01 a 2026-W53', () => {
    const txs = migratePettyCashTransactionsToIsoWeeks([
      {
        id: 't1',
        date: new Date(2026, 11, 29),
        description: 'Gasto',
        amount: 10,
        type: 'expense',
        category: 'Otros',
        requester: 'Ana',
        status: 'approved',
        weekNumber: '2027-W01',
      },
    ]);
    expect(txs[0]?.weekNumber).toBe('2026-W53');

    const meta = migratePettyCashMetaToIsoWeeks({
      weekClosures: [
        {
          id: 'c1',
          custodianId: 'u1',
          weekNumber: '2027-W01',
          closedAt: '2027-01-03',
          openingFund: 100,
          expensesTotal: 10,
          closingBalance: 90,
          carriedForward: 90,
        },
      ],
      weekPreClosures: [],
      fundDeliveries: [],
    });
    expect(meta.weekClosures[0]?.weekNumber).toBe('2026-W53');
    expect(meta.weekKeyScheme).toBe('iso');
    expect(migratePettyCashMetaToIsoWeeks(meta).weekClosures[0]?.weekNumber).toBe('2026-W53');
  });
});

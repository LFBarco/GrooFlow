import { describe, expect, it } from 'vitest';

import type { PettyCashTransaction, User } from '../types';
import { FUND_DELIVERY_CATEGORY } from './pettyCashAudit';
import { getPettyCashWeekBalance } from './pettyCashBalance';
import { findFundDeliveryForWeek, isWeekClosed } from './pettyCashWeekOpening';
import {
  mergePettyCashMetaPayloads,
  reconcilePettyCashMeta,
} from './pettyCashMetaReconcile';

const IRIS_ID = 'iris-quintero';

const irisUser: User = {
  id: IRIS_ID,
  name: 'Iris Quintero',
  email: 'iris@example.com',
  role: 'user',
  status: 'active',
  pettyCashFundLimit: 800,
};

const irisWithOpeningCarry: User = {
  ...irisUser,
  pettyCashOpeningCarrySuggested: 54.05,
  pettyCashOpeningCarryConsumedAt: '2026-01-02T10:00:00.000Z',
};

function fundDeliveryTx(overrides: Partial<PettyCashTransaction> = {}): PettyCashTransaction {
  return {
    id: 'fd-800',
    date: new Date('2026-01-02'),
    description: FUND_DELIVERY_CATEGORY,
    amount: 800,
    type: 'income',
    incomeSubtype: 'fund_delivery',
    category: FUND_DELIVERY_CATEGORY,
    requester: 'Admin',
    custodianId: IRIS_ID,
    status: 'approved',
    weekNumber: '2026-W01',
    ...overrides,
  };
}

function expenseTx(id: string, amount: number): PettyCashTransaction {
  return {
    id,
    date: new Date('2026-01-05'),
    description: 'Gasto operativo',
    amount,
    type: 'expense',
    category: 'Suministros',
    requester: 'Iris',
    custodianId: IRIS_ID,
    status: 'approved',
    weekNumber: '2026-W01',
  };
}

describe('pettyCashMetaReconcile', () => {
  it('reconstruye dotación desde transacción fund_delivery cuando falta meta', () => {
    const transactions = [fundDeliveryTx(), expenseTx('e1', 100)];
    const out = reconcilePettyCashMeta({
      meta: { weekClosures: [], weekPreClosures: [], fundDeliveries: [] },
      transactions,
      users: [irisUser],
      globalFundLimit: 1000,
    });
    const delivery = findFundDeliveryForWeek(IRIS_ID, '2026-W01', out.fundDeliveries);
    expect(delivery).toBeDefined();
    expect(delivery?.deliveredAmount).toBe(800);
    expect(delivery?.id).toMatch(/^recon-fd-/);
  });

  it('caso Iris W01: meta vacío con +800 y gastos no deja saldo negativo', () => {
    const expenses = [
      expenseTx('e1', 120.4),
      expenseTx('e2', 89),
      expenseTx('e3', 150),
      expenseTx('e4', 80),
      expenseTx('e5', 100),
      expenseTx('e6', 50),
      expenseTx('e7', 50),
      expenseTx('e8', 50),
      expenseTx('e9', 50),
      expenseTx('e10', 50),
      expenseTx('e11', 50),
    ];
    const totalExpenses = expenses.reduce((s, t) => s + t.amount, 0);
    expect(totalExpenses).toBe(839.4);

    const w02Activity: PettyCashTransaction = {
      id: 'w02-e1',
      date: new Date('2026-01-12'),
      description: 'Gasto semana 2',
      amount: 20,
      type: 'expense',
      category: 'Suministros',
      requester: 'Iris',
      custodianId: IRIS_ID,
      status: 'approved',
      weekNumber: '2026-W02',
    };

    const transactions = [fundDeliveryTx(), ...expenses, w02Activity];
    const out = reconcilePettyCashMeta({
      meta: { weekClosures: [], weekPreClosures: [], fundDeliveries: [] },
      transactions,
      users: [irisUser],
      globalFundLimit: 1000,
    });

    expect(findFundDeliveryForWeek(IRIS_ID, '2026-W01', out.fundDeliveries)).toBeDefined();
    expect(isWeekClosed(IRIS_ID, '2026-W01', out.weekClosures)).toBe(true);

    const balance = getPettyCashWeekBalance(
      transactions,
      IRIS_ID,
      '2026-W01',
      out.weekClosures,
      800,
      out.fundDeliveries,
      { suggested: 0, consumed: false, availableSuggested: 0 }
    );
    expect(balance).not.toBeCloseTo(-839.4, 2);
    expect(balance).toBeCloseTo(-39.4, 2);
  });

  it('incluye saldo de apertura (arrastre) al reconstruir dotación de periodo', () => {
    const transactions = [fundDeliveryTx(), expenseTx('e1', 100)];
    const out = reconcilePettyCashMeta({
      meta: { weekClosures: [], weekPreClosures: [], fundDeliveries: [] },
      transactions,
      users: [irisWithOpeningCarry],
      globalFundLimit: 1000,
    });
    const delivery = findFundDeliveryForWeek(IRIS_ID, '2026-W01', out.fundDeliveries);
    expect(delivery?.isPeriodOpening).toBe(true);
    expect(delivery?.openingCarryAmount).toBeCloseTo(54.05, 2);

    const opening = getPettyCashWeekBalance(
      transactions,
      IRIS_ID,
      '2026-W01',
      out.weekClosures,
      800,
      out.fundDeliveries,
      { suggested: 54.05, consumed: true, availableSuggested: 0 }
    );
    expect(opening).toBeCloseTo(754.05, 2);
  });

  it('merge une KV y SQL sin perder registros distintos por semana', () => {
    const kv = {
      weekClosures: [],
      weekPreClosures: [],
      fundDeliveries: [
        {
          id: 'd-kv',
          custodianId: 'u1',
          weekNumber: '2026-W01',
          configuredAmount: 500,
          deliveredAmount: 500,
          deliveredAt: '2026-01-01',
          deliveredByUserId: 'a',
        },
      ],
    };
    const sql = {
      weekClosures: [
        {
          id: 'c-sql',
          custodianId: 'u1',
          weekNumber: '2026-W01',
          closedAt: '2026-01-08',
          openingFund: 500,
          expensesTotal: 100,
          closingBalance: 400,
          carriedForward: 400,
        },
      ],
      weekPreClosures: [],
      fundDeliveries: [],
    };
    const merged = mergePettyCashMetaPayloads(kv, sql);
    expect(merged.fundDeliveries).toHaveLength(1);
    expect(merged.weekClosures).toHaveLength(1);
    expect(merged.fundDeliveries[0]?.id).toBe('d-kv');
    expect(merged.weekClosures[0]?.id).toBe('c-sql');
  });

  it('no vuelve a inferir un cierre si la semana fue reabierta', () => {
    const w02Activity: PettyCashTransaction = {
      id: 'w02-e1',
      date: new Date('2026-01-12'),
      description: 'Gasto semana 2',
      amount: 20,
      type: 'expense',
      category: 'Suministros',
      requester: 'Iris',
      custodianId: IRIS_ID,
      status: 'approved',
      weekNumber: '2026-W02',
    };
    const transactions = [fundDeliveryTx(), expenseTx('e1', 100), w02Activity];
    const withoutReopen = reconcilePettyCashMeta({
      meta: { weekClosures: [], weekPreClosures: [], fundDeliveries: [] },
      transactions,
      users: [irisUser],
      globalFundLimit: 1000,
    });
    expect(isWeekClosed(IRIS_ID, '2026-W01', withoutReopen.weekClosures)).toBe(true);

    const out = reconcilePettyCashMeta({
      meta: {
        weekClosures: [],
        weekPreClosures: [],
        fundDeliveries: [],
        weekReopens: [
          {
            id: 'reopen-iris-quintero-2026-W01',
            custodianId: IRIS_ID,
            weekNumber: '2026-W01',
            reopenedAt: '2026-01-13T12:00:00.000Z',
            reason: 'Corregir un gasto mal cargado',
          },
        ],
      },
      transactions,
      users: [irisUser],
      globalFundLimit: 1000,
    });
    expect(isWeekClosed(IRIS_ID, '2026-W01', out.weekClosures)).toBe(false);
    expect(out.weekReopens).toHaveLength(1);
  });

  it('el merge respeta la reapertura y no restaura el cierre remoto', () => {
    const remote = {
      weekClosures: [
        {
          id: 'c-remote',
          custodianId: IRIS_ID,
          weekNumber: '2026-W01',
          closedAt: '2026-01-10T10:00:00.000Z',
          openingFund: 800,
          expensesTotal: 100,
          closingBalance: 700,
          carriedForward: 700,
        },
      ],
      weekPreClosures: [],
      fundDeliveries: [],
    };
    const local = {
      weekClosures: [],
      weekPreClosures: [],
      fundDeliveries: [],
      weekReopens: [
        {
          id: 'reopen-iris-quintero-2026-W01',
          custodianId: IRIS_ID,
          weekNumber: '2026-W01',
          reopenedAt: '2026-01-13T12:00:00.000Z',
        },
      ],
    };
    const merged = mergePettyCashMetaPayloads(local, remote);
    expect(merged.weekClosures).toHaveLength(0);
    expect(merged.weekReopens).toHaveLength(1);
  });

  it('no duplica dotación si ya existe en meta', () => {
    const existing = {
      id: 'd-real',
      custodianId: IRIS_ID,
      weekNumber: '2026-W01',
      configuredAmount: 800,
      deliveredAmount: 800,
      deliveredAt: '2026-01-02',
      deliveredByUserId: 'admin',
    };
    const transactions = [fundDeliveryTx()];
    const out = reconcilePettyCashMeta({
      meta: {
        weekClosures: [],
        weekPreClosures: [],
        fundDeliveries: [existing],
      },
      transactions,
      users: [irisUser],
      globalFundLimit: 1000,
    });
    expect(out.fundDeliveries).toHaveLength(1);
    expect(out.fundDeliveries[0]?.id).toBe('d-real');
  });

  it('recalcula un cierre automático que repitió el arrastre inicial tras una semana sin dotación', () => {
    const transactions: PettyCashTransaction[] = [
      expenseTx('e6', 1293.31),
      fundDeliveryTx({ id: 'fd7', amount: 1000, weekNumber: '2026-W07', date: new Date('2026-02-15') }),
      expenseTx('e7', 915.89),
    ];
    transactions[0] = { ...transactions[0], weekNumber: '2026-W06', date: new Date('2026-02-08') };
    transactions[2] = { ...transactions[2], weekNumber: '2026-W07', date: new Date('2026-02-16') };

    const out = reconcilePettyCashMeta({
      meta: {
        weekClosures: [
          {
            id: 'pcw-w06',
            custodianId: IRIS_ID,
            weekNumber: '2026-W06',
            closedAt: '2026-11-05',
            openingFund: 1509.72,
            expensesTotal: 1293.31,
            closingBalance: 216.41,
            carriedForward: 216.41,
          },
          {
            id: 'recon-cl-iris-quintero-2026-W07',
            custodianId: IRIS_ID,
            weekNumber: '2026-W07',
            closedAt: '2026-10-20',
            openingFund: 1555.01,
            expensesTotal: 915.89,
            closingBalance: 639.12,
            carriedForward: 639.12,
          },
        ],
        weekPreClosures: [],
        fundDeliveries: [
          {
            id: 'recon-fd-fd7',
            custodianId: IRIS_ID,
            weekNumber: '2026-W07',
            configuredAmount: 1000,
            deliveredAmount: 1000,
            deliveredAt: '2026-02-15',
            deliveredByUserId: 'system-reconcile',
            isPeriodOpening: true,
            openingCarryAmount: 555.01,
          },
        ],
      },
      transactions,
      users: [{ ...irisWithOpeningCarry, pettyCashLimit: 1000 }],
      globalFundLimit: 1000,
    });

    const week7 = out.weekClosures.find((c) => c.weekNumber === '2026-W07');
    expect(week7?.openingFund).toBeCloseTo(1216.41, 2);
    expect(week7?.carriedForward).toBeCloseTo(300.52, 2);
    const week6 = out.weekClosures.find((c) => c.id === 'pcw-w06');
    expect(week6?.carriedForward).toBeCloseTo(216.41, 2);
  });
});

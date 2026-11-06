import { describe, expect, it } from 'vitest';
import { getWeekOpeningBreakdown } from './pettyCashWeekOpening';
import { getPettyCashWeekBalance } from './pettyCashBalance';
import type { PettyCashFundDelivery, PettyCashTransaction, PettyCashWeekClosure } from '../types';

const CUST = 'user-iris';

describe('getWeekOpeningBreakdown', () => {
  it('apertura de periodo sin cierre previo: arrastre config + dotación pendiente', () => {
    const b = getWeekOpeningBreakdown(CUST, '2026-W01', [], [], 800, {
      suggested: 54.05,
      consumed: false,
      availableSuggested: 54.05,
    });
    expect(b.isPeriodOpeningWeek).toBe(true);
    expect(b.carryFromPrevious).toBe(54.05);
    expect(b.fundDeliveryAmount).toBe(0);
    expect(b.openingTotal).toBe(54.05);
    expect(b.deliveryPending).toBe(true);
    expect(b.requiresFundDelivery).toBe(true);
  });

  it('apertura de periodo con dotación confirmada: arrastre + fondo fijo', () => {
    const deliveries: PettyCashFundDelivery[] = [
      {
        id: 'd0',
        custodianId: CUST,
        weekNumber: '2026-W01',
        configuredAmount: 800,
        deliveredAmount: 800,
        openingCarryAmount: 54.05,
        isPeriodOpening: true,
        deliveredAt: '2026-01-02',
        deliveredByUserId: 'aud-1',
      },
    ];
    const b = getWeekOpeningBreakdown(CUST, '2026-W01', [], deliveries, 800, {
      suggested: 54.05,
      consumed: false,
      availableSuggested: 54.05,
    });
    expect(b.openingTotal).toBe(854.05);
    expect(b.deliveryPending).toBe(false);
  });

  it('semana 2 tras cierre con arrastre: solo arrastre hasta dotación', () => {
    const closures: PettyCashWeekClosure[] = [
      {
        id: 'c1',
        custodianId: CUST,
        weekNumber: '2026-W01',
        closedAt: '2026-01-10',
        openingFund: 854.05,
        expensesTotal: 774.05,
        closingBalance: 80,
        carriedForward: 80,
      },
    ];
    const b = getWeekOpeningBreakdown(CUST, '2026-W02', closures, [], 800);
    expect(b.carryFromPrevious).toBe(80);
    expect(b.fundDeliveryAmount).toBe(0);
    expect(b.openingTotal).toBe(80);
    expect(b.deliveryPending).toBe(true);
    expect(b.requiresFundDelivery).toBe(true);
  });

  it('semana 2 con dotación confirmada: arrastre + entrega', () => {
    const closures: PettyCashWeekClosure[] = [
      {
        id: 'c1',
        custodianId: CUST,
        weekNumber: '2026-W01',
        closedAt: '2026-01-10',
        openingFund: 500,
        expensesTotal: 420,
        closingBalance: 80,
        carriedForward: 80,
      },
    ];
    const deliveries: PettyCashFundDelivery[] = [
      {
        id: 'd1',
        custodianId: CUST,
        weekNumber: '2026-W02',
        configuredAmount: 500,
        deliveredAmount: 500,
        deliveredAt: '2026-01-12',
        deliveredByUserId: 'aud-1',
      },
    ];
    const b = getWeekOpeningBreakdown(CUST, '2026-W02', closures, deliveries, 500);
    expect(b.openingTotal).toBe(580);
    expect(b.deliveryPending).toBe(false);
  });

  it('cierre con saldo 0: semana siguiente pendiente de dotación sin arrastre', () => {
    const closures: PettyCashWeekClosure[] = [
      {
        id: 'c1',
        custodianId: CUST,
        weekNumber: '2026-W01',
        closedAt: '2026-01-10',
        openingFund: 500,
        expensesTotal: 500,
        closingBalance: 0,
        carriedForward: 0,
      },
    ];
    const b = getWeekOpeningBreakdown(CUST, '2026-W02', closures, [], 500);
    expect(b.carryFromPrevious).toBe(0);
    expect(b.openingTotal).toBe(0);
    expect(b.deliveryPending).toBe(true);
  });

  it('semana sin dotación sigue con el saldo anterior y no repite el arrastre inicial', () => {
    const closures: PettyCashWeekClosure[] = [
      {
        id: 'pcw-w06',
        custodianId: CUST,
        weekNumber: '2026-W06',
        closedAt: '2026-11-05',
        openingFund: 1509.72,
        expensesTotal: 1293.31,
        closingBalance: 216.41,
        carriedForward: 216.41,
      },
    ];
    const deliveries: PettyCashFundDelivery[] = [
      {
        id: 'recon-fd-w07',
        custodianId: CUST,
        weekNumber: '2026-W07',
        configuredAmount: 1000,
        deliveredAmount: 1000,
        deliveredAt: '2026-10-20',
        deliveredByUserId: 'system-reconcile',
        isPeriodOpening: true,
        openingCarryAmount: 555.01,
      },
    ];
    const transactions: PettyCashTransaction[] = [
      {
        id: 'e6',
        date: new Date('2026-02-08'),
        description: 'Gasto semana 6',
        amount: 1293.31,
        type: 'expense',
        category: 'Suministros',
        requester: 'Wendy',
        custodianId: CUST,
        status: 'approved',
        weekNumber: '2026-W06',
      },
      {
        id: 'fd7',
        date: new Date('2026-02-15'),
        description: 'Dotación semanal de fondo fijo',
        amount: 1000,
        type: 'income',
        incomeSubtype: 'fund_delivery',
        category: 'Dotación semanal de fondo fijo',
        requester: 'Auditoría',
        custodianId: CUST,
        status: 'approved',
        weekNumber: '2026-W07',
      },
      {
        id: 'e7',
        date: new Date('2026-02-16'),
        description: 'Gasto semana 7',
        amount: 915.89,
        type: 'expense',
        category: 'Suministros',
        requester: 'Wendy',
        custodianId: CUST,
        status: 'approved',
        weekNumber: '2026-W07',
      },
    ];
    const week7 = getWeekOpeningBreakdown(CUST, '2026-W07', closures, deliveries, 1000, {
      suggested: 555.01,
      consumed: true,
      availableSuggested: 0,
    }, transactions);
    expect(week7.isPeriodOpeningWeek).toBe(false);
    expect(week7.carryFromPrevious).toBeCloseTo(216.41, 2);
    expect(week7.openingTotal).toBeCloseTo(1216.41, 2);

    const balance7 = getPettyCashWeekBalance(
      transactions,
      CUST,
      '2026-W07',
      closures,
      1000,
      deliveries,
      { suggested: 555.01, consumed: true, availableSuggested: 0 }
    );
    expect(balance7).toBeCloseTo(300.52, 2);

    const staleWeek7: PettyCashWeekClosure = {
      id: 'recon-cl-user-iris-2026-W07',
      custodianId: CUST,
      weekNumber: '2026-W07',
      closedAt: '2026-10-20',
      openingFund: 1555.01,
      expensesTotal: 915.89,
      closingBalance: 639.12,
      carriedForward: 639.12,
    };
    const week8 = getWeekOpeningBreakdown(
      CUST,
      '2026-W08',
      [...closures, staleWeek7],
      [
        ...deliveries,
        {
          id: 'recon-fd-w08',
          custodianId: CUST,
          weekNumber: '2026-W08',
          configuredAmount: 1000,
          deliveredAmount: 1000,
          deliveredAt: '2026-10-28',
          deliveredByUserId: 'system-reconcile',
          isPeriodOpening: true,
          openingCarryAmount: 555.01,
        },
      ],
      1000,
      { suggested: 555.01, consumed: true, availableSuggested: 0 },
      [
        ...transactions,
        {
          id: 'fd8',
          date: new Date('2026-02-22'),
          description: 'Dotación semanal de fondo fijo',
          amount: 1000,
          type: 'income',
          incomeSubtype: 'fund_delivery',
          category: 'Dotación semanal de fondo fijo',
          requester: 'Auditoría',
          custodianId: CUST,
          status: 'approved',
          weekNumber: '2026-W08',
        },
      ]
    );
    expect(week8.carryFromPrevious).toBeCloseTo(300.52, 2);
    expect(week8.openingTotal).toBeCloseTo(1300.52, 2);
  });
});

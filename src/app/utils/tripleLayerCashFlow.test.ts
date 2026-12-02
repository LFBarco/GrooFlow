import { describe, expect, it } from 'vitest';
import {
  buildTripleLayerDailyMatrix,
  cellStorageKey,
  convertToPen,
} from './tripleLayerCashFlow';
import type { ConfigStructure } from '../data/initialData';
import type { Invoice, Subscription } from '../components/treasury/types';

const TEST_CONFIG: ConfigStructure = {
  'SERV. BASICOS': {
    type: 'expense',
    subcategories: [
      {
        id: 'sub-luz',
        name: 'LUZ',
        concepts: [{ id: 'c-luz-sb', name: 'Luz San Borja', flexibility: 'fixed' }],
      },
      {
        id: 'sub-alq',
        name: 'ALQUILERES',
        concepts: [
          { id: 'c-alq-ch', name: 'Alquiler Chavez', flexibility: 'fixed' },
          { id: 'c-alq-sb', name: 'Alquiler San Borja', flexibility: 'fixed' },
        ],
      },
    ],
  },
};

describe('tripleLayerCashFlow — USD, subcategoría exacta y suscripciones', () => {
  it('convierte USD a PEN usando TC pactado o TC global', () => {
    expect(convertToPen(1000, 'PEN', undefined, 3.8)).toBe(1000);
    expect(convertToPen(1000, 'USD', undefined, 3.8)).toBe(3800);
    expect(convertToPen(1000, 'USD', 3.72, 3.8)).toBe(3720);
  });

  it('proyecta automáticamente una suscripción USD en la subcategoría y concepto exactos (no el primero)', () => {
    const sub: Subscription = {
      id: 'sub-alq-sb',
      name: 'Alquiler sede San Borja',
      providerName: 'Inmobiliaria XYZ',
      amount: 5000,
      currency: 'USD',
      frequency: 'monthly',
      dayOfMonth: 5,
      category: 'SERV. BASICOS',
      subcategory: 'ALQUILERES',
      concept: 'Alquiler San Borja',
      active: true,
      autoGenerate: true,
      nextDueDate: new Date(2026, 11, 5),
    };

    const matrix = buildTripleLayerDailyMatrix({
      config: TEST_CONFIG,
      transactions: [],
      treasuryInvoices: [],
      treasurySubscriptions: [sub],
      exchangeRateUsdToPen: 3.75,
      monthAnchor: new Date(2026, 11, 1),
      TODAY: new Date(2026, 11, 2),
      applyDefaultDayEstimates: false,
    });

    const exactKey = cellStorageKey('SERV. BASICOS', 'ALQUILERES', 'Alquiler San Borja', new Date(2026, 11, 5));
    const wrongFirstKey = cellStorageKey('SERV. BASICOS', 'LUZ', 'Luz San Borja', new Date(2026, 11, 5));

    expect(matrix.get(exactKey)?.PROJ).toBe(18750);
    expect(matrix.get(wrongFirstKey)).toBeUndefined();
  });

  it('no duplica una suscripción si ya existe una factura generada o pagada de ese mes', () => {
    const sub: Subscription = {
      id: 'sub-alq-sb',
      name: 'Alquiler sede San Borja',
      providerName: 'Inmobiliaria XYZ',
      amount: 5000,
      currency: 'USD',
      frequency: 'monthly',
      dayOfMonth: 5,
      category: 'SERV. BASICOS',
      subcategory: 'ALQUILERES',
      concept: 'Alquiler San Borja',
      active: true,
      autoGenerate: true,
      nextDueDate: new Date(2026, 11, 5),
    };

    const paidInvoice: Invoice = {
      id: 'inv-1',
      providerName: 'Inmobiliaria XYZ',
      providerRuc: '20123456789',
      amount: 5000,
      currency: 'USD',
      exchangeRate: 3.74,
      issueDate: new Date(2026, 11, 1),
      dueDate: new Date(2026, 11, 5),
      tentativePaymentDate: new Date(2026, 11, 5),
      category: 'SERV. BASICOS',
      subcategory: 'ALQUILERES',
      concept: 'Alquiler San Borja',
      subscriptionId: 'sub-alq-sb',
      status: 'paid',
      branchId: 'San Borja',
      description: 'Alquiler Dic',
      documentType: 'Servicio',
      documentNumber: 'REC-12-5',
    };

    const matrix = buildTripleLayerDailyMatrix({
      config: TEST_CONFIG,
      transactions: [],
      treasuryInvoices: [paidInvoice],
      treasurySubscriptions: [sub],
      exchangeRateUsdToPen: 3.75,
      monthAnchor: new Date(2026, 11, 1),
      TODAY: new Date(2026, 11, 6),
      applyDefaultDayEstimates: false,
    });

    const exactKey = cellStorageKey('SERV. BASICOS', 'ALQUILERES', 'Alquiler San Borja', new Date(2026, 11, 5));
    expect(matrix.get(exactKey)?.REAL).toBe(18700);
    expect(matrix.get(exactKey)?.PROJ).toBeUndefined();
  });

  it('evita doble conteo cuando una factura pagada ya generó su Transaction con sourceTreasuryInvoiceId', () => {
    const paidInvoice: Invoice = {
      id: 'inv-paid-99',
      providerName: 'Inmobiliaria XYZ',
      providerRuc: '20123456789',
      amount: 5000,
      currency: 'USD',
      exchangeRate: 3.74,
      issueDate: new Date(2026, 11, 2),
      dueDate: new Date(2026, 11, 2),
      tentativePaymentDate: new Date(2026, 11, 2),
      category: 'SERV. BASICOS',
      subcategory: 'ALQUILERES',
      concept: 'Alquiler San Borja',
      status: 'paid',
      branchId: 'San Borja',
      description: 'Alquiler Dic',
      documentType: 'Servicio',
      documentNumber: 'REC-12-2',
    };

    const matrix = buildTripleLayerDailyMatrix({
      config: TEST_CONFIG,
      transactions: [
        {
          id: 'tx-from-inv-99',
          amount: 18700,
          type: 'expense',
          category: 'SERV. BASICOS',
          subcategory: 'ALQUILERES',
          concept: 'Alquiler San Borja',
          description: 'Pago Tesorería',
          date: new Date(2026, 11, 2),
          sourceTreasuryInvoiceId: 'inv-paid-99',
        },
      ],
      treasuryInvoices: [paidInvoice],
      treasurySubscriptions: [],
      exchangeRateUsdToPen: 3.75,
      monthAnchor: new Date(2026, 11, 1),
      TODAY: new Date(2026, 11, 2),
      applyDefaultDayEstimates: false,
    });

    const exactKey = cellStorageKey('SERV. BASICOS', 'ALQUILERES', 'Alquiler San Borja', new Date(2026, 11, 2));
    // Debe contarse una sola vez (18700) y en capa REAL aunque se pagó hoy
    expect(matrix.get(exactKey)?.REAL).toBe(18700);
    expect(matrix.get(exactKey)?.PROJ).toBeUndefined();
  });
});

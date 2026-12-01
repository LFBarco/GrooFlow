import { describe, expect, it } from 'vitest';

import {
  listProviderPettyMotivos,
  normalizeProviderPettyExpenseLines,
  resolvePettyExpenseAccountByMotivo,
} from './providerPettyExpense';

describe('providerPettyExpense', () => {
  it('deduplica motivo×área legacy y conserva cuenta', () => {
    const out = normalizeProviderPettyExpenseLines([
      {
        id: '1',
        commercialCategory: 'Farmacia',
        commercialArea: 'Logística',
        defaultAccountingAccount: undefined,
      },
      {
        id: '2',
        commercialCategory: 'Farmacia',
        commercialArea: 'Administración',
        defaultAccountingAccount: '651010101',
      },
      {
        id: '3',
        commercialCategory: 'Insumos',
        commercialArea: 'Operaciones',
        defaultAccountingAccount: '631010101',
      },
    ]);
    expect(out).toHaveLength(2);
    expect(out.find((l) => l.commercialCategory === 'Farmacia')?.defaultAccountingAccount).toBe(
      '651010101'
    );
    expect(out.every((l) => !l.commercialArea)).toBe(true);
  });

  it('resuelve cuenta solo por motivo', () => {
    const lines = normalizeProviderPettyExpenseLines([
      {
        id: '1',
        commercialCategory: 'Farmacia',
        commercialArea: 'Logística',
        defaultAccountingAccount: '651010101',
      },
    ]);
    expect(resolvePettyExpenseAccountByMotivo(lines, 'farmacia')).toBe('651010101');
    expect(resolvePettyExpenseAccountByMotivo(lines, 'Otro')).toBeUndefined();
    expect(listProviderPettyMotivos(lines)).toEqual(['Farmacia']);
  });
});

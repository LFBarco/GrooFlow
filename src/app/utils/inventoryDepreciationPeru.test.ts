import { describe, expect, it } from 'vitest';
import {
  calculateStraightLineDepreciation,
  defaultDepreciationClassForCategory,
  getPeruDepreciationClass,
} from './inventoryDepreciationPeru';

describe('inventoryDepreciationPeru', () => {
  it('mapea categorías clínicas a maquinaria y equipo 10%', () => {
    expect(defaultDepreciationClassForCategory('imagen')).toBe('maq_equipo');
    expect(getPeruDepreciationClass('maq_equipo')?.annualPct).toBe(10);
  });

  it('calcula línea recta desde el mes de compra', () => {
    const r = calculateStraightLineDepreciation({
      purchaseValue: 12000,
      purchaseDate: '2025-01-15',
      annualPct: 10,
      asOf: new Date(2026, 0, 15), // ene 2026 → 13 meses
    });
    expect(r.monthsElapsed).toBe(13);
    expect(r.accumulatedDepreciation).toBeCloseTo(1300, 0);
    expect(r.bookValue).toBeCloseTo(10700, 0);
  });

  it('no deja valor negativo al completar vida útil', () => {
    const r = calculateStraightLineDepreciation({
      purchaseValue: 1000,
      purchaseDate: '2010-01-01',
      annualPct: 25,
      asOf: new Date(2026, 5, 1),
    });
    expect(r.fullyDepreciated).toBe(true);
    expect(r.bookValue).toBe(0);
    expect(r.accumulatedDepreciation).toBe(1000);
  });
});

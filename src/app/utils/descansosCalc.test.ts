import { describe, expect, it } from 'vitest';
import { calendarDays, daysByYear, splitTramos, uniqueDays } from './descansosCalc';

describe('descansosCalc', () => {
  it('caso 1: descanso de 5 días', () => {
    expect(calendarDays('2026-01-10', '2026-01-14')).toBe(5);
  });

  it('caso 2: 15 + 7 = 20 empleador y 2 desde día 21', () => {
    expect(splitTramos(15, 7)).toMatchObject({ empleador: 20, desdeDia21: 2, total: 22 });
  });

  it('caso 3: 20 acumulados + 4 = 4 desde día 21', () => {
    expect(splitTramos(20, 4).desdeDia21).toBe(4);
  });

  it('caso 4: 29 dic a 3 ene reparte 3 y 3', () => {
    expect(daysByYear([{ start: '2026-12-29', end: '2027-01-03' }])).toEqual({ 2026: 3, 2027: 3 });
  });

  it('caso 5: no duplica días superpuestos', () => {
    expect(
      uniqueDays([
        { start: '2026-03-01', end: '2026-03-05' },
        { start: '2026-03-03', end: '2026-03-07' },
      ])
    ).toBe(7);
  });

  it('caso 6: una cita no suma días de incapacidad', () => {
    expect(uniqueDays([])).toBe(0);
  });

  it('caso 7: particular después de 20 días', () => {
    expect(splitTramos(20, 3).desdeDia21).toBe(3);
  });
});

import { describe, expect, it } from 'vitest';
import { buildScheduleSbs } from './prestamosScheduleSbs';

/** Réplica de la lógica de corte del modal (bloqueos consecutivos desde el inicio). */
function lastConsecutiveLockedIndex(rows: { locked?: boolean }[]): number {
  let cut = -1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]?.locked) cut = i;
    else break;
  }
  return cut;
}

describe('tramo libre tras filas bloqueadas (reprogramación)', () => {
  it('corta en la última locked consecutiva desde el inicio', () => {
    expect(lastConsecutiveLockedIndex([{ locked: true }, { locked: true }, { locked: false }])).toBe(1);
    expect(lastConsecutiveLockedIndex([{ locked: false }, { locked: true }])).toBe(-1);
    expect(lastConsecutiveLockedIndex([])).toBe(-1);
  });

  it('recalcula solo el tramo restante desde saldo reprogramado (cierra en 0)', () => {
    const rows = buildScheduleSbs({
      monto: 350000,
      saldoInicialCorte: 334247.05,
      tasaAnual: 15,
      plazoMeses: 33,
      fechaDesembolso: '2024-02-07',
      fechaUltimoVencimientoPrevio: '2024-05-07',
      fechaPrimeraCuota: '2024-06-07',
      periodoGraciaMeses: 0,
      reglaVencimiento: 'fijo',
      tasaSeguroMensual: 0.0075,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });
    expect(rows).toHaveLength(33);
    expect(rows[0]?.dias).toBe(31);
    expect(rows[0]?.saldoInicio).toBe(334247.05);
    expect(rows[0]?.cuota).toBe(rows[1]?.cuota);
    expect(rows[0]?.cuota).toBeGreaterThan(10000);
    expect(rows[rows.length - 1]?.saldoCapital).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import type { Prestamo } from '../types/prestamos';
import type { Transaction } from '../types';
import {
  prestamoCuotaTransactionId,
  removePrestamoCashFlowTransactions,
  syncPrestamoCashFlowTransactions,
} from './prestamosCashFlowSync';

const basePrestamo = {
  id: '12',
  nroCredito: 100,
  estado: 'ACTIVO',
  motivo: 'Capital',
  nombre: 'BCP Working',
  tipo: 'TERCEROS',
  plazoMeses: 2,
  plazo: '2 MESES',
  tasaAnual: 20,
  monto: 10000,
  moneda: 'SOLES',
  cuotasPagadas: 0,
  cuotasPendientes: 2,
  saldoCapital: 10000,
  totalCuotas: 5000,
  totalInteres: 0,
  totalAmortizacion: 0,
  cashFlowSync: true,
  cashFlowCategory: 'Préstamos',
  cashFlowConcept: '(1) PRESTAMOS BCP',
  cuotas: [
    {
      id: '1',
      prestamoId: '12',
      nroCuota: 1,
      fechaVencimiento: '2026-02-02',
      mesVencimiento: 'Febrero',
      anio: 2026,
      saldoCapital: 5000,
      amortizacion: 5000,
      interes: 100,
      seguroDesgravamen: 0,
      cuota: 5100,
      pagado: false,
    },
    {
      id: '2',
      prestamoId: '12',
      nroCuota: 2,
      fechaVencimiento: '2026-03-02',
      mesVencimiento: 'Marzo',
      anio: 2026,
      saldoCapital: 0,
      amortizacion: 5000,
      interes: 80,
      seguroDesgravamen: 0,
      cuota: 5080,
      pagado: true,
    },
  ],
} as Prestamo;

describe('prestamosCashFlowSync', () => {
  it('genera egresos idempotentes por cuota', () => {
    const next = syncPrestamoCashFlowTransactions([], basePrestamo);
    expect(next).toHaveLength(2);
    expect(next[0]?.id).toBe(prestamoCuotaTransactionId('12', 1));
    expect(next[0]?.category).toBe('Préstamos');
    expect(next[0]?.concept).toBe('(1) PRESTAMOS BCP');
    expect(next[0]?.amount).toBe(5100);
    expect(next[1]?.description).toContain('PAGADO');
  });

  it('reemplaza filas previas del mismo crédito sin tocar otras', () => {
    const other: Transaction = {
      id: 'tx-other',
      amount: 50,
      type: 'expense',
      category: 'Planilla',
      description: 'otro',
      date: new Date(2026, 0, 1),
    };
    const first = syncPrestamoCashFlowTransactions([other], basePrestamo);
    const second = syncPrestamoCashFlowTransactions(first, {
      ...basePrestamo,
      cuotas: [
        {
          ...basePrestamo.cuotas[0]!,
          cuota: 5200,
        },
      ],
    });
    expect(second.find((t) => t.id === 'tx-other')).toBeTruthy();
    expect(second.filter((t) => String(t.id).startsWith('prestamo-cf-12-'))).toHaveLength(1);
    expect(second.find((t) => t.id === prestamoCuotaTransactionId('12', 1))?.amount).toBe(5200);
  });

  it('quita egresos si sync está apagado', () => {
    const seeded = syncPrestamoCashFlowTransactions([], basePrestamo);
    const cleared = syncPrestamoCashFlowTransactions(seeded, {
      ...basePrestamo,
      cashFlowSync: false,
    });
    expect(cleared).toHaveLength(0);
    expect(removePrestamoCashFlowTransactions(seeded, '12')).toHaveLength(0);
  });
});

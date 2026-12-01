import type { ConfigStructure } from '../data/initialData';
import { getSubcategories } from '../data/initialData';
import type { Prestamo } from '../types/prestamos';
import type { Transaction } from '../types';

export const PRESTAMO_CF_ID_PREFIX = 'prestamo-cf-';

export type CashFlowExpenseConceptOption = {
  key: string;
  category: string;
  subcategory?: string;
  concept: string;
  label: string;
};

export function prestamoCuotaTransactionId(prestamoId: string, nroCuota: number): string {
  return `${PRESTAMO_CF_ID_PREFIX}${prestamoId}-c${nroCuota}`;
}

export function prestamoCashFlowIdPrefix(prestamoId: string): string {
  return `${PRESTAMO_CF_ID_PREFIX}${prestamoId}-`;
}

export function listExpenseCashFlowConcepts(config: ConfigStructure): CashFlowExpenseConceptOption[] {
  const out: CashFlowExpenseConceptOption[] = [];
  for (const [category, catDef] of Object.entries(config)) {
    if (catDef?.type !== 'expense') continue;
    for (const sub of getSubcategories(catDef, category)) {
      const isLegacyFlat = sub.id === 'general' && sub.name === category;
      for (const concept of sub.concepts ?? []) {
        const name = (concept.name || '').trim();
        if (!name) continue;
        const subcategory = isLegacyFlat ? undefined : sub.name;
        const key = `${category}||${subcategory || ''}||${name}`;
        out.push({
          key,
          category,
          subcategory,
          concept: name,
          label: subcategory ? `${category} › ${subcategory} › ${name}` : `${category} › ${name}`,
        });
      }
    }
  }
  return out.sort((a, b) => {
    const ap = a.category === 'Préstamos' ? 0 : 1;
    const bp = b.category === 'Préstamos' ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return a.label.localeCompare(b.label, 'es');
  });
}

function parseYmdLocal(ymd: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Quita del flujo todas las transacciones generadas por un préstamo. */
export function removePrestamoCashFlowTransactions(
  existing: Transaction[],
  prestamoId: string
): Transaction[] {
  const prefix = prestamoCashFlowIdPrefix(prestamoId);
  return existing.filter((t) => !String(t.id).startsWith(prefix));
}

/**
 * Sincroniza cuotas del préstamo → egresos del flujo de caja (idempotente por id).
 * Si sync está apagado o falta concepto, elimina las filas de ese crédito.
 */
export function syncPrestamoCashFlowTransactions(
  existing: Transaction[],
  prestamo: Prestamo
): Transaction[] {
  const without = removePrestamoCashFlowTransactions(existing, prestamo.id);
  const syncOn = prestamo.cashFlowSync === true;
  const concept = (prestamo.cashFlowConcept || '').trim();
  const category = (prestamo.cashFlowCategory || 'Préstamos').trim() || 'Préstamos';
  if (!syncOn || !concept || !prestamo.cuotas?.length) {
    return without;
  }

  const subcategory = (prestamo.cashFlowSubcategory || '').trim() || undefined;
  const generated: Transaction[] = prestamo.cuotas.map((c) => {
    const paid = c.pagado === true;
    return {
      id: prestamoCuotaTransactionId(prestamo.id, c.nroCuota),
      amount: Math.max(0, Number(c.cuota) || 0),
      type: 'expense',
      category,
      subcategory,
      concept,
      description: `Préstamo N° ${prestamo.nroCredito} · ${prestamo.nombre} · cuota ${c.nroCuota}${
        paid ? ' · PAGADO' : ''
      }`,
      date: parseYmdLocal(c.fechaVencimiento || ''),
      currency: prestamo.moneda === 'DOLARES' ? 'USD' : 'PEN',
      reference: `PRESTAMO-${prestamo.id}-C${c.nroCuota}`,
    };
  });

  return [...generated, ...without];
}

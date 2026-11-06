import type { ExtornoEstado } from '../types/extornos';

export const EXTORNO_ESTADO_LABEL: Record<ExtornoEstado, string> = {
  borrador: 'Borrador',
  enviado: 'Enviado a auditoría',
  observado: 'Observado',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  pagado: 'Pagado',
  anulado: 'Anulado',
};

export const EXTORNO_ESTADO_TONE: Record<ExtornoEstado, string> = {
  borrador: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  enviado: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  observado: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  aprobado: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  rechazado: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
  pagado: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  anulado: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

export const EXTORNO_METODO_LABEL: Record<string, string> = {
  transferencia: 'Transferencia',
  visa: 'Visa',
  efectivo: 'Efectivo',
  otro: 'Otro',
};

export function formatExtornoMoney(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '—';
  return `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatExtornoDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

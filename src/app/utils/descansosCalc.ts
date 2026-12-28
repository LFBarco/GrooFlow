export type DatePeriod = { start: string; end: string };

function parseDay(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function iso(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calendarDays(start: string, end: string): number {
  const a = parseDay(start);
  const b = parseDay(end);
  if (!a || !b || b < a) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
}

export function mergePeriods(periods: DatePeriod[]): DatePeriod[] {
  const norm = periods
    .filter((p) => calendarDays(p.start, p.end) > 0)
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start));
  const merged: DatePeriod[] = [];
  for (const p of norm) {
    const last = merged[merged.length - 1];
    if (!last) {
      merged.push({ ...p });
      continue;
    }
    const next = parseDay(last.end);
    if (!next) continue;
    next.setDate(next.getDate() + 1);
    if (p.start <= iso(next)) {
      if (p.end > last.end) last.end = p.end;
      continue;
    }
    merged.push({ ...p });
  }
  return merged;
}

export function uniqueDays(periods: DatePeriod[]): number {
  return mergePeriods(periods).reduce((sum, p) => sum + calendarDays(p.start, p.end), 0);
}

export function daysByYear(periods: DatePeriod[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const p of mergePeriods(periods)) {
    const cursor = parseDay(p.start);
    const end = parseDay(p.end);
    if (!cursor || !end) continue;
    while (cursor <= end) {
      const year = cursor.getFullYear();
      out[year] = (out[year] ?? 0) + 1;
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  return out;
}

export function splitTramos(daysBefore: number, newDays: number, employerCap = 20) {
  const before = Math.max(0, daysBefore);
  const added = Math.max(0, newDays);
  const total = before + added;
  return {
    antes: before,
    nuevos: added,
    total,
    empleador: Math.min(employerCap, total),
    desdeDia21: Math.max(0, total - employerCap),
  };
}

export const DM_ESTADO_LABEL: Record<string, string> = {
  recibido: 'Recibido',
  pendiente_revision: 'Pendiente de revisión',
  observado: 'Observado',
  pendiente_subsanacion: 'Pendiente de subsanación',
  conforme: 'Conforme',
  registrado_planilla: 'Registrado en planilla',
  cerrado: 'Cerrado',
  cancelado: 'Cancelado',
};

export const DM_ESTADO_TONE: Record<string, 'info' | 'warning' | 'success' | 'neutral' | 'destructive'> = {
  recibido: 'info',
  pendiente_revision: 'warning',
  observado: 'warning',
  pendiente_subsanacion: 'warning',
  conforme: 'success',
  registrado_planilla: 'success',
  cerrado: 'neutral',
  cancelado: 'destructive',
};

import type { ExtornoSolicitud, ExtornoTemplateField } from '../types/extornos';

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isAffirmative(raw: string | null | undefined): boolean {
  const v = fold(String(raw ?? '').trim());
  if (!v) return false;
  if (['no', 'n', '0', 'false', 'no aplica'].includes(v) || v.startsWith('no ')) return false;
  return ['si', 's', 'yes', 'aplica', '1', 'true'].includes(v) || /^(si|yes|aplica)\b/.test(v);
}

export function parseLooseMoney(raw: string | null | undefined): number {
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  const cleaned = text.replace(/[^\d,.-]/g, '');
  if (!cleaned) return 0;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function areaField(fields: ExtornoTemplateField[]): ExtornoTemplateField | undefined {
  return fields.find((f) => f.enabled && /area/.test(fold(`${f.label} ${f.key}`)));
}

export function payrollFieldKeys(fields: ExtornoTemplateField[]): { aplica?: string; monto?: string; detalle?: string } {
  let aplica: string | undefined;
  let monto: string | undefined;
  let detalle: string | undefined;
  for (const f of fields) {
    if (!f.enabled) continue;
    const label = fold(f.label);
    if (!aplica && label.includes('aplica') && (label.includes('descuento') || label.includes('nomina') || label.includes('colabor'))) {
      aplica = f.key;
    }
    if (!monto && label.includes('monto') && label.includes('descuento')) {
      monto = f.key;
    }
    if (!detalle && (label.includes('nombres') || label.includes('a descontar'))) {
      detalle = f.key;
    }
  }
  return { aplica, monto, detalle };
}

export type NominaLine = {
  bukId: string;
  nombre: string;
  monto: string;
  cuotas: string;
};

export type NominaPlan = {
  dividir: boolean;
  cuotas: string;
  lines: NominaLine[];
};

export function emptyNominaLine(): NominaLine {
  return { bukId: '', nombre: '', monto: '', cuotas: '1' };
}

export function parseNominaPlan(raw: string | null | undefined): NominaPlan {
  const text = String(raw ?? '').trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as Partial<NominaPlan>;
      const lines = Array.isArray(parsed.lines)
        ? parsed.lines.map((line) => ({
            bukId: String(line?.bukId ?? ''),
            nombre: String(line?.nombre ?? ''),
            monto: String(line?.monto ?? ''),
            cuotas: String(line?.cuotas ?? parsed.cuotas ?? '1'),
          }))
        : [];
      return {
        dividir: parsed.dividir !== false,
        cuotas: String(parsed.cuotas ?? '1'),
        lines: lines.length ? lines : [emptyNominaLine()],
      };
    } catch {
      /* texto libre antiguo */
    }
  }
  if (!text) {
    return { dividir: true, cuotas: '1', lines: [emptyNominaLine()] };
  }
  return {
    dividir: false,
    cuotas: '1',
    lines: [{ bukId: '', nombre: text, monto: '', cuotas: '1' }],
  };
}

export function serializeNominaPlan(plan: NominaPlan): string {
  return JSON.stringify({
    v: 1,
    dividir: plan.dividir,
    cuotas: plan.cuotas || '1',
    lines: plan.lines.map((line) => ({
      bukId: line.bukId,
      nombre: line.nombre,
      monto: line.monto,
      cuotas: line.cuotas || plan.cuotas || '1',
    })),
  });
}

export function redistributeNomina(raw: string | null | undefined, total: number): string {
  const plan = parseNominaPlan(raw);
  if (!plan.dividir) return serializeNominaPlan(plan);
  const parts = splitMoneyEqual(total, plan.lines.length);
  return serializeNominaPlan({
    ...plan,
    lines: plan.lines.map((line, index) => ({ ...line, monto: parts[index] ?? '0.00' })),
  });
}

export function splitMoneyEqual(total: number, count: number): string[] {
  if (count <= 0) return [];
  const cents = Math.max(0, Math.round(total * 100));
  const base = Math.floor(cents / count);
  let rest = cents - base * count;
  return Array.from({ length: count }, () => {
    const extra = rest > 0 ? 1 : 0;
    rest -= extra;
    return ((base + extra) / 100).toFixed(2);
  });
}

export function formatNominaResumen(raw: string | null | undefined): string {
  const text = String(raw ?? '').trim();
  if (!text.startsWith('{')) return text || '—';
  const plan = parseNominaPlan(text);
  const rows = plan.lines.filter((line) => line.nombre.trim());
  if (!rows.length) return '—';
  return rows
    .map((line) => {
      const money = line.monto ? `S/ ${line.monto}` : 'sin monto';
      const cuotas = Number(line.cuotas) > 0 ? `${line.cuotas} cuota(s)` : 'sin cuotas';
      return `${line.nombre} · ${money} · ${cuotas}`;
    })
    .join(' · ');
}

export function payrollRecoveryAmount(item: ExtornoSolicitud, fields: ExtornoTemplateField[]): number {
  const keys = payrollFieldKeys(fields);
  const extra = item.camposExtra ?? {};
  if (keys.aplica && !isAffirmative(extra[keys.aplica])) return 0;
  if (keys.monto) {
    const declared = parseLooseMoney(extra[keys.monto]);
    if (declared > 0) return declared;
  }
  if (keys.detalle) {
    const plan = parseNominaPlan(extra[keys.detalle]);
    const sum = plan.lines.reduce((acc, line) => acc + parseLooseMoney(line.monto), 0);
    if (sum > 0) return sum;
  }
  if (keys.aplica && isAffirmative(extra[keys.aplica])) return Number(item.monto) || 0;
  return 0;
}

export function itemArea(item: ExtornoSolicitud, fields: ExtornoTemplateField[]): string {
  const field = areaField(fields);
  const raw = field ? item.camposExtra?.[field.key] : '';
  return (raw || '').trim() || 'Sin área';
}

export function countsForKpi(item: ExtornoSolicitud): boolean {
  return item.estado !== 'anulado' && item.estado !== 'rechazado';
}

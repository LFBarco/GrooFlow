import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { useHrCollaborators } from '../../hooks/useHrCollaborators';
import type { HrCollaboratorRow } from '../../utils/accidentesData';
import {
  emptyNominaLine,
  parseLooseMoney,
  parseNominaPlan,
  serializeNominaPlan,
  splitMoneyEqual,
  type NominaLine,
  type NominaPlan,
} from '../../utils/extornoKpi';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

function applyEqualSplit(plan: NominaPlan, total: number): NominaPlan {
  const parts = splitMoneyEqual(total, plan.lines.length);
  return {
    ...plan,
    lines: plan.lines.map((line, index) => ({ ...line, monto: parts[index] ?? '0.00' })),
  };
}

function ColabPicker({
  line,
  employees,
  onPick,
}: {
  line: NominaLine;
  employees: HrCollaboratorRow[];
  onPick: (employee: HrCollaboratorRow) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = term
      ? employees.filter(
          (employee) =>
            employee.fullName.toLowerCase().includes(term) ||
            String(employee.documentNumber || '').includes(term) ||
            String(employee.sede || '').toLowerCase().includes(term)
        )
      : employees;
    return list.slice(0, 30);
  }, [employees, query]);

  return (
    <div className="relative min-w-0 flex-1">
      <Input
        value={open ? query : line.nombre}
        placeholder="Buscar colaborador activo"
        onFocus={() => {
          setOpen(true);
          setQuery(line.nombre);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 150);
        }}
      />
      {open ? (
        <ul className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md">
          {matches.length === 0 ? (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">Sin coincidencias en colaboradores activos.</li>
          ) : (
            matches.map((employee) => (
              <li key={employee.bukId}>
                <button
                  type="button"
                  className="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onPick(employee);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span className="font-medium">{employee.fullName}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {[employee.documentNumber, employee.cargo, employee.sede].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

export function ExtornoNominaEditor({
  raw,
  total,
  onChange,
}: {
  raw: string;
  total: number;
  onChange: (serialized: string, nextTotal: number) => void;
}) {
  const { employees, loading, error } = useHrCollaborators();
  const plan = parseNominaPlan(raw);

  const commit = (next: NominaPlan, nextTotal = total) => {
    onChange(serializeNominaPlan(next), nextTotal);
  };

  const setLines = (lines: NominaLine[], dividir = plan.dividir) => {
    let next: NominaPlan = { ...plan, dividir, lines };
    if (dividir) next = applyEqualSplit(next, total);
    const sum = next.lines.reduce((acc, line) => acc + parseLooseMoney(line.monto), 0);
    commit(next, dividir ? total : sum);
  };

  return (
    <div className="space-y-3 rounded-lg border bg-background/80 p-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Colaboradores a descontar</p>
          <p className="text-xs text-muted-foreground">
            Lista de activos en BUK. Puedes sumar más de uno con +.
          </p>
        </div>
        <div className="w-28 space-y-1">
          <Label className="text-xs">Cuotas</Label>
          <Input
            inputMode="numeric"
            value={plan.cuotas}
            onChange={(event) => {
              const cuotas = event.target.value.replace(/[^\d]/g, '').slice(0, 2);
              commit({
                ...plan,
                cuotas,
                lines: plan.lines.map((line) => ({ ...line, cuotas: cuotas || '1' })),
              });
            }}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={plan.dividir}
          onCheckedChange={(checked) => {
            const dividir = Boolean(checked);
            const next = dividir ? applyEqualSplit({ ...plan, dividir }, total) : { ...plan, dividir };
            const sum = next.lines.reduce((acc, line) => acc + parseLooseMoney(line.monto), 0);
            commit(next, dividir ? total : sum);
          }}
        />
        Dividir el monto entre todos
        {plan.dividir && plan.lines.length > 0 ? (
          <span className="text-xs text-muted-foreground">
            ({plan.lines.length} · se recalcula solo)
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">(importes editables)</span>
        )}
      </label>

      {loading ? <p className="text-xs text-muted-foreground">Cargando colaboradores activos…</p> : null}
      {error ? <p className="text-xs text-rose-600">{error}</p> : null}

      <div className="space-y-2">
        <div className="hidden gap-2 px-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_5rem_4.5rem]">
          <span>Colaborador</span>
          <span>Monto</span>
          <span>Cuotas</span>
          <span />
        </div>
        {plan.lines.map((line, index) => (
          <div key={`${line.bukId}-${index}`} className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_5rem_4.5rem]">
            <div className="flex min-w-0 items-start gap-1">
              <ColabPicker
                line={line}
                employees={employees}
                onPick={(employee) => {
                  if (plan.lines.some((other, otherIndex) => otherIndex !== index && other.bukId === String(employee.bukId))) {
                    return;
                  }
                  const lines = plan.lines.slice();
                  lines[index] = {
                    ...lines[index],
                    bukId: String(employee.bukId),
                    nombre: employee.fullName,
                  };
                  setLines(lines, plan.dividir);
                }}
              />
              {index === plan.lines.length - 1 ? (
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="shrink-0"
                  title="Agregar otro colaborador"
                  onClick={() =>
                    setLines(
                      [...plan.lines, { ...emptyNominaLine(), cuotas: plan.cuotas || '1' }],
                      plan.dividir
                    )
                  }
                >
                  <Plus className="h-4 w-4" />
                </Button>
              ) : (
                <span className="hidden w-9 shrink-0 sm:block" />
              )}
            </div>
            <Input
              inputMode="decimal"
              aria-label="Monto del colaborador"
              placeholder="0.00"
              value={line.monto}
              onChange={(event) => {
                const lines = plan.lines.slice();
                lines[index] = { ...lines[index], monto: event.target.value };
                setLines(lines, false);
              }}
            />
            <Input
              inputMode="numeric"
              aria-label="Cuotas del colaborador"
              value={line.cuotas}
              onChange={(event) => {
                const lines = plan.lines.slice();
                lines[index] = { ...lines[index], cuotas: event.target.value.replace(/[^\d]/g, '').slice(0, 2) };
                setLines(lines, plan.dividir);
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={plan.lines.length <= 1}
              onClick={() => setLines(plan.lines.filter((_, lineIndex) => lineIndex !== index), plan.dividir)}
            >
              <Trash2 className="h-4 w-4 text-rose-600" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

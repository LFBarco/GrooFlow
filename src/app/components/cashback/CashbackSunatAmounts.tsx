import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import type { CashbackInvoiceDraft, CashbackSunatExtras } from '../../types/cashback';
import {
  cashbackHasOptionalSunatParts,
  formatPen,
  parseCashbackAmountParts,
  round2,
  sumCashbackSunatParts,
  type CashbackAmountParts,
} from '../../utils/cashbackRules';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { cn } from '../ui/utils';

type AmountKey = keyof Pick<
  CashbackInvoiceDraft,
  | 'base'
  | 'igv'
  | 'exonerado'
  | 'inafecto'
  | 'otrosCargos'
  | 'descuentoGlobal'
  | 'ventaGratuita'
  | 'ventaExportacion'
  | 'otrosTributos'
  | 'isc'
  | 'icbper'
  | 'total'
>;

type Props = {
  values: Pick<CashbackInvoiceDraft, AmountKey>;
  onChange: (patch: Partial<Pick<CashbackInvoiceDraft, AmountKey>>) => void;
  disabled?: boolean;
  errors?: Partial<Record<AmountKey, string>>;
  /** Botones auxiliares junto al IGV (Calcular 18% / 10.5%). */
  igvActions?: ReactNode;
  className?: string;
};

function MoneyRow({
  label,
  field,
  values,
  onChange,
  disabled,
  error,
  emphasize,
}: {
  label: string;
  field: AmountKey;
  values: Props['values'];
  onChange: Props['onChange'];
  disabled?: boolean;
  error?: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-2 border-b border-border/60 py-1.5 last:border-b-0',
        emphasize && 'font-medium'
      )}
    >
      <Label className={cn('text-xs sm:text-sm', emphasize ? 'text-foreground' : 'text-muted-foreground')}>
        {label}
      </Label>
      <div className="space-y-0.5">
        <div className="relative">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
            S/
          </span>
          <Input
            inputMode="decimal"
            className="h-8 pl-7 text-right tabular-nums"
            value={values[field]}
            disabled={disabled}
            placeholder="0.00"
            onChange={(e) => onChange({ [field]: e.target.value })}
          />
        </div>
        {error ? <p className="text-[10px] text-rose-600">{error}</p> : null}
      </div>
    </div>
  );
}

export function CashbackSunatAmounts({ values, onChange, disabled, errors, igvActions, className }: Props) {
  const parts = parseCashbackAmountParts(values);
  const suma = sumCashbackSunatParts(parts);
  const delta = round2(suma - parts.total);
  const balanced = parts.total > 0 && Math.abs(delta) <= 0.1;
  const [extrasOpen, setExtrasOpen] = useState(() => cashbackHasOptionalSunatParts(parts));

  useEffect(() => {
    if (cashbackHasOptionalSunatParts(parts)) setExtrasOpen(true);
    // Solo abrir automáticamente cuando aparecen montos; el usuario puede cerrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    parts.exonerado,
    parts.inafecto,
    parts.otrosCargos,
    parts.descuentoGlobal,
    parts.ventaGratuita,
    parts.ventaExportacion,
    parts.otrosTributos,
    parts.isc,
    parts.icbper,
  ]);

  return (
    <div className={cn('space-y-2 rounded-lg border bg-muted/20 p-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Importes (como en SUNAT)</p>
        {igvActions}
      </div>

      <div className="rounded-md border bg-background px-3 py-1">
        <MoneyRow
          label="Total valor venta gravado"
          field="base"
          values={values}
          onChange={onChange}
          disabled={disabled}
          error={errors?.base}
        />
        <MoneyRow
          label="Sumatoria IGV"
          field="igv"
          values={values}
          onChange={onChange}
          disabled={disabled}
          error={errors?.igv}
        />
        <MoneyRow
          label="Importe total"
          field="total"
          values={values}
          onChange={onChange}
          disabled={disabled}
          error={errors?.total}
          emphasize
        />
      </div>

      <Collapsible open={extrasOpen} onOpenChange={setExtrasOpen}>
        <CollapsibleTrigger
          type="button"
          className="flex w-full items-center justify-between rounded-md border bg-background px-3 py-2 text-left text-sm hover:bg-muted/40"
        >
          <span>
            Otros conceptos SUNAT
            <span className="ml-1 text-xs text-muted-foreground">(cargos, exonerado, inafecto…)</span>
          </span>
          <ChevronDown className={cn('h-4 w-4 transition-transform', extrasOpen && 'rotate-180')} />
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 rounded-md border bg-background px-3 py-1">
          <MoneyRow
            label="Total valor venta inafecto"
            field="inafecto"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.inafecto}
          />
          <MoneyRow
            label="Total valor venta exonerado"
            field="exonerado"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.exonerado}
          />
          <MoneyRow
            label="Total valor venta gratuito"
            field="ventaGratuita"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.ventaGratuita}
          />
          <MoneyRow
            label="Total valor venta exportación"
            field="ventaExportacion"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.ventaExportacion}
          />
          <MoneyRow
            label="Descuento global"
            field="descuentoGlobal"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.descuentoGlobal}
          />
          <MoneyRow
            label="Sumatoria otros tributos"
            field="otrosTributos"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.otrosTributos}
          />
          <MoneyRow
            label="Sumatoria otros cargos"
            field="otrosCargos"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.otrosCargos}
          />
          <MoneyRow
            label="Sumatoria ISC"
            field="isc"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.isc}
          />
          <MoneyRow
            label="Sumatoria ICBPER"
            field="icbper"
            values={values}
            onChange={onChange}
            disabled={disabled}
            error={errors?.icbper}
          />
        </CollapsibleContent>
      </Collapsible>

      <CashbackSunatBalanceLine parts={parts} suma={suma} balanced={balanced} delta={delta} />
    </div>
  );
}

function CashbackSunatBalanceLine({
  parts,
  suma,
  balanced,
  delta,
}: {
  parts: CashbackAmountParts;
  suma: number;
  balanced: boolean;
  delta: number;
}) {
  if (parts.total <= 0) {
    return (
      <p className="text-[11px] text-muted-foreground">
        Completa gravado, IGV e importe total. Si la factura trae otros cargos u operaciones, ábrelos arriba.
      </p>
    );
  }
  return (
    <p
      className={cn(
        'rounded-md px-2 py-1.5 text-xs tabular-nums',
        balanced
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
      )}
    >
      {balanced
        ? `Cuadra: sumatoria ${formatPen(suma)} = importe total ${formatPen(parts.total)}`
        : `No cuadra: sumatoria ${formatPen(suma)} vs total ${formatPen(parts.total)} (diferencia ${formatPen(delta)})`}
    </p>
  );
}

/** Rellena draft amount fields desde una factura persistida. */
export function invoiceToAmountDraftFields(inv: {
  base: number;
  igv: number;
  exonerado?: number;
  inafecto?: number;
  otrosCargos?: number;
  sunatExtras?: Partial<CashbackSunatExtras> | null;
  total: number;
}): Pick<CashbackInvoiceDraft, AmountKey> {
  const x = inv.sunatExtras ?? {};
  const opt = (n: number | undefined) => (n && n > 0 ? Number(n).toFixed(2) : '');
  return {
    base: Number(inv.base || 0).toFixed(2),
    igv: Number(inv.igv || 0).toFixed(2),
    total: Number(inv.total || 0).toFixed(2),
    exonerado: opt(inv.exonerado),
    inafecto: opt(inv.inafecto),
    otrosCargos: opt(inv.otrosCargos),
    descuentoGlobal: opt(x.descuentoGlobal),
    ventaGratuita: opt(x.ventaGratuita),
    ventaExportacion: opt(x.ventaExportacion),
    otrosTributos: opt(x.otrosTributos),
    isc: opt(x.isc),
    icbper: opt(x.icbper),
  };
}

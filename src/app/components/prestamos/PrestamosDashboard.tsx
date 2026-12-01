import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { Prestamo, PrestamoCuota } from '../../types/prestamos';
import { Badge } from '../ui/badge';

type Props = {
  items: Prestamo[];
  cuotas: PrestamoCuota[];
  loading?: boolean;
};

const PIE_COLORS = ['#0f766e', '#b45309', '#be123c', '#1d4ed8', '#64748b'];

function money(n: number, moneda?: string) {
  const prefix = moneda === 'DOLARES' ? 'US$ ' : 'S/ ';
  return `${prefix}${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(raw?: string | null) {
  if (!raw) return '—';
  const day = raw.slice(0, 10);
  const [y, m, d] = day.split('-');
  if (!y || !m || !d) return raw;
  return `${d}/${m}/${y}`;
}

function ymLabel(ym: string) {
  const [y, m] = ym.split('-');
  const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const mi = Number(m) - 1;
  return `${meses[mi] ?? m} ${y?.slice(2) ?? ''}`;
}

function Kpi({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'warn' | 'ok' | 'info';
}) {
  const toneClass =
    tone === 'warn'
      ? 'border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/20'
      : tone === 'ok'
        ? 'border-emerald-300/70 bg-emerald-50/70 dark:bg-emerald-950/20'
        : tone === 'info'
          ? 'border-sky-300/70 bg-sky-50/70 dark:bg-sky-950/20'
          : 'border-border/70 bg-card/80';
  return (
    <div className={`rounded-xl border px-4 py-3 shadow-sm ${toneClass}`}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function PrestamosDashboard({ items, cuotas, loading }: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const ymNow = today.slice(0, 7);

  const dash = useMemo(() => {
    const activos = items.filter((p) => String(p.estado).toUpperCase() === 'ACTIVO');
    const saldoS = activos.filter((p) => p.moneda === 'SOLES').reduce((s, p) => s + (p.saldoCapital || 0), 0);
    const saldoD = activos.filter((p) => p.moneda === 'DOLARES').reduce((s, p) => s + (p.saldoCapital || 0), 0);
    const desembolsadoS = activos
      .filter((p) => p.moneda === 'SOLES')
      .reduce((s, p) => s + (p.monto || 0), 0);
    const desembolsadoD = activos
      .filter((p) => p.moneda === 'DOLARES')
      .reduce((s, p) => s + (p.monto || 0), 0);

    const pendientes = cuotas.filter((c) => !c.pagado);
    const vencidas = pendientes.filter((c) => c.fechaVencimiento < today);
    const mes = pendientes.filter((c) => c.fechaVencimiento.startsWith(ymNow));
    const in7 = new Date();
    in7.setDate(in7.getDate() + 7);
    const in7s = in7.toISOString().slice(0, 10);
    const in30 = new Date();
    in30.setDate(in30.getDate() + 30);
    const in30s = in30.toISOString().slice(0, 10);
    const prox7 = pendientes.filter((c) => c.fechaVencimiento >= today && c.fechaVencimiento <= in7s);
    const prox30 = pendientes.filter((c) => c.fechaVencimiento >= today && c.fechaVencimiento <= in30s);

    const sumField = (rows: PrestamoCuota[], key: 'cuota' | 'interes' | 'amortizacion' | 'seguroDesgravamen') =>
      rows.reduce((s, c) => s + (Number(c[key]) || 0), 0);

    const interesPend = sumField(pendientes, 'interes');
    const seguroPend = sumField(pendientes, 'seguroDesgravamen');
    const amortPend = sumField(pendientes, 'amortizacion');
    const cuotaPend = sumField(pendientes, 'cuota');

    const avance =
      activos.length === 0
        ? 0
        : activos.reduce((s, p) => {
            const tot = Math.max(1, p.plazoMeses || p.cuotas?.length || 1);
            return s + (p.cuotasPagadas || 0) / tot;
          }, 0) / activos.length;

    const porTipo = ['TERCEROS', 'SOCIO'].map((t) => {
      const list = activos.filter((p) => String(p.tipo).toUpperCase() === t);
      return {
        name: t,
        n: list.length,
        saldo: round2(list.reduce((s, p) => s + (p.saldoCapital || 0), 0)),
      };
    });

    // Flujo 6 meses (incluye mes actual)
    const flujo: Array<{ ym: string; label: string; n: number; monto: number; interes: number }> = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() + i);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const rows = pendientes.filter((c) => c.fechaVencimiento.startsWith(ym));
      flujo.push({
        ym,
        label: ymLabel(ym),
        n: rows.length,
        monto: round2(sumField(rows, 'cuota')),
        interes: round2(sumField(rows, 'interes')),
      });
    }

    const topSaldo = [...activos]
      .sort((a, b) => (b.saldoCapital || 0) - (a.saldoCapital || 0))
      .slice(0, 8);

    const proximos = [...pendientes]
      .filter((c) => c.fechaVencimiento >= today)
      .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento))
      .slice(0, 10);

    const composicion = [
      { name: 'Amortización', value: round2(amortPend) },
      { name: 'Interés', value: round2(interesPend) },
      { name: 'Seguro', value: round2(seguroPend) },
    ].filter((x) => x.value > 0);

    return {
      activos: activos.length,
      total: items.length,
      saldoS: round2(saldoS),
      saldoD: round2(saldoD),
      desembolsadoS: round2(desembolsadoS),
      desembolsadoD: round2(desembolsadoD),
      nVencidas: vencidas.length,
      montoVencidas: round2(sumField(vencidas, 'cuota')),
      nMes: mes.length,
      montoMes: round2(sumField(mes, 'cuota')),
      nProx7: prox7.length,
      montoProx7: round2(sumField(prox7, 'cuota')),
      nProx30: prox30.length,
      montoProx30: round2(sumField(prox30, 'cuota')),
      interesPend: round2(interesPend),
      seguroPend: round2(seguroPend),
      cuotaPend: round2(cuotaPend),
      avancePct: Math.round(avance * 1000) / 10,
      porTipo,
      flujo,
      topSaldo,
      proximos,
      composicion,
    };
  }, [items, cuotas, today, ymNow]);

  if (loading && items.length === 0) {
    return (
      <div className="rounded-xl border bg-card/60 px-4 py-16 text-center text-sm text-muted-foreground">
        Cargando dashboard…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Dashboard gerencial</h2>
        <p className="text-sm text-muted-foreground">
          Vista consolidada según los filtros activos (estado, tipo, moneda, búsqueda). Pensada para finanzas y
          gerencia.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Cartera activa"
          value={String(dash.activos)}
          hint={`${dash.total} créditos en filtro`}
          tone="ok"
        />
        <Kpi
          label="Saldo capital"
          value={money(dash.saldoS)}
          hint={dash.saldoD > 0 ? `US$ ${dash.saldoD.toLocaleString('es-PE', { minimumFractionDigits: 2 })}` : 'Solo soles'}
        />
        <Kpi
          label="Desembolsado (activos)"
          value={money(dash.desembolsadoS)}
          hint={
            dash.desembolsadoD > 0
              ? `US$ ${dash.desembolsadoD.toLocaleString('es-PE', { minimumFractionDigits: 2 })}`
              : undefined
          }
          tone="info"
        />
        <Kpi
          label="Avance promedio cuotas"
          value={`${dash.avancePct}%`}
          hint="Pagadas / plazo en cartera activa"
        />
        <Kpi
          label="Cuotas del mes"
          value={`${dash.nMes}`}
          hint={money(dash.montoMes)}
        />
        <Kpi
          label="Vencidas"
          value={`${dash.nVencidas}`}
          hint={money(dash.montoVencidas)}
          tone={dash.nVencidas > 0 ? 'warn' : 'default'}
        />
        <Kpi
          label="Próx. 7 días"
          value={`${dash.nProx7}`}
          hint={money(dash.montoProx7)}
          tone={dash.nProx7 > 0 ? 'warn' : 'default'}
        />
        <Kpi
          label="Próx. 30 días"
          value={`${dash.nProx30}`}
          hint={money(dash.montoProx30)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Intereses pendientes" value={money(dash.interesPend)} hint="Cuotas no pagadas" />
        <Kpi label="Seguro pendiente" value={money(dash.seguroPend)} />
        <Kpi label="Cuotas pendientes (total)" value={money(dash.cuotaPend)} hint="Amort + interés + seguro" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-xl border bg-card/70 p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Flujo de vencimientos (6 meses)</p>
              <p className="text-[11px] text-muted-foreground">Cuotas pendientes por mes de vencimiento</p>
            </div>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dash.flujo} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={64} />
                <Tooltip
                  formatter={(v: number, name: string) => [
                    money(Number(v) || 0),
                    name === 'interes' ? 'Interés' : 'Cuota',
                  ]}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload as { n?: number; label?: string } | undefined;
                    return `${p?.label ?? ''} · ${p?.n ?? 0} cuota(s)`;
                  }}
                />
                <Bar dataKey="monto" name="Cuota" fill="#0f766e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="interes" name="Interés" fill="#b45309" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl border bg-card/70 p-4">
          <p className="text-sm font-semibold">Composición pendiente</p>
          <p className="mb-2 text-[11px] text-muted-foreground">Amortización · interés · seguro</p>
          <div className="h-[220px]">
            {dash.composicion.length === 0 ? (
              <p className="pt-16 text-center text-sm text-muted-foreground">Sin pendientes</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dash.composicion}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {dash.composicion.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => money(Number(v) || 0)} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            {dash.composicion.map((c, i) => (
              <Badge key={c.name} variant="outline" className="text-[10px] font-normal">
                <span
                  className="mr-1.5 inline-block h-2 w-2 rounded-full"
                  style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                />
                {c.name}: {money(c.value)}
              </Badge>
            ))}
          </div>
          <div className="mt-4 space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">Por tipo (activos)</p>
            {dash.porTipo.map((t) => (
              <div key={t.name} className="flex items-center justify-between text-sm">
                <span>{t.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {t.n} · {money(t.saldo)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border overflow-hidden">
          <div className="border-b bg-muted/40 px-4 py-2.5">
            <p className="text-sm font-semibold">Top saldo capital</p>
            <p className="text-[11px] text-muted-foreground">Cartera activa ordenada por saldo</p>
          </div>
          <div className="overflow-auto max-h-[320px]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">N°</th>
                  <th className="px-3 py-2 text-left font-medium">Nombre</th>
                  <th className="px-3 py-2 text-left font-medium">Tipo</th>
                  <th className="px-3 py-2 text-right font-medium">Saldo</th>
                  <th className="px-3 py-2 text-right font-medium">Avance</th>
                </tr>
              </thead>
              <tbody>
                {dash.topSaldo.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                      Sin créditos activos
                    </td>
                  </tr>
                ) : (
                  dash.topSaldo.map((p) => {
                    const tot = Math.max(1, p.plazoMeses || 1);
                    const pct = Math.round(((p.cuotasPagadas || 0) / tot) * 100);
                    return (
                      <tr key={p.id} className="border-t">
                        <td className="px-3 py-2 font-medium">{p.nroCredito}</td>
                        <td className="px-3 py-2 max-w-[160px] truncate" title={p.nombre}>
                          {p.nombre}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{p.tipo}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {money(p.saldoCapital, p.moneda)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                          {p.cuotasPagadas}/{tot} ({pct}%)
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="border-b bg-muted/40 px-4 py-2.5">
            <p className="text-sm font-semibold">Próximos vencimientos</p>
            <p className="text-[11px] text-muted-foreground">10 cuotas pendientes más cercanas</p>
          </div>
          <div className="overflow-auto max-h-[320px]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Vence</th>
                  <th className="px-3 py-2 text-left font-medium">Crédito</th>
                  <th className="px-3 py-2 text-left font-medium">N° Cuota</th>
                  <th className="px-3 py-2 text-right font-medium">Cuota a pagar</th>
                </tr>
              </thead>
              <tbody>
                {dash.proximos.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                      Sin vencimientos próximos
                    </td>
                  </tr>
                ) : (
                  dash.proximos.map((c) => {
                    const plazo =
                      c.plazoMeses ??
                      items.find((p) => p.id === c.prestamoId)?.plazoMeses;
                    return (
                      <tr key={c.id} className="border-t">
                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(c.fechaVencimiento)}</td>
                        <td className="px-3 py-2 max-w-[140px] truncate" title={c.nombre}>
                          #{c.nroCredito} {c.nombre}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap tabular-nums">
                          #{c.nroCuota}{plazo ? `/${plazo}` : ''}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {money(c.cuota, c.moneda)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function round2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

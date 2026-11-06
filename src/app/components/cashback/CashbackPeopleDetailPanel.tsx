import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, Loader2, Pencil, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import type { AccountingLinkSettings, ChartOfAccountEntry } from '../../types';
import type { CashbackInvoice, CashbackSettings, CashbackUserBalanceRow } from '../../types/cashback';
import {
  deleteCashbackInvoice,
  fetchCashbackBalances,
  listCashbackInvoices,
} from '../../utils/cashbackApi';
import { exportCashbackInvoicesExcel } from '../../utils/cashbackExport';
import {
  categoryLabel,
  currentPeriod,
  displayCashbackAmount,
  formatPen,
  shiftPeriod,
} from '../../utils/cashbackRules';
import { appConfirm } from '../ui/app-dialog';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { CashbackKpi, CashbackPhotoDialog, CashbackStateBadge } from './CashbackShared';

type Props = {
  settings: CashbackSettings;
  chartOfAccounts: ChartOfAccountEntry[];
  accountingLinks?: AccountingLinkSettings;
  canReview: boolean;
  canExport: boolean;
  onEditInvoice: (inv: CashbackInvoice) => void;
  onChanged: () => void;
};

const ESTADOS = [
  { id: 'todas', label: 'Todas' },
  { id: 'en_revision', label: 'En revisión' },
  { id: 'observada', label: 'Observadas' },
  { id: 'aprobada', label: 'Aprobadas (acumulado)' },
  { id: 'rechazada', label: 'Rechazadas' },
  { id: 'liquidada', label: 'Liquidadas' },
];

export function CashbackPeopleDetailPanel({
  settings,
  canReview,
  canExport,
  onEditInvoice,
  onChanged,
}: Props) {
  const [balances, setBalances] = useState<CashbackUserBalanceRow[]>([]);
  const [items, setItems] = useState<CashbackInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [photoOf, setPhotoOf] = useState<CashbackInvoice | null>(null);

  const [personaId, setPersonaId] = useState('todas');
  const [estado, setEstado] = useState('todas');
  const [desde, setDesde] = useState(shiftPeriod(currentPeriod(), -5));
  const [hasta, setHasta] = useState(currentPeriod());
  const [q, setQ] = useState('');

  const loadMeta = useCallback(async () => {
    try {
      setBalances(await fetchCashbackBalances());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudieron cargar colaboradores.');
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      setItems(
        await listCashbackInvoices({
          estado: estado === 'todas' ? '' : estado,
          desde,
          hasta,
          q: q.trim(),
          usuarioId: personaId === 'todas' ? undefined : personaId,
        })
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar el detalle.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [estado, desde, hasta, q, personaId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const t = setTimeout(() => void loadInvoices(), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [loadInvoices, q]);

  const peopleOptions = useMemo(() => {
    const fromBalances = balances.map((b) => ({
      id: b.usuarioId,
      label: `${b.usuarioNombre}${b.sede ? ` · ${b.sede}` : ''}`,
    }));
    const seen = new Set(fromBalances.map((p) => p.id));
    for (const inv of items) {
      if (!seen.has(inv.usuarioId)) {
        seen.add(inv.usuarioId);
        fromBalances.push({
          id: inv.usuarioId,
          label: `${inv.usuarioNombre}${inv.sede ? ` · ${inv.sede}` : ''}`,
        });
      }
    }
    return fromBalances.sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [balances, items]);

  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { nombre: string; sede: string | null; invoices: CashbackInvoice[]; total: number; igv: number; cb: number }
    >();
    for (const inv of items) {
      const cur = map.get(inv.usuarioId) ?? {
        nombre: inv.usuarioNombre,
        sede: inv.sede,
        invoices: [],
        total: 0,
        igv: 0,
        cb: 0,
      };
      cur.invoices.push(inv);
      cur.total += inv.total;
      cur.igv += inv.igv;
      cur.cb += inv.cashbackMonto ?? 0;
      map.set(inv.usuarioId, cur);
    }
    return [...map.entries()].sort((a, b) => a[1].nombre.localeCompare(b[1].nombre, 'es'));
  }, [items]);

  const totals = useMemo(
    () =>
      items.reduce(
        (acc, i) => ({
          n: acc.n + 1,
          total: acc.total + i.total,
          igv: acc.igv + i.igv,
          cb: acc.cb + (i.cashbackMonto ?? 0),
          exo: acc.exo + (i.exonerado ?? 0),
          ina: acc.ina + (i.inafecto ?? 0),
        }),
        { n: 0, total: 0, igv: 0, cb: 0, exo: 0, ina: 0 }
      ),
    [items]
  );

  const remove = async (inv: CashbackInvoice) => {
    if (inv.estado === 'liquidada') {
      toast.error('No se puede eliminar una factura liquidada.');
      return;
    }
    const ok = await appConfirm(
      `¿Eliminar la factura ${inv.serie}-${inv.numero} de ${inv.usuarioNombre}?` +
        (inv.estado === 'aprobada' ? ' Se quitará el cashback aprobado.' : '')
    );
    if (!ok) return;
    setDeletingId(inv.id);
    try {
      await deleteCashbackInvoice(inv.id);
      toast.success('Factura eliminada.');
      setItems((prev) => prev.filter((x) => x.id !== inv.id));
      onChanged();
      void loadMeta();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CashbackKpi title="Facturas" value={String(totals.n)} hint={`${grouped.length} colaborador(es)`} icon={Users} />
        <CashbackKpi title="Compras" value={formatPen(totals.total)} hint={`Exonerado ${formatPen(totals.exo)} · Inafecto ${formatPen(totals.ina)}`} icon={Users} tone="text-sky-600 bg-sky-500/10" />
        <CashbackKpi title="IGV" value={formatPen(totals.igv)} icon={Users} tone="text-violet-600 bg-violet-500/10" />
        <CashbackKpi title="Cashback" value={formatPen(totals.cb)} icon={Users} tone="text-emerald-600 bg-emerald-500/10" />
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
            <Label>Colaborador</Label>
            <Select value={personaId} onValueChange={setPersonaId}>
              <SelectTrigger>
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos los colaboradores</SelectItem>
                {peopleOptions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Estado</Label>
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ESTADOS.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Desde</Label>
            <Input type="month" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Hasta</Label>
            <Input type="month" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label>Buscar</Label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="RUC, serie-número, motivo…"
              />
            </div>
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
            <Button variant="outline" className="flex-1" onClick={() => void loadInvoices()}>
              <RefreshCw className="mr-1 h-4 w-4" /> Actualizar
            </Button>
            {canExport ? (
              <Button
                variant="outline"
                className="flex-1"
                disabled={items.length === 0}
                onClick={() =>
                  exportCashbackInvoicesExcel(
                    items,
                    settings,
                    `detalle_${personaId === 'todas' ? 'todos' : personaId}_${desde}_${hasta}`
                  )
                }
              >
                <Download className="mr-1 h-4 w-4" /> Excel
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex min-h-[160px] items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando detalle…
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay facturas con estos filtros.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([uid, group]) => (
            <Card key={uid} className="overflow-hidden">
              <CardContent className="space-y-3 p-0">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3">
                  <div>
                    <p className="font-semibold text-foreground">{group.nombre}</p>
                    <p className="text-xs text-muted-foreground">{group.sede ?? 'Sin sede'}</p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground sm:text-sm">
                    <p>
                      {group.invoices.length} factura{group.invoices.length === 1 ? '' : 's'} · Compras{' '}
                      <span className="font-medium tabular-nums text-foreground">{formatPen(group.total)}</span>
                    </p>
                    <p>
                      IGV <span className="tabular-nums text-foreground">{formatPen(group.igv)}</span> · Cashback{' '}
                      <span className="font-medium tabular-nums text-emerald-600">{formatPen(group.cb)}</span>
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto px-2 pb-2">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="p-2">Fecha</th>
                        <th className="p-2">Comprobante</th>
                        <th className="p-2">Emisor</th>
                        <th className="p-2">Categoría</th>
                        <th className="p-2 text-right">Base</th>
                        <th className="p-2 text-right">IGV</th>
                        <th className="p-2 text-right">Exonerado</th>
                        <th className="p-2 text-right">Inafecto</th>
                        <th className="p-2 text-right">Total</th>
                        <th className="p-2 text-right">Cashback</th>
                        <th className="p-2">Estado</th>
                        <th className="p-2 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.invoices.map((inv) => (
                        <tr key={inv.id} className="border-t border-border/70 align-top">
                          <td className="p-2 whitespace-nowrap">{inv.fechaEmision}</td>
                          <td className="p-2 whitespace-nowrap">
                            {inv.serie}-{inv.numero}
                          </td>
                          <td className="p-2">
                            <p className="max-w-[180px] truncate">{inv.emisorNombre || '—'}</p>
                            <p className="text-[11px] text-muted-foreground">{inv.emisorRuc}</p>
                          </td>
                          <td className="p-2">
                            <p>{categoryLabel(settings, inv.categoria)}</p>
                            <p className="max-w-[160px] truncate text-[11px] text-muted-foreground" title={inv.motivo}>
                              {inv.motivo}
                            </p>
                          </td>
                          <td className="p-2 text-right tabular-nums">{formatPen(inv.base)}</td>
                          <td className="p-2 text-right tabular-nums">{formatPen(inv.igv)}</td>
                          <td className="p-2 text-right tabular-nums">{formatPen(inv.exonerado ?? 0)}</td>
                          <td className="p-2 text-right tabular-nums">{formatPen(inv.inafecto ?? 0)}</td>
                          <td className="p-2 text-right tabular-nums font-medium">{formatPen(inv.total)}</td>
                          <td className="p-2 text-right tabular-nums">
                            {(() => {
                              const cb = displayCashbackAmount(settings, inv);
                              if (cb.amount === null) return '—';
                              return (
                                <span title={cb.estimated ? 'Estimado con la regla vigente' : undefined}>
                                  {formatPen(cb.amount)}
                                  {cb.estimated ? (
                                    <span className="ml-1 text-[10px] text-muted-foreground">est.</span>
                                  ) : null}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="p-2">
                            <CashbackStateBadge state={inv.estado} />
                          </td>
                          <td className="p-2">
                            <div className="flex flex-wrap justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Ver comprobante"
                                onClick={() => setPhotoOf(inv)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              {canReview && inv.estado !== 'liquidada' ? (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 gap-1"
                                    onClick={() => onEditInvoice(inv)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Editar
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 gap-1 border-rose-500/40 text-rose-600"
                                    disabled={deletingId === inv.id}
                                    onClick={() => void remove(inv)}
                                  >
                                    {deletingId === inv.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                    Eliminar
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CashbackPhotoDialog invoice={photoOf} onOpenChange={(v) => !v && setPhotoOf(null)} />
    </div>
  );
}

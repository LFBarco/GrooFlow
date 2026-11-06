import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Eye, Loader2, MessageSquareWarning, Pencil, RefreshCw, RotateCcw, Search, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import type { AccountingLinkSettings, ChartOfAccountEntry } from '../../types';
import type { CashbackInvoice, CashbackReviewAction, CashbackSettings } from '../../types/cashback';
import { chartSelectOptionsWithOrphanExpenseClasses } from '../../utils/chartOfAccountsHelpers';
import { AccountCombobox } from '../ui/account-combobox';
import { appConfirm } from '../ui/app-dialog';
import {
  deleteCashbackInvoice,
  fetchCashbackPhoto,
  listCashbackInvoices,
  reviewCashbackInvoice,
} from '../../utils/cashbackApi';
import { exportCashbackInvoicesExcel } from '../../utils/cashbackExport';
import {
  categoryLabel,
  computeCashback,
  currentPeriod,
  displayCashbackAmount,
  formatPen,
  parseCashbackAmountParts,
  shiftPeriod,
  sumCashbackSunatParts,
} from '../../utils/cashbackRules';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { CashbackSunatAmounts, invoiceToAmountDraftFields } from './CashbackSunatAmounts';
import type { CashbackInvoiceDraft } from '../../types/cashback';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { CashbackPhotoDialog, CashbackStateBadge } from './CashbackShared';

type Props = {
  settings: CashbackSettings;
  chartOfAccounts: ChartOfAccountEntry[];
  accountingLinks?: AccountingLinkSettings;
  canReview: boolean;
  canExport: boolean;
  onChanged: () => void;
};

const ESTADOS = [
  { id: 'pendientes', label: 'Pendientes (revisión + observadas)' },
  { id: 'en_revision', label: 'En revisión' },
  { id: 'observada', label: 'Observadas' },
  { id: 'aprobada', label: 'Aprobadas' },
  { id: 'rechazada', label: 'Rechazadas' },
  { id: 'liquidada', label: 'En liquidación' },
  { id: 'todas', label: 'Todas' },
];

export function CashbackReviewPanel({
  settings,
  chartOfAccounts,
  accountingLinks = {},
  canReview,
  canExport,
  onChanged,
}: Props) {
  const globalExpenseAccount = (accountingLinks.cashbackExpenseAccountCode || '').trim();
  const [estado, setEstado] = useState('todas');
  const [desde, setDesde] = useState(shiftPeriod(currentPeriod(), -2));
  const [hasta, setHasta] = useState(currentPeriod());
  const [q, setQ] = useState('');
  const [items, setItems] = useState<CashbackInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState<CashbackInvoice | null>(null);
  const [photoOf, setPhotoOf] = useState<CashbackInvoice | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(
        await listCashbackInvoices({
          estado: estado === 'todas' ? '' : estado,
          desde,
          hasta,
          q: q.trim(),
        })
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar la bandeja.');
    } finally {
      setLoading(false);
    }
  }, [estado, desde, hasta, q]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const totals = items.reduce(
    (acc, i) => ({ total: acc.total + i.total, igv: acc.igv + i.igv, cb: acc.cb + (i.cashbackMonto ?? 0) }),
    { total: 0, igv: 0, cb: 0 }
  );

  const handleReviewed = (updated: CashbackInvoice | null) => {
    if (updated) {
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } else if (reviewing) {
      setItems((prev) => prev.filter((i) => i.id !== reviewing.id));
    }
    setReviewing(null);
    onChanged();
  };

  const removeRow = async (inv: CashbackInvoice) => {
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
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-900 dark:text-sky-100">
        <p className="font-medium">Acciones en cada fila</p>
        <p className="text-xs opacity-90">
          Usa <strong>Editar</strong> para corregir montos (IGV, op. exonerada, op. inafecta) y <strong>Eliminar</strong> para borrar.
          Las liquidadas no se pueden modificar. También está la pestaña <strong>Por persona</strong> con el detalle acumulado.
        </p>
      </div>
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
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
          <div className="space-y-1">
            <Label>Buscar</Label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Colaborador, RUC, F001-…" />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {items.length} facturas · Compras {formatPen(totals.total)} · IGV {formatPen(totals.igv)} · Cashback {formatPen(totals.cb)}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1 h-4 w-4" /> Actualizar
          </Button>
          {canExport ? (
            <Button
              variant="outline"
              size="sm"
              disabled={items.length === 0}
              onClick={() => exportCashbackInvoicesExcel(items, settings, `${desde}_${hasta}`)}
            >
              <Download className="mr-1 h-4 w-4" /> Excel (registro de compras)
            </Button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[160px] items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando facturas…
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">No hay facturas con estos filtros.</CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2">Colaborador</th>
                <th className="p-2">Comprobante</th>
                <th className="p-2">Emisor</th>
                <th className="p-2">Categoría</th>
                <th className="p-2 text-right">Total</th>
                <th className="p-2 text-right">IGV</th>
                <th className="p-2 text-right">Cashback</th>
                <th className="p-2">Estado</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((inv) => (
                <tr key={inv.id} className="border-t border-border align-top">
                  <td className="p-2">
                    <p className="font-medium">{inv.usuarioNombre}</p>
                    <p className="text-xs text-muted-foreground">{inv.sede ?? 'Sin sede'}</p>
                  </td>
                  <td className="p-2">
                    <p>
                      {inv.serie}-{inv.numero}
                    </p>
                    <p className="text-xs text-muted-foreground">{inv.fechaEmision}</p>
                  </td>
                  <td className="p-2">
                    <p className="max-w-[220px] truncate">{inv.emisorNombre || '—'}</p>
                    <p className="text-xs text-muted-foreground">{inv.emisorRuc}</p>
                  </td>
                  <td className="p-2">
                    <p>{categoryLabel(settings, inv.categoria)}</p>
                    <p className="max-w-[220px] truncate text-xs text-muted-foreground" title={inv.motivo}>
                      {inv.motivo}
                    </p>
                    <p
                      className={`font-mono text-[11px] ${
                        globalExpenseAccount || inv.cuentaContable ? 'text-muted-foreground' : 'text-amber-600'
                      }`}
                    >
                      {globalExpenseAccount
                        ? `Cta. ${globalExpenseAccount} (global)`
                        : inv.cuentaContable
                          ? `Cta. ${inv.cuentaContable}`
                          : 'Sin cuenta contable'}
                    </p>
                  </td>
                  <td className="p-2 text-right tabular-nums">{formatPen(inv.total)}</td>
                  <td className="p-2 text-right tabular-nums">{formatPen(inv.igv)}</td>
                  <td className="p-2 text-right tabular-nums">
                    {(() => {
                      const cb = displayCashbackAmount(settings, inv);
                      if (cb.amount === null) return '—';
                      return (
                        <span title={cb.estimated ? 'Estimado con la regla vigente' : undefined}>
                          {formatPen(cb.amount)}
                          {cb.estimated ? <span className="ml-1 text-[10px] text-muted-foreground">est.</span> : null}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-2">
                    <CashbackStateBadge state={inv.estado} />
                    {inv.alertas.length > 0 ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600" title={inv.alertas.join('\n')}>
                        <AlertTriangle className="h-3 w-3" /> {inv.alertas.length} alerta{inv.alertas.length === 1 ? '' : 's'}
                      </p>
                    ) : null}
                  </td>
                  <td className="p-2">
                    <div className="flex min-w-[200px] flex-wrap justify-end gap-1">
                      <Button variant="ghost" size="icon" title="Ver comprobante" onClick={() => setPhotoOf(inv)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      {canReview && inv.estado !== 'liquidada' ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1"
                            onClick={() => setReviewing(inv)}
                            title="Editar / revisar montos"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-rose-500/40 text-rose-600"
                            disabled={deletingId === inv.id}
                            onClick={() => void removeRow(inv)}
                            title="Eliminar factura"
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
      )}

      <CashbackReviewDialog
        invoice={reviewing}
        settings={settings}
        chartOfAccounts={chartOfAccounts}
        globalExpenseAccount={globalExpenseAccount}
        onClose={() => setReviewing(null)}
        onReviewed={handleReviewed}
      />
      <CashbackPhotoDialog invoice={photoOf} onOpenChange={(v) => !v && setPhotoOf(null)} />
    </div>
  );
}

export function CashbackReviewDialog({
  invoice,
  settings,
  chartOfAccounts,
  globalExpenseAccount,
  onClose,
  onReviewed,
}: {
  invoice: CashbackInvoice | null;
  settings: CashbackSettings;
  chartOfAccounts: ChartOfAccountEntry[];
  globalExpenseAccount: string;
  onClose: () => void;
  onReviewed: (inv: CashbackInvoice | null) => void;
}) {
  const [photo, setPhoto] = useState('');
  const [note, setNote] = useState('');
  const emptyAmounts = invoiceToAmountDraftFields({
    base: 0,
    igv: 0,
    total: 0,
    exonerado: 0,
    inafecto: 0,
    otrosCargos: 0,
    sunatExtras: {},
  });
  const [amounts, setAmounts] = useState(emptyAmounts);
  const [account, setAccount] = useState('');
  const accountLocked = globalExpenseAccount !== '';
  const accountOptions = useMemo(
    () => chartSelectOptionsWithOrphanExpenseClasses(chartOfAccounts, account),
    [chartOfAccounts, account]
  );
  const [busy, setBusy] = useState<CashbackReviewAction | 'delete' | null>(null);
  const id = invoice?.id ?? null;

  useEffect(() => {
    setPhoto('');
    setNote('');
    if (!invoice) return;
    setAmounts(invoiceToAmountDraftFields(invoice));
    setAccount(globalExpenseAccount || invoice.cuentaContable || '');
    let cancelled = false;
    if (invoice.hasPhoto) {
      fetchCashbackPhoto(invoice.id)
        .then((p) => !cancelled && setPhoto(p.dataUrl))
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!invoice) return null;
  const parts = parseCashbackAmountParts(amounts);
  const preview = computeCashback(settings, parts.igv, parts.total);
  const isPdf = photo.startsWith('data:application/pdf');
  const reviewable = invoice.estado === 'en_revision' || invoice.estado === 'observada';
  const correctable = invoice.estado === 'aprobada';
  const amountsEditable = reviewable || correctable;
  const reopenable = invoice.estado === 'aprobada' || invoice.estado === 'rechazada' || invoice.estado === 'observada';
  const deletable = invoice.estado !== 'liquidada';

  const amountPatch = () => ({
    base: parts.base,
    igv: parts.igv,
    total: parts.total,
    exonerado: parts.exonerado,
    inafecto: parts.inafecto,
    otrosCargos: parts.otrosCargos,
    sunatExtras: {
      descuentoGlobal: parts.descuentoGlobal,
      ventaGratuita: parts.ventaGratuita,
      ventaExportacion: parts.ventaExportacion,
      otrosTributos: parts.otrosTributos,
      isc: parts.isc,
      icbper: parts.icbper,
    },
  });

  const act = async (action: CashbackReviewAction) => {
    if ((action === 'observe' || action === 'reject') && note.trim().length < 4) {
      toast.error('Escribe el motivo para el colaborador.');
      return;
    }
    const effectiveAccount = (globalExpenseAccount || account).trim();
    if (action === 'approve' && !effectiveAccount) {
      toast.error(
        'Configura «Cashback: cuenta de gasto» en Contabilidad → Plan de cuentas, o asigna la cuenta aquí.'
      );
      return;
    }
    if (action === 'approve' || action === 'correct') {
      const suma = sumCashbackSunatParts(parts);
      if (parts.igv <= 0 || parts.igv >= parts.total || Math.abs(suma - parts.total) > 0.1) {
        toast.error('Revisa el desglose SUNAT: la sumatoria debe coincidir con el importe total.');
        return;
      }
    }
    setBusy(action);
    try {
      const corrected =
        action === 'approve' || action === 'correct'
          ? { ...amountPatch(), cuentaContable: effectiveAccount || undefined }
          : action === 'observe'
            ? { cuentaContable: effectiveAccount }
            : {};
      const updated = await reviewCashbackInvoice(invoice.id, action, { note: note.trim(), ...corrected });
      toast.success(
        action === 'approve'
          ? `Aprobada: ${formatPen(updated.cashbackMonto ?? 0)} de cashback.`
          : action === 'correct'
            ? `Montos corregidos. Cashback: ${formatPen(updated.cashbackMonto ?? 0)}.`
            : action === 'observe'
              ? 'Factura observada: el colaborador podrá corregirla.'
              : action === 'reject'
                ? 'Factura rechazada.'
                : 'Factura devuelta a revisión.'
      );
      onReviewed(updated);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo registrar la revisión.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await appConfirm(
      `¿Eliminar definitivamente la factura ${invoice.serie}-${invoice.numero}?` +
        (invoice.estado === 'aprobada' ? ' Se quitará el cashback aprobado.' : '')
    );
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteCashbackInvoice(invoice.id);
      toast.success('Factura eliminada.');
      onReviewed(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Revisar {invoice.serie}-{invoice.numero}
          </DialogTitle>
          <DialogDescription>
            {invoice.usuarioNombre} · {invoice.sede ?? 'Sin sede'} · enviada {invoice.createdAt.slice(0, 16)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex min-h-[300px] items-center justify-center rounded-lg border bg-muted/30 p-2">
            {!photo ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : isPdf ? (
              <iframe title="Comprobante" src={photo} className="h-[60vh] w-full rounded" />
            ) : (
              <img src={photo} alt="Comprobante" className="max-h-[60vh] rounded object-contain" />
            )}
          </div>
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-[130px_1fr] gap-x-2 gap-y-1">
              <dt className="text-muted-foreground">Emisor</dt>
              <dd>
                {invoice.emisorNombre || '—'} <span className="text-muted-foreground">({invoice.emisorRuc})</span>
              </dd>
              <dt className="text-muted-foreground">SUNAT</dt>
              <dd>
                {invoice.emisorEstado || '—'} / {invoice.emisorCondicion || '—'}
              </dd>
              <dt className="text-muted-foreground">Adquirente</dt>
              <dd>{invoice.compradorRuc || '—'}</dd>
              <dt className="text-muted-foreground">Fecha</dt>
              <dd>{invoice.fechaEmision}</dd>
              <dt className="text-muted-foreground">Categoría</dt>
              <dd>{categoryLabel(settings, invoice.categoria)}</dd>
              <dt className="text-muted-foreground">Motivo</dt>
              <dd>{invoice.motivo}</dd>
              {invoice.centroCosto ? (
                <>
                  <dt className="text-muted-foreground">Centro de costo</dt>
                  <dd>{invoice.centroCosto}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Estado</dt>
              <dd>
                <CashbackStateBadge state={invoice.estado} />
              </dd>
            </dl>

            {invoice.alertas.length > 0 ? (
              <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">
                {invoice.alertas.map((a) => (
                  <p key={a} className="flex items-start gap-1">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {a}
                  </p>
                ))}
              </div>
            ) : null}

            <CashbackSunatAmounts
              values={amounts as Pick<CashbackInvoiceDraft, keyof typeof amounts>}
              onChange={(patch) => setAmounts((prev) => ({ ...prev, ...patch }))}
              disabled={!amountsEditable}
            />
            <div className="space-y-1">
              <Label>Cuenta contable de gasto</Label>
              {accountLocked ? (
                <Input value={globalExpenseAccount} disabled readOnly className="font-mono" />
              ) : chartOfAccounts.length > 0 ? (
                <AccountCombobox
                  options={accountOptions}
                  value={account || undefined}
                  disabled={!amountsEditable}
                  placeholder="Buscar cuenta de gasto…"
                  onChange={(v) => setAccount(v === '__none__' ? '' : v)}
                />
              ) : (
                <Input
                  value={account}
                  disabled={!amountsEditable}
                  onChange={(e) => setAccount(e.target.value.trim())}
                  placeholder="Ej. 6311101"
                />
              )}
              <p className="text-[11px] text-muted-foreground">
                {accountLocked
                  ? 'Cuenta global Cashback (Contabilidad → Plan de cuentas). Todas las facturas usan esta cuenta.'
                  : 'Sugerida desde la ficha del proveedor. Puedes corregirla antes de aprobar, o configura la cuenta global en Contabilidad.'}
              </p>
            </div>
            {amountsEditable ? (
              <p className="rounded-lg bg-emerald-500/10 p-2 text-emerald-800 dark:text-emerald-200">
                {correctable ? 'Cashback recalculado' : 'Al aprobar se reconocen'}:{' '}
                <strong>{formatPen(preview)}</strong>
              </p>
            ) : null}

            <div className="space-y-1">
              <Label>Nota para el colaborador (obligatoria al observar o rechazar)</Label>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej. La factura incluye cerveza; no está a nombre de la empresa…" />
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {['Incluye bebidas alcohólicas', 'Bien de uso personal', 'Foto ilegible', 'No está a nombre de la empresa', 'Montos no coinciden con la foto'].map((t) => (
                <button key={t} type="button" className="rounded-full border px-2 py-0.5 hover:bg-muted" onClick={() => setNote(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {deletable ? (
              <Button
                variant="outline"
                className="border-rose-500/50 text-rose-600"
                onClick={() => void remove()}
                disabled={busy !== null}
              >
                {busy === 'delete' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1 h-4 w-4" />}
                Eliminar
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {reopenable && !reviewable ? (
              <Button variant="outline" onClick={() => void act('reopen')} disabled={busy !== null}>
                <RotateCcw className="mr-1 h-4 w-4" /> Devolver a revisión
              </Button>
            ) : null}
            {correctable ? (
              <Button className="bg-sky-600 text-white hover:bg-sky-500" onClick={() => void act('correct')} disabled={busy !== null}>
                {busy === 'correct' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Pencil className="mr-1 h-4 w-4" />}
                Guardar corrección
              </Button>
            ) : null}
            {reviewable ? (
              <>
                <Button variant="outline" className="border-rose-500/50 text-rose-600" onClick={() => void act('reject')} disabled={busy !== null}>
                  {busy === 'reject' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <XCircle className="mr-1 h-4 w-4" />} Rechazar
                </Button>
                <Button variant="outline" className="border-amber-500/50 text-amber-700" onClick={() => void act('observe')} disabled={busy !== null}>
                  {busy === 'observe' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <MessageSquareWarning className="mr-1 h-4 w-4" />} Observar
                </Button>
                <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={() => void act('approve')} disabled={busy !== null}>
                  {busy === 'approve' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />} Aprobar
                </Button>
              </>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

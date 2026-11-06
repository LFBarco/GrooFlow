import { Component, useCallback, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
  ExtornoCapabilities,
  ExtornoPlantilla,
  ExtornoSolicitud,
  ExtornoStats,
  ExtornoTemplate,
} from '../../types/extornos';
import {
  deleteExtorno,
  ExtornosApiError,
  fetchExtornoAdjunto,
  fetchExtornoPlanilla,
  fetchExtornosCapabilities,
  fetchExtornosStats,
  fetchExtornosTemplate,
  fetchMyExtornoFirma,
  fileToDataUrl,
  getExtorno,
  listExtornoFirmas,
  listExtornoPlantillas,
  listExtornos,
  saveMyExtornoFirma,
  transitionExtorno,
  type ExtornoFirmaGuardada,
} from '../../utils/extornosApi';
import {
  EXTORNO_ESTADO_LABEL,
  EXTORNO_ESTADO_TONE,
  EXTORNO_METODO_LABEL,
  formatExtornoDate,
  formatExtornoMoney,
} from '../../utils/extornosLabels';
import { openExtornoPlanillaPrint } from '../../utils/extornosPrint';
import {
  areaField,
  countsForKpi,
  formatNominaResumen,
  isAffirmative,
  itemArea,
  parseLooseMoney,
  payrollFieldKeys,
  payrollRecoveryAmount,
  redistributeNomina,
} from '../../utils/extornoKpi';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';
import { ExtornoFirmasPanel } from './ExtornoFirmasPanel';
import { ExtornoNominaEditor } from './ExtornoNominaEditor';
import { ExtornoPlantillasPanel } from './ExtornoPlantillasPanel';
import { ExtornoSolicitudDialog } from './ExtornoSolicitudDialog';
import { fetchMiFirma } from '../../utils/firmasApi';
import type { FirmaPerfil } from '../../utils/firmasApi';

class ExtornosLocalBoundary extends Component<
  { children: ReactNode; onReset?: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Extornos] UI crash:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-lg rounded-2xl border border-rose-300/50 bg-card p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
          <h2 className="mt-3 text-lg font-semibold">Error en Extornos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            El módulo falló al renderizar. Puedes reintentar sin recargar toda la app.
          </p>
          <pre className="mt-3 max-h-28 overflow-auto rounded-lg bg-rose-950/80 p-3 text-left text-[11px] text-rose-100">
            {this.state.error.message}
          </pre>
          <Button
            className="mt-4"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset?.();
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" /> Reintentar módulo
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type ExtornosModuleProps = {
  sedes?: string[];
  adminName?: string;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canReview?: boolean;
  canPay?: boolean;
  canConfigure?: boolean;
};

const ALL = '__all__';

function EstadoBadge({ estado }: { estado: ExtornoSolicitud['estado'] | string }) {
  const key = (estado in EXTORNO_ESTADO_LABEL ? estado : 'borrador') as ExtornoSolicitud['estado'];
  return (
    <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium', EXTORNO_ESTADO_TONE[key])}>
      {EXTORNO_ESTADO_LABEL[key] ?? estado}
    </span>
  );
}

function KpiCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card px-4 py-3 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function ExtornosModule({
  sedes = [],
  adminName = '',
  canAdd: canAddProp,
  canEdit: canEditProp,
  canDelete: canDeleteProp,
  canReview: canReviewProp,
  canPay: canPayProp,
  canConfigure: canConfigureProp,
}: ExtornosModuleProps) {
  const [caps, setCaps] = useState<ExtornoCapabilities | null>(null);
  const canAdd = canAddProp ?? caps?.canAdd ?? false;
  const canEdit = canEditProp ?? caps?.canEdit ?? false;
  const canDelete = canDeleteProp ?? caps?.canDelete ?? false;
  const canReview = canReviewProp ?? caps?.canReview ?? false;

  useEffect(() => {
    if (!canReview) return;
    let alive = true;
    fetchMiFirma()
      .then((res) => {
        if (alive) setMiFirma(res.item);
      })
      .catch(() => {
        if (alive) setMiFirma(null);
      });
    return () => {
      alive = false;
    };
  }, [canReview]);
  const canPay = canPayProp ?? caps?.canPay ?? false;
  const canConfigure = canConfigureProp ?? caps?.canConfigure ?? false;

  const [tab, setTab] = useState('cola');
  const [items, setItems] = useState<ExtornoSolicitud[]>([]);
  const [stats, setStats] = useState<ExtornoStats | null>(null);
  const [template, setTemplate] = useState<ExtornoTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [estado, setEstado] = useState(ALL);
  const [sede, setSede] = useState(ALL);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ExtornoSolicitud | null>(null);
  const [detail, setDetail] = useState<ExtornoSolicitud | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [reviewNote, setReviewNote] = useState('');
  const [firma, setFirma] = useState<string | undefined>();
  const [guardarFirma, setGuardarFirma] = useState(true);
  const [fechaRecepcion, setFechaRecepcion] = useState('');
  const [validacionNota, setValidacionNota] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [payRef, setPayRef] = useState('');
  const [payMetodo, setPayMetodo] = useState('transferencia');
  const [payFecha, setPayFecha] = useState('');
  const [payComprobante, setPayComprobante] = useState<string | undefined>();
  const [payComprobanteNombre, setPayComprobanteNombre] = useState('');
  const [payNote, setPayNote] = useState('');
  const [firmas, setFirmas] = useState<ExtornoFirmaGuardada[]>([]);
  const [firmaId, setFirmaId] = useState('');
  const [miFirma, setMiFirma] = useState<FirmaPerfil | null>(null);
  const [firmarOpen, setFirmarOpen] = useState(false);
  const [previews, setPreviews] = useState<Record<string, { mime: string; dataUrl: string; nombre: string }>>({});
  const [auditExtras, setAuditExtras] = useState<Record<string, string>>({});

  const [plantillas, setPlantillas] = useState<ExtornoPlantilla[]>([]);

  const canTouchAsAuditor = (estadoItem: string) =>
    canReview && !['pagado', 'anulado'].includes(estadoItem);

  const load = useCallback(async () => {
    setLoading(true);
    const errors: string[] = [];
    // Primero plantilla (crea schema); luego el resto en paralelo para evitar carreras 23000.
    try {
      const tpl = await fetchExtornosTemplate();
      setTemplate(tpl);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'No se pudo cargar la plantilla');
    }
    const [listR, stR, capR, plantillasR] = await Promise.allSettled([
      listExtornos({}),
      fetchExtornosStats({}),
      fetchExtornosCapabilities(),
      listExtornoPlantillas(),
    ]);
    if (listR.status === 'fulfilled') setItems(Array.isArray(listR.value) ? listR.value : []);
    else errors.push(listR.reason instanceof Error ? listR.reason.message : 'No se pudo listar');
    if (stR.status === 'fulfilled') setStats(stR.value && typeof stR.value === 'object' ? stR.value : null);
    else errors.push(stR.reason instanceof Error ? stR.reason.message : 'No se pudo cargar KPI');
    if (capR.status === 'fulfilled') setCaps(capR.value ?? null);
    if (plantillasR.status === 'fulfilled') {
      setPlantillas(Array.isArray(plantillasR.value) ? plantillasR.value : []);
    } else if (plantillasR.status === 'rejected') {
      // No tumbar el módulo si falla solo formularios
      console.warn('[Extornos] plantillas:', plantillasR.reason);
    }
    setError(errors[0] ?? '');
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canReview) return;
    void fetchMyExtornoFirma()
      .then((r) => {
        if (r.hasFirma && r.dataUrl) setFirma(r.dataUrl);
      })
      .catch(() => undefined);
  }, [canReview]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((i) => {
      if (estado !== ALL && i.estado !== estado) return false;
      if (sede !== ALL && i.sede !== sede) return false;
      if (desde && i.fechaSolicitud < desde) return false;
      if (hasta && i.fechaSolicitud > hasta) return false;
      if (!term) return true;
      return [
        i.codigo,
        i.clienteNombre,
        i.clienteDocumento,
        i.mascotaNombre,
        i.boleta,
        i.motivo,
        i.sede,
        i.adminSolicitaNombre,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [items, q, estado, sede, desde, hasta]);

  const cola = useMemo(() => {
    if (canReview) return filtered.filter((i) => i.estado === 'enviado');
    if (canPay && !canAdd) return filtered.filter((i) => i.estado === 'aprobado');
    return filtered.filter((i) =>
      ['borrador', 'observado', 'enviado', 'aprobado'].includes(i.estado)
    );
  }, [filtered, canReview, canPay, canAdd]);

  const auditFields = useMemo(
    () => (template?.fields ?? []).filter((f) => f.enabled && f.custom && f.section === 'auditoria'),
    [template]
  );
  const kpi = useMemo(() => {
    const fields = template?.fields ?? [];
    const rows = filtered.filter(countsForKpi);
    const solicitado = rows.reduce((sum, i) => sum + (Number(i.monto) || 0), 0);
    const nomina = rows.reduce((sum, i) => sum + payrollRecoveryAmount(i, fields), 0);
    const byArea = new Map<string, { area: string; total: number; monto: number; nomina: number }>();
    for (const item of rows) {
      const area = itemArea(item, fields);
      const cur = byArea.get(area) ?? { area, total: 0, monto: 0, nomina: 0 };
      cur.total += 1;
      cur.monto += Number(item.monto) || 0;
      cur.nomina += payrollRecoveryAmount(item, fields);
      byArea.set(area, cur);
    }
    return {
      solicitado,
      nomina,
      porArea: Array.from(byArea.values()).sort((a, b) => b.monto - a.monto),
    };
  }, [filtered, template]);

  const sedesOptions = useMemo(() => {
    const set = new Set<string>([...sedes, ...items.map((i) => i.sede).filter(Boolean)]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [sedes, items]);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (item: ExtornoSolicitud) => {
    setEditing(item);
    setDialogOpen(true);
  };

  const openDetail = async (item: ExtornoSolicitud) => {
    setDetailLoading(true);
    setReviewNote('');
    setValidacionNota(item.validacionNota || '');
    setFechaRecepcion(item.fechaRecepcion || new Date().toISOString().slice(0, 10));
    setPayRef(item.referenciaPago || '');
    setPayMetodo(item.metodoPagoReal || item.metodoPagoSolicitado || 'transferencia');
    setPayFecha(item.fechaProceso || new Date().toISOString().slice(0, 10));
    setPayComprobante(undefined);
    setPayComprobanteNombre('');
    setPayNote('');
    setPreviews({});
    setAuditExtras(item.camposExtra ?? {});
    try {
      const full = await getExtorno(item.id);
      setDetail(full);
      setAuditExtras(full.camposExtra ?? {});
      if (canReview) {
        try {
          const saved = await listExtornoFirmas();
          setFirmas(saved);
          const pref = saved.find((f) => f.esPredeterminada) ?? saved[0];
          if (pref && !firma) {
            setFirmaId(pref.id);
            setFirma(pref.dataUrl);
          }
        } catch {
          /* catálogo opcional */
        }
      }
      const nextPrev: Record<string, { mime: string; dataUrl: string; nombre: string }> = {};
      await Promise.all(
        (full.adjuntos ?? []).map(async (a) => {
          try {
            const file = await fetchExtornoAdjunto(a.id);
            nextPrev[a.id] = { mime: file.mime, dataUrl: file.dataUrl, nombre: file.nombre };
          } catch {
            /* el botón de abrir sigue disponible */
          }
        })
      );
      setPreviews(nextPrev);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshAfter = async (item: ExtornoSolicitud) => {
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      if (idx < 0) return [item, ...prev];
      const next = prev.slice();
      next[idx] = item;
      return next;
    });
    setDetail(item);
    if (item.adjuntos?.length) {
      const nextPrev: Record<string, { mime: string; dataUrl: string; nombre: string }> = {};
      await Promise.all(
        item.adjuntos.map(async (a) => {
          try {
            const file = await fetchExtornoAdjunto(a.id);
            nextPrev[a.id] = { mime: file.mime, dataUrl: file.dataUrl, nombre: file.nombre };
          } catch {
            /* ignore */
          }
        })
      );
      setPreviews(nextPrev);
    }
    try {
      setStats(await fetchExtornosStats({}));
    } catch {
      /* ignore */
    }
  };

  const runTransition = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!detail) return;
    setBusyAction(true);
    try {
      const modoFirma = typeof extra.modoFirma === 'string' ? extra.modoFirma : '';
      const item = await transitionExtorno(detail.id, {
        action,
        note: action === 'devolver' ? payNote : reviewNote || undefined,
        firma: action === 'approve' && !modoFirma ? firma : undefined,
        modoFirma: modoFirma || undefined,
        fechaRecepcion: fechaRecepcion || undefined,
        validacionNota: validacionNota || undefined,
        auditorNombre: adminName || undefined,
        fechaProceso: payFecha || undefined,
        metodoPagoReal: payMetodo || undefined,
        referenciaPago: payRef || undefined,
        comprobante: payComprobante,
        comprobanteNombre: payComprobanteNombre || undefined,
        camposExtra: ['approve', 'observe', 'reject'].includes(action) ? auditExtras : undefined,
        ...extra,
      });
      toast.success(
        action === 'approve'
          ? 'Extorno aprobado'
          : action === 'reject'
            ? 'Extorno rechazado'
            : action === 'observe'
              ? 'Devuelto con observación'
              : action === 'devolver'
                ? 'Devuelto a la sede para corrección'
              : action === 'pay'
                ? 'Pago registrado'
                : 'Actualizado'
      );
      await refreshAfter(item);
      if (action === 'approve' && guardarFirma && firma) {
        try {
          await saveMyExtornoFirma(firma);
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      if (e instanceof ExtornosApiError) toast.error(e.message);
      else toast.error(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusyAction(false);
    }
  };

  const onDelete = async (item: ExtornoSolicitud) => {
    if (!confirm(`¿Eliminar ${item.codigo}?`)) return;
    try {
      await deleteExtorno(item.id);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      if (detail?.id === item.id) setDetail(null);
      toast.success('Eliminado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
    }
  };

  const onPrint = async (id: string) => {
    try {
      const data = await fetchExtornoPlanilla(id);
      openExtornoPlanillaPrint(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo generar la planilla');
    }
  };

  const onViewAdjunto = async (adjId: string) => {
    try {
      const a = await fetchExtornoAdjunto(adjId);
      const b64 = a.dataUrl.split(',')[1] || '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: a.mime || 'application/octet-stream' }));
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir el adjunto');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando Extornos…
      </div>
    );
  }

  return (
    <ExtornosLocalBoundary onReset={() => void load()}>
    <div className="space-y-4 p-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Extornos</h1>
          <p className="text-sm text-muted-foreground">
            Solicitud por sede → auditoría con firma → pago en tesorería → control KPI
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Actualizar
          </Button>
          {canAdd ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" /> Nueva solicitud
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</div>
      ) : null}

      {stats ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <KpiCard label="Enviados" value={String(stats.enviados)} hint="Pendientes auditoría" />
          <KpiCard label="Aprobados" value={String(stats.aprobados)} hint="Listos para pago" />
          <KpiCard label="Pagados" value={String(stats.pagados)} />
          <KpiCard label="Observados" value={String(stats.observados)} />
          <KpiCard label="Monto pagado" value={formatExtornoMoney(stats.montoPagado)} />
          <KpiCard label="Monto pendiente" value={formatExtornoMoney(stats.montoPendiente)} />
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="cola">Mi cola</TabsTrigger>
          <TabsTrigger value="consulta">Consulta / tabla</TabsTrigger>
          <TabsTrigger value="kpi">KPI</TabsTrigger>
          <TabsTrigger value="firmas">Firmas</TabsTrigger>
          {canConfigure ? <TabsTrigger value="plantilla">Formularios</TabsTrigger> : null}
        </TabsList>

        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-border/60 bg-muted/20 p-3">
          <div className="min-w-[180px] flex-1 space-y-1">
            <Label className="text-xs">Buscar</Label>
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, DNI, boleta, código…" />
            </div>
          </div>
          <div className="w-[160px] space-y-1">
            <Label className="text-xs">Estado</Label>
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos</SelectItem>
                {Object.entries(EXTORNO_ESTADO_LABEL).map(([k, lab]) => (
                  <SelectItem key={k} value={k}>
                    {lab}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-[160px] space-y-1">
            <Label className="text-xs">Sede</Label>
            <Select value={sede} onValueChange={setSede}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas</SelectItem>
                {sedesOptions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-[140px] space-y-1">
            <Label className="text-xs">Desde</Label>
            <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div className="w-[140px] space-y-1">
            <Label className="text-xs">Hasta</Label>
            <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
        </div>

        <TabsContent value="cola" className="mt-3 space-y-2">
          {cola.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No hay extornos pendientes en tu cola.
            </div>
          ) : (
            cola.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.codigo}</span>
                    <EstadoBadge estado={item.estado} />
                    <span className="text-xs text-muted-foreground">{item.sede}</span>
                  </div>
                  <div className="truncate text-sm">
                    {item.clienteNombre} · {item.mascotaNombre} · {item.boleta}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatExtornoDate(item.fechaSolicitud)} · {formatExtornoMoney(item.monto)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => void openDetail(item)}>
                    <Eye className="mr-1 h-4 w-4" /> Abrir
                  </Button>
                  {((item.estado === 'borrador' || item.estado === 'observado') && canEdit) ||
                  canTouchAsAuditor(item.estado) ? (
                    <Button size="sm" variant="secondary" onClick={() => openEdit(item)}>
                      Editar
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => void onPrint(item.id)}>
                    <Download className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="consulta" className="mt-3">
          <div className="overflow-x-auto rounded-xl border border-border/70">
            <table className="min-w-[1100px] w-full text-left text-sm">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="px-3 py-2 font-medium">Código</th>
                  <th className="px-3 py-2 font-medium">Fecha</th>
                  <th className="px-3 py-2 font-medium">Sede</th>
                  <th className="px-3 py-2 font-medium">Cliente</th>
                  <th className="px-3 py-2 font-medium">DNI</th>
                  <th className="px-3 py-2 font-medium">Mascota</th>
                  <th className="px-3 py-2 font-medium">Boleta</th>
                  <th className="px-3 py-2 font-medium">Monto</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2 font-medium">Admin</th>
                  <th className="px-3 py-2 font-medium">Auditor</th>
                  <th className="px-3 py-2 font-medium">Pago</th>
                  <th className="px-3 py-2 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className="border-t border-border/60 odd:bg-muted/20">
                    <td className="px-3 py-2 font-medium">{item.codigo}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatExtornoDate(item.fechaSolicitud)}</td>
                    <td className="px-3 py-2">{item.sede}</td>
                    <td className="px-3 py-2 max-w-[160px] truncate">{item.clienteNombre}</td>
                    <td className="px-3 py-2">{item.clienteDocumento}</td>
                    <td className="px-3 py-2 max-w-[120px] truncate">{item.mascotaNombre}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{item.boleta}</td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{formatExtornoMoney(item.monto)}</td>
                    <td className="px-3 py-2">
                      <EstadoBadge estado={item.estado} />
                    </td>
                    <td className="px-3 py-2 max-w-[120px] truncate text-xs">{item.adminSolicitaNombre}</td>
                    <td className="px-3 py-2 max-w-[120px] truncate text-xs">
                      {item.auditorNombre || item.firmaAuditorByNombre || '—'}
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {item.pagadoAt ? formatExtornoDate(item.pagadoAt.slice(0, 10)) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => void openDetail(item)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void onPrint(item.id)}>
                          <FileText className="h-4 w-4" />
                        </Button>
                        {(canDelete && ['borrador', 'rechazado', 'anulado'].includes(item.estado)) ||
                        canTouchAsAuditor(item.estado) ? (
                          <Button size="sm" variant="ghost" onClick={() => void onDelete(item)}>
                            <Trash2 className="h-4 w-4 text-rose-600" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-3 py-8 text-center text-muted-foreground">
                      Sin resultados con los filtros actuales.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{filtered.length} registro(s)</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const header = [
                  'Codigo',
                  'Fecha',
                  'Sede',
                  'Cliente',
                  'DNI',
                  'Mascota',
                  'Boleta',
                  'Monto',
                  'Estado',
                  'Admin',
                  'Auditor',
                  'PagadoAt',
                  'Motivo',
                ];
                const rows = filtered.map((i) =>
                  [
                    i.codigo,
                    i.fechaSolicitud,
                    i.sede,
                    i.clienteNombre,
                    i.clienteDocumento,
                    i.mascotaNombre,
                    i.boleta,
                    String(i.monto),
                    i.estado,
                    i.adminSolicitaNombre,
                    i.auditorNombre || i.firmaAuditorByNombre || '',
                    i.pagadoAt || '',
                    (i.motivo || '').replace(/\s+/g, ' '),
                  ]
                    .map((c) => `"${String(c).replace(/"/g, '""')}"`)
                    .join(',')
                );
                const blob = new Blob([[header.join(','), ...rows].join('\n')], {
                  type: 'text/csv;charset=utf-8',
                });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `extornos_${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              Exportar CSV
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="kpi" className="mt-3 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Monto solicitado" value={formatExtornoMoney(kpi.solicitado)} hint="Según filtros, sin rechazados ni anulados" />
            <KpiCard label="A recuperar en nómina" value={formatExtornoMoney(kpi.nomina)} hint="Cuando auditoría marcó descuento a colaboradores" />
            <KpiCard
              label="Queda por caja / banco"
              value={formatExtornoMoney(Math.max(0, kpi.solicitado - kpi.nomina))}
              hint="Solicitado menos descuento en nómina"
            />
          </div>
          {kpi.porArea.length ? (
            <div className="overflow-x-auto rounded-xl border">
              <table className="min-w-[640px] w-full text-sm">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-3 py-2 text-left">Área responsable</th>
                    <th className="px-3 py-2 text-right">Solicitudes</th>
                    <th className="px-3 py-2 text-right">Monto solicitado</th>
                    <th className="px-3 py-2 text-right">Descuento nómina</th>
                  </tr>
                </thead>
                <tbody>
                  {kpi.porArea.map((row) => (
                    <tr key={row.area} className="border-t odd:bg-muted/30">
                      <td className="px-3 py-2">{row.area}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.total}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatExtornoMoney(row.monto)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatExtornoMoney(row.nomina)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aún no hay solicitudes para agrupar por área.</p>
          )}
          {stats?.porSede?.length ? (
            <div className="overflow-x-auto rounded-xl border">
              <table className="min-w-[480px] w-full text-sm">
                <thead className="bg-rose-900 text-white">
                  <tr>
                    <th className="px-3 py-2 text-left">Sede</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Pagados</th>
                    <th className="px-3 py-2 text-right">Monto pagado</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.porSede.map((s) => (
                    <tr key={s.sede} className="border-t odd:bg-rose-50/40 dark:odd:bg-rose-950/20">
                      <td className="px-3 py-2">{s.sede}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.total}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.pagados}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatExtornoMoney(s.montoPagado)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aún no hay datos por sede.</p>
          )}
          {stats ? (
            <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>Total solicitudes: <strong>{stats.total}</strong></div>
              <div>Rechazados: <strong>{stats.rechazados}</strong></div>
              <div>Anulados: <strong>{stats.anulados}</strong></div>
              <div>Monto total registrado: <strong>{formatExtornoMoney(stats.montoTotal)}</strong></div>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="firmas" className="mt-3">
          <ExtornoFirmasPanel onChange={setFirmas} />
        </TabsContent>

        {canConfigure ? (
          <TabsContent value="plantilla" className="mt-3">
            <ExtornoPlantillasPanel
              items={plantillas}
              onChange={(next) => {
                setPlantillas(next);
                const def = next.find((p) => p.esDefault) ?? next[0];
                if (def) {
                  setTemplate({
                    id: def.id,
                    nombre: def.nombre,
                    title: def.titulo,
                    version: def.version,
                    fields: def.fields,
                    esDefault: def.esDefault,
                    descripcion: def.descripcion,
                  });
                }
              }}
            />
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={firmarOpen} onOpenChange={setFirmarOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Firmar documento</DialogTitle>
          </DialogHeader>
          {!miFirma?.nombre || !miFirma.documento || !miFirma.email ? (
            <p className="text-sm text-muted-foreground">
              Registra tu nombre, documento y correo en Banco de firmas. Con eso queda lista la firma electrónica y, si la dibujas, también puedes usarla aquí.
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                {miFirma.nombre}
                {miFirma.cargo ? ` · ${miFirma.cargo}` : ''}
              </p>
              <p className="text-muted-foreground">Doc. {miFirma.documento} · {miFirma.email}</p>
              {miFirma.firmaPng ? (
                <img src={miFirma.firmaPng} alt="Firma registrada" className="h-16 object-contain" />
              ) : (
                <p className="text-muted-foreground">Todavía no hay una firma dibujada en tu registro.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busyAction}
                  onClick={() => {
                    setFirmarOpen(false);
                    void runTransition('approve', { modoFirma: 'electronica' });
                  }}
                >
                  <PenLine className="mr-2 h-4 w-4" /> Firma electrónica
                </Button>
                <Button
                  variant="outline"
                  disabled={busyAction || !miFirma.hasFirma}
                  onClick={() => {
                    setFirmarOpen(false);
                    void runTransition('approve', { modoFirma: 'registrada' });
                  }}
                >
                  Usar mi firma registrada
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFirmarOpen(false)}>
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ExtornoSolicitudDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        sedes={sedesOptions}
        template={template}
        editing={editing}
        adminName={adminName}
        onSaved={(item) => {
          void refreshAfter(item);
          if (!editing) setItems((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
        }}
      />

      <Dialog open={!!detail || detailLoading} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          {detailLoading || !detail ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando…
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {detail.codigo} <EstadoBadge estado={detail.estado} />
                </DialogTitle>
              </DialogHeader>

              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div><span className="text-muted-foreground">Sede:</span> {detail.sede}</div>
                <div><span className="text-muted-foreground">Fecha:</span> {formatExtornoDate(detail.fechaSolicitud)}</div>
                <div><span className="text-muted-foreground">Cliente:</span> {detail.clienteNombre}</div>
                <div><span className="text-muted-foreground">DNI:</span> {detail.clienteDocumento}</div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground">Correo electrónico:</span>{' '}
                  {detail.clienteCorreo ? (
                    <a className="text-primary underline" href={`mailto:${detail.clienteCorreo}`}>
                      {detail.clienteCorreo}
                    </a>
                  ) : (
                    '—'
                  )}
                </div>
                <div><span className="text-muted-foreground">Mascota:</span> {detail.mascotaNombre}</div>
                <div><span className="text-muted-foreground">Parentesco:</span> {detail.parentesco || '—'}</div>
                <div><span className="text-muted-foreground">Boleta:</span> {detail.boleta}</div>
                <div><span className="text-muted-foreground">Monto:</span> {formatExtornoMoney(detail.monto)}</div>
                <div><span className="text-muted-foreground">Método:</span> {detail.metodoPagoSolicitado ? EXTORNO_METODO_LABEL[detail.metodoPagoSolicitado] || detail.metodoPagoSolicitado : '—'}</div>
                <div className="sm:col-span-2"><span className="text-muted-foreground">Motivo:</span> {detail.motivo}</div>
                <div><span className="text-muted-foreground">Cuenta:</span> {detail.cuentaBancaria || '—'}</div>
                <div><span className="text-muted-foreground">Banco:</span> {detail.entidadBancaria || '—'}</div>
                <div className="sm:col-span-2"><span className="text-muted-foreground">Admin:</span> {detail.adminSolicitaNombre}</div>
                <div><span className="text-muted-foreground">Área:</span> {itemArea(detail, template?.fields ?? [])}</div>
                {(template?.fields ?? [])
                  .filter((f) => {
                    const areaKey = areaField(template?.fields ?? [])?.key;
                    return f.enabled && f.custom && f.key !== areaKey && detail.camposExtra?.[f.key] && !(canReview && detail.estado === 'enviado' && f.section === 'auditoria');
                  })
                  .map((f) => (
                    <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                      <span className="text-muted-foreground">{f.label}:</span>{' '}
                      {String(detail.camposExtra?.[f.key] ?? '').trim().startsWith('{')
                        ? formatNominaResumen(detail.camposExtra?.[f.key])
                        : detail.camposExtra?.[f.key]}
                    </div>
                  ))}
                {detail.notaObservacion ? (
                  <div className="sm:col-span-2 rounded-md bg-orange-50 px-2 py-1 text-orange-900 dark:bg-orange-950/40 dark:text-orange-100">
                    Observación / devolución: {detail.notaObservacion}
                  </div>
                ) : null}
                {detail.notaRechazo ? (
                  <div className="sm:col-span-2 rounded-md bg-rose-50 px-2 py-1 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
                    Rechazo: {detail.notaRechazo}
                  </div>
                ) : null}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {detail.adjuntos.map((a) => (
                    <Button key={a.id} size="sm" variant="outline" onClick={() => void onViewAdjunto(a.id)}>
                      <FileText className="mr-1 h-4 w-4" />{' '}
                      {a.tipo === 'boleta' ? 'Boleta' : a.tipo === 'comprobante_pago' ? 'Comprobante de pago' : a.nombre}
                    </Button>
                  ))}
                  <Button size="sm" variant="secondary" onClick={() => void onPrint(detail.id)}>
                    <Download className="mr-1 h-4 w-4" /> Descargar planilla
                  </Button>
                </div>
                {detail.adjuntos.some((a) => previews[a.id]) ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {detail.adjuntos.map((a) => {
                      const p = previews[a.id];
                      if (!p) return null;
                      const title = a.tipo === 'comprobante_pago' ? 'Comprobante de pago' : a.tipo === 'boleta' ? 'Boleta' : a.nombre;
                      return (
                        <div key={a.id} className="overflow-hidden rounded-md border bg-slate-50">
                          <div className="border-b bg-white px-2 py-1 text-xs font-medium">{title}</div>
                          {p.mime.startsWith('image/') ? (
                            <img src={p.dataUrl} alt={title} className="max-h-64 w-full object-contain" />
                          ) : p.mime === 'application/pdf' ? (
                            <iframe title={title} src={p.dataUrl} className="h-64 w-full bg-white" />
                          ) : (
                            <p className="p-3 text-xs text-muted-foreground">{p.nombre}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {detail.firmaElectronica ? (
                <div className="rounded-md border border-l-4 border-l-slate-900 p-3 dark:border-l-slate-100">
                  <p className="mb-2 text-sm font-semibold">Firmado electrónicamente por:</p>
                  <table className="text-xs">
                    <tbody>
                      {(
                        [
                          ['Nombre', detail.firmaElectronica.nombre],
                          ['Número de Documento', detail.firmaElectronica.documento],
                          ['Email', detail.firmaElectronica.email],
                          ['Fecha', detail.firmaElectronica.fecha],
                          ['IP', detail.firmaElectronica.ip],
                          ['Token', detail.firmaElectronica.token],
                        ] as const
                      ).map(([label, value]) => (
                        <tr key={label}>
                          <th className="border px-2 py-1 text-left">{label}</th>
                          <td className="border px-2 py-1 font-mono">{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {detail.tieneFirmaAuditor && detail.firmaAuditorDataUrl ? (
                <div className="rounded-md border p-3">
                  <div className="text-xs text-muted-foreground">Firma registrada</div>
                  <img src={detail.firmaAuditorDataUrl} alt="Firma" className="mt-1 h-16 object-contain" />
                  <div className="text-xs text-muted-foreground">
                    {detail.firmaAuditorByNombre}
                    {detail.firmaAuditorCargo ? ` · ${detail.firmaAuditorCargo}` : ''} · {detail.firmaAuditorAt}
                  </div>
                </div>
              ) : null}

              {canReview && detail.estado === 'enviado' ? (
                <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <div className="text-sm font-medium">Revisión de auditoría</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Fecha recepción</Label>
                      <Input type="date" value={fechaRecepcion} onChange={(e) => setFechaRecepcion(e.target.value)} />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Validación</Label>
                      <Textarea rows={2} value={validacionNota} onChange={(e) => setValidacionNota(e.target.value)} />
                    </div>
                    {(() => {
                      const keys = payrollFieldKeys(template?.fields ?? []);
                      const special = new Set([keys.aplica, keys.monto, keys.detalle].filter(Boolean));
                      const aplicaYes = keys.aplica ? isAffirmative(auditExtras[keys.aplica]) : false;
                      const otros = auditFields.filter((field) => !special.has(field.key));
                      return (
                        <>
                          {keys.aplica ? (
                            <div className="space-y-1 sm:col-span-2">
                              <Label>¿Aplica descuento a colaboradores?</Label>
                              <div className="flex gap-2">
                                {['Sí', 'No'].map((option) => (
                                  <Button
                                    key={option}
                                    type="button"
                                    size="sm"
                                    variant={
                                      (option === 'Sí' && aplicaYes) || (option === 'No' && auditExtras[keys.aplica!] && !aplicaYes)
                                        ? 'default'
                                        : 'outline'
                                    }
                                    onClick={() =>
                                      setAuditExtras((prev) => ({ ...prev, [keys.aplica!]: option }))
                                    }
                                  >
                                    {option}
                                  </Button>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          {aplicaYes && keys.monto ? (
                            <div className="space-y-1">
                              <Label>Monto del descuento</Label>
                              <Input
                                inputMode="decimal"
                                value={auditExtras[keys.monto] ?? ''}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setAuditExtras((prev) => {
                                    const next = { ...prev, [keys.monto!]: value };
                                    if (keys.detalle) {
                                      next[keys.detalle] = redistributeNomina(prev[keys.detalle], parseLooseMoney(value));
                                    }
                                    return next;
                                  });
                                }}
                              />
                            </div>
                          ) : null}
                          {aplicaYes && keys.detalle ? (
                            <div className="sm:col-span-2">
                              <ExtornoNominaEditor
                                raw={auditExtras[keys.detalle] ?? ''}
                                total={parseLooseMoney(keys.monto ? auditExtras[keys.monto] : '')}
                                onChange={(serialized, nextTotal) =>
                                  setAuditExtras((prev) => ({
                                    ...prev,
                                    [keys.detalle!]: serialized,
                                    ...(keys.monto ? { [keys.monto]: nextTotal.toFixed(2) } : {}),
                                  }))
                                }
                              />
                            </div>
                          ) : null}
                          {otros.map((field) => (
                            <div key={field.key} className="space-y-1 sm:col-span-2">
                              <Label>
                                {field.label}
                                {field.required ? ' *' : ''}
                              </Label>
                              {field.type === 'textarea' ? (
                                <Textarea
                                  rows={2}
                                  value={auditExtras[field.key] ?? ''}
                                  onChange={(event) =>
                                    setAuditExtras((prev) => ({ ...prev, [field.key]: event.target.value }))
                                  }
                                />
                              ) : (
                                <Input
                                  value={auditExtras[field.key] ?? ''}
                                  onChange={(event) =>
                                    setAuditExtras((prev) => ({ ...prev, [field.key]: event.target.value }))
                                  }
                                />
                              )}
                            </div>
                          ))}
                        </>
                      );
                    })()}
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Nota (rechazo / observación)</Label>
                      <Textarea rows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busyAction} onClick={() => setFirmarOpen(true)}>
                      {busyAction ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PenLine className="mr-2 h-4 w-4" />}
                      Firmar
                    </Button>
                    <Button variant="secondary" disabled={busyAction} onClick={() => void runTransition('observe')}>
                      Observar
                    </Button>
                    <Button variant="destructive" disabled={busyAction} onClick={() => void runTransition('reject')}>
                      <XCircle className="mr-2 h-4 w-4" /> Rechazar
                    </Button>
                  </div>
                </div>
              ) : null}

              {canPay && detail.estado === 'aprobado' ? (
                <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Banknote className="h-4 w-4" /> Procesar pago (Tesorería)
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Fecha de proceso</Label>
                      <Input type="date" value={payFecha} onChange={(e) => setPayFecha(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Método de pago</Label>
                      <Select value={payMetodo} onValueChange={setPayMetodo}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(EXTORNO_METODO_LABEL).map(([k, lab]) => (
                            <SelectItem key={k} value={k}>
                              {lab}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Referencia / nro. operación</Label>
                      <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Si la cuenta no existe o el dato está mal</Label>
                      <Textarea
                        rows={2}
                        placeholder="Motivo para devolver a la sede (cuenta incorrecta, no existe, etc.)"
                        value={payNote}
                        onChange={(e) => setPayNote(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyAction}
                        onClick={() => void runTransition('devolver')}
                      >
                        Devolver a sede para corregir
                      </Button>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Comprobante de pago *</Label>
                      <Input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          void fileToDataUrl(f).then((d) => {
                            setPayComprobante(d);
                            setPayComprobanteNombre(f.name);
                          });
                        }}
                      />
                    </div>
                  </div>
                  <Button disabled={busyAction} onClick={() => void runTransition('pay')}>
                    {busyAction ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Marcar como pagado
                  </Button>
                </div>
              ) : null}

              {detail.historial && detail.historial.length > 0 ? (
                <div className="space-y-1">
                  <div className="text-sm font-medium">Historial</div>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                    {detail.historial.map((h) => (
                      <li key={h.id}>
                        {h.createdAt} · {h.accion} → {h.toEstado}
                        {h.userNombre ? ` · ${h.userNombre}` : ''}
                        {h.nota ? ` · ${h.nota}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <DialogFooter>
                {((detail.estado === 'borrador' || detail.estado === 'observado') && canEdit) ||
                canTouchAsAuditor(detail.estado) ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDetail(null);
                      openEdit(detail);
                    }}
                  >
                    Editar solicitud
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setDetail(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
    </ExtornosLocalBoundary>
  );
}

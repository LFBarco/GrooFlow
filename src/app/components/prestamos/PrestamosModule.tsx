import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  LayoutDashboard,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { PrestamosDashboard } from './PrestamosDashboard';
import { loadXlsx, type XlsxModule } from '../../utils/loadXlsx';
import { toast } from 'sonner';

import type {
  Prestamo,
  PrestamoCapabilities,
  PrestamoCuota,
  PrestamoCuotaDraft,
  PrestamoDraft,
  PrestamoGraciaTipo,
  PrestamoMoneda,
  PrestamoReglaVencimiento,
  PrestamoSeguroModalidad,
  PrestamoSeguroModo,
  PrestamoStats,
  PrestamoTasaConvencion,
  PrestamoTipo,
} from '../../types/prestamos';
import {
  buildScheduleSbs,
  DEFAULT_TASA_SEGURO_BCP,
  diffDays,
  parseYmd,
  recalcRowAmounts,
  type SeguroModoCalc,
} from '../../utils/prestamosScheduleSbs';
import {
  createPrestamo,
  deletePrestamo,
  deletePrestamoCronogramaPdf,
  fetchPrestamo,
  fetchPrestamoCronogramaPdf,
  fetchPrestamos,
  fetchPrestamosCapabilities,
  fetchPrestamosCuotas,
  fetchPrestamosStats,
  fileToDataUrl,
  marcarPrestamoCuota,
  PrestamosApiError,
  regenerarPrestamoCronograma,
  updatePrestamo,
  uploadPrestamoCronogramaPdf,
} from '../../utils/prestamosApi';
import {
  extractPrestamoFieldsFromPdfFile,
  extractPrestamoFieldsFromText,
  type PrestamoCuotaImport,
} from '../../utils/prestamosPdfExtract';
import type { ConfigStructure } from '../../data/initialData';
import {
  listExpenseCashFlowConcepts,
  type CashFlowExpenseConceptOption,
} from '../../utils/prestamosCashFlowSync';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { Badge } from '../ui/badge';
import { Switch } from '../ui/switch';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

type Props = {
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Config del flujo de caja (categorías/conceptos de egreso). */
  cashFlowConfig?: ConfigStructure;
  /** Sincroniza cuotas del crédito → egresos del flujo. */
  onSyncCashFlow?: (prestamo: Prestamo) => Promise<void> | void;
  /** Quita egresos del flujo al eliminar el crédito. */
  onRemoveCashFlow?: (prestamoId: string) => Promise<void> | void;
};

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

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

function fmtDateTime(raw?: string | null) {
  if (!raw) return '—';
  const normalized = /T|\s\d{2}:/.test(raw) ? raw.replace(' ', 'T') : `${raw.slice(0, 10)}T00:00:00`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) {
    const day = fmtDate(raw);
    const time = raw.includes(' ') || raw.includes('T') ? String(raw).slice(11, 16) : '';
    return time ? `${day} ${time}` : day;
  }
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function initialsFromName(name?: string | null): string {
  const n = (name || '').trim();
  if (!n) return '';
  const parts = n.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function PagadoAuditCell({ cuota }: { cuota: PrestamoCuota }) {
  if (!cuota.pagado) {
    return <span className="text-amber-700 text-xs font-semibold">PENDIENTE</span>;
  }
  const initials = (cuota.pagadoByIniciales || initialsFromName(cuota.pagadoByNombre) || '').trim();
  const title = [cuota.pagadoByNombre, cuota.pagadoAt ? fmtDateTime(cuota.pagadoAt) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex flex-col gap-0.5 min-w-[7.5rem]" title={title || undefined}>
      <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-semibold">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        PAGADO
      </span>
      <span className="text-[10px] text-muted-foreground leading-tight whitespace-nowrap">
        {fmtDateTime(cuota.pagadoAt)}
        {initials ? ` · ${initials}` : ''}
      </span>
    </div>
  );
}

function pct(n: number) {
  return `${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function estadoBadge(estado: string) {
  const e = estado.toUpperCase();
  if (e === 'ACTIVO') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (e === 'LIQUIDADO') return 'bg-sky-100 text-sky-800 border-sky-200';
  if (e === 'CANCELADO') return 'bg-slate-100 text-slate-700 border-slate-200';
  if (e === 'VENCIDO') return 'bg-rose-100 text-rose-800 border-rose-200';
  return 'bg-muted text-muted-foreground';
}

function emptyDraft(): PrestamoDraft {
  const today = new Date();
  const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return {
    motivo: '',
    nombre: '',
    tipo: 'TERCEROS',
    plazoMeses: 12,
    tasaAnual: 24,
    tasaConvencion: 'sbs',
    monto: 0,
    moneda: 'SOLES',
    fechaDesembolso: ymd,
    fechaInicio: '',
    periodoGraciaMeses: 0,
    graciaTipo: 'parcial',
    reglaVencimiento: 'fijo',
    tasaSeguroMensual: DEFAULT_TASA_SEGURO_BCP,
    seguroModo: 'auto',
    seguroModalidad: 'incluido',
    seguroFijo: 0,
    saldoInicialCorte: undefined,
    fechaUltimoVencimientoPrevio: '',
    fechaCuotaCorte: '',
    diasInteresCorte: undefined,
    estado: 'ACTIVO',
    notas: '',
    cuotas: undefined,
    cashFlowSync: true,
    cashFlowCategory: 'Préstamos',
    cashFlowSubcategory: '',
    cashFlowConcept: '(1) PRESTAMOS BCP',
  };
}

function cashFlowOptionKey(opt: Pick<CashFlowExpenseConceptOption, 'category' | 'subcategory' | 'concept'>) {
  return `${opt.category}||${opt.subcategory || ''}||${opt.concept}`;
}

function applyCashFlowOptionToDraft(
  d: PrestamoDraft,
  opt: CashFlowExpenseConceptOption | undefined
): PrestamoDraft {
  if (!opt) return d;
  return {
    ...d,
    cashFlowCategory: opt.category,
    cashFlowSubcategory: opt.subcategory || '',
    cashFlowConcept: opt.concept,
  };
}

function toCuotaDrafts(rows: PrestamoCuotaImport[]): PrestamoCuotaDraft[] {
  return rows.map((c) => ({
    nroCuota: c.nroCuota,
    fechaVencimiento: c.fechaVencimiento,
    saldoCapital: c.saldoCapital,
    amortizacion: c.amortizacion,
    interes: c.interes,
    seguroDesgravamen: c.seguroDesgravamen,
    cuota: c.cuota,
    locked: false,
  }));
}

function prestamoCuotasToDraft(rows: PrestamoCuota[] | undefined): PrestamoCuotaDraft[] | undefined {
  if (!rows?.length) return undefined;
  return rows.map((c, i) => ({
    nroCuota: c.nroCuota || i + 1,
    fechaVencimiento: (c.fechaVencimiento || '').slice(0, 10),
    saldoCapital: c.saldoCapital ?? 0,
    amortizacion: c.amortizacion ?? 0,
    interes: c.interes ?? 0,
    seguroDesgravamen: c.seguroDesgravamen ?? 0,
    cuota: c.cuota ?? 0,
    locked: c.locked === true,
    enGracia: c.enGracia === true,
  }));
}

/** Último índice bloqueado consecutivo desde el inicio (−1 si ninguno). */
function lastConsecutiveLockedIndex(rows: PrestamoCuotaDraft[]): number {
  let cut = -1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]?.locked) cut = i;
    else break;
  }
  return cut;
}

function addMonthsYmd(ymd: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function cuotaTotalFromParts(amort: number, interes: number, seguro: number) {
  return round2(amort + interes + seguro);
}

function emptyCuotaRow(nro: number, fecha: string, saldo = 0): PrestamoCuotaDraft {
  return {
    nroCuota: nro,
    fechaVencimiento: fecha,
    saldoCapital: saldo,
    amortizacion: 0,
    interes: 0,
    seguroDesgravamen: 0,
    cuota: 0,
  };
}

function renumberCuotas(rows: PrestamoCuotaDraft[]): PrestamoCuotaDraft[] {
  return rows.map((c, i) => ({ ...c, nroCuota: i + 1 }));
}

function tasaDisplay(p: { tasaAnual?: number; tasaMensual?: number }) {
  const anual = p.tasaAnual ?? (p.tasaMensual != null ? p.tasaMensual * 12 : 0);
  return pct(anual);
}

function KpiCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'warn' | 'ok';
}) {
  const toneClass =
    tone === 'warn'
      ? 'border-amber-300/70 bg-amber-50/60 dark:bg-amber-950/20'
      : tone === 'ok'
        ? 'border-emerald-300/70 bg-emerald-50/60 dark:bg-emerald-950/20'
        : 'border-border/70 bg-card/80';
  return (
    <div className={`rounded-xl border px-4 py-3 shadow-sm ${toneClass}`}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function PrestamosModule({
  canAdd = true,
  canEdit = true,
  canDelete = true,
  cashFlowConfig,
  onSyncCashFlow,
  onRemoveCashFlow,
}: Props) {
  const [tab, setTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const cashFlowConcepts = useMemo(
    () => (cashFlowConfig ? listExpenseCashFlowConcepts(cashFlowConfig) : []),
    [cashFlowConfig]
  );
  const [caps, setCaps] = useState<PrestamoCapabilities | null>(null);
  const [stats, setStats] = useState<PrestamoStats | null>(null);
  const [items, setItems] = useState<Prestamo[]>([]);
  const [cuotas, setCuotas] = useState<PrestamoCuota[]>([]);
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('ACTIVO');
  const [tipo, setTipo] = useState('TODOS');
  const [moneda, setMoneda] = useState('TODAS');
  const [anio, setAnio] = useState(String(new Date().getFullYear()));
  const [mes, setMes] = useState('TODOS');
  const [pagadoFiltro, setPagadoFiltro] = useState('TODOS');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Prestamo | null>(null);
  const [draft, setDraft] = useState<PrestamoDraft>(emptyDraft());
  const [detail, setDetail] = useState<Prestamo | null>(null);
  const [extractHint, setExtractHint] = useState<string>('');
  const [pasteText, setPasteText] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  const allowAdd = canAdd && (caps?.canAdd ?? true);
  const allowEdit = canEdit && (caps?.canEdit ?? true);
  const allowDelete = canDelete && (caps?.canDelete ?? true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, s, list, cron] = await Promise.all([
        fetchPrestamosCapabilities(),
        fetchPrestamosStats(),
        fetchPrestamos({
          q: q.trim() || undefined,
          estado: estado === 'TODOS' ? undefined : estado,
          tipo: tipo === 'TODOS' ? undefined : tipo,
          moneda: moneda === 'TODAS' ? undefined : moneda,
        }),
        fetchPrestamosCuotas({
          q: q.trim() || undefined,
          estado: estado === 'TODOS' ? undefined : estado,
          tipo: tipo === 'TODOS' ? undefined : tipo,
          moneda: moneda === 'TODAS' ? undefined : moneda,
          anio: anio && anio !== 'TODOS' ? Number(anio) : undefined,
          mes: mes !== 'TODOS' ? Number(mes) : undefined,
          pagado: pagadoFiltro === 'TODOS' ? undefined : pagadoFiltro,
          vista: tab === 'vencimientos' ? 'vencidas' : tab === 'mes' ? 'mes' : undefined,
        }),
      ]);
      setCaps(c);
      setStats(s);
      setItems(list);
      setCuotas(cron);
    } catch (e) {
      const msg = e instanceof PrestamosApiError ? e.message : 'No se pudo cargar Préstamos.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [q, estado, tipo, moneda, anio, mes, pagadoFiltro, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setDraft(emptyDraft());
    setExtractHint('');
    setPasteText('');
    setFormOpen(true);
  };

  const fillEditDraft = (p: Prestamo) => {
    const existingCuotas = prestamoCuotasToDraft(p.cuotas);
    const hasLocked = Boolean(existingCuotas?.some((c) => c.locked));
    setEditing(p);
    setDraft({
      nroCredito: p.nroCredito,
      estado: p.estado,
      motivo: p.motivo,
      nombre: p.nombre,
      tipo: p.tipo as PrestamoTipo,
      plazoMeses: p.plazoMeses,
      tasaAnual: p.tasaAnual ?? (p.tasaMensual != null ? p.tasaMensual * 12 : 0),
      tasaConvencion: 'sbs',
      monto: p.monto,
      moneda: p.moneda as PrestamoMoneda,
      fechaInicio: p.fechaInicio?.slice(0, 10) || '',
      fechaDesembolso: p.fechaDesembolso?.slice(0, 10) || '',
      periodoGraciaMeses: p.periodoGraciaMeses ?? 0,
      graciaTipo: (p.graciaTipo as PrestamoGraciaTipo) || 'parcial',
      reglaVencimiento: (p.reglaVencimiento as PrestamoReglaVencimiento) || 'fijo',
      tasaSeguroMensual: p.tasaSeguroMensual ?? DEFAULT_TASA_SEGURO_BCP,
      seguroModo: (p.seguroModo as PrestamoSeguroModo) || 'auto',
      seguroModalidad: (p.seguroModalidad as PrestamoSeguroModalidad) || 'incluido',
      seguroFijo: p.seguroFijo ?? p.seguroMensual ?? 0,
      saldoInicialCorte: p.saldoInicialCorte ?? undefined,
      fechaUltimoVencimientoPrevio: p.fechaUltimoVencimientoPrevio?.slice(0, 10) || '',
      fechaCuotaCorte: p.fechaCuotaCorte?.slice(0, 10) || '',
      diasInteresCorte:
        p.diasInteresCorte !== null && p.diasInteresCorte !== undefined
          ? Number(p.diasInteresCorte)
          : undefined,
      notas: p.notas || '',
      // Solo abrir en modo manual si hay filas bloqueadas; si no, mostrar vista previa en vivo SBS.
      cuotas: hasLocked ? existingCuotas : undefined,
      cashFlowSync: p.cashFlowSync === true,
      cashFlowCategory: p.cashFlowCategory || 'Préstamos',
      cashFlowSubcategory: p.cashFlowSubcategory || '',
      cashFlowConcept: p.cashFlowConcept || '(1) PRESTAMOS BCP',
    });
    setExtractHint(
      hasLocked
        ? `Cronograma manual con filas bloqueadas (${existingCuotas?.length ?? 0} cuotas).`
        : ''
    );
  };

  const openEdit = (p: Prestamo) => {
    setPasteText('');
    fillEditDraft(p);
    setFormOpen(true);
    if (!p.cuotas?.length) {
      void (async () => {
        try {
          const full = await fetchPrestamo(p.id);
          fillEditDraft(full);
        } catch {
          /* deja el draft parcial */
        }
      })();
    }
  };

  const applyExtract = (
    fields: Partial<PrestamoDraft>,
    found: string[],
    warnings: string[],
    cuotas: PrestamoCuotaImport[] = []
  ) => {
    if (found.length === 0) {
      toast.message(warnings[0] || 'Sin campos detectados.');
      setExtractHint(warnings.join(' '));
      return;
    }
    const imported = cuotas.length > 0 ? toCuotaDrafts(cuotas) : fields.cuotas;
    setDraft((d) => ({
      ...d,
      ...fields,
      cuotas: imported && imported.length > 0 ? imported : undefined,
      tasaConvencion: (fields.tasaConvencion as PrestamoTasaConvencion) || d.tasaConvencion || 'tea_compuesta',
    }));
    const cuotaMsg =
      imported && imported.length > 0
        ? ` · ${imported.length} cuotas del banco listas para importar (montos exactos).`
        : '';
    setExtractHint(
      `Campos: ${found.join(', ')}.${cuotaMsg} ${warnings[0] || 'Verifica antes de guardar.'}`
    );
    toast.success(
      imported && imported.length > 0
        ? `Rellenado + ${imported.length} cuotas importadas del cronograma.`
        : `Se rellenaron: ${found.join(', ')}`
    );
  };

  const onExtractPdf = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await extractPrestamoFieldsFromPdfFile(file);
      applyExtract(r.fields, r.found, r.warnings, r.cuotas);
    } catch {
      toast.error('No se pudo leer el archivo.');
    } finally {
      setBusy(false);
    }
  };

  const onExtractPaste = () => {
    if (!pasteText.trim()) {
      toast.error('Pega el texto del cronograma o contrato.');
      return;
    }
    const r = extractPrestamoFieldsFromText(pasteText);
    applyExtract(r.fields, r.found, r.warnings, r.cuotas);
  };

  const clearImportedCuotas = () => {
    setDraft((d) => ({ ...d, cuotas: undefined }));
    setExtractHint('Modo automático activo: vista previa SBS actualizada en tiempo real.');
  };

  /** Vista previa en vivo del cronograma SBS cuando NO está activo el modo manual. */
  const livePreviewRows = useMemo(() => {
    if (draft.cuotas && draft.cuotas.length > 0) return [];
    const plazo = Math.floor(Number(draft.plazoMeses) || 0);
    const monto = Number(draft.monto) || 0;
    if (monto <= 0 || plazo <= 0 || plazo > 360) return [];
    const fechaDesembolso = (draft.fechaDesembolso || '').slice(0, 10);
    const fechaPrimeraCuota =
      (draft.fechaInicio || '').slice(0, 10) ||
      (fechaDesembolso ? addMonthsYmd(fechaDesembolso, 1) : '');
    if (!fechaPrimeraCuota || !/^\d{4}-\d{2}-\d{2}$/.test(fechaPrimeraCuota)) return [];
    const desembolsoEff =
      fechaDesembolso && /^\d{4}-\d{2}-\d{2}$/.test(fechaDesembolso)
        ? fechaDesembolso
        : addMonthsYmd(fechaPrimeraCuota, -1);
    try {
      return buildScheduleSbs({
        monto,
        tasaAnual: Number(draft.tasaAnual) || 0,
        plazoMeses: plazo,
        fechaDesembolso: desembolsoEff,
        fechaPrimeraCuota,
        saldoInicialCorte:
          draft.saldoInicialCorte != null && draft.saldoInicialCorte > 0
            ? draft.saldoInicialCorte
            : undefined,
        fechaUltimoVencimientoPrevio: draft.fechaUltimoVencimientoPrevio || undefined,
        fechaCuotaCorte: draft.fechaCuotaCorte || undefined,
        diasInteresCorte:
          draft.diasInteresCorte != null && draft.diasInteresCorte > 0
            ? draft.diasInteresCorte
            : undefined,
        periodoGraciaMeses: draft.periodoGraciaMeses ?? 0,
        graciaTipo: (draft.graciaTipo as PrestamoGraciaTipo) || 'parcial',
        reglaVencimiento: (draft.reglaVencimiento as PrestamoReglaVencimiento) || 'fijo',
        tasaSeguroMensual: draft.tasaSeguroMensual ?? DEFAULT_TASA_SEGURO_BCP,
        seguroModo: (draft.seguroModo as SeguroModoCalc) || 'auto',
        seguroModalidad: (draft.seguroModalidad as PrestamoSeguroModalidad) || 'incluido',
        seguroFijo: draft.seguroFijo ?? 0,
      });
    } catch {
      return [];
    }
  }, [
    draft.cuotas,
    draft.monto,
    draft.tasaAnual,
    draft.plazoMeses,
    draft.fechaDesembolso,
    draft.fechaInicio,
    draft.saldoInicialCorte,
    draft.fechaUltimoVencimientoPrevio,
    draft.fechaCuotaCorte,
    draft.diasInteresCorte,
    draft.periodoGraciaMeses,
    draft.graciaTipo,
    draft.reglaVencimiento,
    draft.tasaSeguroMensual,
    draft.seguroModo,
    draft.seguroModalidad,
    draft.seguroFijo,
  ]);

  /**
   * Recalcula cuota constante SBS.
   * Si hay filas locked consecutivas desde el inicio, solo regenera el tramo libre
   * usando saldo y fecha de la última fila bloqueada (reprogramaciones / gracia irregular).
   */
  const recalcularCuotaConstanteSbs = (respetarFechas = true) => {
    const existing = draft.cuotas ?? [];
    const cut = lastConsecutiveLockedIndex(existing);
    const lockedPrefix = cut >= 0 ? existing.slice(0, cut + 1) : [];
    const freeTail = cut >= 0 ? existing.slice(cut + 1) : existing;

    if (cut >= 0 && freeTail.length === 0) {
      toast.error('Todas las cuotas están bloqueadas. Desbloquea al menos una para recalcular.');
      return;
    }

    const saldoBase =
      cut >= 0 ? round2(lockedPrefix[lockedPrefix.length - 1]?.saldoCapital ?? 0) : draft.monto;
    const fechaInicioTramo =
      cut >= 0
        ? lockedPrefix[lockedPrefix.length - 1]?.fechaVencimiento || draft.fechaDesembolso
        : draft.fechaDesembolso;

    if (saldoBase <= 0) {
      toast.error(
        cut >= 0
          ? 'El saldo de la última cuota bloqueada debe ser mayor a 0.'
          : 'Completa el monto del crédito.'
      );
      return;
    }
    if (!fechaInicioTramo) {
      toast.error('Indica fecha de desembolso o vencimiento de la última cuota bloqueada.');
      return;
    }

    const plazoRestante =
      freeTail.length > 0
        ? freeTail.length
        : Math.max(1, (draft.plazoMeses || 0) - lockedPrefix.length);

    const primeraLibre =
      freeTail[0]?.fechaVencimiento ||
      draft.fechaInicio ||
      (cut < 0 ? existing[0]?.fechaVencimiento : undefined) ||
      addMonthsYmd(fechaInicioTramo, 1);

    if (!primeraLibre) {
      toast.error('Indica la fecha de la 1.ª cuota del tramo a recalcular.');
      return;
    }

    try {
      const regla = (draft.reglaVencimiento as PrestamoReglaVencimiento) || 'fijo';
      // Tramo libre: respetar fechas de la grilla si regla fija; hábil regenera desde día base del tramo.
      const overrides =
        respetarFechas && regla === 'fijo' && freeTail.length > 0
          ? freeTail.map((c) => c.fechaVencimiento || null)
          : undefined;

      const rows = buildScheduleSbs({
        monto: draft.monto > 0 ? draft.monto : saldoBase,
        saldoInicialCorte:
          cut >= 0
            ? saldoBase
            : draft.saldoInicialCorte != null && draft.saldoInicialCorte > 0
              ? draft.saldoInicialCorte
              : undefined,
        tasaAnual: draft.tasaAnual,
        plazoMeses: plazoRestante,
        fechaDesembolso: fechaInicioTramo,
        fechaUltimoVencimientoPrevio:
          cut >= 0
            ? fechaInicioTramo
            : draft.fechaUltimoVencimientoPrevio || undefined,
        fechaCuotaCorte: cut >= 0 ? undefined : draft.fechaCuotaCorte || undefined,
        diasInteresCorte:
          cut >= 0
            ? undefined
            : draft.diasInteresCorte != null && draft.diasInteresCorte > 0
              ? draft.diasInteresCorte
              : undefined,
        fechaPrimeraCuota: primeraLibre,
        // Gracia irregular ya va en filas bloqueadas; el tramo libre amortiza desde saldoBase.
        periodoGraciaMeses: cut >= 0 ? 0 : draft.periodoGraciaMeses ?? 0,
        graciaTipo: (draft.graciaTipo as PrestamoGraciaTipo) || 'parcial',
        reglaVencimiento: regla,
        tasaSeguroMensual: draft.tasaSeguroMensual ?? DEFAULT_TASA_SEGURO_BCP,
        seguroModo: (draft.seguroModo as SeguroModoCalc) || 'auto',
        seguroModalidad: (draft.seguroModalidad as PrestamoSeguroModalidad) || 'incluido',
        seguroFijo: draft.seguroFijo ?? 0,
        fechasOverride: overrides,
      });

      const recalculated: PrestamoCuotaDraft[] = rows.map((r, i) => ({
        nroCuota: lockedPrefix.length + i + 1,
        fechaVencimiento: r.fechaVencimiento,
        saldoCapital: r.saldoCapital,
        amortizacion: r.amortizacion,
        interes: r.interes,
        seguroDesgravamen: r.seguroDesgravamen,
        cuota: r.cuota,
        dias: r.dias,
        enGracia: r.enGracia,
        locked: false,
      }));

      const merged = renumberCuotas([
        ...lockedPrefix.map((c) => ({ ...c, locked: true })),
        ...recalculated,
      ]);

      setDraft((d) => ({
        ...d,
        tasaConvencion: 'sbs',
        fechaInicio: d.fechaInicio || (lockedPrefix[0]?.fechaVencimiento ?? primeraLibre),
        plazoMeses: merged.length,
        cuotas: merged,
      }));

      const refCuota =
        recalculated.find((r) => !r.enGracia)?.cuota ?? recalculated[0]?.cuota ?? 0;
      const hint =
        cut >= 0
          ? `Tramo libre recalculado: ${recalculated.length} cuota(s) desde saldo ${money(saldoBase, draft.moneda)} (${lockedPrefix.length} bloqueada(s)). Cuota ref. ${money(refCuota, draft.moneda)}.`
          : `Cronograma SBS recalculado (${merged.length} cuotas). Cuota ref. ${money(refCuota, draft.moneda)}.`;
      setExtractHint(hint);
      toast.success(
        cut >= 0
          ? `Cuota constante del tramo restante: ${money(refCuota, draft.moneda)}`
          : 'Cuota constante SBS recalculada.'
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo recalcular.');
    }
  };

  const enableManualCronograma = (count?: number) => {
    const baseFecha =
      draft.fechaInicio ||
      (draft.fechaDesembolso ? addMonthsYmd(draft.fechaDesembolso, 1) : new Date().toISOString().slice(0, 10));
    const n = Math.max(1, Math.min(count ?? (draft.plazoMeses || 1), 360));
    const rows: PrestamoCuotaDraft[] = [];
    const saldo = round2(draft.monto || 0);
    for (let i = 0; i < n; i++) {
      rows.push(emptyCuotaRow(i + 1, addMonthsYmd(baseFecha, i), saldo));
    }
    setDraft((d) => ({
      ...d,
      cuotas: rows,
      plazoMeses: n,
      fechaInicio: d.fechaInicio || baseFecha,
    }));
    setExtractHint(
      `Cronograma manual: ${n} filas. Completa amortización, interés y seguro por cuota (la cuota se suma sola).`
    );
  };

  const addManualCuota = () => {
    setDraft((d) => {
      const prev = d.cuotas ?? [];
      const last = prev[prev.length - 1];
      const fecha = last?.fechaVencimiento
        ? addMonthsYmd(last.fechaVencimiento, 1)
        : d.fechaInicio ||
          (d.fechaDesembolso ? addMonthsYmd(d.fechaDesembolso, 1) : new Date().toISOString().slice(0, 10));
      // saldoCapital ya es saldo final de la cuota anterior
      const saldo = last != null ? round2(Math.max(0, last.saldoCapital || 0)) : round2(d.monto || 0);
      const next = renumberCuotas([...prev, emptyCuotaRow(prev.length + 1, fecha, saldo)]);
      return { ...d, cuotas: next, plazoMeses: next.length };
    });
  };

  /**
   * saldoCapital = saldo DESPUÉS de amortizar.
   * Propaga desde `fromIndex` hacia abajo: saldo_i = saldoInicio_i − amort_i.
   */
  const cascadeSaldosFrom = (
    rows: PrestamoCuotaDraft[],
    fromIndex: number,
    montoInicial: number
  ): PrestamoCuotaDraft[] => {
    if (rows.length === 0) return rows;
    const out = rows.map((r) => ({ ...r }));
    const start = Math.max(0, fromIndex);
    for (let i = start; i < out.length; i++) {
      const inicio =
        i === 0 ? round2(montoInicial) : round2(out[i - 1]!.saldoCapital || 0);
      const amort = out[i]!.amortizacion || 0;
      out[i] = {
        ...out[i]!,
        saldoCapital: round2(Math.max(0, inicio - amort)),
      };
    }
    return out;
  };

  const toggleCuotaLocked = (index: number) => {
    setDraft((d) => {
      const rows = [...(d.cuotas ?? [])];
      const cur = rows[index];
      if (!cur) return d;
      rows[index] = { ...cur, locked: !cur.locked };
      return { ...d, cuotas: rows };
    });
  };

  const updateManualCuota = (index: number, patch: Partial<PrestamoCuotaDraft>, recalcTotal = true) => {
    setDraft((d) => {
      let rows = [...(d.cuotas ?? [])];
      const cur = rows[index];
      if (!cur) return d;
      const next = { ...cur, ...patch };

      const moneyEdited = (
        ['amortizacion', 'interes', 'seguroDesgravamen', 'cuota', 'saldoCapital'] as const
      ).some((k) => k in patch);
      // Edición manual de montos → bloquea la fila (candado)
      if (moneyEdited && !('locked' in patch)) {
        next.locked = true;
      }

      // Spec §5.1: al editar fecha, recalcular días + interés/seguro de la fila
      if ('fechaVencimiento' in patch && next.fechaVencimiento) {
        try {
          const prevDate =
            index === 0
              ? d.fechaUltimoVencimientoPrevio ||
                d.fechaDesembolso ||
                next.fechaVencimiento
              : rows[index - 1]?.fechaVencimiento || d.fechaDesembolso || next.fechaVencimiento;
          const dias = Math.max(0, diffDays(parseYmd(prevDate), parseYmd(next.fechaVencimiento)));
          const capitalCorte =
            d.saldoInicialCorte != null && d.saldoInicialCorte > 0
              ? d.saldoInicialCorte
              : d.monto || 0;
          const saldoInicio =
            index === 0
              ? round2(capitalCorte)
              : round2(rows[index - 1]?.saldoCapital ?? capitalCorte);
          const amounts = recalcRowAmounts(
            saldoInicio,
            dias,
            d.tasaAnual,
            (d.seguroModo as SeguroModoCalc) || 'auto',
            d.tasaSeguroMensual ?? DEFAULT_TASA_SEGURO_BCP,
            d.seguroFijo ?? 0
          );
          next.dias = amounts.dias;
          next.interes = amounts.interes;
          next.seguroDesgravamen = amounts.seguroDesgravamen;
          next.cuota = cuotaTotalFromParts(next.amortizacion, next.interes, next.seguroDesgravamen);
        } catch {
          /* fecha incompleta */
        }
      } else if (recalcTotal && !('cuota' in patch) && !('saldoCapital' in patch)) {
        next.cuota = cuotaTotalFromParts(next.amortizacion, next.interes, next.seguroDesgravamen);
      }

      // Si editan amortización (y no forzan saldo), recalcular saldo de esta fila
      if ('amortizacion' in patch && !('saldoCapital' in patch)) {
        const inicio =
          index === 0
            ? round2(d.monto || 0)
            : round2(rows[index - 1]?.saldoCapital ?? d.monto ?? 0);
        next.saldoCapital = round2(Math.max(0, inicio - (next.amortizacion || 0)));
      }

      rows[index] = next;
      if ('amortizacion' in patch || 'saldoCapital' in patch) {
        const from = 'saldoCapital' in patch && !('amortizacion' in patch) ? index + 1 : index;
        rows = cascadeSaldosFrom(rows, from, d.monto || 0);
      }
      return { ...d, cuotas: rows, plazoMeses: Math.max(d.plazoMeses, rows.length) };
    });
  };

  const removeManualCuota = (index: number) => {
    setDraft((d) => {
      const next = renumberCuotas((d.cuotas ?? []).filter((_, i) => i !== index));
      return {
        ...d,
        cuotas: next.length > 0 ? next : undefined,
        plazoMeses: next.length > 0 ? next.length : d.plazoMeses,
      };
    });
  };

  const saveDraft = async () => {
    if (!draft.motivo.trim() || !draft.nombre.trim()) {
      toast.error('Completa motivo y nombre.');
      return;
    }
    const manual = draft.cuotas && draft.cuotas.length > 0 ? draft.cuotas : undefined;
    const plazo = manual?.length || draft.plazoMeses;
    if (draft.monto <= 0 || plazo <= 0) {
      toast.error('Monto y plazo deben ser mayores a 0.');
      return;
    }
    if (manual) {
      const bad = manual.findIndex((c) => !c.fechaVencimiento);
      if (bad >= 0) {
        toast.error(`La cuota ${bad + 1} no tiene fecha de vencimiento.`);
        return;
      }
    }
    setBusy(true);
    try {
      const payload: PrestamoDraft = {
        ...draft,
        plazoMeses: plazo,
        tasaConvencion: draft.tasaConvencion || 'sbs',
        graciaTipo: draft.graciaTipo || 'parcial',
        reglaVencimiento: draft.reglaVencimiento || 'fijo',
        seguroModalidad: draft.seguroModalidad || 'incluido',
        saldoInicialCorte:
          draft.saldoInicialCorte != null && draft.saldoInicialCorte > 0
            ? draft.saldoInicialCorte
            : null,
        fechaUltimoVencimientoPrevio: draft.fechaUltimoVencimientoPrevio || null,
        fechaCuotaCorte: draft.fechaCuotaCorte || null,
        diasInteresCorte:
          draft.diasInteresCorte != null && draft.diasInteresCorte > 0
            ? draft.diasInteresCorte
            : null,
        cuotas: manual,
      };
      let saved: Prestamo | null = null;
      if (editing) {
        saved = await updatePrestamo(editing.id, payload);
        if (payload.cuotas && payload.cuotas.length > 0) {
          saved = await regenerarPrestamoCronograma(editing.id, {
            force: true,
            ...payload,
            cuotas: payload.cuotas,
          });
          toast.success(`Crédito actualizado con cronograma manual (${payload.cuotas.length} cuotas).`);
        } else {
          // En modo automático, recalcular cronograma en servidor preservando marcas de pago.
          saved = await regenerarPrestamoCronograma(editing.id, {
            force: true,
            ...payload,
            cuotas: undefined,
          });
          toast.success('Crédito y cronograma actualizados (pagos preservados).');
        }
      } else {
        saved = await createPrestamo(payload);
        toast.success(
          payload.cuotas?.length
            ? `Crédito creado con ${payload.cuotas.length} cuota(s) manuales/importadas.`
            : 'Crédito creado con cronograma calculado (TEA).'
        );
      }
      if (saved && onSyncCashFlow) {
        try {
          await onSyncCashFlow(saved);
        } catch {
          toast.warning('Crédito guardado, pero no se pudo sincronizar al flujo de caja.');
        }
      }
      setFormOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (p: Prestamo) => {
    try {
      const full = await fetchPrestamo(p.id);
      setDetail(full);
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo abrir el detalle.');
    }
  };

  const onRegenerar = async () => {
    if (!detail || !allowEdit) return;
    if (
      !window.confirm(
        '¿Regenerar el cronograma con los datos actuales del crédito? Se recalcularán todas las cuotas.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const full = await regenerarPrestamoCronograma(detail.id, {
        force: true,
        monto: detail.monto,
        tasaAnual: detail.tasaAnual,
        tasaConvencion: 'sbs',
        plazoMeses: detail.plazoMeses,
        fechaInicio: detail.fechaInicio?.slice(0, 10) || undefined,
        fechaDesembolso: detail.fechaDesembolso?.slice(0, 10) || undefined,
        saldoInicialCorte: detail.saldoInicialCorte ?? undefined,
        fechaUltimoVencimientoPrevio:
          detail.fechaUltimoVencimientoPrevio?.slice(0, 10) || undefined,
        fechaCuotaCorte: detail.fechaCuotaCorte?.slice(0, 10) || undefined,
        diasInteresCorte:
          detail.diasInteresCorte != null && detail.diasInteresCorte > 0
            ? detail.diasInteresCorte
            : undefined,
        periodoGraciaMeses: detail.periodoGraciaMeses ?? 0,
        graciaTipo: detail.graciaTipo || 'parcial',
        reglaVencimiento: detail.reglaVencimiento || 'fijo',
        seguroModo: detail.seguroModo,
        seguroModalidad: detail.seguroModalidad || 'incluido',
        tasaSeguroMensual: detail.tasaSeguroMensual,
        seguroFijo: detail.seguroFijo,
      });
      setDetail(full);
      toast.success('Cronograma regenerado.');
      if (onSyncCashFlow) {
        try {
          await onSyncCashFlow(full);
        } catch {
          toast.warning('Cronograma regenerado; no se pudo sincronizar al flujo de caja.');
        }
      }
      await load();
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo regenerar.');
    } finally {
      setBusy(false);
    }
  };

  const onUploadCronogramaPdf = async (file: File | null) => {
    if (!detail || !file || !allowEdit) return;
    setPdfBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      await uploadPrestamoCronogramaPdf(detail.id, { dataUrl, nombre: file.name || 'cronograma.pdf' });
      const full = await fetchPrestamo(detail.id);
      setDetail(full);
      toast.success('PDF del cronograma guardado.');
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo subir el PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const onViewCronogramaPdf = async () => {
    if (!detail) return;
    setPdfBusy(true);
    try {
      const pdf = await fetchPrestamoCronogramaPdf(detail.id);
      const w = window.open(pdf.dataUrl, '_blank');
      if (!w) {
        const a = document.createElement('a');
        a.href = pdf.dataUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.click();
      }
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo abrir el PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const onDownloadCronogramaPdf = async () => {
    if (!detail) return;
    setPdfBusy(true);
    try {
      const pdf = await fetchPrestamoCronogramaPdf(detail.id);
      const a = document.createElement('a');
      a.href = pdf.dataUrl;
      a.download = pdf.nombre || 'cronograma.pdf';
      a.click();
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo descargar el PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const onDeleteCronogramaPdf = async () => {
    if (!detail || !allowEdit) return;
    if (!window.confirm('¿Eliminar el PDF del cronograma?')) return;
    setPdfBusy(true);
    try {
      await deletePrestamoCronogramaPdf(detail.id);
      const full = await fetchPrestamo(detail.id);
      setDetail(full);
      toast.success('PDF eliminado.');
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo eliminar el PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const onDelete = async (p: Prestamo) => {
    if (!allowDelete) return;
    if (!window.confirm(`¿Eliminar el crédito N° ${p.nroCredito} (${p.nombre})?`)) return;
    setBusy(true);
    try {
      await deletePrestamo(p.id);
      if (onRemoveCashFlow) {
        try {
          await onRemoveCashFlow(p.id);
        } catch {
          /* el crédito ya se borró */
        }
      }
      toast.success('Crédito eliminado.');
      if (detail?.id === p.id) setDetail(null);
      await load();
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo eliminar.');
    } finally {
      setBusy(false);
    }
  };

  const togglePago = async (cuota: PrestamoCuota) => {
    if (!allowEdit) return;
    setBusy(true);
    const wantPaid = !cuota.pagado;
    try {
      const updated = await marcarPrestamoCuota(cuota.id, wantPaid);
      if (updated.pagado !== wantPaid) {
        toast.error('El servidor no confirmó el cambio de pago. Recarga e intenta de nuevo.');
        return;
      }
      if (updated.pagado) {
        const ini =
          updated.pagadoByIniciales || initialsFromName(updated.pagadoByNombre) || '';
        toast.success('Cuota marcada como pagada.', {
          description: [fmtDateTime(updated.pagadoAt), ini].filter(Boolean).join(' · '),
        });
      } else {
        toast.success('Cuota marcada como pendiente.');
      }
      const prestamoId = detail?.id || cuota.prestamoId;
      if (prestamoId) {
        const full = await fetchPrestamo(prestamoId);
        const confirmed = full.cuotas?.find((c) => c.id === cuota.id);
        if (confirmed && confirmed.pagado !== wantPaid) {
          toast.error('El pago no quedó persistido en el cronograma. Revisa permisos o vuelve a marcar.');
        }
        if (detail?.id === prestamoId) setDetail(full);
        setItems((prev) =>
          prev.map((p) => (p.id === prestamoId ? { ...p, ...full, cuotas: full.cuotas } : p))
        );
        if (onSyncCashFlow) {
          try {
            await onSyncCashFlow(full);
          } catch {
            /* no bloquear el marcado de pago */
          }
        }
      }
      await load();
      if (prestamoId && detail?.id === prestamoId) {
        try {
          setDetail(await fetchPrestamo(prestamoId));
        } catch {
          /* detail ya se actualizó arriba */
        }
      }
    } catch (e) {
      toast.error(e instanceof PrestamosApiError ? e.message : 'No se pudo actualizar la cuota.');
    } finally {
      setBusy(false);
    }
  };

  const exportExcel = async () => {
    XLSX = await loadXlsx();
    const creditosRows = items.map((p) => ({
      'NRO CREDITO': p.nroCredito,
      ESTADO: p.estado,
      MOTIVO: p.motivo,
      NOMBRE: p.nombre,
      TIPO: p.tipo,
      PLAZO: p.plazo,
      'TASA ANUAL': p.tasaAnual ?? p.tasaMensual,
      MONTO: p.monto,
      MONEDA: p.moneda,
      'Fecha Desembolso': fmtDate(p.fechaDesembolso),
      'Fecha Inicio': fmtDate(p.fechaInicio),
      'Gracia (meses)': p.periodoGraciaMeses ?? 0,
      'Tipo gracia': p.graciaTipo ?? 'parcial',
      'Regla vencimiento': p.reglaVencimiento ?? 'fijo',
      'Próximo Vencimiento': fmtDate(p.proximoVencimiento),
      'Cuota a Pagar': p.proximaCuotaMonto ?? '',
      'Saldo Capital': p.saldoCapital,
      'Cuotas pagadas': p.cuotasPagadas,
      'Cuotas pendientes': p.cuotasPendientes,
      'Total interés cronograma': p.totalInteres,
      'Total amortización': p.totalAmortizacion,
    }));

    // Detalle cuota por cuota de cada préstamo del filtro
    const cronogramaRows: Record<string, string | number | boolean | null | undefined>[] = [];
    for (const p of items) {
      const list =
        p.cuotas && p.cuotas.length > 0
          ? p.cuotas
          : cuotas.filter((c) => String(c.prestamoId) === String(p.id));
      for (const c of list) {
        cronogramaRows.push({
          'NRO CREDITO': p.nroCredito,
          ESTADO: p.estado,
          NOMBRE: p.nombre,
          MOTIVO: p.motivo,
          TIPO: p.tipo,
          MONEDA: p.moneda,
          'TASA ANUAL': p.tasaAnual ?? p.tasaMensual,
          MONTO: p.monto,
          'Nro.Cuota': c.nroCuota,
          'Fecha Vencimiento': fmtDate(c.fechaVencimiento),
          'Mes Vencimiento': c.mesVencimiento,
          AÑO: c.anio,
          'Saldo Capital': c.saldoCapital,
          Amortización: c.amortizacion,
          Interés: c.interes,
          'Seguro Desgravamen': c.seguroDesgravamen,
          Cuota: c.cuota,
          PAGADO: c.pagado ? 'PAGADO' : 'PENDIENTE',
          'Pagado At': c.pagadoAt ? fmtDateTime(c.pagadoAt) : '',
          'Pagado Por': c.pagadoByNombre || '',
          Iniciales: c.pagadoByIniciales || initialsFromName(c.pagadoByNombre) || '',
        });
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(creditosRows), 'Creditos');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        cronogramaRows.length
          ? cronogramaRows
          : [{ 'NRO CREDITO': '', Nota: 'Sin cuotas en el filtro actual' }]
      ),
      'Cronograma'
    );
    XLSX.writeFile(wb, `prestamos_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`Excel: ${creditosRows.length} crédito(s) · ${cronogramaRows.length} cuota(s).`);
  };

  const aniosOpts = useMemo(() => {
    const set = new Set<string>([String(new Date().getFullYear())]);
    for (const c of cuotas) set.add(String(c.anio));
    for (const p of items) {
      if (p.proximoVencimiento) set.add(p.proximoVencimiento.slice(0, 4));
    }
    return Array.from(set).sort();
  }, [cuotas, items]);

  const cronRows = useMemo(() => {
    if (tab === 'vencimientos') {
      const today = new Date().toISOString().slice(0, 10);
      return cuotas.filter((c) => !c.pagado && c.fechaVencimiento < today);
    }
    if (tab === 'mes') {
      const ym = new Date().toISOString().slice(0, 7);
      return cuotas.filter((c) => c.fechaVencimiento.startsWith(ym));
    }
    return cuotas;
  }, [cuotas, tab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Préstamos</h1>
          <p className="text-sm text-muted-foreground">
            Créditos, cronograma de cuotas y seguimiento de pagos para el equipo de finanzas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading || busy}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="ml-1.5">Actualizar</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={exportExcel} disabled={!items.length && !cuotas.length}>
            <Download className="h-4 w-4" />
            <span className="ml-1.5">Excel</span>
          </Button>
          {allowAdd ? (
            <Button type="button" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              <span className="ml-1.5">Nuevo crédito</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Créditos activos"
          value={String(stats?.activos ?? '—')}
          hint={`${stats?.total ?? 0} en total`}
          tone="ok"
        />
        <KpiCard
          label="Saldo capital S/"
          value={money(stats?.saldoPorMoneda?.SOLES ?? 0, 'SOLES')}
          hint={`US$ ${(stats?.saldoPorMoneda?.DOLARES ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2 })}`}
        />
        <KpiCard
          label="Cuotas del mes"
          value={String((stats?.cuotasMes?.SOLES?.n ?? 0) + (stats?.cuotasMes?.DOLARES?.n ?? 0))}
          hint={`${money(stats?.cuotasMes?.SOLES?.monto ?? 0)} · ${money(stats?.cuotasMes?.DOLARES?.monto ?? 0, 'DOLARES')}`}
        />
        <KpiCard
          label="Vencidas / próximos 7 días"
          value={`${stats?.cuotasVencidas ?? 0} / ${stats?.cuotasProximos7 ?? 0}`}
          tone={(stats?.cuotasVencidas ?? 0) > 0 ? 'warn' : 'default'}
          hint="Pendientes de pago"
        />
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card/60 p-3">
        <div className="min-w-[200px] flex-1 space-y-1">
          <Label className="text-xs">Buscar</Label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Nombre, motivo o N° crédito"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        <div className="w-[140px] space-y-1">
          <Label className="text-xs">Estado</Label>
          <Select value={estado} onValueChange={setEstado}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODOS">Todos</SelectItem>
              <SelectItem value="ACTIVO">Activo</SelectItem>
              <SelectItem value="LIQUIDADO">Liquidado</SelectItem>
              <SelectItem value="CANCELADO">Cancelado</SelectItem>
              <SelectItem value="VENCIDO">Vencido</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-[140px] space-y-1">
          <Label className="text-xs">Tipo</Label>
          <Select value={tipo} onValueChange={setTipo}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODOS">Todos</SelectItem>
              <SelectItem value="TERCEROS">Terceros</SelectItem>
              <SelectItem value="SOCIO">Socio</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-[140px] space-y-1">
          <Label className="text-xs">Moneda</Label>
          <Select value={moneda} onValueChange={setMoneda}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODAS">Todas</SelectItem>
              <SelectItem value="SOLES">Soles</SelectItem>
              <SelectItem value="DOLARES">Dólares</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(tab === 'cronograma' || tab === 'mes' || tab === 'vencimientos') && (
          <>
            <div className="w-[120px] space-y-1">
              <Label className="text-xs">Año</Label>
              <Select value={anio} onValueChange={setAnio}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos</SelectItem>
                  {aniosOpts.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-[140px] space-y-1">
              <Label className="text-xs">Mes</Label>
              <Select value={mes} onValueChange={setMes}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos</SelectItem>
                  {MESES.map((name, i) => (
                    <SelectItem key={name} value={String(i + 1)}>
                      {String(i + 1).padStart(2, '0')}.- {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-[140px] space-y-1">
              <Label className="text-xs">Pago</Label>
              <Select value={pagadoFiltro} onValueChange={setPagadoFiltro}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos</SelectItem>
                  <SelectItem value="pagado">Pagado</SelectItem>
                  <SelectItem value="pendiente">Pendiente</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full max-w-3xl grid-cols-4">
          <TabsTrigger value="dashboard">
            <LayoutDashboard className="mr-1.5 h-4 w-4" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="creditos">
            <Banknote className="mr-1.5 h-4 w-4" />
            Créditos
          </TabsTrigger>
          <TabsTrigger value="cronograma">
            <CalendarClock className="mr-1.5 h-4 w-4" />
            Cronograma
          </TabsTrigger>
          <TabsTrigger value="vencimientos">
            <AlertTriangle className="mr-1.5 h-4 w-4" />
            Vencidas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-4">
          <PrestamosDashboard items={items} cuotas={cuotas} loading={loading} />
        </TabsContent>

        <TabsContent value="creditos" className="mt-4">
          <div className="overflow-auto rounded-xl border">
            <table className="min-w-[1100px] w-full text-sm">
              <thead className="bg-rose-700 text-white">
                <tr>
                  {[
                    'NRO',
                    'ESTADO',
                    'MOTIVO',
                    'NOMBRE',
                    'TIPO',
                    'PLAZO',
                    'TASA ANUAL',
                    'MONTO',
                    'MONEDA',
                    'DESEMBOLSO',
                    'PRÓX. VENC.',
                    'CUOTA',
                    'SALDO',
                    'CUOTAS',
                    '',
                  ].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold tracking-wide">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={15} className="px-3 py-10 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                      Cargando créditos…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={15} className="px-3 py-10 text-center text-muted-foreground">
                      No hay créditos con estos filtros. Crea el primero con “Nuevo crédito”.
                    </td>
                  </tr>
                ) : (
                  items.map((p, idx) => {
                    const todayYmd = new Date().toISOString().slice(0, 10);
                    const vencYmd = p.proximoVencimiento ? p.proximoVencimiento.slice(0, 10) : '';
                    const isVencida = Boolean(vencYmd && vencYmd < todayYmd && p.cuotasPendientes > 0);
                    const pct = p.plazoMeses > 0 ? Math.min(100, Math.round((p.cuotasPagadas / p.plazoMeses) * 100)) : 0;
                    return (
                    <tr
                      key={p.id}
                      className={idx % 2 === 0 ? 'bg-emerald-50/70 dark:bg-emerald-950/10' : 'bg-background'}
                    >
                      <td className="px-3 py-2 font-semibold">{p.nroCredito}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${estadoBadge(p.estado)}`}>
                          {p.estado}
                        </span>
                      </td>
                      <td className="px-3 py-2 max-w-[180px] truncate" title={p.motivo}>
                        {p.motivo}
                      </td>
                      <td className="px-3 py-2 font-medium">{p.nombre}</td>
                      <td className="px-3 py-2">{p.tipo}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.plazo}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{tasaDisplay(p)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{money(p.monto, p.moneda)}</td>
                      <td className="px-3 py-2">{p.moneda}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(p.fechaDesembolso || p.fechaInicio)}</td>
                      <td className={`px-3 py-2 whitespace-nowrap ${isVencida ? 'text-rose-600 font-semibold' : ''}`}>
                        {fmtDate(p.proximoVencimiento)}
                      </td>
                      <td
                        className="px-3 py-2 whitespace-nowrap font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                        title={p.proximaCuotaNro ? `Próxima cuota #${p.proximaCuotaNro}` : undefined}
                      >
                        {p.proximaCuotaMonto != null ? money(p.proximaCuotaMonto, p.moneda) : '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-medium">{money(p.saldoCapital, p.moneda)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex flex-col gap-1 min-w-[58px]">
                          <span className="text-xs tabular-nums">
                            {p.cuotasPagadas}/{p.plazoMeses}
                          </span>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-1">
                          <Button type="button" size="icon" variant="ghost" onClick={() => void openDetail(p)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          {allowEdit ? (
                            <Button type="button" size="icon" variant="ghost" onClick={() => openEdit(p)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          ) : null}
                          {allowDelete ? (
                            <Button type="button" size="icon" variant="ghost" onClick={() => void onDelete(p)}>
                              <Trash2 className="h-4 w-4 text-rose-600" />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="cronograma" className="mt-4">
          <CronogramaTable rows={cronRows} loading={loading} onToggle={allowEdit ? togglePago : undefined} busy={busy} />
        </TabsContent>

        <TabsContent value="vencimientos" className="mt-4">
          <CronogramaTable rows={cronRows} loading={loading} onToggle={allowEdit ? togglePago : undefined} busy={busy} />
        </TabsContent>
      </Tabs>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Editar crédito N° ${editing.nroCredito}` : 'Nuevo crédito'}</DialogTitle>
          </DialogHeader>

          <div className="rounded-lg border border-dashed bg-muted/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium">Extracción / importación desde cronograma banco (BCP / BBVA)</p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-sky-700 hover:underline">
                <Upload className="h-3.5 w-3.5" />
                Subir PDF digital
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    void onExtractPdf(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <Textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={3}
              placeholder="Pega aquí cabecera + filas (fecha, saldo, amortización, interés, seguro, cuota). Ideal si solo tienes foto de WhatsApp."
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-muted-foreground max-w-[70%]">
                Fotos JPG no tienen texto (sin OCR). Usa el PDF del banco o pega la tabla. Si se leen las
                filas, se importan interés/seguro/cuota exactos (no se recalcula).
              </p>
              <Button type="button" size="sm" variant="secondary" onClick={onExtractPaste} disabled={busy}>
                Detectar / importar
              </Button>
            </div>
            {extractHint ? <p className="text-[11px] text-amber-800 dark:text-amber-200">{extractHint}</p> : null}
          </div>

          <div className="rounded-lg border border-sky-200/80 bg-sky-50/40 dark:bg-sky-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium flex items-center gap-2">
                  {draft.cuotas?.length ? 'Cronograma manual (cuota por cuota)' : 'Vista previa en vivo del cronograma (SBS)'}
                  {!draft.cuotas?.length && livePreviewRows.length > 0 ? (
                    <Badge variant="outline" className="text-[10px] border-emerald-400 text-emerald-700 dark:text-emerald-300">
                      Automático · {livePreviewRows.length} cuotas
                    </Badge>
                  ) : null}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {draft.cuotas?.length
                    ? 'Modo manual: edita montos por cuota (al editar se bloquea con candado). «Recalcular cuota constante» respeta filas bloqueadas consecutivas desde el inicio.'
                    : 'Se recalcula automáticamente al editar monto, plazo, TEA, seguro o los campos de corte/reprogramación.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!draft.cuotas?.length ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (livePreviewRows.length > 0) {
                          setDraft((d) => ({
                            ...d,
                            cuotas: livePreviewRows.map((r) => ({
                              nroCuota: r.nroCuota,
                              fechaVencimiento: r.fechaVencimiento,
                              dias: r.dias,
                              saldoCapital: r.saldoCapital,
                              amortizacion: r.amortizacion,
                              interes: r.interes,
                              seguroDesgravamen: r.seguroDesgravamen,
                              cuota: r.cuota,
                              enGracia: r.enGracia,
                              locked: false,
                            })),
                          }));
                        } else {
                          enableManualCronograma();
                        }
                      }}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" />
                      Activar modo manual
                    </Button>
                  </>
                ) : (
                  <>
                    <Button type="button" size="sm" onClick={() => recalcularCuotaConstanteSbs(true)}>
                      <RefreshCw className="mr-1 h-3.5 w-3.5" />
                      Recalcular cuota constante
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={addManualCuota}>
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Agregar cuota
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={clearImportedCuotas}>
                      Volver a automático (en vivo)
                    </Button>
                  </>
                )}
              </div>
            </div>

            {draft.cuotas && draft.cuotas.length > 0 ? (
              <>
                <div className="overflow-auto max-h-[360px] rounded-md border bg-background">
                  <table className="min-w-[980px] w-full text-xs">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 z-10">
                      <tr>
                        {['N°', 'Vencimiento', 'Días', 'Saldo capital', 'Amortización', 'Interés', 'Seguro', 'Cuota', ''].map(
                          (h) => (
                            <th key={h} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                              {h}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {draft.cuotas.map((c, idx) => (
                        <tr
                          key={`manual-${idx}`}
                          className={
                            c.locked
                              ? 'bg-amber-50/80 dark:bg-amber-950/25'
                              : idx % 2 === 0
                                ? 'bg-background'
                                : 'bg-muted/30'
                          }
                        >
                          <td className="px-2 py-1 font-medium">
                            <span className="inline-flex items-center gap-1">
                              {c.nroCuota}
                              {c.locked ? (
                                <Lock className="h-3 w-3 text-amber-700 dark:text-amber-400" aria-hidden />
                              ) : null}
                            </span>
                          </td>
                          <td className="px-1 py-1">
                            <Input
                              type="date"
                              className="h-8 min-w-[140px] text-xs"
                              value={c.fechaVencimiento || ''}
                              onChange={(e) => updateManualCuota(idx, { fechaVencimiento: e.target.value }, false)}
                            />
                          </td>
                          <td className="px-2 py-1 text-muted-foreground">{c.dias ?? '—'}</td>
                          {(
                            [
                              ['saldoCapital', c.saldoCapital],
                              ['amortizacion', c.amortizacion],
                              ['interes', c.interes],
                              ['seguroDesgravamen', c.seguroDesgravamen],
                            ] as const
                          ).map(([key, val]) => (
                            <td key={key} className="px-1 py-1">
                              <Input
                                type="number"
                                step="0.01"
                                className="h-8 min-w-[110px] text-xs"
                                value={val === 0 ? 0 : val || ''}
                                onChange={(e) =>
                                  updateManualCuota(idx, {
                                    [key]: round2(Number(e.target.value) || 0),
                                  })
                                }
                              />
                            </td>
                          ))}
                          <td className="px-1 py-1">
                            <Input
                              type="number"
                              step="0.01"
                              className="h-8 min-w-[110px] text-xs font-medium"
                              value={c.cuota === 0 ? 0 : c.cuota || ''}
                              onChange={(e) =>
                                updateManualCuota(idx, { cuota: round2(Number(e.target.value) || 0) }, false)
                              }
                            />
                          </td>
                          <td className="px-1 py-1">
                            <div className="flex items-center gap-0.5">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => toggleCuotaLocked(idx)}
                                title={
                                  c.locked
                                    ? 'Desbloquear fila (se podrá sobrescribir al recalcular)'
                                    : 'Bloquear fila (se conserva al recalcular el tramo)'
                                }
                              >
                                {c.locked ? (
                                  <Lock className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                                ) : (
                                  <LockOpen className="h-3.5 w-3.5 text-muted-foreground" />
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => removeManualCuota(idx)}
                                title="Eliminar cuota"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Totales · amortización{' '}
                  {money(
                    draft.cuotas.reduce((s, c) => s + (c.amortizacion || 0), 0),
                    draft.moneda
                  )}{' '}
                  · interés{' '}
                  {money(
                    draft.cuotas.reduce((s, c) => s + (c.interes || 0), 0),
                    draft.moneda
                  )}{' '}
                  · seguro{' '}
                  {money(
                    draft.cuotas.reduce((s, c) => s + (c.seguroDesgravamen || 0), 0),
                    draft.moneda
                  )}{' '}
                  · cuotas{' '}
                  {money(
                    draft.cuotas.reduce((s, c) => s + (c.cuota || 0), 0),
                    draft.moneda
                  )}
                </p>
              </>
            ) : livePreviewRows.length > 0 ? (
              <>
                <div className="overflow-auto max-h-[340px] rounded-md border bg-background">
                  <table className="min-w-[820px] w-full text-xs">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 z-10">
                      <tr>
                        {['N°', 'Vencimiento', 'Días', 'Saldo capital', 'Amortización', 'Interés', 'Seguro', 'Cuota'].map(
                          (h) => (
                            <th key={h} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                              {h}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {livePreviewRows.map((r, idx) => (
                        <tr
                          key={`live-${r.nroCuota}`}
                          className={
                            r.esCorte
                              ? 'bg-amber-100/80 dark:bg-amber-950/40 font-medium'
                              : r.esHistorica
                                ? 'bg-muted/40 text-muted-foreground'
                                : idx % 2 === 0
                                  ? 'bg-background'
                                  : 'bg-muted/20'
                          }
                        >
                          <td className="px-2 py-1 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              {r.nroCuota}
                              {r.esCorte ? (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 border-amber-500 text-amber-800 dark:text-amber-300">
                                  Corte
                                </Badge>
                              ) : r.esHistorica ? (
                                <Badge variant="outline" className="text-[9px] px-1 py-0">
                                  Orig.
                                </Badge>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-2 py-1 whitespace-nowrap">{fmtDate(r.fechaVencimiento)}</td>
                          <td className="px-2 py-1 text-muted-foreground">{r.dias}</td>
                          <td className="px-2 py-1 tabular-nums">{money(r.saldoCapital, draft.moneda)}</td>
                          <td className="px-2 py-1 tabular-nums">{money(r.amortizacion, draft.moneda)}</td>
                          <td className="px-2 py-1 tabular-nums">{money(r.interes, draft.moneda)}</td>
                          <td className="px-2 py-1 tabular-nums">{money(r.seguroDesgravamen, draft.moneda)}</td>
                          <td className="px-2 py-1 font-semibold tabular-nums">{money(r.cuota, draft.moneda)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Totales vista previa: amortización{' '}
                  {money(
                    livePreviewRows.reduce((s, r) => s + r.amortizacion, 0),
                    draft.moneda
                  )}{' '}
                  · interés{' '}
                  {money(
                    livePreviewRows.reduce((s, r) => s + r.interes, 0),
                    draft.moneda
                  )}{' '}
                  · seguro{' '}
                  {money(
                    livePreviewRows.reduce((s, r) => s + r.seguroDesgravamen, 0),
                    draft.moneda
                  )}{' '}
                  · cuotas{' '}
                  {money(
                    livePreviewRows.reduce((s, r) => s + r.cuota, 0),
                    draft.moneda
                  )}
                </p>
              </>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Completa monto, plazo y fecha de desembolso / 1.ª cuota para ver la vista previa en vivo. También
                puedes importar desde PDF/texto arriba.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>N° crédito (opcional)</Label>
              <Input
                type="number"
                value={draft.nroCredito ?? ''}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    nroCredito: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                placeholder="Auto"
              />
            </div>
            <div className="space-y-1">
              <Label>Estado</Label>
              <Select value={String(draft.estado || 'ACTIVO')} onValueChange={(v) => setDraft((d) => ({ ...d, estado: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVO">ACTIVO</SelectItem>
                  <SelectItem value="LIQUIDADO">LIQUIDADO</SelectItem>
                  <SelectItem value="CANCELADO">CANCELADO</SelectItem>
                  <SelectItem value="VENCIDO">VENCIDO</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Motivo</Label>
              <Input
                value={draft.motivo}
                onChange={(e) => setDraft((d) => ({ ...d, motivo: e.target.value }))}
                placeholder="CAPITAL DE TRABAJO, ENDOSCOPIO…"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Nombre</Label>
              <Input
                value={draft.nombre}
                onChange={(e) => setDraft((d) => ({ ...d, nombre: e.target.value }))}
                placeholder="Deudor / socio"
              />
            </div>
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Select
                value={String(draft.tipo)}
                onValueChange={(v) => setDraft((d) => ({ ...d, tipo: v as PrestamoTipo }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TERCEROS">TERCEROS</SelectItem>
                  <SelectItem value="SOCIO">SOCIO</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Moneda</Label>
              <Select
                value={String(draft.moneda)}
                onValueChange={(v) => setDraft((d) => ({ ...d, moneda: v as PrestamoMoneda }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SOLES">SOLES</SelectItem>
                  <SelectItem value="DOLARES">DOLARES</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Monto</Label>
              <Input
                type="number"
                step="0.01"
                value={draft.monto || ''}
                onChange={(e) => setDraft((d) => ({ ...d, monto: Number(e.target.value) || 0 }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Plazo (meses)</Label>
              <Input
                type="number"
                value={draft.plazoMeses || ''}
                onChange={(e) => setDraft((d) => ({ ...d, plazoMeses: Number(e.target.value) || 0 }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Tasa anual TEA (%)</Label>
              <Input
                type="number"
                step="0.01"
                value={draft.tasaAnual || ''}
                onChange={(e) => setDraft((d) => ({ ...d, tasaAnual: Number(e.target.value) || 0 }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Motor de cálculo</Label>
              <Select
                value={String(draft.tasaConvencion || 'sbs')}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, tasaConvencion: v as PrestamoTasaConvencion }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sbs">SBS Perú (días reales / TEA 360)</SelectItem>
                  <SelectItem value="tea_compuesta">Legado: (1+TEA)^(1/12)−1</SelectItem>
                  <SelectItem value="nominal_12">Legado: TEA / 12</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Vencimiento en días inhábiles</Label>
              <Select
                value={String(draft.reglaVencimiento || 'fijo')}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, reglaVencimiento: v as PrestamoReglaVencimiento }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fijo">Fecha fija (BCP)</SelectItem>
                  <SelectItem value="habil">Sábado/domingo → lunes (BBVA)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Periodo de gracia (meses)</Label>
              <Input
                type="number"
                min={0}
                value={draft.periodoGraciaMeses ?? 0}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, periodoGraciaMeses: Math.max(0, Number(e.target.value) || 0) }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Tipo de gracia</Label>
              <Select
                value={String(draft.graciaTipo || 'parcial')}
                onValueChange={(v) => setDraft((d) => ({ ...d, graciaTipo: v as PrestamoGraciaTipo }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="parcial">Parcial (solo interés + seguro)</SelectItem>
                  <SelectItem value="total">Total (capitaliza en saldo)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Fecha desembolso (original)</Label>
              <Input
                type="date"
                value={draft.fechaDesembolso || ''}
                onChange={(e) => setDraft((d) => ({ ...d, fechaDesembolso: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Fecha 1.ª cuota (original)</Label>
              <Input
                type="date"
                value={draft.fechaInicio || ''}
                onChange={(e) => setDraft((d) => ({ ...d, fechaInicio: e.target.value }))}
              />
            </div>

            <div className="sm:col-span-2 rounded-lg border border-amber-300/70 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Corte / Reprogramación parcial (opcional)</p>
                  <p className="text-[11px] text-muted-foreground">
                    Mantiene intactos el monto, plazo y fechas originales. Si indicas fecha de cuota de corte y saldo
                    inicial de corte, las cuotas anteriores conservan el cálculo original y desde esa cuota en adelante
                    se recalcula el remanente hasta completar el plazo total.
                  </p>
                </div>
                {(draft.saldoInicialCorte || draft.fechaCuotaCorte || draft.fechaUltimoVencimientoPrevio || draft.diasInteresCorte) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        saldoInicialCorte: undefined,
                        fechaCuotaCorte: '',
                        fechaUltimoVencimientoPrevio: '',
                        diasInteresCorte: undefined,
                      }))
                    }
                  >
                    Limpiar corte
                  </Button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label>Fecha cuota de corte</Label>
                  <Input
                    type="date"
                    value={draft.fechaCuotaCorte || ''}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, fechaCuotaCorte: e.target.value }))
                    }
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Cuota desde la que se recalcula (ej. 07/06/2024 = cuota 4 de 36). Si se omite, el corte aplica
                    desde la cuota 1.
                  </p>
                </div>
                <div className="space-y-1">
                  <Label>Saldo inicial de corte</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder={draft.monto ? String(draft.monto) : 'Igual al desembolso'}
                    value={
                      draft.saldoInicialCorte === undefined || draft.saldoInicialCorte === null
                        ? ''
                        : draft.saldoInicialCorte
                    }
                    onChange={(e) => {
                      const raw = e.target.value.replace(',', '.');
                      if (raw.trim() === '') {
                        setDraft((d) => ({ ...d, saldoInicialCorte: undefined }));
                        return;
                      }
                      const n = Number(raw);
                      if (!Number.isNaN(n)) {
                        setDraft((d) => ({ ...d, saldoInicialCorte: n }));
                      }
                    }}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Capital remanente al corte (ej. 334247.05). El saldo resultante de esa cuota será saldo corte −
                    amortización.
                  </p>
                </div>
                <div className="space-y-1">
                  <Label>Último vencimiento previo</Label>
                  <Input
                    type="date"
                    value={draft.fechaUltimoVencimientoPrevio || ''}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, fechaUltimoVencimientoPrevio: e.target.value }))
                    }
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Inicio de días de la cuota de corte (ej. 07/05/2024 → 31 días). Por defecto usa el vencimiento de
                    la cuota previa.
                  </p>
                </div>
                <div className="space-y-1">
                  <Label>Días interés corte (opcional)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    step={1}
                    placeholder="Auto (días reales)"
                    value={
                      draft.diasInteresCorte === undefined || draft.diasInteresCorte === null
                        ? ''
                        : draft.diasInteresCorte
                    }
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') {
                        setDraft((d) => ({ ...d, diasInteresCorte: undefined }));
                        return;
                      }
                      const n = Math.round(Number(raw));
                      if (!Number.isNaN(n) && n > 0) {
                        setDraft((d) => ({ ...d, diasInteresCorte: n }));
                      }
                    }}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Ej. 30 si el banco aplica mes comercial al interés del corte pero mantiene los días reales en el
                    seguro.
                  </p>
                </div>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Seguro desgravamen</Label>
              <Select
                value={String(draft.seguroModo || 'auto')}
                onValueChange={(v) => setDraft((d) => ({ ...d, seguroModo: v as PrestamoSeguroModo }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automático (% × días/30)</SelectItem>
                  <SelectItem value="manual">Monto fijo</SelectItem>
                  <SelectItem value="none">Sin seguro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Modalidad del seguro</Label>
              <Select
                value={String(draft.seguroModalidad || 'incluido')}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, seguroModalidad: v as PrestamoSeguroModalidad }))
                }
                disabled={(draft.seguroModo || 'auto') === 'none'}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="incluido">Incluido en cuota constante</SelectItem>
                  <SelectItem value="adicional">Adicional a la cuota</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(draft.seguroModo || 'auto') === 'auto' ? (
              <div className="space-y-1">
                <Label>Tasa seguro desgravamen mensual (% saldo)</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  placeholder={String(DEFAULT_TASA_SEGURO_BCP)}
                  value={
                    draft.tasaSeguroMensual === undefined || draft.tasaSeguroMensual === null
                      ? ''
                      : draft.tasaSeguroMensual
                  }
                  onChange={(e) => {
                    const raw = e.target.value.replace(',', '.');
                    if (raw.trim() === '') {
                      setDraft((d) => ({ ...d, tasaSeguroMensual: 0 }));
                      return;
                    }
                    const n = Number(raw);
                    if (!Number.isNaN(n)) {
                      setDraft((d) => ({ ...d, tasaSeguroMensual: n }));
                    }
                  }}
                />
                <p className="text-[10px] text-muted-foreground">
                  Default BCP Crédito Negocios: 0.0075% mensual (editable). PETMAX seguro S/ 25.28 →
                  0.00732%. Fórmula: Saldo × (tasa/100) × (días/30).
                </p>
              </div>
            ) : (draft.seguroModo || 'auto') === 'manual' ? (
              <div className="space-y-1">
                <Label>Seguro fijo / cuota</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={draft.seguroFijo || ''}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      seguroFijo: Number(e.target.value) || 0,
                      seguroMensual: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            ) : (
              <div className="space-y-1 flex items-end">
                <p className="text-xs text-muted-foreground pb-2">Sin seguro desgravamen en las cuotas.</p>
              </div>
            )}
            <div className="space-y-1 sm:col-span-2">
              <Label>Notas</Label>
              <Textarea
                value={draft.notas || ''}
                onChange={(e) => setDraft((d) => ({ ...d, notas: e.target.value }))}
                rows={2}
              />
            </div>

            <div className="sm:col-span-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">Sincronizar con flujo de caja</p>
                  <p className="text-xs text-muted-foreground">
                    Proyecta cada cuota como egreso en la categoría/concepto del flujo (fechas de
                    vencimiento). Al marcar pagado se actualiza la misma fila.
                  </p>
                </div>
                <Switch
                  checked={draft.cashFlowSync !== false}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, cashFlowSync: v }))}
                  disabled={!allowEdit}
                />
              </div>
              {draft.cashFlowSync !== false ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">Concepto de egreso (configuración del flujo)</Label>
                  {cashFlowConcepts.length > 0 ? (
                    <Select
                      value={
                        cashFlowOptionKey({
                          category: draft.cashFlowCategory || 'Préstamos',
                          subcategory: draft.cashFlowSubcategory || undefined,
                          concept: draft.cashFlowConcept || '',
                        })
                      }
                      onValueChange={(key) => {
                        const opt = cashFlowConcepts.find((c) => c.key === key);
                        setDraft((d) => applyCashFlowOptionToDraft(d, opt));
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar concepto" />
                      </SelectTrigger>
                      <SelectContent>
                        {cashFlowConcepts.map((c) => (
                          <SelectItem key={c.key} value={c.key}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      placeholder="Ej. (1) PRESTAMOS BCP"
                      value={draft.cashFlowConcept || ''}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          cashFlowCategory: d.cashFlowCategory || 'Préstamos',
                          cashFlowConcept: e.target.value,
                        }))
                      }
                    />
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Debe coincidir con un concepto de egreso en Configuración → Operaciones (categoría
                    Préstamos u otra).
                  </p>
                </div>
              ) : null}
            </div>
          </div>
          {draft.cuotas && draft.cuotas.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Al guardar se usarán las {draft.cuotas.length} cuotas del cronograma manual/importado (tal cual las
              edites). El plazo se ajusta a esa cantidad de filas.
            </p>
          ) : !editing ? (
            <p className="text-xs text-muted-foreground">
              Motor SBS: interés = Saldo × ((1+TEA)^(días/360)−1); seguro = Saldo × tasa × (días/30). Usa
              “Generar SBS” o importa el PDF del banco para conciliación 1:1.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Sin editar cuotas aquí, solo se actualizan los datos del crédito. Para cambiar montos del
              cronograma, usa el editor manual o regenera desde el detalle.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void saveDraft()} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          {detail ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  Crédito N° {detail.nroCredito} — {detail.nombre}
                  <Badge variant="outline" className={estadoBadge(detail.estado)}>
                    {detail.estado}
                  </Badge>
                </DialogTitle>
              </DialogHeader>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                <Info label="Motivo" value={detail.motivo} />
                <Info label="Tipo" value={String(detail.tipo)} />
                <Info label="Plazo" value={detail.plazo} />
                <Info label="Tasa anual" value={tasaDisplay(detail)} />
                <Info label="Monto" value={money(detail.monto, detail.moneda)} />
                <Info label="Moneda" value={String(detail.moneda)} />
                <Info label="Desembolso" value={fmtDate(detail.fechaDesembolso)} />
                <Info label="1.ª cuota" value={fmtDate(detail.fechaInicio)} />
                {detail.saldoInicialCorte != null && detail.saldoInicialCorte > 0 ? (
                  <Info
                    label="Corte / Reprogramación"
                    value={`${detail.fechaCuotaCorte ? `Desde ${fmtDate(detail.fechaCuotaCorte)} · ` : ''}Saldo ${money(detail.saldoInicialCorte, detail.moneda)}`}
                  />
                ) : null}
                <Info label="Gracia" value={`${detail.periodoGraciaMeses ?? 0} meses`} />
                <Info
                  label="Seguro"
                  value={
                    detail.seguroModo === 'manual'
                      ? `Fijo ${money(detail.seguroFijo ?? 0, detail.moneda)}`
                      : detail.seguroModo === 'none'
                        ? 'Ninguno'
                        : `Auto ${detail.tasaSeguroMensual ?? DEFAULT_TASA_SEGURO_BCP}% saldo`
                  }
                />
                <Info label="Saldo capital" value={money(detail.saldoCapital, detail.moneda)} />
                <Info label="Próximo vencimiento" value={fmtDate(detail.proximoVencimiento)} />
                <Info
                  label="Próxima cuota"
                  value={
                    detail.proximaCuotaMonto != null
                      ? `#${detail.proximaCuotaNro} · ${money(detail.proximaCuotaMonto, detail.moneda)}`
                      : '—'
                  }
                />
                <Info label="Total intereses" value={money(detail.totalInteres, detail.moneda)} />
                <Info
                  label="Flujo de caja"
                  value={
                    detail.cashFlowSync && detail.cashFlowConcept
                      ? `${detail.cashFlowCategory || 'Préstamos'} › ${detail.cashFlowConcept}`
                      : 'Sin sincronizar'
                  }
                />
                <Info label="Cuotas" value={`${detail.cuotasPagadas} pagadas / ${detail.cuotasPendientes} pend.`} />
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">PDF cronograma</span>
                {detail.hasCronogramaPdf ? (
                  <span className="text-xs text-muted-foreground truncate max-w-[220px]">
                    {detail.cronogramaPdf?.nombre || 'cronograma.pdf'}
                    {detail.cronogramaPdf?.size
                      ? ` · ${(detail.cronogramaPdf.size / 1024).toFixed(0)} KB`
                      : ''}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">Sin archivo</span>
                )}
                <div className="ml-auto flex flex-wrap gap-1.5">
                  {detail.hasCronogramaPdf ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pdfBusy}
                        onClick={() => void onViewCronogramaPdf()}
                      >
                        <Eye className="mr-1 h-3.5 w-3.5" /> Ver
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pdfBusy}
                        onClick={() => void onDownloadCronogramaPdf()}
                      >
                        <Download className="mr-1 h-3.5 w-3.5" /> Descargar
                      </Button>
                      {allowEdit ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={pdfBusy}
                          onClick={() => void onDeleteCronogramaPdf()}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {allowEdit ? (
                    <label className="inline-flex">
                      <Button type="button" size="sm" variant="secondary" disabled={pdfBusy} asChild>
                        <span>
                          {pdfBusy ? (
                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="mr-1 h-3.5 w-3.5" />
                          )}
                          {detail.hasCronogramaPdf ? 'Reemplazar' : 'Subir PDF'}
                        </span>
                      </Button>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => void onUploadCronogramaPdf(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  ) : null}
                  {allowEdit ? (
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void onRegenerar()}>
                      <RefreshCw className="mr-1 h-3.5 w-3.5" /> Regenerar cuotas
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="overflow-auto rounded-lg border">
                <table className="min-w-[900px] w-full text-sm">
                  <thead className="bg-muted/70">
                    <tr>
                      {['Nro', 'Vencimiento', 'Mes', 'Año', 'Saldo', 'Amortiz.', 'Interés', 'Seguro', 'Cuota', 'Pago', ''].map(
                        (h) => (
                          <th key={h} className="px-2 py-2 text-left text-[11px] font-semibold">
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.cuotas.map((c) => (
                      <tr key={c.id} className="border-t">
                        <td className="px-2 py-1.5">{c.nroCuota}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{fmtDate(c.fechaVencimiento)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{c.mesVencimiento}</td>
                        <td className="px-2 py-1.5">{c.anio}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap" title="Saldo tras amortizar (estilo banco)">
                          {money(c.saldoCapital, detail.moneda)}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{money(c.amortizacion, detail.moneda)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{money(c.interes, detail.moneda)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {c.seguroDesgravamen ? money(c.seguroDesgravamen, detail.moneda) : '—'}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap font-medium">
                          {money(c.cuota, detail.moneda)}
                        </td>
                        <td className="px-2 py-1.5">
                          <PagadoAuditCell cuota={c} />
                        </td>
                        <td className="px-2 py-1.5">
                          {allowEdit ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void togglePago(c)}
                            >
                              {c.pagado ? <Undo2 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}

function CronogramaTable({
  rows,
  loading,
  onToggle,
  busy,
}: {
  rows: PrestamoCuota[];
  loading: boolean;
  onToggle?: (c: PrestamoCuota) => void | Promise<void>;
  busy: boolean;
}) {
  return (
    <div className="overflow-auto rounded-xl border">
      <table className="min-w-[1400px] w-full text-sm">
        <thead className="bg-rose-700 text-white">
          <tr>
            {[
              'NRO CREDITO',
              'ESTADO',
              'MOTIVO',
              'NOMBRE',
              'TIPO',
              'PLAZO',
              'TASA',
              'MONTO',
              'MONEDA',
              'INICIO',
              'VENCIMIENTO',
              'MES',
              'AÑO',
              'NRO CUOTA',
              'SALDO',
              'AMORTIZ.',
              'INTERÉS',
              'SEGURO',
              'CUOTA',
              'PAGADO',
              '',
            ].map((h) => (
              <th key={h} className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={21} className="px-3 py-10 text-center text-muted-foreground">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                Cargando cronograma…
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={21} className="px-3 py-10 text-center text-muted-foreground">
                No hay cuotas con estos filtros.
              </td>
            </tr>
          ) : (
            rows.map((c, idx) => (
              <tr
                key={c.id}
                className={idx % 2 === 0 ? 'bg-emerald-50/70 dark:bg-emerald-950/10' : 'bg-background'}
              >
                <td className="px-2 py-1.5 font-semibold">{c.nroCredito}</td>
                <td className="px-2 py-1.5">
                  <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] ${estadoBadge(String(c.estado || ''))}`}>
                    {c.estado}
                  </span>
                </td>
                <td className="px-2 py-1.5 max-w-[140px] truncate" title={c.motivo}>
                  {c.motivo}
                </td>
                <td className="px-2 py-1.5 whitespace-nowrap font-medium">{c.nombre}</td>
                <td className="px-2 py-1.5">{c.tipo}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{c.plazo}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{tasaDisplay(c)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{money(c.monto ?? 0, c.moneda)}</td>
                <td className="px-2 py-1.5">{c.moneda}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{fmtDate(c.fechaInicio)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{fmtDate(c.fechaVencimiento)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{c.mesVencimiento}</td>
                <td className="px-2 py-1.5">{c.anio}</td>
                <td className="px-2 py-1.5">{c.nroCuota}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{money(c.saldoCapital, c.moneda)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{money(c.amortizacion, c.moneda)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{money(c.interes, c.moneda)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">
                  {c.seguroDesgravamen ? money(c.seguroDesgravamen, c.moneda) : '—'}
                </td>
                <td className="px-2 py-1.5 whitespace-nowrap font-medium">{money(c.cuota, c.moneda)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">
                  <PagadoAuditCell cuota={c} />
                </td>
                <td className="px-2 py-1.5">
                  {onToggle ? (
                    <Button type="button" size="icon" variant="ghost" disabled={busy} onClick={() => void onToggle(c)}>
                      {c.pagado ? <Undo2 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

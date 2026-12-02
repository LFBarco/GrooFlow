import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, Loader2, Pencil, Plus, Search, Trash2, Undo2, UserRound } from 'lucide-react';
import { loadXlsx, type XlsxModule } from '../../utils/loadXlsx';
import { toast } from 'sonner';

import { useHrCollaborators } from '../../hooks/useHrCollaborators';
import type { AsistenciaSettings } from '../../types/asistencia';
import type { HrCollaboratorRow } from '../../utils/accidentesData';
import { resolveSedeFromCostCenterCode } from '../../utils/asistenciaSedeOperativa';
import {
  createNominaCaso,
  deleteNominaCaso,
  fetchNominaCapabilities,
  fetchNominaCasos,
  fetchNominaStats,
  liquidarNominaLinea,
  marcarNominaCuota,
  NominaApiError,
  programarNominaLinea,
  transitionNominaCaso,
  updateNominaCaso,
} from '../../utils/nominaDescuentosApi';
import type { NominaCapabilities, NominaCaso, NominaCuota, NominaLinea, NominaStats } from '../../types/nominaDescuentos';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function money(n: number) {
  return `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function labelMes(ym: string) {
  const [y, m] = ym.split('-');
  return `${MESES[Math.max(0, Number(m) - 1)] ?? m} ${y}`;
}

function currentPeriodo() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function sedeDisplay(raw: string | null | undefined, settings?: AsistenciaSettings | null): string {
  const text = (raw || '').trim();
  if (!text) return 'Sin sede';
  return resolveSedeFromCostCenterCode(text, settings) || text;
}

function collaboratorSede(employee: HrCollaboratorRow, settings?: AsistenciaSettings | null): string {
  return (
    resolveSedeFromCostCenterCode(employee.costCenter, settings) ||
    resolveSedeFromCostCenterCode(employee.sede, settings) ||
    (employee.sede && !/^\d{6}$/.test(employee.sede.trim()) ? employee.sede : '')
  );
}

function userInitials(name?: string | null): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function shortMarkDate(raw?: string | null): string {
  const day = (raw || '').slice(0, 10);
  const [year, month, date] = day.split('-');
  if (!year || !month || !date) return '';
  return `${date}/${month}/${year.slice(2)}`;
}

function saldoLinea(linea: NominaLinea) {
  const pending = linea.cuotas.filter((c) => c.estado === 'pendiente');
  if (pending.length) return pending.reduce((acc, c) => acc + c.monto, 0);
  if (!linea.cuotas.length) return linea.montoTotal;
  return 0;
}

function cuotasPendientes(linea: NominaLinea) {
  if (!linea.cuotas.length) return linea.nCuotas;
  return linea.cuotas.filter((c) => c.estado === 'pendiente').length;
}

function fechaSolicitud(raw?: string | null) {
  const day = (raw || '').slice(0, 10);
  const [year, month, date] = day.split('-');
  if (!year || !month || !date) return raw || '';
  return `${date}/${month}/${year}`;
}

function mesAnioSolicitud(raw?: string | null): { mes: string; anio: string } {
  const day = (raw || '').slice(0, 10);
  const [year, month] = day.split('-');
  const idx = Number(month) - 1;
  if (!year || !month || idx < 0 || idx > 11) return { mes: '', anio: '' };
  const nombre = MESES[idx] ?? month;
  return { mes: `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)}`, anio: year };
}

const NAME_COL_MIN = 320;
const NAME_COL_MAX = 380;
const MONTH_COL_MIN = 84;
const VISIBLE_CUOTAS = 6;

function autorizacionLabel(v: boolean | null | undefined) {
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  return 'Sin indicar';
}

async function exportNominaExcel(items: NominaCaso[], asistencia?: AsistenciaSettings | null) {
  XLSX = await loadXlsx();
  const headers = [
    'Nombre completo',
    'DNI',
    'Sede',
    'Fecha de solicitud',
    'Mes',
    'Año',
    'Motivo',
    'Planilla de descuento firmada',
    'Importe descuento',
    'Cuotas totales',
    'Cuotas pendientes',
    'Saldo pendiente',
  ];
  const body: (string | number)[][] = [];
  for (const caso of items) {
    if (caso.estado === 'anulado') continue;
    for (const linea of caso.lineas) {
      const { mes, anio } = mesAnioSolicitud(caso.createdAt);
      body.push([
        linea.nombre,
        linea.documento || '',
        sedeDisplay(linea.sede || caso.sede, asistencia),
        fechaSolicitud(caso.createdAt),
        mes,
        anio,
        caso.concepto || '',
        autorizacionLabel(caso.autorizacionFirmada),
        Math.round(linea.montoTotal * 100) / 100,
        linea.nCuotas,
        cuotasPendientes(linea),
        Math.round(saldoLinea(linea) * 100) / 100,
      ]);
    }
  }
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...body]);
  sheet['!cols'] = [28, 14, 22, 18, 12, 10, 28, 28, 18, 16, 18, 18].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Descuentos');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(book, `descuentos-nomina-${stamp}.xlsx`);
  return body.length;
}

const ESTADO_CASO: Record<string, string> = {
  borrador: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  enviado: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  aprobado: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
  en_planilla: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  cerrado: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  anulado: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

function cuotaClass(cuota: NominaCuota, hoy: string) {
  if (cuota.estado === 'descontada') {
    return 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (cuota.estado === 'liquidada') {
    return 'border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300';
  }
  if (cuota.periodo < hoy) {
    return 'border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  }
  if (cuota.periodo === hoy) {
    return 'border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200';
  }
  return 'border border-border bg-muted/40 text-foreground';
}

type DraftLine = {
  key: string;
  id?: string;
  bukId: string;
  nombre: string;
  documento: string;
  cargo: string;
  sede: string;
  monto: string;
  cuotas: string;
  inicio: string;
};

function emptyDraft(): DraftLine {
  return { key: Math.random().toString(36).slice(2), bukId: '', nombre: '', documento: '', cargo: '', sede: '', monto: '', cuotas: '1', inicio: currentPeriodo() };
}

function ColabPicker({
  value,
  employees,
  sedeOf,
  onPick,
}: {
  value: string;
  employees: HrCollaboratorRow[];
  sedeOf: (employee: HrCollaboratorRow) => string;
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
            sedeOf(employee).toLowerCase().includes(term) ||
            String(employee.sede || '').toLowerCase().includes(term)
        )
      : employees;
    return list.slice(0, 25);
  }, [employees, query]);

  return (
    <div className="relative min-w-0 flex-1">
      <Input
        value={open ? query : value}
        placeholder="Buscar colaborador activo"
        onFocus={() => {
          setOpen(true);
          setQuery(value);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
      />
      {open ? (
        <ul className="absolute z-40 mt-1 max-h-52 w-full overflow-auto rounded-xl border bg-popover p-1 text-sm shadow-lg">
          {matches.length === 0 ? (
            <li className="px-2 py-2 text-xs text-muted-foreground">Sin coincidencias en activos de BUK.</li>
          ) : (
            matches.map((employee) => (
              <li key={employee.bukId}>
                <button
                  type="button"
                  className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-accent"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onPick(employee);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span className="font-medium">{employee.fullName}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {[employee.documentNumber, employee.cargo, sedeOf(employee)].filter(Boolean).join(' · ')}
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

export function NominaDescuentosModule({ asistencia }: { asistencia?: AsistenciaSettings | null }) {
  const { employees, loading: loadingPeople, error: peopleError } = useHrCollaborators();
  const [caps, setCaps] = useState<NominaCapabilities | null>(null);
  const [stats, setStats] = useState<NominaStats | null>(null);
  const [items, setItems] = useState<NominaCaso[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'mes' | 'vencidos' | 'programar'>('todos');
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removeCase, setRemoveCase] = useState<NominaCaso | null>(null);
  const [concepto, setConcepto] = useState('Faltante de caja');
  const [conceptoNuevo, setConceptoNuevo] = useState('');
  const [boleta, setBoleta] = useState('');
  const [autorizacionFirmada, setAutorizacionFirmada] = useState(false);
  const [obs, setObs] = useState('');
  const [drafts, setDrafts] = useState<DraftLine[]>([emptyDraft()]);
  const [liquidar, setLiquidar] = useState<NominaLinea | null>(null);
  const [fechaCese, setFechaCese] = useState(() => new Date().toISOString().slice(0, 10));
  const [scrollPort, setScrollPort] = useState(0);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const topScrollInnerRef = useRef<HTMLDivElement>(null);
  const syncingScrollRef = useRef(false);
  const scrollRatioRef = useRef(1);
  const hoy = currentPeriodo();

  const reload = async () => {
    setLoading(true);
    try {
      const [c, s, list] = await Promise.all([
        fetchNominaCapabilities(),
        fetchNominaStats(),
        fetchNominaCasos(),
      ]);
      setCaps(c);
      setStats(s.stats);
      setItems(list.items);
      if (c.conceptos?.[0] && !c.conceptos.includes(concepto)) setConcepto(c.conceptos[0]);
    } catch (e) {
      toast.error(e instanceof NominaApiError ? e.message : 'No se pudo cargar descuentos de nómina');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replaceCaso = (caso: NominaCaso) => {
    setItems((prev) => {
      const idx = prev.findIndex((item) => item.id === caso.id);
      if (idx < 0) return [caso, ...prev];
      const next = prev.slice();
      next[idx] = caso;
      return next;
    });
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      const s = await fetchNominaStats();
      setStats(s.stats);
    } catch (e) {
      toast.error(e instanceof NominaApiError ? e.message : 'No se pudo completar la acción');
    } finally {
      setBusy(false);
    }
  };

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const out: { caso: NominaCaso; linea: NominaLinea }[] = [];
    for (const caso of items) {
      if (caso.estado === 'anulado') continue;
      for (const linea of caso.lineas) {
        const blob = `${caso.codigo} ${caso.concepto} ${linea.nombre} ${linea.sede || ''} ${caso.sede || ''}`.toLowerCase();
        if (term && !blob.includes(term)) continue;
        const pending = linea.cuotas.filter((c) => c.estado === 'pendiente');
        if (filtro === 'mes' && !pending.some((c) => c.periodo === hoy) && !linea.cuotas.some((c) => c.periodo === hoy && c.estado !== 'absorbida')) {
          continue;
        }
        if (filtro === 'vencidos' && !pending.some((c) => c.periodo < hoy)) continue;
        if (filtro === 'programar' && (linea.cuotas.some((c) => c.estado !== 'absorbida') || !['aprobado', 'en_planilla'].includes(caso.estado))) {
          continue;
        }
        out.push({ caso, linea });
      }
    }
    return out;
  }, [items, q, filtro, hoy]);

  const months = useMemo(() => {
    const set = new Set<string>([hoy]);
    for (const row of rows) {
      for (const cuota of row.linea.cuotas) {
        if (cuota.estado !== 'absorbida') set.add(cuota.periodo);
      }
    }
    return [...set].sort();
  }, [rows, hoy]);

  const nameCol =
    scrollPort > 0
      ? Math.min(NAME_COL_MAX, Math.max(NAME_COL_MIN, Math.round(scrollPort * 0.34)))
      : NAME_COL_MIN;
  const monthWidth =
    scrollPort > nameCol + MONTH_COL_MIN * VISIBLE_CUOTAS
      ? Math.max(MONTH_COL_MIN, Math.floor((scrollPort - nameCol) / VISIBLE_CUOTAS))
      : MONTH_COL_MIN;
  const scheduleWidth = nameCol + months.length * monthWidth;
  const wideSchedule = months.length > VISIBLE_CUOTAS;

  const syncTopScrollWidth = useCallback(() => {
    const table = tableScrollRef.current;
    const top = topScrollRef.current;
    const inner = topScrollInnerRef.current;
    if (!table || !top || !inner) return;
    const ratio = table.clientWidth > 0 ? top.clientWidth / table.clientWidth : 1;
    scrollRatioRef.current = ratio > 0 ? ratio : 1;
    inner.style.width = `${Math.max(table.scrollWidth * scrollRatioRef.current, top.clientWidth)}px`;
    setScrollPort((prev) => (prev === table.clientWidth ? prev : table.clientWidth));
  }, []);

  useEffect(() => {
    syncTopScrollWidth();
    const table = tableScrollRef.current;
    if (!table) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncTopScrollWidth()) : null;
    ro?.observe(table);
    const content = table.firstElementChild;
    if (content) ro?.observe(content);
    window.addEventListener('resize', syncTopScrollWidth);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncTopScrollWidth);
    };
  }, [syncTopScrollWidth, months, rows.length, loading]);

  const onTableScroll = () => {
    if (syncingScrollRef.current) return;
    const table = tableScrollRef.current;
    const top = topScrollRef.current;
    if (!table || !top) return;
    syncingScrollRef.current = true;
    top.scrollLeft = table.scrollLeft * scrollRatioRef.current;
    syncingScrollRef.current = false;
  };

  const onTopScroll = () => {
    if (syncingScrollRef.current) return;
    const table = tableScrollRef.current;
    const top = topScrollRef.current;
    if (!table || !top) return;
    syncingScrollRef.current = true;
    table.scrollLeft = top.scrollLeft / (scrollRatioRef.current || 1);
    syncingScrollRef.current = false;
  };

  const scrollCuotas = (direction: -1 | 1) => {
    tableScrollRef.current?.scrollBy({ left: direction * monthWidth, behavior: 'smooth' });
  };

  const saveCaso = (aprobar: boolean) =>
    run(async () => {
      const lineas = drafts
        .filter((line) => line.nombre.trim() && Number(line.monto) > 0)
        .map((line) => ({
          id: line.id,
          bukId: line.bukId,
          nombre: line.nombre.trim(),
          documento: line.documento,
          cargo: line.cargo,
          sede: line.sede,
          monto: Number(line.monto),
          cuotas: Math.max(1, Number(line.cuotas) || 1),
          inicio: line.inicio || undefined,
        }));
      if (!lineas.length) {
        toast.error('Elige al menos un colaborador con monto.');
        return;
      }
      const conceptoFinal = (concepto === '__nuevo__' ? conceptoNuevo : concepto).trim();
      if (!conceptoFinal) {
        toast.error('Escribe el concepto del descuento.');
        return;
      }
      const body = {
        concepto: conceptoFinal,
        sede: lineas.find((line) => line.sede)?.sede || '',
        boletaRef: boleta.trim(),
        autorizacionFirmada,
        observaciones: obs,
        aprobar,
        enviar: !aprobar,
        lineas,
      };
      if (editingId) {
        const current = items.find((item) => item.id === editingId);
        const marked = current?.lineas.some((line) =>
          line.cuotas.some((cuota) => cuota.estado === 'descontada' || cuota.estado === 'liquidada')
        );
        const scheduleChanged = current?.lineas.some((line) => {
          const next = lineas.find((draft) => draft.id === line.id);
          if (!next) return true;
          return (
            Math.abs(next.monto - line.montoTotal) > 0.009 ||
            next.cuotas !== line.nCuotas ||
            (next.inicio || '') !== (line.inicioPeriodo || '')
          );
        });
        if (marked && scheduleChanged && !window.confirm('Hay cuotas ya marcadas. Si cambias monto, cuotas o mes, ese cronograma se vuelve a armar.')) {
          return;
        }
      }
      const res = editingId ? await updateNominaCaso(editingId, body) : await createNominaCaso(body);
      replaceCaso(res.item);
      setOpen(false);
      setEditingId(null);
      setDrafts([emptyDraft()]);
      setBoleta('');
      setAutorizacionFirmada(false);
      setObs('');
      setConcepto(conceptoFinal);
      setConceptoNuevo('');
      setCaps((prev) =>
        prev && !prev.conceptos.includes(conceptoFinal)
          ? { ...prev, conceptos: [...prev.conceptos, conceptoFinal] }
          : prev
      );
      toast.success(editingId ? 'Descuento actualizado' : aprobar ? 'Descuento aprobado y listo para planilla' : 'Solicitud enviada');
    });

  const kpis = [
    { label: 'Por descontar este mes', value: money(stats?.estePeriodo ?? 0), hint: labelMes(hoy) },
    { label: 'Ya descontado', value: money(stats?.descontadoMes ?? 0), hint: 'en este periodo' },
    { label: 'Saldo pendiente', value: money(stats?.pendiente ?? 0), hint: `${stats?.colaboradores ?? 0} colaboradores` },
    { label: 'Cuotas vencidas', value: String(stats?.vencidasCount ?? 0), hint: money(stats?.vencidas ?? 0) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Recursos Humanos</p>
          <h2 className="text-xl font-semibold tracking-tight">Descuentos de nómina</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Auditoría autoriza el descuento. RRHH marca cada cuota del cronograma cuando ya se descontó en planilla.
          </p>
        </div>
        {caps?.canCreate ? (
          <Button
            onClick={() => {
              setEditingId(null);
              setConcepto('Faltante de caja');
              setConceptoNuevo('');
              setBoleta('');
              setAutorizacionFirmada(false);
              setObs('');
              setDrafts([emptyDraft()]);
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Nuevo descuento
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-border/60 bg-card px-4 py-3 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{kpi.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{kpi.value}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{kpi.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <p className="text-sm font-medium">Pendiente por sede</p>
          <div className="mt-3 space-y-2">
            {(stats?.porSede ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">Aún no hay descuentos en planilla.</p>
            ) : (
              (() => {
              const grouped = new Map<string, { sede: string; pendiente: number; descontado: number }>();
              for (const row of stats?.porSede ?? []) {
                const name = sedeDisplay(row.sede, asistencia);
                const current = grouped.get(name) ?? { sede: name, pendiente: 0, descontado: 0 };
                current.pendiente += row.pendiente;
                current.descontado += row.descontado;
                grouped.set(name, current);
              }
              const rowsBySede = [...grouped.values()];
              const max = Math.max(...rowsBySede.map((s) => s.pendiente + s.descontado), 1);
              return rowsBySede.map((row) => {
                const width = Math.max(6, ((row.pendiente + row.descontado) / max) * 100);
                return (
                  <div key={row.sede}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium">{row.sede}</span>
                      <span className="text-muted-foreground">{money(row.pendiente)} pendiente</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-foreground/35" style={{ width: `${width}%` }} />
                    </div>
                  </div>
                );
              });
              })()
            )}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4">
          <p className="text-sm font-medium">Por concepto</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(stats?.porConcepto ?? []).map((row) => (
              <span key={row.concepto} className="rounded-md border border-border/70 bg-muted/50 px-2.5 py-1 text-xs text-foreground">
                {row.concepto} · {money(row.pendiente)}
              </span>
            ))}
            {(stats?.porConcepto ?? []).length === 0 ? <p className="text-xs text-muted-foreground">Sin conceptos todavía.</p> : null}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{stats?.casosActivos ?? 0} casos activos, incluidos los que llegan desde Extornos.</p>
        </div>
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Colaborador, sede o código" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {(
            [
              ['mes', 'Este mes'],
              ['vencidos', 'Vencidas'],
              ['programar', 'Sin fecha'],
              ['todos', 'Todo el cronograma'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              size="sm"
              variant={filtro === id ? 'default' : 'outline'}
              onClick={() => setFiltro(id)}
            >
              {label}
            </Button>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="border-emerald-500/40 text-emerald-800 dark:text-emerald-200"
            title="Descargar el detalle completo en Excel"
            onClick={() => {
              const count = exportNominaExcel(items, asistencia);
              if (!count) toast.error('No hay descuentos para exportar');
              else toast.success(`Excel descargado (${count} filas)`);
            }}
          >
            <Download className="mr-1 h-3.5 w-3.5" /> Excel
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-200">Este mes</span>
          <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-muted-foreground">Próxima</span>
          <span className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:text-rose-300">Vencida</span>
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">Descontada</span>
          <span className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-violet-700 dark:text-violet-300">Liquidación</span>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando cronograma…
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No hay cuotas para este filtro.</p>
          ) : (
            <>
            {wideSchedule ? (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted/60 text-foreground hover:bg-muted"
                title="Cuotas anteriores"
                onClick={() => scrollCuotas(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div
                ref={topScrollRef}
                onScroll={onTopScroll}
                className="h-3 flex-1 overflow-x-auto overflow-y-hidden rounded-full bg-muted/60 scrollbar-thin"
                title="Desplazamiento de cuotas"
              >
                <div ref={topScrollInnerRef} className="h-1" />
              </div>
              <button
                type="button"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted/60 text-foreground hover:bg-muted"
                title="Cuotas siguientes"
                onClick={() => scrollCuotas(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : null}
          <div
            ref={tableScrollRef}
            onScroll={onTableScroll}
            className={`mt-3 overflow-x-auto ${wideSchedule ? '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : ''}`}
          >
            <div style={{ width: Math.max(scheduleWidth, scrollPort || scheduleWidth), minWidth: '100%' }}>
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `${nameCol}px repeat(${months.length}, ${monthWidth}px)`,
                }}
              >
                <div className="sticky left-0 z-10 bg-card px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Colaborador
                </div>
                {months.map((mes) => (
                  <div key={mes} className={`px-1 pb-2 text-center text-[11px] font-medium uppercase ${mes === hoy ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {labelMes(mes)}
                  </div>
                ))}
                {rows.map(({ caso, linea }, index) => {
                  const isFirstOfCase = rows.findIndex((row) => row.caso.id === caso.id) === index;
                  const canCorrect = Boolean(caps?.canEdit || caps?.canDelete);
                  return (
                  <div key={linea.id} className="contents">
                    <div className="sticky left-0 z-10 border-t bg-card px-3 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 pr-1">
                          {(caso.observaciones || '').trim() ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <p
                                  tabIndex={0}
                                  className="cursor-help text-sm font-semibold leading-snug underline decoration-dotted underline-offset-4"
                                >
                                  {linea.nombre}
                                </p>
                              </TooltipTrigger>
                              <TooltipContent
                                side="top"
                                className="max-w-sm whitespace-pre-wrap border border-border bg-popover px-3 py-2 text-left text-xs text-popover-foreground shadow-md"
                              >
                                {caso.observaciones}
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <p className="text-sm font-semibold leading-snug">{linea.nombre}</p>
                          )}
                          <p className="truncate text-[11px] text-muted-foreground">
                            {[sedeDisplay(linea.sede || caso.sede, asistencia), caso.concepto, caso.codigo].filter((part) => part && part !== 'Sin sede').join(' · ')}
                          </p>
                          <p className="text-[11px] text-muted-foreground">Saldo {money(saldoLinea(linea))}</p>
                          {isFirstOfCase ? (
                            <p className={`mt-1 text-[11px] font-medium ${caso.autorizacionFirmada ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                              {caso.autorizacionFirmada === true
                                ? 'Autorización firmada'
                                : caso.autorizacionFirmada === false
                                  ? 'Sin autorización firmada'
                                  : 'Autorización sin indicar'}
                            </p>
                          ) : null}
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${ESTADO_CASO[caso.estado] || 'bg-muted'}`}>
                          {caso.estado.replace('_', ' ')}
                        </span>
                      </div>
                      {isFirstOfCase && canCorrect && caso.estado !== 'anulado' ? (
                        <div className="mt-2 flex gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2"
                            onClick={() => {
                              setEditingId(caso.id);
                              setConcepto(caso.concepto || 'Otro');
                              setConceptoNuevo('');
                              setBoleta(caso.boletaRef || '');
                              setAutorizacionFirmada(caso.autorizacionFirmada === true);
                              setObs(caso.observaciones || '');
                              setDrafts(
                                caso.lineas.map((line) => ({
                                  key: line.id,
                                  id: line.id,
                                  bukId: line.bukId,
                                  nombre: line.nombre,
                                  documento: line.documento || '',
                                  cargo: line.cargo || '',
                                  sede: sedeDisplay(line.sede || caso.sede, asistencia) === 'Sin sede' ? '' : sedeDisplay(line.sede || caso.sede, asistencia),
                                  monto: String(line.montoTotal),
                                  cuotas: String(line.nCuotas),
                                  inicio: line.inicioPeriodo || currentPeriodo(),
                                }))
                              );
                              setOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Editar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-rose-600 dark:text-rose-300"
                            onClick={() => setRemoveCase(caso)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Eliminar
                          </Button>
                        </div>
                      ) : null}
                      {caps?.canOperate && ['aprobado', 'en_planilla'].includes(caso.estado) && saldoLinea(linea) > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {!linea.cuotas.some((c) => c.estado !== 'absorbida') ? (
                            <Input
                              type="month"
                              className="h-8 w-36"
                              defaultValue={linea.inicioPeriodo || hoy}
                              onBlur={(event) => {
                                const inicio = event.target.value;
                                if (!inicio) return;
                                void run(async () => {
                                  const res = await programarNominaLinea(linea.id, inicio);
                                  replaceCaso(res.item);
                                  toast.success('Cronograma listo');
                                });
                              }}
                            />
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            onClick={() => {
                              setLiquidar(linea);
                              setFechaCese(new Date().toISOString().slice(0, 10));
                            }}
                          >
                            Liquidar
                          </Button>
                        </div>
                      ) : null}
                      {caso.estado === 'enviado' && caps?.canApprove ? (
                        <Button
                          size="sm"
                          className="mt-2 h-8"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const res = await transitionNominaCaso(caso.id, 'aprobar');
                              replaceCaso(res.item);
                              toast.success('Descuento aprobado');
                            })
                          }
                        >
                          Aprobar
                        </Button>
                      ) : null}
                    </div>
                    {months.map((mes) => {
                      const cuota = linea.cuotas.find((c) => c.periodo === mes && c.estado !== 'absorbida');
                      return (
                        <div key={`${linea.id}-${mes}`} className="border-t px-1 py-2">
                          {cuota ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <button
                                type="button"
                                disabled={!caps?.canOperate || busy || cuota.estado === 'liquidada' || !['aprobado', 'en_planilla', 'cerrado'].includes(caso.estado)}
                                title={cuota.marcadaPor ? `Marcó ${cuota.marcadaPor}` : 'Marcar cuota descontada'}
                                className={`flex h-11 w-full flex-col items-center justify-center rounded-md px-0.5 text-[11px] font-medium leading-tight transition hover:bg-accent/40 disabled:cursor-default ${cuotaClass(cuota, hoy)}`}
                                onClick={() =>
                                  void run(async () => {
                                    const res = await marcarNominaCuota(cuota.id, cuota.estado !== 'descontada');
                                    replaceCaso(res.item);
                                  })
                                }
                              >
                                {cuota.estado === 'descontada' || cuota.estado === 'liquidada' ? <Check className="h-3.5 w-3.5" /> : null}
                                {money(cuota.monto)}
                              </button>
                              {cuota.marcadaAt ? (
                                <span className="text-center text-[10px] leading-tight text-muted-foreground">
                                  {shortMarkDate(cuota.marcadaAt)}
                                  {userInitials(cuota.marcadaPor) ? ` · ${userInitials(cuota.marcadaPor)}` : ''}
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <div className="h-11 w-full rounded-md bg-muted/40" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  );
                })}
              </div>
            </div>
          </div>
            </>
        )}
        {peopleError ? <p className="mt-2 text-xs text-rose-600">{peopleError}</p> : null}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[min(92vh,920px)] w-[min(980px,calc(100vw-1.5rem))] max-w-[980px] flex-col gap-4 overflow-hidden sm:max-w-[980px]">
          <DialogHeader className="shrink-0">
            <DialogTitle>{editingId ? 'Corregir descuento' : 'Nuevo descuento de nómina'}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Concepto</Label>
              <Select value={concepto} onValueChange={setConcepto}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(caps?.conceptos ?? ['Faltante de caja', 'Otro']).map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                  <SelectItem value="__nuevo__">Agregar concepto…</SelectItem>
                </SelectContent>
              </Select>
              {concepto === '__nuevo__' ? (
                <Input
                  className="mt-2"
                  value={conceptoNuevo}
                  placeholder="Escribe el concepto nuevo"
                  onChange={(event) => setConceptoNuevo(event.target.value)}
                />
              ) : null}
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Boleta pagada en sistema</Label>
              <Input value={boleta} onChange={(e) => setBoleta(e.target.value)} placeholder="Opcional. Solo si ya existe boleta" />
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-border/60 bg-muted/20 p-3 sm:col-span-2">
              <Checkbox
                className="mt-0.5"
                checked={autorizacionFirmada}
                onCheckedChange={(value) => setAutorizacionFirmada(value === true)}
              />
              <span className="space-y-1">
                <span className="block text-sm font-medium">Planilla de autorización firmada por el trabajador</span>
                <span className="block text-xs text-muted-foreground">
                  Auditoría marca sí cuando ya tiene la planilla de autorización de descuento firmada. RRHH lo ve en el cronograma.
                </span>
                <span className={`block text-xs font-medium ${autorizacionFirmada ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                  {autorizacionFirmada ? 'Sí, tiene autorización firmada' : 'No, todavía no tiene autorización firmada'}
                </span>
              </span>
            </label>
            <div className="space-y-1 sm:col-span-2">
              <Label>Observaciones</Label>
              <Textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            {loadingPeople ? <p className="text-xs text-muted-foreground">Cargando colaboradores activos…</p> : null}
            {drafts.map((line, index) => (
              <div key={line.key} className="grid gap-2 rounded-xl border border-border/60 bg-muted/20 p-3 sm:grid-cols-[minmax(0,1.5fr)_8.5rem_6rem_11rem]">
                <ColabPicker
                  value={line.nombre}
                  employees={employees}
                  sedeOf={(employee) => collaboratorSede(employee, asistencia)}
                  onPick={(employee) =>
                    setDrafts((prev) =>
                      prev.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              bukId: String(employee.bukId),
                              nombre: employee.fullName,
                              documento: employee.documentNumber || '',
                              cargo: employee.cargo || '',
                              sede: collaboratorSede(employee, asistencia),
                            }
                          : item
                      )
                    )
                  }
                />
                <Input
                  inputMode="decimal"
                  placeholder="Monto"
                  value={line.monto}
                  onChange={(e) => setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, monto: e.target.value } : item)))}
                />
                <Input
                  inputMode="numeric"
                  placeholder="Cuotas"
                  value={line.cuotas}
                  onChange={(e) =>
                    setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, cuotas: e.target.value.replace(/[^\d]/g, '').slice(0, 2) } : item)))
                  }
                />
                <Input
                  type="month"
                  value={line.inicio}
                  onChange={(e) => setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, inicio: e.target.value } : item)))}
                />
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setDrafts((prev) => [...prev, emptyDraft()])}>
              <Plus className="h-4 w-4" /> Agregar colaborador
            </Button>
          </div>
          </div>
          <DialogFooter className="shrink-0 gap-2">
            {editingId ? (
              <Button disabled={busy} onClick={() => void saveCaso(false)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Guardar cambios
              </Button>
            ) : (
              <>
                <Button variant="outline" disabled={busy} onClick={() => void saveCaso(false)}>
                  Enviar a aprobación
                </Button>
                {caps?.canApprove ? (
                  <Button disabled={busy} onClick={() => void saveCaso(true)}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
                    Aprobar y pasar a RRHH
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removeCase} onOpenChange={(v) => !v && setRemoveCase(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar {removeCase?.codigo}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Se borra el descuento y su cronograma. Úsalo solo si el registro se creó por error.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveCase(null)}>
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={busy || !removeCase}
              onClick={() => {
                if (!removeCase) return;
                const id = removeCase.id;
                void run(async () => {
                  await deleteNominaCaso(id);
                  setItems((prev) => prev.filter((item) => item.id !== id));
                  setRemoveCase(null);
                  toast.success('Descuento eliminado');
                });
              }}
            >
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!liquidar} onOpenChange={(v) => !v && setLiquidar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Liquidar saldo de {liquidar?.nombre}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            El saldo pendiente ({money(liquidar ? saldoLinea(liquidar) : 0)}) se descuenta completo en el mes del cese.
          </p>
          <div className="space-y-1">
            <Label>Fecha de cese</Label>
            <Input type="date" value={fechaCese} onChange={(e) => setFechaCese(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLiquidar(null)}>
              <Undo2 className="h-4 w-4" /> Volver
            </Button>
            <Button
              disabled={busy || !liquidar}
              onClick={() => {
                if (!liquidar) return;
                const linea = liquidar;
                void run(async () => {
                  const res = await liquidarNominaLinea(linea.id, fechaCese, 'Liquidación por cese');
                  replaceCaso(res.item);
                  setLiquidar(null);
                  toast.success('Saldo liquidado');
                });
              }}
            >
              Descontar todo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

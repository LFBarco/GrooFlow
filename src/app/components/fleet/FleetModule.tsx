/**
 * Gestión vehicular — flota, mantenimiento, combustible, alertas y reportes.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Activity,
  Wrench,
  Fuel,
  ClipboardCheck,
  Bell,
  FileSpreadsheet,
  Plus,
  Pencil,
  ArrowRightCircle,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  Trash2,
  Settings,
  FileText,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import type { User } from '../../types';
import type { Provider } from '../../types';
import type {
  FleetDataset,
  FleetFuelEntry,
  FleetFuelProduct,
  FleetMaintenanceKind,
  FleetMaintenanceRecord,
  FleetVehicle,
  FleetVehicleStatus,
} from '../../types/fleet';
import {
  avgFleetConsumptionLPer100,
  buildFleetAlerts,
  computeFleetKpis,
  defaultFuelProductForVehicle,
  fuelProductLabel,
  fuelTypeLabel,
  monthlyCostsSeries,
  statusLabelSpanish,
  vehicleConsumptionLPer100,
} from '../../utils/fleetData';
import { fleetWorkshopProviders } from '../../utils/fleetWorkshopProviders';
import { formatCurrencyEs } from '../../utils/numberFormat';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ScrollArea } from '../ui/scroll-area';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Textarea } from '../ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { DataTablePaginationBar } from '../data-table/ClientDataTable';
import { toast } from 'sonner';
import { loadXlsx, type XlsxModule } from '../../utils/loadXlsx';
import {
  FleetChecklistConfigurator,
  FleetInspectionsGlobalTable,
  FleetVehicleInspectionBar,
} from './FleetInspectionComponents';
import { FleetSedeField, useFleetSedeOptions } from './FleetSedeField';
import { FleetFuelBulkImport } from './FleetFuelBulkImport';
import { FleetDriverSelect, useFleetChoferOptions } from './FleetDriverSelect';
import { FleetVehicleDocumentField } from './FleetVehicleDocumentField';
import type { FleetChoferOption } from '../../utils/fleetChoferOptions';
import { applyFleetDatasetChange, type FleetPersistFn } from '../../utils/fleetPersist';
import { useModuleSurfaces } from '../../utils/moduleSurfaces';
import { ChartEmptyState, seriesHasValues } from '../ui/ChartEmptyState';
import { appAlert, appConfirm } from '../ui/app-dialog';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

const PIE_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#64748b'];

function newId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 11)}_${Date.now().toString(36)}`;
}

export interface FleetModuleProps {
  dataset: FleetDataset;
  setDataset: React.Dispatch<React.SetStateAction<FleetDataset>>;
  /** Guardado inmediato en nube (KV + SQL). Si falta, solo actualiza state local. */
  onPersistDataset?: FleetPersistFn;
  /** Guardado dedicado de la plantilla del checklist (SQL + KV). */
  onPersistChecklist?: import('../../utils/fleetPersist').FleetChecklistPersistFn;
  /** Hidratación lista — permite guardar plantilla del checklist en nube. */
  persistenceReady?: boolean;
  /** Sedes habilitadas / visibles según configuración del sistema y permisos del usuario. */
  visibleSedes?: string[];
  /** Sede predeterminada al registrar un vehículo nuevo. */
  defaultHomeBase?: string;
  /** Alta de vehículos, mant. y combustible. */
  canAdd?: boolean;
  /** Editar registros existentes. */
  canEdit?: boolean;
  /** Eliminar registros. */
  canDelete?: boolean;
  /** Plantilla checklist + historial global de inspecciones. */
  canConfigure?: boolean;
  /** Ver historial por vehículo (Auditoría / Gerencia / Encargado de sede / config). */
  canViewInspectionHistory?: boolean;
  /** Borrar inspecciones: solo administrador de sistema. */
  canDeleteInspections?: boolean;
  /** Usuarios app (fallback choferes por cargo). */
  users?: User[];
  /** Catálogo de proveedores (talleres de mantenimiento). */
  providers?: Provider[];
}

type FleetTab =
  | 'dashboard'
  | 'fleet'
  | 'maintenance'
  | 'fuel'
  | 'alerts'
  | 'reports'
  | 'config';

export function FleetModule({
  dataset,
  setDataset,
  onPersistDataset,
  onPersistChecklist,
  persistenceReady,
  visibleSedes,
  defaultHomeBase,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  canConfigure = false,
  canViewInspectionHistory = false,
  canDeleteInspections = false,
  users = [],
  providers = [],
}: FleetModuleProps) {
  const [fleetTab, setFleetTab] = useState<FleetTab>('dashboard');
  const { choferes, loading: choferesLoading } = useFleetChoferOptions(users);
  const workshopProviders = useMemo(() => fleetWorkshopProviders(providers), [providers]);
  const kpis = useMemo(() => computeFleetKpis(dataset), [dataset]);
  const alerts = useMemo(() => buildFleetAlerts(dataset), [dataset]);
  const costBars = useMemo(() => monthlyCostsSeries(dataset, 6), [dataset]);

  useEffect(() => {
    if (!canConfigure && fleetTab === 'config') {
      setFleetTab('dashboard');
    }
  }, [canConfigure, fleetTab]);

  const statusPie = useMemo(() => {
    const c = { available: 0, in_use: 0, maintenance: 0, out_of_service: 0 } as Record<
      FleetVehicleStatus,
      number
    >;
    for (const v of dataset.vehicles) c[v.status] += 1;
    return [
      { name: 'Disponibles', value: c.available },
      { name: 'En uso', value: c.in_use },
      { name: 'Mantenimiento', value: c.maintenance },
      { name: 'Fuera servicio', value: c.out_of_service },
    ].filter((x) => x.value > 0);
  }, [dataset.vehicles]);

  const avgCons = avgFleetConsumptionLPer100(dataset);
  const s = useModuleSurfaces();
  const costBarsHaveData = seriesHasValues(costBars, ['fuel', 'maintenance']);

  return (
    <div data-testid="fleet-module" className="space-y-4 animate-in fade-in duration-150">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 shadow-xl"
        style={{
          background: s.card.background,
          borderColor: s.isDark ? 'rgba(16,185,129,0.28)' : 'rgba(16,185,129,0.35)',
          boxShadow: s.card.boxShadow,
        }}
      >
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-500/15 p-2.5 border border-emerald-500/30">
            <Truck className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: s.pageTitle }}>
              <span className="sm:hidden">Flota clínica</span>
              <span className="hidden sm:inline">Gestión vehicular — Flota clínica</span>
            </h2>
            <p className="text-sm max-w-xl hidden sm:block" style={{ color: s.pageSubtitle }}>
              Control integral de disponibilidad, mantenimiento, combustible y cumplimiento (SOAT · revisión técnica).
            </p>
            <p className="text-sm sm:hidden" style={{ color: s.pageSubtitle }}>
              Vehículos, mantención, combustible y alertas.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FleetExportCsv dataset={dataset} />
        </div>
      </div>

      {visibleSedes && visibleSedes.length > 0 ? (
        <p className="text-xs text-muted-foreground -mt-2 px-1">
          Vista filtrada por tus sedes autorizadas
          {visibleSedes.length <= 6 ? `: ${visibleSedes.join(', ')}` : ` (${visibleSedes.length})`}.
          Si no ves un vehículo creado por admin, revisa que su «Base / sede» coincida con tu perfil.
        </p>
      ) : null}

      <div className="min-w-0">
        <div className="space-y-4">
      <Tabs value={fleetTab} onValueChange={(v) => setFleetTab(v as FleetTab)} className="space-y-4">
        <div className="-mx-1 overflow-x-auto pb-1">
        <TabsList className="inline-flex w-max min-w-full sm:min-w-0 sm:flex-wrap h-auto gap-1 border border-border bg-muted/60 p-1 rounded-xl">
          <TabsTrigger value="dashboard" className="shrink-0">
            <span className="sm:hidden">Inicio</span>
            <span className="hidden sm:inline">Dashboard</span>
          </TabsTrigger>
          <TabsTrigger value="fleet" data-testid="fleet-tab-fleet" className="shrink-0">Flota</TabsTrigger>
          <TabsTrigger value="maintenance" className="shrink-0">
            <span className="sm:hidden">Mant.</span>
            <span className="hidden sm:inline">Mantenimiento</span>
          </TabsTrigger>
          <TabsTrigger value="fuel" className="shrink-0">
            <span className="sm:hidden">Comb.</span>
            <span className="hidden sm:inline">Combustible</span>
          </TabsTrigger>
          <TabsTrigger value="alerts" className="shrink-0">
            Alertas ({alerts.filter((a) => a.severity !== 'info').length})
          </TabsTrigger>
          <TabsTrigger value="reports" className="shrink-0">Reportes</TabsTrigger>
          {canConfigure ? (
            <TabsTrigger value="config" data-testid="fleet-tab-config" className="shrink-0">
              <Settings className="h-3.5 w-3.5 mr-1" />
              <span className="sm:hidden">Config</span>
              <span className="hidden sm:inline">Configuración</span>
            </TabsTrigger>
          ) : null}
        </TabsList>
        </div>

        <TabsContent value="dashboard" className="space-y-6 focus-visible:outline-none">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <KpiTile
              icon={CheckCircle2}
              label="Disponibles"
              value={kpis.available}
              sub={`de ${kpis.total} vehículos`}
              accent="#34d399"
            />
            <KpiTile
              icon={ArrowRightCircle}
              label="En uso"
              value={kpis.inUse}
              sub="En ruta u operativo"
              accent="#38bdf8"
            />
            <KpiTile
              icon={Wrench}
              label="Mantenimiento"
              value={kpis.maintenance}
              sub={`Fuera servicio · ${kpis.outOfService}`}
              accent="#fbbf24"
            />
            <KpiTile
              icon={AlertTriangle}
              label="Alertas críticas"
              value={kpis.criticalAlerts}
              sub={`Advertencias · ${kpis.warningAlerts}`}
              accent="#f87171"
            />
            <KpiTile
              icon={Gauge}
              label="Combustible (mes)"
              value={kpis.monthFuelLiters.toFixed(1) + ' L'}
              sub={formatMoneyStr(kpis.monthFuelSpend)}
              accent="#c084fc"
            />
          </div>

          <div className="grid lg:grid-cols-5 gap-4">
            <Card
              className="lg:col-span-2 overflow-hidden"
              style={{ background: s.chartCard.background, borderColor: 'transparent', boxShadow: s.chartCard.boxShadow, border: s.chartCard.border }}
            >
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2" style={{ color: s.pageTitle }}>
                  <Activity className="h-4 w-4 text-teal-500" />
                  Estado de la flota
                </CardTitle>
                <CardDescription style={{ color: s.pageSubtitle }}>Distribución por disponibilidad</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {statusPie.length === 0 ? (
                  <ChartEmptyState message="Sin vehículos registrados." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={statusPie} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100}>
                        {statusPie.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="rgba(0,0,0,0.4)" />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => [`${value} u.`, '']}
                        contentStyle={s.tooltip}
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card
              className="lg:col-span-3"
              style={{ background: s.chartCard.background, border: s.chartCard.border, boxShadow: s.chartCard.boxShadow }}
            >
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base" style={{ color: s.pageTitle }}>Costos flota vs combustible</CardTitle>
                  <CardDescription style={{ color: s.pageSubtitle }}>Últimos 6 meses (S/&nbsp;mensual)</CardDescription>
                </div>
                <Badge variant="secondary" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border-emerald-500/30">
                  Mant. este mes · {formatMoneyStr(kpis.monthMaintenanceSpend)}
                </Badge>
              </CardHeader>
              <CardContent className="h-[280px]">
                {!costBarsHaveData ? (
                  <ChartEmptyState message="Sin costos de mantenimiento ni combustible en el período." />
                ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costBars}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} stroke={s.gridStroke} />
                    <XAxis dataKey="label" stroke={s.axisTick} tick={{ fill: s.axisTick, fontSize: 11 }} />
                    <YAxis stroke={s.axisTick} tick={{ fill: s.axisTick, fontSize: 10 }} />
                    <Tooltip
                      contentStyle={s.tooltip}
                      formatter={(v: number, name: string) => [`S/${v.toLocaleString('es-PE')}`, name === 'fuel' ? 'Combustible' : 'Mantenimiento']}
                    />
                    <Legend formatter={(value) => (value === 'fuel' ? 'Combustible' : 'Mantenimiento')} />
                    <Bar dataKey="maintenance" fill="#a855f7" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="fuel" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Card
            style={{ background: s.card.background, border: s.card.border, boxShadow: s.card.boxShadow }}
          >
            <CardContent className="pt-6 flex flex-wrap gap-8 items-center">
              <div>
                <div className="text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-200/80">Consumo flota observado</div>
                <div className="text-3xl font-bold tabular-nums" style={{ color: s.pageTitle }}>
                  {avgCons != null ? `${avgCons.toFixed(1)}` : '—'}{' '}
                  <span className="text-lg" style={{ color: s.pageSubtitle }}>L / 100&nbsp;km</span>
                </div>
                <p className="text-xs mt-1" style={{ color: s.pageSubtitle }}>
                  Promedio entre vehículos con al menos dos repostajes encadenados.
                </p>
              </div>
              <div className="h-px w-full sm:h-16 sm:w-px bg-border" />
              <div className="text-sm" style={{ color: s.pageSubtitle }}>
                Actualizado vista <span className="text-teal-600 dark:text-teal-300 font-semibold">{kpis.lastSyncedAtLabel}</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="fleet" className="focus-visible:outline-none">
          <FleetVehiclesSection
            dataset={dataset}
            setDataset={setDataset}
            onPersistDataset={onPersistDataset}
            visibleSedes={visibleSedes}
            defaultHomeBase={defaultHomeBase}
            canAdd={canAdd}
            canEdit={canEdit}
            canDelete={canDelete}
            canViewInspectionHistory={canViewInspectionHistory}
            canDeleteInspections={canDeleteInspections}
            choferes={choferes}
            choferesLoading={choferesLoading}
          />
        </TabsContent>

        <TabsContent value="maintenance" className="focus-visible:outline-none">
          <FleetMaintenanceSection
            dataset={dataset}
            setDataset={setDataset}
            onPersistDataset={onPersistDataset}
            visibleSedes={visibleSedes}
            defaultHomeBase={defaultHomeBase}
            canAdd={canAdd}
            canEdit={canEdit}
            canDelete={canDelete}
            workshopProviders={workshopProviders}
          />
        </TabsContent>

        <TabsContent value="fuel" className="focus-visible:outline-none">
          <FleetFuelSection
            dataset={dataset}
            setDataset={setDataset}
            onPersistDataset={onPersistDataset}
            visibleSedes={visibleSedes}
            defaultHomeBase={defaultHomeBase}
            canAdd={canAdd}
            canEdit={canEdit}
            canDelete={canDelete}
          />
        </TabsContent>

        <TabsContent value="alerts" className="focus-visible:outline-none">
          <FleetAlertsSection alerts={alerts} />
        </TabsContent>

        <TabsContent value="reports" className="focus-visible:outline-none">
          <FleetReportsSection dataset={dataset} />
        </TabsContent>

        {canConfigure ? (
          <TabsContent value="config" className="focus-visible:outline-none space-y-6">
            <Card className="border-border bg-card text-card-foreground">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-teal-500" />
                  Configuración — inspecciones y plantillas
                </CardTitle>
                <CardDescription>
                  Solo perfiles autorizados. La inspección diaria se registra desde cada tarjeta de vehículo.
                </CardDescription>
              </CardHeader>
            </Card>
            <Tabs defaultValue="checklist-config" className="space-y-4">
              <TabsList className="flex-wrap h-auto gap-1 border border-border bg-muted/60 p-1 rounded-xl">
                <TabsTrigger value="checklist-config">Plantilla del checklist</TabsTrigger>
                <TabsTrigger value="inspection-global-hist">Historial global</TabsTrigger>
              </TabsList>
              <TabsContent value="checklist-config" className="focus-visible:outline-none">
                <FleetChecklistConfigurator
                  dataset={dataset}
                  setDataset={setDataset}
                  onPersistChecklist={onPersistChecklist}
                  persistenceReady={persistenceReady}
                />
              </TabsContent>
              <TabsContent value="inspection-global-hist" className="focus-visible:outline-none">
                <FleetInspectionsGlobalTable
                  dataset={dataset}
                  setDataset={setDataset}
                  onPersistDataset={onPersistDataset}
                  canDeleteHistory={canDeleteInspections}
                />
              </TabsContent>
            </Tabs>
          </TabsContent>
        ) : null}
      </Tabs>
        </div>
      </div>
    </div>
  );
}

function formatMoneyStr(n: number) {
  return `S/${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function KpiTile({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: typeof Truck;
  label: string;
  value: string | number;
  sub: string;
  accent: string;
}) {
  const s = useModuleSurfaces();
  return (
    <Card
      className="relative overflow-hidden border backdrop-blur-md"
      style={{
        background: s.isDark ? `${accent}14` : `${accent}18`,
        border: `1px solid ${accent}55`,
        boxShadow: s.card.boxShadow,
      }}
    >
      <CardHeader className="pb-2">
        <div
          className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider"
          style={{ color: accent }}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {label}
        </div>
        <CardTitle className="text-2xl mt-2 tabular-nums" style={{ color: s.pageTitle }}>
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 text-xs" style={{ color: s.pageSubtitle }}>
        {sub}
      </CardContent>
    </Card>
  );
}

/** ---- Flota CRUD ---- */
function FleetVehiclesSection({
  dataset,
  setDataset,
  onPersistDataset,
  visibleSedes,
  defaultHomeBase,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  canViewInspectionHistory = false,
  canDeleteInspections = false,
  choferes = [],
  choferesLoading = false,
}: {
  dataset: FleetDataset;
  setDataset: FleetModuleProps['setDataset'];
  onPersistDataset?: FleetModuleProps['onPersistDataset'];
  visibleSedes?: string[];
  defaultHomeBase?: string;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canViewInspectionHistory?: boolean;
  canDeleteInspections?: boolean;
  choferes?: FleetChoferOption[];
  choferesLoading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FleetVehicle | null>(null);
  const [form, setForm] = useState<Partial<FleetVehicle>>({});

  const resolvedDefaultHomeBase =
    defaultHomeBase?.trim() || visibleSedes?.[0]?.trim() || 'Principal';

  const { options: sedeSelectOptions } = useFleetSedeOptions(
    visibleSedes,
    defaultHomeBase,
    form.homeBase
  );

  const openNew = () => {
    setEditing(null);
    setForm({
      status: 'available',
      fuelType: 'gasoline',
      currentOdometerKm: 0,
      year: new Date().getFullYear(),
      homeBase: resolvedDefaultHomeBase,
    });
    setOpen(true);
  };

  useEffect(() => {
    if (!open || editing) return;
    if (sedeSelectOptions.length === 0) return;
    const current = (form.homeBase || '').trim();
    if (!current || !sedeSelectOptions.includes(current)) {
      setForm((f) => ({ ...f, homeBase: sedeSelectOptions[0] }));
    }
  }, [open, editing, sedeSelectOptions, form.homeBase]);

  const openEdit = (v: FleetVehicle) => {
    setEditing(v);
    setForm({ ...v });
    setOpen(true);
  };

  const save = async () => {
    const plate = (form.plate || '').trim();
    const brand = (form.brand || '').trim();
    const model = (form.model || '').trim();
    if (!plate || !brand || !model) {
      toast.error('Completa placa, marca y modelo.');
      return;
    }
    const now = new Date().toISOString();
    const id = editing?.id ?? newId('fv');

    const row: FleetVehicle = {
      id,
      plate,
      brand,
      model: model || '—',
      year: Number(form.year) || new Date().getFullYear(),
      color: form.color?.trim() || undefined,
      vin: form.vin?.trim() || undefined,
      fuelType: (form.fuelType as FleetVehicle['fuelType']) || 'gasoline',
      status: (form.status as FleetVehicleStatus) || 'available',
      currentOdometerKm: Number(form.currentOdometerKm) || 0,
      assignedDriverName: form.assignedDriverName?.trim() || undefined,
      assignedDriverEmployeeId: form.assignedDriverEmployeeId?.trim() || undefined,
      assignedDriverLicense: form.assignedDriverLicense?.trim() || undefined,
      homeBase: form.homeBase?.trim() || undefined,
      notes: form.notes?.trim() || undefined,
      technicalInspectionDue: form.technicalInspectionDue || undefined,
      insuranceDue: form.insuranceDue || undefined,
      insuranceCompany: form.insuranceCompany?.trim() || undefined,
      soatDocument: form.soatDocument?.dataUrl ? form.soatDocument : undefined,
      insurancePolicyDocument: form.insurancePolicyDocument?.dataUrl
        ? form.insurancePolicyDocument
        : undefined,
      registrationDue: form.registrationDue || undefined,
      nextServiceKm: form.nextServiceKm ? Number(form.nextServiceKm) : undefined,
      nextOilChangeDate: form.nextOilChangeDate || undefined,
      lastInspectionCompliance: editing?.lastInspectionCompliance,
      lastInspectionAt: editing?.lastInspectionAt,
      driverInspectionDemerits: editing?.driverInspectionDemerits,
      driverPerformanceScore: editing?.driverPerformanceScore,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    };

    const next: FleetDataset = {
      ...dataset,
      vehicles: editing
        ? dataset.vehicles.map((v) => (v.id === id ? row : v))
        : [...dataset.vehicles, row],
    };
    const ok = await applyFleetDatasetChange(
      setDataset,
      onPersistDataset,
      next,
      editing ? 'Vehículo actualizado.' : 'Vehículo agregado.'
    );
    if (ok) setOpen(false);
  };

  const removeVehicle = async (v: FleetVehicle) => {
    if (!await appConfirm(`¿Eliminar ${v.plate} y sus referencias locales? Mantenimiento/combustible quedarán huérfanos en reportes hasta que los borre.`)) return;
    const next: FleetDataset = {
      ...dataset,
      vehicles: dataset.vehicles.filter((x) => x.id !== v.id),
      maintenance: dataset.maintenance.filter((m) => m.vehicleId !== v.id),
      fuelEntries: dataset.fuelEntries.filter((f) => f.vehicleId !== v.id),
      inspections: dataset.inspections.filter((i) => i.vehicleId !== v.id),
    };
    await applyFleetDatasetChange(setDataset, onPersistDataset, next, 'Vehículo eliminado.');
  };

  return (
    <>
      <div className="flex justify-end mb-3">
        {canAdd ? (
          <Button onClick={openNew} data-testid="fleet-add-vehicle" className="gap-2 bg-teal-600 hover:bg-teal-500">
            <Plus className="h-4 w-4" />
            Alta de vehículo
          </Button>
        ) : null}
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {dataset.vehicles.map((v) => (
          <Card key={v.id} className="border-border bg-card text-card-foreground">
            <CardHeader className="pb-2">
              <div className="flex justify-between gap-2">
                <Badge className="text-base font-bold tracking-wide bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border border-emerald-500/35">
                  {v.plate}
                </Badge>
                <Badge variant="outline" className="capitalize shrink-0">
                  {statusLabelSpanish(v.status)}
                </Badge>
              </div>
              <CardTitle className="text-lg pt-2">
                {v.brand} {v.model} <span className="text-muted-foreground text-sm">{v.year}</span>
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {fuelTypeLabel(v.fuelType)} · {v.currentOdometerKm.toLocaleString('es-PE')} km · {v.homeBase || '—'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-muted-foreground">
              {v.assignedDriverName && (
                <p>
                  Conductor habitual:{' '}
                  <span className="text-foreground font-medium">{v.assignedDriverName}</span>
                  {v.assignedDriverLicense && (
                    <span className="text-muted-foreground"> · Lic. {v.assignedDriverLicense}</span>
                  )}
                </p>
              )}
              {(v.insuranceDue || v.technicalInspectionDue || v.soatDocument || v.insurancePolicyDocument) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {v.insuranceDue && (
                    <span className="rounded-md bg-teal-500/15 px-2 py-1 border border-teal-500/25 text-teal-700 dark:text-teal-200">
                      SOAT / seg · {v.insuranceDue}
                    </span>
                  )}
                  {v.technicalInspectionDue && (
                    <span className="rounded-md bg-sky-500/15 px-2 py-1 border border-sky-500/25 text-sky-700 dark:text-sky-200">
                      Rev. técnica · {v.technicalInspectionDue}
                    </span>
                  )}
                  {v.soatDocument?.dataUrl ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 border border-emerald-500/25 text-emerald-700 dark:text-emerald-200">
                      <FileText className="h-3 w-3" /> SOAT adjunto
                    </span>
                  ) : null}
                  {v.insurancePolicyDocument?.dataUrl ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-1 border border-violet-500/25 text-violet-700 dark:text-violet-200">
                      <FileText className="h-3 w-3" /> Póliza adjunta
                    </span>
                  ) : null}
                </div>
              )}
              <div className="flex gap-2 pt-2 flex-wrap">
                <Button variant="outline" size="sm" className="h-8" onClick={() => openEdit(v)}>
                  <Pencil className="h-3.5 w-3.5 mr-1" />
                  {canEdit ? 'Detalle / editar' : 'Ver detalle'}
                </Button>
                {canDelete ? (
                  <Button variant="ghost" size="sm" className="h-8 text-red-500 hover:text-red-600 hover:bg-red-500/10" onClick={() => removeVehicle(v)}>
                    Eliminar
                  </Button>
                ) : null}
              </div>
              <FleetVehicleInspectionBar
                vehicle={v}
                dataset={dataset}
                setDataset={setDataset}
                onPersistDataset={onPersistDataset}
                canEdit={canAdd || canEdit}
                canViewHistory={canViewInspectionHistory}
                canDeleteHistory={canDeleteInspections}
                choferes={choferes}
                choferesLoading={choferesLoading}
              />
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar vehículo' : 'Nuevo vehículo'}</DialogTitle>
            <DialogDescription>
              Alta unificada: seguros, revisiones programadas y seguimiento de odómetro.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Placa *</Label>
              <Input data-testid="fleet-plate-input" value={form.plate ?? ''} onChange={(e) => setForm((f) => ({ ...f, plate: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Marca *</Label>
              <Input data-testid="fleet-brand-input" value={form.brand ?? ''} onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Modelo *</Label>
              <Input data-testid="fleet-model-input" value={form.model ?? ''} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Año</Label>
              <Input type="number" value={form.year ?? ''} onChange={(e) => setForm((f) => ({ ...f, year: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Combustible</Label>
              <Select value={form.fuelType ?? 'gasoline'} onValueChange={(v) => setForm((f) => ({ ...f, fuelType: v as FleetVehicle['fuelType'] }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gasoline">Gasolina</SelectItem>
                  <SelectItem value="diesel">Diésel</SelectItem>
                  <SelectItem value="cng">GNV</SelectItem>
                  <SelectItem value="hybrid">Híbrido</SelectItem>
                  <SelectItem value="electric">Eléctrico</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Estado</Label>
              <Select value={form.status ?? 'available'} onValueChange={(v) => setForm((f) => ({ ...f, status: v as FleetVehicleStatus }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">Disponible</SelectItem>
                  <SelectItem value="in_use">En uso</SelectItem>
                  <SelectItem value="maintenance">Mantenimiento</SelectItem>
                  <SelectItem value="out_of_service">Fuera de servicio</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Km actual</Label>
              <Input type="number" value={form.currentOdometerKm ?? ''} onChange={(e) => setForm((f) => ({ ...f, currentOdometerKm: Number(e.target.value) }))} />
            </div>
            <FleetDriverSelect
              choferes={choferes}
              loading={choferesLoading}
              employeeId={form.assignedDriverEmployeeId}
              name={form.assignedDriverName}
              onChange={({ employeeId, fullName }) =>
                setForm((f) => ({
                  ...f,
                  assignedDriverEmployeeId: employeeId,
                  assignedDriverName: fullName,
                }))
              }
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-slate-300">Nro de licencia del conductor</Label>
              <Input value={form.assignedDriverLicense ?? ''} onChange={(e) => setForm((f) => ({ ...f, assignedDriverLicense: e.target.value }))} />
            </div>
            <div className="sm:col-span-2">
            <FleetSedeField
              label="Base / sede"
              value={form.homeBase || resolvedDefaultHomeBase}
              onChange={(val) => setForm((f) => ({ ...f, homeBase: val }))}
              visibleSedes={visibleSedes}
              defaultSede={defaultHomeBase}
            />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Vencimiento SOAT (yyyy-MM-dd)</Label>
              <Input type="date" value={(form.insuranceDue || '').slice(0, 10)} onChange={(e) => setForm((f) => ({ ...f, insuranceDue: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Rev. técnica (fecha)</Label>
              <Input type="date" value={(form.technicalInspectionDue || '').slice(0, 10)} onChange={(e) => setForm((f) => ({ ...f, technicalInspectionDue: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Próximo servicio KM</Label>
              <Input type="number" value={form.nextServiceKm ?? ''} onChange={(e) => setForm((f) => ({ ...f, nextServiceKm: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-300">Próx. cambio aceite</Label>
              <Input type="date" value={(form.nextOilChangeDate || '').slice(0, 10)} onChange={(e) => setForm((f) => ({ ...f, nextOilChangeDate: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-slate-300">Aseguradora</Label>
              <Input value={form.insuranceCompany ?? ''} onChange={(e) => setForm((f) => ({ ...f, insuranceCompany: e.target.value }))} />
            </div>
            <FleetVehicleDocumentField
              label="Documento SOAT"
              hint="Foto o PDF del SOAT vigente del vehículo."
              value={form.soatDocument}
              onChange={(doc) => setForm((f) => ({ ...f, soatDocument: doc }))}
              disabled={!(canAdd || canEdit)}
            />
            <FleetVehicleDocumentField
              label="Póliza de seguro"
              hint="Foto o PDF de la póliza / certificado de seguro."
              value={form.insurancePolicyDocument}
              onChange={(doc) => setForm((f) => ({ ...f, insurancePolicyDocument: doc }))}
              disabled={!(canAdd || canEdit)}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-slate-300">Notas internas</Label>
              <Textarea value={form.notes ?? ''} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {canAdd || canEdit ? 'Cancelar' : 'Cerrar'}
            </Button>
            {canAdd || canEdit ? (
              <Button data-testid="fleet-save-vehicle" onClick={save} className="bg-teal-600 hover:bg-teal-500">
                {editing ? 'Guardar cambios' : 'Registrar vehículo'}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Mantenimiento */
function FleetMaintenanceSection({
  dataset,
  setDataset,
  onPersistDataset,
  visibleSedes,
  defaultHomeBase,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  workshopProviders = [],
}: {
  dataset: FleetDataset;
  setDataset: FleetModuleProps['setDataset'];
  onPersistDataset?: FleetModuleProps['onPersistDataset'];
  visibleSedes?: string[];
  defaultHomeBase?: string;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  workshopProviders?: Provider[];
}) {
  const [open, setOpen] = useState(false);
  const [vehicleId, setVehicleId] = useState('');
  const [location, setLocation] = useState('');
  const [kind, setKind] = useState<FleetMaintenanceKind>('preventive');
  const [dateStr, setDateStr] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [odometer, setOdometer] = useState<number>(0);
  const [workshopProviderId, setWorkshopProviderId] = useState<string>('');
  const [workshop, setWorkshop] = useState('');
  const [description, setDescription] = useState('');
  const [labor, setLabor] = useState<number>(0);
  const [partsCost, setPartsCost] = useState<number>(0);
  const [partsTxt, setPartsTxt] = useState('');

  const { resolvedDefault } = useFleetSedeOptions(visibleSedes, defaultHomeBase, location);

  const vehiclesForSede = useMemo(() => {
    const loc = (location || resolvedDefault).trim();
    if (!loc) return dataset.vehicles;
    const atBase = dataset.vehicles.filter((v) => (v.homeBase || '').trim() === loc);
    return atBase.length > 0 ? atBase : dataset.vehicles;
  }, [dataset.vehicles, location, resolvedDefault]);

  const openDialog = () => {
    const sede = resolvedDefault;
    setLocation(sede);
    const candidates = dataset.vehicles.filter((v) => (v.homeBase || '').trim() === sede);
    const first = (candidates[0] ?? dataset.vehicles[0])?.id ?? '';
    setVehicleId(first);
    setOdometer(dataset.vehicles.find((v) => v.id === first)?.currentOdometerKm ?? 0);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    if (!vehicleId && vehiclesForSede[0]) {
      setVehicleId(vehiclesForSede[0].id);
      setOdometer(vehiclesForSede[0].currentOdometerKm);
    } else if (vehicleId && !vehiclesForSede.some((v) => v.id === vehicleId) && vehiclesForSede[0]) {
      setVehicleId(vehiclesForSede[0].id);
      setOdometer(vehiclesForSede[0].currentOdometerKm);
    }
  }, [open, vehicleId, vehiclesForSede]);

  const parseParts = (): { name: string; qty: number; unitCost: number }[] => {
    const lines = partsTxt.split('\n').map((l) => l.trim()).filter(Boolean);
    const out: { name: string; qty: number; unitCost: number }[] = [];
    for (const line of lines) {
      const m = line.match(/^(.+?)\s*[x×]\s*(\d+)(?:\s*@\s*([\d.]+))?$/iu);
      if (m)
        out.push({
          name: m[1]!.trim(),
          qty: Number(m[2]),
          unitCost: m[3] != null ? Number(m[3]) : 0,
        });
      else out.push({ name: line, qty: 1, unitCost: 0 });
    }
    return out;
  };

  const submit = async () => {
    const v = dataset.vehicles.find((x) => x.id === vehicleId);
    if (!v) {
      toast.error('Seleccione un vehículo.');
      return;
    }
    if (!description.trim()) {
      toast.error('Describe el trabajo.');
      return;
    }
    const selectedWorkshop = workshopProviders.find((p) => p.id === workshopProviderId);
    const workshopLabel =
      selectedWorkshop?.name?.trim() || workshop.trim() || undefined;
    const now = new Date().toISOString();
    const rec: FleetMaintenanceRecord = {
      id: newId('fm'),
      vehicleId: v.id,
      kind,
      date: dateStr,
      odometerKm: odometer,
      workshopName: workshopLabel,
      workshopProviderId: selectedWorkshop?.id,
      location: location.trim() || resolvedDefault,
      description: description.trim(),
      laborCost: labor,
      partsCost,
      parts: parseParts(),
      createdAt: now,
    };
    const next: FleetDataset = {
      ...dataset,
      maintenance: [rec, ...dataset.maintenance],
      vehicles: dataset.vehicles.map((x) =>
        x.id === v.id ? { ...x, currentOdometerKm: Math.max(x.currentOdometerKm, odometer), updatedAt: now } : x
      ),
    };
    const ok = await applyFleetDatasetChange(setDataset, onPersistDataset, next, 'Mantenimiento registrado.');
    if (ok) {
      setOpen(false);
      setVehicleId('');
      setDescription('');
    }
  };

  const removeMaintenance = async (rec: FleetMaintenanceRecord) => {
    if (!await appConfirm('¿Eliminar este registro de mantenimiento?')) return;
    const next: FleetDataset = {
      ...dataset,
      maintenance: dataset.maintenance.filter((m) => m.id !== rec.id),
    };
    await applyFleetDatasetChange(setDataset, onPersistDataset, next, 'Mantenimiento eliminado.');
  };

  const rows = useMemo(
    () =>
      [...dataset.maintenance].sort(
        (a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime()
      ),
    [dataset.maintenance]
  );
  const [maintPage, setMaintPage] = useState(1);
  const [maintPageSize, setMaintPageSize] = useState(25);
  const maintTotalPages = Math.max(1, Math.ceil(rows.length / maintPageSize));
  useEffect(() => {
    setMaintPage((p) => Math.min(p, maintTotalPages));
  }, [maintTotalPages]);
  const pagedRows = useMemo(() => {
    const start = (Math.max(1, maintPage) - 1) * maintPageSize;
    return rows.slice(start, start + maintPageSize);
  }, [rows, maintPage, maintPageSize]);

  return (
    <>
      <div className="flex justify-end mb-3">
        {canAdd ? (
          <Button onClick={openDialog} className="gap-2" disabled={!dataset.vehicles.length}>
            <Plus className="h-4 w-4" />
            Registrar mantenimiento
          </Button>
        ) : null}
      </div>
      <ScrollArea className="h-[min(520px,70vh)] rounded-xl border border-border bg-card">
        <Table>
          <TableHeader className="sticky top-0 bg-muted/80 backdrop-blur-sm z-[1]">
            <TableRow className="border-border">
              <TableHead>Fecha</TableHead>
              <TableHead>Vehículo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Sede</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="text-right">Costo tot.</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedRows.map((r) => {
              const v = dataset.vehicles.find((x) => x.id === r.vehicleId);
              const tot = Number(r.laborCost) + Number(r.partsCost);
              return (
                <TableRow key={r.id} className="border-border text-foreground">
                  <TableCell>{r.date}</TableCell>
                  <TableCell className="font-mono">{v?.plate ?? r.vehicleId}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className={r.kind === 'preventive' ? 'bg-teal-500/20 text-teal-700 dark:text-teal-200' : ''}>
                      {r.kind === 'preventive' ? 'Preventivo' : 'Correctivo'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{r.location || v?.homeBase || '—'}</TableCell>
                  <TableCell className="max-w-[240px] truncate text-muted-foreground">{r.description}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoneyStr(tot)}</TableCell>
                  <TableCell className="text-right">
                    {canDelete ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-500/10"
                        onClick={() => void removeMaintenance(r)}
                        title="Eliminar mantenimiento"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ScrollArea>
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              Mostrando {Math.min(rows.length, (maintPage - 1) * maintPageSize + 1)}–
              {Math.min(rows.length, maintPage * maintPageSize)} de {rows.length} mantenimientos
            </span>
            <select
              aria-label="Mantenimientos por página"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={maintPageSize}
              onChange={(ev) => {
                setMaintPageSize(Number(ev.target.value) || 25);
                setMaintPage(1);
              }}
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / pág.
                </option>
              ))}
            </select>
          </div>
          <DataTablePaginationBar
            page={maintPage}
            totalPages={maintTotalPages}
            onPageChange={setMaintPage}
          />
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto max-w-lg">
          <DialogHeader>
            <DialogTitle>Mantenimiento preventivo / correctivo</DialogTitle>
            <DialogDescription>Registrar costos y repuestos (una línea por repuesto).</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <FleetSedeField
              label="Sede / base"
              value={location || resolvedDefault}
              onChange={setLocation}
              visibleSedes={visibleSedes}
              defaultSede={defaultHomeBase}
            />
            <div className="space-y-1.5">
              <Label>Vehículo</Label>
              <Select
                value={vehicleId}
                onValueChange={(id) => {
                  setVehicleId(id);
                  const v = dataset.vehicles.find((x) => x.id === id);
                  if (v) setOdometer(v.currentOdometerKm);
                }}
              >
                <SelectTrigger><SelectValue placeholder="Seleccione" /></SelectTrigger>
                <SelectContent>
                  {vehiclesForSede.map((v) => (
                    <SelectItem key={v.id} value={v.id}>{v.plate} — {v.brand} {v.model}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Fecha</Label>
                <Input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Odómetro (km)</Label>
                <Input type="number" value={odometer || ''} onChange={(e) => setOdometer(Number(e.target.value))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as FleetMaintenanceKind)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="preventive">Preventivo</SelectItem>
                  <SelectItem value="corrective">Correctivo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Taller (proveedores de mant. vehicular)</Label>
              {workshopProviders.length > 0 ? (
                <Select
                  value={workshopProviderId || '__none__'}
                  onValueChange={(id) => {
                    if (id === '__none__') {
                      setWorkshopProviderId('');
                      setWorkshop('');
                      return;
                    }
                    setWorkshopProviderId(id);
                    const p = workshopProviders.find((x) => x.id === id);
                    setWorkshop(p?.name ?? '');
                  }}
                >
                  <SelectTrigger data-testid="fleet-workshop-select">
                    <SelectValue placeholder="Seleccionar taller / proveedor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin taller</SelectItem>
                    {workshopProviders.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                        {p.accountingAccount ? ` · cta ${p.accountingAccount}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={workshop}
                  onChange={(e) => setWorkshop(e.target.value)}
                  placeholder="No hay talleres filtrados — escribe el nombre"
                />
              )}
              <p className="text-[11px] text-muted-foreground">
                Lista: proveedores con cuenta de mantenimiento (p. ej. 634…) o categoría/nombre de
                taller · flota · mecánico.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Descripción *</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Mano de obra (S/)</Label>
                <Input type="number" value={labor || ''} onChange={(e) => setLabor(Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <Label>Costo repuestos (S/) total opcional</Label>
                <Input type="number" value={partsCost || ''} onChange={(e) => setPartsCost(Number(e.target.value))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Detalle repuestos (opcional)</Label>
              <Textarea
                placeholder={`Filtro x1 @45\nAceite x4 @12`}
                value={partsTxt}
                onChange={(e) => setPartsTxt(e.target.value)}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={submit}>Registrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Combustible */
function FleetFuelSection({
  dataset,
  setDataset,
  onPersistDataset,
  visibleSedes,
  defaultHomeBase,
  canAdd = false,
  canEdit = false,
  canDelete = false,
}: {
  dataset: FleetDataset;
  setDataset: FleetModuleProps['setDataset'];
  onPersistDataset?: FleetModuleProps['onPersistDataset'];
  visibleSedes?: string[];
  defaultHomeBase?: string;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [vehicleId, setVehicleId] = useState('');
  const [location, setLocation] = useState('');
  const [dateStr, setDateStr] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [odometer, setOdometer] = useState<number>(0);
  const [liters, setLiters] = useState<number>(0);
  const [cost, setCost] = useState<number>(0);
  const [station, setStation] = useState('');
  const [fuelProduct, setFuelProduct] = useState<FleetFuelProduct>('gasoline');

  const { resolvedDefault } = useFleetSedeOptions(visibleSedes, defaultHomeBase, location);

  const vehiclesForSede = useMemo(() => {
    const loc = (location || resolvedDefault).trim();
    if (!loc) return dataset.vehicles;
    const atBase = dataset.vehicles.filter((v) => (v.homeBase || '').trim() === loc);
    return atBase.length > 0 ? atBase : dataset.vehicles;
  }, [dataset.vehicles, location, resolvedDefault]);

  const openDialog = () => {
    const sede = resolvedDefault;
    setLocation(sede);
    const candidates = dataset.vehicles.filter((v) => (v.homeBase || '').trim() === sede);
    const firstVeh = candidates[0] ?? dataset.vehicles[0];
    const first = firstVeh?.id ?? '';
    setVehicleId(first);
    setOdometer(firstVeh?.currentOdometerKm ?? 0);
    setFuelProduct(defaultFuelProductForVehicle(firstVeh?.fuelType));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    if (!vehicleId && vehiclesForSede[0]) {
      setVehicleId(vehiclesForSede[0].id);
      setOdometer(vehiclesForSede[0].currentOdometerKm);
      setFuelProduct(defaultFuelProductForVehicle(vehiclesForSede[0].fuelType));
    } else if (vehicleId && !vehiclesForSede.some((v) => v.id === vehicleId) && vehiclesForSede[0]) {
      setVehicleId(vehiclesForSede[0].id);
      setOdometer(vehiclesForSede[0].currentOdometerKm);
      setFuelProduct(defaultFuelProductForVehicle(vehiclesForSede[0].fuelType));
    }
  }, [open, vehicleId, vehiclesForSede]);

  const submit = async () => {
    const v = dataset.vehicles.find((x) => x.id === vehicleId);
    if (!v) {
      toast.error('Seleccione vehículo.');
      return;
    }
    const now = new Date().toISOString();
    const row: FleetFuelEntry = {
      id: newId('ff'),
      vehicleId,
      date: dateStr,
      odometerKm: odometer,
      liters,
      totalCost: cost,
      fuelProduct,
      station: station.trim() || undefined,
      location: location.trim() || resolvedDefault,
      createdAt: now,
      fullTank: false,
    };
    const next: FleetDataset = {
      ...dataset,
      fuelEntries: [row, ...dataset.fuelEntries],
      vehicles: dataset.vehicles.map((x) =>
        x.id === v.id ? { ...x, currentOdometerKm: Math.max(x.currentOdometerKm, odometer), updatedAt: now } : x
      ),
    };
    const ok = await applyFleetDatasetChange(setDataset, onPersistDataset, next, 'Repostaje registrado.');
    if (ok) {
      setOpen(false);
      setLiters(0);
      setCost(0);
    }
  };

  const removeFuelEntry = async (row: FleetFuelEntry) => {
    if (!await appConfirm('¿Eliminar este registro de combustible?')) return;
    const next: FleetDataset = {
      ...dataset,
      fuelEntries: dataset.fuelEntries.filter((f) => f.id !== row.id),
    };
    await applyFleetDatasetChange(setDataset, onPersistDataset, next, 'Repostaje eliminado.');
  };

  const [chartVid, setChartVid] = useState('');
  useEffect(() => {
    if (!chartVid && dataset.vehicles[0]) setChartVid(dataset.vehicles[0].id);
  }, [chartVid, dataset.vehicles]);

  const consumptionPoints = useMemo(() => {
    if (!chartVid) return [];
    const list = [...dataset.fuelEntries].filter((e) => e.vehicleId === chartVid).sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());
    const pts: { label: string; l100: number }[] = [];
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]!;
      const cur = list[i]!;
      const km = cur.odometerKm - prev.odometerKm;
      if (km <= 5) continue;
      const l100 = (cur.liters / km) * 100;
      pts.push({
        label: format(parseISO(cur.date), 'MMM dd', { locale: es }),
        l100: Math.round(l100 * 100) / 100,
      });
    }
    return pts;
  }, [dataset.fuelEntries, chartVid]);

  const consVid = chartVid ? vehicleConsumptionLPer100(dataset, chartVid) : null;

  const sortedFuelEntries = useMemo(
    () =>
      [...dataset.fuelEntries].sort(
        (a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime()
      ),
    [dataset.fuelEntries]
  );
  const [fuelPage, setFuelPage] = useState(1);
  const [fuelPageSize, setFuelPageSize] = useState(25);
  const fuelTotalPages = Math.max(1, Math.ceil(sortedFuelEntries.length / fuelPageSize));
  useEffect(() => {
    setFuelPage((p) => Math.min(p, fuelTotalPages));
  }, [fuelTotalPages]);
  const pagedFuelEntries = useMemo(() => {
    const start = (Math.max(1, fuelPage) - 1) * fuelPageSize;
    return sortedFuelEntries.slice(start, start + fuelPageSize);
  }, [sortedFuelEntries, fuelPage, fuelPageSize]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Label className="text-foreground">Consumo observado:</Label>
          <Select value={chartVid} onValueChange={setChartVid}>
            <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {dataset.vehicles.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.plate}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Badge variant="outline" className="text-emerald-700 dark:text-emerald-200 border-emerald-500/40">
            {consVid != null ? `${consVid.toFixed(1)} L / 100 km` : 'Necesita 2 repostajes consecutivos'}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {canAdd ? (
            <>
              <FleetFuelBulkImport
                dataset={dataset}
                setDataset={setDataset}
                onPersistDataset={onPersistDataset}
                visibleSedes={visibleSedes}
                defaultHomeBase={defaultHomeBase}
              />
              <Button onClick={openDialog} className="gap-2 bg-cyan-600 hover:bg-cyan-500">
                <Fuel className="h-4 w-4" />
                Registrar combustible
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="h-[260px] rounded-xl border border-border bg-card p-2">
        {consumptionPoints.length === 0 ? (
          <ChartEmptyState message={dataset.vehicles.length === 0 ? 'Sin vehículos registrados.' : 'Sin puntos de consumo (faltan repostajes consecutivos).'} />
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={consumptionPoints}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} stroke="#64748b" />
            <XAxis dataKey="label" stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 11 }} />
            <YAxis stroke="#64748b" />
            <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid rgba(34,211,238,0.25)' }} />
            <Legend />
            <Bar name="L/100km" dataKey="l100" fill="#22d3ee" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        )}
      </div>

      <ScrollArea className="h-[260px] rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Placa</TableHead>
              <TableHead>Sede</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>L</TableHead>
              <TableHead>Km</TableHead>
              <TableHead className="text-right">S/</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedFuelEntries.map((r) => {
              const v = dataset.vehicles.find((x)=>x.id===r.vehicleId);
              const pl = v?.plate ?? '?';
              return (
                <TableRow key={r.id}>
                  <TableCell>{r.date}</TableCell>
                  <TableCell className="font-mono">{pl}</TableCell>
                  <TableCell className="text-muted-foreground">{r.location || v?.homeBase || '—'}</TableCell>
                  <TableCell>{fuelProductLabel(r.fuelProduct)}</TableCell>
                  <TableCell>{r.liters}</TableCell>
                  <TableCell>{r.odometerKm.toLocaleString('es-PE')}</TableCell>
                  <TableCell className="text-right">{formatCurrencyEs(r.totalCost)}</TableCell>
                  <TableCell className="text-right">
                    {canDelete ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-500/10"
                        onClick={() => void removeFuelEntry(r)}
                        title="Eliminar repostaje"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ScrollArea>
      {sortedFuelEntries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-sm">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              Mostrando {Math.min(sortedFuelEntries.length, (fuelPage - 1) * fuelPageSize + 1)}–
              {Math.min(sortedFuelEntries.length, fuelPage * fuelPageSize)} de{' '}
              {sortedFuelEntries.length} repostajes
            </span>
            <select
              aria-label="Repostajes por página"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={fuelPageSize}
              onChange={(ev) => {
                setFuelPageSize(Number(ev.target.value) || 25);
                setFuelPage(1);
              }}
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / pág.
                </option>
              ))}
            </select>
          </div>
          <DataTablePaginationBar
            page={fuelPage}
            totalPages={fuelTotalPages}
            onPageChange={setFuelPage}
          />
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar combustible</DialogTitle>
            <DialogDescription>Actualiza también el último kilometraje del vehículo.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <FleetSedeField
              label="Sede / base"
              value={location || resolvedDefault}
              onChange={setLocation}
              visibleSedes={visibleSedes}
              defaultSede={defaultHomeBase}
            />
            <Select
              value={vehicleId}
              onValueChange={(id) => {
                setVehicleId(id);
                const v = dataset.vehicles.find((x) => x.id === id);
                if (v) {
                  setOdometer(v.currentOdometerKm);
                  setFuelProduct(defaultFuelProductForVehicle(v.fuelType));
                }
              }}
            >
              <SelectTrigger><SelectValue placeholder="Vehículo" /></SelectTrigger>
              <SelectContent>
                {vehiclesForSede.map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.plate} — {v.brand} {v.model}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="space-y-1.5">
              <Label>Tipo de combustible</Label>
              <Select value={fuelProduct} onValueChange={(v) => setFuelProduct(v as FleetFuelProduct)}>
                <SelectTrigger data-testid="fleet-fuel-product">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gasoline">Gasolina</SelectItem>
                  <SelectItem value="cng">Gas (GNV)</SelectItem>
                  <SelectItem value="diesel">Diésel</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Input type="date" value={dateStr} onChange={(e)=>setDateStr(e.target.value)} />
            <Input type="number" placeholder="Odómetro" value={odometer||''} onChange={(e)=>setOdometer(Number(e.target.value))} />
            <Input type="number" placeholder="Litros" value={liters||''} onChange={(e)=>setLiters(Number(e.target.value))} />
            <Input type="number" placeholder="Costo total S/" value={cost||''} onChange={(e)=>setCost(Number(e.target.value))} />
            <Input placeholder="Estación / nota" value={station} onChange={(e)=>setStation(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setOpen(false)}>Cancelar</Button>
            <Button onClick={submit}>Registrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FleetAlertsSection({ alerts }: { alerts: ReturnType<typeof buildFleetAlerts> }) {
  return (
    <div className="space-y-3">
      {alerts.map((a) => (
        <Card key={a.id} className={`border-l-4 ${
          a.severity === 'critical' ? 'border-l-red-500 bg-red-500/10'
            : a.severity === 'warning' ? 'border-l-amber-500 bg-amber-500/10'
            : 'border-l-blue-400 bg-blue-500/10'
        } border-border`}>
          <CardHeader className="py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-rose-500" />
              <CardTitle className="text-sm font-semibold">{a.title}</CardTitle>
            </div>
            <CardDescription className="text-muted-foreground text-xs">{a.detail}</CardDescription>
          </CardHeader>
        </Card>
      ))}
      {alerts.length === 0 && <p className="text-sm text-muted-foreground">Sin alertas recientes.</p>}
    </div>
  );
}

function FleetReportsSection({ dataset }: { dataset: FleetDataset }) {
  const rows = [...dataset.vehicles].sort((a, b) => a.plate.localeCompare(b.plate));
  const nextOil = [...dataset.vehicles].filter((v)=>v.nextOilChangeDate).sort((a,b)=>(a.nextOilChangeDate||'').localeCompare(b.nextOilChangeDate||''));

  return (
    <div className="space-y-8">
      <Card className="border-border bg-card">
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><FileSpreadsheet />Resumen de kilometraje</CardTitle></CardHeader>
        <CardContent><Table>
          <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Últimos km declarados</TableHead><TableHead>Km siguiente servicio</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((v)=>(
              <TableRow key={v.id}>
                <TableCell className="font-mono">{v.plate}</TableCell>
                <TableCell>{v.currentOdometerKm.toLocaleString('es-PE')} km</TableCell>
                <TableCell>{v.nextServiceKm ? `${v.nextServiceKm.toLocaleString('es-PE')} km` : '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table></CardContent>
      </Card>

      <Card className="border-border bg-card">
        <CardHeader><CardTitle className="text-base">Próximos servicios rutina (fecha aceite declarada)</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Placa</TableHead><TableHead>Fecha próxima</TableHead></TableRow></TableHeader>
            <TableBody>
              {nextOil.map((v)=>(
                <TableRow key={v.id}><TableCell>{v.plate}</TableCell><TableCell>{v.nextOilChangeDate}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
          {nextOil.length === 0 && <p className="text-muted-foreground text-sm">Sin fechas cargadas · edítelas en cada vehículo.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function FleetExportCsv({ dataset }: { dataset: FleetDataset }) {
  const run = async () => {
    XLSX = await loadXlsx();
    const rows: (string | number)[][] = [['Tipo', 'Vehículo', 'Campo', 'Valor']];
    for (const v of dataset.vehicles) {
      rows.push(['VEHICULO', v.plate, 'marca', v.brand]);
      rows.push(['VEHICULO', v.plate, 'km', v.currentOdometerKm]);
      rows.push(['VEHICULO', v.plate, 'estado', v.status]);
    }
    for (const r of dataset.maintenance) {
      const pl = dataset.vehicles.find((x)=>x.id===r.vehicleId)?.plate ?? r.vehicleId;
      rows.push(['MANT', pl, 'fecha', r.date]);
      rows.push(['MANT', pl, 'tipo', r.kind]);
      rows.push(['MANT', pl, 'total', (r.laborCost||0)+(r.partsCost||0)]);
      rows.push(['MANT', pl, 'desc', r.description]);
    }
    for (const r of dataset.fuelEntries) {
      const pl = dataset.vehicles.find((x)=>x.id===r.vehicleId)?.plate ?? r.vehicleId;
      rows.push(['COMBUSTIBLE', pl, 'fecha', r.date]);
      rows.push(['COMBUSTIBLE', pl, 'litros', r.liters]);
      rows.push(['COMBUSTIBLE', pl, 'costo', r.totalCost]);
    }
    for (const ins of dataset.inspections ?? []) {
      const pl = dataset.vehicles.find((x)=>x.id===ins.vehicleId)?.plate ?? ins.vehicleId;
      rows.push(['INSPECCION', pl, 'fecha', ins.dateTime]);
      rows.push(['INSPECCION', pl, 'cumplimiento_pct', ins.compliancePercent]);
      rows.push(['INSPECCION', pl, 'chofer', ins.driverName]);
      rows.push(['INSPECCION', pl, 'supervisor', ins.supervisorName || '']);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Flota');
    XLSX.writeFile(wb, `fleet_report_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
    toast.success('Excel generado.');
  };
  return <Button variant="secondary" size="sm" className="gap-1" onClick={run}><FileSpreadsheet className="h-3.5 w-3.5" />Exportar Excel</Button>;
}

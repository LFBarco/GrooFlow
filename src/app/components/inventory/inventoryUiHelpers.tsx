import type {
  InventoryAccountingOrigin,
  InventoryEquipmentStatus,
  InventoryConsignmentStatus,
  InventoryMaintenanceStatus,
} from '../../types/inventory';
import {
  ACCOUNTING_ORIGIN_LABELS,
  CONSIGNMENT_STATUS_LABELS,
  INVENTORY_STATUS_LABELS,
  MAINTENANCE_STATUS_LABELS,
} from '../../utils/inventoryData';
import { Badge } from '../ui/badge';

const CATEGORY_STYLES: Record<string, string> = {
  imagen: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  anestesia: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  laboratorio: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  monitoreo: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  cirugia: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  consultorio: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  operativo: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  otros: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

const DEFAULT_CAT_STYLE =
  'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300';

const STATUS_STYLES: Record<InventoryEquipmentStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300',
  maintenance: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300',
  critical: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-300',
  inactive: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400',
};

const MAINT_STATUS_STYLES: Record<InventoryMaintenanceStatus, string> = {
  scheduled: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  in_progress: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  overdue: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  cancelled: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
};

export function CategoryBadge({
  category,
  label,
}: {
  category: string;
  label?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={`border-0 font-medium ${CATEGORY_STYLES[category] ?? DEFAULT_CAT_STYLE}`}
    >
      {label ?? category}
    </Badge>
  );
}

export function EquipmentStatusBadge({ status }: { status: InventoryEquipmentStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'active'
            ? 'bg-emerald-500'
            : status === 'maintenance'
              ? 'bg-amber-500'
              : status === 'critical'
                ? 'bg-red-500'
                : 'bg-slate-400'
        }`}
      />
      {INVENTORY_STATUS_LABELS[status]}
    </span>
  );
}

const CONSIGNMENT_STYLES: Record<InventoryConsignmentStatus, string> = {
  active: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/20 dark:text-violet-300',
  pending_return: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300',
  returned: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400',
  expired: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-300',
};

export function ConsignmentBadge({
  status = 'active',
  compact,
}: {
  status?: InventoryConsignmentStatus;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
        CONSIGNMENT_STYLES[status]
      }`}
    >
      {compact ? 'Consignación' : `Consignación · ${CONSIGNMENT_STATUS_LABELS[status]}`}
    </span>
  );
}

const ACCOUNTING_ORIGIN_STYLES: Record<InventoryAccountingOrigin, string> = {
  external_internal:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300',
  internal_only:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/20 dark:text-sky-300',
  physical_only:
    'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
  pending_accounting:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300',
};

export function AccountingOriginBadge({
  origin,
  compact,
}: {
  origin: InventoryAccountingOrigin;
  compact?: boolean;
}) {
  const label = ACCOUNTING_ORIGIN_LABELS[origin];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${ACCOUNTING_ORIGIN_STYLES[origin]}`}
      title={label}
    >
      {compact
        ? origin === 'external_internal'
          ? 'Ext+Int'
          : origin === 'internal_only'
            ? 'Solo int.'
            : origin === 'physical_only'
              ? 'Solo fís.'
              : 'Pend. contab.'
        : label}
    </span>
  );
}

export function MaintenanceStatusBadge({ status }: { status: InventoryMaintenanceStatus }) {
  return (
    <Badge variant="outline" className={`border-0 ${MAINT_STATUS_STYLES[status]}`}>
      {MAINTENANCE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function UsefulLifeBar({ percent }: { percent: number }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <span className="text-xs font-medium tabular-nums w-8">{p}%</span>
      <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full ${p > 40 ? 'bg-emerald-500' : p > 20 ? 'bg-amber-500' : 'bg-red-500'}`}
          style={{ width: `${p}%` }}
        />
      </div>
    </div>
  );
}

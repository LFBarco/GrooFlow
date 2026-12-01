import type {
  InventoryCategoryDef,
  InventoryDataset,
  InventoryEquipmentKind,
} from '../types/inventory';
import {
  defaultDepreciationClassForCategory,
  isPeruDepreciationClassId,
} from './inventoryDepreciationPeru';

export const DEFAULT_INVENTORY_CATEGORIES: InventoryCategoryDef[] = [
  { id: 'imagen', label: 'Imagen', codePrefix: 'IMG', kind: 'medical', active: true, sortOrder: 0, depreciationClassId: 'maq_equipo' },
  { id: 'anestesia', label: 'Anestesia', codePrefix: 'ANE', kind: 'medical', active: true, sortOrder: 1, depreciationClassId: 'maq_equipo' },
  { id: 'laboratorio', label: 'Laboratorio', codePrefix: 'LAB', kind: 'medical', active: true, sortOrder: 2, depreciationClassId: 'maq_equipo' },
  { id: 'monitoreo', label: 'Monitoreo', codePrefix: 'MON', kind: 'medical', active: true, sortOrder: 3, depreciationClassId: 'maq_equipo' },
  { id: 'cirugia', label: 'Cirugía', codePrefix: 'CIR', kind: 'medical', active: true, sortOrder: 4, depreciationClassId: 'maq_equipo' },
  { id: 'consultorio', label: 'Consultorio', codePrefix: 'CONS', kind: 'medical', active: true, sortOrder: 5, depreciationClassId: 'maq_equipo' },
  { id: 'operativo', label: 'Operativo', codePrefix: 'OPR', kind: 'operational', active: true, sortOrder: 6, depreciationClassId: 'otros' },
  { id: 'otros', label: 'Otros', codePrefix: 'EQP', kind: 'operational', active: true, sortOrder: 7, depreciationClassId: 'otros' },
];

function slugCategoryId(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
}

export function normalizeCategoryConfig(raw: unknown): InventoryCategoryDef[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return JSON.parse(JSON.stringify(DEFAULT_INVENTORY_CATEGORIES)) as InventoryCategoryDef[];
  }
  const out: InventoryCategoryDef[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<InventoryCategoryDef>;
    const label = (r.label || '').trim();
    if (!label) continue;
    const id = (r.id || slugCategoryId(label)).trim().toLowerCase();
    const prefix =
      (r.codePrefix || label.slice(0, 3))
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6) || 'EQP';
    const depRaw = (r.depreciationClassId || '').trim();
    const depreciationClassId =
      depRaw && isPeruDepreciationClassId(depRaw)
        ? depRaw
        : defaultDepreciationClassForCategory(id);
    const fixedAssetAccount = (r.fixedAssetAccount || '').trim() || undefined;
    const accumulatedDepreciationAccount =
      (r.accumulatedDepreciationAccount || '').trim() || undefined;
    const depreciationExpenseAccount =
      (r.depreciationExpenseAccount || '').trim() || undefined;
    out.push({
      id,
      label,
      codePrefix: prefix,
      kind: r.kind === 'operational' ? 'operational' : 'medical',
      active: r.active !== false,
      sortOrder: typeof r.sortOrder === 'number' ? r.sortOrder : i,
      depreciationClassId,
      ...(fixedAssetAccount ? { fixedAssetAccount } : {}),
      ...(accumulatedDepreciationAccount ? { accumulatedDepreciationAccount } : {}),
      ...(depreciationExpenseAccount ? { depreciationExpenseAccount } : {}),
    });
  }
  return out.length > 0 ? out.sort((a, b) => a.sortOrder - b.sortOrder) : normalizeCategoryConfig([]);
}

/** Clase SUNAT efectiva: equipo → categoría → default por id. */
export function resolveEquipmentDepreciationClassId(
  dataset: InventoryDataset,
  categoryId: string,
  equipmentClassId?: string | null
): string {
  if (equipmentClassId && isPeruDepreciationClassId(equipmentClassId)) return equipmentClassId;
  const cat = getCategoryById(dataset, categoryId);
  if (cat?.depreciationClassId && isPeruDepreciationClassId(cat.depreciationClassId)) {
    return cat.depreciationClassId;
  }
  return defaultDepreciationClassForCategory(categoryId);
}

export interface ResolvedEquipmentAccountingAccounts {
  /** False cuando el equipo está en consignación (propiedad del consignante). */
  applies: boolean;
  fixedAssetAccount?: string;
  accumulatedDepreciationAccount?: string;
  depreciationExpenseAccount?: string;
}

/**
 * Cuentas contables (33, 39, 68) heredadas automáticamente desde la categoría del equipo.
 * Si el equipo está en consignación, no aplican cuentas de activo fijo ni depreciación.
 */
export function resolveEquipmentAccountingAccounts(
  dataset: InventoryDataset,
  categoryId: string,
  isConsignment?: boolean
): ResolvedEquipmentAccountingAccounts {
  if (isConsignment === true) {
    return { applies: false };
  }
  const cat = getCategoryById(dataset, categoryId);
  return {
    applies: true,
    fixedAssetAccount: cat?.fixedAssetAccount?.trim() || undefined,
    accumulatedDepreciationAccount: cat?.accumulatedDepreciationAccount?.trim() || undefined,
    depreciationExpenseAccount: cat?.depreciationExpenseAccount?.trim() || undefined,
  };
}

export function resolveInventoryCategories(dataset: InventoryDataset): InventoryCategoryDef[] {
  return normalizeCategoryConfig(dataset.categoryConfig);
}

export function getActiveCategories(dataset: InventoryDataset): InventoryCategoryDef[] {
  return resolveInventoryCategories(dataset).filter((c) => c.active);
}

export function getCategoryById(
  dataset: InventoryDataset,
  categoryId: string
): InventoryCategoryDef | undefined {
  return resolveInventoryCategories(dataset).find((c) => c.id === categoryId);
}

export function getCategoryLabel(dataset: InventoryDataset, categoryId: string): string {
  return getCategoryById(dataset, categoryId)?.label ?? categoryId;
}

export function getCategoryPrefix(dataset: InventoryDataset, categoryId: string): string {
  const cat = getCategoryById(dataset, categoryId);
  return cat?.codePrefix ?? 'EQP';
}

export function normalizeCategoryId(raw?: string): string {
  const t = (raw || '').trim().toLowerCase();
  if (!t) return 'otros';
  if (t.includes('anest')) return 'anestesia';
  if (t.includes('lab')) return 'laboratorio';
  if (t.includes('monit')) return 'monitoreo';
  if (t.includes('cirug')) return 'cirugia';
  if (t.includes('imag') || t.includes('eco')) return 'imagen';
  if (t.includes('consul')) return 'consultorio';
  if (t.includes('oper')) return 'operativo';
  return t.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'otros';
}

export function newCategoryDraft(kind: InventoryEquipmentKind = 'medical'): InventoryCategoryDef {
  const n = Date.now().toString(36);
  return {
    id: `cat_${n}`,
    label: '',
    codePrefix: '',
    kind,
    active: true,
    sortOrder: 99,
    depreciationClassId: kind === 'operational' ? 'otros' : 'maq_equipo',
  };
}

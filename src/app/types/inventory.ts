/**
 * Gestión de inventario — equipos médicos y operativos (`data:inventory`).
 */

export type InventoryEquipmentKind = 'medical' | 'operational';

/** Id de categoría (predefinida o personalizada en `categoryConfig`). */
export type InventoryEquipmentCategory = string;

/** Clasificación tributaria SUNAT (tabla depreciación Perú). */
export type InventoryDepreciationClassId = string;

export interface InventoryCategoryDef {
  id: string;
  label: string;
  /** Prefijo para código automático (ej. IMG, ANE, CONS). */
  codePrefix: string;
  kind: InventoryEquipmentKind;
  active: boolean;
  sortOrder: number;
  /** Clase SUNAT por defecto al elegir esta categoría. */
  depreciationClassId?: InventoryDepreciationClassId;
  /** Cuenta contable de Activo Fijo (clase 33, Nivel 5). */
  fixedAssetAccount?: string;
  /** Cuenta contable de Depreciación Acumulada (clase 39, Nivel 5). */
  accumulatedDepreciationAccount?: string;
  /** Cuenta contable de Gasto por Depreciación (clase 68, Nivel 5). */
  depreciationExpenseAccount?: string;
}

export type InventoryEquipmentStatus = 'active' | 'maintenance' | 'critical' | 'inactive';

/**
 * Trazabilidad contable del equipo físico:
 * - external_internal: factura en AF externo e interno (escenario A+B)
 * - internal_only: solo contabilidad interna (escenario B)
 * - physical_only: inventario físico sin factura / no AF (escenario C)
 * - pending_accounting: alta operativa; falta registro en contabilidad
 */
export type InventoryAccountingOrigin =
  | 'external_internal'
  | 'internal_only'
  | 'physical_only'
  | 'pending_accounting';

/** Motivo cuando no hay factura de activo fijo. */
export type InventoryNoInvoiceReason =
  | 'legacy'
  | 'donation'
  | 'consignment'
  | 'below_threshold'
  | 'missing_docs'
  | 'other';

export type InventoryConsignmentStatus =
  | 'active'
  | 'pending_return'
  | 'returned'
  | 'expired';

export type InventoryMaintenanceKind = 'preventive' | 'corrective';

export type InventoryMaintenanceStatus =
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'overdue'
  | 'cancelled';

export interface InventoryPartLine {
  name: string;
  qty: number;
  unitCost: number;
}

export interface InventoryEquipment {
  id: string;
  code: string;
  name: string;
  brand?: string;
  model?: string;
  serialNumber?: string;
  kind: InventoryEquipmentKind;
  category: InventoryEquipmentCategory;
  status: InventoryEquipmentStatus;
  sede: string;
  /** Piso dentro de la sede (ej. 1, 2, PB). */
  floor?: string;
  /** Consultorio / sala / área (ej. 03, Cirugía A). */
  room?: string;
  locationDetail?: string;
  purchaseDate?: string;
  purchaseValue: number;
  currentValue: number;
  usefulLifeYears?: number;
  depreciationAnnualPct?: number;
  /** Clasificación SUNAT (Art. 22 Reglamento LIR) para depreciación. */
  depreciationClassId?: InventoryDepreciationClassId;
  /**
   * Si true, no recalcular valor actual al cambiar fecha/costo/clase.
   * Útil cuando contabilidad fija un valor distinto al teórico SUNAT.
   */
  depreciationManualOverride?: boolean;
  /**
   * Origen / conciliación contable. Equipos legacy sin dato se tratan como
   * `pending_accounting` en filtros hasta clasificarlos.
   */
  accountingOrigin?: InventoryAccountingOrigin;
  /** Si true, es AF contable (deprecia / entra a patrimonio). */
  isAccountingFixedAsset?: boolean;
  /** Serie-número de factura (ej. F001-123). */
  invoiceNumber?: string;
  invoiceDate?: string;
  /** Código de activo fijo en contabilidad externa. */
  externalAfCode?: string;
  /** Código de activo fijo en contabilidad interna. */
  internalAfCode?: string;
  /** Motivo si origen = physical_only o sin factura. */
  noInvoiceReason?: InventoryNoInvoiceReason | string;
  nextMaintenanceDate?: string;
  warrantyUntil?: string;
  providerId?: string;
  providerName?: string;
  /** Fecha de baja del activo (yyyy-MM-dd). */
  writeOffDate?: string;
  /** Motivo de baja (id de catálogo o texto). */
  writeOffReason?: string;
  writeOffNotes?: string;
  writeOffByName?: string;
  /** Equipo en consignación (propiedad del consignante). */
  isConsignment?: boolean;
  consignorProviderId?: string;
  consignorName?: string;
  consignmentAgreementRef?: string;
  consignmentStartDate?: string;
  consignmentEndDate?: string;
  consignmentStatus?: InventoryConsignmentStatus;
  /** Condiciones, fee, mínimos de consumo, etc. */
  consignmentTerms?: string;
  consignmentReturnDate?: string;
  notes?: string;
  /** Nombre de quien registró el equipo en el sistema. */
  createdByName?: string;
  /** Última fecha ISO en que se imprimió una etiqueta del equipo. */
  lastLabelPrintedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMaintenanceRecord {
  id: string;
  equipmentId: string;
  kind: InventoryMaintenanceKind;
  status: InventoryMaintenanceStatus;
  scheduledDate: string;
  completedDate?: string;
  technicianName?: string;
  companyName?: string;
  sede?: string;
  description: string;
  laborCost: number;
  partsCost: number;
  parts: InventoryPartLine[];
  resultNotes?: string;
  createdAt: string;
}

export interface InventoryDataset {
  equipment: InventoryEquipment[];
  maintenance: InventoryMaintenanceRecord[];
  /** Catálogo editable de categorías y prefijos de código. */
  categoryConfig?: InventoryCategoryDef[];
}

export interface InventoryKpis {
  total: number;
  active: number;
  inMaintenance: number;
  critical: number;
  inactive: number;
  operationalPct: number;
  scheduledMaintenance: number;
  overdueMaintenance: number;
  totalCurrentValue: number;
  totalDepreciation: number;
  sedeCount: number;
  /** Equipos marcados en consignación. */
  consignmentCount: number;
  /** Valor actual solo de equipos propios (excluye consignación). */
  ownedCurrentValue: number;
  /** Conciliación contable. */
  accountingPending: number;
  accountingExternalInternal: number;
  accountingInternalOnly: number;
  accountingPhysicalOnly: number;
  accountingFixedAssetCount: number;
}

export interface InventoryComputedAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  equipmentId?: string;
  equipmentCode?: string;
  title: string;
  detail: string;
  kind: 'status' | 'maintenance' | 'warranty' | 'value' | 'consignment' | 'accounting';
}

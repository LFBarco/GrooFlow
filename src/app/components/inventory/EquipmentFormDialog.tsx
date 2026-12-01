import type { ReactNode } from 'react';
import {
  Box,
  Calendar,
  CircleMinus,
  FileText,
  Handshake,
  MapPin,
  Package,
  Wand2,
  Wrench,
} from 'lucide-react';

import type {
  InventoryAccountingOrigin,
  InventoryCategoryDef,
  InventoryConsignmentStatus,
  InventoryDataset,
  InventoryEquipment,
  InventoryNoInvoiceReason,
} from '../../types/inventory';
import type { ChartOfAccountEntry, Provider } from '../../types';
import { findChartEntryByCode } from '../../utils/chartOfAccountsHelpers';
import { describeCodePattern } from '../../utils/inventoryCodeGenerator';
import {
  getCategoryById,
  getCategoryLabel,
  getCategoryPrefix,
  resolveEquipmentAccountingAccounts,
  resolveEquipmentDepreciationClassId,
} from '../../utils/inventoryCategoryConfig';
import {
  ACCOUNTING_ORIGIN_LABELS,
  CONSIGNMENT_STATUS_LABELS,
  NO_INVOICE_REASON_OPTIONS,
  clearConsignmentFields,
  defaultIsAccountingFixedAsset,
  formatEquipmentLocation,
  isEquipmentAccountingFixedAsset,
  resolveAccountingOrigin,
} from '../../utils/inventoryData';
import {
  PERU_DEPRECIATION_TABLE,
  WRITE_OFF_REASON_OPTIONS,
  calculateStraightLineDepreciation,
  getPeruDepreciationClass,
  writeOffReasonLabel,
} from '../../utils/inventoryDepreciationPeru';
import { formatCurrencyEs } from '../../utils/numberFormat';
import { EquipmentQrPanel } from './EquipmentQrPanel';
import {
  AccountingOriginBadge,
  CategoryBadge,
  ConsignmentBadge,
  EquipmentStatusBadge,
} from './inventoryUiHelpers';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Separator } from '../ui/separator';
import { Switch } from '../ui/switch';

type EquipmentFormDialogProps = {
  equipment: InventoryEquipment | null;
  isNew: boolean;
  dataset: InventoryDataset;
  sedeOptions: string[];
  providers: Provider[];
  chartOfAccounts?: ChartOfAccountEntry[];
  activeCategories: InventoryCategoryDef[];
  onOpenChange: (open: boolean) => void;
  onChange: (equipment: InventoryEquipment) => void;
  onRegenerateCode: () => void;
  onSave: () => void;
  onDelete?: () => void;
  applyGeneratedCode: (draft: InventoryEquipment) => InventoryEquipment;
  canEdit?: boolean;
  onLabelPrinted?: (equipmentId: string) => void;
  /** Usuario que registra la baja. */
  currentUserName?: string;
};

export function EquipmentFormDialog({
  equipment,
  isNew,
  dataset,
  sedeOptions,
  providers,
  chartOfAccounts = [],
  activeCategories,
  onOpenChange,
  onChange,
  onRegenerateCode,
  onSave,
  onDelete,
  applyGeneratedCode,
  canEdit = true,
  onLabelPrinted,
  currentUserName = '',
}: EquipmentFormDialogProps) {
  if (!equipment) return null;

  const applySunatDepreciation = (
    base: InventoryEquipment,
    opts?: { force?: boolean }
  ): InventoryEquipment => {
    if (base.isConsignment || !isEquipmentAccountingFixedAsset(base)) return base;
    if (base.depreciationManualOverride && !opts?.force) return base;
    if (base.status === 'inactive' && base.writeOffDate) {
      return {
        ...base,
        currentValue: 0,
        depreciationAnnualPct: base.depreciationAnnualPct,
      };
    }
    const classId = resolveEquipmentDepreciationClassId(
      dataset,
      base.category,
      base.depreciationClassId
    );
    const cls = getPeruDepreciationClass(classId);
    const annualPct = cls?.annualPct ?? 10;
    const calc = calculateStraightLineDepreciation({
      purchaseValue: base.purchaseValue,
      purchaseDate: base.purchaseDate,
      annualPct,
    });
    return {
      ...base,
      depreciationClassId: classId,
      depreciationAnnualPct: annualPct,
      usefulLifeYears: calc.usefulLifeYears || cls?.usefulLifeYears,
      currentValue: calc.bookValue,
      depreciationManualOverride: false,
    };
  };

  const patch = (partial: Partial<InventoryEquipment>, regenCode = false) => {
    let next = { ...equipment, ...partial };
    if ('accountingOrigin' in partial && partial.accountingOrigin) {
      const origin = partial.accountingOrigin;
      if (!('isAccountingFixedAsset' in partial)) {
        next.isAccountingFixedAsset = defaultIsAccountingFixedAsset(
          origin,
          next.isConsignment
        );
      }
      if (origin === 'physical_only' && !next.noInvoiceReason && next.isConsignment) {
        next.noInvoiceReason = 'consignment';
      }
    }
    const depKeys = [
      'purchaseDate',
      'purchaseValue',
      'depreciationClassId',
      'category',
      'isConsignment',
      'accountingOrigin',
      'isAccountingFixedAsset',
    ] as const;
    const touchesDep = depKeys.some((k) => k in partial);
    if (touchesDep && !next.depreciationManualOverride) {
      next = applySunatDepreciation(next);
    }
    onChange(isNew && regenCode ? applyGeneratedCode(next) : next);
  };

  const categoryPrefix = getCategoryPrefix(dataset, equipment.category);
  const locationLabel = formatEquipmentLocation(equipment);
  const isConsignment = equipment.isConsignment === true;
  const accountingOrigin = resolveAccountingOrigin(equipment);
  const isAf = isEquipmentAccountingFixedAsset(equipment);
  const needsInvoice =
    accountingOrigin === 'external_internal' || accountingOrigin === 'internal_only';
  const needsNoInvoiceReason =
    accountingOrigin === 'physical_only' ||
    (accountingOrigin === 'pending_accounting' && !isAf);
  const depClassId = resolveEquipmentDepreciationClassId(
    dataset,
    equipment.category,
    equipment.depreciationClassId
  );
  const inheritedAccounts = resolveEquipmentAccountingAccounts(
    dataset,
    equipment.category,
    isConsignment
  );
  const formatInheritedAccount = (code?: string) => {
    if (!code) return 'Sin configurar en categoría';
    const entry = findChartEntryByCode(chartOfAccounts, code);
    return entry ? `${entry.code} — ${entry.name}` : code;
  };
  const depClass = getPeruDepreciationClass(depClassId);
  const depCalc = calculateStraightLineDepreciation({
    purchaseValue: equipment.purchaseValue,
    purchaseDate: equipment.purchaseDate,
    annualPct: equipment.depreciationAnnualPct ?? depClass?.annualPct ?? 10,
  });
  const isWrittenOff = equipment.status === 'inactive' && Boolean(equipment.writeOffDate);

  const registerWriteOff = () => {
    const today = new Date().toISOString().slice(0, 10);
    onChange({
      ...equipment,
      status: 'inactive',
      writeOffDate: equipment.writeOffDate || today,
      writeOffReason: equipment.writeOffReason || 'end_of_life',
      writeOffByName: equipment.writeOffByName || currentUserName.trim() || undefined,
      currentValue: 0,
      depreciationManualOverride: true,
    });
  };

  const reverseWriteOff = () => {
    const restored = applySunatDepreciation(
      {
        ...equipment,
        status: 'active',
        writeOffDate: undefined,
        writeOffReason: undefined,
        writeOffNotes: undefined,
        writeOffByName: undefined,
        depreciationManualOverride: false,
      },
      { force: true }
    );
    onChange(restored);
  };

  const setConsignmentEnabled = (enabled: boolean) => {
    if (!enabled) {
      const cleared = clearConsignmentFields(equipment);
      const origin = resolveAccountingOrigin(cleared);
      onChange(
        applySunatDepreciation(
          {
            ...cleared,
            isAccountingFixedAsset: defaultIsAccountingFixedAsset(origin, false),
            depreciationManualOverride: false,
          },
          { force: true }
        )
      );
      return;
    }
    onChange({
      ...equipment,
      isConsignment: true,
      isAccountingFixedAsset: false,
      accountingOrigin: equipment.accountingOrigin || 'physical_only',
      noInvoiceReason: equipment.noInvoiceReason || 'consignment',
      consignmentStatus: equipment.consignmentStatus ?? 'active',
    });
  };

  return (
    <Dialog open={equipment != null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b bg-muted/20">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <DialogTitle className="text-xl flex items-center gap-2">
                <Package className="h-5 w-5 text-sky-500" />
                {isNew ? 'Registrar nuevo equipo' : 'Editar equipo'}
              </DialogTitle>
              <DialogDescription className="max-w-xl">
                {isNew
                  ? 'Completa categoría y ubicación primero; el código se genera automáticamente según sede, piso y consultorio.'
                  : 'Actualiza los datos del activo. El código y QR permanecen vinculados al equipo.'}
              </DialogDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge
                category={equipment.category}
                label={getCategoryLabel(dataset, equipment.category)}
              />
              <EquipmentStatusBadge status={equipment.status} />
              <AccountingOriginBadge origin={accountingOrigin} />
              {isConsignment ? (
                <ConsignmentBadge status={equipment.consignmentStatus ?? 'active'} />
              ) : null}
            </div>
          </div>
        </DialogHeader>

        <div className="grid lg:grid-cols-[1fr_240px] gap-0">
          <fieldset disabled={!canEdit} className="m-0 border-0 px-6 py-5 space-y-6 min-w-0">
            <FormSection
              icon={Box}
              title="1. Identificación"
              description="Nombre y clasificación del activo"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Nombre del equipo" required>
                  <Input
                    placeholder="Ej. Ecógrafo portátil, Bomba de infusión"
                    data-testid="equipment-name-input"
                    value={equipment.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </FormField>
                <FormField label="Categoría" required>
                  <Select
                    value={equipment.category}
                    onValueChange={(v) => {
                      const cat = getCategoryById(dataset, v);
                      patch(
                        {
                          category: v,
                          kind: cat?.kind ?? equipment.kind,
                          depreciationClassId:
                            cat?.depreciationClassId ||
                            resolveEquipmentDepreciationClassId(dataset, v, undefined),
                          depreciationManualOverride: false,
                        },
                        true
                      );
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeCategories
                        .sort((a, b) => a.sortOrder - b.sortOrder)
                        .map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.label} · {c.codePrefix}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Tipo">
                  <Select
                    value={equipment.kind}
                    onValueChange={(v) =>
                      patch({ kind: v as InventoryEquipment['kind'] })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="medical">Médico</SelectItem>
                      <SelectItem value="operational">Operativo</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Estado operativo">
                  <Select
                    value={equipment.status}
                    onValueChange={(v) =>
                      patch({ status: v as InventoryEquipment['status'] })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Activo / operativo</SelectItem>
                      <SelectItem value="maintenance">En mantenimiento</SelectItem>
                      <SelectItem value="critical">Crítico</SelectItem>
                      <SelectItem value="inactive">Inactivo / baja</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              </div>
            </FormSection>

            <FormSection
              icon={MapPin}
              title="2. Ubicación"
              description="Sede, piso y consultorio para el inventario físico"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Sede" required>
                  <Select
                    value={equipment.sede}
                    onValueChange={(v) => patch({ sede: v }, true)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar sede" />
                    </SelectTrigger>
                    <SelectContent>
                      {sedeOptions.map((s) => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Detalle de ubicación" hint="Opcional: pasillo, módulo, etc.">
                  <Input
                    placeholder="Ej. Módulo norte, pasillo B"
                    value={equipment.locationDetail || ''}
                    onChange={(e) => patch({ locationDetail: e.target.value })}
                  />
                </FormField>
                <FormField label="Piso" hint="Ej. 1, 2, PB">
                  <Input
                    placeholder="2"
                    value={equipment.floor || ''}
                    onChange={(e) => patch({ floor: e.target.value }, true)}
                  />
                </FormField>
                <FormField label="Consultorio / sala" hint="Ej. 03, Cirugía A">
                  <Input
                    placeholder="03"
                    value={equipment.room || ''}
                    onChange={(e) => patch({ room: e.target.value }, true)}
                  />
                </FormField>
              </div>
              <div className="rounded-lg border bg-sky-500/5 border-sky-500/20 px-3 py-2 text-sm flex items-center gap-2">
                <MapPin className="h-4 w-4 text-sky-600 shrink-0" />
                <span className="text-muted-foreground">Ubicación resumida:</span>
                <span className="font-medium">{locationLabel}</span>
              </div>
            </FormSection>

            <FormSection
              icon={Package}
              title="3. Datos técnicos"
              description="Marca, modelo y número de serie"
            >
              <div className="grid sm:grid-cols-3 gap-4">
                <FormField label="Marca">
                  <Input
                    placeholder="Philips, GE, Mindray…"
                    value={equipment.brand || ''}
                    onChange={(e) => patch({ brand: e.target.value })}
                  />
                </FormField>
                <FormField label="Modelo">
                  <Input
                    value={equipment.model || ''}
                    onChange={(e) => patch({ model: e.target.value })}
                  />
                </FormField>
                <FormField label="Número de serie">
                  <Input
                    className="font-mono text-sm"
                    value={equipment.serialNumber || ''}
                    onChange={(e) => patch({ serialNumber: e.target.value })}
                  />
                </FormField>
              </div>
            </FormSection>

            <FormSection
              icon={FileText}
              title="3. Documentación contable / AF"
              description="El activo debería pasar primero por contabilidad; clasifique el escenario A/B/C"
            >
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <FormField
                  label="Origen contable"
                  required
                  hint="Externo+interno · solo interno · solo físico · pendiente"
                >
                  <Select
                    value={accountingOrigin}
                    onValueChange={(v) =>
                      patch({ accountingOrigin: v as InventoryAccountingOrigin })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ACCOUNTING_ORIGIN_LABELS) as InventoryAccountingOrigin[]).map(
                        (k) => (
                          <SelectItem key={k} value={k}>
                            {ACCOUNTING_ORIGIN_LABELS[k]}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField
                  label="¿Es activo fijo contable?"
                  hint="Si es AF, entra a depreciación SUNAT / patrimonio"
                >
                  <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 h-10">
                    <span className="text-sm text-muted-foreground">
                      {isAf ? 'Sí · deprecia' : 'No · solo inventario'}
                    </span>
                    <Switch
                      checked={isAf}
                      disabled={isConsignment || !canEdit}
                      onCheckedChange={(v) => patch({ isAccountingFixedAsset: v })}
                      aria-label="Es activo fijo contable"
                    />
                  </div>
                </FormField>
                <FormField label="Nº factura" hint="Serie-número (ej. F001-245)">
                  <Input
                    className="font-mono text-sm"
                    placeholder="F001-000123"
                    value={equipment.invoiceNumber || ''}
                    onChange={(e) => patch({ invoiceNumber: e.target.value })}
                  />
                </FormField>
                <FormField label="Fecha factura">
                  <Input
                    type="date"
                    value={equipment.invoiceDate || ''}
                    onChange={(e) => patch({ invoiceDate: e.target.value })}
                  />
                </FormField>
                <FormField label="Código AF externo" hint="Del contador / AF externo">
                  <Input
                    className="font-mono text-sm"
                    placeholder="Ej. AF-2024-018"
                    value={equipment.externalAfCode || ''}
                    onChange={(e) => patch({ externalAfCode: e.target.value })}
                  />
                </FormField>
                <FormField label="Código AF interno" hint="Registro contable interno">
                  <Input
                    className="font-mono text-sm"
                    placeholder="Ej. INT-AF-042"
                    value={equipment.internalAfCode || ''}
                    onChange={(e) => patch({ internalAfCode: e.target.value })}
                  />
                </FormField>
                {needsNoInvoiceReason ? (
                  <FormField label="Motivo sin factura" required={accountingOrigin === 'physical_only'}>
                    <Select
                      value={equipment.noInvoiceReason || 'legacy'}
                      onValueChange={(v) =>
                        patch({ noInvoiceReason: v as InventoryNoInvoiceReason })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {NO_INVOICE_REASON_OPTIONS.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                ) : null}
                {providers.length > 0 ? (
                  <FormField label="Proveedor de compra" hint="Factura / adquisición">
                    <Select
                      value={equipment.providerId || 'none'}
                      onValueChange={(v) => {
                        const p = providers.find((x) => x.id === v);
                        patch({
                          providerId: v === 'none' ? undefined : v,
                          providerName: p?.name,
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Sin proveedor" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin proveedor</SelectItem>
                        {providers.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                ) : (
                  <FormField label="Proveedor de compra">
                    <Input
                      placeholder="Razón social"
                      value={equipment.providerName || ''}
                      onChange={(e) => patch({ providerName: e.target.value })}
                    />
                  </FormField>
                )}
              </div>
              {needsInvoice && !equipment.invoiceNumber?.trim() ? (
                <p className="text-xs text-amber-700 dark:text-amber-400 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                  Origen AF sin nº de factura: complete la factura para conciliar con contabilidad.
                </p>
              ) : null}
              {accountingOrigin === 'pending_accounting' ? (
                <p className="text-xs text-sky-700 dark:text-sky-400 rounded-md border border-sky-500/25 bg-sky-500/5 px-3 py-2">
                  Flujo recomendado: registrar primero en contabilidad y luego completar factura y códigos AF aquí.
                </p>
              ) : null}
              {!inheritedAccounts.applies ? (
                <div className="rounded-lg border border-violet-500/25 bg-violet-500/5 px-3 py-2.5 text-xs text-violet-900 dark:text-violet-200">
                  <p className="font-medium">Cuentas contables (33 / 39 / 68): No aplica — Equipo en consignación</p>
                  <p className="text-muted-foreground mt-0.5">
                    El bien es propiedad del consignante; no se registra cuenta de Activo Fijo (33), Depreciación Acumulada (39) ni Gasto por Depreciación (68).
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-xs space-y-1.5">
                  <p className="font-medium text-foreground">
                    Cuentas contables heredadas de la categoría «{getCategoryLabel(dataset, equipment.category)}»
                  </p>
                  <div className="grid sm:grid-cols-3 gap-2 text-muted-foreground">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide">Activo Fijo (33)</span>
                      <span className="font-mono text-foreground">
                        {formatInheritedAccount(inheritedAccounts.fixedAssetAccount)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide">Dep. Acumulada (39)</span>
                      <span className="font-mono text-foreground">
                        {formatInheritedAccount(inheritedAccounts.accumulatedDepreciationAccount)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide">Gasto Depreciación (68)</span>
                      <span className="font-mono text-foreground">
                        {formatInheritedAccount(inheritedAccounts.depreciationExpenseAccount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </FormSection>

            <FormSection
              icon={Handshake}
              title="Consignación"
              description="Marque si el equipo no es propiedad de la clínica"
            >
              <div className="flex items-center justify-between gap-4 rounded-lg border bg-violet-500/5 border-violet-500/20 px-4 py-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">Equipo en consignación</p>
                  <p className="text-xs text-muted-foreground">
                    El bien pertenece a un laboratorio o proveedor; la clínica solo lo tiene en custodia.
                  </p>
                </div>
                <Switch
                  checked={isConsignment}
                  onCheckedChange={setConsignmentEnabled}
                  aria-label="Equipo en consignación"
                />
              </div>

              {isConsignment ? (
                <div className="grid sm:grid-cols-2 gap-4 pt-2">
                  {providers.length > 0 ? (
                    <FormField label="Consignante" required hint="Laboratorio, distribuidor o titular del bien">
                      <Select
                        value={equipment.consignorProviderId || 'none'}
                        onValueChange={(v) => {
                          const p = providers.find((x) => x.id === v);
                          patch({
                            consignorProviderId: v === 'none' ? undefined : v,
                            consignorName: p?.name,
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccionar consignante" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">— Seleccionar —</SelectItem>
                          {providers.map((p) => (
                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>
                  ) : (
                    <FormField label="Consignante" required>
                      <Input
                        placeholder="Nombre del laboratorio o proveedor"
                        value={equipment.consignorName || ''}
                        onChange={(e) => patch({ consignorName: e.target.value })}
                      />
                    </FormField>
                  )}
                  <FormField label="Nº contrato / referencia">
                    <Input
                      placeholder="Ej. CONS-2026-014"
                      value={equipment.consignmentAgreementRef || ''}
                      onChange={(e) => patch({ consignmentAgreementRef: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Estado de consignación">
                    <Select
                      value={equipment.consignmentStatus || 'active'}
                      onValueChange={(v) =>
                        patch({ consignmentStatus: v as InventoryConsignmentStatus })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(CONSIGNMENT_STATUS_LABELS) as InventoryConsignmentStatus[]).map(
                          (k) => (
                            <SelectItem key={k} value={k}>
                              {CONSIGNMENT_STATUS_LABELS[k]}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Inicio de consignación">
                    <Input
                      type="date"
                      value={equipment.consignmentStartDate || ''}
                      onChange={(e) => patch({ consignmentStartDate: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Fin / renovación" hint="Para alertas de vencimiento">
                    <Input
                      type="date"
                      value={equipment.consignmentEndDate || ''}
                      onChange={(e) => patch({ consignmentEndDate: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Fecha de devolución" hint="Si ya fue devuelto al consignante">
                    <Input
                      type="date"
                      value={equipment.consignmentReturnDate || ''}
                      onChange={(e) => patch({ consignmentReturnDate: e.target.value })}
                    />
                  </FormField>
                  {providers.length > 0 && (
                    <FormField label="Consignante (texto libre)" hint="Opcional si no está en proveedores">
                      <Input
                        placeholder="Nombre alternativo"
                        value={equipment.consignorName || ''}
                        onChange={(e) => patch({ consignorName: e.target.value })}
                      />
                    </FormField>
                  )}
                  <div className="sm:col-span-2">
                    <FormField label="Condiciones" hint="Fee mensual, mínimo de consumo, responsabilidad de mantenimiento…">
                      <Textarea
                        placeholder="Ej. Fee S/ 200/mes · Devolución si no se alcanza mínimo de reactivos"
                        value={equipment.consignmentTerms || ''}
                        onChange={(e) => patch({ consignmentTerms: e.target.value })}
                        rows={2}
                        className="resize-none"
                      />
                    </FormField>
                  </div>
                </div>
              ) : null}
            </FormSection>

            <FormSection
              icon={Calendar}
              title="4. Valor y depreciación SUNAT"
              description={
                isConsignment || !isAf
                  ? 'Valor referencial; no se incluye en depreciación patrimonial (no AF / consignación)'
                  : 'Clasificación tributaria Perú 2026 → tasa y valor en libros'
              }
            >
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <FormField
                  label="Clasificación SUNAT"
                  hint={depClass ? `${depClass.legalRef} · ${depClass.fixedRate ? 'tasa fija' : 'máximo'} ${depClass.annualPct}%` : undefined}
                >
                  <Select
                    value={depClassId}
                    disabled={isConsignment || !isAf || !canEdit}
                    onValueChange={(v) =>
                      patch({
                        depreciationClassId: v,
                        depreciationManualOverride: false,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar clase" />
                    </SelectTrigger>
                    <SelectContent>
                      {PERU_DEPRECIATION_TABLE.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label} ({c.annualPct}%)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Fecha de compra / puesta en uso">
                  <Input
                    type="date"
                    value={equipment.purchaseDate || ''}
                    onChange={(e) => patch({ purchaseDate: e.target.value })}
                  />
                </FormField>
                <FormField label="Valor de compra (S/)">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={equipment.purchaseValue}
                    onChange={(e) =>
                      patch({ purchaseValue: Number(e.target.value) || 0 })
                    }
                  />
                </FormField>
                <FormField
                  label="Valor actual / libros (S/)"
                  hint={
                    equipment.depreciationManualOverride
                      ? 'Manual: no se recalcula al cambiar fecha o clase'
                      : 'Calculado automáticamente (línea recta SUNAT)'
                  }
                >
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={equipment.currentValue}
                    onChange={(e) =>
                      patch({
                        currentValue: Number(e.target.value) || 0,
                        depreciationManualOverride: true,
                      })
                    }
                  />
                </FormField>
                <FormField label="Vida útil (años)">
                  <Input
                    type="number"
                    min={0}
                    placeholder="10"
                    value={equipment.usefulLifeYears ?? ''}
                    onChange={(e) =>
                      patch({
                        usefulLifeYears: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                        depreciationManualOverride: true,
                      })
                    }
                  />
                </FormField>
                <FormField label="Depreciación anual (%)" hint="Tope SUNAT de la clase">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={equipment.depreciationAnnualPct ?? ''}
                    onChange={(e) =>
                      patch({
                        depreciationAnnualPct: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                        depreciationManualOverride: true,
                      })
                    }
                  />
                </FormField>
                <FormField label="Garantía hasta">
                  <Input
                    type="date"
                    value={equipment.warrantyUntil || ''}
                    onChange={(e) => patch({ warrantyUntil: e.target.value })}
                  />
                </FormField>
              </div>

              {!isConsignment && isAf && (
                <div className="rounded-lg border bg-emerald-500/5 border-emerald-500/25 px-3 py-2.5 text-sm space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      Acumulada teórica:{' '}
                      <span className="font-semibold text-foreground">
                        {formatCurrencyEs(depCalc.accumulatedDepreciation)}
                      </span>
                      {' · '}
                      {depCalc.monthsElapsed} mes(es) · valor teórico{' '}
                      <span className="font-semibold text-foreground">
                        {formatCurrencyEs(depCalc.bookValue)}
                      </span>
                      {depCalc.fullyDepreciated ? ' · totalmente depreciado' : ''}
                    </p>
                    {canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          onChange(applySunatDepreciation(equipment, { force: true }))
                        }
                      >
                        Recalcular SUNAT
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </FormSection>

            <FormSection
              icon={CircleMinus}
              title="5. Baja del activo"
              description="Retiro contable/operativo del equipo (estado inactivo)"
            >
              {isWrittenOff ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-3 space-y-3">
                  <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                    Equipo dado de baja
                    {equipment.writeOffDate ? ` el ${equipment.writeOffDate}` : ''}
                    {equipment.writeOffReason
                      ? ` · ${writeOffReasonLabel(equipment.writeOffReason)}`
                      : ''}
                  </p>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <FormField label="Fecha de baja">
                      <Input
                        type="date"
                        value={equipment.writeOffDate || ''}
                        disabled={!canEdit}
                        onChange={(e) => patch({ writeOffDate: e.target.value })}
                      />
                    </FormField>
                    <FormField label="Motivo">
                      <Select
                        value={equipment.writeOffReason || 'end_of_life'}
                        disabled={!canEdit}
                        onValueChange={(v) => patch({ writeOffReason: v })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {WRITE_OFF_REASON_OPTIONS.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>
                    <FormField label="Registrado por">
                      <Input
                        value={equipment.writeOffByName || ''}
                        disabled={!canEdit}
                        onChange={(e) => patch({ writeOffByName: e.target.value })}
                      />
                    </FormField>
                    <div className="sm:col-span-2">
                      <FormField label="Notas de baja">
                        <Textarea
                          rows={2}
                          className="resize-none"
                          value={equipment.writeOffNotes || ''}
                          disabled={!canEdit}
                          onChange={(e) => patch({ writeOffNotes: e.target.value })}
                        />
                      </FormField>
                    </div>
                  </div>
                  {canEdit && (
                    <Button type="button" variant="outline" size="sm" onClick={reverseWriteOff}>
                      Revertir baja (reactivar)
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border px-4 py-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">¿Dar de baja este equipo?</p>
                    <p className="text-xs text-muted-foreground">
                      Pasa a estado inactivo, valor en libros a S/ 0 y deja constancia de motivo y fecha.
                      No elimina el historial (use Eliminar solo si debe borrarse del sistema).
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={registerWriteOff}
                      disabled={isNew}
                    >
                      <CircleMinus className="h-4 w-4 mr-1" />
                      Dar de baja
                    </Button>
                  )}
                </div>
              )}
              {!isWrittenOff && equipment.status === 'inactive' && (
                <p className="text-xs text-muted-foreground">
                  El estado está en «Inactivo» sin ficha de baja. Use «Dar de baja» para registrar motivo y fecha.
                </p>
              )}
            </FormSection>

            <FormSection
              icon={Wrench}
              title="6. Mantenimiento y notas"
              description="Programación y proveedor de servicio"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Próximo mantenimiento" hint="Al guardar, se crea o actualiza un registro en Mantenimientos.">
                  <Input
                    type="date"
                    value={equipment.nextMaintenanceDate || ''}
                    onChange={(e) => patch({ nextMaintenanceDate: e.target.value })}
                  />
                </FormField>
                {providers.length > 0 && (
                  <FormField label="Proveedor de servicio">
                    <Select
                      value={equipment.providerId || 'none'}
                      onValueChange={(v) => {
                        const p = providers.find((x) => x.id === v);
                        patch({
                          providerId: v === 'none' ? undefined : v,
                          providerName: p?.name,
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Sin proveedor" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin proveedor</SelectItem>
                        {providers.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                )}
              </div>
              <FormField label="Notas internas">
                <Textarea
                  placeholder="Observaciones, accesorios incluidos, restricciones…"
                  value={equipment.notes || ''}
                  onChange={(e) => patch({ notes: e.target.value })}
                  rows={3}
                  className="resize-none"
                />
              </FormField>
            </FormSection>
          </fieldset>

          <aside className="border-t lg:border-t-0 lg:border-l bg-muted/15 px-4 py-5 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Código de inventario
              </p>
              <div className="flex gap-2">
                <Input
                  className="font-mono text-sm bg-background"
                  value={equipment.code}
                  disabled={!canEdit}
                  onChange={(e) =>
                    patch({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={onRegenerateCode}
                  disabled={!canEdit}
                  title="Regenerar código"
                >
                  <Wand2 className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {describeCodePattern(categoryPrefix)}
              </p>
              {isNew && (
                <p className="text-[11px] text-sky-700 dark:text-sky-400">
                  Al cambiar categoría o ubicación se actualiza el código automáticamente.
                </p>
              )}
              {!isNew && canEdit && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Si cambias el código, vuelve a imprimir la etiqueta: la anterior dejará de encontrar este equipo.
                </p>
              )}
            </div>

            <Separator />

            <EquipmentQrPanel
              equipment={equipment}
              visible={equipment.code.trim().length > 0}
              variant="compact"
              isUnsaved={isNew}
              onPrinted={onLabelPrinted}
            />
          </aside>
        </div>

        <DialogFooter className="px-6 py-4 border-t bg-muted/10 gap-2 sm:justify-between">
          <div>
            {onDelete && canEdit && (
              <Button type="button" variant="destructive" onClick={onDelete}>
                Eliminar equipo
              </Button>
            )}
            {!canEdit && (
              <p className="text-xs text-muted-foreground">Solo lectura: tu perfil no tiene permiso para editar inventario.</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {canEdit ? 'Cancelar' : 'Cerrar'}
            </Button>
            {canEdit && (
              <Button onClick={onSave} data-testid="equipment-save">
                {isNew ? 'Registrar equipo' : 'Guardar cambios'}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Box;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-muted p-2 shrink-0">
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h3 className="text-sm font-semibold leading-none">{title}</h3>
          <p className="text-xs text-muted-foreground mt-1">{description}</p>
        </div>
      </div>
      <div className="space-y-4 pl-0 sm:pl-11">{children}</div>
    </section>
  );
}

function FormField({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {children}
      {hint && (
        <p className="text-[10px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

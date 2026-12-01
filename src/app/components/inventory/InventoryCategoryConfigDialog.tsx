import { useEffect, useState } from 'react';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import type { ChartOfAccountEntry } from '../../types';
import type { InventoryCategoryDef, InventoryDataset, InventoryEquipmentKind } from '../../types/inventory';
import {
  CHART_OPERATIVE_LEVEL,
  chartSelectOptionsWithOrphanExpenseClasses,
} from '../../utils/chartOfAccountsHelpers';
import {
  newCategoryDraft,
  normalizeCategoryConfig,
} from '../../utils/inventoryCategoryConfig';
import { describeCodePattern } from '../../utils/inventoryCodeGenerator';
import { PERU_DEPRECIATION_TABLE } from '../../utils/inventoryDepreciationPeru';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Switch } from '../ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';

type InventoryCategoryConfigDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataset: InventoryDataset;
  chartOfAccounts?: ChartOfAccountEntry[];
  onSave: (next: InventoryDataset, successMessage?: string) => Promise<boolean>;
};

function CategoryAccountSelector({
  chartOfAccounts,
  value,
  classPrefix,
  placeholder,
  onChange,
}: {
  chartOfAccounts: ChartOfAccountEntry[];
  value?: string;
  classPrefix: '33' | '39' | '68';
  placeholder: string;
  onChange: (next?: string) => void;
}) {
  if (chartOfAccounts.length === 0) {
    return (
      <Input
        value={value || ''}
        placeholder={placeholder}
        className="font-mono text-xs w-[130px]"
        onChange={(e) => onChange(e.target.value.trim() || undefined)}
      />
    );
  }
  const options = chartSelectOptionsWithOrphanExpenseClasses(chartOfAccounts, value, {
    useLevel: CHART_OPERATIVE_LEVEL,
    classPrefixes: [classPrefix],
  });
  return (
    <Select
      value={value || '__none__'}
      onValueChange={(v) => onChange(v === '__none__' ? undefined : v)}
    >
      <SelectTrigger className="w-[175px] text-xs">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__none__">— Sin asignar —</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function InventoryCategoryConfigDialog({
  open,
  onOpenChange,
  dataset,
  chartOfAccounts = [],
  onSave,
}: InventoryCategoryConfigDialogProps) {
  const [rows, setRows] = useState<InventoryCategoryDef[]>(() =>
    normalizeCategoryConfig(dataset.categoryConfig)
  );
  const [saving, setSaving] = useState(false);

  // Sincronizar al abrir el modal (tras hidratación F5 o guardado previo),
  // sin pisar lo que el usuario edita si llega un refresco en segundo plano.
  useEffect(() => {
    if (open) {
      setRows(normalizeCategoryConfig(dataset.categoryConfig));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const addRow = () => {
    setRows((prev) => [...prev, newCategoryDraft('medical')]);
  };

  const updateRow = (id: string, patch: Partial<InventoryCategoryDef>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    const inUse = dataset.equipment.some((e) => e.category === id);
    if (inUse) {
      toast.error('Hay equipos con esta categoría. Reasígnalos antes de eliminar.');
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSave = async () => {
    const clean = rows
      .map((r, i) => {
        const label = r.label.trim();
        if (!label) return null;
        const id = (r.id || label).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        const codePrefix =
          (r.codePrefix || label.slice(0, 3))
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 6) || 'EQP';
        return {
          ...r,
          id,
          label,
          codePrefix,
          sortOrder: i,
          fixedAssetAccount: r.fixedAssetAccount?.trim() || undefined,
          accumulatedDepreciationAccount: r.accumulatedDepreciationAccount?.trim() || undefined,
          depreciationExpenseAccount: r.depreciationExpenseAccount?.trim() || undefined,
        };
      })
      .filter(Boolean) as InventoryCategoryDef[];

    if (clean.length === 0) {
      toast.error('Debe existir al menos una categoría.');
      return;
    }

    const ids = new Set(clean.map((c) => c.id));
    if (ids.size !== clean.length) {
      toast.error('Hay categorías con el mismo identificador.');
      return;
    }

    const prefixes = clean.map((c) => c.codePrefix);
    if (new Set(prefixes).size !== prefixes.length) {
      toast.warning('Algunos prefijos se repiten; los códigos podrían colisionar entre categorías.');
    }

    const next: InventoryDataset = {
      ...dataset,
      categoryConfig: clean,
    };
    setSaving(true);
    try {
      const ok = await onSave(next, 'Categorías guardadas en la nube.');
      if (ok) onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (saving) return;
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings2 className="h-5 w-5" />
            Configuración de categorías
          </DialogTitle>
          <DialogDescription>
            Prefijos de código, clasificación SUNAT y cuentas contables PCGE Nivel {CHART_OPERATIVE_LEVEL}{' '}
            (33 Activo Fijo, 39 Depreciación Acumulada, 68 Gasto por Depreciación). Ejemplo:{' '}
            {describeCodePattern('IMG')}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Prefijo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Clase SUNAT</TableHead>
              <TableHead>Cuenta AF (33)</TableHead>
              <TableHead>Dep. Acum. (39)</TableHead>
              <TableHead>Gasto Dep. (68)</TableHead>
              <TableHead>Activa</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <Input
                    value={row.label}
                    placeholder="Ej. Consultorio"
                    className="min-w-[120px]"
                    onChange={(e) => updateRow(row.id, { label: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={row.codePrefix}
                    placeholder="CONS"
                    className="font-mono uppercase w-[80px]"
                    maxLength={6}
                    onChange={(e) =>
                      updateRow(row.id, {
                        codePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      })
                    }
                  />
                </TableCell>
                <TableCell>
                  <Select
                    value={row.kind}
                    onValueChange={(v) =>
                      updateRow(row.id, { kind: v as InventoryEquipmentKind })
                    }
                  >
                    <SelectTrigger className="w-[105px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="medical">Médico</SelectItem>
                      <SelectItem value="operational">Operativo</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    value={row.depreciationClassId || 'maq_equipo'}
                    onValueChange={(v) => updateRow(row.id, { depreciationClassId: v })}
                  >
                    <SelectTrigger className="w-[155px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PERU_DEPRECIATION_TABLE.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.annualPct}% · {c.label.slice(0, 28)}
                          {c.label.length > 28 ? '…' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <CategoryAccountSelector
                    chartOfAccounts={chartOfAccounts}
                    value={row.fixedAssetAccount}
                    classPrefix="33"
                    placeholder="Cuenta 33 (N5)"
                    onChange={(v) => updateRow(row.id, { fixedAssetAccount: v })}
                  />
                </TableCell>
                <TableCell>
                  <CategoryAccountSelector
                    chartOfAccounts={chartOfAccounts}
                    value={row.accumulatedDepreciationAccount}
                    classPrefix="39"
                    placeholder="Cuenta 39 (N5)"
                    onChange={(v) => updateRow(row.id, { accumulatedDepreciationAccount: v })}
                  />
                </TableCell>
                <TableCell>
                  <CategoryAccountSelector
                    chartOfAccounts={chartOfAccounts}
                    value={row.depreciationExpenseAccount}
                    classPrefix="68"
                    placeholder="Cuenta 68 (N5)"
                    onChange={(v) => updateRow(row.id, { depreciationExpenseAccount: v })}
                  />
                </TableCell>
                <TableCell>
                  <Switch
                    checked={row.active}
                    onCheckedChange={(v) => updateRow(row.id, { active: v })}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeRow(row.id)}
                    aria-label="Eliminar categoría"
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus className="h-4 w-4 mr-1" />
          Agregar categoría
        </Button>

        <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">Guía primer inventario</p>
          <p>1. Configura prefijos por tipo de equipo (IMG, ANE, CONS…).</p>
          <p>2. Al registrar, indica sede, piso y consultorio.</p>
          <p>3. Usa «Generar código» — el sistema asigna el siguiente número disponible.</p>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Guardando…' : 'Guardar categorías'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

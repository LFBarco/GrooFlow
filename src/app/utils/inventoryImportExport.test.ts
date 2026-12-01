import { describe, expect, it } from 'vitest';
import type { InventoryCategoryDef, InventoryDataset } from '../types/inventory';
import { applyInventoryImport, parseInventoryRows } from './inventoryImportExport';

const CATEGORIES: InventoryCategoryDef[] = [
  { id: 'ti', label: 'TI / Cómputo', codePrefix: 'TI', kind: 'operational', active: true, sortOrder: 1 },
  { id: 'imagen', label: 'Imagenología', codePrefix: 'IMG', kind: 'medical', active: true, sortOrder: 2 },
];

const BASE_DATASET: InventoryDataset = {
  equipment: [
    {
      id: 'eq_1',
      code: 'TI-CEN-P3-001',
      name: 'Laptop Original',
      brand: 'Lenovo',
      model: 'ThinkPad',
      serialNumber: 'SN-OLD',
      kind: 'operational',
      category: 'ti',
      status: 'active',
      sede: 'Central',
      floor: '3',
      purchaseValue: 3500,
      currentValue: 3000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  maintenance: [],
};

describe('inventoryImportExport', () => {
  it('crea equipos nuevos (con y sin código) y actualiza existentes preservando datos vacíos', () => {
    const parsed = parseInventoryRows(
      [
        {
          'Código': 'ti-cen-p3-001',
          'Nombre *': 'Laptop Renovada',
          'Sala / Área': 'Contabilidad',
          'Valor Actual': 2800,
        },
        {
          'Código': '',
          'Nombre *': 'Ecógrafo Portátil',
          'Categoría': 'Imagenología',
          'Sede *': 'Miraflores',
          'Valor Compra': 18500,
          'Fecha Compra': '15/03/2026',
        },
        {
          'Código': '',
          'Nombre *': '',
          'Sede *': 'Central',
        },
      ],
      {
        dataset: BASE_DATASET,
        categories: CATEGORIES,
        sedeOptions: ['Central', 'Miraflores'],
        defaultSede: 'Central',
        currentUserName: 'Luis',
      }
    );

    expect(parsed.updateCount).toBe(1);
    expect(parsed.createCount).toBe(1);
    expect(parsed.errorCount).toBe(1);

    const { nextDataset, createdCount, updatedCount } = applyInventoryImport(BASE_DATASET, parsed.rows);
    expect(createdCount).toBe(1);
    expect(updatedCount).toBe(1);
    expect(nextDataset.equipment).toHaveLength(2);

    const updated = nextDataset.equipment.find((e) => e.id === 'eq_1')!;
    expect(updated.name).toBe('Laptop Renovada');
    expect(updated.room).toBe('Contabilidad');
    expect(updated.currentValue).toBe(2800);
    // Preserva campos que vinieron vacíos en el Excel
    expect(updated.brand).toBe('Lenovo');
    expect(updated.serialNumber).toBe('SN-OLD');
    expect(updated.purchaseValue).toBe(3500);

    const created = nextDataset.equipment.find((e) => e.id !== 'eq_1')!;
    expect(created.code).toMatch(/^IMG-/);
    expect(created.name).toBe('Ecógrafo Portátil');
    expect(created.purchaseDate).toBe('2026-03-15');
    expect(created.purchaseValue).toBe(18500);
    expect(created.currentValue).toBe(18500);
    expect(created.createdByName).toBe('Luis');
  });
});

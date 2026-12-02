import { loadXlsx, type XlsxModule } from './loadXlsx';
import type {
  InventoryAccountingOrigin,
  InventoryCategoryDef,
  InventoryDataset,
  InventoryEquipment,
  InventoryEquipmentKind,
  InventoryEquipmentStatus,
} from '../types/inventory';
import { generateEquipmentCode } from './inventoryCodeGenerator';
import { applyEquipmentMaintenanceSync } from './inventoryData';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

export const INVENTORY_IMPORT_HEADERS = [
  'Código',
  'Nombre *',
  'Categoría',
  'Tipo',
  'Estado',
  'Sede *',
  'Piso',
  'Sala / Área',
  'Detalle Ubicación',
  'Marca',
  'Modelo',
  'N° Serie',
  'Fecha Compra',
  'Valor Compra',
  'Valor Actual',
  'Vida Útil (años)',
  'Factura',
  'Fecha Factura',
  'Cód. AF Externo',
  'Cód. AF Interno',
  'Origen Contable',
  'Proveedor',
  'Próx. Mantenimiento',
  'Garantía Hasta',
  'En Consignación',
  'Consignante',
  'Notas',
] as const;

export type InventoryImportAction = 'create' | 'update' | 'error';

export interface InventoryImportPreviewRow {
  rowNumber: number;
  action: InventoryImportAction;
  code: string;
  name: string;
  categoryLabel: string;
  sede: string;
  status: InventoryEquipmentStatus;
  purchaseValue?: number;
  error?: string;
  /** Datos resueltos listos para aplicar si action !== 'error'. */
  equipment?: InventoryEquipment;
}

export interface InventoryImportParseResult {
  rows: InventoryImportPreviewRow[];
  createCount: number;
  updateCount: number;
  errorCount: number;
}

function normKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function parseNumberCell(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const cleaned = String(v)
    .replace(/[sS]\/|US\$|\$/g, '')
    .replace(/\s+/g, '')
    .replace(/,/g, '');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function parseDateCell(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) {
    // Serial de fecha Excel (base 1899-12-30)
    const utcDays = Math.floor(v - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const s = String(v).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }
  return undefined;
}

function parseBoolCell(v: unknown): boolean | undefined {
  const s = normKey(cellStr(v));
  if (!s) return undefined;
  if (['si', 'yes', 'true', '1', 'x'].includes(s)) return true;
  if (['no', 'false', '0'].includes(s)) return false;
  return undefined;
}

function resolveStatus(raw: string): InventoryEquipmentStatus | undefined {
  const s = normKey(raw);
  if (!s) return undefined;
  if (['activo', 'active', 'operativo'].includes(s)) return 'active';
  if (['mantenimiento', 'maintenance', 'en mantenimiento'].includes(s)) return 'maintenance';
  if (['critico', 'critical', 'falla', 'averiado'].includes(s)) return 'critical';
  if (['inactivo', 'inactive', 'baja', 'de baja'].includes(s)) return 'inactive';
  return undefined;
}

function resolveKind(raw: string): InventoryEquipmentKind | undefined {
  const s = normKey(raw);
  if (!s) return undefined;
  if (['medico', 'medical', 'clinico'].includes(s)) return 'medical';
  if (['operativo', 'operational', 'oficina', 'ti', 'soporte'].includes(s)) return 'operational';
  return undefined;
}

function resolveAccountingOriginCell(raw: string): InventoryAccountingOrigin | undefined {
  const s = normKey(raw);
  if (!s) return undefined;
  if (s.includes('externo') || s === 'external internal' || s === 'external_internal') return 'external_internal';
  if (s.includes('solo interno') || s === 'internal only' || s === 'internal_only') return 'internal_only';
  if (s.includes('fisico') || s === 'physical only' || s === 'physical_only') return 'physical_only';
  if (s.includes('pendiente') || s === 'pending accounting' || s === 'pending_accounting') return 'pending_accounting';
  return undefined;
}

function resolveCategory(
  raw: string,
  categories: InventoryCategoryDef[],
  fallbackId: string
): InventoryCategoryDef | undefined {
  const s = normKey(raw);
  if (!s) return categories.find((c) => c.id === fallbackId) ?? categories[0];
  return (
    categories.find((c) => normKey(c.id) === s) ??
    categories.find((c) => normKey(c.label) === s) ??
    categories.find((c) => normKey(c.codePrefix) === s) ??
    categories.find((c) => normKey(c.label).includes(s)) ??
    categories.find((c) => c.id === fallbackId) ??
    categories[0]
  );
}

function resolveSede(raw: string, sedes: string[], defaultSede: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return defaultSede;
  const s = normKey(trimmed);
  const exact = sedes.find((opt) => normKey(opt) === s);
  return exact ?? trimmed;
}

function newEquipmentId(): string {
  return `eq_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

/** Mapea encabezados flexibles del Excel a claves internas. */
function buildHeaderMap(rawRow: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawRow)) {
    out[normKey(k)] = v;
  }
  return out;
}

function pick(map: Record<string, unknown>, aliases: string[]): unknown {
  for (const a of aliases) {
    if (a in map && map[a] !== '' && map[a] !== null && map[a] !== undefined) {
      return map[a];
    }
  }
  return undefined;
}

export function parseInventoryRows(
  rawRows: Array<Record<string, unknown>>,
  params: {
    dataset: InventoryDataset;
    categories: InventoryCategoryDef[];
    sedeOptions: string[];
    defaultSede: string;
    currentUserName?: string;
  }
): InventoryImportParseResult {
  const { dataset, categories, sedeOptions, defaultSede, currentUserName } = params;
  const fallbackCatId = categories[0]?.id ?? 'otros';
  const existingByCode = new Map<string, InventoryEquipment>();
  for (const eq of dataset.equipment) {
    existingByCode.set(eq.code.trim().toUpperCase(), eq);
  }

  const seenCodesInFile = new Set<string>();
  const workingEquipment: InventoryEquipment[] = [...dataset.equipment];
  const nowIso = new Date().toISOString();
  const rows: InventoryImportPreviewRow[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // fila 1 = encabezado
    const m = buildHeaderMap(raw);

    const codeRaw = cellStr(pick(m, ['codigo', 'code', 'cod', 'codigo equipo']));
    const nameRaw = cellStr(pick(m, ['nombre', 'name', 'equipo', 'descripcion', 'nombre equipo']));
    const catRaw = cellStr(pick(m, ['categoria', 'category', 'cat']));
    const kindRaw = cellStr(pick(m, ['tipo', 'kind']));
    const statusRaw = cellStr(pick(m, ['estado', 'status']));
    const sedeRaw = cellStr(pick(m, ['sede', 'ubicacion', 'sucursal', 'local']));
    const floorRaw = cellStr(pick(m, ['piso', 'floor']));
    const roomRaw = cellStr(pick(m, ['sala area', 'sala', 'area', 'consultorio', 'room']));
    const locationDetailRaw = cellStr(pick(m, ['detalle ubicacion', 'ubicacion detalle', 'detalle']));
    const brandRaw = cellStr(pick(m, ['marca', 'brand']));
    const modelRaw = cellStr(pick(m, ['modelo', 'model']));
    const serialRaw = cellStr(pick(m, ['n serie', 'nro serie', 'numero serie', 'serie', 'serial', 'serial number']));
    const purchaseDateRaw = parseDateCell(pick(m, ['fecha compra', 'fecha de compra', 'purchase date']));
    const purchaseValueRaw = parseNumberCell(pick(m, ['valor compra', 'costo', 'precio compra', 'purchase value']));
    const currentValueRaw = parseNumberCell(pick(m, ['valor actual', 'valor neto', 'current value']));
    const usefulLifeRaw = parseNumberCell(pick(m, ['vida util anos', 'vida util', 'useful life']));
    const invoiceNumberRaw = cellStr(pick(m, ['factura', 'nro factura', 'numero factura', 'invoice']));
    const invoiceDateRaw = parseDateCell(pick(m, ['fecha factura', 'invoice date']));
    const externalAfRaw = cellStr(pick(m, ['cod af externo', 'af externo', 'codigo af externo']));
    const internalAfRaw = cellStr(pick(m, ['cod af interno', 'af interno', 'codigo af interno']));
    const accountingOriginRaw = resolveAccountingOriginCell(
      cellStr(pick(m, ['origen contable', 'accounting origin']))
    );
    const providerNameRaw = cellStr(pick(m, ['proveedor', 'provider']));
    const nextMaintRaw = parseDateCell(pick(m, ['prox mantenimiento', 'proximo mantenimiento', 'next maintenance']));
    const warrantyRaw = parseDateCell(pick(m, ['garantia hasta', 'garantia', 'warranty']));
    const isConsignmentRaw = parseBoolCell(pick(m, ['en consignacion', 'consignacion']));
    const consignorNameRaw = cellStr(pick(m, ['consignante', 'consignor']));
    const notesRaw = cellStr(pick(m, ['notas', 'observaciones', 'notes']));

    // Ignorar filas totalmente vacías
    if (!codeRaw && !nameRaw && !sedeRaw && !serialRaw && !brandRaw) {
      return;
    }

    const existing = codeRaw ? existingByCode.get(codeRaw.toUpperCase()) : undefined;

    if (existing) {
      const codeKey = existing.code.trim().toUpperCase();
      if (seenCodesInFile.has(codeKey)) {
        rows.push({
          rowNumber,
          action: 'error',
          code: existing.code,
          name: nameRaw || existing.name,
          categoryLabel: catRaw || existing.category,
          sede: sedeRaw || existing.sede,
          status: existing.status,
          error: `Código duplicado dentro del archivo (${existing.code}).`,
        });
        return;
      }
      seenCodesInFile.add(codeKey);

      const catDef = catRaw ? resolveCategory(catRaw, categories, existing.category) : undefined;
      const nextStatus = resolveStatus(statusRaw) ?? existing.status;
      const nextKind = resolveKind(kindRaw) ?? catDef?.kind ?? existing.kind;
      const nextSede = sedeRaw ? resolveSede(sedeRaw, sedeOptions, existing.sede) : existing.sede;

      const updated: InventoryEquipment = {
        ...existing,
        name: nameRaw || existing.name,
        category: catDef ? catDef.id : existing.category,
        kind: nextKind,
        status: nextStatus,
        sede: nextSede,
        floor: floorRaw || existing.floor,
        room: roomRaw || existing.room,
        locationDetail: locationDetailRaw || existing.locationDetail,
        brand: brandRaw || existing.brand,
        model: modelRaw || existing.model,
        serialNumber: serialRaw || existing.serialNumber,
        purchaseDate: purchaseDateRaw ?? existing.purchaseDate,
        purchaseValue: purchaseValueRaw ?? existing.purchaseValue,
        currentValue: currentValueRaw ?? existing.currentValue,
        usefulLifeYears: usefulLifeRaw ?? existing.usefulLifeYears,
        invoiceNumber: invoiceNumberRaw || existing.invoiceNumber,
        invoiceDate: invoiceDateRaw ?? existing.invoiceDate,
        externalAfCode: externalAfRaw || existing.externalAfCode,
        internalAfCode: internalAfRaw || existing.internalAfCode,
        accountingOrigin: accountingOriginRaw ?? existing.accountingOrigin,
        providerName: providerNameRaw || existing.providerName,
        nextMaintenanceDate: nextMaintRaw ?? existing.nextMaintenanceDate,
        warrantyUntil: warrantyRaw ?? existing.warrantyUntil,
        isConsignment: isConsignmentRaw ?? existing.isConsignment,
        consignorName: consignorNameRaw || existing.consignorName,
        notes: notesRaw || existing.notes,
        updatedAt: nowIso,
      };

      const catLabel =
        categories.find((c) => c.id === updated.category)?.label ?? updated.category;
      rows.push({
        rowNumber,
        action: 'update',
        code: updated.code,
        name: updated.name,
        categoryLabel: catLabel,
        sede: updated.sede,
        status: updated.status,
        purchaseValue: updated.purchaseValue,
        equipment: updated,
      });
      return;
    }

    // Creación de nuevo equipo
    if (!nameRaw) {
      rows.push({
        rowNumber,
        action: 'error',
        code: codeRaw || '(auto)',
        name: '',
        categoryLabel: catRaw || '—',
        sede: sedeRaw || defaultSede,
        status: 'active',
        error: 'Falta el Nombre del equipo (obligatorio para crear).',
      });
      return;
    }

    const catDef = resolveCategory(catRaw, categories, fallbackCatId);
    const categoryId = catDef?.id ?? fallbackCatId;
    const sede = resolveSede(sedeRaw, sedeOptions, defaultSede);
    const kind = resolveKind(kindRaw) ?? catDef?.kind ?? 'medical';
    const status = resolveStatus(statusRaw) ?? 'active';

    const generatedCode =
      codeRaw ||
      generateEquipmentCode({
        categoryPrefix: catDef?.codePrefix || 'EQ',
        sede,
        floor: floorRaw || undefined,
        room: roomRaw || undefined,
        existingEquipment: workingEquipment,
      });

    const codeKey = generatedCode.trim().toUpperCase();
    if (seenCodesInFile.has(codeKey)) {
      rows.push({
        rowNumber,
        action: 'error',
        code: generatedCode,
        name: nameRaw,
        categoryLabel: catDef?.label ?? categoryId,
        sede,
        status,
        error: `Código duplicado dentro del archivo (${generatedCode}).`,
      });
      return;
    }
    seenCodesInFile.add(codeKey);

    const purchaseValue = purchaseValueRaw ?? 0;
    const currentValue = currentValueRaw ?? purchaseValue;

    const created: InventoryEquipment = {
      id: newEquipmentId(),
      code: generatedCode,
      name: nameRaw,
      brand: brandRaw || undefined,
      model: modelRaw || undefined,
      serialNumber: serialRaw || undefined,
      kind,
      category: categoryId,
      status,
      sede,
      floor: floorRaw || undefined,
      room: roomRaw || undefined,
      locationDetail: locationDetailRaw || undefined,
      purchaseDate: purchaseDateRaw,
      purchaseValue,
      currentValue,
      usefulLifeYears: usefulLifeRaw,
      invoiceNumber: invoiceNumberRaw || undefined,
      invoiceDate: invoiceDateRaw,
      externalAfCode: externalAfRaw || undefined,
      internalAfCode: internalAfRaw || undefined,
      accountingOrigin: accountingOriginRaw ?? (invoiceNumberRaw ? 'external_internal' : 'pending_accounting'),
      providerName: providerNameRaw || undefined,
      nextMaintenanceDate: nextMaintRaw,
      warrantyUntil: warrantyRaw,
      isConsignment: isConsignmentRaw ?? false,
      consignorName: consignorNameRaw || undefined,
      notes: notesRaw || undefined,
      createdByName: currentUserName?.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    workingEquipment.push(created);

    rows.push({
      rowNumber,
      action: 'create',
      code: created.code,
      name: created.name,
      categoryLabel: catDef?.label ?? categoryId,
      sede: created.sede,
      status: created.status,
      purchaseValue: created.purchaseValue,
      equipment: created,
    });
  });

  return {
    rows,
    createCount: rows.filter((r) => r.action === 'create').length,
    updateCount: rows.filter((r) => r.action === 'update').length,
    errorCount: rows.filter((r) => r.action === 'error').length,
  };
}

export async function parseInventoryImportFile(
  file: File,
  params: {
    dataset: InventoryDataset;
    categories: InventoryCategoryDef[];
    sedeOptions: string[];
    defaultSede: string;
    currentUserName?: string;
  }
): Promise<InventoryImportParseResult> {
  XLSX = await loadXlsx();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => normKey(n) === 'equipos') ?? wb.SheetNames[0];
  if (!sheetName) {
    return { rows: [], createCount: 0, updateCount: 0, errorCount: 0 };
  }
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });
  return parseInventoryRows(rawRows, params);
}

export function applyInventoryImport(
  dataset: InventoryDataset,
  previewRows: InventoryImportPreviewRow[]
): { nextDataset: InventoryDataset; createdCount: number; updatedCount: number } {
  const updatesById = new Map<string, InventoryEquipment>();
  const creations: InventoryEquipment[] = [];

  for (const r of previewRows) {
    if (!r.equipment) continue;
    if (r.action === 'update') {
      updatesById.set(r.equipment.id, r.equipment);
    } else if (r.action === 'create') {
      creations.push(r.equipment);
    }
  }

  let nextDataset: InventoryDataset = {
    ...dataset,
    equipment: [
      ...dataset.equipment.map((eq) => updatesById.get(eq.id) ?? eq),
      ...creations,
    ],
  };

  for (const eq of [...updatesById.values(), ...creations]) {
    nextDataset = applyEquipmentMaintenanceSync(nextDataset, eq);
  }

  return {
    nextDataset,
    createdCount: creations.length,
    updatedCount: updatesById.size,
  };
}

export async function downloadInventoryImportTemplate(
  categories: InventoryCategoryDef[],
  sedes: string[]
): Promise<void> {
  XLSX = await loadXlsx();
  const sampleSede = sedes[0] || 'Central';
  const sampleCat = categories[0]?.label || 'TI / Cómputo';
  const sampleCat2 = categories[1]?.label || sampleCat;

  const exampleRows: Array<Record<string, string | number>> = [
    {
      'Código': '',
      'Nombre *': 'Laptop Lenovo ThinkPad E14',
      'Categoría': sampleCat,
      'Tipo': 'Operativo',
      'Estado': 'Activo',
      'Sede *': sampleSede,
      'Piso': '3',
      'Sala / Área': 'Administración',
      'Detalle Ubicación': 'Escritorio contabilidad',
      'Marca': 'Lenovo',
      'Modelo': 'ThinkPad E14',
      'N° Serie': 'SN-LEN-2026-001',
      'Fecha Compra': '2026-01-15',
      'Valor Compra': 3850,
      'Valor Actual': 3850,
      'Vida Útil (años)': 4,
      'Factura': 'F001-00452',
      'Fecha Factura': '2026-01-15',
      'Cód. AF Externo': '',
      'Cód. AF Interno': '',
      'Origen Contable': 'Externo e interno',
      'Proveedor': 'Tech Solutions SAC',
      'Próx. Mantenimiento': '2026-07-15',
      'Garantía Hasta': '2028-01-15',
      'En Consignación': 'NO',
      'Consignante': '',
      'Notas': 'Ejemplo de alta nueva (dejar Código vacío para autogenerar)',
    },
    {
      'Código': 'TI-CEN-P3-001',
      'Nombre *': 'Laptop Actualizada',
      'Categoría': sampleCat2,
      'Tipo': 'Operativo',
      'Estado': 'Activo',
      'Sede *': sampleSede,
      'Piso': '3',
      'Sala / Área': 'Gerencia',
      'Detalle Ubicación': '',
      'Marca': 'HP',
      'Modelo': 'ProBook 450',
      'N° Serie': '',
      'Fecha Compra': '',
      'Valor Compra': '',
      'Valor Actual': '',
      'Vida Útil (años)': '',
      'Factura': '',
      'Fecha Factura': '',
      'Cód. AF Externo': '',
      'Cód. AF Interno': '',
      'Origen Contable': '',
      'Proveedor': '',
      'Próx. Mantenimiento': '',
      'Garantía Hasta': '',
      'En Consignación': '',
      'Consignante': '',
      'Notas': 'Ejemplo de actualización: si el Código ya existe, solo actualiza las celdas llenas',
    },
  ];

  const wsEquipos = XLSX.utils.json_to_sheet(exampleRows, {
    header: [...INVENTORY_IMPORT_HEADERS],
  });
  wsEquipos['!cols'] = INVENTORY_IMPORT_HEADERS.map((h) => ({
    wch: Math.max(14, h.length + 4),
  }));

  const instructionsRows: Array<Record<string, string>> = [
    { Campo: 'CÓMO CREAR EQUIPOS NUEVOS', Detalle: 'Deja la columna "Código" vacía (el sistema autogenera el código) o coloca un código que aún no exista. "Nombre *" y "Sede *" son obligatorios.' },
    { Campo: 'CÓMO ACTUALIZAR EQUIPOS EXISTENTES', Detalle: 'Coloca el "Código" exacto del equipo ya registrado. Solo se actualizarán las columnas que tengan valor; las celdas vacías conservan el dato actual.' },
    { Campo: 'Estados válidos', Detalle: 'Activo | Mantenimiento | Crítico | Inactivo' },
    { Campo: 'Tipos válidos', Detalle: 'Médico | Operativo' },
    { Campo: 'Formato de fechas', Detalle: 'YYYY-MM-DD (ej. 2026-03-15) o DD/MM/YYYY' },
    { Campo: 'Origen Contable', Detalle: 'Externo e interno | Solo interno | Solo físico | Pendiente' },
    { Campo: 'Categorías activas en el sistema', Detalle: categories.map((c) => `${c.label} (${c.codePrefix})`).join(' · ') || '—' },
    { Campo: 'Sedes disponibles', Detalle: sedes.join(' · ') || sampleSede },
  ];
  const wsHelp = XLSX.utils.json_to_sheet(instructionsRows);
  wsHelp['!cols'] = [{ wch: 34 }, { wch: 95 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsEquipos, 'Equipos');
  XLSX.utils.book_append_sheet(wb, wsHelp, 'Instrucciones');
  XLSX.writeFile(wb, 'plantilla_inventario_equipos.xlsx');
}

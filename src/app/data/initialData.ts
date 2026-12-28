import {
  SystemSettings,
  type PettyCashPrintFormCounters,
  type PettyCashRenditionPrintSettings,
  type SmartCashFlowSettings,
  type VeterinariIntegrationSettings,
} from '../types';
import {
  DEFAULT_BUK_PE_BASE_URL,
  defaultBukPeSettings,
  mergeBukPeSettings,
  sanitizeBukPeBaseUrl,
} from '../utils/bukPeApi';
import {
  DEFAULT_PROVIDER_AREAS,
  DEFAULT_PROVIDER_CATEGORIES,
} from '../utils/providerCatalog';
import { mergeBankAccounts } from '../utils/bankAccounts';
import { mergeAsistenciaSettings } from '../utils/asistenciaData';
import { defaultProductCatalog, mergeProductCatalog } from '../utils/productCatalog';

/** Valores por defecto de la plantilla de rendición (merge con `settings.pettyCash.renditionPrint`). */
export const defaultPettyCashRenditionPrint: PettyCashRenditionPrintSettings = {
  documentTitle: 'Rendición de caja chica',
  subtitle: 'Resumen para solicitud de reembolso y cuadre de caja',
  showSedeColumn: true,
  showRequesterColumn: true,
  showAreaColumn: true,
  showCategoryBreakdown: true,
  showSignaturesBlock: true,
  footerLegal:
    'Declaro bajo juramento que los gastos consignados corresponden al uso exclusivo de la operación de la empresa.',
};

export function mergePettyCashRenditionPrint(
  partial?: PettyCashRenditionPrintSettings | null
): PettyCashRenditionPrintSettings {
  return { ...defaultPettyCashRenditionPrint, ...(partial || {}) };
}

/** Valores por defecto de correlativos imprimibles (recibo/planilla). Merge con KV. */
export const defaultPettyCashPrintCounters: PettyCashPrintFormCounters = {
  simpleReceiptSerie: 'RCC',
  simpleReceiptNext: 1,
  mobilitySerie: 'MOV',
  mobilityNext: 1,
};

export function mergePettyCashPrintCounters(
  partial?: Partial<PettyCashPrintFormCounters> | null
): PettyCashPrintFormCounters {
  return { ...defaultPettyCashPrintCounters, ...(partial || {}) };
}

export type TransactionType = 'income' | 'expense';
export type Flexibility = 'fixed' | 'flexible';

export interface ConceptDefinition {
  id: string;
  name: string;
  flexibility: Flexibility;
  defaultDay?: number; // 1-31
  estimatedAmount?: number; // Opcional, para pre-llenar
}

export interface SubcategoryDefinition {
  id: string;
  name: string;
  concepts: ConceptDefinition[];
}

export interface CategoryDefinition {
  type: TransactionType;
  /** @deprecated Use subcategories. If present, treated as one subcategory "General". */
  concepts?: ConceptDefinition[];
  /** Subcategories (e.g. Agua, Luz). Each has its own concepts. */
  subcategories?: SubcategoryDefinition[];
}

export type ConfigStructure = Record<string, CategoryDefinition>;

function countCategoryConcepts(catDef: CategoryDefinition, categoryName?: string): number {
  return getSubcategories(catDef, categoryName).reduce((total, sub) => total + sub.concepts.length, 0);
}

/** Returns subcategories for a category. Legacy `concepts` se muestran aunque exista `subcategories` vacía. */
export function getSubcategories(catDef: CategoryDefinition, categoryName?: string): SubcategoryDefinition[] {
  const legacyConcepts = catDef.concepts ?? [];
  const subs = catDef.subcategories ?? [];

  if (subs.length > 0) {
    const conceptsInSubs = subs.reduce((total, sub) => total + (sub.concepts?.length ?? 0), 0);
    if (conceptsInSubs === 0 && legacyConcepts.length > 0) {
      return [{
        id: 'general',
        name: categoryName ?? 'General',
        concepts: legacyConcepts,
      }];
    }
    return subs;
  }

  return [{
    id: 'general',
    name: categoryName ?? 'General',
    concepts: legacyConcepts,
  }];
}

/** Fusiona config remota con defaults: restaura conceptos por defecto si la categoría quedó vacía en KV. */
export function mergeConfigStructure(
  remote: ConfigStructure | null | undefined,
  defaults: ConfigStructure = initialStructure,
): ConfigStructure {
  if (!remote || typeof remote !== 'object') {
    return { ...defaults };
  }

  const merged: ConfigStructure = { ...defaults, ...remote };

  for (const [name, defaultDef] of Object.entries(defaults)) {
    const remoteDef = remote[name];
    if (!remoteDef) {
      merged[name] = defaultDef;
      continue;
    }

    const remoteConceptCount = countCategoryConcepts(remoteDef, name);
    const defaultConceptCount = countCategoryConcepts(defaultDef, name);
    if (remoteConceptCount === 0 && defaultConceptCount > 0) {
      merged[name] = {
        ...remoteDef,
        type: remoteDef.type ?? defaultDef.type,
        ...(defaultDef.subcategories?.length
          ? { subcategories: defaultDef.subcategories, concepts: undefined }
          : { concepts: defaultDef.concepts, subcategories: undefined }),
      };
      continue;
    }

    merged[name] = {
      ...defaultDef,
      ...remoteDef,
      type: remoteDef.type ?? defaultDef.type,
    };
  }

  for (const [name, remoteDef] of Object.entries(remote)) {
    if (!(name in defaults)) {
      merged[name] = remoteDef;
    }
  }

  return merged;
}

/** Flatten: all concepts for a category (from all subcategories). */
export function getConceptsFlat(catDef: CategoryDefinition): ConceptDefinition[] {
  const subs = getSubcategories(catDef);
  return subs.flatMap(s => s.concepts);
}

// Helper to create concepts with stable IDs (derived from name, or custom id for uniqueness across subcategories)
const c = (name: string, flex: Flexibility = 'flexible', day?: number, customId?: string): ConceptDefinition => ({
  id: customId ?? name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').slice(0, 32),
  name,
  flexibility: flex,
  defaultDay: day
});

export function subcategoryId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').slice(0, 32);
}

export const initialStructure: ConfigStructure = {
  'Ingresos': {
    type: 'income',
    concepts: [
      c('Banco BCP', 'flexible'),
      c('POS', 'flexible'),
      c('Yape/Plin', 'flexible'),
      c('Transferencia', 'flexible'),
      c('Efectivo', 'flexible')
    ]
  },
  'Servicios Básicos': {
    type: 'expense',
    subcategories: [
      { id: 'agua', name: 'Agua', concepts: [ c('Benavides', 'fixed', 10, 'agua-benavides'), c('Miraflores', 'fixed', 10, 'agua-miraflores'), c('San Borja', 'fixed', 10, 'agua-san-borja') ] },
      { id: 'alquiler', name: 'Alquiler', concepts: [ c('Chavez', 'fixed', 5), c('San Borja', 'fixed', 5, 'alquiler-san-borja'), c('Benavides', 'fixed', 5, 'alquiler-benavides'), c('Magdalena', 'fixed', 5), c('La Molina', 'fixed', 5, 'alquiler-la-molina') ] },
      { id: 'luz', name: 'Luz', concepts: [ c('La Molina', 'fixed', 15, 'luz-la-molina'), c('San Borja', 'fixed', 15, 'luz-san-borja') ] },
      { id: 'otros', name: 'Otros', concepts: [ c('TELEFONO - ENTEL', 'fixed', 20), c('INTERNET - WIN', 'fixed', 20), c('VIGILANCIA - PROSEGUR', 'fixed', 30) ] }
    ]
  },
  'Planilla': {
    type: 'expense',
    concepts: [
      c('(1) Pagos Recibos x Honorarios', 'flexible', 15),
      c('(2) Planilla Base', 'fixed', 30),
      c('(7) Planilla Médicos', 'fixed', 30),
      c('(11) AFP', 'fixed', 18)
    ]
  },
  'Impuestos': {
    type: 'expense',
    concepts: [
      c('IGV', 'fixed', 20),
      c('RENTA', 'fixed', 20)
    ]
  },
  'Área Médica': {
    type: 'expense',
    concepts: [
      c('Compras Farmacia', 'flexible'),
      c('Compras Equipos', 'flexible'),
      c('(1) Gosac', 'flexible'),
      c('Gastos Varios', 'flexible')
    ]
  },
  'Área Operativa': {
    type: 'expense',
    concepts: [
      c('Compras Limpieza', 'flexible'),
      c('Mantenimiento sedes', 'flexible'),
      c('Movilidad', 'flexible')
    ]
  },
  'Préstamos': {
    type: 'expense',
    concepts: [
      c('(1) PRESTAMOS BCP', 'fixed', 2),
      c('(2) PRESTAMOS BBVA', 'fixed', 10)
    ]
  }
};

export const initialSystemSettings: SystemSettings = {
  businessName: 'GrooFlow',
  businessLegalName: '',
  businessRuc: '',
  sedesCatalog: [],
  currency: 'PEN',
  initialBalance: 0,
  initialBalanceDate: '2025-01-01',
  pettyCash: {
    totalFundLimit: 1000,
    maxTransactionAmount: 150,
    alertThreshold: 20, // 20%
    requireReceiptAbove: 20, // S/ 20
    weeklyClosingDay: 5, // Viernes
    renditionPrint: { ...defaultPettyCashRenditionPrint },
    weekClosures: [],
    weekPreClosures: [],
    weekReopens: [],
    fundDeliveries: [],
    printCounters: { ...defaultPettyCashPrintCounters },
  },
  providers: {
    categories: [...DEFAULT_PROVIDER_CATEGORIES],
    areas: [...DEFAULT_PROVIDER_AREAS],
  },
  productCatalog: defaultProductCatalog(),
  accounting: {},
  smartCashFlow: defaultSmartCashFlowSettings(),
  bukPe: defaultBukPeSettings(),
};

/** Valores por defecto del submódulo Smart Cash Flow (Fase 2). */
export const DEFAULT_VETERINARI_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_VETERINARI_BASE_URL) ||
  'https://veterinari-longrunning.azurewebsites.net/api/oapi';

export const VETERINARI_TEST_ENDPOINTS = [
  'GetClientes',
  'GetMascotas',
  'GetVentas',
  'GetCitas',
  'GetServicios',
  'GetProductos',
  'GetInventario',
] as const;

export function defaultVeterinariSettings(): VeterinariIntegrationSettings {
  return {
    baseUrl: DEFAULT_VETERINARI_BASE_URL,
    apiToken: '',
    testEndpoint: 'GetClientes',
    testYear: new Date().getFullYear(),
    testMonth: new Date().getMonth() + 1,
    enabled: false,
  };
}

export function mergeVeterinariSettings(
  partial?: Partial<VeterinariIntegrationSettings> | null
): VeterinariIntegrationSettings {
  const base = defaultVeterinariSettings();
  if (!partial || typeof partial !== 'object') return { ...base };
  return {
    ...base,
    ...partial,
    baseUrl:
      partial.baseUrl != null
        ? partial.baseUrl.trim().replace(/\/+$/, '').replace(/\/Get[A-Za-z]+$/i, '')
        : base.baseUrl,
    apiToken: partial.apiToken ?? base.apiToken,
    testEndpoint: partial.testEndpoint ?? base.testEndpoint,
    testYear: partial.testYear ?? base.testYear,
    testMonth: partial.testMonth ?? base.testMonth,
  };
}

export { DEFAULT_BUK_PE_BASE_URL, defaultBukPeSettings, mergeBukPeSettings, sanitizeBukPeBaseUrl };

export function defaultSmartCashFlowSettings(): SmartCashFlowSettings {
  return {
    scheduleLines: [],
    categoryOrder: { income: [], expense: [] },
    aiIncomeEstimates: {},
    includeInvoiceDueDates: false,
  };
}

export function mergeSmartCashFlowSettings(
  partial?: Partial<SmartCashFlowSettings> | null
): SmartCashFlowSettings {
  const base = defaultSmartCashFlowSettings();
  if (!partial || typeof partial !== 'object') return { ...base };
  return {
    ...base,
    ...partial,
    categoryOrder: {
      income: Array.isArray(partial.categoryOrder?.income)
        ? partial.categoryOrder.income
        : base.categoryOrder?.income,
      expense: Array.isArray(partial.categoryOrder?.expense)
        ? partial.categoryOrder.expense
        : base.categoryOrder?.expense,
    },
    scheduleLines: Array.isArray(partial.scheduleLines)
      ? partial.scheduleLines
      : base.scheduleLines,
    aiIncomeEstimates:
      partial.aiIncomeEstimates && typeof partial.aiIncomeEstimates === 'object'
        ? partial.aiIncomeEstimates
        : base.aiIncomeEstimates,
  };
}

/**
 * Fusiona ajustes leídos del KV con valores por defecto.
 * Evita `pettyCash` indefinido / incompleto (pantalla en blanco o crash al abrir Caja chica / Config).
 * Si `previous` trae catálogos de proveedores y el remoto los omite (proyección incompleta), se conservan.
 */
export function mergeSystemSettings(
  incoming: Partial<SystemSettings> | null | undefined,
  previous?: SystemSettings | null
): SystemSettings {
  const base = initialSystemSettings;
  const prevProviders = previous?.providers;
  if (!incoming || typeof incoming !== 'object') {
    return previous ? { ...previous } : { ...base };
  }
  const pc = incoming.pettyCash;
  const incomingCats = incoming.providers?.categories;
  const incomingAreas = incoming.providers?.areas;
  return {
    ...base,
    ...incoming,
    pettyCash: {
      ...base.pettyCash,
      ...(pc || {}),
      renditionPrint: mergePettyCashRenditionPrint(
        pc?.renditionPrint ?? base.pettyCash.renditionPrint
      ),
      printCounters: mergePettyCashPrintCounters(
        pc?.printCounters ?? base.pettyCash.printCounters
      ),
      weekClosures: Array.isArray(pc?.weekClosures)
        ? pc.weekClosures
        : (base.pettyCash.weekClosures ?? []),
      weekPreClosures: Array.isArray(pc?.weekPreClosures)
        ? pc.weekPreClosures
        : (base.pettyCash.weekPreClosures ?? []),
      weekReopens: Array.isArray(pc?.weekReopens)
        ? pc.weekReopens
        : (base.pettyCash.weekReopens ?? []),
      weekKeyScheme: pc?.weekKeyScheme === 'iso' ? 'iso' : previous?.pettyCash?.weekKeyScheme,
      fundDeliveries: Array.isArray(pc?.fundDeliveries)
        ? pc.fundDeliveries
        : (base.pettyCash.fundDeliveries ?? []),
    },
    providers: {
      categories:
        Array.isArray(incomingCats) && incomingCats.length > 0
          ? incomingCats
          : Array.isArray(prevProviders?.categories) && prevProviders.categories.length > 0
            ? prevProviders.categories
            : base.providers.categories,
      areas:
        Array.isArray(incomingAreas) && incomingAreas.length > 0
          ? incomingAreas
          : Array.isArray(prevProviders?.areas) && prevProviders.areas.length > 0
            ? prevProviders.areas
            : base.providers.areas,
    },
    productCatalog: mergeProductCatalog(incoming.productCatalog ?? base.productCatalog),
    sedesCatalog: Array.isArray(incoming.sedesCatalog)
      ? incoming.sedesCatalog
      : base.sedesCatalog,
    accounting: {
      ...base.accounting,
      // Conservar enlaces locales (Cashback debe/haber, IGV, etc.) si el remoto omite el bloque.
      ...(previous?.accounting || {}),
      ...(incoming.accounting || {}),
      bankAccounts: mergeBankAccounts(
        incoming.accounting?.bankAccounts ??
          previous?.accounting?.bankAccounts ??
          base.accounting?.bankAccounts
      ),
      pettyCashCreditBySede: {
        ...(previous?.accounting?.pettyCashCreditBySede || {}),
        ...(incoming.accounting?.pettyCashCreditBySede || {}),
      },
    },
    smartCashFlow: mergeSmartCashFlowSettings(incoming.smartCashFlow ?? base.smartCashFlow),
    veterinari: mergeVeterinariSettings(incoming.veterinari),
    bukPe: mergeBukPeSettings(incoming.bukPe),
    asistencia: mergeAsistenciaSettings(incoming.asistencia),
  };
}

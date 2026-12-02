/**
 * Autosave de dominios operativos restantes (facturas, solicitudes, tesorería, app_kv, etc.).
 */
import type { MutableRefObject } from 'react';

import {
  saveInvoicesToSql,
  savePurchaseRequestsToSql,
} from '../services/repository/businessDomainsSql';
import { isRestBackend } from '../config/backend';
import type {
  AlertThresholds,
  ChartOfAccountEntry,
  InvoiceDraft,
  Product,
  PurchaseRequest,
} from '../types';
import type { CloudSyncTracker, KvDomainRefs } from '../utils/kvDomainPersistence';
import { useKvAppKeyAutosave, useKvSqlTableAutosave } from './persistence/useKvDomainAutosave';

type FeeReceiptGlobal = {
  id: string;
  professionalId: string;
  professionalName: string;
  receiptNumber: string;
  issueDate: Date;
  amount: number;
  description: string;
  location?: string;
  dueDate: Date;
  paymentRequestedAt?: Date;
  status: 'pending' | 'approved' | 'requested_payment' | 'paid' | 'rejected';
  paymentDate?: Date;
  fileUrl?: string;
};

export type UseOperationalDomainsPersistenceOptions = {
  isDataLoaded: boolean;
  cloudSync: CloudSyncTracker;
  kvApplyGenerationRef: MutableRefObject<number>;
  lastSaveErrorAtRef: MutableRefObject<Record<string, number>>;
  /** Escritura permitida por clave KV (permisos de menú). */
  canWriteKv: (kvKey: string) => boolean;
  invoices: InvoiceDraft[];
  invoicesRefs: KvDomainRefs<InvoiceDraft[]>;
  invoicesHydratedRef: MutableRefObject<boolean>;
  requests: PurchaseRequest[];
  requestsRefs: KvDomainRefs<PurchaseRequest[]>;
  requestsHydratedRef: MutableRefObject<boolean>;
  chartOfAccounts: ChartOfAccountEntry[];
  chartRefs: KvDomainRefs<ChartOfAccountEntry[]>;
  chartHydratedRef: MutableRefObject<boolean>;
  products: Product[];
  productsRefs: KvDomainRefs<Product[]>;
  productsHydratedRef: MutableRefObject<boolean>;
  feeReceipts: FeeReceiptGlobal[];
  feeReceiptsRefs: KvDomainRefs<FeeReceiptGlobal[]>;
  feeReceiptsHydratedRef: MutableRefObject<boolean>;
  alertThresholds: AlertThresholds;
  alertRefs: KvDomainRefs<AlertThresholds>;
  alertHydratedRef: MutableRefObject<boolean>;
  theme: 'dark' | 'light';
  themeRefs: KvDomainRefs<'dark' | 'light'>;
  themeHydratedRef: MutableRefObject<boolean>;
  treasuryInvoices: unknown[];
  treasuryInvoicesRefs: KvDomainRefs<unknown[]>;
  treasuryBankBalance: number | undefined;
  treasuryBankBalanceRefs: KvDomainRefs<number | undefined>;
  treasuryPaidHistory: unknown[];
  treasuryPaidHistoryRefs: KvDomainRefs<unknown[]>;
  treasurySubscriptions: unknown[];
  treasurySubscriptionsRefs: KvDomainRefs<unknown[]>;
  treasuryBankMovements: unknown[];
  treasuryBankMovementsRefs: KvDomainRefs<unknown[]>;
  treasuryHydratedRef: MutableRefObject<boolean>;
  /** Movimientos bancarios: hidratación propia (carga bajo demanda en REST). */
  treasuryBankMovementsHydratedRef?: MutableRefObject<boolean>;
  treasuryBankBalanceLoadedRef: MutableRefObject<boolean>;
};

export function useOperationalDomainsPersistence(o: UseOperationalDomainsPersistenceOptions): void {
  const w = o.canWriteKv;

  useKvSqlTableAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.invoicesHydratedRef,
    canWrite: w('data:invoices'),
    kvKey: 'data:invoices',
    data: o.invoices,
    refs: o.invoicesRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar las facturas en la nube. Reintente en unos segundos.',
    saveSql: saveInvoicesToSql,
  });

  useKvSqlTableAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.requestsHydratedRef,
    canWrite: w('data:requests'),
    kvKey: 'data:requests',
    data: o.requests,
    refs: o.requestsRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar las solicitudes de compra en la nube.',
    saveSql: savePurchaseRequestsToSql,
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.chartHydratedRef,
    canWrite: w('data:chartOfAccounts'),
    kvKey: 'data:chartOfAccounts',
    data: o.chartOfAccounts,
    refs: o.chartRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el plan de cuentas en la nube. Reintente en unos segundos.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.productsHydratedRef,
    canWrite: w('data:products'),
    kvKey: 'data:products',
    data: o.products,
    refs: o.productsRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el catálogo de productos en la nube. Reintente en unos segundos.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.feeReceiptsHydratedRef,
    canWrite: w('data:feeReceipts'),
    kvKey: 'data:feeReceipts',
    data: o.feeReceipts,
    refs: o.feeReceiptsRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar los honorarios en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.alertHydratedRef,
    canWrite: w('settings:alertThresholds'),
    kvKey: 'settings:alertThresholds',
    data: o.alertThresholds,
    refs: o.alertRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar los umbrales de alertas en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded && !isRestBackend(),
    hydratedRef: o.themeHydratedRef,
    canWrite: w('settings:theme'),
    kvKey: 'settings:theme',
    data: o.theme,
    refs: o.themeRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el tema en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.treasuryHydratedRef,
    canWrite: w('data:treasuryInvoices'),
    kvKey: 'data:treasuryInvoices',
    data: o.treasuryInvoices,
    refs: o.treasuryInvoicesRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar las facturas de tesorería en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.treasuryHydratedRef,
    canWrite: w('data:treasuryBankBalance'),
    kvKey: 'data:treasuryBankBalance',
    data: o.treasuryBankBalance,
    refs: o.treasuryBankBalanceRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el saldo bancario en la nube.',
    skipIfUndefined: true,
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.treasuryHydratedRef,
    canWrite: w('data:treasuryPaidHistory'),
    kvKey: 'data:treasuryPaidHistory',
    data: o.treasuryPaidHistory,
    refs: o.treasuryPaidHistoryRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el historial de pagos en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.treasuryHydratedRef,
    canWrite: w('data:treasurySubscriptions'),
    kvKey: 'data:treasurySubscriptions',
    data: o.treasurySubscriptions,
    refs: o.treasurySubscriptionsRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudieron guardar las suscripciones de tesorería en la nube.',
  });

  useKvAppKeyAutosave({
    isDataLoaded: o.isDataLoaded,
    hydratedRef: o.treasuryBankMovementsHydratedRef ?? o.treasuryHydratedRef,
    canWrite: w('data:treasuryBankMovements'),
    kvKey: 'data:treasuryBankMovements',
    data: o.treasuryBankMovements,
    refs: o.treasuryBankMovementsRefs,
    kvApplyGenerationRef: o.kvApplyGenerationRef,
    lastSaveErrorAtRef: o.lastSaveErrorAtRef,
    cloudSync: o.cloudSync,
    errorMessage: 'No se pudo guardar el extracto bancario en la nube.',
  });
}

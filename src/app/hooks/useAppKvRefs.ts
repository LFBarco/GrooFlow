import { useRef } from "react";
import { Transaction, Category, TransactionType, InvoiceDraft, Provider, Product, PurchaseRequest, RequestStatus, User, SystemSettings, PettyCashTransaction, PettyCashWeekClosure, PettyCashWeekPreClosure, PettyCashFundDelivery, SystemAlert, AlertThresholds, ChartOfAccountEntry } from "../types";
import { Role, DEFAULT_ROLES } from "../components/users/types";
import { initialStructure, ConfigStructure, initialSystemSettings, mergeSystemSettings, mergePettyCashPrintCounters, getSubcategories, mergeConfigStructure } from "../data/initialData";
import {
  APP_BACKEND,
  EMPTY_INITIAL_TRANSACTIONS,
  GUEST_USER,
  type TransactionDatePreset,
} from "../constants/appSession";
import type { FeeReceiptGlobal } from "../utils/buildSqlRetryRunners";
import { persistAndApplyTheme, readInitialTheme } from "../utils/themePreference";
import { isFleetSqlEnabled, type FleetSqlTimestamps } from "../services/repository/fleetSql";
import type { FleetDataset } from "../types/fleet";
import type { InventoryDataset } from "../types/inventory";
import { normalizeFleetDataset } from "../utils/fleetData";
import { normalizeInventoryDataset } from "../utils/inventoryData";
import { enqueueKvSerializedSave, flushKvSaveChains, KV_CHAIN_IDLE, kvFlushHasFailures, kvSaveSucceeded, type KvSaveResult } from "../utils/kvSerializedSave";
import { mergeAsistenciaSettings } from "../utils/asistenciaData";
import {
  extractPettyCashMeta,
  mergePettyCashMetaIntoSettings,
  normalizePettyCashMeta,
  PETTY_CASH_META_KV_KEY,
  isPettyCashMetaEmpty,
  resolvePettyCashMeta,
  stripPettyCashMetaForSystemKv,
} from "../utils/pettyCashMeta";

/**
 * Refs de persistencia KV de los dominios de App (hidratación, cooldown, cadenas de guardado
 * y último valor confirmado). Extraído de App.tsx (plan de cierre, punto 9): App los consume
 * con los mismos nombres.
 */
export function useAppKvRefs() {
  /** Evita doble carga y, en Supabase, permite volver a cargar tras logout/login. */
  const cloudDataHydratedRef = useRef(false);
  /** Una sola función para recargar KV + usuarios (login, refresh, SIGNED_IN). */
  const hydrateFromKvRef = useRef<(() => Promise<void>) | null>(null);
  const hydrateRunningRef = useRef(false);
  /** Si llega un segundo hydrate mientras uno corre (p. ej. login + SIGNED_IN), se reintenta al terminar */
  const pendingHydrateRef = useRef(false);
  const lastSaveErrorAtRef = useRef<Record<string, number>>({});
  /**
   * Si un hydrate llega durante `await api.saveKey('data:providers')`, sin esto puede aplicarse un
   * snapshot viejo del KV y revertir altas/edits recientes (lista «no guarda» aunque el POST sí llegó).
   */
  const skipProvidersHydrateRef = useRef(false);
  /** Tras un POST exitoso a `data:providers`, ignorar GET remotos unos segundos (replica / cache puede traer lista vieja). */
  const providersKvCooldownUntilRef = useRef(0);
  const PROVIDERS_KV_COOLDOWN_MS = 8000;
  /** Evita que un hydrate fallido o incompleto sobrescriba transacciones remotas con []. */
  const transactionsCloudHydrationDoneRef = useRef(false);
  const transactionsHydratedFromKvRef = useRef(false);
  const skipTransactionsHydrateRef = useRef(false);
  const transactionsKvCooldownUntilRef = useRef(0);
  /** Evita autosave de proveedores antes de haber hidratado desde la nube (no pisar KV con [] o demos). */
  const providersCloudHydrationDoneRef = useRef(false);
  /**
   * True tras aplicar lista desde KV en un hydrate donde `allowProvidersRemote` fue true (incluye KV vacío).
   * Sin esto, un hydrate que salta ese bloque por carrera podría dejar [] en estado y el autosave borraría la nube.
   */
  const providersHydratedFromKvRef = useRef(false);
  /** Tras el primer hydrate de `data:pettyCash`; evita autosave antes de leer la nube. */
  const pettyCashHydratedFromKvRef = useRef(false);
  const skipPettyCashHydrateRef = useRef(false);
  const pettyCashKvCooldownUntilRef = useRef(0);
  const PETTY_CASH_KV_COOLDOWN_MS = 8000;
  /** Tras el primer hydrate de `settings:config`; evita autosave antes de leer la nube. */
  const configHydratedFromKvRef = useRef(false);
  const skipConfigHydrateRef = useRef(false);
  const configKvCooldownUntilRef = useRef(0);
  const CONFIG_KV_COOLDOWN_MS = 8000;
  /** Tras el primer hydrate de `data:fleet`; evita autosave antes de leer la nube. */
  const fleetHydratedFromKvRef = useRef(false);
  const skipFleetHydrateRef = useRef(false);
  const fleetKvCooldownUntilRef = useRef(0);
  const fleetKvChainRef = useRef(KV_CHAIN_IDLE);
  const fleetKvLatestRef = useRef<FleetDataset>(normalizeFleetDataset({}));
  const fleetSqlTimestampsRef = useRef<FleetSqlTimestamps>(new Map());
  const inventoryHydratedFromKvRef = useRef(false);
  const skipInventoryHydrateRef = useRef(false);
  const inventoryKvCooldownUntilRef = useRef(0);
  const inventoryKvChainRef = useRef(KV_CHAIN_IDLE);
  const inventoryKvLatestRef = useRef<InventoryDataset>(normalizeInventoryDataset({}));
  /** Umbrales de alertas (`settings:alertThresholds`). */
  const alertThresholdsHydratedFromKvRef = useRef(false);
  const skipAlertThresholdsHydrateRef = useRef(false);
  const alertThresholdsKvCooldownUntilRef = useRef(0);
  const alertThresholdsKvChainRef = useRef(KV_CHAIN_IDLE);
  const alertThresholdsKvLatestRef = useRef<AlertThresholds>({
    liquidityMinDays: 3,
    invoiceDueDays: 7,
    spendingSpikePercent: 25,
    pettyCashLowBalance: 20,
    staleRequestDays: 3,
  });
  /** Plan de cuentas contables. */
  const chartOfAccountsHydratedFromKvRef = useRef(false);
  const skipChartOfAccountsHydrateRef = useRef(false);
  const chartOfAccountsKvCooldownUntilRef = useRef(0);
  const chartOfAccountsKvChainRef = useRef(KV_CHAIN_IDLE);
  const chartOfAccountsKvLatestRef = useRef<ChartOfAccountEntry[]>([]);
  /** Catálogo de productos. */
  const productsHydratedFromKvRef = useRef(false);
  const skipProductsHydrateRef = useRef(false);
  const productsKvCooldownUntilRef = useRef(0);
  const productsKvChainRef = useRef(KV_CHAIN_IDLE);
  const productsKvLatestRef = useRef<Product[]>([]);
  /** Roles RBAC. */
  const rolesHydratedFromKvRef = useRef(false);
  const skipRolesHydrateRef = useRef(false);
  const rolesKvCooldownUntilRef = useRef(0);
  const rolesKvChainRef = useRef(KV_CHAIN_IDLE);
  const rolesKvLatestRef = useRef<Role[]>(DEFAULT_ROLES);
  /** Facturas (módulo tesorería / borradores). */
  const invoicesHydratedFromKvRef = useRef(false);
  const skipInvoicesHydrateRef = useRef(false);
  const invoicesKvCooldownUntilRef = useRef(0);
  const invoicesKvChainRef = useRef(KV_CHAIN_IDLE);
  const invoicesKvLatestRef = useRef<InvoiceDraft[]>([]);
  /** Solicitudes de compra. */
  const requestsHydratedFromKvRef = useRef(false);
  const skipRequestsHydrateRef = useRef(false);
  const requestsKvCooldownUntilRef = useRef(0);
  const requestsKvChainRef = useRef(KV_CHAIN_IDLE);
  const requestsKvLatestRef = useRef<PurchaseRequest[]>([]);
  /** Honorarios profesionales. */
  const feeReceiptsHydratedFromKvRef = useRef(false);
  const skipFeeReceiptsHydrateRef = useRef(false);
  const feeReceiptsKvCooldownUntilRef = useRef(0);
  const feeReceiptsKvChainRef = useRef(KV_CHAIN_IDLE);
  const feeReceiptsKvLatestRef = useRef<FeeReceiptGlobal[]>([]);
  /** Configuración global del sistema (sedes, caja chica, contabilidad). */
  const systemSettingsHydratedFromKvRef = useRef(false);
  const skipSystemSettingsHydrateRef = useRef(false);
  const systemSettingsKvCooldownUntilRef = useRef(0);
  const systemSettingsKvChainRef = useRef(KV_CHAIN_IDLE);
  const systemSettingsKvLatestRef = useRef<SystemSettings>(initialSystemSettings);
  const asistenciaKvLatestRef = useRef(mergeAsistenciaSettings(undefined));
  const asistenciaKvChainRef = useRef(KV_CHAIN_IDLE);
  /** Tema visual (settings:theme). */
  const themeHydratedFromKvRef = useRef(false);
  const skipThemeHydrateRef = useRef(false);
  const themeKvCooldownUntilRef = useRef(0);
  const themeKvChainRef = useRef(KV_CHAIN_IDLE);
  const themeKvLatestRef = useRef<'dark' | 'light'>(readInitialTheme());
  /** Lista de usuarios (data:users). */
  const usersHydratedFromKvRef = useRef(false);
  const skipUsersHydrateRef = useRef(false);
  const usersKvCooldownUntilRef = useRef(0);
  const usersKvChainRef = useRef(KV_CHAIN_IDLE);
  const usersKvLatestRef = useRef<User[]>([]);
  const usersAdminReloadRef = useRef(false);
  const authUserIdRef = useRef<string | null>(null);

  /** Invalida escrituras KV encoladas antes de aplicar datos remotos o al cerrar sesión. */
  const kvApplyGenerationRef = useRef(0);

  const providersKvChainRef = useRef(KV_CHAIN_IDLE);
  const providersKvLatestRef = useRef<Provider[]>([]);

  const pettyCashKvChainRef = useRef(KV_CHAIN_IDLE);
  const pettyCashKvLatestRef = useRef<PettyCashTransaction[]>([]);
  const pettyCashMetaKvLatestRef = useRef(extractPettyCashMeta(initialSystemSettings.pettyCash));
  const pettyCashMetaKvChainRef = useRef(KV_CHAIN_IDLE);
  const pettyCashPrintCountersLatestRef = useRef(
    mergePettyCashPrintCounters(initialSystemSettings.pettyCash?.printCounters)
  );
  const pettyCashPrintCountersChainRef = useRef(KV_CHAIN_IDLE);
  const pettyCashPrintCountersCooldownUntilRef = useRef(0);
  const skipPettyCashPrintCountersHydrateRef = useRef(false);
  const pettyCashPrintCountersHydratedRef = useRef(true);

  const transactionsKvChainRef = useRef(KV_CHAIN_IDLE);
  const transactionsKvLatestRef = useRef<Transaction[]>(EMPTY_INITIAL_TRANSACTIONS);

  const configKvChainRef = useRef(KV_CHAIN_IDLE);
  const configKvLatestRef = useRef<ConfigStructure>(initialStructure);

  return {
    cloudDataHydratedRef,
    hydrateFromKvRef,
    hydrateRunningRef,
    pendingHydrateRef,
    lastSaveErrorAtRef,
    skipProvidersHydrateRef,
    providersKvCooldownUntilRef,
    PROVIDERS_KV_COOLDOWN_MS,
    transactionsCloudHydrationDoneRef,
    transactionsHydratedFromKvRef,
    skipTransactionsHydrateRef,
    transactionsKvCooldownUntilRef,
    providersCloudHydrationDoneRef,
    providersHydratedFromKvRef,
    pettyCashHydratedFromKvRef,
    skipPettyCashHydrateRef,
    pettyCashKvCooldownUntilRef,
    PETTY_CASH_KV_COOLDOWN_MS,
    configHydratedFromKvRef,
    skipConfigHydrateRef,
    configKvCooldownUntilRef,
    CONFIG_KV_COOLDOWN_MS,
    fleetHydratedFromKvRef,
    skipFleetHydrateRef,
    fleetKvCooldownUntilRef,
    fleetKvChainRef,
    fleetKvLatestRef,
    fleetSqlTimestampsRef,
    inventoryHydratedFromKvRef,
    skipInventoryHydrateRef,
    inventoryKvCooldownUntilRef,
    inventoryKvChainRef,
    inventoryKvLatestRef,
    alertThresholdsHydratedFromKvRef,
    skipAlertThresholdsHydrateRef,
    alertThresholdsKvCooldownUntilRef,
    alertThresholdsKvChainRef,
    alertThresholdsKvLatestRef,
    chartOfAccountsHydratedFromKvRef,
    skipChartOfAccountsHydrateRef,
    chartOfAccountsKvCooldownUntilRef,
    chartOfAccountsKvChainRef,
    chartOfAccountsKvLatestRef,
    productsHydratedFromKvRef,
    skipProductsHydrateRef,
    productsKvCooldownUntilRef,
    productsKvChainRef,
    productsKvLatestRef,
    rolesHydratedFromKvRef,
    skipRolesHydrateRef,
    rolesKvCooldownUntilRef,
    rolesKvChainRef,
    rolesKvLatestRef,
    invoicesHydratedFromKvRef,
    skipInvoicesHydrateRef,
    invoicesKvCooldownUntilRef,
    invoicesKvChainRef,
    invoicesKvLatestRef,
    requestsHydratedFromKvRef,
    skipRequestsHydrateRef,
    requestsKvCooldownUntilRef,
    requestsKvChainRef,
    requestsKvLatestRef,
    feeReceiptsHydratedFromKvRef,
    skipFeeReceiptsHydrateRef,
    feeReceiptsKvCooldownUntilRef,
    feeReceiptsKvChainRef,
    feeReceiptsKvLatestRef,
    systemSettingsHydratedFromKvRef,
    skipSystemSettingsHydrateRef,
    systemSettingsKvCooldownUntilRef,
    systemSettingsKvChainRef,
    systemSettingsKvLatestRef,
    asistenciaKvLatestRef,
    asistenciaKvChainRef,
    themeHydratedFromKvRef,
    skipThemeHydrateRef,
    themeKvCooldownUntilRef,
    themeKvChainRef,
    themeKvLatestRef,
    usersHydratedFromKvRef,
    skipUsersHydrateRef,
    usersKvCooldownUntilRef,
    usersKvChainRef,
    usersKvLatestRef,
    usersAdminReloadRef,
    authUserIdRef,
    kvApplyGenerationRef,
    providersKvChainRef,
    providersKvLatestRef,
    pettyCashKvChainRef,
    pettyCashKvLatestRef,
    pettyCashMetaKvLatestRef,
    pettyCashMetaKvChainRef,
    pettyCashPrintCountersLatestRef,
    pettyCashPrintCountersChainRef,
    pettyCashPrintCountersCooldownUntilRef,
    skipPettyCashPrintCountersHydrateRef,
    pettyCashPrintCountersHydratedRef,
    transactionsKvChainRef,
    transactionsKvLatestRef,
    configKvChainRef,
    configKvLatestRef,
  };
}

import { useState, useEffect, useRef, useCallback, useMemo, Suspense, useTransition, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { pathToView, viewToPath, type ViewType, VIEW_REQUIRED_MODULE, DEFAULT_VIEW, parseEquipmentPublicCode } from "./routes";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { AccessDeniedPage } from "./pages/AccessDeniedPage";
import { PasswordRecoveryPage, isPasswordRecoveryUrl } from "./pages/PasswordRecoveryPage";
import { EquipmentPublicPage } from "./pages/EquipmentPublicPage";
import { Transaction, Category, TransactionType, InvoiceDraft, Provider, Product, PurchaseRequest, RequestStatus, User, SystemSettings, PettyCashTransaction, PettyCashWeekClosure, PettyCashWeekPreClosure, PettyCashFundDelivery, SystemAlert, AlertThresholds, ChartOfAccountEntry } from "./types";
import {
  getAllSedeNames,
  getEnabledSedeNames,
  getSedesCatalogEntries,
  migrateLocationField,
  type SedesCatalogSaveResult,
} from "./utils/sedesCatalog";
import { normalizeSedeKey } from "./utils/gestionSedes";
import { getBankAccounts } from "./utils/bankAccounts";
import { Role, DEFAULT_ROLES } from "./components/users/types";
import { initialStructure, ConfigStructure, initialSystemSettings, mergeSystemSettings, mergePettyCashPrintCounters, getSubcategories, mergeConfigStructure } from "./data/initialData";
import {
  DEMO_INITIAL_INVOICES,
  DEMO_INITIAL_PRODUCTS,
  DEMO_INITIAL_PROVIDERS,
  DEMO_INITIAL_REQUESTS,
} from "./data/demoSeedData";
import {
  APP_BACKEND,
  EMPTY_INITIAL_TRANSACTIONS,
  GUEST_USER,
  type TransactionDatePreset,
} from "./constants/appSession";
import { AppNavigationContext } from "./components/layout/AppNavigationContext";
import type { FeeReceiptGlobal } from "./utils/buildSqlRetryRunners";
import type { BankMovement, Subscription as TreasurySubscription } from "./components/treasury/types";
import {
  normalizeTreasuryBankMovements,
  normalizeTreasuryInvoices,
  normalizeTreasurySubscriptions,
} from "./components/treasury/normalizeTreasuryKv";
import { mergeSystemSettingsSqlAndKv } from "./services/repository/appKvSql";
import type { Prestamo } from "./types/prestamos";
import {
  removePrestamoCashFlowTransactions,
  syncPrestamoCashFlowTransactions,
} from "./utils/prestamosCashFlowSync";
import { 
  LayoutDashboard, 
  ArrowUpCircle, 
  ArrowDownCircle, 
  Wallet,
  PlusCircle,
  Stethoscope,
  CalendarDays,
  Settings,
  ChevronLeft,
  ChevronRight,
  PieChart,
  FileText,
  Brain,
  ShieldAlert,
  Users,
  ShoppingCart,
  Package,
  Menu,
  X,
  Coins,
  TrendingUp,
  Landmark,
  BookOpen,
  Truck,
  UserCheck,
  CalendarRange,
  HardHat,
  Shirt,
  GitCompare,
  ListTree,
  ShieldCheck,
} from "lucide-react";
import { GrooflowBrandLogo } from "./config/brandLogo";
import {
  AlertsCenter,
  AnalyticsDashboard,
  AuditPanel,
  ChartOfAccountsModule,
  ConfigPanel,
  MonthlySummary,
  PettyCashModule,
  CostCentersModule,
  MgrPnlModule,
  ProfessionalFeesModule,
  ProviderManager,
  PurchaseRequestManager,
  CashFlowGrid,
  SmartCashFlowSimulation,
  PnLView,
  RecentTransactions,
  ProductModule,
  RouteLoader,
  TransactionForm,
  TransactionImporter,
  TreasuryModule,
  UserManager,
  MenuConfigPage,
  MenuAssignmentPage,
  FleetModule,
  InventoryModule,
  AsistenciaModule,
  TurnosModule,
  AccidentesModule,
  UniformesModule,
  MarketingEventosModule,
  CashbackModule,
  DescuentosClinicaModule,
  PostgradosModule,
  ExtornosModule,
  PrestamosModule,
  NominaDescuentosModule,
  BancoFirmasModule,
  TelefonosModule,
  RrhhModule,
  CatalogCrudPage,
  ReconciliationModule,
  UserProfilePage,
  Overview,
  DayOpsBoard,
  CashFlowChart,
  UserProfileDialog,
  prefetchView,
  prefetchCommonViews,
} from "./lazyRouteModules";
import { UserMenu } from "./components/layout/UserMenu";
import { addMonths, subMonths, format, startOfDay, isValid, subDays, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { es } from "date-fns/locale";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Input } from "./components/ui/input";
import { Button } from "./components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./components/ui/dialog";
import { api, setKvSessionFatalHandler, repository } from "./services/api";
import { getGrooflowBackend, isRestBackend, isSupabaseBackend } from "./config/backend";
import { getGrooflowToken } from "./services/repository/apiBase";
import { isLocalDemoSessionActive } from "./config/demoLogin";
import { clearCachedAppUser, readCachedAppUser, writeCachedAppUser } from "./utils/sessionCache";
import { persistAndApplyTheme, readInitialTheme } from "./utils/themePreference";
import { getSupabaseClientLazy } from "./services/repository/supabaseLazy";
import { isFleetSqlEnabled, type FleetSqlTimestamps } from "./services/repository/fleetSql";
import { isInventorySqlEnabled } from "./services/repository/inventorySql";
import {
  syncUserProfilesToSql,
  isAdminAppUser,
} from "./services/repository/userProfileSync";
import { useFleetRealtimeSync } from "./hooks/useFleetRealtimeSync";
import { useInventoryPersistence } from "./hooks/useInventoryPersistence";
import { useInventoryRealtimeSync } from "./hooks/useInventoryRealtimeSync";
import { hydrateTransactions } from "./utils/hydrateTransactions";
import { labelsMatch } from "./utils/labelMatch";
import { formatDateInputValue, parseTransactionDate } from "./utils/transactionDate";
import { generateAlerts } from "./components/alerts/alertEngine";
import { filterAlertsForUser } from "./utils/turnosAlerts";
import type { TurnosSettings } from "./types/turnos";
import { mergeTurnosSettings, TURNOS_SETTINGS_KV_KEY } from "./utils/turnosData";
import { mergeRrhhSettings, RRHH_SETTINGS_KV_KEY } from "./utils/rrhhData";
import type { RrhhSettings } from "./types/rrhh";
import type { UniformesSettings } from "./types/uniformes";
import { mergeUniformesSettings, UNIFORMES_SETTINGS_KV_KEY } from "./utils/uniformesData";
import { canConfigureAsistencia } from "./utils/asistenciaAccess";
import {
  canConfigureFleet,
  canDeleteFleetInspections,
  canViewFleetInspectionHistory,
} from "./utils/fleetAccess";
import { hasMenuAction } from "./utils/menuActions";
import { resetAsistenciaUiLocks } from "./utils/asistenciaUiCleanup";
import { Toaster } from "./components/ui/sonner";
import { AppProvider } from "./context/AppContext";
import {
  dedupeUsersByEmail,
  applySuperAdminRoleFromConfig,
  mergeAuthUserIntoUsers,
  resolveCurrentUserRow,
} from "./utils/userListMerge";
import { mergePettyCashFilterCatalog } from "./utils/providerCatalog";
import { mergeRolesWithDefaults } from "./utils/mergeRolesWithDefaults";
import { getFirstAllowedViewPath, roleHasModuleAccess, roleRecordHasModuleAccess } from "./utils/rolePermissions";
import { canWriteKvKey } from "./utils/kvWriteAccess";
import { GrooFlowSidebarNav } from "./components/layout/GrooFlowSidebarNav";
import { fetchAuthMenuPayload, type GrooflowAuthMenuSection, type MenuActionsMap, type MenuPermissionsMap } from "./services/menuApi";
import { getSuperAdminEmails } from "./config/superAdmins";
import { goLiveAlertSources } from "./config/goLive";
import { isUserSessionBlocked } from "./utils/userSessionGuard";
import { weekKeyMatches } from "./utils/pettyCashWeekKey";
import {
  canRegisterPettyCashForOthers,
  canViewAllPettyCashFunds,
  filterPettyCashTransactionsForViewer,
} from "./utils/pettyCashAccess";
import type { FleetDataset } from "./types/fleet";
import type { InventoryDataset } from "./types/inventory";
import { mergeFleetRemoteIntoLocal } from "./utils/fleetMerge";
import { normalizeFleetDataset } from "./utils/fleetData";
import { normalizeInventoryDataset } from "./utils/inventoryData";
import { isInventoryDatasetEmpty } from "./utils/inventoryDatasetEmpty";
import { getModuleSurfaces } from "./utils/moduleSurfaces";
import { getModuleIdentity } from "./utils/grooflowIdentity";
import { AmbientBackground } from "./components/layout/AmbientBackground";
import { ModuleHeader } from "./components/layout/ModuleHeader";
import {
  isTransactionsSqlEnabled,
  loadTransactionsFromSql,
  migrateTransactionsKvToSql,
  saveTransactionsToSql,
} from "./services/repository/transactionsSql";
import { useTransactionsRealtimeSync } from "./hooks/useTransactionsRealtimeSync";
import {
  resolveListFromSql,
  loadProvidersFromSql,
  migrateProvidersKvToSql,
  saveProvidersToSql,
  loadPettyCashFromSql,
  migratePettyCashKvToSql,
  loadInvoicesFromSql,
  migrateInvoicesKvToSql,
  saveInvoicesToSql,
  loadPurchaseRequestsFromSql,
  migratePurchaseRequestsKvToSql,
  savePurchaseRequestsToSql,
  loadAppUsersFromSql,
  migrateAppUsersKvToSql,
  saveAppUsersToSql,
  loadRolesFromSql,
  migrateRolesKvToSql,
  saveRolesToSql,
  savePettyCashToSql,
} from "./services/repository/businessDomainsSql";
import { isProductionSqlEnabled } from "./services/repository/sqlDomainUtils";
import { resolveAppKvFromSql, saveAppKvKey } from "./services/repository/appKvSql";
import {
  backupAppKvAfterKvSave,
  backupDomainSqlAfterKvSave,
  ensureSqlSave,
} from "./utils/sqlAutosaveBackup";
import { useProductionRealtimeSync } from "./hooks/useProductionRealtimeSync";
import { enqueueKvSerializedSave, flushKvSaveChains, KV_CHAIN_IDLE, kvFlushHasFailures, kvSaveSucceeded, type KvSaveResult } from "./utils/kvSerializedSave";
import { flushAllSqlSaveQueues } from "./utils/sqlSaveQueue";
import {
  autosaveKvDomain,
  createCloudSyncTracker,
  persistKvDomainNow,
  resetKvDomainRefs,
  shouldAllowKvRemoteHydrate,
  KV_DOMAIN_COOLDOWN_MS,
  type CloudSyncPhase,
} from "./utils/kvDomainPersistence";
import { CloudSyncIndicator } from "./components/layout/CloudSyncIndicator";
import { MobileFieldDock } from "./components/layout/MobileFieldDock";
import { useKvCrossTabSync } from "./hooks/useKvCrossTabSync";
import { useRestKvPollingSync } from "./hooks/useRestKvPollingSync";
import {
  kvKeyDisplayLabel,
  kvPayloadsEqual,
  markCrossTabEchoWindow,
  broadcastKvUpdate,
} from "./utils/kvCrossTabSync";
import { clearOperationalData } from "./utils/clearOperationalData";
import { loadExampleOperationalData } from "./utils/loadExampleOperationalData";
import {
  FLEET_REMOTE_COOLDOWN_MS,
  shouldApplyFleetRemoteSnapshot,
} from "./utils/fleetRemoteSyncGuard";
import {
  INVENTORY_REMOTE_COOLDOWN_MS,
  shouldApplyInventoryRemoteSnapshot,
} from "./utils/inventoryRemoteSyncGuard";
import {
  TRANSACTIONS_REMOTE_COOLDOWN_MS,
  shouldApplyTransactionsRemoteSnapshot,
} from "./utils/transactionsRemoteSyncGuard";
import {
  PRODUCTION_REMOTE_COOLDOWN_MS,
  shouldApplyListRemoteSnapshot,
  shouldApplyObjectRemoteSnapshot,
  shouldApplyValueRemoteSnapshot,
} from "./utils/listRemoteSyncGuard";
import { writeAuditLogLazy } from "./services/repository/auditLogSql";
import { applyExampleReconciliationDataset, applyReconciliationRemote, getReconciliationRetrySnapshot, resetReconciliationForOperationalClear } from "./reconciliation/hooks/reconciliationPersistenceBridge";
import { applyAlertReadRemote, getAlertReadRetrySnapshot, resetAlertReadForOperationalClear } from "./hooks/alertReadPersistenceBridge";
import { isStressTestEnabled } from "./config/destructiveDebug";
import { generateEntityId } from "./utils/generateEntityId";
import { persistAppKvDomainNow } from "./utils/persistAppKvDomain";
import { useAlertReadPersistence } from "./hooks/useAlertReadPersistence";
import { useSqlRetryProcessor } from "./hooks/useSqlRetryProcessor";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { useUnsavedWorkGuard } from "./hooks/useUnsavedWorkGuard";
import {
  applyPettyCashMetaRemoteUpdate,
  usePettyCashMetaPersistence,
} from "./hooks/usePettyCashMetaPersistence";
import { useConfigPersistence } from "./hooks/useConfigPersistence";
import { usePettyCashTransactionsPersistence } from "./hooks/usePettyCashTransactionsPersistence";
import { useSystemSettingsPersistence } from "./hooks/useSystemSettingsPersistence";
import { useAsistenciaPersistence } from "./hooks/useAsistenciaPersistence";
import { mergeAsistenciaSettings } from "./utils/asistenciaData";
import { useTransactionsPersistence } from "./hooks/useTransactionsPersistence";
import { useAppDataHydration } from "./hooks/useAppDataHydration";
import { useSessionRecoveryOnFocus } from "./hooks/useSessionRecoveryOnFocus";
import { useProvidersPersistence } from "./hooks/useProvidersPersistence";
import { useUsersRolesPersistence } from "./hooks/useUsersRolesPersistence";
import { useOperationalDomainsPersistence } from "./hooks/useOperationalDomainsPersistence";
import { useFleetPersistence } from "./hooks/useFleetPersistence";
import {
  extractPettyCashMeta,
  mergePettyCashMetaIntoSettings,
  normalizePettyCashMeta,
  PETTY_CASH_META_KV_KEY,
  isPettyCashMetaEmpty,
  resolvePettyCashMeta,
  stripPettyCashMetaForSystemKv,
} from "./utils/pettyCashMeta";
import {
  mergePettyCashPrintCountersMax,
  mergePrintCountersIntoSettings,
  normalizePettyCashPrintCounters,
  PETTY_CASH_PRINT_COUNTERS_KV_KEY,
} from "./utils/pettyCashPrintCounters";
import { reconcilePettyCashMeta } from "./utils/pettyCashMetaReconcile";
import {
  evaluatePettyCashWeekReopen,
  removePettyCashWeekClosure,
} from "./utils/pettyCashWeekReopen";
import {
  loadPettyCashMetaFromSql,
  migratePettyCashMetaKvToSql,
  savePettyCashMetaToSql,
} from "./services/repository/pettyCashMetaSql";

const FLEET_USE_SQL = isFleetSqlEnabled();
const INVENTORY_USE_SQL = isInventorySqlEnabled();
const TRANSACTIONS_USE_SQL = isTransactionsSqlEnabled();
const PRODUCTION_USE_SQL = isProductionSqlEnabled();

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    if (APP_BACKEND === 'rest') return Boolean(getGrooflowToken());
    if (APP_BACKEND === 'local') return isLocalDemoSessionActive();
    return false;
  });
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>(DEFAULT_ROLES);
  const [menuPermissions, setMenuPermissions] = useState<MenuPermissionsMap | null>(null);
  const [menuActions, setMenuActions] = useState<MenuActionsMap | null>(null);
  const [menuSections, setMenuSections] = useState<GrooflowAuthMenuSection[] | null>(null);
  const [menuLoadError, setMenuLoadError] = useState('');
  const [currentUser, setCurrentUser] = useState<User>(() => readCachedAppUser() ?? GUEST_USER);
  const [transactions, setTransactions] = useState<Transaction[]>(EMPTY_INITIAL_TRANSACTIONS);
  const [invoices, setInvoices] = useState<InvoiceDraft[]>(() =>
    APP_BACKEND === 'local' ? DEMO_INITIAL_INVOICES : []
  );
  /** En Supabase: arranca vacío para no volcar los 2 proveedores demo al KV con el primer autosave. En local: demo. */
  const [providers, setProviders] = useState<Provider[]>(() =>
    APP_BACKEND === 'local' ? DEMO_INITIAL_PROVIDERS : []
  );
  const [chartOfAccounts, setChartOfAccounts] = useState<ChartOfAccountEntry[]>([]);
  const [openQuickProviderModal, setOpenQuickProviderModal] = useState(false);
  const [products, setProducts] = useState<Product[]>(() =>
    APP_BACKEND === 'local' ? DEMO_INITIAL_PRODUCTS : []
  );
  const [requests, setRequests] = useState<PurchaseRequest[]>(() =>
    APP_BACKEND === 'local' ? DEMO_INITIAL_REQUESTS : []
  );
  const [pettyCashTransactions, setPettyCashTransactions] = useState<PettyCashTransaction[]>([]);
  
  // Fee Receipts state - shared between Honorarios and Treasury
  const [feeReceipts, setFeeReceipts] = useState<FeeReceiptGlobal[]>([]);

  const [fleetDataset, setFleetDataset] = useState<FleetDataset>(() => normalizeFleetDataset({}));
  const [inventoryDataset, setInventoryDataset] = useState<InventoryDataset>(() =>
    normalizeInventoryDataset({})
  );

  // Treasury global state (persisted)
  const [treasuryInvoices, setTreasuryInvoices] = useState<any[]>([]);
  const [treasuryBankBalance, setTreasuryBankBalance] = useState<number | undefined>(undefined);
  const [treasuryPaidHistory, setTreasuryPaidHistory] = useState<any[]>([]);
  const [treasurySubscriptions, setTreasurySubscriptions] = useState<TreasurySubscription[]>([]);
  const [treasuryBankMovements, setTreasuryBankMovements] = useState<BankMovement[]>([]);
  const location = useLocation();
  const navigate = useNavigate();
  const urlView = pathToView(location.pathname);
  const routeNotFound = urlView === null;
  const [view, setRenderedView] = useState<ViewType>(urlView ?? DEFAULT_VIEW);
  const [, startViewTransition] = useTransition();
  useEffect(() => {
    if (urlView === null || urlView === view) return;
    startViewTransition(() => {
      setRenderedView(urlView);
    });
  }, [urlView, view]);
  useEffect(() => {
    if (view === 'asistencia') return;
    resetAsistenciaUiLocks();
  }, [view]);
  const [config, setConfig] = useState<ConfigStructure>(initialStructure);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(initialSystemSettings);
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const safeCurrentDate = isValid(currentDate) ? currentDate : new Date();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(readInitialTheme);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(() => APP_BACKEND === 'supabase');
  /** Enlace de recuperación Supabase: mostrar formulario de nueva contraseña antes del login/app. */
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(
    () => isSupabaseBackend() && isPasswordRecoveryUrl()
  );
  /** En Supabase: solo true tras leer `data:users` del KV con HTTP 200 (evita pisar la nube si el GET falló). */
  const [canSaveUsers, setCanSaveUsers] = useState(true);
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
  /** Tesorería — tres claves KV relacionadas. */
  const treasuryHydratedFromKvRef = useRef(false);
  const skipTreasuryHydrateRef = useRef(false);
  const treasuryKvCooldownUntilRef = useRef(0);
  const treasuryInvoicesKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryInvoicesKvLatestRef = useRef<any[]>([]);
  const treasuryBankBalanceKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryBankBalanceKvLatestRef = useRef<number | undefined>(undefined);
  const treasuryPaidHistoryKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryPaidHistoryKvLatestRef = useRef<any[]>([]);
  const treasurySubscriptionsKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasurySubscriptionsKvLatestRef = useRef<TreasurySubscription[]>([]);
  const treasuryBankMovementsKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryBankMovementsKvLatestRef = useRef<BankMovement[]>([]);
  /** True tras leer saldo bancario del KV (aunque sea null). */
  const treasuryBankBalanceLoadedFromKvRef = useRef(false);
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

  const [cloudSyncPhase, setCloudSyncPhase] = useState<CloudSyncPhase>('idle');
  const isOnline = useOnlineStatus();
  const cloudSyncPendingRef = useRef(0);
  const cloudSyncErrorRef = useRef(false);
  const cloudSyncErrorKeyRef = useRef<string | null>(null);
  const cloudSyncTrackerRef = useRef(createCloudSyncTracker(
    cloudSyncPendingRef,
    cloudSyncErrorRef,
    setCloudSyncPhase,
    cloudSyncErrorKeyRef
  ));

  useUnsavedWorkGuard({
    enabled: isAuthenticated && isDataLoaded,
    cloudSyncPendingRef,
    cloudSyncErrorRef,
  });

  const resetKvSaveChains = () => {
    kvApplyGenerationRef.current += 1;
    providersKvChainRef.current = KV_CHAIN_IDLE;
    pettyCashKvChainRef.current = KV_CHAIN_IDLE;
    pettyCashMetaKvChainRef.current = KV_CHAIN_IDLE;
    pettyCashPrintCountersChainRef.current = KV_CHAIN_IDLE;
    asistenciaKvChainRef.current = KV_CHAIN_IDLE;
    transactionsKvChainRef.current = KV_CHAIN_IDLE;
    configKvChainRef.current = KV_CHAIN_IDLE;
    fleetKvChainRef.current = KV_CHAIN_IDLE;
    inventoryKvChainRef.current = KV_CHAIN_IDLE;
    alertThresholdsKvChainRef.current = KV_CHAIN_IDLE;
    chartOfAccountsKvChainRef.current = KV_CHAIN_IDLE;
    productsKvChainRef.current = KV_CHAIN_IDLE;
    rolesKvChainRef.current = KV_CHAIN_IDLE;
    invoicesKvChainRef.current = KV_CHAIN_IDLE;
    requestsKvChainRef.current = KV_CHAIN_IDLE;
    feeReceiptsKvChainRef.current = KV_CHAIN_IDLE;
    systemSettingsKvChainRef.current = KV_CHAIN_IDLE;
    treasuryInvoicesKvChainRef.current = KV_CHAIN_IDLE;
    treasuryBankBalanceKvChainRef.current = KV_CHAIN_IDLE;
    treasuryPaidHistoryKvChainRef.current = KV_CHAIN_IDLE;
    treasurySubscriptionsKvChainRef.current = KV_CHAIN_IDLE;
    treasuryBankMovementsKvChainRef.current = KV_CHAIN_IDLE;
    themeKvChainRef.current = KV_CHAIN_IDLE;
    usersKvChainRef.current = KV_CHAIN_IDLE;
  };

  const resetAllKvDomainRefs = () => {
    resetKvDomainRefs({
      hydratedFromKvRef: fleetHydratedFromKvRef,
      skipHydrateRef: skipFleetHydrateRef,
      cooldownUntilRef: fleetKvCooldownUntilRef,
      chainRef: fleetKvChainRef,
      latestRef: fleetKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: inventoryHydratedFromKvRef,
      skipHydrateRef: skipInventoryHydrateRef,
      cooldownUntilRef: inventoryKvCooldownUntilRef,
      chainRef: inventoryKvChainRef,
      latestRef: inventoryKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: alertThresholdsHydratedFromKvRef,
      skipHydrateRef: skipAlertThresholdsHydrateRef,
      cooldownUntilRef: alertThresholdsKvCooldownUntilRef,
      chainRef: alertThresholdsKvChainRef,
      latestRef: alertThresholdsKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: chartOfAccountsHydratedFromKvRef,
      skipHydrateRef: skipChartOfAccountsHydrateRef,
      cooldownUntilRef: chartOfAccountsKvCooldownUntilRef,
      chainRef: chartOfAccountsKvChainRef,
      latestRef: chartOfAccountsKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: productsHydratedFromKvRef,
      skipHydrateRef: skipProductsHydrateRef,
      cooldownUntilRef: productsKvCooldownUntilRef,
      chainRef: productsKvChainRef,
      latestRef: productsKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: rolesHydratedFromKvRef,
      skipHydrateRef: skipRolesHydrateRef,
      cooldownUntilRef: rolesKvCooldownUntilRef,
      chainRef: rolesKvChainRef,
      latestRef: rolesKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: invoicesHydratedFromKvRef,
      skipHydrateRef: skipInvoicesHydrateRef,
      cooldownUntilRef: invoicesKvCooldownUntilRef,
      chainRef: invoicesKvChainRef,
      latestRef: invoicesKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: requestsHydratedFromKvRef,
      skipHydrateRef: skipRequestsHydrateRef,
      cooldownUntilRef: requestsKvCooldownUntilRef,
      chainRef: requestsKvChainRef,
      latestRef: requestsKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: feeReceiptsHydratedFromKvRef,
      skipHydrateRef: skipFeeReceiptsHydrateRef,
      cooldownUntilRef: feeReceiptsKvCooldownUntilRef,
      chainRef: feeReceiptsKvChainRef,
      latestRef: feeReceiptsKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: systemSettingsHydratedFromKvRef,
      skipHydrateRef: skipSystemSettingsHydrateRef,
      cooldownUntilRef: systemSettingsKvCooldownUntilRef,
      chainRef: systemSettingsKvChainRef,
      latestRef: systemSettingsKvLatestRef,
    });
    treasuryHydratedFromKvRef.current = false;
    skipTreasuryHydrateRef.current = false;
    treasuryKvCooldownUntilRef.current = 0;
    treasuryBankBalanceLoadedFromKvRef.current = false;
    resetKvDomainRefs({
      hydratedFromKvRef: themeHydratedFromKvRef,
      skipHydrateRef: skipThemeHydrateRef,
      cooldownUntilRef: themeKvCooldownUntilRef,
      chainRef: themeKvChainRef,
      latestRef: themeKvLatestRef,
    });
    resetKvDomainRefs({
      hydratedFromKvRef: usersHydratedFromKvRef,
      skipHydrateRef: skipUsersHydrateRef,
      cooldownUntilRef: usersKvCooldownUntilRef,
      chainRef: usersKvChainRef,
      latestRef: usersKvLatestRef,
    });
  };

  // Alerts System
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [turnosSettingsForAlerts, setTurnosSettingsForAlerts] = useState<TurnosSettings | null>(null);
  const [rrhhSettingsForAlerts, setRrhhSettingsForAlerts] = useState<RrhhSettings | null>(null);
  const [uniformesSettingsForAlerts, setUniformesSettingsForAlerts] = useState<UniformesSettings | null>(null);
  const [alertThresholds, setAlertThresholds] = useState<AlertThresholds>({
    liquidityMinDays: 3,
    invoiceDueDays: 7,
    spendingSpikePercent: 25,
    pettyCashLowBalance: 20,
    staleRequestDays: 3
  });

  /** Evita que un hydrate en curso vuelva a marcar sesión iniciada tras cerrar sesión. */
  const signingOutRef = useRef(false);
  /** Evita tratar SIGNED_OUT espurio (race al refrescar / pestaña) y cortar auto-guardado. */
  const authNullDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Transaction Filters State
  const [txDatePreset, setTxDatePreset] = useState<TransactionDatePreset>("all");
  const [txFilterDateStart, setTxFilterDateStart] = useState("");
  const [txFilterDateEnd, setTxFilterDateEnd] = useState("");
  const [txFilterCategory, setTxFilterCategory] = useState<string>("all");
  const [txFilterSubcategory, setTxFilterSubcategory] = useState<string>("all");
  const [txFilterConcept, setTxFilterConcept] = useState<string>("all");
  const [txFilterProvider, setTxFilterProvider] = useState<string>("all");
  
  // Transaction Editing State
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isTransactionImporterOpen, setIsTransactionImporterOpen] = useState(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  /** Solo super_admin / emails privilegiados. No usar role==='admin' (saltaba menú y KV). */
  const isSuperAdmin =
    currentUser.role === 'super_admin' ||
    !!(currentUser.email && getSuperAdminEmails().has(currentUser.email.trim().toLowerCase()));
  /**
   * Persistencia de settings:system / catálogos admin.
   * Debe incluir `admin` (además de super_admin): la UI de Config / enlaces contables
   * (p. ej. cuentas Cashback) ya trata a ambos como administrador de sistema, y el
   * backend (`grooflow_caller_is_admin`) también permite a admin escribir settings:system.
   * Si solo super_admin podía guardar, los cambios se veían en pantalla y al refrescar
   * desaparecían (p. ej. cashbackExpenseAccountCode / cashbackCreditAccountCode).
   */
  const canPersistAdminKv =
    isSuperAdmin || String(currentUser.role || '').trim().toLowerCase() === 'admin';

  const kvPermissionsForWrite = useMemo((): Record<string, boolean> | null => {
    if (APP_BACKEND === 'rest') return menuPermissions;
    const id = (currentUser.role || '').trim();
    const exact = roles.find((r) => r.id === id);
    if (exact?.permissions) return exact.permissions;
    const low = id.toLowerCase();
    const ci = roles.find((r) => r.id.toLowerCase() === low);
    return ci?.permissions ?? null;
  }, [menuPermissions, roles, currentUser.role]);

  /** Admin o Contabilidad con alta/edición/config (espejo BE can_write_accounting_settings). */
  const canPersistSystemSettings = useMemo(() => {
    if (canPersistAdminKv) return true;
    if (isSuperAdmin) return true;
    // No usar eliminar: el BE solo acepta editar/agregar/configurar para accounting.
    return (
      hasMenuAction(menuActions, 'Contabilidad', 'editar', { isSuperAdmin }) ||
      hasMenuAction(menuActions, 'Contabilidad', 'agregar', { isSuperAdmin }) ||
      hasMenuAction(menuActions, 'Contabilidad', 'configurar', { isSuperAdmin })
    );
  }, [canPersistAdminKv, menuActions, isSuperAdmin]);

  const canWriteAppKv = useCallback(
    (kvKey: string) =>
      canWriteKvKey(kvKey, {
        isSuperAdmin,
        permissions: kvPermissionsForWrite,
        menuActions: APP_BACKEND === 'rest' ? menuActions : null,
      }),
    [isSuperAdmin, kvPermissionsForWrite, menuActions]
  );

  useAppDataHydration({
    resetAllKvDomainRefs,
    resetKvSaveChains,
    hydrateFromKvRef,
    authNullDebounceRef,
    signingOutRef,
    pendingHydrateRef,
    hydrateRunningRef,
    cloudDataHydratedRef,
    cloudSyncPendingRef,
    cloudSyncErrorRef,
    transactionsCloudHydrationDoneRef,
    transactionsHydratedFromKvRef,
    skipTransactionsHydrateRef,
    transactionsKvCooldownUntilRef,
    transactionsKvLatestRef,
    providersCloudHydrationDoneRef,
    providersHydratedFromKvRef,
    skipProvidersHydrateRef,
    providersKvCooldownUntilRef,
    providersKvLatestRef,
    pettyCashHydratedFromKvRef,
    skipPettyCashHydrateRef,
    pettyCashKvCooldownUntilRef,
    pettyCashKvLatestRef,
    pettyCashMetaKvLatestRef,
    configHydratedFromKvRef,
    skipConfigHydrateRef,
    configKvCooldownUntilRef,
    configKvLatestRef,
    systemSettingsHydratedFromKvRef,
    skipSystemSettingsHydrateRef,
    systemSettingsKvCooldownUntilRef,
    systemSettingsKvLatestRef,
    asistenciaKvLatestRef,
    invoicesHydratedFromKvRef,
    skipInvoicesHydrateRef,
    invoicesKvCooldownUntilRef,
    invoicesKvLatestRef,
    requestsHydratedFromKvRef,
    skipRequestsHydrateRef,
    requestsKvCooldownUntilRef,
    requestsKvLatestRef,
    chartOfAccountsHydratedFromKvRef,
    skipChartOfAccountsHydrateRef,
    chartOfAccountsKvCooldownUntilRef,
    chartOfAccountsKvLatestRef,
    productsHydratedFromKvRef,
    skipProductsHydrateRef,
    productsKvCooldownUntilRef,
    productsKvLatestRef,
    rolesHydratedFromKvRef,
    skipRolesHydrateRef,
    rolesKvCooldownUntilRef,
    rolesKvLatestRef,
    usersHydratedFromKvRef,
    skipUsersHydrateRef,
    usersKvCooldownUntilRef,
    usersKvLatestRef,
    feeReceiptsHydratedFromKvRef,
    skipFeeReceiptsHydrateRef,
    feeReceiptsKvCooldownUntilRef,
    feeReceiptsKvLatestRef,
    alertThresholdsHydratedFromKvRef,
    skipAlertThresholdsHydrateRef,
    alertThresholdsKvCooldownUntilRef,
    alertThresholdsKvLatestRef,
    themeHydratedFromKvRef,
    skipThemeHydrateRef,
    themeKvCooldownUntilRef,
    themeKvLatestRef,
    fleetHydratedFromKvRef,
    skipFleetHydrateRef,
    fleetKvCooldownUntilRef,
    fleetKvLatestRef,
    fleetSqlTimestampsRef,
    inventoryHydratedFromKvRef,
    skipInventoryHydrateRef,
    inventoryKvCooldownUntilRef,
    inventoryKvLatestRef,
    treasuryHydratedFromKvRef,
    skipTreasuryHydrateRef,
    treasuryKvCooldownUntilRef,
    treasuryInvoicesKvLatestRef,
    treasuryBankBalanceKvLatestRef,
    treasuryBankBalanceLoadedFromKvRef,
    treasuryPaidHistoryKvLatestRef,
    treasurySubscriptionsKvLatestRef,
    treasuryBankMovementsKvLatestRef,
    setIsAuthChecking,
    setCloudSyncPhase,
    setCanSaveUsers,
    setIsAuthenticated,
    setCurrentUser,
    setIsDataLoaded,
    setConfig,
    setSystemSettings,
    setTransactions,
    setInvoices,
    setProviders,
    setPettyCashTransactions,
    setUsers,
    setRoles,
    setFeeReceipts,
    setAlertThresholds,
    setChartOfAccounts,
    setProducts,
    setRequests,
    setTheme,
    setFleetDataset,
    setInventoryDataset,
    setTreasuryInvoices,
    setTreasuryBankBalance,
    setTreasuryPaidHistory,
    setTreasurySubscriptions,
    setTreasuryBankMovements,
    canWriteKv: canWriteAppKv,
    GUEST_USER,
    initialInvoices: DEMO_INITIAL_INVOICES,
    initialProducts: DEMO_INITIAL_PRODUCTS,
    initialRequests: DEMO_INITIAL_REQUESTS,
  });

  const getSqlRetryLatestSnapshot = useCallback(
    () => ({
      config: configKvLatestRef.current,
      systemSettings: systemSettingsKvLatestRef.current,
      theme: themeKvLatestRef.current,
      alertThresholds: alertThresholdsKvLatestRef.current,
      transactions: transactionsKvLatestRef.current,
      providers: providersKvLatestRef.current,
      pettyCash: pettyCashKvLatestRef.current,
      invoices: invoicesKvLatestRef.current,
      requests: requestsKvLatestRef.current,
      users: usersKvLatestRef.current,
      roles: rolesKvLatestRef.current,
      feeReceipts: feeReceiptsKvLatestRef.current,
      products: productsKvLatestRef.current,
      chartOfAccounts: chartOfAccountsKvLatestRef.current,
      treasuryInvoices: treasuryInvoicesKvLatestRef.current,
      treasuryBankBalance: treasuryBankBalanceKvLatestRef.current,
      treasuryPaidHistory: treasuryPaidHistoryKvLatestRef.current,
      treasurySubscriptions: treasurySubscriptionsKvLatestRef.current,
      treasuryBankMovements: treasuryBankMovementsKvLatestRef.current,
      fleet: fleetKvLatestRef.current,
      inventory: inventoryKvLatestRef.current,
      pettyCashMeta: pettyCashMetaKvLatestRef.current,
      asistencia: asistenciaKvLatestRef.current,
      reconciliation: getReconciliationRetrySnapshot(),
      alertReadState: getAlertReadRetrySnapshot(),
    }),
    []
  );

  const { processPendingSqlRetryQueue } = useSqlRetryProcessor({
    isDataLoaded,
    getLatestSnapshot: getSqlRetryLatestSnapshot,
    canWriteUsersRoles: isAdminAppUser(currentUser),
  });

  const { applyReadState, markAlertRead, markAllAlertsRead } = useAlertReadPersistence(isDataLoaded);

  useConfigPersistence({
    isDataLoaded,
    canPersistConfig: canWriteAppKv('settings:config'),
    config,
    hydratedRef: configHydratedFromKvRef,
    chainRef: configKvChainRef,
    latestRef: configKvLatestRef,
    cooldownUntilRef: configKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  });

  const { persistPettyCashNow } = usePettyCashTransactionsPersistence({
    isDataLoaded,
    transactions: pettyCashTransactions,
    setPettyCashTransactions,
    hydratedRef: pettyCashHydratedFromKvRef,
    skipHydrateRef: skipPettyCashHydrateRef,
    chainRef: pettyCashKvChainRef,
    latestRef: pettyCashKvLatestRef,
    cooldownUntilRef: pettyCashKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  });

  const { persistSystemSettingsNow, handlePersistSystemSettings } = useSystemSettingsPersistence({
    isDataLoaded,
    canPersistSystemSettings,
    systemSettings,
    setSystemSettings,
    hydratedRef: systemSettingsHydratedFromKvRef,
    skipHydrateRef: skipSystemSettingsHydrateRef,
    chainRef: systemSettingsKvChainRef,
    latestRef: systemSettingsKvLatestRef,
    cooldownUntilRef: systemSettingsKvCooldownUntilRef,
    pettyCashMetaLatestRef: pettyCashMetaKvLatestRef,
    pettyCashMetaChainRef: pettyCashMetaKvChainRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync: cloudSyncTrackerRef.current,
  });

  const { persistAsistenciaNow } = useAsistenciaPersistence({
    isDataLoaded,
    systemSettingsHydratedRef: systemSettingsHydratedFromKvRef,
    setSystemSettings,
    systemSettingsLatestRef: systemSettingsKvLatestRef,
    asistenciaLatestRef: asistenciaKvLatestRef,
    asistenciaChainRef: asistenciaKvChainRef,
    skipHydrateRef: skipSystemSettingsHydrateRef,
    cooldownUntilRef: systemSettingsKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  });

  usePettyCashMetaPersistence({
    isDataLoaded,
    systemSettingsHydratedRef: systemSettingsHydratedFromKvRef,
    systemSettings,
    pettyCashMetaLatestRef: pettyCashMetaKvLatestRef,
    pettyCashMetaChainRef: pettyCashMetaKvChainRef,
    cooldownUntilRef: systemSettingsKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync: cloudSyncTrackerRef.current,
  });

  const { persistTransactionsNow } = useTransactionsPersistence({
    isDataLoaded,
    canPersist: canWriteAppKv('data:transactions'),
    transactions,
    setTransactions,
    cloudHydrationDoneRef: transactionsCloudHydrationDoneRef,
    hydratedFromKvRef: transactionsHydratedFromKvRef,
    chainRef: transactionsKvChainRef,
    latestRef: transactionsKvLatestRef,
    cooldownUntilRef: transactionsKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  });

  const { handleUpdateProviders } = useProvidersPersistence({
    isDataLoaded,
    providers,
    setProviders,
    cloudHydrationDoneRef: providersCloudHydrationDoneRef,
    hydratedRef: providersHydratedFromKvRef,
    skipHydrateRef: skipProvidersHydrateRef,
    chainRef: providersKvChainRef,
    latestRef: providersKvLatestRef,
    cooldownUntilRef: providersKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  });

  const { persistUsersToCloud, handleUpdateRoles } = useUsersRolesPersistence({
    isDataLoaded,
    canSaveUsers,
    canWriteUsersRoles: isAdminAppUser(currentUser),
    users,
    roles,
    setUsers,
    setRoles,
    setCanSaveUsers,
    usersHydratedRef: usersHydratedFromKvRef,
    rolesHydratedRef: rolesHydratedFromKvRef,
    skipUsersHydrateRef,
    skipRolesHydrateRef,
    usersChainRef: usersKvChainRef,
    usersLatestRef: usersKvLatestRef,
    usersCooldownRef: usersKvCooldownUntilRef,
    rolesChainRef: rolesKvChainRef,
    rolesLatestRef: rolesKvLatestRef,
    rolesCooldownRef: rolesKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync: cloudSyncTrackerRef.current,
  });

  useOperationalDomainsPersistence({
    isDataLoaded,
    cloudSync: cloudSyncTrackerRef.current,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    canWriteKv: canWriteAppKv,
    invoices,
    invoicesRefs: {
      chainRef: invoicesKvChainRef,
      latestRef: invoicesKvLatestRef,
      cooldownUntilRef: invoicesKvCooldownUntilRef,
    },
    invoicesHydratedRef: invoicesHydratedFromKvRef,
    requests,
    requestsRefs: {
      chainRef: requestsKvChainRef,
      latestRef: requestsKvLatestRef,
      cooldownUntilRef: requestsKvCooldownUntilRef,
    },
    requestsHydratedRef: requestsHydratedFromKvRef,
    chartOfAccounts,
    chartRefs: {
      hydratedFromKvRef: chartOfAccountsHydratedFromKvRef,
      skipHydrateRef: skipChartOfAccountsHydrateRef,
      chainRef: chartOfAccountsKvChainRef,
      latestRef: chartOfAccountsKvLatestRef,
      cooldownUntilRef: chartOfAccountsKvCooldownUntilRef,
    },
    chartHydratedRef: chartOfAccountsHydratedFromKvRef,
    products,
    productsRefs: {
      chainRef: productsKvChainRef,
      latestRef: productsKvLatestRef,
      cooldownUntilRef: productsKvCooldownUntilRef,
    },
    productsHydratedRef: productsHydratedFromKvRef,
    feeReceipts,
    feeReceiptsRefs: {
      chainRef: feeReceiptsKvChainRef,
      latestRef: feeReceiptsKvLatestRef,
      cooldownUntilRef: feeReceiptsKvCooldownUntilRef,
    },
    feeReceiptsHydratedRef: feeReceiptsHydratedFromKvRef,
    alertThresholds,
    alertRefs: {
      chainRef: alertThresholdsKvChainRef,
      latestRef: alertThresholdsKvLatestRef,
      cooldownUntilRef: alertThresholdsKvCooldownUntilRef,
    },
    alertHydratedRef: alertThresholdsHydratedFromKvRef,
    theme,
    themeRefs: {
      chainRef: themeKvChainRef,
      latestRef: themeKvLatestRef,
      cooldownUntilRef: themeKvCooldownUntilRef,
    },
    themeHydratedRef: themeHydratedFromKvRef,
    treasuryInvoices,
    treasuryInvoicesRefs: {
      chainRef: treasuryInvoicesKvChainRef,
      latestRef: treasuryInvoicesKvLatestRef,
      cooldownUntilRef: treasuryKvCooldownUntilRef,
    },
    treasuryBankBalance,
    treasuryBankBalanceRefs: {
      chainRef: treasuryBankBalanceKvChainRef,
      latestRef: treasuryBankBalanceKvLatestRef,
      cooldownUntilRef: treasuryKvCooldownUntilRef,
    },
    treasuryPaidHistory,
    treasuryPaidHistoryRefs: {
      chainRef: treasuryPaidHistoryKvChainRef,
      latestRef: treasuryPaidHistoryKvLatestRef,
      cooldownUntilRef: treasuryKvCooldownUntilRef,
    },
    treasurySubscriptions,
    treasurySubscriptionsRefs: {
      chainRef: treasurySubscriptionsKvChainRef,
      latestRef: treasurySubscriptionsKvLatestRef,
      cooldownUntilRef: treasuryKvCooldownUntilRef,
    },
    treasuryBankMovements,
    treasuryBankMovementsRefs: {
      chainRef: treasuryBankMovementsKvChainRef,
      latestRef: treasuryBankMovementsKvLatestRef,
      cooldownUntilRef: treasuryKvCooldownUntilRef,
    },
    treasuryHydratedRef: treasuryHydratedFromKvRef,
    treasuryBankBalanceLoadedRef: treasuryBankBalanceLoadedFromKvRef,
  });

  const { persistFleetNow, persistFleetChecklistNow, handleFleetDatasetUpdate } = useFleetPersistence({
    isDataLoaded,
    canPersist: canWriteAppKv('data:fleet'),
    fleetDataset,
    setFleetDataset,
    hydratedRef: fleetHydratedFromKvRef,
    skipHydrateRef: skipFleetHydrateRef,
    chainRef: fleetKvChainRef,
    latestRef: fleetKvLatestRef,
    cooldownUntilRef: fleetKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync: cloudSyncTrackerRef.current,
    sqlTimestampsRef: fleetSqlTimestampsRef,
  });

  const { persistInventoryNow, handleInventoryDatasetUpdate } = useInventoryPersistence({
    isDataLoaded,
    canPersist: canWriteAppKv('data:inventory'),
    inventoryDataset,
    setInventoryDataset,
    hydratedRef: inventoryHydratedFromKvRef,
    skipHydrateRef: skipInventoryHydrateRef,
    chainRef: inventoryKvChainRef,
    latestRef: inventoryKvLatestRef,
    cooldownUntilRef: inventoryKvCooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync: cloudSyncTrackerRef.current,
  });

  const handleProductsUpdate = useCallback(
    async (next: Product[], successMessage?: string): Promise<boolean> => {
      const prevRef = productsKvLatestRef.current;
      const ok = await persistAppKvDomainNow({
        kvKey: 'data:products',
        payload: next,
        refs: {
          hydratedFromKvRef: productsHydratedFromKvRef,
          skipHydrateRef: skipProductsHydrateRef,
          cooldownUntilRef: productsKvCooldownUntilRef,
          chainRef: productsKvChainRef,
          latestRef: productsKvLatestRef,
        },
        kvApplyGenerationRef,
        lastSaveErrorAtRef,
        cloudSync: cloudSyncTrackerRef.current,
        errorMessage:
          'No se pudo guardar el catálogo de productos en la nube. Revisa sesión/red y vuelve a intentar.',
        successMessage,
        isDataLoaded,
        hydratedRef: productsHydratedFromKvRef,
      });
      if (ok) {
        setProducts(next);
      } else {
        productsKvLatestRef.current = prevRef;
      }
      return ok;
    },
    [isDataLoaded]
  );

  const handleInvoicesUpdate = useCallback((next: InvoiceDraft[]) => {
    invoicesKvLatestRef.current = next;
    setInvoices(next);
  }, []);

  const handleRequestsUpdate = useCallback((next: PurchaseRequest[]) => {
    requestsKvLatestRef.current = next;
    setRequests(next);
  }, []);

  const handleFeeReceiptsUpdate = useCallback((next: FeeReceiptGlobal[]) => {
    const normalized = next.map((r) => ({
      ...r,
      issueDate: r.issueDate instanceof Date ? r.issueDate : new Date(r.issueDate),
      dueDate: r.dueDate instanceof Date ? r.dueDate : new Date(r.dueDate),
      paymentRequestedAt: r.paymentRequestedAt
        ? r.paymentRequestedAt instanceof Date
          ? r.paymentRequestedAt
          : new Date(r.paymentRequestedAt)
        : undefined,
      paymentDate: r.paymentDate
        ? r.paymentDate instanceof Date
          ? r.paymentDate
          : new Date(r.paymentDate)
        : undefined,
    }));
    feeReceiptsKvLatestRef.current = normalized;
    setFeeReceipts(normalized);
  }, []);

  const handleTreasuryInvoicesUpdate = useCallback((next: any[]) => {
    const normalized = normalizeTreasuryInvoices(next);
    treasuryInvoicesKvLatestRef.current = normalized;
    setTreasuryInvoices(normalized);
  }, []);

  const handleTreasuryBankBalanceUpdate = useCallback((next: number | undefined) => {
    treasuryBankBalanceLoadedFromKvRef.current = true;
    treasuryBankBalanceKvLatestRef.current = next;
    setTreasuryBankBalance(next);
  }, []);

  const handleTreasuryPaidHistoryUpdate = useCallback((next: any[]) => {
    const normalized = normalizeTreasuryInvoices(next);
    treasuryPaidHistoryKvLatestRef.current = normalized;
    setTreasuryPaidHistory(normalized);
  }, []);

  const handleTreasurySubscriptionsUpdate = useCallback((next: TreasurySubscription[]) => {
    const normalized = normalizeTreasurySubscriptions(next);
    treasurySubscriptionsKvLatestRef.current = normalized;
    setTreasurySubscriptions(normalized);
  }, []);

  const handleTreasuryBankMovementsUpdate = useCallback((next: BankMovement[]) => {
    const normalized = normalizeTreasuryBankMovements(next);
    treasuryBankMovementsKvLatestRef.current = normalized;
    setTreasuryBankMovements(normalized);
  }, []);

  const handleChartOfAccountsUpdate = useCallback(
    async (next: ChartOfAccountEntry[], successMessage?: string): Promise<boolean> => {
      setChartOfAccounts(next);
      chartOfAccountsKvLatestRef.current = next;
      return persistAppKvDomainNow({
        kvKey: 'data:chartOfAccounts',
        payload: next,
        refs: {
          hydratedFromKvRef: chartOfAccountsHydratedFromKvRef,
          skipHydrateRef: skipChartOfAccountsHydrateRef,
          cooldownUntilRef: chartOfAccountsKvCooldownUntilRef,
          chainRef: chartOfAccountsKvChainRef,
          latestRef: chartOfAccountsKvLatestRef,
        },
        kvApplyGenerationRef,
        lastSaveErrorAtRef,
        cloudSync: cloudSyncTrackerRef.current,
        errorMessage:
          'No se pudo guardar el plan de cuentas en la nube. Revisa sesión/red y vuelve a intentar.',
        successMessage,
        isDataLoaded,
        hydratedRef: chartOfAccountsHydratedFromKvRef,
      });
    },
    [isDataLoaded]
  );

  const applyRemoteKvRef = useRef<((key: string, value: unknown) => boolean) | null>(null);
  const remoteKvToastLastAtRef = useRef(0);

  applyRemoteKvRef.current = (key: string, value: unknown): boolean => {
    if (!isDataLoaded || signingOutRef.current) return false;
    if (key === 'maintenance:transactionsClearedAt') return false;

    let applied = false;
    /** Poll frecuente de caja chica: no molestar con toast en cada ciclo. */
    const quietRemoteToastKeys = new Set<string>([
      'data:pettyCash',
      PETTY_CASH_META_KV_KEY,
      PETTY_CASH_PRINT_COUNTERS_KV_KEY,
    ]);

    const finish = (): boolean => {
      if (!applied) return false;
      markCrossTabEchoWindow(key);
      const now = Date.now();
      if (
        !quietRemoteToastKeys.has(key) &&
        now - remoteKvToastLastAtRef.current >= 4000
      ) {
        remoteKvToastLastAtRef.current = now;
        toast.info(
          isRestBackend() ? 'Datos actualizados desde el servidor' : 'Actualizado desde otra pestaña',
          {
            description: kvKeyDisplayLabel(key),
            duration: 2500,
          }
        );
      }
      cloudSyncErrorRef.current = false;
      setCloudSyncPhase('synced');
      return true;
    };

    switch (key) {
      case 'settings:config': {
        if (PRODUCTION_USE_SQL) return false;
        if (!configHydratedFromKvRef.current) return false;
        const next = mergeConfigStructure(value as ConfigStructure);
        if (kvPayloadsEqual(configKvLatestRef.current, next)) return false;
        configKvLatestRef.current = next;
        configKvCooldownUntilRef.current = Date.now() + CONFIG_KV_COOLDOWN_MS;
        setConfig(next);
        applied = true;
        break;
      }
      case 'settings:system': {
        if (PRODUCTION_USE_SQL) return false;
        if (!systemSettingsHydratedFromKvRef.current) return false;
        const base = mergeSystemSettings(
          value as Partial<SystemSettings>,
          systemSettingsKvLatestRef.current
        );
        const withMeta = mergePettyCashMetaIntoSettings(
          base,
          pettyCashMetaKvLatestRef.current
        );
        const merged = mergePrintCountersIntoSettings(
          withMeta,
          pettyCashPrintCountersLatestRef.current
        );
        if (kvPayloadsEqual(systemSettingsKvLatestRef.current, merged)) return false;
        systemSettingsKvLatestRef.current = merged;
        systemSettingsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setSystemSettings(merged);
        applied = true;
        break;
      }
      case PETTY_CASH_PRINT_COUNTERS_KV_KEY: {
        if (!systemSettingsHydratedFromKvRef.current) return false;
        if (skipPettyCashPrintCountersHydrateRef.current) return false;
        if (Date.now() < pettyCashPrintCountersCooldownUntilRef.current) return false;
        const remoteCounters = normalizePettyCashPrintCounters(value);
        const mergedCounters = mergePettyCashPrintCountersMax(
          pettyCashPrintCountersLatestRef.current,
          remoteCounters
        );
        if (kvPayloadsEqual(pettyCashPrintCountersLatestRef.current, mergedCounters)) return false;
        pettyCashPrintCountersLatestRef.current = mergedCounters;
        const baseSettings = systemSettingsKvLatestRef.current;
        const nextSettings = mergePrintCountersIntoSettings(baseSettings, mergedCounters);
        if (kvPayloadsEqual(baseSettings, nextSettings)) return false;
        systemSettingsKvLatestRef.current = nextSettings;
        setSystemSettings(nextSettings);
        applied = true;
        break;
      }
      case PETTY_CASH_META_KV_KEY: {
        if (!systemSettingsHydratedFromKvRef.current) return false;
        if (Date.now() < systemSettingsKvCooldownUntilRef.current) return false;
        // Usar latestRef (no el prev de React): un setState stale pisaba accounting
        // (cuentas Cashback / IGV) justo después de asignarlas en Contabilidad.
        const baseSettings = systemSettingsKvLatestRef.current;
        const next = applyPettyCashMetaRemoteUpdate(
          baseSettings,
          value,
          pettyCashMetaKvLatestRef,
          {
            transactions: pettyCashKvLatestRef.current,
            users: usersKvLatestRef.current,
            globalFundLimit: baseSettings.pettyCash?.totalFundLimit,
          }
        );
        if (!next) return false;
        if (kvPayloadsEqual(baseSettings, next)) return false;
        systemSettingsKvLatestRef.current = next;
        systemSettingsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setSystemSettings(next);
        applied = true;
        break;
      }
      case 'settings:theme': {
        if (PRODUCTION_USE_SQL || isRestBackend()) return false;
        if (!themeHydratedFromKvRef.current) return false;
        if (value !== 'dark' && value !== 'light') return false;
        if (kvPayloadsEqual(themeKvLatestRef.current, value)) return false;
        themeKvLatestRef.current = value;
        themeKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        markCrossTabEchoWindow(key);
        persistAndApplyTheme(value);
        setTheme(value);
        applied = true;
        break;
      }
      case 'settings:alertThresholds': {
        if (PRODUCTION_USE_SQL) return false;
        if (!alertThresholdsHydratedFromKvRef.current) return false;
        const next = value as AlertThresholds;
        if (kvPayloadsEqual(alertThresholdsKvLatestRef.current, next)) return false;
        alertThresholdsKvLatestRef.current = next;
        alertThresholdsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setAlertThresholds(next);
        applied = true;
        break;
      }
      case 'data:transactions': {
        if (!transactionsCloudHydrationDoneRef.current) return false;
        if (TRANSACTIONS_USE_SQL) return false;
        if (Date.now() < transactionsKvCooldownUntilRef.current) return false;
        const remote = Array.isArray(value) ? hydrateTransactions(value) : [];
        const unique = Array.from(new Map(remote.map((t) => [t.id, t])).values());
        if (kvPayloadsEqual(transactionsKvLatestRef.current, unique)) return false;
        transactionsKvLatestRef.current = unique;
        transactionsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTransactions(unique);
        transactionsHydratedFromKvRef.current = true;
        applied = true;
        break;
      }
      case 'data:invoices': {
        if (PRODUCTION_USE_SQL) return false;
        if (!invoicesHydratedFromKvRef.current) return false;
        const unique = Array.isArray(value)
          ? (Array.from(
              new Map((value as InvoiceDraft[]).map((i) => [i.id, i])).values()
            ) as InvoiceDraft[])
          : [];
        if (kvPayloadsEqual(invoicesKvLatestRef.current, unique)) return false;
        invoicesKvLatestRef.current = unique;
        invoicesKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setInvoices(unique);
        applied = true;
        break;
      }
      case 'data:providers': {
        if (PRODUCTION_USE_SQL) return false;
        if (!providersHydratedFromKvRef.current) return false;
        const list = Array.isArray(value)
          ? (Array.from(new Map((value as Provider[]).map((p) => [p.id, p])).values()) as Provider[])
          : [];
        if (kvPayloadsEqual(providersKvLatestRef.current, list)) return false;
        providersKvLatestRef.current = list;
        providersKvCooldownUntilRef.current = Date.now() + PROVIDERS_KV_COOLDOWN_MS;
        setProviders(list);
        applied = true;
        break;
      }
      case 'data:products': {
        if (PRODUCTION_USE_SQL) return false;
        if (!productsHydratedFromKvRef.current) return false;
        const unique = Array.isArray(value)
          ? (Array.from(
              new Map((value as Product[]).map((p) => [p.id, p])).values()
            ) as Product[])
          : [];
        const mapped = unique.map((p) => ({
          ...p,
          createdAt: p.createdAt instanceof Date ? p.createdAt : new Date(p.createdAt),
          updatedAt: p.updatedAt instanceof Date ? p.updatedAt : new Date(p.updatedAt),
        }));
        if (kvPayloadsEqual(productsKvLatestRef.current, mapped)) return false;
        productsKvLatestRef.current = mapped;
        productsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setProducts(mapped);
        applied = true;
        break;
      }
      case 'data:requests': {
        if (PRODUCTION_USE_SQL) return false;
        if (!requestsHydratedFromKvRef.current) return false;
        const unique = Array.isArray(value)
          ? (Array.from(
              new Map((value as PurchaseRequest[]).map((r) => [r.id, r])).values()
            ) as PurchaseRequest[])
          : [];
        if (kvPayloadsEqual(requestsKvLatestRef.current, unique)) return false;
        requestsKvLatestRef.current = unique;
        requestsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setRequests(unique);
        applied = true;
        break;
      }
      case 'data:pettyCash': {
        if (PRODUCTION_USE_SQL) return false;
        if (!pettyCashHydratedFromKvRef.current) return false;
        const ptx = Array.isArray(value) ? (value as PettyCashTransaction[]) : [];
        const mapped = ptx.map((t) => ({
          ...t,
          date: parseTransactionDate(t.date),
          documentDate:
            t.documentDate != null ? parseTransactionDate(t.documentDate) : undefined,
        }));
        // Mismo guard que Realtime SQL: no pisar con [] ni durante cooldown post-guardado.
        if (
          !shouldApplyListRemoteSnapshot(
            pettyCashKvLatestRef.current,
            mapped,
            pettyCashKvCooldownUntilRef.current
          )
        ) {
          return false;
        }
        pettyCashKvLatestRef.current = mapped;
        pettyCashKvCooldownUntilRef.current = Date.now() + PETTY_CASH_KV_COOLDOWN_MS;
        setPettyCashTransactions(mapped);
        applied = true;
        break;
      }
      case 'data:users': {
        if (PRODUCTION_USE_SQL && !usersAdminReloadRef.current) return false;
        if (!canSaveUsers || !usersHydratedFromKvRef.current || !Array.isArray(value)) return false;
        let list = dedupeUsersByEmail(value as User[]);
        list = applySuperAdminRoleFromConfig(list);
        if (kvPayloadsEqual(usersKvLatestRef.current, list)) return false;
        usersKvLatestRef.current = list;
        usersKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setUsers(list);
        const em = currentUser.email?.trim().toLowerCase();
        if (em || currentUser.id) {
          const row = resolveCurrentUserRow(list, em, currentUser.id);
          if (row) setCurrentUser(row);
        }
        applied = true;
        break;
      }
      case 'data:roles': {
        if (PRODUCTION_USE_SQL && !usersAdminReloadRef.current) return false;
        if (!rolesHydratedFromKvRef.current) return false;
        const merged = mergeRolesWithDefaults(Array.isArray(value) ? (value as Role[]) : []);
        if (kvPayloadsEqual(rolesKvLatestRef.current, merged)) return false;
        rolesKvLatestRef.current = merged;
        rolesKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setRoles(merged);
        applied = true;
        break;
      }
      case 'data:feeReceipts': {
        if (PRODUCTION_USE_SQL) return false;
        if (!feeReceiptsHydratedFromKvRef.current) return false;
        const list = (Array.isArray(value) ? value : []).map((row) => {
          const r = row as FeeReceiptGlobal;
          return {
            ...r,
            issueDate: r.issueDate instanceof Date ? r.issueDate : new Date(r.issueDate),
            dueDate: r.dueDate instanceof Date ? r.dueDate : new Date(r.dueDate),
            paymentRequestedAt: r.paymentRequestedAt
              ? r.paymentRequestedAt instanceof Date
                ? r.paymentRequestedAt
                : new Date(r.paymentRequestedAt)
              : undefined,
            paymentDate: r.paymentDate
              ? r.paymentDate instanceof Date
                ? r.paymentDate
                : new Date(r.paymentDate)
              : undefined,
          };
        });
        if (kvPayloadsEqual(feeReceiptsKvLatestRef.current, list)) return false;
        feeReceiptsKvLatestRef.current = list;
        feeReceiptsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setFeeReceipts(list);
        applied = true;
        break;
      }
      case 'data:treasuryInvoices': {
        if (PRODUCTION_USE_SQL) return false;
        if (!treasuryHydratedFromKvRef.current) return false;
        const list = normalizeTreasuryInvoices(value);
        if (kvPayloadsEqual(treasuryInvoicesKvLatestRef.current, list)) return false;
        treasuryInvoicesKvLatestRef.current = list;
        treasuryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTreasuryInvoices(list);
        applied = true;
        break;
      }
      case 'data:treasuryBankBalance': {
        if (PRODUCTION_USE_SQL) return false;
        if (!treasuryBankBalanceLoadedFromKvRef.current && !treasuryHydratedFromKvRef.current) return false;
        const bal =
          value !== undefined && value !== null ? Number(value) : undefined;
        if (kvPayloadsEqual(treasuryBankBalanceKvLatestRef.current, bal)) return false;
        treasuryBankBalanceKvLatestRef.current = bal;
        treasuryBankBalanceLoadedFromKvRef.current = true;
        treasuryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTreasuryBankBalance(bal);
        applied = true;
        break;
      }
      case 'data:treasuryPaidHistory': {
        if (PRODUCTION_USE_SQL) return false;
        if (!treasuryHydratedFromKvRef.current) return false;
        const list = normalizeTreasuryInvoices(value);
        if (kvPayloadsEqual(treasuryPaidHistoryKvLatestRef.current, list)) return false;
        treasuryPaidHistoryKvLatestRef.current = list;
        treasuryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTreasuryPaidHistory(list);
        applied = true;
        break;
      }
      case 'data:treasurySubscriptions': {
        if (PRODUCTION_USE_SQL) return false;
        if (!treasuryHydratedFromKvRef.current) return false;
        const list = normalizeTreasurySubscriptions(value);
        if (kvPayloadsEqual(treasurySubscriptionsKvLatestRef.current, list)) return false;
        treasurySubscriptionsKvLatestRef.current = list;
        treasuryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTreasurySubscriptions(list);
        applied = true;
        break;
      }
      case 'data:treasuryBankMovements': {
        if (PRODUCTION_USE_SQL) return false;
        if (!treasuryHydratedFromKvRef.current) return false;
        const list = normalizeTreasuryBankMovements(value);
        if (kvPayloadsEqual(treasuryBankMovementsKvLatestRef.current, list)) return false;
        treasuryBankMovementsKvLatestRef.current = list;
        treasuryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setTreasuryBankMovements(list);
        applied = true;
        break;
      }
      case 'data:fleet': {
        if (FLEET_USE_SQL) return false;
        if (!fleetHydratedFromKvRef.current) return false;
        if (Date.now() < fleetKvCooldownUntilRef.current) return false;
        const next = normalizeFleetDataset(value as Partial<FleetDataset>);
        if (kvPayloadsEqual(fleetKvLatestRef.current, next)) return false;
        fleetKvLatestRef.current = next;
        fleetKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setFleetDataset(next);
        applied = true;
        break;
      }
      case 'data:inventory': {
        if (INVENTORY_USE_SQL) return false;
        if (!inventoryHydratedFromKvRef.current) return false;
        if (Date.now() < inventoryKvCooldownUntilRef.current) return false;
        const next = normalizeInventoryDataset(value as Partial<InventoryDataset>);
        if (kvPayloadsEqual(inventoryKvLatestRef.current, next)) return false;
        inventoryKvLatestRef.current = next;
        inventoryKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setInventoryDataset(next);
        applied = true;
        break;
      }
      case 'data:chartOfAccounts': {
        if (PRODUCTION_USE_SQL) return false;
        if (!chartOfAccountsHydratedFromKvRef.current) return false;
        const list = Array.isArray(value) ? (value as ChartOfAccountEntry[]) : [];
        if (kvPayloadsEqual(chartOfAccountsKvLatestRef.current, list)) return false;
        chartOfAccountsKvLatestRef.current = list;
        chartOfAccountsKvCooldownUntilRef.current = Date.now() + KV_DOMAIN_COOLDOWN_MS;
        setChartOfAccounts(list);
        applied = true;
        break;
      }
      case 'data:reconciliation': {
        applyReconciliationRemote(value);
        applied = true;
        break;
      }
      case 'settings:alertReadState': {
        applyAlertReadRemote(value);
        applied = true;
        break;
      }
      default:
        return false;
    }

    return finish();
  };

  useKvCrossTabSync(isAuthenticated && isDataLoaded, applyRemoteKvRef);
  useRestKvPollingSync(
    isAuthenticated && isDataLoaded && isRestBackend(),
    applyRemoteKvRef
  );

  // Mantener ref de correlativos alineada con settings hidratados / remotos.
  useEffect(() => {
    if (!systemSettingsHydratedFromKvRef.current) return;
    const fromSettings = mergePettyCashPrintCounters(systemSettings.pettyCash?.printCounters);
    pettyCashPrintCountersLatestRef.current = mergePettyCashPrintCountersMax(
      pettyCashPrintCountersLatestRef.current,
      fromSettings
    );
  }, [systemSettings.pettyCash?.printCounters]);

  const applyFleetRemoteRef = useRef<((dataset: FleetDataset) => void) | null>(null);
  const fleetRemoteToastLastAtRef = useRef(0);

  applyFleetRemoteRef.current = (dataset: FleetDataset) => {
    if (!isDataLoaded || signingOutRef.current || !fleetHydratedFromKvRef.current) return;
    const normalized = normalizeFleetDataset(dataset);
    if (
      !shouldApplyFleetRemoteSnapshot(
        fleetKvLatestRef.current,
        normalized,
        fleetKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    if (kvPayloadsEqual(fleetKvLatestRef.current, normalized)) return;
    const merged = mergeFleetRemoteIntoLocal(fleetKvLatestRef.current, normalized);
    if (kvPayloadsEqual(fleetKvLatestRef.current, merged)) return;
    fleetKvLatestRef.current = merged;
    if (!FLEET_USE_SQL) markCrossTabEchoWindow('data:fleet');
    fleetKvCooldownUntilRef.current = Date.now() + FLEET_REMOTE_COOLDOWN_MS;
    setFleetDataset(merged);
    const now = Date.now();
    if (now - fleetRemoteToastLastAtRef.current >= 4000) {
      fleetRemoteToastLastAtRef.current = now;
      toast.info('Flota actualizada desde la nube', { duration: 2500 });
    }
    cloudSyncErrorRef.current = false;
    setCloudSyncPhase('synced');
  };

  useFleetRealtimeSync(
    isAuthenticated && isDataLoaded && FLEET_USE_SQL,
    applyFleetRemoteRef,
    fleetKvLatestRef,
    fleetKvCooldownUntilRef
  );

  const applyInventoryRemoteRef = useRef<((dataset: InventoryDataset) => void) | null>(null);
  const inventoryRemoteToastLastAtRef = useRef(0);

  applyInventoryRemoteRef.current = (dataset: InventoryDataset) => {
    if (!isDataLoaded || signingOutRef.current || !inventoryHydratedFromKvRef.current) return;
    const normalized = normalizeInventoryDataset(dataset);
    if (
      !shouldApplyInventoryRemoteSnapshot(
        inventoryKvLatestRef.current,
        normalized,
        inventoryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    if (kvPayloadsEqual(inventoryKvLatestRef.current, normalized)) return;
    inventoryKvLatestRef.current = normalized;
    markCrossTabEchoWindow('data:inventory');
    inventoryKvCooldownUntilRef.current = Date.now() + INVENTORY_REMOTE_COOLDOWN_MS;
    setInventoryDataset(normalized);
    const now = Date.now();
    if (now - inventoryRemoteToastLastAtRef.current >= 4000) {
      inventoryRemoteToastLastAtRef.current = now;
      toast.info('Inventario actualizado desde la nube', { duration: 2500 });
    }
    cloudSyncErrorRef.current = false;
    setCloudSyncPhase('synced');
  };

  useInventoryRealtimeSync(
    isAuthenticated && isDataLoaded && INVENTORY_USE_SQL,
    applyInventoryRemoteRef,
    inventoryKvLatestRef,
    inventoryKvCooldownUntilRef
  );

  const applyTransactionsRemoteRef = useRef<((items: Transaction[]) => void) | null>(null);
  applyTransactionsRemoteRef.current = (items: Transaction[]) => {
    if (!isDataLoaded || signingOutRef.current || !transactionsCloudHydrationDoneRef.current) return;
    const unique = Array.from(new Map(items.map((t) => [t.id, t])).values());
    if (
      !shouldApplyTransactionsRemoteSnapshot(
        transactionsKvLatestRef.current,
        unique,
        transactionsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    if (kvPayloadsEqual(transactionsKvLatestRef.current, unique)) return;
    transactionsKvLatestRef.current = unique;
    transactionsKvCooldownUntilRef.current = Date.now() + TRANSACTIONS_REMOTE_COOLDOWN_MS;
    setTransactions(unique);
    cloudSyncErrorRef.current = false;
    setCloudSyncPhase('synced');
  };

  useTransactionsRealtimeSync(
    isAuthenticated && isDataLoaded && TRANSACTIONS_USE_SQL,
    applyTransactionsRemoteRef,
    transactionsKvLatestRef,
    transactionsKvCooldownUntilRef
  );

  const applyProvidersRemoteRef = useRef<((items: Provider[]) => void) | null>(null);
  applyProvidersRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !providersHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        providersKvLatestRef.current,
        items,
        providersKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    providersKvLatestRef.current = items;
    providersKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setProviders(items);
  };

  const applyPettyCashRemoteRef = useRef<((items: PettyCashTransaction[]) => void) | null>(null);
  applyPettyCashRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !pettyCashHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        pettyCashKvLatestRef.current,
        items,
        pettyCashKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    pettyCashKvLatestRef.current = items;
    pettyCashKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setPettyCashTransactions(items);
    setSystemSettings((prev) => {
      const reconciled = reconcilePettyCashMeta({
        meta: pettyCashMetaKvLatestRef.current,
        transactions: items,
        users: usersKvLatestRef.current,
        globalFundLimit: prev.pettyCash?.totalFundLimit ?? 1000,
      });
      if (kvPayloadsEqual(pettyCashMetaKvLatestRef.current, reconciled)) return prev;
      pettyCashMetaKvLatestRef.current = reconciled;
      const next = mergePettyCashMetaIntoSettings(prev, reconciled);
      systemSettingsKvLatestRef.current = next;
      return next;
    });
  };

  const applyInvoicesRemoteRef = useRef<((items: InvoiceDraft[]) => void) | null>(null);
  applyInvoicesRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !invoicesHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        invoicesKvLatestRef.current,
        items,
        invoicesKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    invoicesKvLatestRef.current = items;
    invoicesKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setInvoices(items);
  };

  const applyRequestsRemoteRef = useRef<((items: PurchaseRequest[]) => void) | null>(null);
  applyRequestsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !requestsHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        requestsKvLatestRef.current,
        items,
        requestsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    requestsKvLatestRef.current = items;
    requestsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setRequests(items);
  };

  const applyUsersRemoteRef = useRef<((items: User[]) => void) | null>(null);
  applyUsersRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !usersHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        usersKvLatestRef.current,
        items,
        usersKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    usersKvLatestRef.current = items;
    usersKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setUsers(items);
  };

  const applyRolesRemoteRef = useRef<((items: Role[]) => void) | null>(null);
  applyRolesRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !rolesHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        rolesKvLatestRef.current,
        items,
        rolesKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    rolesKvLatestRef.current = items;
    rolesKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setRoles(items);
  };

  const applyProductsRemoteRef = useRef<((items: Product[]) => void) | null>(null);
  applyProductsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !productsHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        productsKvLatestRef.current,
        items,
        productsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    productsKvLatestRef.current = items;
    productsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setProducts(items);
  };

  const applyFeeReceiptsRemoteRef = useRef<((items: FeeReceiptGlobal[]) => void) | null>(null);
  applyFeeReceiptsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !feeReceiptsHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        feeReceiptsKvLatestRef.current,
        items,
        feeReceiptsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    feeReceiptsKvLatestRef.current = items;
    feeReceiptsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setFeeReceipts(items);
  };

  const applyChartRemoteRef = useRef<((items: ChartOfAccountEntry[]) => void) | null>(null);
  applyChartRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !chartOfAccountsHydratedFromKvRef.current) return;
    if (
      !shouldApplyListRemoteSnapshot(
        chartOfAccountsKvLatestRef.current,
        items,
        chartOfAccountsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    chartOfAccountsKvLatestRef.current = items;
    chartOfAccountsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setChartOfAccounts(items);
  };

  const applyConfigRemoteRef = useRef<((items: ConfigStructure) => void) | null>(null);
  applyConfigRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !configHydratedFromKvRef.current) return;
    const merged = mergeConfigStructure(items);
    if (
      !shouldApplyObjectRemoteSnapshot(
        configKvLatestRef.current,
        merged,
        configKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    configKvLatestRef.current = merged;
    configKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setConfig(merged);
  };

  const applySystemSettingsRemoteRef = useRef<((items: SystemSettings) => void) | null>(null);
  applySystemSettingsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !systemSettingsHydratedFromKvRef.current) return;
    const merged = mergeSystemSettingsSqlAndKv(
      items,
      systemSettingsKvLatestRef.current
    );
    if (
      !shouldApplyObjectRemoteSnapshot(
        systemSettingsKvLatestRef.current,
        merged,
        systemSettingsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    systemSettingsKvLatestRef.current = merged;
    asistenciaKvLatestRef.current = mergeAsistenciaSettings(merged.asistencia);
    pettyCashMetaKvLatestRef.current = extractPettyCashMeta(merged.pettyCash);
    systemSettingsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setSystemSettings(merged);
  };

  const applyPettyCashMetaRemoteRef = useRef<((items: SystemSettings) => void) | null>(null);
  applyPettyCashMetaRemoteRef.current = (items) => {
    applySystemSettingsRemoteRef.current?.(items);
  };

  const applyAlertThresholdsRemoteRef = useRef<((items: AlertThresholds) => void) | null>(null);
  applyAlertThresholdsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !alertThresholdsHydratedFromKvRef.current) return;
    if (
      !shouldApplyObjectRemoteSnapshot(
        alertThresholdsKvLatestRef.current,
        items,
        alertThresholdsKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    alertThresholdsKvLatestRef.current = items;
    alertThresholdsKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setAlertThresholds(items);
  };

  const applyThemeRemoteRef = useRef<((t: 'dark' | 'light') => void) | null>(null);
  applyThemeRemoteRef.current = (t) => {
    if (isRestBackend()) return;
    if (!isDataLoaded || signingOutRef.current || !themeHydratedFromKvRef.current) return;
    if (
      !shouldApplyValueRemoteSnapshot(themeKvLatestRef.current, t, themeKvCooldownUntilRef.current)
    ) {
      return;
    }
    themeKvLatestRef.current = t;
    themeKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    persistAndApplyTheme(t);
    setTheme(t);
  };

  const applyTreasuryInvoicesRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryInvoicesRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasuryInvoicesKvLatestRef.current;
    const remote = normalizeTreasuryInvoices(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryInvoicesKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryInvoices(remote);
  };

  const applyTreasuryBankBalanceRemoteRef = useRef<((v: number | undefined) => void) | null>(null);
  applyTreasuryBankBalanceRemoteRef.current = (v) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    if (
      !shouldApplyValueRemoteSnapshot(
        treasuryBankBalanceKvLatestRef.current,
        v,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryBankBalanceKvLatestRef.current = v;
    treasuryBankBalanceLoadedFromKvRef.current = true;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryBankBalance(v);
  };

  const applyTreasuryPaidHistoryRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryPaidHistoryRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasuryPaidHistoryKvLatestRef.current;
    const remote = normalizeTreasuryInvoices(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryPaidHistoryKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryPaidHistory(remote);
  };

  const applyTreasurySubscriptionsRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasurySubscriptionsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasurySubscriptionsKvLatestRef.current;
    const remote = normalizeTreasurySubscriptions(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasurySubscriptionsKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasurySubscriptions(remote);
  };

  const applyTreasuryBankMovementsRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryBankMovementsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasuryBankMovementsKvLatestRef.current;
    const remote = normalizeTreasuryBankMovements(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryBankMovementsKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryBankMovements(remote);
  };

  const applyReconciliationRealtimeRef = useRef<((value: unknown) => void) | null>(null);
  applyReconciliationRealtimeRef.current = (value) => {
    applyReconciliationRemote(value);
  };

  const applyAlertReadRealtimeRef = useRef<((value: unknown) => void) | null>(null);
  applyAlertReadRealtimeRef.current = (value) => {
    applyAlertReadRemote(value);
  };

  const productionRealtimeHandlers = useMemo(
    () => ({
      providers: applyProvidersRemoteRef,
      providersLatest: providersKvLatestRef,
      pettyCash: applyPettyCashRemoteRef,
      pettyCashLatest: pettyCashKvLatestRef,
      pettyCashMeta: applyPettyCashMetaRemoteRef,
      pettyCashMetaLatest: pettyCashMetaKvLatestRef,
      invoices: applyInvoicesRemoteRef,
      invoicesLatest: invoicesKvLatestRef,
      requests: applyRequestsRemoteRef,
      requestsLatest: requestsKvLatestRef,
      users: applyUsersRemoteRef,
      usersLatest: usersKvLatestRef,
      usersAdminReload: usersAdminReloadRef,
      authUserId: authUserIdRef,
      roles: applyRolesRemoteRef,
      rolesLatest: rolesKvLatestRef,
      products: applyProductsRemoteRef,
      productsLatest: productsKvLatestRef,
      feeReceipts: applyFeeReceiptsRemoteRef,
      feeReceiptsLatest: feeReceiptsKvLatestRef,
      chartOfAccounts: applyChartRemoteRef,
      chartOfAccountsLatest: chartOfAccountsKvLatestRef,
      config: applyConfigRemoteRef,
      configLatest: configKvLatestRef,
      systemSettings: applySystemSettingsRemoteRef,
      systemSettingsLatest: systemSettingsKvLatestRef,
      alertThresholds: applyAlertThresholdsRemoteRef,
      alertThresholdsLatest: alertThresholdsKvLatestRef,
      theme: applyThemeRemoteRef,
      themeLatest: themeKvLatestRef,
      treasuryInvoices: applyTreasuryInvoicesRemoteRef,
      treasuryInvoicesLatest: treasuryInvoicesKvLatestRef,
      treasuryBankBalance: applyTreasuryBankBalanceRemoteRef,
      treasuryBankBalanceLatest: treasuryBankBalanceKvLatestRef,
      treasuryPaidHistory: applyTreasuryPaidHistoryRemoteRef,
      treasuryPaidHistoryLatest: treasuryPaidHistoryKvLatestRef,
      treasurySubscriptions: applyTreasurySubscriptionsRemoteRef,
      treasurySubscriptionsLatest: treasurySubscriptionsKvLatestRef,
      treasuryBankMovements: applyTreasuryBankMovementsRemoteRef,
      treasuryBankMovementsLatest: treasuryBankMovementsKvLatestRef,
      reconciliation: applyReconciliationRealtimeRef,
      alertReadState: applyAlertReadRealtimeRef,
    }),
    []
  );

  usersAdminReloadRef.current = isAdminAppUser(currentUser);
  authUserIdRef.current = currentUser.id !== 'guest' ? currentUser.id : null;

  useProductionRealtimeSync(
    isAuthenticated && isDataLoaded && PRODUCTION_USE_SQL,
    productionRealtimeHandlers
  );

  const handleCloudSyncRetry = useCallback(async () => {
    cloudSyncErrorRef.current = false;
    resetKvSaveChains();
    try {
      await hydrateFromKvRef.current?.();
      await processPendingSqlRetryQueue(true);
    } catch (e) {
      console.warn('[GrooFlow] cloud sync retry', e);
      cloudSyncErrorRef.current = true;
      setCloudSyncPhase('error');
    }
  }, [processPendingSqlRetryQueue]);

  const releasePersistenceAfterIdle = useCallback(() => {
    if (cloudSyncPendingRef.current > 0) {
      console.warn('[GrooFlow] liberando indicador de nube tras volver a la pestaña');
      cloudSyncPendingRef.current = 0;
    }
    cloudSyncErrorRef.current = false;
    setCloudSyncPhase('synced');
    skipProvidersHydrateRef.current = false;
    skipTransactionsHydrateRef.current = false;
    skipPettyCashHydrateRef.current = false;
    skipConfigHydrateRef.current = false;
    skipFleetHydrateRef.current = false;
    skipInventoryHydrateRef.current = false;
    skipAlertThresholdsHydrateRef.current = false;
    skipChartOfAccountsHydrateRef.current = false;
    skipProductsHydrateRef.current = false;
    skipRolesHydrateRef.current = false;
    skipInvoicesHydrateRef.current = false;
    skipRequestsHydrateRef.current = false;
    skipFeeReceiptsHydrateRef.current = false;
    skipSystemSettingsHydrateRef.current = false;
    skipTreasuryHydrateRef.current = false;
    skipThemeHydrateRef.current = false;
    skipUsersHydrateRef.current = false;
  }, []);

  useSessionRecoveryOnFocus({
    enabled: isAuthenticated && isDataLoaded && APP_BACKEND === 'supabase',
    onRecover: releasePersistenceAfterIdle,
  });

  // --- ALERTS ENGINE (diferido al idle: no bloquea el hilo al hidratar datos) ---
  useEffect(() => {
    if (!isDataLoaded) return;
    let cancelled = false;
    void repository.kv.get<TurnosSettings>(TURNOS_SETTINGS_KV_KEY).then((raw) => {
      if (!cancelled) setTurnosSettingsForAlerts(mergeTurnosSettings(raw));
    });
    void repository.kv.get<RrhhSettings>(RRHH_SETTINGS_KV_KEY).then((raw) => {
      if (!cancelled) setRrhhSettingsForAlerts(mergeRrhhSettings(raw));
    });
    void repository.kv.get<UniformesSettings>(UNIFORMES_SETTINGS_KV_KEY).then((raw) => {
      if (!cancelled) setUniformesSettingsForAlerts(mergeUniformesSettings(raw));
    });
    return () => {
      cancelled = true;
    };
  }, [isDataLoaded]);

  useEffect(() => {
    if (!isDataLoaded) return;
    if (!['accounting', 'providers', 'pettycash'].includes(view)) return;
    if (chartOfAccountsHydratedFromKvRef.current) return;
    let cancelled = false;
    void repository.kv.get<ChartOfAccountEntry[]>('data:chartOfAccounts').then((raw) => {
      if (cancelled) return;
      const list = Array.isArray(raw) ? raw : [];
      chartOfAccountsKvLatestRef.current = list;
      chartOfAccountsHydratedFromKvRef.current = true;
      setChartOfAccounts(list);
    }).catch(() => {
      if (!cancelled) toast.error('No se pudo cargar el plan de cuentas.');
    });
    return () => {
      cancelled = true;
    };
  }, [isDataLoaded, view]);

  useEffect(() => {
    if (!isDataLoaded) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const newAlerts = generateAlerts({
        transactions,
        invoices,
        requests,
        pettyCash: pettyCashTransactions,
        users,
        thresholds: alertThresholds,
        fleetDataset,
        alertSources: goLiveAlertSources(),
        asistenciaSettings: systemSettings.asistencia,
        turnosSettings: turnosSettingsForAlerts,
        rrhhSettings: rrhhSettingsForAlerts,
        uniformesSettings: uniformesSettingsForAlerts,
      });
      setAlerts(applyReadState(filterAlertsForUser(newAlerts, currentUser?.id)));
    };
    let ricId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (typeof requestIdleCallback !== "undefined") {
      ricId = requestIdleCallback(run, { timeout: 1500 });
    } else {
      timeoutId = setTimeout(run, 1);
    }
    return () => {
      cancelled = true;
      if (ricId !== undefined) cancelIdleCallback(ricId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [
    transactions,
    invoices,
    requests,
    pettyCashTransactions,
    users,
    alertThresholds,
    fleetDataset,
    isDataLoaded,
    applyReadState,
    systemSettings.asistencia,
    turnosSettingsForAlerts,
    rrhhSettingsForAlerts,
    uniformesSettingsForAlerts,
    currentUser?.id,
  ]);

  const handleMarkAlertAsRead = (id: string) => {
    markAlertRead(id);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
  };

  const handleMarkAllAlertsAsRead = () => {
    setAlerts((prev) => {
      markAllAlertsRead(prev.map((a) => a.id));
      return prev.map((a) => ({ ...a, read: true }));
    });
  };


  useEffect(() => {
    persistAndApplyTheme(theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      persistAndApplyTheme(next);
      void repository.auth.setOwnTheme?.(next);
      return next;
    });
  };

  const handlePrevMonth = () =>
    setCurrentDate((prev) => subMonths(isValid(prev) ? prev : new Date(), 1));
  const handleNextMonth = () =>
    setCurrentDate((prev) => addMonths(isValid(prev) ? prev : new Date(), 1));

  /**
   * Tras signIn en LoginPage: SIGNED_IN ya dispara hydrateFromKv en Supabase.
   * Solo se usa en modo local/demo.
   */
  const handleLogin = () => {
    if (isSupabaseBackend()) return;
    void hydrateFromKvRef.current?.();
  };

  useEffect(() => {
    if (!isSupabaseBackend()) return;
    if (isPasswordRecoveryUrl()) setPasswordRecoveryMode(true);
    let unsub: (() => void) | undefined;
    let cancelled = false;
    void import('../../utils/supabase/client').then(({ supabase }) => {
      if (cancelled) return;
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryMode(true);
      });
      unsub = () => subscription.unsubscribe();
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  const handleLogout = async () => {
    signingOutRef.current = true;
    try {
      await Promise.race([
        flushKvSaveChains([
          transactionsKvChainRef,
          providersKvChainRef,
          pettyCashKvChainRef,
          pettyCashMetaKvChainRef,
          fleetKvChainRef,
          inventoryKvChainRef,
          configKvChainRef,
          invoicesKvChainRef,
          requestsKvChainRef,
          usersKvChainRef,
          rolesKvChainRef,
          systemSettingsKvChainRef,
          asistenciaKvChainRef,
          productsKvChainRef,
          feeReceiptsKvChainRef,
          chartOfAccountsKvChainRef,
          alertThresholdsKvChainRef,
          themeKvChainRef,
          treasuryInvoicesKvChainRef,
          treasuryBankBalanceKvChainRef,
          treasuryPaidHistoryKvChainRef,
          treasurySubscriptionsKvChainRef,
          treasuryBankMovementsKvChainRef,
        ]),
        new Promise<KvSaveResult[]>((resolve) => setTimeout(() => resolve([]), 2000)),
      ]);
      await Promise.race([
        flushAllSqlSaveQueues(),
        new Promise<void>((resolve) => setTimeout(resolve, 2000)),
      ]);
    } catch (e) {
      console.warn('[GrooFlow] handleLogout flush:', e);
    }

    pendingHydrateRef.current = false;
    setIsAuthChecking(false);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('grooflow_local_session');
      window.sessionStorage.removeItem('grooflow_local_session_email');
    }
      const signOutWithTimeout = async () => {
        const backend = getGrooflowBackend();
        const signOut =
          backend === 'rest' || backend === 'local'
            ? repository.auth.signOut()
            : import('../../utils/supabase/client').then(({ supabase }) =>
                supabase.auth.signOut({ scope: 'global' })
              );
        await Promise.race([
          signOut,
          new Promise<void>((resolve) => setTimeout(resolve, 5000)),
        ]);
      };
      try {
        await signOutWithTimeout();
      } catch (e) {
        console.error('[GrooFlow] signOut', e);
      }
      try {
        const backend = getGrooflowBackend();
        if (backend === 'supabase') {
          const { supabase } = await import('../../utils/supabase/client');
          const {
            data: { session: still },
          } = await supabase.auth.getSession();
          if (still?.access_token) {
            await signOutWithTimeout();
          }
        }
      } catch {
        /* ignore */
      }
      cloudDataHydratedRef.current = false;
      providersCloudHydrationDoneRef.current = false;
      providersHydratedFromKvRef.current = false;
      pettyCashHydratedFromKvRef.current = false;
      providersKvCooldownUntilRef.current = 0;
      pettyCashKvCooldownUntilRef.current = 0;
      configHydratedFromKvRef.current = false;
      configKvCooldownUntilRef.current = 0;
      skipProvidersHydrateRef.current = false;
      skipPettyCashHydrateRef.current = false;
      skipConfigHydrateRef.current = false;
      resetAllKvDomainRefs();
      resetKvSaveChains();
      cloudSyncPendingRef.current = 0;
      cloudSyncErrorRef.current = false;
      setCloudSyncPhase('idle');
      setProviders(APP_BACKEND === 'local' ? DEMO_INITIAL_PROVIDERS : []);
      setPettyCashTransactions([]);
      setCanSaveUsers(true);
      setIsDataLoaded(false);
      setCurrentUser(GUEST_USER);
      setIsAuthenticated(false);
      clearCachedAppUser();
      setIsProfileOpen(false);
      signingOutRef.current = false;
      navigate(viewToPath('dashboard'), { replace: true });
  };

  const handleLogoutRef = useRef(handleLogout);
  handleLogoutRef.current = handleLogout;

  const syncUserAuthAccess = useCallback(async (user: User, enabled: boolean) => {
    const backend = getGrooflowBackend();
    if (backend === 'local') return true;
    const key = user.email?.trim() || user.id;
    if (!key || key === 'guest') return true;
    try {
      await repository.auth.setUserAuthEnabled(key, enabled);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo actualizar el acceso en Auth');
      return false;
    }
  }, []);

  useEffect(() => {
    if (currentUser.id && currentUser.id !== 'guest') {
      writeCachedAppUser(currentUser);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!isAuthenticated || currentUser.id === 'guest') return;
    const row =
      users.find((u) => u.id === currentUser.id) ??
      users.find(
        (u) =>
          currentUser.email &&
          (u.email || '').trim().toLowerCase() === currentUser.email!.trim().toLowerCase()
      );
    const blocked = isUserSessionBlocked(row ?? currentUser);
    if (!blocked) return;
    toast.error('Tu cuenta fue desactivada. Contacta al Administrador.');
    void handleLogoutRef.current();
  }, [isAuthenticated, currentUser, users]);

  useEffect(() => {
    setKvSessionFatalHandler(() => {
      void handleLogoutRef.current();
    });
    return () => setKvSessionFatalHandler(null);
  }, []);

  const handleSaveSedesCatalog = (result: SedesCatalogSaveResult) => {
    const fallback =
      result.entries.find((e) => e.enabled)?.name ??
      result.entries[0]?.name ??
      'Principal';
    const loc = (x?: string) => migrateLocationField(x, result, fallback);

    setSystemSettings((s) => ({ ...s, sedesCatalog: result.entries }));

    setUsers((prev) =>
      prev.map((u) => ({
        ...u,
        sedes: u.sedes?.map((sede) => result.renames[sede] ?? sede),
        location: u.location ? loc(u.location) ?? fallback : u.location,
      }))
    );

    setTransactions((prev) =>
      prev.map((t) => ({
        ...t,
        location: t.location ? loc(t.location) ?? fallback : t.location,
      }))
    );

    setInvoices((prev) =>
      prev.map((inv) => ({
        ...inv,
        location: inv.location ? loc(inv.location) ?? fallback : inv.location,
      }))
    );

    setRequests((prev) =>
      prev.map((r) => ({
        ...r,
        location: r.location ? loc(r.location) ?? fallback : r.location,
      }))
    );

    setPettyCashTransactions((prev) =>
      prev.map((tx) => ({
        ...tx,
        location: tx.location ? loc(tx.location) ?? fallback : tx.location,
      }))
    );

    setFeeReceipts((prev) =>
      prev.map((fr) => ({
        ...fr,
        location: fr.location ? loc(fr.location) ?? fallback : fr.location,
      }))
    );

    setProducts((prev) =>
      prev.map((product) => ({
        ...product,
        location: product.location ? loc(product.location) ?? fallback : product.location,
      }))
    );

    setTreasuryInvoices((prev) =>
      prev.map((row: { location?: string } & Record<string, unknown>) => ({
        ...row,
        location: row.location ? loc(row.location) ?? fallback : row.location,
      }))
    );

    setCurrentUser((cu) => ({
      ...cu,
      sedes: cu.sedes?.map((sede) => result.renames[sede] ?? sede),
      location: cu.location ? loc(cu.location) ?? fallback : cu.location,
    }));
  };

  const handleUpdateTransaction = async (updatedData: any) => {
     if (!editingTransaction) return;

     const updatedTx: Transaction = {
         ...editingTransaction,
         ...updatedData,
         amount: parseFloat(updatedData.amount),
         date: parseTransactionDate(updatedData.date),
         id: editingTransaction.id
     };

     const updatedList = transactions.map(t => t.id === updatedTx.id ? updatedTx : t);
     const ok = await persistTransactionsNow(updatedList, "Transacción actualizada correctamente");
     if (ok) {
       setIsEditDialogOpen(false);
       setEditingTransaction(null);
     }
  };

  const openEditDialog = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setIsEditDialogOpen(true);
  };

  const handleBulkDeleteTransactions = async (transactionIds: string[]) => {
    const ids = new Set(transactionIds);
    const next = transactions.filter((transaction) => !ids.has(transaction.id));
    const ok = await persistTransactionsNow(
      next,
      `${transactionIds.length} transacción(es) eliminada(s)`
    );
    if (ok) {
      void writeAuditLogLazy('transaction_bulk_delete', {
        entity: 'Transacciones',
        details: `Eliminó ${transactionIds.length} transacción(es)`,
        count: transactionIds.length,
      });
    }
  };

  const handleAddTransaction = async (data: any) => {
    const newTransaction: Transaction = {
      id: generateEntityId('tx'),
      amount: Number(data.amount),
      type: data.type as TransactionType,
      category: data.category as Category,
      subcategory: data.subcategory,
      concept: data.concept,
      description: data.description,
      date: parseTransactionDate(data.date),
      account: data.account || undefined,
      currency: data.currency || undefined,
      operation: data.operation || undefined,
      reference: data.reference || undefined,
      providerId: data.providerId,
      location: data.location || undefined,
      area: data.area || undefined,
    };
    const ok = await persistTransactionsNow(
      [newTransaction, ...transactions],
      'Transacción guardada correctamente'
    );
    if (ok) {
      void writeAuditLogLazy('transaction_create', {
        entity: 'Transacciones',
        details: `Creó transacción ${newTransaction.type} · S/ ${newTransaction.amount}`,
        transactionId: newTransaction.id,
      });
    }
    return ok;
  };

  const handleImportTransactions = async (newTransactions: Transaction[]) => {
    const ok = await persistTransactionsNow(
      [...newTransactions, ...transactions],
      `${newTransactions.length} transacción(es) importada(s) y guardada(s)`
    );
    if (ok && newTransactions.length > 0) {
      void writeAuditLogLazy('transaction_import', {
        entity: 'Transacciones',
        details: `Importó ${newTransactions.length} transacción(es)`,
        count: newTransactions.length,
      });
    }
  };

  const handleProjectTransactions = async (projectedTxs: Transaction[]) => {
     await persistTransactionsNow(
       [...transactions, ...projectedTxs],
       `${projectedTxs.length} transacciones proyectadas guardadas`
     );
  };

  const mergedTreasuryForCashflow = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const x of treasuryPaidHistory) {
      if (x && typeof x === "object" && "id" in x && (x as { id: unknown }).id != null) {
        m.set(String((x as { id: unknown }).id), x as Record<string, unknown>);
      }
    }
    for (const x of treasuryInvoices) {
      if (x && typeof x === "object" && "id" in x && (x as { id: unknown }).id != null) {
        m.set(String((x as { id: unknown }).id), x as Record<string, unknown>);
      }
    }
    return Array.from(m.values());
  }, [treasuryInvoices, treasuryPaidHistory]);

  const syncPrestamoToCashFlow = useCallback(
    async (prestamo: Prestamo) => {
      const base = transactionsKvLatestRef.current ?? transactions;
      const next = syncPrestamoCashFlowTransactions(base, prestamo);
      const enabled = prestamo.cashFlowSync === true && Boolean(prestamo.cashFlowConcept?.trim());
      const msg = enabled
        ? `Flujo de caja: ${prestamo.cuotas?.length ?? 0} cuota(s) del crédito N° ${prestamo.nroCredito}`
        : `Flujo de caja: egresos del crédito N° ${prestamo.nroCredito} desvinculados`;
      await persistTransactionsNow(next, msg);
    },
    [persistTransactionsNow, transactions]
  );

  const removePrestamoFromCashFlow = useCallback(
    async (prestamoId: string) => {
      const base = transactionsKvLatestRef.current ?? transactions;
      const next = removePrestamoCashFlowTransactions(base, prestamoId);
      if (next.length === base.length) return;
      await persistTransactionsNow(next, 'Egresos del préstamo quitados del flujo de caja');
    },
    [persistTransactionsNow, transactions]
  );

  const handleUpsertCashFlowCell = useCallback(
    async (payload: {
      category: string;
      subcategory?: string;
      concept?: string;
      type: TransactionType;
      date: Date;
      amount: number;
    }) => {
      const day = startOfDay(payload.date).getTime();
      const idx = transactions.findIndex((t) => {
        const td = startOfDay(parseTransactionDate(t.date)).getTime();
        return (
          t.category === payload.category &&
          (t.concept || "") === (payload.concept || "") &&
          (t.subcategory || "") === (payload.subcategory || "") &&
          t.type === payload.type &&
          td === day
        );
      });
      const next = [...transactions];
      let createdId: string | null = null;
      if (idx >= 0) {
        next[idx] = { ...next[idx]!, amount: payload.amount };
      } else {
        createdId = generateEntityId('cf');
        next.unshift({
          id: createdId,
          amount: payload.amount,
          type: payload.type,
          category: payload.category as Category,
          subcategory: payload.subcategory || undefined,
          concept: payload.concept || undefined,
          description: 'Proyección flujo (triple capa)',
          date: startOfDay(payload.date),
        });
      }
      const ok = await persistTransactionsNow(next, 'Valor guardado en transacciones');
      if (ok && createdId) {
        void writeAuditLogLazy('transaction_create', {
          entity: 'Flujo de caja',
          details: `Proyección en celda · S/ ${payload.amount}`,
          transactionId: createdId,
        });
      }
    },
    [persistTransactionsNow, transactions]
  );

  const handleDeleteTransaction = async (id: string) => {
    const removed = transactions.find((t) => t.id === id);
    const ok = await persistTransactionsNow(
      transactions.filter((t) => t.id !== id),
      'Transacción eliminada correctamente'
    );
    if (ok && removed) {
      void writeAuditLogLazy('transaction_delete', {
        entity: 'Transacción',
        details: `Eliminó: ${(removed.description || removed.category || id).slice(0, 120)}`,
        transactionId: id,
        amount: removed.amount,
        location: removed.location ?? null,
      });
    }
  };

  const handleDeleteInvoice = (id: string) => {
    setInvoices(prev => prev.filter(i => i.id !== id));
    toast.info("Factura eliminada desde auditoría");
  };

  const handleRegisterPayment = async (invoice: InvoiceDraft) => {
    // 1. Create the Transaction
    const newTransaction: Transaction = {
        id: `pay-${invoice.id}`,
        amount: invoice.total,
        type: 'expense',
        category: 'Insumos', // Default category, in real app should be selectable
        subcategory: 'Proveedores',
        description: `Pago Factura ${invoice.invoiceNumber} - ${invoice.provider}`,
        date: new Date(), // Paid today
    };

    await persistTransactionsNow([newTransaction, ...transactions]);

    // 2. Update Invoice Status
    setInvoices(prev => prev.map(inv => inv.id === invoice.id ? { ...inv, status: 'paid' } : inv));

    toast.success("Pago registrado correctamente", {
        description: `Se ha descontado S/${invoice.total} del flujo de caja.`
    });
  };

    const handleRequestStatusChange = (id: string, newStatus: RequestStatus, comment?: string) => {
        // Actualizar estado de la solicitud
        const reqIndex = requests.findIndex(r => r.id === id);
        if (reqIndex === -1) return;

        const req = requests[reqIndex];
        const updatedReq = { ...req, status: newStatus };

        // Si se aprueba, firmamos con el usuario actual
        if (newStatus === 'approved') {
            updatedReq.approverName = currentUser.name;
            updatedReq.approverInitials = currentUser.initials;
            updatedReq.approvalComment = comment;
        } else if (newStatus === 'rejected') {
            updatedReq.rejectionReason = comment;
        }

        const newRequests = [...requests];
        newRequests[reqIndex] = updatedReq;
        setRequests(newRequests);

        // Si se aprueba, crear la obligación de pago en Finanzas
        if (newStatus === 'approved') {
            if (req) {
                // Calcular fecha de vencimiento según la condición de pago
                const issueDate = new Date();
                const dueDate = req.paymentCondition === 'cash' 
                    ? issueDate 
                    : new Date(Date.now() + 86400000 * 30); // 30 días si es crédito
                
                // Incluir comentario en la descripción si existe
                const commentText = comment ? ` (Nota: ${comment})` : '';

                const newInvoice: InvoiceDraft = {
                    id: `inv-from-req-${req.id}`,
                    fileName: 'Generado desde Solicitud',
                    provider: req.providerName,
                    invoiceNumber: 'PENDIENTE', // Se actualizará cuando llegue la factura real
                    issueDate: format(issueDate, 'yyyy-MM-dd'),
                    dueDate: format(dueDate, 'yyyy-MM-dd'),
                    description: `[SOLICITUD APROBADA por ${currentUser.initials}] ${req.description}${commentText}`,
                    location: req.location,
                    subtotal: Number((req.amount / 1.18).toFixed(2)),
                    igv: Number((req.amount - (req.amount / 1.18)).toFixed(2)),
                    total: req.amount,
                    status: 'approved' // Ya nace aprobada para pago
                };
                setInvoices(prev => [...prev, newInvoice]);
                toast.success(`Solicitud aprobada por ${currentUser.name}`, {
                    description: `Vencimiento programado para: ${format(dueDate, 'dd/MM/yyyy')}`
                });
            }
        } else if (newStatus === 'rejected') {
            toast.info("Solicitud rechazada");
        }
    };

    const handleStressTest = async () => {
        if (!isStressTestEnabled()) {
          toast.error('El stress test está deshabilitado en este entorno.');
          return;
        }
        const { generateStressData } = await import("./utils/stressTestGenerator");
        const { transactions: newTx, invoices: newInv, users: newUsrs } = generateStressData();
        setTransactions((prev) => [...newTx, ...prev]);
        setInvoices((prev) => [...newInv, ...prev]);
        setUsers((prev) => [...prev, ...newUsrs]);

        toast.success("STRESS TEST COMPLETADO", {
            description: `Se han generado ${newTx.length} transacciones, ${newInv.length} facturas y ${newUsrs.length} usuarios.`,
        });
    };

    const handleResetData = async () => {
      const email = currentUser.email?.trim().toLowerCase();
      const canReset =
        currentUser.role === 'super_admin' ||
        !!(email && getSuperAdminEmails().has(email));
      if (!canReset) {
        toast.error('Solo super administradores pueden reiniciar datos operativos.');
        return;
      }
      if (!isDataLoaded) {
        toast.error('Los datos siguen cargando desde la nube. Espera unos segundos y vuelve a intentar.');
        return;
      }

      const toastId = toast.loading('Reiniciando datos operativos…');
      const sb = await getSupabaseClientLazy();
      const uid = sb ? ((await sb.auth.getSession()).data.session?.user?.id ?? null) : null;
      const { ok, failed } = await clearOperationalData(uid);

      const emptyFleet = normalizeFleetDataset({});
      const emptyInventory = normalizeInventoryDataset({});
      const emptyPettyMeta = { weekClosures: [], weekPreClosures: [], fundDeliveries: [] };

      transactionsKvLatestRef.current = [];
      invoicesKvLatestRef.current = [];
      providersKvLatestRef.current = [];
      pettyCashKvLatestRef.current = [];
      requestsKvLatestRef.current = [];
      productsKvLatestRef.current = [];
      feeReceiptsKvLatestRef.current = [];
      chartOfAccountsKvLatestRef.current = [];
      fleetKvLatestRef.current = emptyFleet;
      fleetSqlTimestampsRef.current = new Map();
      inventoryKvLatestRef.current = emptyInventory;
      treasuryInvoicesKvLatestRef.current = [];
      treasuryBankBalanceKvLatestRef.current = undefined;
      treasuryPaidHistoryKvLatestRef.current = [];
      treasurySubscriptionsKvLatestRef.current = [];
      treasuryBankMovementsKvLatestRef.current = [];
      pettyCashMetaKvLatestRef.current = emptyPettyMeta;

      setTransactions([]);
      setInvoices([]);
      setProviders([]);
      setPettyCashTransactions([]);
      setRequests([]);
      setProducts([]);
      setFeeReceipts([]);
      setChartOfAccounts([]);
      setFleetDataset(emptyFleet);
      setInventoryDataset(emptyInventory);
      setTreasuryInvoices([]);
      setTreasuryBankBalance(undefined);
      setTreasuryPaidHistory([]);
      setTreasurySubscriptions([]);
      setTreasuryBankMovements([]);
      setSystemSettings((prev) =>
        mergePettyCashMetaIntoSettings(prev, emptyPettyMeta)
      );
      resetReconciliationForOperationalClear();
      resetAlertReadForOperationalClear();

      toast.dismiss(toastId);
      if (!ok) {
        toast.error('Reinicio incompleto', {
          description: `Algunos dominios no se limpiaron: ${failed.slice(0, 4).join(', ')}${failed.length > 4 ? '…' : ''}`,
          duration: 12_000,
        });
        return;
      }
      void writeAuditLogLazy('operational_reset', {
        entity: 'Sistema',
        details: 'Reinicio de datos operativos (super admin)',
        failedDomains: failed,
      });
      toast.success('Base de datos reiniciada correctamente.', {
        description: 'Se conservaron usuarios, roles y configuración.',
      });
    };

    const handleLoadExampleData = async () => {
      const email = currentUser.email?.trim().toLowerCase();
      const canLoad =
        currentUser.role === 'super_admin' ||
        !!(email && getSuperAdminEmails().has(email));
      if (!canLoad) {
        toast.error('Solo super administradores pueden cargar datos de ejemplo.');
        return;
      }
      if (!isDataLoaded) {
        toast.error('Los datos siguen cargando desde la nube. Espera unos segundos y vuelve a intentar.');
        return;
      }

      const toastId = toast.loading('Cargando datos de ejemplo…');
      const sb = await getSupabaseClientLazy();
      const uid = sb ? ((await sb.auth.getSession()).data.session?.user?.id ?? null) : null;
      const sedeNames = Array.from(
        new Set(
          [
            ...(currentUser.sedes ?? []),
            ...(systemSettings.asistencia?.staff ?? []).map((s) => s.sedeName),
            'Benavides',
          ].filter(Boolean)
        )
      ) as string[];

      const { ok, failed, payload } = await loadExampleOperationalData({
        userId: uid,
        sedeNames: sedeNames.slice(0, 3),
      });

      transactionsKvLatestRef.current = payload.transactions;
      invoicesKvLatestRef.current = payload.invoices;
      providersKvLatestRef.current = payload.providers;
      pettyCashKvLatestRef.current = payload.pettyCash;
      requestsKvLatestRef.current = payload.requests;
      productsKvLatestRef.current = payload.products;
      feeReceiptsKvLatestRef.current = payload.feeReceipts;
      chartOfAccountsKvLatestRef.current = payload.chartOfAccounts;
      fleetKvLatestRef.current = payload.fleet;
      inventoryKvLatestRef.current = payload.inventory;
      treasuryInvoicesKvLatestRef.current = payload.treasuryInvoices;
      treasuryBankBalanceKvLatestRef.current = payload.treasuryBankBalance;
      treasuryPaidHistoryKvLatestRef.current = payload.treasuryPaidHistory;
      treasurySubscriptionsKvLatestRef.current = payload.treasurySubscriptions;
      treasuryBankMovementsKvLatestRef.current = payload.treasuryBankMovements;
      pettyCashMetaKvLatestRef.current = payload.pettyCashMeta;

      setTransactions(payload.transactions);
      setInvoices(payload.invoices);
      setProviders(payload.providers);
      setPettyCashTransactions(payload.pettyCash);
      setRequests(payload.requests);
      setProducts(payload.products);
      setFeeReceipts(payload.feeReceipts);
      setChartOfAccounts(payload.chartOfAccounts);
      setFleetDataset(payload.fleet);
      setInventoryDataset(payload.inventory);
      setTreasuryInvoices(payload.treasuryInvoices);
      setTreasuryBankBalance(payload.treasuryBankBalance);
      setTreasuryPaidHistory(payload.treasuryPaidHistory);
      setTreasurySubscriptions(payload.treasurySubscriptions);
      setTreasuryBankMovements(payload.treasuryBankMovements);
      setSystemSettings((prev) =>
        mergePettyCashMetaIntoSettings(prev, payload.pettyCashMeta)
      );
      applyExampleReconciliationDataset(payload.reconciliation);
      resetAlertReadForOperationalClear();

      const asistenciaOk = await persistAsistenciaNow(
        (prev) => payload.asistenciaPatch(prev),
        'Personal de ejemplo (asistencia) guardado.'
      );

      toast.dismiss(toastId);
      void writeAuditLogLazy('operational_example_seed', {
        entity: 'Sistema',
        details: 'Carga de datos de ejemplo (super admin)',
        failedDomains: failed,
        asistenciaOk,
      });

      if (!ok || !asistenciaOk) {
        toast.error('Carga de ejemplo incompleta', {
          description: `Revisa: ${[!asistenciaOk ? 'asistencia' : null, ...failed.slice(0, 4)].filter(Boolean).join(', ')}`,
          duration: 12_000,
        });
        return;
      }
      toast.success('Datos de ejemplo cargados.', {
        description: 'Revisa los módulos del menú; alertas y reportes se actualizan con las transacciones.',
      });
    };

  const { totalIncome, totalExpense, netCashFlow } = useMemo(() => {
    const income = transactions
      .filter((t) => t.type === "income")
      .reduce((acc, curr) => acc + curr.amount, 0);
    const expense = transactions
      .filter((t) => t.type === "expense")
      .reduce((acc, curr) => acc + curr.amount, 0);
    return { totalIncome: income, totalExpense: expense, netCashFlow: income - expense };
  }, [transactions]);

  const transactionSubcategoryOptions = useMemo(() => {
    const subcategories = new Set<string>();

    Object.entries(config)
      .filter(([category]) => txFilterCategory === "all" || labelsMatch(category, txFilterCategory))
      .forEach(([category, definition]) => {
        getSubcategories(definition, category).forEach((subcategory) => {
          if (subcategory.name) subcategories.add(subcategory.name);
        });
      });

    transactions
      .filter((transaction) => txFilterCategory === "all" || labelsMatch(transaction.category, txFilterCategory))
      .forEach((transaction) => {
        const subcategory = String(transaction.subcategory || '').trim();
        if (subcategory) subcategories.add(subcategory);
      });

    return Array.from(subcategories).sort((a, b) => a.localeCompare(b));
  }, [config, transactions, txFilterCategory]);

  const transactionConceptOptions = useMemo(() => {
    const concepts = new Set<string>();

    Object.entries(config)
      .filter(([category]) => txFilterCategory === "all" || labelsMatch(category, txFilterCategory))
      .forEach(([category, definition]) => {
        getSubcategories(definition, category)
          .filter((subcategory) => txFilterSubcategory === "all" || labelsMatch(subcategory.name, txFilterSubcategory))
          .forEach((subcategory) => {
            subcategory.concepts.forEach((concept) => concepts.add(concept.name));
          });
      });

    transactions
      .filter((transaction) => txFilterCategory === "all" || labelsMatch(transaction.category, txFilterCategory))
      .filter((transaction) => txFilterSubcategory === "all" || labelsMatch(transaction.subcategory, txFilterSubcategory))
      .forEach((transaction) => {
        const concept = String(transaction.concept || transaction.subcategory || '').trim();
        if (concept) concepts.add(concept);
      });

    return Array.from(concepts).sort((a, b) => a.localeCompare(b));
  }, [config, transactions, txFilterCategory, txFilterSubcategory]);

  const applyTransactionDatePreset = useCallback((preset: TransactionDatePreset) => {
    setTxDatePreset(preset);
    const today = startOfDay(new Date());
    if (preset === "all") {
      setTxFilterDateStart("");
      setTxFilterDateEnd("");
      return;
    }
    if (preset === "custom") return;
    if (preset === "last7") {
      setTxFilterDateStart(formatDateInputValue(subDays(today, 6)));
      setTxFilterDateEnd(formatDateInputValue(today));
      return;
    }
    if (preset === "currentMonth") {
      setTxFilterDateStart(formatDateInputValue(startOfMonth(today)));
      setTxFilterDateEnd(formatDateInputValue(endOfMonth(today)));
      return;
    }
    if (preset === "previousMonth") {
      const previous = subMonths(today, 1);
      setTxFilterDateStart(formatDateInputValue(startOfMonth(previous)));
      setTxFilterDateEnd(formatDateInputValue(endOfMonth(previous)));
      return;
    }
    if (preset === "year") {
      setTxFilterDateStart(formatDateInputValue(startOfYear(today)));
      setTxFilterDateEnd(formatDateInputValue(endOfYear(today)));
    }
  }, []);

  useEffect(() => {
    if (txFilterConcept !== "all" && !transactionConceptOptions.includes(txFilterConcept)) {
      setTxFilterConcept("all");
    }
  }, [transactionConceptOptions, txFilterConcept]);

  useEffect(() => {
    if (txFilterSubcategory !== "all" && !transactionSubcategoryOptions.includes(txFilterSubcategory)) {
      setTxFilterSubcategory("all");
    }
  }, [transactionSubcategoryOptions, txFilterSubcategory]);

  // Filter Logic (evita re-filtrar en cada re-render)
  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        const tDate = parseTransactionDate(t.date);
        const start = txFilterDateStart ? parseTransactionDate(txFilterDateStart) : null;
        if (start) start.setHours(0, 0, 0, 0);

        const end = txFilterDateEnd ? parseTransactionDate(txFilterDateEnd) : null;
        if (end) end.setHours(23, 59, 59, 999);

        const dateMatch = (!start || tDate >= start) && (!end || tDate <= end);
        const categoryMatch = txFilterCategory === "all" || labelsMatch(t.category, txFilterCategory);
        const subcategoryMatch = txFilterSubcategory === "all" || labelsMatch(t.subcategory, txFilterSubcategory);
        const conceptValue = String(t.concept || t.subcategory || '').trim();
        const conceptMatch = txFilterConcept === "all" || labelsMatch(conceptValue, txFilterConcept);
        const providerMatch = txFilterProvider === "all" || t.providerId === txFilterProvider;

        return dateMatch && categoryMatch && subcategoryMatch && conceptMatch && providerMatch;
      })
      .sort((a, b) => parseTransactionDate(b.date).getTime() - parseTransactionDate(a.date).getTime());
  }, [
    transactions,
    txFilterDateStart,
    txFilterDateEnd,
    txFilterCategory,
    txFilterSubcategory,
    txFilterConcept,
    txFilterProvider,
  ]);

  // Rol resuelto contra la tabla de roles (tolerante a mayúsculas; fallback a defaults si el id es de sistema)
  const userRole = useMemo((): Role | undefined => {
    const id = (currentUser.role || '').trim();
    if (!id) return undefined;
    const exact = roles.find((r) => r.id === id);
    if (exact) return exact;
    const low = id.toLowerCase();
    const ci = roles.find((r) => r.id.toLowerCase() === low);
    if (ci) return ci;
    return DEFAULT_ROLES.find((r) => r.id === id || r.id.toLowerCase() === low);
  }, [roles, currentUser.role]);

  /** Permisos de menú / vistas (isSuperAdmin ya calculado arriba, junto a persistencia KV). */
  const canViewAuditLogs = isAdminAppUser(currentUser) || (APP_BACKEND === 'rest' ? menuPermissions?.['Auditoría'] === true : roleRecordHasModuleAccess(userRole, 'Auditoría'));

  const reloadMenuPayload = useCallback(() => {
    if (!isAuthenticated || APP_BACKEND !== 'rest') return;
    setMenuLoadError('');
    void fetchAuthMenuPayload()
      .then((payload) => {
        const perms = payload.menu_permissions ?? {};
        setMenuPermissions(perms);
        setMenuActions(payload.menu_actions);
        // Defensa: no mostrar hojas cuyo modulo_key no tenga ver en el mapa de permisos.
        const sections = (payload.menu_sections ?? [])
          .map((sec) => ({
            ...sec,
            items: (sec.items ?? []).filter((item) => {
              const mod = (item.modulo_key || '').trim();
              if (!mod) return true;
              return roleHasModuleAccess(perms, mod);
            }),
          }))
          .filter((sec) => sec.items.length > 0);
        setMenuSections(sections);
        if (payload.profile) {
          setCurrentUser((prev) => {
            if (!prev?.id || String(prev.id) !== String(payload.profile!.id || prev.id)) {
              return {
                ...prev,
                ...payload.profile,
                id: prev.id || payload.profile!.id,
                email: prev.email || payload.profile!.email,
              };
            }
            return {
              ...prev,
              ...payload.profile,
              id: prev.id,
              email: prev.email || payload.profile.email,
              name: payload.profile.name || prev.name,
              avatarUrl: payload.profile.avatarUrl || prev.avatarUrl,
              nivelNombre: payload.profile.nivelNombre || prev.nivelNombre,
              roleLabel: payload.profile.roleLabel || prev.roleLabel,
              personalProfile: payload.profile.personalProfile ?? prev.personalProfile,
              theme: payload.profile.theme ?? prev.theme,
            };
          });
        }
        setMenuLoadError('');
      })
      .catch((e) => {
        setMenuPermissions(null);
        setMenuActions(null);
        setMenuSections(null);
        setMenuLoadError(e instanceof Error ? e.message : 'No se pudo cargar el menú');
      });
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || APP_BACKEND !== 'rest') {
      setMenuPermissions(null);
      setMenuActions(null);
      setMenuSections(null);
      return;
    }
    reloadMenuPayload();
  }, [isAuthenticated, currentUser.id, currentUser.role, reloadMenuPayload]);

  useEffect(() => {
    const onMenuChanged = () => reloadMenuPayload();
    window.addEventListener('grooflow:menu-changed', onMenuChanged);
    return () => window.removeEventListener('grooflow:menu-changed', onMenuChanged);
  }, [reloadMenuPayload]);

  const hasPermission = useCallback(
    (moduleName: string): boolean => {
      // REST: el menú asignado en BD manda (también para quienes tenían role admin en perfil).
      if (APP_BACKEND === 'rest') {
        if (!menuPermissions) return false;
        return roleHasModuleAccess(menuPermissions, moduleName);
      }
      if (isSuperAdmin) return true;
      return roleRecordHasModuleAccess(userRole, moduleName);
    },
    [isSuperAdmin, menuPermissions, userRole]
  );



  const accessDeniedModule =
    !routeNotFound &&
    urlView &&
    isAuthenticated &&
    isDataLoaded &&
    !isSuperAdmin &&
    !(APP_BACKEND === 'rest' && menuPermissions === null) &&
    (() => {
      const mod = VIEW_REQUIRED_MODULE[urlView];
      if (!mod) return null;
      return hasPermission(mod) ? null : mod;
    })();

  const goHomeFromRouteGuard = useCallback(() => {
    const target = getFirstAllowedViewPath(userRole, isSuperAdmin, menuPermissions ?? undefined);
    navigate(target);
    setMobileMenuOpen(false);
  }, [userRole, isSuperAdmin, menuPermissions, navigate]);

  const handleSelectView = useCallback(
    (targetView: ViewType) => {
      prefetchView(targetView);
      navigate(viewToPath(targetView));
      setMobileMenuOpen(false);
    },
    [navigate]
  );

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const closeOnDesktop = () => {
      if (window.innerWidth >= 768) setMobileMenuOpen(false);
    };
    window.addEventListener('resize', closeOnDesktop);
    return () => window.removeEventListener('resize', closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !isDataLoaded) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => prefetchCommonViews(), { timeout: 1200 });
      return () => win.cancelIdleCallback?.(idleId);
    }
    const t = window.setTimeout(() => prefetchCommonViews(), 400);
    return () => window.clearTimeout(t);
  }, [isAuthenticated, isDataLoaded]);

  const appNavigationValue = useMemo(
    () => ({
      activeView: urlView,
      isSidebarCollapsed,
      hasPermission,
      onSelectView: handleSelectView,
    }),
    [urlView, isSidebarCollapsed, hasPermission, handleSelectView]
  );
  const appNavigationMobileValue = useMemo(
    () => ({
      ...appNavigationValue,
      isSidebarCollapsed: false,
    }),
    [appNavigationValue]
  );

  // --- SEDE FILTERING HELPERS (memoizado: menos re-renders en vistas que filtran por sede) ---
  const catalogSedes = useMemo(() => getAllSedeNames(systemSettings), [systemSettings]);
  const enabledSedesForForms = useMemo(() => getEnabledSedeNames(systemSettings), [systemSettings]);
  const bankAccountsForForms = useMemo(
    () => getBankAccounts(systemSettings.accounting),
    [systemSettings.accounting]
  );
  const sedesEntriesForDialog = useMemo(
    () => getSedesCatalogEntries(systemSettings),
    [systemSettings]
  );
  const enabledCatalog = useMemo(
    () => (enabledSedesForForms.length > 0 ? enabledSedesForForms : catalogSedes),
    [enabledSedesForForms, catalogSedes]
  );
  const seesAllSedesInCatalog = useMemo(
    () => isSuperAdmin || currentUser.allSedes === true,
    [isSuperAdmin, currentUser.allSedes]
  );
  const visibleSedes = useMemo((): string[] => {
    if (seesAllSedesInCatalog) {
      return [...enabledCatalog];
    }
    const catalogByKey = new Map(enabledCatalog.map((name) => [normalizeSedeKey(name), name]));
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of currentUser.sedes || []) {
      const key = normalizeSedeKey(raw);
      const catalogName = catalogByKey.get(key);
      // Preferir etiqueta del catálogo Gestión; si no está habilitada, igual mostrar la asignada.
      const name = catalogName ?? raw.trim();
      if (!name || seen.has(normalizeSedeKey(name))) continue;
      seen.add(normalizeSedeKey(name));
      out.push(name);
    }
    return out;
  }, [seesAllSedesInCatalog, enabledCatalog, currentUser.sedes]);

  const sedesForUserForms = useMemo((): string[] => {
    if (seesAllSedesInCatalog) {
      return enabledCatalog;
    }
    return visibleSedes;
  }, [seesAllSedesInCatalog, enabledCatalog, visibleSedes]);

  const canSeeSede = useCallback(
    (sede: string): boolean => {
      const loc = (sede || "Principal").trim();
      const locKey = normalizeSedeKey(loc);
      if (seesAllSedesInCatalog) {
        return catalogSedes.length === 0 || catalogSedes.some((s) => normalizeSedeKey(s) === locKey);
      }
      return visibleSedes.some((s) => normalizeSedeKey(s) === locKey);
    },
    [seesAllSedesInCatalog, catalogSedes, visibleSedes]
  );
  /** Vista consolidada caja chica: requiere permiso del módulo + perfiles que ven todos los fondos. */
  const canAccessPettyCashConsolidated =
    hasPermission('Caja Chica') &&
    (currentUser.allSedes === true ||
      canViewAllPettyCashFunds(currentUser, roles, menuPermissions) ||
      !!(currentUser.email && getSuperAdminEmails().has(currentUser.email.trim().toLowerCase())));

  const canRegisterPettyCashAsAccounting = useMemo(
    () => canRegisterPettyCashForOthers(currentUser, roles, menuPermissions),
    [currentUser, roles, menuPermissions]
  );
  const canViewAllPettyCash = useMemo(
    () => canViewAllPettyCashFunds(currentUser, roles, menuPermissions),
    [currentUser, roles, menuPermissions]
  );
  /** Contabilidad/Auditoría: catálogo completo para registrar/ver fondos aunque no tengan sedes personales. */
  const pettyCashVisibleSedes = useMemo((): string[] => {
    if (canRegisterPettyCashAsAccounting) {
      return enabledCatalog.length > 0 ? [...enabledCatalog] : [...visibleSedes];
    }
    if (canViewAllPettyCash && visibleSedes.length === 0) {
      return [...enabledCatalog];
    }
    return visibleSedes;
  }, [canRegisterPettyCashAsAccounting, canViewAllPettyCash, enabledCatalog, visibleSedes]);

  const canSeeSedeForPettyCash = useCallback(
    (location: string) => {
      if (seesAllSedesInCatalog) return true;
      if (canRegisterPettyCashAsAccounting || (canViewAllPettyCash && visibleSedes.length === 0)) {
        return true;
      }
      return canSeeSede(location);
    },
    [
      seesAllSedesInCatalog,
      canRegisterPettyCashAsAccounting,
      canViewAllPettyCash,
      visibleSedes.length,
      canSeeSede,
    ]
  );

  const { categories: commercialCategories, areas: commercialAreas } = useMemo(
    () => mergePettyCashFilterCatalog(systemSettings, pettyCashTransactions),
    [systemSettings, pettyCashTransactions]
  );

  const handleClosePettyCashWeek = useCallback(
    (closure: PettyCashWeekClosure) => {
      setSystemSettings((prev) => {
        const next: SystemSettings = {
          ...prev,
          pettyCash: {
            ...initialSystemSettings.pettyCash,
            ...prev.pettyCash,
            weekClosures: [...(prev.pettyCash?.weekClosures ?? []), closure],
          },
        };
        return next;
      });
    },
    [isDataLoaded]
  );

  const handleReopenPettyCashWeek = useCallback(
    (payload: { custodianId: string; weekNumber: string; reason: string }) => {
      const reason = (payload.reason || '').trim();
      if (reason.length < 8) {
        toast.error('Indique el motivo de la reapertura (mínimo 8 caracteres).');
        return;
      }
      const closures = systemSettings.pettyCash?.weekClosures ?? [];
      const deliveries = systemSettings.pettyCash?.fundDeliveries ?? [];
      const evaluation = evaluatePettyCashWeekReopen({
        user: currentUser,
        custodianId: payload.custodianId,
        weekKey: payload.weekNumber,
        closures,
        deliveries,
      });
      if (!evaluation.ok) {
        toast.error(evaluation.message);
        return;
      }
      const removed = closures.find(
        (c) =>
          c.custodianId === payload.custodianId &&
          weekKeyMatches(c.weekNumber, payload.weekNumber)
      );
      setSystemSettings((prev) => {
        const next: SystemSettings = {
          ...prev,
          pettyCash: {
            ...initialSystemSettings.pettyCash,
            ...prev.pettyCash,
            weekClosures: removePettyCashWeekClosure(
              prev.pettyCash?.weekClosures,
              payload.custodianId,
              payload.weekNumber
            ),
          },
        };
        return next;
      });
      void writeAuditLogLazy(
        'petty_cash_week_reopen',
        {
          custodianId: payload.custodianId,
          weekNumber: payload.weekNumber,
          reason,
          previousClosure: removed
            ? {
                id: removed.id,
                closedAt: removed.closedAt,
                openingFund: removed.openingFund,
                expensesTotal: removed.expensesTotal,
                closingBalance: removed.closingBalance,
                carriedForward: removed.carriedForward,
              }
            : null,
          actorRole: currentUser.role,
          actorName: currentUser.name,
        },
        payload.custodianId
      );
      toast.success(`Cierre de la semana ${payload.weekNumber} revertido`, {
        description:
          'El responsable ya puede corregir movimientos y cerrar la semana nuevamente.',
      });
    },
    [systemSettings.pettyCash?.weekClosures, systemSettings.pettyCash?.fundDeliveries, currentUser]
  );

  const handleConfirmPettyCashFundDelivery = useCallback(
    (delivery: PettyCashFundDelivery) => {
      setSystemSettings((prev) => {
        const existing = prev.pettyCash?.fundDeliveries ?? [];
        const dup = existing.some(
          (d) =>
            d.custodianId === delivery.custodianId &&
            weekKeyMatches(d.weekNumber, delivery.weekNumber)
        );
        if (dup) return prev;
        const next: SystemSettings = {
          ...prev,
          pettyCash: {
            ...initialSystemSettings.pettyCash,
            ...prev.pettyCash,
            fundDeliveries: [...existing, delivery],
          },
        };
        return next;
      });
    },
    [isDataLoaded]
  );

  const handleConsumeOpeningCarry = useCallback(
    (custodianId: string) => {
      setUsers((prev) => {
        const next = prev.map((u) =>
          u.id === custodianId
            ? { ...u, pettyCashOpeningCarryConsumedAt: new Date().toISOString() }
            : u
        );
        if (isDataLoaded) {
          void persistUsersToCloud(next);
        }
        return next;
      });
    },
    [isDataLoaded, persistUsersToCloud]
  );

  const handleRevokePettyCashFundDelivery = useCallback(
    (custodianId: string, weekNumber: string) => {
      const delivery = (systemSettings.pettyCash?.fundDeliveries ?? []).find(
        (d) => d.custodianId === custodianId && weekKeyMatches(d.weekNumber, weekNumber)
      );
      if (!delivery) {
        toast.error('No hay dotación registrada para revocar.');
        return;
      }
      const weekClosed = (systemSettings.pettyCash?.weekClosures ?? []).some(
        (c) => c.custodianId === custodianId && weekKeyMatches(c.weekNumber, weekNumber)
      );
      if (weekClosed) {
        toast.error('La semana está cerrada; no se puede revocar la dotación.');
        return;
      }

      const nextSettings = mergeSystemSettings({
        ...systemSettings,
        pettyCash: {
          ...systemSettings.pettyCash,
          fundDeliveries: (systemSettings.pettyCash?.fundDeliveries ?? []).filter(
            (d) => !(d.custodianId === custodianId && weekKeyMatches(d.weekNumber, weekNumber))
          ),
        },
      });
      setSystemSettings(nextSettings);

      if (delivery.isPeriodOpening) {
        setUsers((prev) => {
          const next = prev.map((u) =>
            u.id === custodianId ? { ...u, pettyCashOpeningCarryConsumedAt: undefined } : u
          );
          if (isDataLoaded) {
            void persistUsersToCloud(next);
          }
          return next;
        });
      }
    },
    [systemSettings, isDataLoaded, persistUsersToCloud]
  );

  const handleResetCustodianPettyCash = useCallback(
    async (custodianId: string): Promise<boolean> => {
      if (!isDataLoaded) {
        toast.error(
          'Los datos siguen cargando desde la nube. Espera e intenta de nuevo.'
        );
        return false;
      }

      const nextTx = pettyCashTransactions.filter((t) => t.custodianId !== custodianId);
      const nextSettings = mergeSystemSettings({
        ...systemSettings,
        pettyCash: {
          ...systemSettings.pettyCash,
          weekClosures: (systemSettings.pettyCash?.weekClosures ?? []).filter(
            (c) => c.custodianId !== custodianId
          ),
          weekPreClosures: (systemSettings.pettyCash?.weekPreClosures ?? []).filter(
            (p) => p.custodianId !== custodianId
          ),
          fundDeliveries: (systemSettings.pettyCash?.fundDeliveries ?? []).filter(
            (d) => d.custodianId !== custodianId
          ),
        },
      });
      const nextUsers = users.map((u) =>
        u.id === custodianId ? { ...u, pettyCashOpeningCarryConsumedAt: undefined } : u
      );

      skipPettyCashHydrateRef.current = true;
      skipSystemSettingsHydrateRef.current = true;
      skipUsersHydrateRef.current = true;
      try {
        const txOk = await persistPettyCashNow(nextTx);
        if (!txOk) return false;

        const settingsOk = await persistSystemSettingsNow(nextSettings);
        if (!settingsOk) return false;

        const usersOk = await persistUsersToCloud(nextUsers);
        if (!usersOk) {
          toast.error(
            'No se pudo actualizar usuarios tras el reinicio de caja chica. Reintente.'
          );
          return false;
        }

        setUsers(nextUsers);
        pettyCashHydratedFromKvRef.current = true;
        return true;
      } finally {
        skipPettyCashHydrateRef.current = false;
        skipSystemSettingsHydrateRef.current = false;
        skipUsersHydrateRef.current = false;
      }
    },
    [
      pettyCashTransactions,
      systemSettings,
      users,
      isDataLoaded,
      persistPettyCashNow,
      persistSystemSettingsNow,
      persistUsersToCloud,
    ]
  );

  const handlePreClosePettyCashWeek = useCallback((pre: PettyCashWeekPreClosure) => {
    setSystemSettings((prev) => {
      const existing = prev.pettyCash?.weekPreClosures ?? [];
      const dup = existing.some(
        (p) => p.custodianId === pre.custodianId && weekKeyMatches(p.weekNumber, pre.weekNumber)
      );
      if (dup) return prev;
      const next: SystemSettings = {
        ...prev,
        pettyCash: {
          ...initialSystemSettings.pettyCash,
          ...prev.pettyCash,
          weekPreClosures: [...existing, pre],
        },
      };
      return next;
    });
  }, []);

  const applyProviderCategoryRename = (from: string, to: string) => {
    const t = to.trim();
    if (!t || from === t) return;
    setProviders((prev) => prev.map((p) => (p.category === from ? { ...p, category: t } : p)));
    setPettyCashTransactions((prev) =>
      prev.map((x) => (x.category === from ? { ...x, category: t } : x))
    );
  };
  const applyProviderAreaRename = (from: string, to: string) => {
    const t = to.trim();
    if (!t || from === t) return;
    setProviders((prev) => prev.map((p) => (p.area === from ? { ...p, area: t } : p)));
    setPettyCashTransactions((prev) =>
      prev.map((x) => (x.area === from ? { ...x, area: t } : x))
    );
  };
  const applyProviderCategoryRemoved = (removed: string, replacement: string) => {
    const rep = replacement.trim() || commercialCategories[0] || "Otros";
    setProviders((prev) =>
      prev.map((p) => (p.category === removed ? { ...p, category: rep } : p))
    );
    setPettyCashTransactions((prev) =>
      prev.map((x) => (x.category === removed ? { ...x, category: rep } : x))
    );
  };
  const applyProviderAreaRemoved = (removed: string, replacement: string) => {
    const rep = replacement.trim() || commercialAreas[0] || "";
    setProviders((prev) =>
      prev.map((p) => (p.area === removed ? { ...p, area: rep || undefined } : p))
    );
    setPettyCashTransactions((prev) =>
      prev.map((x) => (x.area === removed ? { ...x, area: rep || undefined } : x))
    );
  };
  const filteredPettyCashBySede = useMemo(
    () =>
      filterPettyCashTransactionsForViewer(pettyCashTransactions, currentUser, {
        roles,
        menuPermissions,
        canSeeSede: canSeeSedeForPettyCash,
      }),
    [pettyCashTransactions, currentUser, roles, menuPermissions, canSeeSedeForPettyCash]
  );

  const handleUpdatePettyCashTransactions = useCallback(
    async (nextVisibleTransactions: PettyCashTransaction[]): Promise<boolean> => {
      const prevVisible = filterPettyCashTransactionsForViewer(pettyCashTransactions, currentUser, {
        roles,
        menuPermissions,
        canSeeSede: canSeeSedeForPettyCash,
      });
      const prevVisibleIds = new Set(prevVisible.map((tx) => tx.id));
      const newMovements = nextVisibleTransactions.filter((tx) => !prevVisibleIds.has(tx.id));

      const hiddenTransactions = pettyCashTransactions.filter((tx) => !prevVisibleIds.has(tx.id));
      const merged = [...nextVisibleTransactions, ...hiddenTransactions];

      const ok = await persistPettyCashNow(merged);
      if (ok && newMovements.length > 0) {
        void writeAuditLogLazy('petty_cash_create', {
          entity: 'Caja chica',
          details: `Registró ${newMovements.length} movimiento(s)`,
          count: newMovements.length,
        });
      }
      return ok;
    },
    [canSeeSedeForPettyCash, currentUser, menuPermissions, pettyCashTransactions, persistPettyCashNow, roles]
  );

  const filteredRequestsBySede = useMemo(
    () => requests.filter((r) => !r.location || canSeeSede(r.location)),
    [requests, canSeeSede]
  );

  if (passwordRecoveryMode) {
    return (
      <>
        <PasswordRecoveryPage
          currentTheme={theme}
          onToggleTheme={toggleTheme}
          onComplete={() => {
            setPasswordRecoveryMode(false);
            void hydrateFromKvRef.current?.();
          }}
        />
        <Toaster />
      </>
    );
  }

  const publicEquipmentCode = parseEquipmentPublicCode(location.pathname);
  if (publicEquipmentCode) {
    return (
      <div className="bg-background text-foreground transition-colors duration-500">
        <EquipmentPublicPage code={publicEquipmentCode} />
        <Toaster />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="bg-background text-foreground transition-colors duration-500">
        <LoginPage onLogin={handleLogin} currentTheme={theme} onToggleTheme={toggleTheme} />
        <Toaster />
      </div>
    );
  }

  const isDarkTheme = theme === 'dark';
  const surfaces = getModuleSurfaces(isDarkTheme);
  const moduleIdentity = getModuleIdentity(urlView ?? view);

  return (
    <AppNavigationContext.Provider value={appNavigationValue}>
    <div
      className="min-h-screen bg-background text-foreground font-sans transition-colors duration-200 relative overflow-x-hidden"
      data-testid="app-authenticated"
      style={
        {
          '--grooflow-sidebar-w': isSidebarCollapsed ? '76px' : '256px',
        } as CSSProperties
      }
    >
      <AppProvider value={{ currentUser, roles, theme, toggleTheme }}>
      {isDarkTheme && (
        <>
          <div className="orb-cyan bg-orb" />
          <div className="orb-violet bg-orb" />
          <div className="orb-pink bg-orb" />
          <div className="bg-circuit fixed inset-0 z-0 pointer-events-none" style={{ opacity: 0.5 }} />
        </>
      )}
      <AmbientBackground moduleId={urlView ?? view} isDark={isDarkTheme} />

      {/* Sidebar — escritorio / tablet ancha */}
      <div 
        className={`sidebar-hybrid hidden md:flex ${isSidebarCollapsed ? 'w-[76px]' : 'w-[256px]'} fixed inset-y-0 left-0 z-50 flex-col`}
        style={{
          transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
          background: 'var(--gf-sidebar-bg)',
          borderRight: '1px solid var(--gf-sidebar-border)',
          boxShadow: 'var(--gf-sidebar-shadow)',
        }}
      >
        {/* Cyber border glow line */}
        <div className="absolute inset-y-0 right-0 w-px pointer-events-none" style={{ background: 'var(--gf-sidebar-glow)' }} />

        {/* Brand Header */}
        <div className={`h-[80px] flex items-center transition-all duration-200 ${isSidebarCollapsed ? 'justify-center px-0' : 'px-4'}`}
          style={{ borderBottom: '1px solid var(--gf-sidebar-divider)' }}
        >
          <div className={`relative flex items-center justify-center rounded-xl transition-all duration-300 shrink-0
             ${isSidebarCollapsed ? 'w-10 h-10' : 'w-14 h-14'}`}
             style={{ 
               background: 'transparent',
               overflow: 'hidden'
             }}>
             <GrooflowBrandLogo customSrc={systemSettings.businessLogo} className="w-full h-full object-contain" />
          </div>
          
          <div className={`ml-3 overflow-hidden transition-all duration-200 ${isSidebarCollapsed ? 'w-0 opacity-0 ml-0' : 'w-auto opacity-100'}`}>
            <span className="text-2xl font-bold tracking-tight block gradient-text-cyber truncate max-w-[180px]" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{systemSettings.businessName || 'GrooFlow'}</span>
            {isAuthenticated && isDataLoaded && (
              <div className="mt-1.5">
                <CloudSyncIndicator
                  phase={cloudSyncPhase}
                  visible
                  isOnline={isOnline}
                  onRetry={handleCloudSyncRetry}
                  compact
                  errorKey={cloudSyncPhase === 'error' ? cloudSyncErrorKeyRef.current : null}
                  errorKeyLabel={kvKeyDisplayLabel}
                />
              </div>
            )}
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-2.5 space-y-0.5 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-white/5 [&::-webkit-scrollbar-track]:bg-transparent">
          {menuSections === null ? (
            <div className="px-3 py-4 text-[12px]" style={{ color: 'var(--gf-sidebar-section)' }}>
              {menuLoadError ? (
                <div className="space-y-2">
                  <p className="text-rose-400">{menuLoadError}</p>
                  <button
                    type="button"
                    className="underline text-cyan-400"
                    onClick={() => reloadMenuPayload()}
                  >
                    Reintentar
                  </button>
                </div>
              ) : APP_BACKEND !== 'rest' ? (
                <p>El menú solo se carga desde la API (BD).</p>
              ) : (
                <p>
                  <i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden />
                  Cargando menú…
                </p>
              )}
            </div>
          ) : menuSections.length === 0 ? (
            <div className="px-3 py-4 text-[12px]" style={{ color: 'var(--gf-sidebar-section)' }}>
              Sin opciones de menú asignadas en BD.
            </div>
          ) : (
            <GrooFlowSidebarNav sections={menuSections} showSectionLabels={!isSidebarCollapsed} />
          )}
        </nav>
        
        {/* Footer */}
        <div className="mt-auto" style={{ borderTop: '1px solid var(--gf-sidebar-divider)', background: 'var(--gf-sidebar-footer)' }}>
             <div className={`transition-all duration-300 ${isSidebarCollapsed ? 'p-2 flex justify-center' : 'p-2.5'}`}>
                <UserMenu 
                    onLogout={handleLogout} 
                    onProfileClick={() => navigate(viewToPath('profile'))} 
                    showDetails={!isSidebarCollapsed}
                    side="right"
                    align="end"
                />
             </div>
             
             {/* Collapse Toggle */}
             <button 
                onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                className={`w-full h-7 flex items-center justify-center transition-all group ${isDarkTheme ? 'hover:bg-white/5' : 'hover:bg-slate-100'}`}
                style={{ borderTop: '1px solid var(--gf-sidebar-divider)', color: 'var(--gf-sidebar-section)' }}
             >
                {isSidebarCollapsed ? 
                    <ChevronRight className="w-3.5 h-3.5 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" /> : 
                    <ChevronLeft className="w-3.5 h-3.5 group-hover:text-cyan-400 group-hover:-translate-x-0.5 transition-all" />
                }
             </button>
        </div>
      </div>

      {/* Mobile Header */}
      <div className="md:hidden sticky top-0 z-40 flex items-center px-3 sm:px-4 justify-between min-h-14 pt-[env(safe-area-inset-top)] shadow-lg"
        style={
          theme === 'light'
            ? { background: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(16px)', borderBottom: '1px solid #CBD5E1', boxShadow: '0 4px 20px -6px rgba(15,23,42,0.08)' }
            : { background: 'rgba(13,11,30,0.95)', backdropFilter: 'blur(16px)', borderBottom: '1px solid rgba(139,92,246,0.15)' }
        }
      >
        <div className="flex items-center min-w-0">
             <button
               type="button"
               aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
               aria-expanded={mobileMenuOpen}
               onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
               className="mr-2 p-2.5 rounded-xl min-h-11 min-w-11 flex items-center justify-center hover:bg-white/8 active:scale-95 transition-all"
             >
                 {mobileMenuOpen ? (
                   <X className="h-5 w-5" style={{ color: 'var(--gf-sidebar-icon)' }} />
                 ) : (
                   <Menu className="h-5 w-5" style={{ color: 'var(--gf-sidebar-icon)' }} />
                 )}
             </button>
            <div className="w-7 h-7 mr-2 rounded-lg overflow-hidden flex-shrink-0" style={{ border: '1px solid rgba(34,211,238,0.25)' }}>
              <GrooflowBrandLogo customSrc={systemSettings.businessLogo} className="w-full h-full object-contain" />
            </div>
            <span className="text-base font-bold tracking-tight gradient-text-cyber truncate max-w-[42vw]" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{systemSettings.businessName || 'GrooFlow'}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isAuthenticated && isDataLoaded && (
            <CloudSyncIndicator
              phase={cloudSyncPhase}
              visible
              isOnline={isOnline}
              onRetry={handleCloudSyncRetry}
              compact
              errorKey={cloudSyncPhase === 'error' ? cloudSyncErrorKeyRef.current : null}
              errorKeyLabel={kvKeyDisplayLabel}
            />
          )}
        <UserMenu 
            onLogout={handleLogout} 
            onProfileClick={() => navigate(viewToPath('profile'))} 
        />
        </div>
      </div>

       {/* Mobile Menu Drawer */}
       {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-[60] backdrop-blur-sm" style={{ background: 'rgba(15,23,42,0.55)' }} onClick={() => setMobileMenuOpen(false)}>
            <div
              className="fixed top-0 bottom-0 left-0 h-dvh w-[min(18.75rem,calc(100vw-2.25rem))] shadow-2xl overscroll-contain sidebar-hybrid flex flex-col overflow-hidden"
              style={{
                background: 'var(--gf-sidebar-bg)',
                borderRight: '1px solid var(--gf-sidebar-border)',
                paddingTop: 'env(safe-area-inset-top)',
              }}
              onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-4 h-14 shrink-0" style={{ borderBottom: '1px solid var(--gf-sidebar-divider)' }}>
                  <span className="text-sm font-bold tracking-tight gradient-text-cyber" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Menú</span>
                  <button
                    type="button"
                    aria-label="Cerrar menú"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-2 rounded-xl min-h-11 min-w-11 flex items-center justify-center"
                    style={{ color: 'var(--gf-sidebar-icon)' }}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <AppNavigationContext.Provider value={appNavigationMobileValue}>
                                <nav className="flex-1 overflow-y-auto px-1 py-3 space-y-0.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                    {menuSections === null ? (
                      <div className="px-3 py-4 text-[12px]" style={{ color: 'var(--gf-sidebar-section)' }}>
                        {menuLoadError ? (
                          <div className="space-y-2">
                            <p className="text-rose-400">{menuLoadError}</p>
                            <button type="button" className="underline text-cyan-400" onClick={() => reloadMenuPayload()}>
                              Reintentar
                            </button>
                          </div>
                        ) : (
                          <p>
                            <i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden />
                            Cargando menú…
                          </p>
                        )}
                      </div>
                    ) : menuSections.length === 0 ? (
                      <div className="px-3 py-4 text-[12px]" style={{ color: 'var(--gf-sidebar-section)' }}>
                        Sin opciones de menú asignadas en BD.
                      </div>
                    ) : (
                      <GrooFlowSidebarNav sections={menuSections} />
                    )}
                </nav>
                </AppNavigationContext.Provider>
            </div>
        </div>
       )}

      {/* Main Content */}
      <main className={`min-h-dvh relative z-10 min-w-0 ${isSidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-[256px]'}`}
        style={{ transition: 'padding-left 180ms cubic-bezier(0.2, 0, 0, 1)' }}
      >
        <div className={`w-full min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 ${(!routeNotFound && !accessDeniedModule && view === 'treasury') ? '' : 'px-3 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-4 sm:py-6 lg:py-8'}`}>
          {routeNotFound ? (
            <NotFoundPage path={location.pathname} onGoHome={goHomeFromRouteGuard} />
          ) : accessDeniedModule ? (
            <AccessDeniedPage
              moduleLabel={accessDeniedModule}
              path={location.pathname}
              onGoHome={goHomeFromRouteGuard}
            />
          ) : (
          <>
          {/* Header fuera de Suspense: no desaparece al cambiar de módulo */}
          {['dashboard', 'analytics', 'transactions', 'cashflow', 'pettycash', 'products', 'rrhhAreas', 'rrhhPuestos', 'rrhhTurnosCatalog', 'fees', 'providers', 'reconciliation', 'pnl', 'reports', 'audit', 'users', 'config', 'requests', 'alerts', 'menuConfig', 'menuAssignment'].includes(view) && !['fleet', 'inventory'].includes(urlView ?? view) && (
            <ModuleHeader
              icon={moduleIdentity.icon}
              title={moduleIdentity.title}
              subtitle={moduleIdentity.subtitle}
              accent={moduleIdentity.accent}
              accentGlow={moduleIdentity.accentGlow}
              isDark={isDarkTheme}
              trailing={
                currentUser.role === 'admin' ? (
                  <div
                    className={
                      isDarkTheme
                        ? 'hidden lg:flex items-center gap-2 p-1.5 rounded-xl'
                        : 'hidden lg:flex items-center gap-2 p-1.5 rounded-xl gf-glass-card'
                    }
                    style={
                      isDarkTheme
                        ? { background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.15)' }
                        : undefined
                    }
                  >
                    <div className="px-2">
                      <div
                        className="text-[9px] font-bold uppercase tracking-[0.18em]"
                        style={{ color: isDarkTheme ? 'rgba(192,132,252,0.6)' : '#6366f1' }}
                      >
                        Simulador
                      </div>
                    </div>
                    <Select
                      value={currentUser.id}
                      onValueChange={(val) => {
                        const selectedUser = users.find((u) => u.id === val);
                        if (selectedUser) setCurrentUser(selectedUser);
                      }}
                    >
                      <SelectTrigger
                        className="w-[160px] h-8 text-xs border-0 shadow-none focus:ring-0"
                        style={
                          isDarkTheme
                            ? { background: 'rgba(255,255,255,0.04)', color: '#c084fc' }
                            : { color: '#4f46e5' }
                        }
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={user.id}>
                            <span className="font-bold mr-1">{user.initials}</span> {user.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : undefined
              }
            >
              {view === 'cashflow' && (
                <div
                  className={`flex items-center rounded-xl h-9 self-start sm:self-center ml-0 sm:ml-4 overflow-hidden ${!isDarkTheme ? 'gf-glass-card' : ''}`}
                  style={{ background: surfaces.monthPicker.background, border: surfaces.monthPicker.border }}
                >
                  <button
                    onClick={handlePrevMonth}
                    className="p-2 h-full flex items-center transition-colors"
                    style={{ color: surfaces.monthPicker.icon }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background = surfaces.monthPicker.hoverBg;
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = 'transparent';
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span
                    className="px-3 text-sm font-medium min-w-[140px] text-center capitalize"
                    style={{ color: surfaces.monthPicker.text }}
                  >
                    {format(safeCurrentDate, 'MMMM yyyy', { locale: es })}
                  </span>
                  <button
                    onClick={handleNextMonth}
                    className="p-2 h-full flex items-center transition-colors"
                    style={{ color: surfaces.monthPicker.icon }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background = surfaces.monthPicker.hoverBg;
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = 'transparent';
                    }}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </ModuleHeader>
          )}

        <Suspense fallback={<RouteLoader />}>
          {view === 'treasury' && (
             <TreasuryModule 
               pendingFeeReceipts={feeReceipts.filter(r => r.status === 'requested_payment')}
               onMarkReceiptPaid={(receiptId, paymentDate) => {
                 setFeeReceipts((prev) => {
                   const next = prev.map((r) =>
                     r.id === receiptId ? { ...r, status: 'paid' as const, paymentDate } : r
                   );
                   feeReceiptsKvLatestRef.current = next;
                   return next;
                 });
               }}
               treasuryInvoices={treasuryInvoices}
               onUpdateTreasuryInvoices={handleTreasuryInvoicesUpdate}
               bankBalance={treasuryBankBalance}
               onUpdateBankBalance={handleTreasuryBankBalanceUpdate}
               paidHistory={treasuryPaidHistory}
               onUpdatePaidHistory={handleTreasuryPaidHistoryUpdate}
               bankMovements={treasuryBankMovements}
               onUpdateBankMovements={handleTreasuryBankMovementsUpdate}
               subscriptions={treasurySubscriptions}
               onUpdateSubscriptions={handleTreasurySubscriptionsUpdate}
               sedeCount={enabledSedesForForms.length}
               userInitials={currentUser.initials}
             />
          )}

          {view === 'fees' && (
             <ProfessionalFeesModule 
                providers={providers}
                onUpdateProviders={handleUpdateProviders}
                receipts={feeReceipts as any[]}
                onUpdateReceipts={(receipts) => handleFeeReceiptsUpdate(receipts as FeeReceiptGlobal[])}
                visibleSedes={visibleSedes}
                onSendToTreasury={(receipts) => {
                  setFeeReceipts((prev) => {
                    const existingIds = new Set(prev.map((r) => r.id));
                    const newReceipts = (receipts as any[])
                      .filter((r: any) => !existingIds.has(r.id))
                      .map((r: any) => ({
                        id: r.id,
                        professionalId: r.professionalId || '',
                        professionalName: r.professionalName,
                        receiptNumber: r.receiptNumber,
                        issueDate: r.issueDate || new Date(),
                        amount: r.amount,
                        description: r.description,
                        location: r.location,
                        dueDate: r.dueDate,
                        paymentRequestedAt: r.paymentRequestedAt,
                        status: 'requested_payment' as const,
                        fileUrl: r.fileUrl,
                      }));
                    const updated = prev.map(r => {
                      const match = (receipts as any[]).find((nr: any) => nr.id === r.id);
                      if (match) return { ...r, status: 'requested_payment' as const, paymentRequestedAt: match.paymentRequestedAt };
                      return r;
                    });
                    const next = [...updated, ...newReceipts];
                    feeReceiptsKvLatestRef.current = next;
                    return next;
                  });
                  toast.success("Recibos enviados a Tesorería - Mesa de Pagos", { description: "Ve a Tesorería para aprobar los pagos." });
                }}
             />
          )}

          {view === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <DayOpsBoard
                  rrhhSettings={rrhhSettingsForAlerts}
                  turnosSettings={turnosSettingsForAlerts}
                  canFetchPipelineHealth={hasPermission('Recursos Humanos')}
                  onNavigate={(target) => navigate(viewToPath(target))}
                />
              </Suspense>

              <Suspense fallback={<RouteLoader />}>
                <Overview 
                    transactions={transactions} 
                    alerts={alerts}
                    onOpenAlerts={() => navigate(viewToPath('alerts'))}
                    fleetDataset={fleetDataset}
                    onOpenFleet={() => navigate(viewToPath('fleet'))}
                />
              </Suspense>

              <Suspense fallback={<RouteLoader />}>
                <CashFlowChart transactions={transactions} currentDate={safeCurrentDate} />
              </Suspense>
            </div>
          )}

          {view === 'alerts' && (
             <div className="h-[calc(100vh-10rem)] min-h-[500px]">
                 <AlertsCenter 
                     alerts={alerts}
                     onMarkAsRead={handleMarkAlertAsRead}
                     onMarkAllAsRead={handleMarkAllAlertsAsRead}
                     onNavigate={(targetView) => navigate(viewToPath(targetView as ViewType))}
                     thresholds={alertThresholds}
                     onUpdateThresholds={setAlertThresholds}
                     canEdit={canWriteAppKv('settings:alertThresholds')}
                 />
             </div>
          )}

          {view === 'analytics' && (
            <AnalyticsDashboard
              transactions={transactions}
              visibleSedes={visibleSedes}
              seesAllSedesCatalog={seesAllSedesInCatalog}
            />
          )}

            {view === 'transactions' && (
            <div className="grid gap-6 lg:grid-cols-12 animate-in fade-in duration-150" data-testid="transactions-module">
              <div className="lg:col-span-4 xl:col-span-3 space-y-5">
                <div className={`rounded-2xl p-5 ${!isDarkTheme ? 'gf-glass-card' : ''}`} style={{ background: surfaces.chartCard.background, border: surfaces.chartCard.border, boxShadow: surfaces.chartCard.boxShadow }}>
                  <h3 className="mb-5 flex items-center gap-2" style={{ color: surfaces.pageTitle, fontWeight: 700 }}>
                    <PlusCircle className="h-5 w-5" style={{ color: '#22d3ee', filter: 'drop-shadow(0 0 6px rgba(34,211,238,0.5))' }} />
                    Nueva Transacción
                  </h3>
                  <TransactionForm
                    onSubmit={handleAddTransaction}
                    config={config}
                    providers={providers}
                    bankAccounts={bankAccountsForForms}
                    sedesCatalog={sedesForUserForms}
                    areasCatalog={commercialAreas}
                  />
                </div>
              </div>
              
              <div className="lg:col-span-8 xl:col-span-9">
                <div className={`rounded-2xl p-5 ${!isDarkTheme ? 'gf-glass-card' : ''}`} style={{ background: surfaces.chartCard.background, border: surfaces.chartCard.border, boxShadow: surfaces.chartCard.boxShadow }}>
                  <div className="flex flex-col space-y-4 mb-5">
                    <div className="flex items-center justify-between pb-4" style={{ borderBottom: `1px solid ${surfaces.divider}` }}>
                      <h3 style={{ color: surfaces.pageTitle, fontWeight: 700 }}>Historial de Transacciones</h3>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 border-cyan-300/60 bg-background text-cyan-900 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-transparent dark:text-cyan-200 dark:hover:bg-cyan-500/10"
                          onClick={() => setIsTransactionImporterOpen(true)}
                        >
                          Importar Excel
                        </Button>
                        <span className="text-xs px-2.5 py-1 rounded-full font-bold" style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.2)', color: '#8b7cf8' }}>{filteredTransactions.length} registros</span>
                      </div>
                    </div>
                    
                    {/* Filters Toolbar */}
                    <div className="flex flex-wrap gap-3 p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div className="flex items-center gap-2 min-w-[180px]">
                             <Select value={txDatePreset} onValueChange={(value) => applyTransactionDatePreset(value as TransactionDatePreset)}>
                                <SelectTrigger className="h-8">
                                    <SelectValue placeholder="Fecha" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todas las fechas</SelectItem>
                                    <SelectItem value="last7">Últimos 7 días</SelectItem>
                                    <SelectItem value="currentMonth">Mes en curso</SelectItem>
                                    <SelectItem value="previousMonth">Mes anterior</SelectItem>
                                    <SelectItem value="year">Año en curso</SelectItem>
                                    <SelectItem value="custom">Personalizado</SelectItem>
                                </SelectContent>
                             </Select>
                        </div>
                        {txDatePreset === 'custom' && (
                          <>
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium" style={{ color: '#6b5fa5' }}>Desde:</span>
                                <Input 
                                    type="date" 
                                    className="h-8 w-auto" 
                                    value={txFilterDateStart} 
                                    onChange={(e) => {
                                      setTxDatePreset("custom");
                                      setTxFilterDateStart(e.target.value);
                                    }} 
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium" style={{ color: '#6b5fa5' }}>Hasta:</span>
                                <Input 
                                    type="date" 
                                    className="h-8 w-auto" 
                                    value={txFilterDateEnd} 
                                    onChange={(e) => {
                                      setTxDatePreset("custom");
                                      setTxFilterDateEnd(e.target.value);
                                    }} 
                                />
                            </div>
                          </>
                        )}
                        <div className="flex items-center gap-2 min-w-[150px]">
                             <Select
                               value={txFilterCategory}
                               onValueChange={(value) => {
                                 setTxFilterCategory(value);
                                 setTxFilterSubcategory("all");
                                 setTxFilterConcept("all");
                               }}
                             >
                                <SelectTrigger className="h-8">
                                    <SelectValue placeholder="Categoría" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todas las categorías</SelectItem>
                                    {Object.keys(config).map(cat => (
                                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                                    ))}
                                </SelectContent>
                             </Select>
                        </div>
                        <div className="flex items-center gap-2 min-w-[150px]">
                             <Select value={txFilterSubcategory} onValueChange={setTxFilterSubcategory}>
                                <SelectTrigger className="h-8">
                                    <SelectValue placeholder="Subcategoría" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todas las subcategorías</SelectItem>
                                    {transactionSubcategoryOptions.map(subcategory => (
                                        <SelectItem key={subcategory} value={subcategory}>{subcategory}</SelectItem>
                                    ))}
                                </SelectContent>
                             </Select>
                        </div>
                        <div className="flex items-center gap-2 min-w-[150px]">
                             <Select value={txFilterConcept} onValueChange={setTxFilterConcept}>
                                <SelectTrigger className="h-8">
                                    <SelectValue placeholder="Concepto" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todos los conceptos</SelectItem>
                                    {transactionConceptOptions.map(concept => (
                                        <SelectItem key={concept} value={concept}>{concept}</SelectItem>
                                    ))}
                                </SelectContent>
                             </Select>
                        </div>
                        <div className="flex items-center gap-2 min-w-[150px]">
                             <Select value={txFilterProvider} onValueChange={setTxFilterProvider}>
                                <SelectTrigger className="h-8">
                                    <SelectValue placeholder="Proveedor" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Todos los proveedores</SelectItem>
                                    {providers.map(prov => (
                                        <SelectItem key={prov.id} value={prov.id}>{prov.name}</SelectItem>
                                    ))}
                                </SelectContent>
                             </Select>
                        </div>
                        {(txDatePreset !== 'all' || txFilterDateStart || txFilterDateEnd || txFilterCategory !== 'all' || txFilterSubcategory !== 'all' || txFilterConcept !== 'all' || txFilterProvider !== 'all') && (
                            <button 
                                onClick={() => {
                                    setTxDatePreset("all");
                                    setTxFilterDateStart("");
                                    setTxFilterDateEnd("");
                                    setTxFilterCategory("all");
                                    setTxFilterSubcategory("all");
                                    setTxFilterConcept("all");
                                    setTxFilterProvider("all");
                                }}
                                className="text-xs font-bold px-2.5 py-1 rounded-lg transition-colors hover:bg-cyan-500/15"
                                style={{ color: '#22d3ee', border: '1px solid rgba(34,211,238,0.2)' }}
                            >
                                Limpiar filtros
                            </button>
                        )}
                    </div>
                  </div>
                  <RecentTransactions
                    transactions={filteredTransactions}
                    bankAccounts={bankAccountsForForms}
                    isLoading={!isDataLoaded}
                    onEdit={openEditDialog}
                    onDelete={handleDeleteTransaction}
                    onBulkDelete={handleBulkDeleteTransactions}
                  />
                </div>
              </div>
            </div>
          )}

          {view === 'cashflow' && (
             <div className="flex min-h-[calc(100vh-120px)] flex-1 flex-col animate-in fade-in duration-150">
               <Tabs defaultValue="matrix" className="flex min-h-0 flex-1 flex-col gap-4">
                 <TabsList className="w-full max-w-md shrink-0 bg-slate-900/70 border border-cyan-500/20">
                   <TabsTrigger value="matrix" className="data-[state=active]:bg-cyan-600/40 data-[state=active]:text-cyan-50">
                     Matriz diaria / anual
                   </TabsTrigger>
                   <TabsTrigger value="smart" className="data-[state=active]:bg-cyan-600/40 data-[state=active]:text-cyan-50">
                     Proyección inteligente
                   </TabsTrigger>
                 </TabsList>
                 <TabsContent value="matrix" className="mt-0 flex min-h-[min(560px,calc(100vh-220px))] flex-1 flex-col overflow-hidden focus-visible:outline-none">
                   <CashFlowGrid 
                     transactions={transactions} 
                     config={config} 
                     onAddProjectedTransactions={handleProjectTransactions}
                     currentDate={safeCurrentDate}
                     onViewDateChange={setCurrentDate}
                     systemSettings={systemSettings}
                     onUpdateSettings={handlePersistSystemSettings}
                     invoices={invoices}
                     treasuryInvoices={mergedTreasuryForCashflow}
                     onUpsertProjectedCell={handleUpsertCashFlowCell}
                   />
                 </TabsContent>
                 <TabsContent value="smart" className="mt-0 flex min-h-[min(480px,calc(100vh-240px))] flex-1 flex-col overflow-auto focus-visible:outline-none">
                   <SmartCashFlowSimulation 
                     config={config}
                     systemSettings={systemSettings}
                     transactions={transactions}
                     invoices={invoices}
                     currentDate={safeCurrentDate}
                     onUpdateSystemSettings={handlePersistSystemSettings}
                   />
                 </TabsContent>
               </Tabs>
             </div>
          )}

          {view === 'pnl' && (
             <div className="animate-in fade-in duration-150">
               <div className="mb-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                 Vista de <strong>resultado por categorías de flujo</strong> (misma fuente que
                 transacciones / caja). El P&amp;L gerencial por cuenta, naturaleza y centro de
                 costo está en <em>P&amp;L Gerencial</em>.
               </div>
               <PnLView 
                 transactions={transactions} 
                 currentDate={safeCurrentDate} 
                 onPrevMonth={handlePrevMonth}
                 onNextMonth={handleNextMonth}
               />
             </div>
          )}

          {view === 'mgrPnl' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <MgrPnlModule
                  canEdit={
                    isSuperAdmin ||
                    hasPermission('P&L Gerencial') ||
                    hasPermission('Contabilidad') ||
                    hasPermission('Centros de Costos')
                  }
                  chartOfAccounts={chartOfAccounts}
                />
              </Suspense>
            </div>
          )}

          {view === 'reports' && (
             <div className="animate-in fade-in duration-150">
               <div className="flex items-center justify-between gap-4 mb-4">
                 <h2 className="text-xl font-semibold">Resumen mensual</h2>
                 <div className="flex items-center gap-2">
                   <Button variant="outline" size="sm" onClick={handlePrevMonth}>
                     <ChevronLeft className="h-4 w-4" />
                   </Button>
                   <span className="text-sm font-medium min-w-[140px] text-center">
                     {format(safeCurrentDate, 'MMMM yyyy', { locale: es })}
                   </span>
                   <Button variant="outline" size="sm" onClick={handleNextMonth}>
                     <ChevronRight className="h-4 w-4" />
                   </Button>
                 </div>
               </div>
               <MonthlySummary transactions={transactions} currentDate={safeCurrentDate} />
             </div>
          )}

          {view === 'providers' && (
             <div className="animate-in fade-in duration-150">
                <ProviderManager 
                    providers={providers} 
                    onUpdateProviders={handleUpdateProviders} 
                    config={config}
                    systemSettings={systemSettings}
                    onUpdateSystemSettings={setSystemSettings}
                    userRole={currentUser.role}
                    openSimplePettyOnMount={openQuickProviderModal}
                    onSimplePettyOpenHandled={() => setOpenQuickProviderModal(false)}
                    chartOfAccounts={chartOfAccounts}
                    pettyCashCommercialCategories={commercialCategories}
                />
             </div>
          )}

          {view === 'accounting' && (
            <div className="animate-in fade-in duration-150">
              <ChartOfAccountsModule
                chartOfAccounts={chartOfAccounts}
                onUpdateChart={handleChartOfAccountsUpdate}
                systemSettings={systemSettings}
                onUpdateSystemSettings={handlePersistSystemSettings}
              />
            </div>
          )}

          {view === 'fleet' && (
            <div className="animate-in fade-in duration-150">
              <FleetModule
                dataset={fleetDataset}
                setDataset={handleFleetDatasetUpdate}
                onPersistDataset={persistFleetNow}
                onPersistChecklist={persistFleetChecklistNow}
                persistenceReady={isDataLoaded}
                visibleSedes={visibleSedes}
                defaultHomeBase={
                  currentUser.sedes?.[0] ||
                  currentUser.location ||
                  visibleSedes[0] ||
                  enabledCatalog[0] ||
                  'Principal'
                }
                canAdd={hasMenuAction(menuActions, 'Gestión Vehicular', 'agregar', { isSuperAdmin })}
                canEdit={hasMenuAction(menuActions, 'Gestión Vehicular', 'editar', { isSuperAdmin })}
                canDelete={hasMenuAction(menuActions, 'Gestión Vehicular', 'eliminar', { isSuperAdmin })}
                canConfigure={canConfigureFleet(currentUser, userRole)}
                canViewInspectionHistory={canViewFleetInspectionHistory(currentUser, userRole)}
                canDeleteInspections={canDeleteFleetInspections(currentUser)}
                users={users}
                providers={providers}
              />
            </div>
          )}

          {view === 'inventory' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <InventoryModule
                  dataset={inventoryDataset}
                  canEdit={canWriteAppKv('data:inventory')}
                  setDataset={handleInventoryDatasetUpdate}
                  onPersistDataset={persistInventoryNow}
                  visibleSedes={visibleSedes}
                  defaultSede={
                    currentUser.sedes?.[0] ||
                    currentUser.location ||
                    visibleSedes[0] ||
                    enabledCatalog[0] ||
                    'Principal'
                  }
                  providers={providers}
                  chartOfAccounts={chartOfAccounts}
                  currentUserName={currentUser.name || currentUser.email || ''}
                />
              </Suspense>
            </div>
          )}

          {view === 'asistencia' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <AsistenciaModule
                  systemSettings={systemSettings}
                  onUpdateSystemSettings={handlePersistSystemSettings}
                  onPersistAsistenciaSettings={persistAsistenciaNow}
                  onPersistSystemSettings={persistSystemSettingsNow}
                  visibleSedes={visibleSedes}
                  canConfigure={canConfigureAsistencia(currentUser, userRole, {
                    menuActions,
                    isSuperAdmin,
                  })}
                  canExport={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Asistencia', 'exportar', { isSuperAdmin }) ||
                    hasPermission('Asistencia')
                  }
                  users={users}
                />
              </Suspense>
            </div>
          )}

          {view === 'turnos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <TurnosModule
                  users={users}
                  systemSettings={systemSettings}
                  visibleSedes={visibleSedes}
                  canEdit={hasPermission('Turnos')}
                  currentUser={currentUser}
                />
              </Suspense>
            </div>
          )}

          {view === 'accidentes' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <AccidentesModule
                  users={users}
                  systemSettings={systemSettings}
                  visibleSedes={visibleSedes}
                  canAdd={hasMenuAction(menuActions, 'Accidentes de Trabajo', 'agregar', { isSuperAdmin })}
                  canEdit={hasMenuAction(menuActions, 'Accidentes de Trabajo', 'editar', { isSuperAdmin })}
                  canDelete={hasMenuAction(menuActions, 'Accidentes de Trabajo', 'eliminar', { isSuperAdmin })}
                  canConfigure={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Accidentes de Trabajo', 'configurar', { isSuperAdmin }) ||
                    hasMenuAction(menuActions, 'Accidentes de Trabajo', 'editar', { isSuperAdmin })
                  }
                  canExport={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Accidentes de Trabajo', 'exportar', { isSuperAdmin }) ||
                    hasPermission('Accidentes de Trabajo')
                  }
                  reportedBy={currentUser.name}
                />
              </Suspense>
            </div>
          )}

          {view === 'uniformes' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <UniformesModule
                  users={users}
                  systemSettings={systemSettings}
                  visibleSedes={visibleSedes}
                  canEdit={hasPermission('Entrega de Uniformes')}
                  deliveredBy={currentUser.name}
                  currentUserId={currentUser.id}
                  currentUserName={currentUser.name}
                />
              </Suspense>
            </div>
          )}

          {view === 'marketingEventos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <MarketingEventosModule canEdit={hasPermission('Marketing Eventos')} />
              </Suspense>
            </div>
          )}

          {view === 'cashback' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <CashbackModule chartOfAccounts={chartOfAccounts} accountingLinks={systemSettings.accounting ?? {}} />
              </Suspense>
            </div>
          )}

          {view === 'descuentosClinica' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <DescuentosClinicaModule
                  sedes={sedesForUserForms}
                  canAdd={hasMenuAction(menuActions, 'Descuentos Clínica', 'agregar', { isSuperAdmin })}
                  canEdit={hasMenuAction(menuActions, 'Descuentos Clínica', 'editar', { isSuperAdmin })}
                  canDelete={hasMenuAction(menuActions, 'Descuentos Clínica', 'eliminar', { isSuperAdmin })}
                  canReview={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Descuentos Clínica', 'editar', { isSuperAdmin }) ||
                    hasMenuAction(menuActions, 'Descuentos Clínica', 'configurar', { isSuperAdmin })
                  }
                  canConfigure={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Descuentos Clínica', 'configurar', { isSuperAdmin })
                  }
                />
              </Suspense>
            </div>
          )}

          {view === 'postgrados' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <PostgradosModule />
              </Suspense>
            </div>
          )}

          {view === 'extornos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <ExtornosModule
                  sedes={sedesForUserForms}
                  adminName={currentUser?.name || currentUser?.email || ''}
                  canAdd={hasMenuAction(menuActions, 'Extornos', 'agregar', { isSuperAdmin })}
                  canEdit={hasMenuAction(menuActions, 'Extornos', 'editar', { isSuperAdmin })}
                  canDelete={hasMenuAction(menuActions, 'Extornos', 'eliminar', { isSuperAdmin })}
                  canReview={
                    isSuperAdmin || hasMenuAction(menuActions, 'Extornos', 'configurar', { isSuperAdmin })
                  }
                  canPay={
                    isSuperAdmin ||
                    hasMenuAction(menuActions, 'Extornos', 'editar', { isSuperAdmin }) ||
                    hasPermission('Tesorería')
                  }
                  canConfigure={
                    isSuperAdmin || hasMenuAction(menuActions, 'Extornos', 'configurar', { isSuperAdmin })
                  }
                />
              </Suspense>
            </div>
          )}

          {view === 'prestamos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <PrestamosModule
                  canAdd={hasMenuAction(menuActions, 'Préstamos', 'agregar', { isSuperAdmin })}
                  canEdit={hasMenuAction(menuActions, 'Préstamos', 'editar', { isSuperAdmin })}
                  canDelete={hasMenuAction(menuActions, 'Préstamos', 'eliminar', { isSuperAdmin })}
                  cashFlowConfig={config}
                  onSyncCashFlow={syncPrestamoToCashFlow}
                  onRemoveCashFlow={removePrestamoFromCashFlow}
                />
              </Suspense>
            </div>
          )}

          {view === 'nominaDescuentos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <NominaDescuentosModule asistencia={systemSettings.asistencia} />
              </Suspense>
            </div>
          )}

          {view === 'bancoFirmas' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <BancoFirmasModule />
              </Suspense>
            </div>
          )}

          {view === 'telefonos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <TelefonosModule />
              </Suspense>
            </div>
          )}

          {view === 'rrhh' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <RrhhModule
                  users={users}
                  systemSettings={systemSettings}
                  canEdit={hasPermission('Recursos Humanos')}
                  onUpdateUsers={setUsers}
                  onPersistUsers={persistUsersToCloud}
                />
              </Suspense>
            </div>
          )}

          {view === 'rrhhAreas' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <CatalogCrudPage kind="areas" canEdit={hasPermission('Catálogo Áreas') || hasPermission('Recursos Humanos')} />
              </Suspense>
            </div>
          )}
          {view === 'rrhhPuestos' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <CatalogCrudPage kind="puestos" canEdit={hasPermission('Catálogo Puestos') || hasPermission('Recursos Humanos')} />
              </Suspense>
            </div>
          )}
          {view === 'rrhhTurnosCatalog' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <CatalogCrudPage kind="turnos" canEdit={hasPermission('Catálogo Turnos') || hasPermission('Recursos Humanos')} />
              </Suspense>
            </div>
          )}

          {view === 'profile' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <UserProfilePage
                  onUpdateUser={(patch) => {
                    setCurrentUser((prev) => ({ ...prev, ...patch }));
                    setUsers(prev => prev.map((u) => (u.id === currentUser.id ? { ...u, ...patch } : u)));
                  }}
                  onLogout={handleLogout}
                />
              </Suspense>
            </div>
          )}

          {view === 'products' && (
             <div className="animate-in fade-in duration-150">
                <ProductModule 
                    products={products}
                    providers={providers}
                    isLoading={!isDataLoaded}
                    onUpdateProducts={handleProductsUpdate}
                    visibleSedes={visibleSedes}
                    currentUserName={currentUser.name}
                    systemSettings={systemSettings}
                    onUpdateSystemSettings={handlePersistSystemSettings}
                />
             </div>
          )}

          {view === 'requests' && (
             <div className="animate-in fade-in duration-150">
                <PurchaseRequestManager 
                    requests={filteredRequestsBySede} 
                    providers={providers}
                    products={products}
                    onRequestCreate={(req) => {
                        const signedRequest = {
                            ...req,
                            requesterName: currentUser.name,
                            requesterInitials: currentUser.initials,
                            location: req.location || (visibleSedes[0] || 'Principal')
                        };
                        handleRequestsUpdate([signedRequest, ...requests]);
                    }}
                    onRequestStatusChange={handleRequestStatusChange}
                    currentUser={currentUser}
                    visibleSedes={visibleSedes}
                />
             </div>
          )}

          {view === 'menuConfig' && canViewAuditLogs && (
            <Suspense fallback={<RouteLoader />}>
              <MenuConfigPage onMenuChanged={reloadMenuPayload} />
            </Suspense>
          )}

          {view === 'menuAssignment' && canViewAuditLogs && (
            <Suspense fallback={<RouteLoader />}>
              <MenuAssignmentPage />
            </Suspense>
          )}

          {view === 'config' && (
            <ConfigPanel 
              config={config} 
              onUpdateConfig={setConfig} 
              systemSettings={systemSettings}
              onUpdateSystemSettings={handlePersistSystemSettings}
              onPersistSystemSettings={persistSystemSettingsNow}
              onPersistAsistenciaSettings={persistAsistenciaNow}
              onStressTest={handleStressTest}
              onResetData={handleResetData}
              onLoadExampleData={handleLoadExampleData}
              users={users}
              roles={roles}
              onUpdateUsers={setUsers}
              currentUser={currentUser}
              onApplyProviderCategoryRename={applyProviderCategoryRename}
              onApplyProviderAreaRename={applyProviderAreaRename}
              onApplyProviderCategoryRemoved={applyProviderCategoryRemoved}
              onApplyProviderAreaRemoved={applyProviderAreaRemoved}
              onResetCustodianPettyCash={handleResetCustodianPettyCash}
            />
          )}

          {view === 'users' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <UserManager
                  users={users}
                  roles={roles}
                  sedesCatalog={enabledCatalog}
                  knownSedeNames={catalogSedes}
                  sedesCatalogEntries={sedesEntriesForDialog}
                  onSaveSedesCatalog={handleSaveSedesCatalog}
                  onUpdateRoles={handleUpdateRoles}
                  onUpdateUser={(updated) => {
                    const next = users.map((u) => (u.id === updated.id ? updated : u));
                    setUsers(next);
                    if (isDataLoaded) void persistUsersToCloud(next);
                  }}
                  onAddUser={(newUser) => {
                    const next = [...users, newUser];
                    setUsers(next);
                    if (isDataLoaded) void persistUsersToCloud(next);
                  }}
                  onDeleteUser={(userId) => {
                    const next = users.filter((u) => u.id !== userId);
                    setUsers(next);
                    if (isDataLoaded) void persistUsersToCloud(next);
                  }}
                  onRefreshUsers={() => void hydrateFromKvRef.current?.()}
                />
              </Suspense>
            </div>
          )}

          {view === 'audit' && (
            <AuditPanel 
                transactions={transactions} 
                invoices={invoices} 
                onDeleteTransaction={handleDeleteTransaction}
                onDeleteInvoice={handleDeleteInvoice}
                canViewAuditLogs={canViewAuditLogs}
                currentUserEmail={currentUser.email}
            />
          )}

          {view === 'reconciliation' && (
            <Suspense fallback={<RouteLoader />}>
              <ReconciliationModule />
            </Suspense>
          )}

          {view === 'pettycash' && (
             <div className="animate-in fade-in duration-150">
                <PettyCashModule 
                  transactions={filteredPettyCashBySede}
                  onUpdateTransactions={handleUpdatePettyCashTransactions}
                  settings={systemSettings.pettyCash ?? initialSystemSettings.pettyCash}
                  users={users}
                  currentUser={currentUser}
                  roles={roles}
                  menuPermissions={menuPermissions}
                  visibleSedes={pettyCashVisibleSedes}
                  catalogSedes={enabledCatalog}
                  canAccessConsolidated={canAccessPettyCashConsolidated}
                  businessName={systemSettings.businessName}
                  businessLegalName={systemSettings.businessLegalName}
                  businessRuc={systemSettings.businessRuc}
                  businessLogo={systemSettings.businessLogo}
                  commercialCategories={commercialCategories}
                  commercialAreas={commercialAreas}
                  providers={providers}
                  onRequestProviderRegistration={() => {
                    setOpenQuickProviderModal(true);
                    navigate(viewToPath('providers'));
                  }}
                  onClosePettyCashWeek={handleClosePettyCashWeek}
                  onReopenPettyCashWeek={handleReopenPettyCashWeek}
                  onPreClosePettyCashWeek={handlePreClosePettyCashWeek}
                  onConfirmFundDelivery={handleConfirmPettyCashFundDelivery}
                  onConsumeOpeningCarry={handleConsumeOpeningCarry}
                  onRevokeFundDelivery={handleRevokePettyCashFundDelivery}
                  onPettyCashSettingsPatch={(patch) => {
                    // Correlativos: clave dedicada escribible por Caja Chica (no settings:system / Contabilidad).
                    if (patch.printCounters) {
                      const nextCounters = mergePettyCashPrintCountersMax(
                        pettyCashPrintCountersLatestRef.current,
                        patch.printCounters
                      );
                      pettyCashPrintCountersLatestRef.current = nextCounters;
                      setSystemSettings((prev) => {
                        const next = mergePrintCountersIntoSettings(prev, nextCounters);
                        systemSettingsKvLatestRef.current = next;
                        return next;
                      });
                      pettyCashPrintCountersCooldownUntilRef.current =
                        Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
                      void persistKvDomainNow({
                        kvKey: PETTY_CASH_PRINT_COUNTERS_KV_KEY,
                        payload: nextCounters,
                        refs: {
                          hydratedFromKvRef: pettyCashPrintCountersHydratedRef,
                          skipHydrateRef: skipPettyCashPrintCountersHydrateRef,
                          cooldownUntilRef: pettyCashPrintCountersCooldownUntilRef,
                          chainRef: pettyCashPrintCountersChainRef,
                          latestRef: pettyCashPrintCountersLatestRef,
                        },
                        kvApplyGenerationRef,
                        lastSaveErrorAtRef,
                        errorMessage:
                          'No se pudo guardar el correlativo del recibo en la nube.',
                        sync: cloudSyncTrackerRef.current,
                      }).then((ok) => {
                        if (ok) {
                          void backupAppKvAfterKvSave(
                            PRODUCTION_USE_SQL,
                            PETTY_CASH_PRINT_COUNTERS_KV_KEY,
                            nextCounters,
                            lastSaveErrorAtRef
                          );
                        }
                      });
                      return;
                    }
                    handlePersistSystemSettings(
                      mergeSystemSettings({
                        ...systemSettings,
                        pettyCash: { ...systemSettings.pettyCash, ...patch },
                      })
                    );
                  }}
                  chartOfAccounts={chartOfAccounts}
                  accountingLinks={systemSettings.accounting ?? {}}
                  journalPettyCashTransactions={filteredPettyCashBySede}
                />
             </div>
          )}

          {view === 'costCenters' && (
            <div className="animate-in fade-in duration-150">
              <Suspense fallback={<RouteLoader />}>
                <CostCentersModule
                  canEdit={
                    isSuperAdmin ||
                    hasPermission('Centros de Costos') ||
                    hasPermission('Contabilidad')
                  }
                  sedeNames={enabledCatalog}
                />
              </Suspense>
            </div>
          )}

          {/* User Profile Dialog - Always Available */}
          <Suspense fallback={null}>
            <UserProfileDialog 
              open={isProfileOpen} 
              onOpenChange={setIsProfileOpen} 
              onLogout={handleLogout}
              onProfileRefresh={(fresh) => {
                setCurrentUser((prev) => ({
                  ...prev,
                  ...fresh,
                  theme: prev.theme ?? fresh.theme,
                }));
                setUsers((prev) =>
                  prev.map((u) =>
                    u.id === fresh.id ? { ...u, ...fresh, theme: u.theme ?? fresh.theme } : u,
                  ),
                );
              }}
            />
          </Suspense>

          {/* Alert View - now integrated as a main view */}

          {/* Edit Transaction Dialog */}
          <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
            <DialogContent className="sm:max-w-[680px]">
              <DialogHeader>
                <DialogTitle>Editar Transacción</DialogTitle>
                <DialogDescription>
                  Modifica los detalles de la transacción.
                </DialogDescription>
              </DialogHeader>
              {editingTransaction && (
                <TransactionForm 
                  onSubmit={handleUpdateTransaction} 
                  config={config} 
                  providers={providers}
                  bankAccounts={bankAccountsForForms}
                  sedesCatalog={sedesForUserForms}
                  areasCatalog={commercialAreas}
                  initialData={editingTransaction}
                  onCancel={() => setIsEditDialogOpen(false)}
                />
              )}
            </DialogContent>
          </Dialog>

          <Dialog open={isTransactionImporterOpen} onOpenChange={setIsTransactionImporterOpen}>
            <DialogContent className="sm:max-w-[840px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Importar transacciones desde Excel</DialogTitle>
                <DialogDescription>
                  Descarga la plantilla actualizada o carga el archivo histórico de ingresos y egresos.
                </DialogDescription>
              </DialogHeader>
              <TransactionImporter
                onImport={async (items) => {
                  await handleImportTransactions(items);
                  setIsTransactionImporterOpen(false);
                }}
                config={config}
                sedesCatalog={sedesForUserForms}
                providers={providers}
                bankAccounts={bankAccountsForForms}
                canManageHistoricalImport={hasPermission('Transacciones')}
              />
            </DialogContent>
          </Dialog>
        </Suspense>
          </>
          )}
        </div>
      </main>
      {isAuthenticated ? (
        <MobileFieldDock
          canPettyCash={hasPermission('Caja Chica')}
          canCashback={hasPermission('Cashback')}
          canFleet={hasPermission('Gestión Vehicular')}
        />
      ) : null}
      <Toaster />
      </AppProvider>
    </div>
    </AppNavigationContext.Provider>
  );
}

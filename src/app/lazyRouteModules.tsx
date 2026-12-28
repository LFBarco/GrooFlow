import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

import type { ViewType } from './routes';

type LazyModule<T extends ComponentType<unknown>> = { default: T };

function named<M extends Record<string, unknown>, K extends keyof M>(
  loader: () => Promise<M>,
  exportName: K
): () => Promise<LazyModule<M[K] & ComponentType<unknown>>> {
  return () =>
    loader()
      .catch((err) => {
        const key = 'grooflow_chunk_retry';
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          // Chunk 404 / deploy incompleto: una recarga limpia suele bastar tras publicar assets.
          window.location.reload();
          // Evita que el boundary pinte un error mientras recarga.
          return new Promise<M>(() => undefined);
        }
        throw err instanceof Error
          ? err
          : new Error(`No se pudo cargar el módulo «${String(exportName)}». Recarga forzada (Ctrl+F5).`);
      })
      .then((mod) => {
        sessionStorage.removeItem('grooflow_chunk_retry');
        if (!mod || typeof mod !== 'object') {
          throw new Error(
            `Chunk vacío al cargar «${String(exportName)}». Suele ser caché o deploy incompleto: Ctrl+F5.`
          );
        }
        const exported = mod[exportName];
        if (!exported) {
          throw new Error(
            `Export «${String(exportName)}» no encontrado en el chunk. Publica de nuevo el frontend completo.`
          );
        }
        return {
          default: exported as M[K] & ComponentType<unknown>,
        };
      });
}

/** Indicador compacto: no tapa el header ni el sidebar. */
export function RouteLoader() {
  return (
    <div className="flex min-h-[18vh] items-center justify-center text-muted-foreground" role="status">
      <div
        className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent"
        aria-hidden
      />
      <span className="sr-only">Cargando módulo</span>
    </div>
  );
}

const loadOverview = named(() => import('./components/dashboard/Overview'), 'Overview');
const loadDayOpsBoard = named(() => import('./components/dashboard/DayOpsBoard'), 'DayOpsBoard');
const loadCashFlowChart = named(() => import('./components/dashboard/CashFlowChart'), 'CashFlowChart');
const loadRecentTransactions = named(
  () => import('./components/dashboard/RecentTransactions'),
  'RecentTransactions'
);
const loadTransactionsView = named(
  () => import('./components/transactions/TransactionsView'),
  'TransactionsView'
);
const loadTransactionForm = named(() => import('./components/transactions/TransactionForm'), 'TransactionForm');
const loadTransactionImporter = named(
  () => import('./components/transactions/TransactionImporter'),
  'TransactionImporter'
);
const loadPnLView = named(() => import('./components/finance/PnLView'), 'PnLView');
const loadMgrPnlModule = named(() => import('./components/finance/MgrPnlModule'), 'MgrPnlModule');
const loadPettyCashModule = named(() => import('./components/finance/PettyCashModule'), 'PettyCashModule');
const loadCostCentersModule = named(
  () => import('./components/finance/CostCentersModule'),
  'CostCentersModule'
);
const loadCashFlowGrid = named(() => import('./components/dashboard/CashFlowGrid'), 'CashFlowGrid');
const loadSmartCashFlowSimulation = named(
  () => import('./components/dashboard/SmartCashFlowSimulation'),
  'SmartCashFlowSimulation'
);
const loadAnalyticsDashboard = named(
  () => import('./components/dashboard/AnalyticsDashboard'),
  'AnalyticsDashboard'
);
const loadConfigPanel = named(() => import('./components/configuration/ConfigPanel'), 'ConfigPanel');
const loadAuditPanel = named(() => import('./components/audit/AuditPanel'), 'AuditPanel');
const loadMonthlySummary = named(() => import('./components/reports/MonthlySummary'), 'MonthlySummary');
const loadProviderManager = named(() => import('./components/providers/ProviderManager'), 'ProviderManager');
const loadChartOfAccountsModule = named(
  () => import('./components/accounting/ChartOfAccountsModule'),
  'ChartOfAccountsModule'
);
const loadPurchaseRequestManager = named(
  () => import('./components/purchases/PurchaseRequestManager'),
  'PurchaseRequestManager'
);
const loadProductModule = named(() => import('./components/products/ProductModule'), 'ProductModule');
const loadUserManager = named(() => import('./components/users/UserManager'), 'UserManager');
const loadMenuConfigPage = named(() => import('./components/admin/MenuConfigPage'), 'MenuConfigPage');
const loadMenuAssignmentPage = named(
  () => import('./components/admin/MenuAssignmentPage'),
  'MenuAssignmentPage'
);
const loadTreasuryModule = named(() => import('./components/treasury/TreasuryModule'), 'TreasuryModule');
const loadProfessionalFeesModule = named(
  () => import('./components/finance/ProfessionalFeesModule'),
  'ProfessionalFeesModule'
);
const loadAlertsCenter = named(() => import('./components/alerts/AlertsCenter'), 'AlertsCenter');
const loadFleetModule = named(() => import('./components/fleet/FleetModule'), 'FleetModule');
const loadInventoryModule = named(() => import('./components/inventory/InventoryModule'), 'InventoryModule');
const loadAsistenciaModule = named(() => import('./components/asistencia/AsistenciaModule'), 'AsistenciaModule');
const loadTurnosModule = named(() => import('./components/turnos/TurnosModule'), 'TurnosModule');
const loadAccidentesModule = named(
  () => import('./components/accidentes/AccidentesModule'),
  'AccidentesModule'
);
const loadUniformesModule = named(
  () => import('./components/uniformes/UniformesModule'),
  'UniformesModule'
);
const loadMarketingEventosModule = named(
  () => import('./components/marketingEventos/MarketingEventosModule'),
  'MarketingEventosModule'
);
const loadCashbackModule = named(() => import('./components/cashback/CashbackModule'), 'CashbackModule');
const loadDescuentosClinicaModule = named(
  () => import('./components/descuentosClinica/DescuentosClinicaModule'),
  'DescuentosClinicaModule'
);
const loadPostgradosModule = named(() => import('./components/postgrados/PostgradosModule'), 'PostgradosModule');
const loadExtornosModule = named(() => import('./components/extornos/ExtornosModule'), 'ExtornosModule');
const loadPrestamosModule = named(() => import('./components/prestamos/PrestamosModule'), 'PrestamosModule');
const loadNominaDescuentosModule = named(
  () => import('./components/nomina/NominaDescuentosModule'),
  'NominaDescuentosModule'
);
const loadBancoFirmasModule = named(
  () => import('./components/firmas/BancoFirmasModule'),
  'BancoFirmasModule'
);
const loadTelefonosModule = named(() => import('./components/telefonos/TelefonosModule'), 'TelefonosModule');
const loadRrhhModule = named(() => import('./components/rrhh/RrhhModule'), 'RrhhModule');
const loadDescansosModule = named(() => import('./components/descansos/DescansosModule'), 'DescansosModule');
const loadCatalogCrudPage = named(() => import('./components/rrhh/CatalogCrudPage'), 'CatalogCrudPage');
const loadReconciliationModule = named(
  () => import('./reconciliation/ui/ReconciliationModule'),
  'ReconciliationModule'
);
const loadUserProfileDialog = named(() => import('./components/users/UserProfileDialog'), 'UserProfileDialog');
const loadUserProfilePage = named(() => import('./components/user/UserProfilePage'), 'UserProfilePage');

export const Overview = lazy(loadOverview);
export const DayOpsBoard = lazy(loadDayOpsBoard);
export const CashFlowChart = lazy(loadCashFlowChart);
export const RecentTransactions = lazy(loadRecentTransactions);
export const TransactionForm = lazy(loadTransactionForm);
/** Vista Transacciones con sus filtros y diálogos (props tipadas). */
export const TransactionsView = lazy(loadTransactionsView) as unknown as LazyExoticComponent<
  (typeof import('./components/transactions/TransactionsView'))['TransactionsView']
>;
export const TransactionImporter = lazy(loadTransactionImporter);
export const PnLView = lazy(loadPnLView);
export const MgrPnlModule = lazy(loadMgrPnlModule);
export const PettyCashModule = lazy(loadPettyCashModule);
export const CostCentersModule = lazy(loadCostCentersModule);
export const CashFlowGrid = lazy(loadCashFlowGrid);
export const SmartCashFlowSimulation = lazy(loadSmartCashFlowSimulation);
export const AnalyticsDashboard = lazy(loadAnalyticsDashboard);
export const ConfigPanel = lazy(loadConfigPanel);
export const AuditPanel = lazy(loadAuditPanel);
export const MonthlySummary = lazy(loadMonthlySummary);
export const ProviderManager = lazy(loadProviderManager);
export const ChartOfAccountsModule = lazy(loadChartOfAccountsModule);
export const PurchaseRequestManager = lazy(loadPurchaseRequestManager);
export const ProductModule = lazy(loadProductModule);
export const UserManager = lazy(loadUserManager);
export const MenuConfigPage = lazy(loadMenuConfigPage);
export const MenuAssignmentPage = lazy(loadMenuAssignmentPage);
export const TreasuryModule = lazy(loadTreasuryModule);
export const ProfessionalFeesModule = lazy(loadProfessionalFeesModule);
export const AlertsCenter = lazy(loadAlertsCenter);
export const FleetModule = lazy(loadFleetModule);
export const InventoryModule = lazy(loadInventoryModule);
export const AsistenciaModule = lazy(loadAsistenciaModule);
export const TurnosModule = lazy(loadTurnosModule);
export const AccidentesModule = lazy(loadAccidentesModule);
export const UniformesModule = lazy(loadUniformesModule);
export const MarketingEventosModule = lazy(loadMarketingEventosModule);
export const CashbackModule = lazy(loadCashbackModule);
export const DescuentosClinicaModule = lazy(loadDescuentosClinicaModule);
export const PostgradosModule = lazy(loadPostgradosModule);
export const ExtornosModule = lazy(loadExtornosModule);
export const PrestamosModule = lazy(loadPrestamosModule);
export const NominaDescuentosModule = lazy(loadNominaDescuentosModule);
export const BancoFirmasModule = lazy(loadBancoFirmasModule);
export const TelefonosModule = lazy(loadTelefonosModule);
export const RrhhModule = lazy(loadRrhhModule);
export const DescansosModule = lazy(loadDescansosModule);
export const CatalogCrudPage = lazy(loadCatalogCrudPage);
export const ReconciliationModule = lazy(loadReconciliationModule);
export const UserProfileDialog = lazy(loadUserProfileDialog);
export const UserProfilePage = lazy(loadUserProfilePage);

const VIEW_LOADERS: Record<ViewType, Array<() => Promise<unknown>>> = {
  dashboard: [loadDayOpsBoard, loadOverview, loadCashFlowChart],
  alerts: [loadAlertsCenter],
  analytics: [loadAnalyticsDashboard],
  treasury: [loadTreasuryModule],
  transactions: [loadTransactionsView],
  cashflow: [loadCashFlowGrid, loadSmartCashFlowSimulation],
  pnl: [loadPnLView],
  mgrPnl: [loadMgrPnlModule],
  reports: [loadMonthlySummary],
  pettycash: [loadPettyCashModule],
  costCenters: [loadCostCentersModule],
  fees: [loadProfessionalFeesModule],
  providers: [loadProviderManager],
  accounting: [loadChartOfAccountsModule],
  products: [loadProductModule],
  requests: [loadPurchaseRequestManager],
  audit: [loadAuditPanel],
  users: [loadUserManager],
  menuConfig: [loadMenuConfigPage],
  menuAssignment: [loadMenuAssignmentPage],
  config: [loadConfigPanel],
  fleet: [loadFleetModule],
  inventory: [loadInventoryModule],
  asistencia: [loadAsistenciaModule],
  turnos: [loadTurnosModule],
  accidentes: [loadAccidentesModule],
  uniformes: [loadUniformesModule],
  marketingEventos: [loadMarketingEventosModule],
  cashback: [loadCashbackModule],
  descuentosClinica: [loadDescuentosClinicaModule],
  postgrados: [loadPostgradosModule],
  extornos: [loadExtornosModule],
  prestamos: [loadPrestamosModule],
  nominaDescuentos: [loadNominaDescuentosModule],
  bancoFirmas: [loadBancoFirmasModule],
  telefonos: [loadTelefonosModule],
  rrhh: [loadRrhhModule],
  rrhhAreas: [loadCatalogCrudPage],
  rrhhPuestos: [loadCatalogCrudPage],
  rrhhTurnosCatalog: [loadCatalogCrudPage],
  descansosCitas: [loadDescansosModule],
  reconciliation: [loadReconciliationModule],
  profile: [loadUserProfilePage],
};

const prefetched = new Set<ViewType>();

/** Precarga el chunk de una vista (hover del menú o idle). `import()` queda en caché del navegador. */
export function prefetchView(view: ViewType): void {
  if (prefetched.has(view)) return;
  prefetched.add(view);
  for (const load of VIEW_LOADERS[view] ?? []) {
    void load();
  }
}

export function prefetchCommonViews(): void {
  (['dashboard', 'alerts', 'transactions', 'cashflow', 'treasury', 'reports'] as ViewType[]).forEach(
    prefetchView
  );
  void loadUserProfileDialog();
}

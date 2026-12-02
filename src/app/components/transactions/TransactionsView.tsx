import { useCallback, useEffect, useMemo, useState } from 'react';
import { endOfMonth, endOfYear, startOfDay, startOfMonth, startOfYear, subDays, subMonths } from 'date-fns';
import { PlusCircle } from 'lucide-react';

import type { BankAccountConfig, Provider, Transaction } from '../../types';
import type { TransactionDatePreset } from '../../constants/appSession';
import { getSubcategories, type ConfigStructure } from '../../data/initialData';
import { RecentTransactions } from '../dashboard/RecentTransactions';
import { TransactionForm } from './TransactionForm';
import { TransactionImporter } from './TransactionImporter';
import { labelsMatch } from '../../utils/labelMatch';
import type { getModuleSurfaces } from '../../utils/moduleSurfaces';
import { formatDateInputValue, parseTransactionDate } from '../../utils/transactionDate';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

export type TransactionsViewProps = {
  transactions: Transaction[];
  config: ConfigStructure;
  providers: Provider[];
  bankAccounts: BankAccountConfig[];
  sedesCatalog: string[];
  areasCatalog: string[];
  isDarkTheme: boolean;
  surfaces: ReturnType<typeof getModuleSurfaces>;
  isLoading: boolean;
  onAddTransaction: (data: any) => void | boolean | Promise<void | boolean>;
  /** Guarda la edición; devuelve true si se persistió (cierra el diálogo). */
  onUpdateTransaction: (original: Transaction, data: any) => Promise<boolean>;
  onDelete: (id: string) => void | Promise<void>;
  onBulkDelete: (ids: string[]) => void | Promise<void>;
  onImportTransactions: (items: Transaction[]) => Promise<void>;
  canManageHistoricalImport: boolean;
};

/**
 * Vista Transacciones (alta + historial con filtros).
 *
 * Extraída de App.tsx (plan de cierre, punto 9): el estado de filtros vive aquí, así que
 * cambiar un filtro re-renderiza solo esta vista y no toda la aplicación.
 */
export function TransactionsView({
  transactions,
  config,
  providers,
  bankAccounts,
  sedesCatalog,
  areasCatalog,
  isDarkTheme,
  surfaces,
  isLoading,
  onAddTransaction,
  onUpdateTransaction,
  onDelete,
  onBulkDelete,
  onImportTransactions,
  canManageHistoricalImport,
}: TransactionsViewProps) {
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isImporterOpen, setIsImporterOpen] = useState(false);

  const openEditDialog = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setIsEditDialogOpen(true);
  };

  const handleUpdateTransaction = async (data: any) => {
    if (!editingTransaction) return;
    if (await onUpdateTransaction(editingTransaction, data)) {
      setIsEditDialogOpen(false);
      setEditingTransaction(null);
    }
  };

  const [txDatePreset, setTxDatePreset] = useState<TransactionDatePreset>('all');
  const [txFilterDateStart, setTxFilterDateStart] = useState('');
  const [txFilterDateEnd, setTxFilterDateEnd] = useState('');
  const [txFilterCategory, setTxFilterCategory] = useState<string>('all');
  const [txFilterSubcategory, setTxFilterSubcategory] = useState<string>('all');
  const [txFilterConcept, setTxFilterConcept] = useState<string>('all');
  const [txFilterProvider, setTxFilterProvider] = useState<string>('all');

  const transactionSubcategoryOptions = useMemo(() => {
    const subcategories = new Set<string>();

    Object.entries(config)
      .filter(([category]) => txFilterCategory === 'all' || labelsMatch(category, txFilterCategory))
      .forEach(([category, definition]) => {
        getSubcategories(definition, category).forEach((subcategory) => {
          if (subcategory.name) subcategories.add(subcategory.name);
        });
      });

    transactions
      .filter((transaction) => txFilterCategory === 'all' || labelsMatch(transaction.category, txFilterCategory))
      .forEach((transaction) => {
        const subcategory = String(transaction.subcategory || '').trim();
        if (subcategory) subcategories.add(subcategory);
      });

    return Array.from(subcategories).sort((a, b) => a.localeCompare(b));
  }, [config, transactions, txFilterCategory]);

  const transactionConceptOptions = useMemo(() => {
    const concepts = new Set<string>();

    Object.entries(config)
      .filter(([category]) => txFilterCategory === 'all' || labelsMatch(category, txFilterCategory))
      .forEach(([category, definition]) => {
        getSubcategories(definition, category)
          .filter((subcategory) => txFilterSubcategory === 'all' || labelsMatch(subcategory.name, txFilterSubcategory))
          .forEach((subcategory) => {
            subcategory.concepts.forEach((concept) => concepts.add(concept.name));
          });
      });

    transactions
      .filter((transaction) => txFilterCategory === 'all' || labelsMatch(transaction.category, txFilterCategory))
      .filter((transaction) => txFilterSubcategory === 'all' || labelsMatch(transaction.subcategory, txFilterSubcategory))
      .forEach((transaction) => {
        const concept = String(transaction.concept || transaction.subcategory || '').trim();
        if (concept) concepts.add(concept);
      });

    return Array.from(concepts).sort((a, b) => a.localeCompare(b));
  }, [config, transactions, txFilterCategory, txFilterSubcategory]);

  const applyTransactionDatePreset = useCallback((preset: TransactionDatePreset) => {
    setTxDatePreset(preset);
    const today = startOfDay(new Date());
    if (preset === 'all') {
      setTxFilterDateStart('');
      setTxFilterDateEnd('');
      return;
    }
    if (preset === 'custom') return;
    if (preset === 'last7') {
      setTxFilterDateStart(formatDateInputValue(subDays(today, 6)));
      setTxFilterDateEnd(formatDateInputValue(today));
      return;
    }
    if (preset === 'currentMonth') {
      setTxFilterDateStart(formatDateInputValue(startOfMonth(today)));
      setTxFilterDateEnd(formatDateInputValue(endOfMonth(today)));
      return;
    }
    if (preset === 'previousMonth') {
      const previous = subMonths(today, 1);
      setTxFilterDateStart(formatDateInputValue(startOfMonth(previous)));
      setTxFilterDateEnd(formatDateInputValue(endOfMonth(previous)));
      return;
    }
    if (preset === 'year') {
      setTxFilterDateStart(formatDateInputValue(startOfYear(today)));
      setTxFilterDateEnd(formatDateInputValue(endOfYear(today)));
    }
  }, []);

  useEffect(() => {
    if (txFilterConcept !== 'all' && !transactionConceptOptions.includes(txFilterConcept)) {
      setTxFilterConcept('all');
    }
  }, [transactionConceptOptions, txFilterConcept]);

  useEffect(() => {
    if (txFilterSubcategory !== 'all' && !transactionSubcategoryOptions.includes(txFilterSubcategory)) {
      setTxFilterSubcategory('all');
    }
  }, [transactionSubcategoryOptions, txFilterSubcategory]);

  const filteredTransactions = useMemo(() => {
    return transactions
      .filter((t) => {
        const tDate = parseTransactionDate(t.date);
        const start = txFilterDateStart ? parseTransactionDate(txFilterDateStart) : null;
        if (start) start.setHours(0, 0, 0, 0);

        const end = txFilterDateEnd ? parseTransactionDate(txFilterDateEnd) : null;
        if (end) end.setHours(23, 59, 59, 999);

        const dateMatch = (!start || tDate >= start) && (!end || tDate <= end);
        const categoryMatch = txFilterCategory === 'all' || labelsMatch(t.category, txFilterCategory);
        const subcategoryMatch = txFilterSubcategory === 'all' || labelsMatch(t.subcategory, txFilterSubcategory);
        const conceptValue = String(t.concept || t.subcategory || '').trim();
        const conceptMatch = txFilterConcept === 'all' || labelsMatch(conceptValue, txFilterConcept);
        const providerMatch = txFilterProvider === 'all' || t.providerId === txFilterProvider;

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

  const hasActiveFilters =
    txDatePreset !== 'all' ||
    !!txFilterDateStart ||
    !!txFilterDateEnd ||
    txFilterCategory !== 'all' ||
    txFilterSubcategory !== 'all' ||
    txFilterConcept !== 'all' ||
    txFilterProvider !== 'all';

  const clearFilters = () => {
    setTxDatePreset('all');
    setTxFilterDateStart('');
    setTxFilterDateEnd('');
    setTxFilterCategory('all');
    setTxFilterSubcategory('all');
    setTxFilterConcept('all');
    setTxFilterProvider('all');
  };

  const cardStyle = {
    background: surfaces.chartCard.background,
    border: surfaces.chartCard.border,
    boxShadow: surfaces.chartCard.boxShadow,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12 animate-in fade-in duration-150" data-testid="transactions-module">
      <div className="lg:col-span-4 xl:col-span-3 space-y-5">
        <div className={`rounded-2xl p-5 ${!isDarkTheme ? 'gf-glass-card' : ''}`} style={cardStyle}>
          <h3 className="mb-5 flex items-center gap-2" style={{ color: surfaces.pageTitle, fontWeight: 700 }}>
            <PlusCircle className="h-5 w-5" style={{ color: '#22d3ee', filter: 'drop-shadow(0 0 6px rgba(34,211,238,0.5))' }} />
            Nueva Transacción
          </h3>
          <TransactionForm
            onSubmit={onAddTransaction}
            config={config}
            providers={providers}
            bankAccounts={bankAccounts}
            sedesCatalog={sedesCatalog}
            areasCatalog={areasCatalog}
          />
        </div>
      </div>

      <div className="lg:col-span-8 xl:col-span-9">
        <div className={`rounded-2xl p-5 ${!isDarkTheme ? 'gf-glass-card' : ''}`} style={cardStyle}>
          <div className="flex flex-col space-y-4 mb-5">
            <div className="flex items-center justify-between pb-4" style={{ borderBottom: `1px solid ${surfaces.divider}` }}>
              <h3 style={{ color: surfaces.pageTitle, fontWeight: 700 }}>Historial de Transacciones</h3>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 border-cyan-300/60 bg-background text-cyan-900 hover:bg-cyan-50 dark:border-cyan-500/30 dark:bg-transparent dark:text-cyan-200 dark:hover:bg-cyan-500/10"
                  onClick={() => setIsImporterOpen(true)}
                >
                  Importar Excel
                </Button>
                <span
                  className="text-xs px-2.5 py-1 rounded-full font-bold"
                  style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.2)', color: '#8b7cf8' }}
                >
                  {filteredTransactions.length} registros
                </span>
              </div>
            </div>

            {/* Filters Toolbar */}
            <div
              className="flex flex-wrap gap-3 p-3 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}
            >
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
                        setTxDatePreset('custom');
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
                        setTxDatePreset('custom');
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
                    setTxFilterSubcategory('all');
                    setTxFilterConcept('all');
                  }}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue placeholder="Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las categorías</SelectItem>
                    {Object.keys(config).map((cat) => (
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
                    {transactionSubcategoryOptions.map((subcategory) => (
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
                    {transactionConceptOptions.map((concept) => (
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
                    {providers.map((prov) => (
                      <SelectItem key={prov.id} value={prov.id}>{prov.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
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
            bankAccounts={bankAccounts}
            isLoading={isLoading}
            onEdit={openEditDialog}
            onDelete={onDelete}
            onBulkDelete={onBulkDelete}
          />
        </div>
      </div>

      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-[680px]">
          <DialogHeader>
            <DialogTitle>Editar Transacción</DialogTitle>
            <DialogDescription>Modifica los detalles de la transacción.</DialogDescription>
          </DialogHeader>
          {editingTransaction && (
            <TransactionForm
              onSubmit={handleUpdateTransaction}
              config={config}
              providers={providers}
              bankAccounts={bankAccounts}
              sedesCatalog={sedesCatalog}
              areasCatalog={areasCatalog}
              initialData={editingTransaction}
              onCancel={() => setIsEditDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isImporterOpen} onOpenChange={setIsImporterOpen}>
        <DialogContent className="sm:max-w-[840px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Importar transacciones desde Excel</DialogTitle>
            <DialogDescription>
              Descarga la plantilla actualizada o carga el archivo histórico de ingresos y egresos.
            </DialogDescription>
          </DialogHeader>
          <TransactionImporter
            onImport={async (items) => {
              await onImportTransactions(items);
              setIsImporterOpen(false);
            }}
            config={config}
            sedesCatalog={sedesCatalog}
            providers={providers}
            bankAccounts={bankAccounts}
            canManageHistoricalImport={canManageHistoricalImport}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

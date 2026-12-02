import React, { useState, useMemo } from 'react';
import { Invoice } from './types';
import { motion } from 'framer-motion';
import { 
  Calendar as CalendarIcon, 
  CheckSquare, 
  AlertCircle, 
  Download, 
  Search,
  FileText,
  Pencil
} from 'lucide-react';
import { clsx } from 'clsx';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { formatCurrencyEs, formatNumberEs, formatPercentEs } from '../../utils/numberFormat';
import { loadXlsx, type XlsxModule } from '../../utils/loadXlsx';
import { toast } from 'sonner';
import { type ConfigStructure, getSubcategories } from '../../data/initialData';
import { convertToPen, DEFAULT_USD_TO_PEN_RATE } from '../../utils/tripleLayerCashFlow';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

import { TableSkeletonRows } from '../ui/table-skeleton';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

interface PaymentWorkbenchProps {
  invoices: Invoice[];
  isLoading?: boolean;
  onSchedulePayment: (invoiceIds: string[]) => void;
  onApprovePayment?: (invoiceIds: string[]) => void;
  onUpdateInvoice?: (updated: Invoice) => void;
  config?: ConfigStructure;
  sedesCatalog?: string[];
  exchangeRateUsdToPen?: number;
  bankBalance: number;
}

export const PaymentWorkbench: React.FC<PaymentWorkbenchProps> = ({ 
  invoices, 
  isLoading = false,
  onSchedulePayment,
  onApprovePayment,
  onUpdateInvoice,
  config,
  sedesCatalog = [],
  exchangeRateUsdToPen = DEFAULT_USD_TO_PEN_RATE,
  bankBalance 
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterText, setFilterText] = useState('');
  const [editingInv, setEditingInv] = useState<Invoice | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editSubcategory, setEditSubcategory] = useState('');
  const [editConcept, setEditConcept] = useState('');
  const [editCurrency, setEditCurrency] = useState<'PEN' | 'USD'>('PEN');
  const [editExchangeRate, setEditExchangeRate] = useState('');
  const [editTentativeDate, setEditTentativeDate] = useState('');
  const [editBranchId, setEditBranchId] = useState('');

  const expenseCategories = useMemo(() => {
    if (!config) return [] as string[];
    return Object.entries(config)
      .filter(([, def]) => def && typeof def === 'object' && def.type === 'expense')
      .map(([name]) => name);
  }, [config]);

  const subcategoriesForEdit = useMemo(() => {
    if (!config || !editCategory || !config[editCategory]) return [];
    return getSubcategories(config[editCategory]!, editCategory);
  }, [config, editCategory]);

  const conceptsForEdit = useMemo(() => {
    const sub = subcategoriesForEdit.find((s) => s.name === editSubcategory);
    return sub?.concepts ?? [];
  }, [subcategoriesForEdit, editSubcategory]);

  const openClassifyDialog = (inv: Invoice) => {
    const matchedCat =
      expenseCategories.find((c) => c.toLowerCase() === (inv.category || '').trim().toLowerCase()) ||
      inv.category ||
      expenseCategories[0] ||
      '';
    const subs = config && matchedCat && config[matchedCat] ? getSubcategories(config[matchedCat]!, matchedCat) : [];
    const matchedSub =
      (inv.subcategory && subs.find((s) => s.name.toLowerCase() === inv.subcategory!.toLowerCase())?.name) ||
      inv.subcategory ||
      subs[0]?.name ||
      '';
    const subObj = subs.find((s) => s.name === matchedSub);
    const matchedCon =
      (inv.concept && subObj?.concepts.find((c) => c.name.toLowerCase() === inv.concept!.toLowerCase())?.name) ||
      inv.concept ||
      subObj?.concepts?.[0]?.name ||
      '';
    setEditingInv(inv);
    setEditCategory(matchedCat);
    setEditSubcategory(matchedSub);
    setEditConcept(matchedCon);
    setEditCurrency(inv.currency === 'USD' ? 'USD' : 'PEN');
    setEditExchangeRate(inv.exchangeRate ? String(inv.exchangeRate) : '');
    setEditTentativeDate(
      inv.tentativePaymentDate instanceof Date && !Number.isNaN(inv.tentativePaymentDate.getTime())
        ? format(inv.tentativePaymentDate, 'yyyy-MM-dd')
        : format(new Date(), 'yyyy-MM-dd')
    );
    setEditBranchId(inv.branchId || sedesCatalog[0] || 'Principal');
  };

  const handleSaveClassify = () => {
    if (!editingInv || !onUpdateInvoice) return;
    const parsedRate =
      editCurrency === 'USD' && editExchangeRate.trim() ? Number(editExchangeRate) : undefined;
    if (
      editCurrency === 'USD' &&
      editExchangeRate.trim() &&
      (!Number.isFinite(parsedRate) || (parsedRate ?? 0) <= 0)
    ) {
      toast.error('Ingresa un tipo de cambio válido o déjalo vacío para usar el TC global.');
      return;
    }
    const nextDate = editTentativeDate ? new Date(`${editTentativeDate}T12:00:00`) : editingInv.tentativePaymentDate;
    onUpdateInvoice({
      ...editingInv,
      category: editCategory.trim() || editingInv.category,
      subcategory: editSubcategory.trim() || undefined,
      concept: editConcept.trim() || undefined,
      currency: editCurrency,
      exchangeRate: parsedRate,
      tentativePaymentDate: Number.isNaN(nextDate.getTime()) ? editingInv.tentativePaymentDate : nextDate,
      branchId: editBranchId.trim() || editingInv.branchId,
    });
    toast.success('Obligación clasificada para el Flujo de Caja');
    setEditingInv(null);
  };
  
  // Filter only pending invoices
  const pendingInvoices = useMemo(() => {
    return invoices.filter(inv => 
      inv.status === 'pending' && 
      (inv.providerName.toLowerCase().includes(filterText.toLowerCase()) || 
       inv.documentNumber.includes(filterText) ||
       inv.providerRuc.includes(filterText))
    );
  }, [invoices, filterText]);

  const totalSelected = useMemo(() => {
    return pendingInvoices
      .filter(inv => selectedIds.has(inv.id))
      .reduce(
        (sum, inv) => sum + convertToPen(inv.amount, inv.currency, inv.exchangeRate, exchangeRateUsdToPen),
        0
      );
  }, [pendingInvoices, selectedIds, exchangeRateUsdToPen]);

  /** Breakdown by currency for the selected invoices */
  const selectedByCurrency = useMemo(() => {
    const sel = pendingInvoices.filter(inv => selectedIds.has(inv.id));
    const pen = sel.filter(inv => inv.currency === 'PEN' || !inv.currency).reduce((s, inv) => s + inv.amount, 0);
    const usd = sel.filter(inv => inv.currency === 'USD').reduce((s, inv) => s + inv.amount, 0);
    return { PEN: pen, USD: usd, hasMix: pen > 0 && usd > 0 };
  }, [pendingInvoices, selectedIds]);

  const projectedBalance = bankBalance - totalSelected;

  const toggleSelection = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const toggleAll = () => {
    if (selectedIds.size === pendingInvoices.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pendingInvoices.map(i => i.id)));
    }
  };

  // Liquidity Projection Bar Logic
  // We want to show how much of the liquidity is "committed" by selection
  const liquidityPercent = bankBalance > 0
    ? Math.min(100, (totalSelected / bankBalance) * 100)
    : totalSelected > 0 ? 100 : 0;

  const selectedInvoices = useMemo(
    () => pendingInvoices.filter(inv => selectedIds.has(inv.id)),
    [pendingInvoices, selectedIds]
  );

  const exportPaymentsExcel = async (filename: string, sheetName: string) => {
    XLSX = await loadXlsx();
    const rows = selectedInvoices.length > 0 ? selectedInvoices : pendingInvoices;
    if (rows.length === 0) {
      toast.error('No hay pagos para exportar.');
      return;
    }
    const aoa = [
      ['Proveedor', 'RUC', 'Tipo doc.', 'N° documento', 'Categoría', 'Importe', 'Vencimiento', 'Sede', 'Descripción'],
      ...rows.map((inv) => [
        inv.providerName,
        inv.providerRuc,
        inv.documentType,
        inv.documentNumber,
        inv.category,
        inv.amount,
        format(inv.dueDate, 'yyyy-MM-dd'),
        inv.branchId,
        inv.description,
      ]),
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), sheetName);
    XLSX.writeFile(wb, filename);
    toast.success(`Excel generado (${rows.length} ${rows.length === 1 ? 'pago' : 'pagos'})`);
  };

  const handleExportBatch = (kind: 'bcp' | 'bbva' | 'excel') => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    if (kind === 'excel') {
      exportPaymentsExcel(`tesoreria_pagos_${dateStr}.xlsx`, 'Pagos');
      return;
    }
    exportPaymentsExcel(`plantilla_${kind}_${dateStr}.xlsx`, kind.toUpperCase());
  };

  return (
    <div className="space-y-6 h-full flex flex-col animate-in fade-in duration-150">
      
      {/* Top Panel: KPIs & Actions */}
      <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
        <div className="flex flex-col md:flex-row">
          
          {/* KPIs Section */}
          <div className="flex-1 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
            
            {/* Saldo Real */}
            <div className="p-6 flex flex-col justify-center">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Saldo Real (Banco)</span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-bold text-foreground">
                    {formatCurrencyEs(bankBalance)}
                </span>
              </div>
            </div>

            {/* Seleccionado */}
            <div className="p-6 flex flex-col justify-center bg-primary/5">
              <span className="text-xs font-bold text-primary uppercase tracking-wider mb-2">Seleccionado</span>
              <div className="flex items-baseline gap-1 text-primary">
                <span className="text-3xl font-bold">
                    {formatCurrencyEs(totalSelected)}
                </span>
              </div>
              {selectedByCurrency.hasMix && (
                <span className="mt-1 text-[10px] text-amber-500 font-semibold">
                  ⚠ Mezcla PEN / USD · sin tipo de cambio
                </span>
              )}
              {!selectedByCurrency.hasMix && selectedByCurrency.USD > 0 && (
                <span className="mt-1 text-[10px] text-muted-foreground">USD</span>
              )}
              {selectedByCurrency.hasMix && (
                <span className="text-[10px] text-muted-foreground">
                  PEN {formatCurrencyEs(selectedByCurrency.PEN)} · USD {formatCurrencyEs(selectedByCurrency.USD)}
                </span>
              )}
            </div>

            {/* Saldo Proyectado */}
            <div className="p-6 flex flex-col justify-center">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Saldo Proyectado</span>
              <div className={clsx(
                "flex items-baseline gap-1 text-3xl font-bold",
                projectedBalance < 0 ? "text-red-500" : "text-green-500"
              )}>
                    {formatCurrencyEs(projectedBalance)}
              </div>
            </div>
          </div>

          {/* Actions Section (Right Side) */}
          <div className="p-4 md:w-[340px] bg-muted/20 border-t md:border-t-0 md:border-l border-border flex flex-col gap-3 justify-center">
            {/* Primary: Approve Payment */}
            <button
              disabled={selectedIds.size === 0}
              onClick={() => onApprovePayment?.(Array.from(selectedIds))}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md shadow-sm h-10 flex items-center justify-center gap-2 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckSquare className="w-4 h-4" />
              <span>Aprobar Pago ({selectedIds.size})</span>
            </button>
            <div className="relative flex items-center">
              <div className="flex-1 border-t border-border" />
              <span className="px-2 text-xs text-muted-foreground bg-muted/20">o enviar a banco</span>
              <div className="flex-1 border-t border-border" />
            </div>
             <button
              disabled={selectedIds.size === 0}
              onClick={() => handleExportBatch('bcp')}
              title="Exportación genérica — adaptar al contrato Telecrédito BCP"
              className="w-full bg-indigo-500 hover:bg-indigo-600 text-white font-medium rounded-md shadow-sm h-9 flex items-center justify-center gap-2 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>Exportar Telecrédito BCP</span>
              <Download className="w-4 h-4" />
            </button>
            <div className="flex gap-2">
                <button
                  disabled={selectedIds.size === 0}
                  onClick={() => handleExportBatch('bbva')}
                  title="Exportación genérica — adaptar al contrato BBVA NetCash"
                  className="flex-1 bg-background border border-input text-foreground font-medium rounded-md hover:bg-accent hover:text-accent-foreground h-9 text-xs transition-colors disabled:opacity-50"
                >
                  BBVA NetCash
                </button>
                <button
                  disabled={selectedIds.size === 0}
                  onClick={() => onSchedulePayment(Array.from(selectedIds))}
                  className="flex-1 bg-slate-600 hover:bg-slate-700 text-white font-medium rounded-md h-9 text-xs transition-colors disabled:opacity-50 shadow-sm"
                >
                  Pago Manual
                </button>
            </div>
            <p className="text-xs text-muted-foreground">Formato genérico · Adaptar al contrato bancario antes de enviar</p>
          </div>
        </div>

        {/* Liquidity Projection Strip */}
        <div className="px-6 py-4 border-t border-border bg-card/50 flex flex-col gap-2">
          <div className="flex justify-between items-end">
             <div className="flex flex-col">
                <span className="text-xs font-bold text-muted-foreground uppercase">Proyección Liquidez</span>
                <span className="text-[10px] text-muted-foreground/80">Cobertura de pagos seleccionados</span>
             </div>
             <span className="text-xs font-medium text-muted-foreground">
                {formatPercentEs(liquidityPercent, 1)} Comprometido
             </span>
          </div>
          
          <div className="h-4 w-full bg-emerald-500/20 rounded-full overflow-hidden relative">
             {/* Background (Available) is the container bg */}
             {/* Foreground (Selected/Consumed) */}
             <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${liquidityPercent}%` }}
                className="h-full bg-indigo-500 absolute left-0 top-0"
             />
             {/* Decorative markers */}
             <div className="absolute inset-0 flex justify-between px-1">
                 {[...Array(10)].map((_, i) => (
                     <div key={i} className="w-px h-full bg-background/30" />
                 ))}
             </div>
          </div>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="relative flex-1 w-full max-w-2xl">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input 
            type="text" 
            placeholder="Buscar por proveedor, RUC o número de factura..." 
            className="w-full pl-10 pr-4 h-11 text-sm bg-background border border-input rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all shadow-sm"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
        </div>
        <div className="flex gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={() => handleExportBatch('excel')}
            className="flex-1 md:flex-none px-4 h-11 text-sm font-medium text-foreground bg-background border border-input rounded-lg hover:bg-accent flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            Exportar Excel
          </button>
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm flex-1 flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs font-semibold text-muted-foreground bg-muted/30 border-b border-border">
              <tr>
                <th className="px-6 py-4 w-12 text-center">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 rounded border-input text-primary focus:ring-primary/20"
                    checked={selectedIds.size === pendingInvoices.length && pendingInvoices.length > 0}
                    onChange={toggleAll}
                  />
                </th>
                <th className="px-4 py-4">VENCIMIENTO</th>
                <th className="px-4 py-4">PROVEEDOR</th>
                <th className="px-4 py-4">DOCUMENTO</th>
                <th className="px-4 py-4">CATEGORÍA</th>
                <th className="px-4 py-4 text-right">IMPORTE</th>
                <th className="px-4 py-4">TENTATIVA PAGO</th>
                <th className="px-4 py-4">SEDE</th>
                <th className="px-6 py-4 text-center">ESTADO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <TableSkeletonRows columnsCount={8} rowsCount={5} hasCheckbox={true} />
              ) : pendingInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-16 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                       <div className="p-3 bg-muted rounded-full">
                          <FileText className="w-6 h-6 opacity-50" />
                       </div>
                       <p>No se encontraron facturas pendientes.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                pendingInvoices.map((inv) => {
                  const isOverdue = new Date() > inv.dueDate;
                  const isSelected = selectedIds.has(inv.id);
                  
                  return (
                    <motion.tr 
                      key={inv.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className={clsx(
                        "group transition-colors cursor-pointer",
                        isSelected ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-muted/30"
                      )}
                      onClick={() => toggleSelection(inv.id)}
                    >
                      <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center">
                            <input 
                            type="checkbox" 
                            className="w-4 h-4 rounded border-input text-primary focus:ring-primary/20 cursor-pointer"
                            checked={isSelected}
                            onChange={() => toggleSelection(inv.id)}
                            />
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className={clsx(
                          "flex items-center gap-2 font-medium",
                          isOverdue ? "text-red-500" : "text-foreground"
                        )}>
                            {isOverdue && <AlertCircle className="w-4 h-4" />}
                            {!isOverdue && <CalendarIcon className="w-4 h-4 text-muted-foreground" />}
                            {format(inv.dueDate, 'dd MMM', { locale: es })}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-semibold text-foreground">{inv.providerName}</div>
                        <div className="text-xs text-muted-foreground font-mono mt-0.5">RUC: {inv.providerRuc}</div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-foreground font-medium">{inv.documentType}</div>
                        <div className="text-xs text-muted-foreground font-mono mt-0.5">{inv.documentNumber}</div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex w-fit items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-foreground border border-border">
                            {inv.category}
                          </span>
                          {inv.subcategory || inv.concept ? (
                            <span className="text-[11px] text-muted-foreground">
                              {[inv.subcategory, inv.concept].filter(Boolean).join(' › ')}
                            </span>
                          ) : !inv.id.startsWith('rxh-') ? (
                            <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              Por clasificar
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono font-bold text-foreground">
                        {inv.currency === 'USD' ? (
                          <div>
                            <div>US$ {formatNumberEs(inv.amount, 2)}</div>
                            <div className="text-[11px] font-normal text-muted-foreground">
                              ≈ {formatCurrencyEs(convertToPen(inv.amount, 'USD', inv.exchangeRate, exchangeRateUsdToPen))}
                            </div>
                          </div>
                        ) : (
                          formatCurrencyEs(inv.amount)
                        )}
                      </td>
                      <td className="px-4 py-4 text-muted-foreground text-sm">
                         {format(inv.tentativePaymentDate, 'dd/MM/yyyy')}
                      </td>
                      <td className="px-4 py-4 text-sm text-muted-foreground">
                        {inv.branchId}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-800">
                            Pendiente
                          </span>
                          {onUpdateInvoice && !inv.id.startsWith('rxh-') ? (
                            <button
                              type="button"
                              onClick={() => openClassifyDialog(inv)}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                              title="Clasificar / editar para Flujo de Caja"
                              aria-label="Clasificar obligación"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de clasificación para el analista de Tesorería */}
      <Dialog open={Boolean(editingInv)} onOpenChange={(open) => { if (!open) setEditingInv(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Clasificar obligación para Flujo de Caja</DialogTitle>
            <DialogDescription>
              {editingInv ? `${editingInv.providerName} · ${editingInv.documentType} ${editingInv.documentNumber}` : ''}
            </DialogDescription>
          </DialogHeader>
          {editingInv ? (
            <div className="grid gap-3 py-2">
              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-foreground">Ubicación en Flujo de Caja</p>
                <div className="space-y-1.5">
                  <Label>Categoría</Label>
                  {expenseCategories.length > 0 ? (
                    <Select
                      value={editCategory}
                      onValueChange={(nextCat) => {
                        setEditCategory(nextCat);
                        const subs = config && config[nextCat] ? getSubcategories(config[nextCat]!, nextCat) : [];
                        setEditSubcategory(subs[0]?.name ?? '');
                        setEditConcept(subs[0]?.concepts?.[0]?.name ?? '');
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Selecciona categoría" /></SelectTrigger>
                      <SelectContent>
                        {expenseCategories.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
                  )}
                </div>

                {subcategoriesForEdit.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label>Subcategoría</Label>
                    <Select
                      value={editSubcategory}
                      onValueChange={(nextSub) => {
                        setEditSubcategory(nextSub);
                        const subObj = subcategoriesForEdit.find((s) => s.name === nextSub);
                        setEditConcept(subObj?.concepts?.[0]?.name ?? '');
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Selecciona subcategoría" /></SelectTrigger>
                      <SelectContent>
                        {subcategoriesForEdit.map((s) => (
                          <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                {conceptsForEdit.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label>Concepto</Label>
                    <Select value={editConcept} onValueChange={setEditConcept}>
                      <SelectTrigger><SelectValue placeholder="Selecciona concepto" /></SelectTrigger>
                      <SelectContent>
                        {conceptsForEdit.map((con) => (
                          <SelectItem key={con.id} value={con.name}>{con.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Moneda</Label>
                  <Select value={editCurrency} onValueChange={(v) => setEditCurrency(v as 'PEN' | 'USD')}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PEN">PEN (S/)</SelectItem>
                      <SelectItem value="USD">USD (US$)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Fecha tentativa de pago</Label>
                  <Input type="date" value={editTentativeDate} onChange={(e) => setEditTentativeDate(e.target.value)} />
                </div>
              </div>

              {editCurrency === 'USD' ? (
                <div className="grid grid-cols-2 gap-3 items-end rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">TC aplicado (opcional)</Label>
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      placeholder={`Global: ${exchangeRateUsdToPen}`}
                      value={editExchangeRate}
                      onChange={(e) => setEditExchangeRate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-muted-foreground">Equivalente en soles:</p>
                    <p className="font-bold text-indigo-700 dark:text-indigo-200 tabular-nums">
                      {formatCurrencyEs(
                        convertToPen(
                          editingInv.amount,
                          'USD',
                          editExchangeRate.trim() ? Number(editExchangeRate) : undefined,
                          exchangeRateUsdToPen
                        )
                      )}
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label>Sede</Label>
                {sedesCatalog.length > 0 ? (
                  <Select value={editBranchId} onValueChange={setEditBranchId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Global">Global</SelectItem>
                      {sedesCatalog.map((s) => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={editBranchId} onChange={(e) => setEditBranchId(e.target.value)} />
                )}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingInv(null)}>Cancelar</Button>
            <Button type="button" onClick={handleSaveClassify}>Guardar clasificación</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
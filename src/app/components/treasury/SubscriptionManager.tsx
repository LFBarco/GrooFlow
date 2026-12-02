import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, RefreshCw, Plus, Trash2, CheckCircle2, Pencil, Pause, Play, Sparkles } from 'lucide-react';
import { Invoice, Subscription } from './types';
import { clsx } from 'clsx';
import { formatCurrencyEs, formatNumberEs } from '../../utils/numberFormat';
import { toast } from 'sonner';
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
import { RucSearchField } from '../common/RucSearchField';
import { type ConfigStructure, getSubcategories } from '../../data/initialData';
import { convertToPen, DEFAULT_USD_TO_PEN_RATE } from '../../utils/tripleLayerCashFlow';

import type { Provider } from '../../types';

export type { Subscription } from './types';

interface SubscriptionManagerProps {
  onGenerateInvoice: (invoice: Invoice) => void;
  subscriptions?: Subscription[];
  onUpdateSubscriptions?: (subscriptions: Subscription[]) => void;
  providers?: Provider[];
  config?: ConfigStructure;
  sedesCatalog?: string[];
  exchangeRateUsdToPen?: number;
}

type SubscriptionFormState = {
  name: string;
  providerRuc: string;
  providerName: string;
  amount: string;
  currency: 'PEN' | 'USD';
  exchangeRate: string;
  dayOfMonth: string;
  category: string;
  subcategory: string;
  concept: string;
  branchId: string;
  frequency: Subscription['frequency'];
  active: boolean;
};

const EMPTY_FORM: SubscriptionFormState = {
  name: '',
  providerRuc: '',
  providerName: '',
  amount: '',
  currency: 'PEN',
  exchangeRate: '',
  dayOfMonth: '1',
  category: '',
  subcategory: '',
  concept: '',
  branchId: 'Global',
  frequency: 'monthly',
  active: true,
};

const FREQUENCY_LABEL: Record<Subscription['frequency'], string> = {
  monthly: 'Mensual',
  weekly: 'Semanal',
  quarterly: 'Trimestral',
};

export const SubscriptionManager: React.FC<SubscriptionManagerProps> = ({
  onGenerateInvoice,
  subscriptions: externalSubscriptions,
  onUpdateSubscriptions,
  providers,
  config,
  sedesCatalog = [],
  exchangeRateUsdToPen = DEFAULT_USD_TO_PEN_RATE,
}) => {
  const [subscriptions, setSubscriptionsState] = useState<Subscription[]>(externalSubscriptions ?? []);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [form, setForm] = useState<SubscriptionFormState>(EMPTY_FORM);

  const setSubscriptions = (updater: Subscription[] | ((prev: Subscription[]) => Subscription[])) => {
    setSubscriptionsState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onUpdateSubscriptions?.(next);
      return next;
    });
  };

  React.useEffect(() => {
    if (externalSubscriptions !== undefined) setSubscriptionsState(externalSubscriptions);
  }, [externalSubscriptions]);

  const expenseCategories = useMemo(() => {
    if (!config) return [] as string[];
    return Object.entries(config)
      .filter(([, def]) => def && typeof def === 'object' && def.type === 'expense')
      .map(([name]) => name);
  }, [config]);

  const subcategoriesForCategory = useMemo(() => {
    if (!config || !form.category || !config[form.category]) return [];
    return getSubcategories(config[form.category]!, form.category);
  }, [config, form.category]);

  const conceptsForSubcategory = useMemo(() => {
    const sub = subcategoriesForCategory.find((s) => s.name === form.subcategory);
    return sub?.concepts ?? [];
  }, [subcategoriesForCategory, form.subcategory]);

  const openCreateDialog = () => {
    const defaultCat = expenseCategories[0] ?? 'Servicios Básicos';
    const subs = config && config[defaultCat] ? getSubcategories(config[defaultCat]!, defaultCat) : [];
    const defaultSub = subs[0]?.name ?? '';
    const defaultCon = subs[0]?.concepts?.[0]?.name ?? '';
    setEditingSub(null);
    setForm({
      ...EMPTY_FORM,
      category: defaultCat,
      subcategory: defaultSub,
      concept: defaultCon,
      branchId: sedesCatalog[0] || 'Global',
    });
    setDialogOpen(true);
  };

  const openEditDialog = (sub: Subscription) => {
    setEditingSub(sub);
    const cat = sub.category || expenseCategories[0] || '';
    const subs = config && cat && config[cat] ? getSubcategories(config[cat]!, cat) : [];
    const matchedSub =
      (sub.subcategory && subs.find((s) => s.name.toLowerCase() === sub.subcategory!.toLowerCase())?.name) ||
      sub.subcategory ||
      subs[0]?.name ||
      '';
    const subObj = subs.find((s) => s.name === matchedSub);
    const matchedCon =
      (sub.concept &&
        subObj?.concepts.find((c) => c.name.toLowerCase() === sub.concept!.toLowerCase())?.name) ||
      sub.concept ||
      subObj?.concepts?.[0]?.name ||
      '';
    setForm({
      name: sub.name,
      providerRuc: sub.providerRuc || '',
      providerName: sub.providerName,
      amount: String(sub.amount || ''),
      currency: sub.currency === 'USD' ? 'USD' : 'PEN',
      exchangeRate: sub.exchangeRate ? String(sub.exchangeRate) : '',
      dayOfMonth: String(sub.dayOfMonth || 1),
      category: cat,
      subcategory: matchedSub,
      concept: matchedCon,
      branchId: sub.branchId || 'Global',
      frequency: sub.frequency || 'monthly',
      active: sub.active !== false,
    });
    setDialogOpen(true);
  };

  const handleCategoryChange = (nextCategory: string) => {
    const subs = config && config[nextCategory] ? getSubcategories(config[nextCategory]!, nextCategory) : [];
    const firstSub = subs[0]?.name ?? '';
    const firstCon = subs[0]?.concepts?.[0]?.name ?? '';
    setForm((prev) => ({
      ...prev,
      category: nextCategory,
      subcategory: firstSub,
      concept: firstCon,
    }));
  };

  const handleSubcategoryChange = (nextSub: string) => {
    const subObj = subcategoriesForCategory.find((s) => s.name === nextSub);
    const firstCon = subObj?.concepts?.[0]?.name ?? '';
    setForm((prev) => ({
      ...prev,
      subcategory: nextSub,
      concept: firstCon,
    }));
  };

  const handleGenerate = (sub: Subscription) => {
    const currency: 'PEN' | 'USD' = sub.currency === 'USD' ? 'USD' : 'PEN';
    const now = new Date();
    const dueDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      Math.min(sub.dayOfMonth || 1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())
    );
    const newInvoice: Invoice = {
      id: `auto-${Date.now()}`,
      documentNumber: `REC-${now.getMonth() + 1}-${sub.dayOfMonth}`,
      documentType: 'Servicio',
      providerName: sub.providerName,
      providerRuc: sub.providerRuc || '',
      amount: sub.amount,
      currency,
      exchangeRate: currency === 'USD' ? sub.exchangeRate : undefined,
      issueDate: now,
      dueDate,
      tentativePaymentDate: dueDate,
      category: sub.category,
      subcategory: sub.subcategory,
      concept: sub.concept,
      subscriptionId: sub.id,
      status: 'pending',
      branchId: sub.branchId || 'Global',
      description: `Generado automáticamente: ${sub.name}`,
    };

    onGenerateInvoice(newInvoice);
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === sub.id ? { ...s, lastGenerated: now } : s))
    );
    toast.success(`Obligación generada: ${sub.name}`);
  };

  const handleSave = () => {
    const amount = Number(form.amount);
    const dayOfMonth = Math.min(31, Math.max(1, Number(form.dayOfMonth) || 1));
    if (!form.name.trim() || !form.providerName.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast.error('Completa nombre, proveedor y un monto válido.');
      return;
    }
    if (!form.category.trim()) {
      toast.error('Selecciona una categoría del flujo de caja.');
      return;
    }
    const parsedRate =
      form.currency === 'USD' && form.exchangeRate.trim()
        ? Number(form.exchangeRate)
        : undefined;
    if (
      form.currency === 'USD' &&
      form.exchangeRate.trim() &&
      (!Number.isFinite(parsedRate) || (parsedRate ?? 0) <= 0)
    ) {
      toast.error('Ingresa un tipo de cambio válido o déjalo vacío para usar el TC global.');
      return;
    }

    const now = new Date();
    const clampedCurrentMonthDay = Math.min(
      dayOfMonth,
      new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    );
    const nextDueDate = new Date(now.getFullYear(), now.getMonth(), clampedCurrentMonthDay);
    if (nextDueDate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      nextDueDate.setMonth(nextDueDate.getMonth() + 1);
    }

    const nextSub: Subscription = {
      id: editingSub?.id ?? `sub-${Date.now()}`,
      name: form.name.trim(),
      providerName: form.providerName.trim(),
      providerRuc: form.providerRuc.trim() || undefined,
      amount,
      currency: form.currency,
      exchangeRate: parsedRate,
      frequency: form.frequency,
      dayOfMonth,
      category: form.category.trim(),
      subcategory: form.subcategory.trim() || undefined,
      concept: form.concept.trim() || undefined,
      branchId: form.branchId.trim() || 'Global',
      active: form.active,
      autoGenerate: true,
      lastGenerated: editingSub?.lastGenerated,
      nextDueDate,
    };

    setSubscriptions((prev) =>
      editingSub
        ? prev.map((s) => (s.id === editingSub.id ? nextSub : s))
        : [nextSub, ...prev]
    );
    setForm(EMPTY_FORM);
    setEditingSub(null);
    setDialogOpen(false);
    toast.success(
      editingSub
        ? 'Suscripción actualizada y proyectada en Flujo de Caja'
        : 'Suscripción registrada y proyectada en Flujo de Caja'
    );
  };

  const toggleActive = (sub: Subscription) => {
    const nextActive = sub.active === false;
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === sub.id ? { ...s, active: nextActive } : s))
    );
    toast.success(nextActive ? 'Proyección reactivada en Flujo de Caja' : 'Suscripción pausada');
  };

  const previewPen = useMemo(() => {
    const amt = Number(form.amount) || 0;
    if (amt <= 0) return 0;
    const itemRate = form.exchangeRate.trim() ? Number(form.exchangeRate) : undefined;
    return convertToPen(amt, form.currency, itemRate, exchangeRateUsdToPen);
  }, [form.amount, form.currency, form.exchangeRate, exchangeRateUsdToPen]);

  const totalMonthlyPen = useMemo(() => {
    return subscriptions.reduce((acc, s) => {
      if (s.active === false) return acc;
      const pen = convertToPen(s.amount, s.currency, s.exchangeRate, exchangeRateUsdToPen);
      if (s.frequency === 'weekly') return acc + pen * 4;
      if (s.frequency === 'quarterly') return acc + pen / 3;
      return acc + pen;
    }, 0);
  }, [subscriptions, exchangeRateUsdToPen]);

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <RefreshCw className="w-6 h-6 text-indigo-500" />
            Suscripciones y Gastos Recurrentes
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Define pagos fijos (alquileres en USD/PEN, servicios, sistemas). Se proyectan en automático en el{' '}
            <span className="font-medium text-foreground">Flujo de Caja (PROJ)</span> en su categoría y subcategoría exacta.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-indigo-700 dark:text-indigo-200">
              <Sparkles className="h-3 w-3" /> TC referencial USD → PEN: S/ {formatNumberEs(exchangeRateUsdToPen, 3)}
            </span>
            {subscriptions.length > 0 ? (
              <span>
                Compromiso mensual estimado (activas):{' '}
                <strong className="text-foreground">{formatCurrencyEs(totalMonthlyPen)}</strong>
              </span>
            ) : null}
          </div>
        </div>
        <Button type="button" onClick={openCreateDialog} className="gap-2">
          <Plus className="w-4 h-4" />
          Nueva Suscripción
        </Button>
      </div>

      {subscriptions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-16 px-6 text-center">
          <RefreshCw className="w-12 h-12 text-muted-foreground/30 mb-3" />
          <p className="text-sm font-medium text-foreground">No hay suscripciones registradas</p>
          <p className="text-sm text-muted-foreground mt-1 max-w-md">
            Agrega alquileres (en soles o dólares), internet, seguros o sistemas para proyectarlos automáticamente cada mes en el Flujo de Caja.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {subscriptions.map((sub) => {
            const isActive = sub.active !== false;
            const isUsd = sub.currency === 'USD';
            const penAmount = convertToPen(sub.amount, sub.currency, sub.exchangeRate, exchangeRateUsdToPen);
            const daysUntilDue = Math.ceil((sub.nextDueDate.getTime() - new Date().getTime()) / (1000 * 3600 * 24));
            const isDueSoon = isActive && daysUntilDue <= 7 && daysUntilDue >= 0;
            const now = new Date();
            const alreadyGeneratedThisMonth =
              sub.lastGenerated &&
              sub.lastGenerated.getMonth() === now.getMonth() &&
              sub.lastGenerated.getFullYear() === now.getFullYear();

            return (
              <motion.div
                key={sub.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={clsx(
                  'bg-card rounded-xl border border-border p-5 shadow-sm hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between',
                  !isActive && 'opacity-65'
                )}
              >
                <div
                  className={clsx(
                    'absolute top-0 left-0 w-1 h-full',
                    !isActive ? 'bg-muted-foreground/40' : isDueSoon ? 'bg-amber-500' : 'bg-indigo-500/70'
                  )}
                />

                <div>
                  <div className="flex justify-between items-start gap-2 mb-3 pl-2">
                    <div className="min-w-0">
                      <h3 className="font-bold text-foreground truncate" title={sub.name}>
                        {sub.name}
                      </h3>
                      <p className="text-xs text-muted-foreground truncate" title={sub.providerName}>
                        {sub.providerName}
                      </p>
                    </div>
                    <span
                      className={clsx(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {isActive ? 'En Flujo' : 'Pausada'}
                    </span>
                  </div>

                  {/* Ruta Categoría › Subcategoría › Concepto */}
                  <div className="pl-2 mb-3">
                    <div className="rounded-lg bg-muted/40 border border-border/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">{sub.category}</span>
                      {sub.subcategory ? <span> › {sub.subcategory}</span> : null}
                      {sub.concept && sub.concept !== sub.subcategory ? <span> › {sub.concept}</span> : null}
                      {sub.branchId && sub.branchId !== 'Global' ? (
                        <span className="ml-1.5 text-indigo-600 dark:text-indigo-300">· {sub.branchId}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-2 pl-2 text-sm">
                    <div className="flex justify-between items-baseline">
                      <span className="text-muted-foreground">Monto Fijo:</span>
                      <div className="text-right">
                        <span className="font-bold text-foreground tabular-nums">
                          {isUsd
                            ? `US$ ${formatNumberEs(sub.amount, 2)}`
                            : formatCurrencyEs(sub.amount)}
                        </span>
                        {isUsd ? (
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            ≈ {formatCurrencyEs(penAmount)}{' '}
                            <span className="opacity-75">
                              (TC {formatNumberEs(sub.exchangeRate || exchangeRateUsdToPen, 2)})
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Frecuencia:</span>
                      <span className="bg-primary/10 text-primary px-2 py-0.5 rounded font-medium">
                        {FREQUENCY_LABEL[sub.frequency] ?? sub.frequency} · Día {sub.dayOfMonth}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs items-center">
                      <span className="text-muted-foreground">Próximo Vencimiento:</span>
                      <div
                        className={clsx(
                          'flex items-center gap-1 font-medium',
                          isDueSoon ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'
                        )}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        {sub.nextDueDate.toLocaleDateString('es-PE')}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pl-2 pt-3 border-t border-border flex items-center justify-between gap-1.5">
                  {alreadyGeneratedThisMonth ? (
                    <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-full">
                      <CheckCircle2 className="w-3 h-3" />
                      Obligación generada
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleGenerate(sub)}
                      className="flex-1 bg-background border border-primary/30 text-primary hover:bg-primary/5 text-xs py-1.5 px-2 rounded-lg transition-colors flex items-center justify-center gap-1.5 font-medium"
                    >
                      Generar Obligación
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditDialog(sub)}
                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
                    title="Editar suscripción"
                    aria-label="Editar suscripción"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(sub)}
                    className="p-1.5 text-muted-foreground hover:text-amber-600 hover:bg-amber-500/10 rounded-lg transition-colors"
                    title={isActive ? 'Pausar proyección en flujo' : 'Reactivar proyección en flujo'}
                    aria-label={isActive ? 'Pausar suscripción' : 'Reactivar suscripción'}
                  >
                    {isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubscriptions((prev) => prev.filter((s) => s.id !== sub.id));
                      toast.success('Suscripción eliminada');
                    }}
                    className="p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                    title="Eliminar suscripción"
                    aria-label="Eliminar suscripción"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(next) => {
          setDialogOpen(next);
          if (!next) setEditingSub(null);
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingSub ? 'Editar suscripción' : 'Nueva suscripción'}</DialogTitle>
            <DialogDescription>
              Al guardar, se proyectará automáticamente en la capa PROJ del Flujo de Caja en la categoría, subcategoría y concepto elegidos.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="sub-name">Nombre *</Label>
              <Input
                id="sub-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Alquiler San Borja"
              />
            </div>

            <RucSearchField
              id="sub-provider-ruc"
              label="RUC del Proveedor"
              placeholder="Ingrese RUC (11 dígitos)"
              rucValue={form.providerRuc}
              providers={providers}
              onRucChange={(val) => setForm((prev) => ({ ...prev, providerRuc: val }))}
              onRazonSocialFound={(info) => {
                setForm((prev) => ({ ...prev, providerName: info.razonSocial }));
              }}
            />

            <div className="space-y-1.5">
              <Label htmlFor="sub-provider">Proveedor / Razón social *</Label>
              <Input
                id="sub-provider"
                value={form.providerName}
                onChange={(e) => setForm({ ...form, providerName: e.target.value })}
                placeholder="Razón social del proveedor o arrendador"
              />
            </div>

            {/* Moneda, Monto y TC */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Moneda</Label>
                <Select
                  value={form.currency}
                  onValueChange={(v) => setForm((prev) => ({ ...prev, currency: v as 'PEN' | 'USD' }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PEN">PEN (S/)</SelectItem>
                    <SelectItem value="USD">USD (US$)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label htmlFor="sub-amount">
                  Monto ({form.currency === 'USD' ? 'US$' : 'S/'}) *
                </Label>
                <Input
                  id="sub-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
            </div>

            {form.currency === 'USD' ? (
              <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="sub-rate" className="text-xs">
                      TC pactado (opcional)
                    </Label>
                    <Input
                      id="sub-rate"
                      type="number"
                      min="0"
                      step="0.001"
                      placeholder={`Global: ${exchangeRateUsdToPen}`}
                      value={form.exchangeRate}
                      onChange={(e) => setForm({ ...form, exchangeRate: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-muted-foreground">Equivalente proyectado:</p>
                    <p className="text-sm font-bold text-indigo-700 dark:text-indigo-200 tabular-nums">
                      {formatCurrencyEs(previewPen)}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Si lo dejas vacío, se convertirá con el TC global del Flujo de Caja (S/ {formatNumberEs(exchangeRateUsdToPen, 3)}).
                </p>
              </div>
            ) : null}

            {/* Frecuencia, Día y Sede */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Frecuencia</Label>
                <Select
                  value={form.frequency}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, frequency: v as Subscription['frequency'] }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Mensual</SelectItem>
                    <SelectItem value="weekly">Semanal</SelectItem>
                    <SelectItem value="quarterly">Trimestral</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sub-day">Día del mes</Label>
                <Input
                  id="sub-day"
                  type="number"
                  min="1"
                  max="31"
                  value={form.dayOfMonth}
                  onChange={(e) => setForm({ ...form, dayOfMonth: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Sede</Label>
                {sedesCatalog.length > 0 ? (
                  <Select
                    value={form.branchId || 'Global'}
                    onValueChange={(v) => setForm((prev) => ({ ...prev, branchId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Global">Global</SelectItem>
                      {sedesCatalog.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={form.branchId}
                    onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    placeholder="Global"
                  />
                )}
              </div>
            </div>

            {/* Clasificación en Flujo de Caja: Categoría -> Subcategoría -> Concepto */}
            <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-2.5">
              <p className="text-xs font-semibold text-foreground">
                Ubicación exacta en el Flujo de Caja
              </p>
              <div className="space-y-1.5">
                <Label>Categoría *</Label>
                {expenseCategories.length > 0 ? (
                  <Select value={form.category} onValueChange={handleCategoryChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {expenseCategories.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Ej. Servicios Básicos"
                  />
                )}
              </div>

              {subcategoriesForCategory.length > 0 ? (
                <div className="space-y-1.5">
                  <Label>Subcategoría *</Label>
                  <Select value={form.subcategory} onValueChange={handleSubcategoryChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona subcategoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {subcategoriesForCategory.map((sub) => (
                        <SelectItem key={sub.id} value={sub.name}>
                          {sub.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              {conceptsForSubcategory.length > 0 ? (
                <div className="space-y-1.5">
                  <Label>Concepto *</Label>
                  <Select
                    value={form.concept}
                    onValueChange={(v) => setForm((prev) => ({ ...prev, concept: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona concepto" />
                    </SelectTrigger>
                    <SelectContent>
                      {conceptsForSubcategory.map((con) => (
                        <SelectItem key={con.id} value={con.name}>
                          {con.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSave}>
              {editingSub ? 'Guardar cambios' : 'Guardar y proyectar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { SupplierProductsSettings } from '../types/supplierProducts';
import { repository } from '../services/repository';
import { useDebouncedKvSave } from './useDebouncedKvSave';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import { SUPPLIER_PRODUCTS_KV_KEY, mergeSupplierProductsSettings } from '../utils/supplierProductsData';

export function useSupplierProductsState(canEdit = true) {
  const [settings, setSettings] = useState<SupplierProductsSettings>(() => mergeSupplierProductsSettings());
  const [loading, setLoading] = useState(true);
  // Guardado con retardo vía api.saveKey: reintenta hasta confirmar y avisa antes de F5 si queda algo pendiente.
  const { saving, persistNow, schedule, isBusy } = useDebouncedKvSave<SupplierProductsSettings>({
    kvKey: SUPPLIER_PRODUCTS_KV_KEY,
    errorMessage: 'No se pudo guardar el catálogo de proveedores.',
    permissionMessage: 'Sin permiso para guardar ofertas de proveedor; los cambios no se conservarán al recargar.',
    delayMs: 350,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await repository.kv.get<SupplierProductsSettings>(SUPPLIER_PRODUCTS_KV_KEY);
        if (cancelled) return;
        setSettings(mergeSupplierProductsSettings(raw));
      } catch {
        if (!cancelled) toast.error('No se pudo cargar el catálogo proveedor–producto.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = useCallback(
    (updater: (prev: SupplierProductsSettings) => SupplierProductsSettings, message?: string) => {
      if (!canEdit) {
        toast.error('No tienes permiso para editar ofertas de proveedor.');
        return;
      }
      setSettings((prev) => {
        const next = updater(prev);
        schedule(next, message);
        return next;
      });
    },
    [canEdit, schedule]
  );

  useKvKeyCrossTab<SupplierProductsSettings>(SUPPLIER_PRODUCTS_KV_KEY, (value) =>
    setSettings(mergeSupplierProductsSettings(value)), isBusy);

  return { settings, loading, saving, updateSettings, persistNow };
}

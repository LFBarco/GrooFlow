import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { SupplierProductsSettings } from '../types/supplierProducts';
import { api } from '../services/api';
import { repository } from '../services/repository';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import {
  SUPPLIER_PRODUCTS_KV_KEY,
  mergeSupplierProductsSettings,
} from '../utils/supplierProductsData';

export function useSupplierProductsState(canEdit = true) {
  const [settings, setSettings] = useState<SupplierProductsSettings>(() =>
    mergeSupplierProductsSettings()
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const persistNow = useCallback(async (next: SupplierProductsSettings, message?: string) => {
    setSaving(true);
    try {
      // api.saveKey: reintentos de red + aviso inmediato a otras pestañas (BroadcastChannel).
      if (!(await api.saveKey(SUPPLIER_PRODUCTS_KV_KEY, next))) throw new Error('saveKey');
      if (message) toast.success(message);
      return true;
    } catch {
      toast.error('No se pudo guardar el catálogo de proveedores.');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const updateSettings = useCallback(
    (updater: (prev: SupplierProductsSettings) => SupplierProductsSettings, message?: string) => {
      if (!canEdit) {
        toast.error('No tienes permiso para editar ofertas de proveedor.');
        return;
      }
      setSettings((prev) => {
        const next = updater(prev);
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null;
          void persistNow(next, message);
        }, 350);
        return next;
      });
    },
    [canEdit, persistNow]
  );

  useKvKeyCrossTab<SupplierProductsSettings>(
    SUPPLIER_PRODUCTS_KV_KEY,
    (value) => setSettings(mergeSupplierProductsSettings(value)),
    () => saving || saveTimerRef.current !== null
  );

  return { settings, loading, saving, updateSettings, persistNow };
}

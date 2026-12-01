import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { MarketingEventosSettings } from '../types/marketingEventos';
import { api } from '../services/api';
import { repository } from '../services/repository';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import {
  MARKETING_EVENTOS_SETTINGS_KV_KEY,
  mergeMarketingEventosSettings,
} from '../utils/marketingEventosData';

export function useMarketingEventosModuleState(canEdit: boolean) {
  const [settings, setSettings] = useState<MarketingEventosSettings>(() =>
    mergeMarketingEventosSettings()
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await repository.kv.get<MarketingEventosSettings>(
          MARKETING_EVENTOS_SETTINGS_KV_KEY
        );
        if (cancelled) return;
        setSettings(mergeMarketingEventosSettings(raw));
      } catch {
        if (!cancelled) toast.error('No se pudo cargar Marketing Eventos.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistNow = useCallback(async (next: MarketingEventosSettings, message?: string) => {
    setSaving(true);
    try {
      // api.saveKey: reintentos de red + aviso inmediato a otras pestañas (BroadcastChannel).
      if (!(await api.saveKey(MARKETING_EVENTOS_SETTINGS_KV_KEY, next))) throw new Error('saveKey');
      if (message) toast.success(message);
      return true;
    } catch {
      toast.error('No se pudo guardar Marketing Eventos.');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const updateSettings = useCallback(
    (updater: (prev: MarketingEventosSettings) => MarketingEventosSettings, message?: string) => {
      if (!canEdit) {
        toast.error('No tienes permiso para editar Marketing Eventos.');
        return;
      }
      setSettings((prev) => {
        const next = updater(prev);
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null;
          void persistNow(next, message);
        }, 400);
        return next;
      });
    },
    [canEdit, persistNow]
  );

  useKvKeyCrossTab<MarketingEventosSettings>(
    MARKETING_EVENTOS_SETTINGS_KV_KEY,
    (value) => setSettings(mergeMarketingEventosSettings(value)),
    () => saving || saveTimerRef.current !== null
  );

  return { settings, loading, saving, updateSettings, persistNow };
}

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { MarketingEventosSettings } from '../types/marketingEventos';
import { repository } from '../services/repository';
import { useDebouncedKvSave } from './useDebouncedKvSave';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import { MARKETING_EVENTOS_SETTINGS_KV_KEY, mergeMarketingEventosSettings } from '../utils/marketingEventosData';

export function useMarketingEventosModuleState(canEdit: boolean) {
  const [settings, setSettings] = useState<MarketingEventosSettings>(() => mergeMarketingEventosSettings());
  const [loading, setLoading] = useState(true);
  // Guardado con retardo vía api.saveKey: reintenta hasta confirmar y avisa antes de F5 si queda algo pendiente.
  const { saving, persistNow, schedule, isBusy } = useDebouncedKvSave<MarketingEventosSettings>({
    kvKey: MARKETING_EVENTOS_SETTINGS_KV_KEY,
    errorMessage: 'No se pudo guardar Marketing Eventos.',
    permissionMessage: 'Sin permiso para guardar Marketing Eventos; los cambios no se conservarán al recargar.',
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await repository.kv.get<MarketingEventosSettings>(MARKETING_EVENTOS_SETTINGS_KV_KEY);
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

  const updateSettings = useCallback(
    (updater: (prev: MarketingEventosSettings) => MarketingEventosSettings, message?: string) => {
      if (!canEdit) {
        toast.error('No tienes permiso para editar Marketing Eventos.');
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

  useKvKeyCrossTab<MarketingEventosSettings>(MARKETING_EVENTOS_SETTINGS_KV_KEY, (value) =>
    setSettings(mergeMarketingEventosSettings(value)), isBusy);

  return { settings, loading, saving, updateSettings, persistNow };
}

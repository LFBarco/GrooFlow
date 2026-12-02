import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { RrhhSettings } from '../types/rrhh';
import { repository } from '../services/repository';
import { useDebouncedKvSave } from './useDebouncedKvSave';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import { RRHH_SETTINGS_KV_KEY, mergeRrhhSettings } from '../utils/rrhhData';

export function useRrhhModuleState(canEdit: boolean) {
  const [settings, setSettings] = useState<RrhhSettings>(() => mergeRrhhSettings());
  const [loading, setLoading] = useState(true);
  // Guardado con retardo vía api.saveKey: reintenta hasta confirmar y avisa antes de F5 si queda algo pendiente.
  const { saving, persistNow, schedule, isBusy } = useDebouncedKvSave<RrhhSettings>({
    kvKey: RRHH_SETTINGS_KV_KEY,
    errorMessage: 'No se pudo guardar Recursos Humanos.',
    permissionMessage: 'Sin permiso para guardar Recursos Humanos; los cambios no se conservarán al recargar.',
    // Los colaboradores viven en SQL (/rrhh); no se duplican en el KV.
    toPayload: (next) => ({ ...next, employees: [] }),
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await repository.kv.get<RrhhSettings>(RRHH_SETTINGS_KV_KEY);
        if (cancelled) return;
        setSettings(mergeRrhhSettings(raw));
      } catch {
        if (!cancelled) toast.error('No se pudo cargar el módulo de Recursos Humanos.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = useCallback(
    (updater: (prev: RrhhSettings) => RrhhSettings, message?: string) => {
      if (!canEdit) {
        toast.error('No tienes permiso para editar Recursos Humanos.');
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

  useKvKeyCrossTab<RrhhSettings>(RRHH_SETTINGS_KV_KEY, (value) =>
    setSettings((prev) => ({ ...mergeRrhhSettings(value), employees: prev.employees })), isBusy);

  return { settings, loading, saving, updateSettings, persistNow };
}

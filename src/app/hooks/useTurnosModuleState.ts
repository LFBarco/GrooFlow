import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { AsistenciaSettings } from '../types/asistencia';
import type { User } from '../types';
import type { TurnosSettings } from '../types/turnos';
import { repository } from '../services/repository';
import { useDebouncedKvSave } from './useDebouncedKvSave';
import { useKvKeyCrossTab } from './useKvKeyCrossTab';
import {
  TURNOS_SETTINGS_KV_KEY,
  buildRosterFromSources,
  mergeTurnosSettings,
} from '../utils/turnosData';

export function useTurnosModuleState(input: {
  users: User[];
  asistencia?: AsistenciaSettings | null;
  sedeCatalog?: string[];
  canEdit: boolean;
}) {
  const [settings, setSettings] = useState<TurnosSettings>(() => mergeTurnosSettings());
  const [loading, setLoading] = useState(true);
  // Guardado con retardo vía api.saveKey: reintenta hasta confirmar y avisa antes de F5 si queda algo pendiente.
  const { saving, persistNow, schedule, isBusy } = useDebouncedKvSave<TurnosSettings>({
    kvKey: TURNOS_SETTINGS_KV_KEY,
    errorMessage: 'No se pudo guardar los turnos.',
    permissionMessage: 'Sin permiso para guardar turnos; los cambios no se conservarán al recargar.',
  });
  const latestRef = useRef(settings);
  const turnosRawRef = useRef<TurnosSettings | null>(null);
  const builtOnceRef = useRef(false);
  latestRef.current = settings;

  const usersLen = input.users.length;
  const staffLen = input.asistencia?.staff?.length ?? 0;
  const sedeCatalogKey = (input.sedeCatalog ?? []).join('\0');

  const rebuildRoster = useCallback(
    (base: TurnosSettings): TurnosSettings => ({
      ...base,
      roster: buildRosterFromSources({
        users: input.users,
        asistencia: input.asistencia,
        existing: base.roster,
        sedeCatalog: input.sedeCatalog,
      }),
      rosterSyncedAt: new Date().toISOString(),
    }),
    [input.users, input.asistencia, input.sedeCatalog]
  );

  // Carga KV. Solo construye roster si ya hay organigrama/usuarios (evita flash código→nombre).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await repository.kv.get<TurnosSettings>(TURNOS_SETTINGS_KV_KEY);
        if (cancelled) return;
        const merged = mergeTurnosSettings(raw);
        turnosRawRef.current = merged;
        if (staffLen > 0 || usersLen > 0) {
          setSettings(rebuildRoster(merged));
          builtOnceRef.current = true;
        } else {
          setSettings({ ...merged, roster: [] });
        }
      } catch {
        if (!cancelled) toast.error('No se pudo cargar la planificación de turnos.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si al montar aún no había fuentes, construir una sola vez cuando lleguen.
  useEffect(() => {
    if (loading || builtOnceRef.current) return;
    if (staffLen === 0 && usersLen === 0) return;
    const base = turnosRawRef.current ?? latestRef.current;
    setSettings(rebuildRoster(base));
    builtOnceRef.current = true;
  }, [loading, staffLen, usersLen, sedeCatalogKey, rebuildRoster]);

  const updateSettings = useCallback(
    (updater: (prev: TurnosSettings) => TurnosSettings, message?: string) => {
      if (!input.canEdit) {
        toast.error('No tienes permiso para editar turnos.');
        return;
      }
      setSettings((prev) => {
        const next = updater(prev);
        schedule(next, message);
        return next;
      });
    },
    [input.canEdit, schedule]
  );

  const syncRoster = useCallback(() => {
    updateSettings(
      (prev) => rebuildRoster(prev),
      'Personal sincronizado desde organigrama (maestro Buk.pe).'
    );
  }, [rebuildRoster, updateSettings]);

  useKvKeyCrossTab<TurnosSettings>(
    TURNOS_SETTINGS_KV_KEY,
    (value) => {
      const merged = mergeTurnosSettings(value);
      turnosRawRef.current = merged;
      setSettings(builtOnceRef.current ? rebuildRoster(merged) : merged);
    },
    isBusy
  );

  return {
    settings,
    loading,
    saving,
    updateSettings,
    syncRoster,
    persistNow,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { api } from '../services/api';
import { takeKvPermissionDenied } from '../utils/kvWriteAccess';
import {
  clearModuleSave,
  markModuleSaveFailed,
  markModuleSavePending,
} from '../utils/moduleSaveRegistry';

/** Espera antes de reintentar tras un fallo: 5 s, 10 s, 20 s, 40 s y luego cada 60 s. */
export function moduleSaveRetryDelayMs(failures: number): number {
  return Math.min(60_000, 5_000 * 2 ** Math.max(0, failures - 1));
}

/**
 * Guardado con retardo de la configuración KV de un módulo.
 *
 * - Usa api.saveKey (reintentos de red + aviso a otras pestañas).
 * - Si falla por red/servidor, reintenta solo con el último valor hasta que se guarde.
 * - Si el servidor niega el permiso, avisa una vez y deja de intentar.
 * - Mientras haya algo sin confirmar, F5/cerrar la pestaña muestra el aviso del navegador
 *   (moduleSaveRegistry + useUnsavedWorkGuard).
 */
export function useDebouncedKvSave<T>(options: {
  kvKey: string;
  errorMessage: string;
  permissionMessage?: string;
  delayMs?: number;
  toPayload?: (value: T) => unknown;
}) {
  const { kvKey, delayMs = 400 } = options;
  const [saving, setSaving] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<{ value: T; message?: string } | null>(null);
  const failuresRef = useRef(0);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  const persistNow = useCallback(
    async (next: T, message?: string): Promise<boolean> => {
      const opts = optionsRef.current;
      latestRef.current = { value: next, message };
      markModuleSavePending(kvKey);
      savingRef.current = true;
      if (mountedRef.current) setSaving(true);
      let ok = false;
      try {
        ok = await api.saveKey(kvKey, opts.toPayload ? opts.toPayload(next) : next);
      } catch {
        ok = false;
      } finally {
        savingRef.current = false;
        if (mountedRef.current) setSaving(false);
      }

      if (ok) {
        failuresRef.current = 0;
        // Si llegó otro cambio mientras guardaba, su timer sigue en cola: no limpiar aún.
        if (!timerRef.current) clearModuleSave(kvKey);
        if (message) toast.success(message);
        return true;
      }

      if (takeKvPermissionDenied(kvKey)) {
        failuresRef.current = 0;
        clearModuleSave(kvKey);
        toast.error(opts.permissionMessage ?? 'No tienes permiso para guardar estos cambios; no se conservarán al recargar.');
        return false;
      }

      failuresRef.current += 1;
      markModuleSaveFailed(kvKey);
      if (failuresRef.current === 1) {
        toast.error(`${opts.errorMessage} Se reintentará automáticamente; no cierres la pestaña.`);
      }
      if (!timerRef.current) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          const latest = latestRef.current;
          if (latest) void persistNow(latest.value, latest.message);
        }, moduleSaveRetryDelayMs(failuresRef.current));
      }
      return false;
    },
    [kvKey]
  );

  const schedule = useCallback(
    (next: T, message?: string) => {
      latestRef.current = { value: next, message };
      markModuleSavePending(kvKey);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void persistNow(next, message);
      }, delayMs);
    },
    [kvKey, delayMs, persistNow]
  );

  /** true si hay cambios locales sin confirmar (para no aplicar encima datos de otra pestaña). */
  const isBusy = useCallback(() => savingRef.current || timerRef.current !== null, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Al salir del módulo con un cambio en cola, guardarlo ya en lugar de perderlo.
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
        const latest = latestRef.current;
        if (latest) void persistNow(latest.value);
      }
    };
  }, [persistNow]);

  return { saving, persistNow, schedule, isBusy };
}

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { toast } from 'sonner';

import { repository } from '../services/repository';

/**
 * Carga bajo demanda de un dominio KV pesado (plan de cierre, punto 8).
 *
 * El bootstrap ya no trae estas claves (ver DEFERRED_REST_KV_KEYS). La primera vez que el
 * usuario abre el módulo se pide la clave, se aplica y se marca como hidratada; desde ese
 * momento funcionan el autoguardado y la sincronización por revisiones.
 *
 * `ready` es false mientras carga: el módulo debe mostrar un indicador y no permitir editar
 * (si se editara sobre datos incompletos, el guardado podría pisar los del servidor).
 */
export function useDeferredKvDomain(options: {
  kvKey: string;
  /** El dominio se difiere en este backend/sesión. */
  deferred: boolean;
  /** Datos de sesión cargados (isDataLoaded). */
  enabled: boolean;
  /** El usuario está en una vista que necesita el dominio. */
  needed: boolean;
  hydratedRef: MutableRefObject<boolean>;
  apply: (value: unknown) => void;
  label: string;
}): { ready: boolean } {
  const { kvKey, deferred, enabled, needed, hydratedRef, label } = options;
  const applyRef = useRef(options.apply);
  applyRef.current = options.apply;
  const [settled, setSettled] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      // Cierre de sesión / recarga de datos: volver a pedir al siguiente uso.
      setSettled(false);
      inFlightRef.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!deferred || !enabled || !needed || settled || hydratedRef.current || inFlightRef.current) return;
    inFlightRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const status =
          typeof repository.kv.getWithStatus === 'function'
            ? await repository.kv.getWithStatus<unknown>(kvKey)
            : { ok: true, value: await repository.kv.get<unknown>(kvKey) };
        if (cancelled) return;
        if (status.ok) {
          applyRef.current(status.value ?? null);
          hydratedRef.current = true;
        } else {
          // 403 (sin módulo) o red: igual que antes, el dominio queda sin autoguardado.
          toast.error(`No se pudo cargar ${label} desde la nube. Recarga la página para reintentar.`);
        }
      } catch {
        if (!cancelled) toast.error(`No se pudo cargar ${label} desde la nube. Recarga la página para reintentar.`);
      } finally {
        inFlightRef.current = false;
        if (!cancelled) setSettled(true);
      }
    })();
    return () => {
      cancelled = true;
      inFlightRef.current = false;
    };
  }, [deferred, enabled, needed, settled, kvKey, label, hydratedRef]);

  return { ready: !deferred || hydratedRef.current || settled };
}

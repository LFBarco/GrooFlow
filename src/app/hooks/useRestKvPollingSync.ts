import { useEffect, type MutableRefObject } from 'react';
import { isRestBackend } from '../config/backend';
import { repository } from '../services/repository';
import { fetchRestKvRevisions, resourceRevisions } from '../services/repository/rest';
import { PETTY_CASH_META_KV_KEY } from '../utils/pettyCashMeta';
import { PETTY_CASH_PRINT_COUNTERS_KV_KEY } from '../utils/pettyCashPrintCounters';

/**
 * Claves operativas que se sincronizan entre usuarios en Hostinger REST.
 * Gracias a GET /kv/revisions (1 sola llamada liviana), solo se descargan
 * las claves cuya revisión remota cambió respecto a la última revisión local.
 */
const REST_POLL_KEYS = [
  'data:pettyCash',
  PETTY_CASH_META_KV_KEY,
  PETTY_CASH_PRINT_COUNTERS_KV_KEY,
  'data:fleet',
  'data:inventory',
  'data:transactions',
  'data:providers',
  'data:products',
  'data:requests',
  'data:invoices',
  'data:feeReceipts',
  'data:treasuryInvoices',
  'data:treasuryBankBalance',
  'data:treasuryPaidHistory',
  'data:treasurySubscriptions',
  'data:treasuryBankMovements',
  'data:reconciliation',
  'data:users',
  'data:roles',
  'settings:config',
  'settings:system',
  'settings:alertThresholds',
  'settings:alertReadState',
] as const;

const POLL_MS = 30_000;
const INITIAL_DELAY_MS = 12_000;
const FOCUS_DEBOUNCE_MS = 5_000;

type ApplyRemoteFn = (key: string, value: unknown) => boolean | void;

/**
 * Polling liviano basado en revisiones + refresh al volver a la pestaña para REST.
 * Complementa BroadcastChannel (solo misma pestaña/navegador).
 *
 * Importante: no adelanta la revisión KV si el snapshot no se aplicó (cooldown /
 * guard local). Si no, un PUT posterior usa revisión nueva con datos viejos y
 * puede fallar con 409 o pisar altas ajenas.
 */
export function useRestKvPollingSync(
  enabled: boolean,
  applyRef: MutableRefObject<ApplyRemoteFn | null>
): void {
  useEffect(() => {
    if (!enabled || !isRestBackend()) return;

    let cancelled = false;
    let inFlight = false;
    let lastPullAt = 0;

    const pull = async (force = false) => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastPullAt < FOCUS_DEBOUNCE_MS) return;
      inFlight = true;
      lastPullAt = now;
      try {
        const remoteRevs = await fetchRestKvRevisions(REST_POLL_KEYS);
        if (cancelled) return;

        const changedKeys: string[] = [];
        for (const key of REST_POLL_KEYS) {
          const remoteRev = remoteRevs[key];
          if (typeof remoteRev !== 'string' || remoteRev === '') continue;
          const localRev = resourceRevisions.get(key);
          // Sin revisión local = la clave no se cargó en esta sesión (sin permiso, o módulo
          // diferido aún no abierto). Descargarla aquí solo para descartarla gastaba ancho de
          // banda en cada ciclo; se sincroniza en cuanto su módulo la carga.
          if (localRev === undefined) continue;
          if (localRev !== remoteRev) {
            changedKeys.push(key);
          }
        }
        if (changedKeys.length === 0) return;

        const kv = repository.kv;
        for (const key of changedKeys) {
          if (cancelled) return;
          try {
            const status =
              typeof kv.getWithStatus === 'function'
                ? await kv.getWithStatus(key, { updateRevision: false })
                : {
                    ok: true as const,
                    value: await kv.get(key),
                    revision: undefined as string | undefined,
                  };
            if (cancelled || !status.ok || status.value === null || status.value === undefined) {
              continue;
            }
            const applied = applyRef.current?.(key, status.value) === true;
            if (applied && typeof status.revision === 'string' && status.revision !== '') {
              resourceRevisions.set(key, status.revision);
            }
          } catch {
            /* red intermitente: reintentar en el siguiente ciclo */
          }
        }
      } catch {
        /* red intermitente o sesión expirada: se reintenta en el siguiente ciclo */
      } finally {
        inFlight = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void pull(true);
    }, INITIAL_DELAY_MS);

    const timer = window.setInterval(() => {
      void pull(true);
    }, POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [enabled, applyRef]);
}

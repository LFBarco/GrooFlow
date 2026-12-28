import type {
  PettyCashFundDelivery,
  PettyCashSettings,
  PettyCashWeekClosure,
  PettyCashWeekPreClosure,
  PettyCashWeekReopen,
  SystemSettings,
} from '../types';
import { mergePettyCashMetaPayloads } from './pettyCashMetaReconcile';
import { applyPettyCashWeekReopenTombstones } from './pettyCashWeekReopen';
import {
  isPettyCashWeekKeySchemeIso,
  PETTY_CASH_WEEK_KEY_SCHEME,
  type PettyCashWeekKeyScheme,
} from './pettyCashWeekKey';

/** Metadatos operativos de caja chica (no incluye límites ni plantillas de impresión). */
export type PettyCashWeekMetaPayload = {
  weekClosures: PettyCashWeekClosure[];
  weekPreClosures: PettyCashWeekPreClosure[];
  fundDeliveries: PettyCashFundDelivery[];
  weekReopens?: PettyCashWeekReopen[];
  weekKeyScheme?: PettyCashWeekKeyScheme;
};

export const PETTY_CASH_META_KV_KEY = 'data:pettyCashMeta' as const;

export const EMPTY_PETTY_CASH_META: PettyCashWeekMetaPayload = {
  weekClosures: [],
  weekPreClosures: [],
  fundDeliveries: [],
  weekReopens: [],
};

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function readWeekKeyScheme(raw: unknown): PettyCashWeekKeyScheme | undefined {
  return isPettyCashWeekKeySchemeIso(typeof raw === 'string' ? raw : undefined)
    ? PETTY_CASH_WEEK_KEY_SCHEME
    : undefined;
}

export function emptyPettyCashMeta(): PettyCashWeekMetaPayload {
  return {
    weekClosures: [],
    weekPreClosures: [],
    fundDeliveries: [],
    weekReopens: [],
  };
}

export function normalizePettyCashMeta(raw: unknown): PettyCashWeekMetaPayload {
  if (!raw || typeof raw !== 'object') return emptyPettyCashMeta();
  const o = raw as Record<string, unknown>;
  const applied = applyPettyCashWeekReopenTombstones(
    asArray(o.weekClosures),
    asArray(o.weekReopens)
  );
  return {
    weekClosures: applied.weekClosures,
    weekPreClosures: asArray(o.weekPreClosures),
    fundDeliveries: asArray(o.fundDeliveries),
    weekReopens: applied.weekReopens,
    weekKeyScheme: readWeekKeyScheme(o.weekKeyScheme),
  };
}

export function extractPettyCashMeta(
  pettyCash: PettyCashSettings | undefined
): PettyCashWeekMetaPayload {
  return {
    weekClosures: pettyCash?.weekClosures ?? [],
    weekPreClosures: pettyCash?.weekPreClosures ?? [],
    fundDeliveries: pettyCash?.fundDeliveries ?? [],
    weekReopens: pettyCash?.weekReopens ?? [],
    weekKeyScheme: readWeekKeyScheme(pettyCash?.weekKeyScheme),
  };
}

export function isPettyCashMetaEmpty(meta: PettyCashWeekMetaPayload): boolean {
  return (
    meta.weekClosures.length === 0 &&
    meta.weekPreClosures.length === 0 &&
    meta.fundDeliveries.length === 0 &&
    (meta.weekReopens?.length ?? 0) === 0
  );
}

/** Prioriza meta remoto; si ambos tienen datos, une sin perder registros. */
export function resolvePettyCashMeta(
  remoteMeta: PettyCashWeekMetaPayload,
  legacyFromSettings: PettyCashWeekMetaPayload
): PettyCashWeekMetaPayload {
  if (isPettyCashMetaEmpty(remoteMeta) && isPettyCashMetaEmpty(legacyFromSettings)) {
    return emptyPettyCashMeta();
  }
  if (isPettyCashMetaEmpty(remoteMeta)) return normalizePettyCashMeta(legacyFromSettings);
  if (isPettyCashMetaEmpty(legacyFromSettings)) return normalizePettyCashMeta(remoteMeta);
  return mergePettyCashMetaPayloads(legacyFromSettings, remoteMeta);
}

export function mergePettyCashMetaIntoSettings(
  settings: SystemSettings,
  meta: PettyCashWeekMetaPayload
): SystemSettings {
  const normalized = normalizePettyCashMeta(meta);
  return {
    ...settings,
    pettyCash: {
      ...settings.pettyCash,
      weekClosures: normalized.weekClosures,
      weekPreClosures: normalized.weekPreClosures,
      fundDeliveries: normalized.fundDeliveries,
      weekReopens: normalized.weekReopens,
      weekKeyScheme: normalized.weekKeyScheme,
    },
  };
}

/** Config de sistema para KV/SQL sin duplicar metadatos operativos. */
export function stripPettyCashMetaForSystemKv(settings: SystemSettings): SystemSettings {
  const pc = settings.pettyCash;
  if (!pc) return settings;
  const {
    weekClosures: _wc,
    weekPreClosures: _wp,
    fundDeliveries: _fd,
    weekReopens: _wr,
    weekKeyScheme: _ws,
    ...rest
  } = pc;
  return {
    ...settings,
    pettyCash: {
      ...rest,
      weekClosures: [],
      weekPreClosures: [],
      fundDeliveries: [],
      weekReopens: [],
    },
  };
}

/**
 * Un guardado que deja cierres y dotaciones vacíos, pero conserva reaperturas,
 * es el patrón del bug que borraba el historial al revertir una semana.
 */
export function isDestructivePettyCashMetaWrite(
  previous: PettyCashWeekMetaPayload,
  next: PettyCashWeekMetaPayload
): boolean {
  const hadHistory =
    previous.weekClosures.length > 0 || previous.fundDeliveries.length > 0;
  const wipedHistory =
    next.weekClosures.length === 0 && next.fundDeliveries.length === 0;
  return hadHistory && wipedHistory && (next.weekReopens?.length ?? 0) > 0;
}

/** Si settings perdió el meta operativo, reponerlo desde la copia viva. */
export function settingsWithLivePettyCashMeta(
  settings: SystemSettings,
  liveMeta: PettyCashWeekMetaPayload
): SystemSettings {
  const current = extractPettyCashMeta(settings.pettyCash);
  const currentHasHistory =
    current.weekClosures.length > 0 || current.fundDeliveries.length > 0;
  const liveHasHistory =
    liveMeta.weekClosures.length > 0 || liveMeta.fundDeliveries.length > 0;
  if (!currentHasHistory && liveHasHistory) {
    return mergePettyCashMetaIntoSettings(settings, {
      ...liveMeta,
      weekReopens:
        (current.weekReopens?.length ?? 0) > 0
          ? current.weekReopens
          : liveMeta.weekReopens,
    });
  }
  return settings;
}

/** Aplica tombstones de reapertura sobre un payload KV de `data:pettyCashMeta`. */
export function applyPettyCashMetaReopenTombstones(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  const normalized = normalizePettyCashMeta(o);
  const applied = applyPettyCashWeekReopenTombstones(
    normalized.weekClosures,
    normalized.weekReopens
  );
  return {
    ...o,
    weekClosures: applied.weekClosures,
    weekReopens: applied.weekReopens,
  };
}

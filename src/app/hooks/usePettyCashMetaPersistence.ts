import { useCallback, useEffect, type MutableRefObject } from 'react';
import { toast } from 'sonner';

import { savePettyCashMetaToSql } from '../services/repository/pettyCashMetaSql';
import { isProductionSqlEnabled } from '../services/repository/sqlDomainUtils';
import type { PettyCashTransaction, SystemSettings, User } from '../types';
import { backupDomainSqlAfterKvSave } from '../utils/sqlAutosaveBackup';
import type { KvSaveResult } from '../utils/kvSerializedSave';
import {
  autosaveKvDomain,
  persistKvDomainNow,
  type CloudSyncTracker,
} from '../utils/kvDomainPersistence';
import {
  extractPettyCashMeta,
  isDestructivePettyCashMetaWrite,
  isPettyCashMetaEmpty,
  mergePettyCashMetaIntoSettings,
  normalizePettyCashMeta,
  PETTY_CASH_META_KV_KEY,
  type PettyCashWeekMetaPayload,
} from '../utils/pettyCashMeta';
import { kvPayloadsEqual } from '../utils/kvCrossTabSync';
import {
  mergePettyCashMetaPayloads,
  reconcilePettyCashMeta,
} from '../utils/pettyCashMetaReconcile';
import { migratePettyCashMetaToIsoWeeks } from '../utils/pettyCashWeekSchemeMigrate';

const PRODUCTION_USE_SQL = isProductionSqlEnabled();

export type UsePettyCashMetaPersistenceOptions = {
  isDataLoaded: boolean;
  systemSettingsHydratedRef: MutableRefObject<boolean>;
  skipHydrateRef: MutableRefObject<boolean>;
  systemSettings: SystemSettings;
  pettyCashMetaLatestRef: MutableRefObject<PettyCashWeekMetaPayload>;
  pettyCashMetaChainRef: MutableRefObject<Promise<KvSaveResult>>;
  cooldownUntilRef: MutableRefObject<number>;
  kvApplyGenerationRef: MutableRefObject<number>;
  lastSaveErrorAtRef: MutableRefObject<Record<string, number>>;
  cloudSync: CloudSyncTracker;
};

/** Autosave KV + SQL de cierres/dotaciones (`data:pettyCashMeta`). */
export function usePettyCashMetaPersistence(options: UsePettyCashMetaPersistenceOptions): {
  persistPettyCashMetaNow: (meta: PettyCashWeekMetaPayload) => Promise<boolean>;
} {
  const {
    isDataLoaded,
    systemSettingsHydratedRef,
    skipHydrateRef,
    systemSettings,
    pettyCashMetaLatestRef,
    pettyCashMetaChainRef,
    cooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync,
  } = options;

  useEffect(() => {
    if (!isDataLoaded || !systemSettingsHydratedRef.current) return;
    const meta = extractPettyCashMeta(systemSettings.pettyCash);
    if (isDestructivePettyCashMetaWrite(pettyCashMetaLatestRef.current, meta)) {
      console.warn('[pettyCashMeta] se omitió un guardado que vaciaba cierres y dotaciones');
      return;
    }
    pettyCashMetaLatestRef.current = meta;
    void autosaveKvDomain({
      kvKey: PETTY_CASH_META_KV_KEY,
      payload: meta,
      refs: {
        chainRef: pettyCashMetaChainRef,
        latestRef: pettyCashMetaLatestRef,
        cooldownUntilRef,
      },
      kvApplyGenerationRef,
      lastSaveErrorAtRef,
      errorMessage:
        'No se pudieron guardar cierres y dotaciones de caja chica en la nube.',
      sync: cloudSync,
    }).then((ok) => {
      if (ok) {
        void backupDomainSqlAfterKvSave(
          PRODUCTION_USE_SQL,
          PETTY_CASH_META_KV_KEY,
          meta,
          savePettyCashMetaToSql,
          lastSaveErrorAtRef
        );
      }
    });
  }, [
    systemSettings.pettyCash?.weekClosures,
    systemSettings.pettyCash?.weekPreClosures,
    systemSettings.pettyCash?.fundDeliveries,
    systemSettings.pettyCash?.weekReopens,
    systemSettings.pettyCash?.weekKeyScheme,
    isDataLoaded,
    systemSettingsHydratedRef,
    pettyCashMetaLatestRef,
    pettyCashMetaChainRef,
    cooldownUntilRef,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
  ]);

  const persistPettyCashMetaNow = useCallback(
    async (meta: PettyCashWeekMetaPayload): Promise<boolean> => {
      if (!isDataLoaded || !systemSettingsHydratedRef.current) {
        toast.error(
          'Los datos siguen cargando desde la nube. Espera unos segundos y vuelve a intentar.'
        );
        return false;
      }
      if (isDestructivePettyCashMetaWrite(pettyCashMetaLatestRef.current, meta)) {
        toast.error(
          'No se guardó la reapertura porque el historial de cierres no estaba cargado. Recarga e inténtalo de nuevo.'
        );
        return false;
      }
      pettyCashMetaLatestRef.current = meta;
      const ok = await persistKvDomainNow({
        kvKey: PETTY_CASH_META_KV_KEY,
        payload: meta,
        refs: {
          hydratedFromKvRef: systemSettingsHydratedRef,
          skipHydrateRef,
          cooldownUntilRef,
          chainRef: pettyCashMetaChainRef,
          latestRef: pettyCashMetaLatestRef,
        },
        kvApplyGenerationRef,
        lastSaveErrorAtRef,
        errorMessage:
          'No se pudieron guardar cierres y dotaciones de caja chica en la nube.',
        sync: cloudSync,
      });
      if (ok) {
        void backupDomainSqlAfterKvSave(
          PRODUCTION_USE_SQL,
          PETTY_CASH_META_KV_KEY,
          meta,
          savePettyCashMetaToSql,
          lastSaveErrorAtRef
        );
      }
      return ok;
    },
    [
      isDataLoaded,
      systemSettingsHydratedRef,
      skipHydrateRef,
      pettyCashMetaLatestRef,
      pettyCashMetaChainRef,
      cooldownUntilRef,
      kvApplyGenerationRef,
      lastSaveErrorAtRef,
      cloudSync,
    ]
  );

  return { persistPettyCashMetaNow };
}

/** Aplica meta remoto (Realtime / otra pestaña) al estado de sistema. */
export function applyPettyCashMetaRemoteUpdate(
  currentSettings: SystemSettings,
  remoteRaw: unknown,
  latestRef: MutableRefObject<PettyCashWeekMetaPayload>,
  options?: {
    transactions?: PettyCashTransaction[];
    users?: User[];
    globalFundLimit?: number;
  }
): SystemSettings | null {
  const remote = migratePettyCashMetaToIsoWeeks(normalizePettyCashMeta(remoteRaw));
  const local = latestRef.current;

  if (isPettyCashMetaEmpty(remote) && !isPettyCashMetaEmpty(local)) {
    return null;
  }

  const merged = isPettyCashMetaEmpty(remote)
    ? local
    : isPettyCashMetaEmpty(local)
      ? remote
      : mergePettyCashMetaPayloads(local, remote);

  const reconciled =
    options?.transactions && options.transactions.length > 0
      ? reconcilePettyCashMeta({
          meta: merged,
          transactions: options.transactions,
          users: options.users ?? [],
          globalFundLimit:
            options.globalFundLimit ??
            currentSettings.pettyCash?.totalFundLimit ??
            1000,
        })
      : merged;

  if (kvPayloadsEqual(latestRef.current, reconciled)) return null;
  latestRef.current = reconciled;
  return mergePettyCashMetaIntoSettings(currentSettings, reconciled);
}

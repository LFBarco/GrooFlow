import { useEffect, useRef, type MutableRefObject } from 'react';
import { toast } from 'sonner';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { SqlSaveResult } from '../../services/repository/sqlDomainUtils';
import {
  backupAppKvAfterKvSave,
  backupDomainSqlAfterKvSave,
} from '../../utils/sqlAutosaveBackup';
import {
  autosaveKvDomain,
  type CloudSyncTracker,
  type KvDomainRefs,
} from '../../utils/kvDomainPersistence';
import { isProductionSqlEnabled } from '../../services/repository/sqlDomainUtils';

const PRODUCTION_USE_SQL = isProductionSqlEnabled();

/** Esperas antes de reintentar un guardado fallido (red/deploy); el indicador se recupera solo. */
const AUTOSAVE_RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

const readOnlyWarnedKeys = new Set<string>();

/**
 * Sin permiso de escritura el autosave no envía nada; antes era silencioso y el usuario
 * creía haber guardado hasta que hacía F5. Avisa una vez por clave y sesión.
 */
export function warnReadOnlyChange(kvKey: string): void {
  if (readOnlyWarnedKeys.has(kvKey)) return;
  readOnlyWarnedKeys.add(kvKey);
  toast.warning(
    'No tienes permiso para guardar en este módulo: tus cambios no se conservarán al recargar. Pide acceso de edición al administrador.',
    { duration: 10_000 }
  );
}

export function resetReadOnlyWarningsForTests(): void {
  readOnlyWarnedKeys.clear();
}

function dataSignature(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    return String(Date.now());
  }
}

type AutosaveParams<T> = Omit<Parameters<typeof autosaveKvDomain<T>>[0], 'silentError' | 'onOutcome'>;

/** Guarda y, si falla por algo distinto de permisos, reintenta mientras el efecto siga vigente. */
function autosaveWithRetry<T>(
  params: AutosaveParams<T>,
  onSaved: () => void
): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const attempt = (index: number) => {
    let outcome: 'ok' | 'denied' | 'failed' = 'failed';
    void autosaveKvDomain({
      ...params,
      silentError: index > 0,
      onOutcome: (o) => {
        outcome = o;
      },
    }).then((ok) => {
      if (cancelled) return;
      if (ok) {
        onSaved();
        return;
      }
      // 403: el servidor no guardó; antes era silencioso y el cambio se perdía al recargar.
      if (outcome === 'denied') warnReadOnlyChange(params.kvKey);
      if (outcome !== 'failed' || index >= AUTOSAVE_RETRY_DELAYS_MS.length) return;
      timer = setTimeout(() => attempt(index + 1), AUTOSAVE_RETRY_DELAYS_MS[index]);
    });
  };

  attempt(0);
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}

type SqlTableSaver<T> = (
  client: SupabaseClient,
  data: T,
  userId: string | null
) => Promise<SqlSaveResult>;

export type KvSqlTableAutosaveOptions<T> = {
  isDataLoaded: boolean;
  hydratedRef: MutableRefObject<boolean>;
  /** Condición extra (ej. providersCloudHydrationDone). */
  when?: boolean;
  /** Si false, no intenta PUT (usuario sin módulo). Default true. */
  canWrite?: boolean;
  kvKey: string;
  data: T;
  refs: KvDomainRefs<T>;
  kvApplyGenerationRef: MutableRefObject<number>;
  lastSaveErrorAtRef: MutableRefObject<Record<string, number>>;
  cloudSync: CloudSyncTracker;
  errorMessage: string;
  saveSql: SqlTableSaver<T>;
  sqlEnabled?: boolean;
};

/** Autosave KV + respaldo tabla SQL normalizada. */
export function useKvSqlTableAutosave<T>(options: KvSqlTableAutosaveOptions<T>): void {
  const {
    isDataLoaded,
    hydratedRef,
    when = true,
    canWrite = true,
    kvKey,
    data,
    refs,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync,
    errorMessage,
    saveSql,
    sqlEnabled = PRODUCTION_USE_SQL,
  } = options;

  const lastSyncedSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isDataLoaded) {
      lastSyncedSigRef.current = null;
      return;
    }
    if (!hydratedRef.current || !when) return;
    const sig = dataSignature(data);
    if (!canWrite) {
      if (lastSyncedSigRef.current === null) lastSyncedSigRef.current = sig;
      else if (lastSyncedSigRef.current !== sig) {
        lastSyncedSigRef.current = sig;
        // Cambios que llegan del servidor/otra pestaña dejan el valor en latestRef: no son del usuario.
        if (dataSignature(refs.latestRef.current) !== sig) warnReadOnlyChange(kvKey);
      }
      return;
    }
    // Omitir PUT redundante justo tras la hidratación inicial (sin cambios del usuario).
    if (lastSyncedSigRef.current === null) {
      lastSyncedSigRef.current = sig;
      return;
    }
    if (lastSyncedSigRef.current === sig) return;
    lastSyncedSigRef.current = sig;
    return autosaveWithRetry(
      {
        kvKey,
        payload: data,
        refs,
        kvApplyGenerationRef,
        lastSaveErrorAtRef,
        errorMessage,
        sync: cloudSync,
      },
      () => {
        void backupDomainSqlAfterKvSave(sqlEnabled, kvKey, data, saveSql, lastSaveErrorAtRef);
      }
    );
  }, [data, isDataLoaded, when, canWrite]);
}

export type KvAppKeyAutosaveOptions<T> = {
  isDataLoaded: boolean;
  hydratedRef: MutableRefObject<boolean>;
  when?: boolean;
  /** Si false, no intenta PUT (usuario sin módulo). Default true. */
  canWrite?: boolean;
  kvKey: string;
  data: T;
  refs: KvDomainRefs<T>;
  kvApplyGenerationRef: MutableRefObject<number>;
  lastSaveErrorAtRef: MutableRefObject<Record<string, number>>;
  cloudSync: CloudSyncTracker;
  errorMessage: string;
  /** Omitir save si valor undefined (ej. treasury bank balance). */
  skipIfUndefined?: boolean;
};

/** Autosave KV + respaldo `app_kv`. */
export function useKvAppKeyAutosave<T>(options: KvAppKeyAutosaveOptions<T>): void {
  const {
    isDataLoaded,
    hydratedRef,
    when = true,
    canWrite = true,
    kvKey,
    data,
    refs,
    kvApplyGenerationRef,
    lastSaveErrorAtRef,
    cloudSync,
    errorMessage,
    skipIfUndefined,
  } = options;

  const lastSyncedSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isDataLoaded) {
      lastSyncedSigRef.current = null;
      return;
    }
    if (!hydratedRef.current || !when) return;
    if (skipIfUndefined && data === undefined) return;
    const sig = dataSignature(data);
    if (!canWrite) {
      if (lastSyncedSigRef.current === null) lastSyncedSigRef.current = sig;
      else if (lastSyncedSigRef.current !== sig) {
        lastSyncedSigRef.current = sig;
        // Cambios que llegan del servidor/otra pestaña dejan el valor en latestRef: no son del usuario.
        if (dataSignature(refs.latestRef.current) !== sig) warnReadOnlyChange(kvKey);
      }
      return;
    }
    // Omitir PUT redundante justo tras la hidratación inicial (sin cambios del usuario).
    if (lastSyncedSigRef.current === null) {
      lastSyncedSigRef.current = sig;
      return;
    }
    if (lastSyncedSigRef.current === sig) return;
    lastSyncedSigRef.current = sig;
    return autosaveWithRetry(
      {
        kvKey,
        payload: data,
        refs,
        kvApplyGenerationRef,
        lastSaveErrorAtRef,
        errorMessage,
        sync: cloudSync,
      },
      () => {
        void backupAppKvAfterKvSave(PRODUCTION_USE_SQL, kvKey, data, lastSaveErrorAtRef);
      }
    );
  }, [data, isDataLoaded, when, canWrite]);
}

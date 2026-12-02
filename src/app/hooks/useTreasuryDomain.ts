import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { toast } from 'sonner';

import type { BankMovement, Subscription as TreasurySubscription } from '../components/treasury/types';
import {
  normalizeTreasuryBankMovements,
  normalizeTreasuryInvoices,
  normalizeTreasurySubscriptions,
} from '../components/treasury/normalizeTreasuryKv';
import { KV_CHAIN_IDLE } from '../utils/kvSerializedSave';
import {
  PRODUCTION_REMOTE_COOLDOWN_MS,
  shouldApplyListRemoteSnapshot,
  shouldApplyValueRemoteSnapshot,
} from '../utils/listRemoteSyncGuard';

/**
 * Dominio Tesorería (facturas, saldo, histórico de pagos, suscripciones, extracto bancario):
 * estado, refs de persistencia KV, manejadores de edición y aplicadores de cambios remotos.
 *
 * Extraído de App.tsx (plan de cierre, punto 9). La lógica es la misma; App la consume con
 * los mismos nombres.
 */
export function useTreasuryDomain(input: {
  isDataLoaded: boolean;
  signingOutRef: MutableRefObject<boolean>;
}) {
  const { isDataLoaded, signingOutRef } = input;

  const [treasuryInvoices, setTreasuryInvoices] = useState<any[]>([]);
  const [treasuryBankBalance, setTreasuryBankBalance] = useState<number | undefined>(undefined);
  const [treasuryPaidHistory, setTreasuryPaidHistory] = useState<any[]>([]);
  const [treasurySubscriptions, setTreasurySubscriptions] = useState<TreasurySubscription[]>([]);
  const [treasuryBankMovements, setTreasuryBankMovements] = useState<BankMovement[]>([]);

  /** Tesorería — tres claves KV relacionadas. */
  const treasuryHydratedFromKvRef = useRef(false);
  const skipTreasuryHydrateRef = useRef(false);
  const treasuryKvCooldownUntilRef = useRef(0);
  const treasuryInvoicesKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryInvoicesKvLatestRef = useRef<any[]>([]);
  const treasuryBankBalanceKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryBankBalanceKvLatestRef = useRef<number | undefined>(undefined);
  const treasuryPaidHistoryKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryPaidHistoryKvLatestRef = useRef<any[]>([]);
  const treasurySubscriptionsKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasurySubscriptionsKvLatestRef = useRef<TreasurySubscription[]>([]);
  const treasuryBankMovementsKvChainRef = useRef(KV_CHAIN_IDLE);
  const treasuryBankMovementsKvLatestRef = useRef<BankMovement[]>([]);
  const treasuryBankMovementsHydratedFromKvRef = useRef(false);
  /** True tras leer saldo bancario del KV (aunque sea null). */
  const treasuryBankBalanceLoadedFromKvRef = useRef(false);

  const handleTreasuryInvoicesUpdate = useCallback((next: any[]) => {
    const normalized = normalizeTreasuryInvoices(next);
    treasuryInvoicesKvLatestRef.current = normalized;
    setTreasuryInvoices(normalized);
  }, []);

  const handleTreasuryBankBalanceUpdate = useCallback((next: number | undefined) => {
    treasuryBankBalanceLoadedFromKvRef.current = true;
    treasuryBankBalanceKvLatestRef.current = next;
    setTreasuryBankBalance(next);
  }, []);

  const handleTreasuryPaidHistoryUpdate = useCallback((next: any[]) => {
    const normalized = normalizeTreasuryInvoices(next);
    treasuryPaidHistoryKvLatestRef.current = normalized;
    setTreasuryPaidHistory(normalized);
  }, []);

  const handleTreasurySubscriptionsUpdate = useCallback((next: TreasurySubscription[]) => {
    const normalized = normalizeTreasurySubscriptions(next);
    treasurySubscriptionsKvLatestRef.current = normalized;
    setTreasurySubscriptions(normalized);
  }, []);

  const handleTreasuryBankMovementsUpdate = useCallback((next: BankMovement[]) => {
    if (!treasuryBankMovementsHydratedFromKvRef.current) {
      // Sin hidratar no hay autoguardado: el cambio se perdería al recargar.
      toast.error('El extracto bancario aún no se cargó desde la nube. Recarga la página e inténtalo de nuevo.');
      return;
    }
    const normalized = normalizeTreasuryBankMovements(next);
    treasuryBankMovementsKvLatestRef.current = normalized;
    setTreasuryBankMovements(normalized);
  }, []);

  const applyTreasuryInvoicesRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryInvoicesRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasuryInvoicesKvLatestRef.current;
    const remote = normalizeTreasuryInvoices(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryInvoicesKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryInvoices(remote);
  };

  const applyTreasuryBankBalanceRemoteRef = useRef<((v: number | undefined) => void) | null>(null);
  applyTreasuryBankBalanceRemoteRef.current = (v) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    if (
      !shouldApplyValueRemoteSnapshot(
        treasuryBankBalanceKvLatestRef.current,
        v,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryBankBalanceKvLatestRef.current = v;
    treasuryBankBalanceLoadedFromKvRef.current = true;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryBankBalance(v);
  };

  const applyTreasuryPaidHistoryRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryPaidHistoryRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasuryPaidHistoryKvLatestRef.current;
    const remote = normalizeTreasuryInvoices(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryPaidHistoryKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryPaidHistory(remote);
  };

  const applyTreasurySubscriptionsRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasurySubscriptionsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryHydratedFromKvRef.current) return;
    const local = treasurySubscriptionsKvLatestRef.current;
    const remote = normalizeTreasurySubscriptions(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasurySubscriptionsKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasurySubscriptions(remote);
  };

  const applyTreasuryBankMovementsRemoteRef = useRef<((items: unknown[]) => void) | null>(null);
  applyTreasuryBankMovementsRemoteRef.current = (items) => {
    if (!isDataLoaded || signingOutRef.current || !treasuryBankMovementsHydratedFromKvRef.current) return;
    const local = treasuryBankMovementsKvLatestRef.current;
    const remote = normalizeTreasuryBankMovements(items);
    if (
      !shouldApplyListRemoteSnapshot(
        Array.isArray(local) ? local : [],
        remote,
        treasuryKvCooldownUntilRef.current
      )
    ) {
      return;
    }
    treasuryBankMovementsKvLatestRef.current = remote;
    treasuryKvCooldownUntilRef.current = Date.now() + PRODUCTION_REMOTE_COOLDOWN_MS;
    setTreasuryBankMovements(remote);
  };

  return {
    treasuryInvoices,
    setTreasuryInvoices,
    treasuryBankBalance,
    setTreasuryBankBalance,
    treasuryPaidHistory,
    setTreasuryPaidHistory,
    treasurySubscriptions,
    setTreasurySubscriptions,
    treasuryBankMovements,
    setTreasuryBankMovements,
    treasuryHydratedFromKvRef,
    skipTreasuryHydrateRef,
    treasuryKvCooldownUntilRef,
    treasuryInvoicesKvChainRef,
    treasuryInvoicesKvLatestRef,
    treasuryBankBalanceKvChainRef,
    treasuryBankBalanceKvLatestRef,
    treasuryPaidHistoryKvChainRef,
    treasuryPaidHistoryKvLatestRef,
    treasurySubscriptionsKvChainRef,
    treasurySubscriptionsKvLatestRef,
    treasuryBankMovementsKvChainRef,
    treasuryBankMovementsKvLatestRef,
    treasuryBankMovementsHydratedFromKvRef,
    treasuryBankBalanceLoadedFromKvRef,
    handleTreasuryInvoicesUpdate,
    handleTreasuryBankBalanceUpdate,
    handleTreasuryPaidHistoryUpdate,
    handleTreasurySubscriptionsUpdate,
    handleTreasuryBankMovementsUpdate,
    applyTreasuryInvoicesRemoteRef,
    applyTreasuryBankBalanceRemoteRef,
    applyTreasuryPaidHistoryRemoteRef,
    applyTreasurySubscriptionsRemoteRef,
    applyTreasuryBankMovementsRemoteRef,
  };
}

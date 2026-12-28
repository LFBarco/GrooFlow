import type {
  PettyCashFundDelivery,
  PettyCashWeekClosure,
  PettyCashWeekReopen,
  User,
} from '../types';
import { getSuperAdminEmails } from '../config/superAdmins';
import {
  comparePettyCashWeekKeys,
  getNextWeekKey,
  parsePettyCashWeekKey,
  weekKeyMatches,
} from './pettyCashWeekKey';
import { findFundDeliveryForWeek } from './pettyCashWeekOpening';

export function pettyCashWeekMetaIdentity(
  custodianId: string,
  weekNumber: string | number
): string {
  const p = parsePettyCashWeekKey(weekNumber);
  return `${custodianId}|${p.normalized}|${p.week ?? ''}`;
}

export function pettyCashWeekReopenId(custodianId: string, weekNumber: string): string {
  const p = parsePettyCashWeekKey(weekNumber);
  return `reopen-${custodianId}-${p.normalized || weekNumber}`;
}

/** Administrador de sistema (admin / super_admin / correo privilegiado). */
export function canReopenPettyCashWeekClosure(user: User | null | undefined): boolean {
  if (!user) return false;
  const email = (user.email || '').trim().toLowerCase();
  if (email && getSuperAdminEmails().has(email)) return true;
  const roleId = String(user.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  return roleId === 'admin' || roleId === 'super_admin' || roleId === 'superadministrador';
}

/** Cierres del mismo responsable en semanas posteriores a `weekKey` (orden ascendente). */
export function listLaterWeekClosures(
  custodianId: string,
  weekKey: string,
  closures: PettyCashWeekClosure[] | undefined
): PettyCashWeekClosure[] {
  return (closures ?? [])
    .filter(
      (c) =>
        c.custodianId === custodianId &&
        !weekKeyMatches(c.weekNumber, weekKey) &&
        comparePettyCashWeekKeys(String(c.weekNumber), String(weekKey)) > 0
    )
    .slice()
    .sort((a, b) => comparePettyCashWeekKeys(String(a.weekNumber), String(b.weekNumber)));
}

export type PettyCashWeekReopenEvaluation =
  | {
      ok: false;
      code: 'not_closed' | 'later_closed' | 'forbidden';
      message: string;
      laterWeeks?: string[];
    }
  | {
      ok: true;
      nextWeekKey: string | null;
      nextWeekHasDelivery: boolean;
      warning?: string;
    };

export function evaluatePettyCashWeekReopen(params: {
  user: User | null | undefined;
  custodianId: string;
  weekKey: string;
  closures: PettyCashWeekClosure[] | undefined;
  deliveries?: PettyCashFundDelivery[] | undefined;
}): PettyCashWeekReopenEvaluation {
  const { user, custodianId, weekKey, closures, deliveries } = params;
  if (!canReopenPettyCashWeekClosure(user)) {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Solo el administrador de sistema puede revertir un cierre de semana.',
    };
  }
  const closed = (closures ?? []).some(
    (c) => c.custodianId === custodianId && weekKeyMatches(c.weekNumber, weekKey)
  );
  if (!closed) {
    return {
      ok: false,
      code: 'not_closed',
      message: 'Esta semana no está cerrada.',
    };
  }
  const later = listLaterWeekClosures(custodianId, weekKey, closures);
  if (later.length > 0) {
    const laterWeeks = later.map((c) => String(c.weekNumber));
    return {
      ok: false,
      code: 'later_closed',
      laterWeeks,
      message:
        `Hay semanas posteriores ya cerradas (${laterWeeks.join(', ')}). ` +
        'Revierta primero la más reciente y continúe hacia atrás.',
    };
  }
  const nextWeekKey = getNextWeekKey(String(weekKey));
  const nextWeekHasDelivery = !!(
    nextWeekKey && findFundDeliveryForWeek(custodianId, nextWeekKey, deliveries)
  );
  return {
    ok: true,
    nextWeekKey,
    nextWeekHasDelivery,
    warning: nextWeekHasDelivery
      ? `La semana siguiente (${nextWeekKey}) ya tiene dotación confirmada. Al reabrir, el arrastre de apertura puede cambiar hasta que vuelva a cerrar esta semana.`
      : undefined,
  };
}

export function removePettyCashWeekClosure(
  closures: PettyCashWeekClosure[] | undefined,
  custodianId: string,
  weekKey: string
): PettyCashWeekClosure[] {
  return (closures ?? []).filter(
    (c) => !(c.custodianId === custodianId && weekKeyMatches(c.weekNumber, weekKey))
  );
}

export function isPettyCashWeekReopened(
  reopens: PettyCashWeekReopen[] | undefined,
  custodianId: string,
  weekKey: string
): boolean {
  return (reopens ?? []).some(
    (r) => r.custodianId === custodianId && weekKeyMatches(r.weekNumber, weekKey)
  );
}

export function recordPettyCashWeekReopen(
  reopens: PettyCashWeekReopen[] | undefined,
  record: PettyCashWeekReopen
): PettyCashWeekReopen[] {
  const without = clearPettyCashWeekReopen(reopens, record.custodianId, record.weekNumber);
  return [...without, record];
}

export function clearPettyCashWeekReopen(
  reopens: PettyCashWeekReopen[] | undefined,
  custodianId: string,
  weekKey: string
): PettyCashWeekReopen[] {
  return (reopens ?? []).filter(
    (r) => !(r.custodianId === custodianId && weekKeyMatches(r.weekNumber, weekKey))
  );
}

function reopenWinsOverClosure(
  reopen: PettyCashWeekReopen,
  closure: PettyCashWeekClosure
): boolean {
  // Un cierre inferido no puede ganar a una reapertura explícita, aunque
  // la reconciliación le ponga una fecha posterior.
  if (String(closure.id || '').startsWith('recon-cl-')) return true;
  const reopenTs = Date.parse(reopen.reopenedAt);
  const closeTs = Date.parse(closure.closedAt);
  if (Number.isNaN(reopenTs)) return true;
  if (Number.isNaN(closeTs)) return true;
  return reopenTs >= closeTs;
}

/** Une reaperturas conservando la más reciente por responsable/semana. */
export function mergePettyCashWeekReopens(
  a: PettyCashWeekReopen[] | undefined,
  b: PettyCashWeekReopen[] | undefined
): PettyCashWeekReopen[] {
  const map = new Map<string, PettyCashWeekReopen>();
  for (const r of [...(a ?? []), ...(b ?? [])]) {
    if (!r?.custodianId || r.weekNumber == null) continue;
    const key = pettyCashWeekMetaIdentity(r.custodianId, r.weekNumber);
    const prev = map.get(key);
    if (!prev || String(r.reopenedAt) >= String(prev.reopenedAt)) {
      map.set(key, r);
    }
  }
  return [...map.values()];
}

/**
 * Quita cierres cubiertos por una reapertura posterior y descarta reaperturas
 * superadas por un cierre más reciente.
 */
export function applyPettyCashWeekReopenTombstones(
  closures: PettyCashWeekClosure[],
  reopens: PettyCashWeekReopen[] | undefined
): { weekClosures: PettyCashWeekClosure[]; weekReopens: PettyCashWeekReopen[] } {
  const reopenByWeek = new Map<string, PettyCashWeekReopen>();
  for (const r of mergePettyCashWeekReopens(reopens, [])) {
    reopenByWeek.set(pettyCashWeekMetaIdentity(r.custodianId, r.weekNumber), r);
  }

  const weekClosures = closures.filter((c) => {
    const reopen = reopenByWeek.get(pettyCashWeekMetaIdentity(c.custodianId, c.weekNumber));
    if (!reopen) return true;
    return !reopenWinsOverClosure(reopen, c);
  });

  const survivingClosureWeeks = new Set(
    weekClosures.map((c) => pettyCashWeekMetaIdentity(c.custodianId, c.weekNumber))
  );
  const weekReopens = [...reopenByWeek.values()].filter((r) => {
    return !survivingClosureWeeks.has(pettyCashWeekMetaIdentity(r.custodianId, r.weekNumber));
  });

  return { weekClosures, weekReopens };
}

import type { ProviderPettyExpenseLine } from '../types';

export function pettyConfigKey(value: string | undefined | null): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza motivos de caja chica del proveedor:
 * - Motivo → cuenta (el área ya no forma parte de la clave).
 * - Deduplica por motivo (conserva la primera fila con cuenta si hay varias legacy motivo×área).
 */
export function normalizeProviderPettyExpenseLines(
  lines: ProviderPettyExpenseLine[] | undefined | null
): ProviderPettyExpenseLine[] {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const byMotivo = new Map<string, ProviderPettyExpenseLine>();

  for (const raw of lines) {
    if (!raw || typeof raw !== 'object') continue;
    const commercialCategory = (raw.commercialCategory || '').trim();
    if (!commercialCategory) continue;
    const key = pettyConfigKey(commercialCategory);
    const defaultAccountingAccount = (raw.defaultAccountingAccount || '').trim() || undefined;
    const existing = byMotivo.get(key);
    if (!existing) {
      byMotivo.set(key, {
        id: raw.id || `pel-${key}`,
        commercialCategory,
        defaultAccountingAccount,
      });
      continue;
    }
    if (!existing.defaultAccountingAccount && defaultAccountingAccount) {
      byMotivo.set(key, { ...existing, defaultAccountingAccount });
    }
  }

  return Array.from(byMotivo.values());
}

/** Cuenta 62/63/64/65 sugerida solo por motivo (ignora área legacy). */
export function resolvePettyExpenseAccountByMotivo(
  lines: ProviderPettyExpenseLine[] | undefined | null,
  motivo: string | undefined | null
): string | undefined {
  const catKey = pettyConfigKey(motivo);
  if (!catKey) return undefined;
  const normalized = normalizeProviderPettyExpenseLines(lines);
  const hit = normalized.find(
    (l) => pettyConfigKey(l.commercialCategory) === catKey && l.defaultAccountingAccount?.trim()
  );
  return hit?.defaultAccountingAccount?.trim() || undefined;
}

/** Motivos únicos habilitados para el proveedor. */
export function listProviderPettyMotivos(
  lines: ProviderPettyExpenseLine[] | undefined | null
): string[] {
  return normalizeProviderPettyExpenseLines(lines).map((l) => l.commercialCategory);
}

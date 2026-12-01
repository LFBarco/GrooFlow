import { getGrooflowApiBase } from '../services/repository/apiBase';

export type InventoryPublicEquipment = {
  code: string;
  name: string;
  sede: string;
  activatedAt: string | null;
  purchaseDate: string | null;
  companyName: string;
  registeredBy: string | null;
  labelPrintedAt: string | null;
  category: string;
  status: string;
  ownership: string;
  location: string;
  brand?: string;
  model?: string;
};

export type InventoryPublicResponse = {
  ok: boolean;
  equipment?: InventoryPublicEquipment;
  error?: string;
};

export async function fetchPublicInventoryEquipment(
  code: string,
  printedAt?: string | null
): Promise<InventoryPublicResponse> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { ok: false, error: 'Código vacío' };

  const base = getGrooflowApiBase().replace(/\/+$/, '');
  const qs = new URLSearchParams({ code: normalized });
  if (printedAt && /^\d{4}-\d{2}-\d{2}/.test(printedAt)) {
    qs.set('printed', printedAt.slice(0, 10));
  }

  try {
    const res = await fetch(`${base}/public/inventory/equipment?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json()) as InventoryPublicResponse;
    if (!res.ok) {
      return { ok: false, error: data.error || `Error ${res.status}` };
    }
    return data;
  } catch {
    return { ok: false, error: 'No se pudo consultar la ficha del equipo.' };
  }
}

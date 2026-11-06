import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';
import type { NominaCapabilities, NominaCaso, NominaStats } from '../types/nominaDescuentos';

export class NominaApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getGrooflowToken();
  if (!token) throw new NominaApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
  const res = await fetch(`${getGrooflowApiBase()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'X-Groomers-Client': 'grooflow',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text.slice(0, 200) };
    }
  }
  if (!res.ok || json.ok === false) {
    const errors = json.errors && typeof json.errors === 'object' ? Object.values(json.errors as Record<string, string>) : [];
    throw new NominaApiError(String(errors[0] || json.error || `Error ${res.status}`), res.status);
  }
  return json as T;
}

export function fetchNominaCapabilities() {
  return request<NominaCapabilities & { ok: boolean }>('/nomina-descuentos/capabilities');
}

export function fetchNominaStats() {
  return request<{ stats: NominaStats }>('/nomina-descuentos/stats');
}

export function fetchNominaCasos(q = '') {
  return request<{ items: NominaCaso[] }>(`/nomina-descuentos${q ? `?${q}` : ''}`);
}

export function createNominaCaso(body: Record<string, unknown>) {
  return request<{ item: NominaCaso }>('/nomina-descuentos', { method: 'POST', body: JSON.stringify(body) });
}

export function updateNominaCaso(id: string, body: Record<string, unknown>) {
  return request<{ item: NominaCaso }>(`/nomina-descuentos/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export function deleteNominaCaso(id: string) {
  return request<{ ok: boolean }>(`/nomina-descuentos/${id}`, { method: 'DELETE' });
}

export function transitionNominaCaso(id: string, action: 'aprobar' | 'enviar' | 'anular') {
  return request<{ item: NominaCaso }>(`/nomina-descuentos/${id}/transition`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export function programarNominaLinea(id: string, inicio: string) {
  return request<{ item: NominaCaso }>(`/nomina-descuentos/lineas/${id}/programar`, {
    method: 'POST',
    body: JSON.stringify({ inicio }),
  });
}

export function marcarNominaCuota(id: string, hecho: boolean) {
  return request<{ item: NominaCaso }>(`/nomina-descuentos/cuotas/${id}/marcar`, {
    method: 'POST',
    body: JSON.stringify({ hecho }),
  });
}

export function liquidarNominaLinea(id: string, fecha: string, nota?: string) {
  return request<{ item: NominaCaso }>(`/nomina-descuentos/lineas/${id}/liquidar`, {
    method: 'POST',
    body: JSON.stringify({ fecha, nota }),
  });
}

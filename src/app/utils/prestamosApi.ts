import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';
import type {
  Prestamo,
  PrestamoCapabilities,
  PrestamoCronogramaPdf,
  PrestamoCuota,
  PrestamoDraft,
  PrestamoStats,
} from '../types/prestamos';

export class PrestamosApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors: Record<string, string> = {}
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getGrooflowToken();
  if (!token) throw new PrestamosApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
    const fieldErrors = (json.errors && typeof json.errors === 'object' ? json.errors : {}) as Record<
      string,
      string
    >;
    const first = Object.values(fieldErrors)[0];
    const message = String(json.error || first || `Error ${res.status}`);
    throw new PrestamosApiError(first || message, res.status, fieldErrors);
  }
  return json as T;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function fetchPrestamosCapabilities(): Promise<PrestamoCapabilities> {
  return request('/prestamos/capabilities');
}

export async function fetchPrestamosStats(): Promise<PrestamoStats> {
  const r = await request<{ stats: PrestamoStats }>('/prestamos/stats');
  return r.stats;
}

export async function fetchPrestamos(params: Record<string, string | number | undefined> = {}): Promise<Prestamo[]> {
  const r = await request<{ items: Prestamo[] }>(`/prestamos${qs(params)}`);
  return Array.isArray(r.items) ? r.items : [];
}

export async function fetchPrestamo(id: string): Promise<Prestamo> {
  const r = await request<{ item: Prestamo }>(`/prestamos/${id}`);
  return r.item;
}

export async function fetchPrestamosCuotas(
  params: Record<string, string | number | undefined> = {}
): Promise<PrestamoCuota[]> {
  const r = await request<{ items: PrestamoCuota[] }>(`/prestamos/cuotas${qs(params)}`);
  return Array.isArray(r.items) ? r.items : [];
}

export async function createPrestamo(body: PrestamoDraft): Promise<Prestamo> {
  const r = await request<{ item: Prestamo }>('/prestamos', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function updatePrestamo(id: string, body: Partial<PrestamoDraft>): Promise<Prestamo> {
  const r = await request<{ item: Prestamo }>(`/prestamos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function deletePrestamo(id: string): Promise<void> {
  await request(`/prestamos/${id}`, { method: 'DELETE' });
}

export async function regenerarPrestamoCronograma(
  id: string,
  body: Partial<PrestamoDraft> & { force?: boolean } = {}
): Promise<Prestamo> {
  const r = await request<{ item: Prestamo }>(`/prestamos/${id}/regenerar`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function updatePrestamoCuota(
  id: string,
  body: Partial<PrestamoCuota>
): Promise<PrestamoCuota> {
  const r = await request<{ item: PrestamoCuota }>(`/prestamos/cuotas/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function marcarPrestamoCuota(id: string, pagado: boolean): Promise<PrestamoCuota> {
  const r = await request<{ item: PrestamoCuota }>(`/prestamos/cuotas/${id}/marcar`, {
    method: 'POST',
    body: JSON.stringify({ pagado }),
  });
  return r.item;
}

export async function uploadPrestamoCronogramaPdf(
  id: string,
  file: { dataUrl: string; nombre: string }
): Promise<PrestamoCronogramaPdf> {
  const r = await request<{ item: PrestamoCronogramaPdf }>(`/prestamos/${id}/cronograma-pdf`, {
    method: 'PUT',
    body: JSON.stringify({ file: file.dataUrl, nombre: file.nombre }),
  });
  return r.item;
}

export async function fetchPrestamoCronogramaPdf(id: string): Promise<PrestamoCronogramaPdf> {
  const r = await request<{ item: PrestamoCronogramaPdf }>(`/prestamos/${id}/cronograma-pdf`);
  return r.item;
}

export async function deletePrestamoCronogramaPdf(id: string): Promise<void> {
  await request(`/prestamos/${id}/cronograma-pdf`, { method: 'DELETE' });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

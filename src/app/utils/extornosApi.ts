import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';
import type {
  ExtornoCapabilities,
  ExtornoPlantilla,
  ExtornoSolicitud,
  ExtornoStats,
  ExtornoTemplate,
} from '../types/extornos';

export class ExtornosApiError extends Error {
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
  if (!token) throw new ExtornosApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
    throw new ExtornosApiError(first || message, res.status, fieldErrors);
  }
  return json as T;
}

export async function fetchExtornosCapabilities(): Promise<ExtornoCapabilities> {
  return request('/extornos/capabilities');
}

export async function fetchExtornosTemplate(id?: string): Promise<ExtornoTemplate> {
  const qs = id ? `?id=${encodeURIComponent(id)}` : '';
  const r = await request<{ template: ExtornoTemplate }>(`/extornos/template${qs}`);
  return r.template;
}

export async function saveExtornosTemplate(template: {
  title?: string;
  nombre?: string;
  fields: ExtornoTemplate['fields'];
}): Promise<ExtornoTemplate> {
  const r = await request<{ template: ExtornoTemplate }>('/extornos/template', {
    method: 'PUT',
    body: JSON.stringify(template),
  });
  return r.template;
}

export async function listExtornoPlantillas(): Promise<ExtornoPlantilla[]> {
  const r = await request<{ items: ExtornoPlantilla[] }>('/extornos/plantillas');
  return Array.isArray(r.items) ? r.items : [];
}

export async function createExtornoPlantilla(body: {
  nombre: string;
  titulo?: string;
  descripcion?: string;
  fields?: ExtornoTemplate['fields'];
  fromId?: string;
  esDefault?: boolean;
}): Promise<ExtornoPlantilla> {
  const r = await request<{ item: ExtornoPlantilla }>('/extornos/plantillas', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function updateExtornoPlantilla(
  id: string,
  body: Partial<{
    nombre: string;
    titulo: string;
    descripcion: string | null;
    activo: boolean;
    esDefault: boolean;
    fields: ExtornoTemplate['fields'];
  }>
): Promise<ExtornoPlantilla> {
  const r = await request<{ item: ExtornoPlantilla }>(`/extornos/plantillas/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function deleteExtornoPlantilla(id: string): Promise<void> {
  await request(`/extornos/plantillas/${id}`, { method: 'DELETE' });
}

export async function duplicateExtornoPlantilla(id: string, nombre?: string): Promise<ExtornoPlantilla> {
  const r = await request<{ item: ExtornoPlantilla }>(`/extornos/plantillas/${id}/duplicar`, {
    method: 'POST',
    body: JSON.stringify({ nombre }),
  });
  return r.item;
}

export async function fetchExtornosStats(params?: {
  sede?: string;
  desde?: string;
  hasta?: string;
}): Promise<ExtornoStats> {
  const qs = new URLSearchParams();
  if (params?.sede) qs.set('sede', params.sede);
  if (params?.desde) qs.set('desde', params.desde);
  if (params?.hasta) qs.set('hasta', params.hasta);
  const q = qs.toString();
  const r = await request<{ stats: ExtornoStats }>(`/extornos/stats${q ? `?${q}` : ''}`);
  return r.stats;
}

export async function listExtornos(params?: {
  q?: string;
  estado?: string;
  sede?: string;
  desde?: string;
  hasta?: string;
}): Promise<ExtornoSolicitud[]> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.estado) qs.set('estado', params.estado);
  if (params?.sede) qs.set('sede', params.sede);
  if (params?.desde) qs.set('desde', params.desde);
  if (params?.hasta) qs.set('hasta', params.hasta);
  const q = qs.toString();
  const r = await request<{ items: ExtornoSolicitud[] }>(`/extornos/solicitudes${q ? `?${q}` : ''}`);
  return Array.isArray(r.items) ? r.items : [];
}

export async function getExtorno(id: string): Promise<ExtornoSolicitud> {
  const r = await request<{ item: ExtornoSolicitud }>(`/extornos/solicitudes/${id}`);
  return r.item;
}

export async function createExtorno(body: Record<string, unknown>): Promise<ExtornoSolicitud> {
  const r = await request<{ item: ExtornoSolicitud }>('/extornos/solicitudes', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function updateExtorno(id: string, body: Record<string, unknown>): Promise<ExtornoSolicitud> {
  const r = await request<{ item: ExtornoSolicitud }>(`/extornos/solicitudes/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function deleteExtorno(id: string): Promise<void> {
  await request(`/extornos/solicitudes/${id}`, { method: 'DELETE' });
}

export async function transitionExtorno(
  id: string,
  body: Record<string, unknown>
): Promise<ExtornoSolicitud> {
  const r = await request<{ item: ExtornoSolicitud }>(`/extornos/solicitudes/${id}/transition`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return r.item;
}

export async function fetchExtornoPlanilla(id: string): Promise<{
  item: ExtornoSolicitud;
  adjuntos: Array<{ id: string; tipo: string; nombre: string; mime: string; dataUrl: string }>;
  template: ExtornoTemplate;
}> {
  return request(`/extornos/solicitudes/${id}/planilla`);
}

export async function fetchExtornoAdjunto(id: string): Promise<{
  id: string;
  tipo: string;
  nombre: string;
  mime: string;
  dataUrl: string;
}> {
  return request(`/extornos/adjuntos/${id}`);
}

export async function fetchMyExtornoFirma(): Promise<{ hasFirma: boolean; dataUrl?: string }> {
  return request('/extornos/firma');
}

export async function saveMyExtornoFirma(firma: string): Promise<void> {
  await request('/extornos/firma', { method: 'PUT', body: JSON.stringify({ firma }) });
}

export type ExtornoFirmaGuardada = {
  id: string;
  nombre: string;
  cargo: string | null;
  mime: string;
  dataUrl: string;
  esPredeterminada: boolean;
  updatedAt: string;
};

export async function listExtornoFirmas(): Promise<ExtornoFirmaGuardada[]> {
  const r = await request<{ items: ExtornoFirmaGuardada[] }>('/extornos/firmas');
  return r.items ?? [];
}

export async function saveExtornoFirma(
  body: { nombre: string; cargo?: string; firma?: string; esPredeterminada?: boolean },
  id?: string
): Promise<ExtornoFirmaGuardada[]> {
  const r = await request<{ items: ExtornoFirmaGuardada[] }>(id ? `/extornos/firmas/${id}` : '/extornos/firmas', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(body),
  });
  return r.items ?? [];
}

export async function deleteExtornoFirma(id: string): Promise<ExtornoFirmaGuardada[]> {
  const r = await request<{ items: ExtornoFirmaGuardada[] }>(`/extornos/firmas/${id}`, { method: 'DELETE' });
  return r.items ?? [];
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

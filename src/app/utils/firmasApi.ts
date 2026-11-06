import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';

export class FirmasApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

export type FirmaPerfil = {
  userId: number;
  nombre: string;
  documento: string;
  email: string;
  cargo: string;
  area: string;
  hasFirma: boolean;
  firmaPng?: string | null;
  updatedAt: string;
};

export type FirmaSello = {
  nombre: string;
  documento: string;
  email: string;
  cargo: string;
  fecha: string;
  ip: string;
  token: string;
  accion: string;
  firmaPng?: string;
};

export type FirmaDocumento = {
  id: string;
  titulo: string;
  nombreArchivo: string;
  mime: string;
  sha256: string;
  modo: 'electronica' | 'manuscrita';
  estado: 'pendiente' | 'firmado' | 'rechazado';
  firmanteUserId: number;
  firmanteNombre: string;
  createdBy: number;
  createdAt: string;
  motivo: string;
  sello: FirmaSello | null;
};

export type FirmasCapabilities = {
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canConfigure: boolean;
  userId: number;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getGrooflowToken();
  if (!token) throw new FirmasApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
    throw new FirmasApiError(String(json.error || 'No se pudo completar la operación'), res.status);
  }
  return json as T;
}

export function fetchFirmasCapabilities() {
  return request<FirmasCapabilities & { ok: boolean }>('/firmas/capabilities');
}

export function fetchFirmasBanco() {
  return request<{ ok: boolean; items: FirmaPerfil[] }>('/firmas/banco');
}

export function fetchMiFirma() {
  return request<{ ok: boolean; item: FirmaPerfil }>('/firmas/banco/mia');
}

export function saveMiFirma(body: Partial<FirmaPerfil> & { firmaPng?: string | null }) {
  return request<{ ok: boolean; item: FirmaPerfil }>('/firmas/banco/mia', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function fetchFirmaDocumentos() {
  return request<{ ok: boolean; items: FirmaDocumento[] }>('/firmas/documentos');
}

export function createFirmaDocumento(body: {
  titulo: string;
  nombreArchivo: string;
  dataUrl: string;
  modo: 'electronica' | 'manuscrita';
  firmanteUserId: number;
}) {
  return request<{ ok: boolean; item: FirmaDocumento }>('/firmas/documentos', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function firmarDocumento(id: string) {
  return request<{ ok: boolean; item: FirmaDocumento }>(`/firmas/documentos/${id}/firmar`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function rechazarDocumento(id: string, motivo: string) {
  return request<{ ok: boolean; item: FirmaDocumento }>(`/firmas/documentos/${id}/rechazar`, {
    method: 'POST',
    body: JSON.stringify({ motivo }),
  });
}

export function deleteFirmaDocumento(id: string) {
  return request<{ ok: boolean }>(`/firmas/documentos/${id}`, { method: 'DELETE' });
}

async function fetchBlob(path: string): Promise<Blob> {
  const token = getGrooflowToken();
  if (!token) throw new FirmasApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
  const res = await fetch(`${getGrooflowApiBase()}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Groomers-Client': 'grooflow',
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new FirmasApiError(text.slice(0, 180) || 'No se pudo abrir el archivo', res.status);
  }
  return res.blob();
}

export function fetchFirmaDocumento(id: string) {
  return request<{ ok: boolean; item: FirmaDocumento }>(`/firmas/documentos/${id}`);
}

export function fetchDocumentoArchivo(id: string) {
  return fetchBlob(`/firmas/documentos/${id}/archivo`);
}

export function fetchDocumentoConstancia(id: string) {
  return fetchBlob(`/firmas/documentos/${id}/constancia`);
}

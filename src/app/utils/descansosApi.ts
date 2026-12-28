import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';

export class DescansosApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

async function parse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { error: text.slice(0, 200) };
  }
}

export async function publicDescansos<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${getGrooflowApiBase()}${path}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await parse(res);
  if (!res.ok || json.ok === false) {
    const raw = String(json.error || json.message || `Error ${res.status}`);
    const friendly =
      res.status === 401 || raw.toLowerCase() === 'unauthorized'
        ? 'El portal aún no está disponible. Comunícate con Recursos Humanos.'
        : raw;
    throw new DescansosApiError(friendly, res.status);
  }
  return json as T;
}

async function authRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getGrooflowToken();
  if (!token) throw new DescansosApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
  const json = await parse(res);
  if (!res.ok || json.ok === false) {
    throw new DescansosApiError(String(json.error || `Error ${res.status}`), res.status);
  }
  return json as T;
}

export type DmFile = { name: string; tipo: string; dataUrl: string };

export type DmSolicitud = {
  id: number;
  codigo: string;
  dni: string;
  colaborador: string;
  sede: string | null;
  area: string | null;
  cargo: string | null;
  tipo: 'descanso' | 'cita';
  estado: string;
  observacionColaborador?: string | null;
  observacionPublica?: string | null;
  observacionInterna?: string | null;
  responsableNombre?: string | null;
  plazoEstado?: string | null;
  createdAt: string;
  descanso?: {
    origen: string;
    fechaEmision: string | null;
    fechaInicio: string | null;
    fechaFin: string | null;
    dias: number;
    estadoCitt: string;
    estadoSubsidio: string;
  };
  cita?: {
    fecha: string | null;
    horaInicio: string | null;
    horaFin: string | null;
    tipoAtencion: string | null;
    esEmergencia: boolean;
    permisoEstado: string;
    minutosPermiso: number | null;
  };
  documentos?: Array<{
    id: number;
    tipo_documento: string;
    nombre_original: string;
    mime: string;
    estado_revision: string;
    created_at: string;
  }>;
  historial?: Array<{
    id: number;
    accion: string;
    estado_anterior: string | null;
    estado_nuevo: string | null;
    comentario: string | null;
    usuario_nombre: string | null;
    created_at: string;
  }>;
  acumulado?: {
    diasAcumulados: number;
    diasEmpleador: number;
    diasDesdeDia21: number;
    alertas: number[];
  };
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

export const listDescansos = (qs = '') =>
  authRequest<{ items: DmSolicitud[] }>(`/descansos${qs}`).then((r) => r.items ?? []);

export const fetchDescansosDashboard = (qs = '') =>
  authRequest<{
    stats: Record<string, number>;
    byMonth: Record<string, number>;
    bySedeDescansos: Record<string, number>;
    bySedeCitas: Record<string, number>;
    byEstado: Record<string, number>;
  }>(`/descansos/dashboard${qs}`);

export const getDescanso = (id: number) =>
  authRequest<{ item: DmSolicitud }>(`/descansos/${id}`).then((r) => r.item);

export const actDescanso = (id: number, body: Record<string, unknown>) =>
  authRequest<{ item: DmSolicitud }>(`/descansos/${id}/accion`, {
    method: 'POST',
    body: JSON.stringify(body),
  }).then((r) => r.item);

export const reviewDescansoDoc = (id: number, body: Record<string, unknown>) =>
  authRequest(`/descansos/documentos/${id}`, { method: 'POST', body: JSON.stringify(body) });

export const fetchDescansoDoc = (id: number) =>
  authRequest<{ name: string; mime: string; dataUrl: string }>(`/descansos/documentos/${id}/archivo`);

export const listIncapacidades = (year: number) =>
  authRequest<{ items: Array<Record<string, unknown>> }>(`/descansos/incapacidades?year=${year}`).then(
    (r) => r.items ?? []
  );

export const fetchDescansosConfig = () =>
  authRequest<{ config: Record<string, unknown> }>('/descansos/config').then((r) => r.config);

export const saveDescansosConfig = (config: Record<string, unknown>) =>
  authRequest<{ config: Record<string, unknown> }>('/descansos/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  }).then((r) => r.config);

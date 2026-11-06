import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';
import type {
  PostgradoCohorte,
  PostgradoModulo,
  PostgradoPractica,
  PostgradoProfesor,
  PostgradoPrograma,
  PostgradoTema,
  PostgradoViaje,
  PostgradosBoard,
  PostgradosPlanning,
  SimilarityPair,
  SimilarityRecommendation,
} from '../types/postgrados';

export class PostgradosApiError extends Error {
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
  if (!token) throw new PostgradosApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
    throw new PostgradosApiError(first || message, res.status, fieldErrors);
  }
  return json as T;
}

export async function fetchPostgradosBoard(): Promise<PostgradosBoard> {
  return request<PostgradosBoard>('/postgrados/board');
}

export async function fetchPostgradosSimilarity(): Promise<{
  pairs: SimilarityPair[];
  recommendations: SimilarityRecommendation[];
}> {
  return request('/postgrados/similarity');
}

export async function fetchPostgradosPlanning(): Promise<PostgradosPlanning> {
  return request<PostgradosPlanning>('/postgrados/planning');
}

export async function applyViajePlan(body: {
  viajeId: string;
  practicaIds: string[];
  mode?: 'optimo' | 'conservador' | 'urgente';
  fechas?: Record<string, string>;
}): Promise<{ updated: number; items: PostgradoPractica[] }> {
  return request('/postgrados/apply-viaje', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function applyScenarioAssignments(
  assignments: Array<{ practicaId: string; viajeId: string; fechaTentativa: string; profesorId?: string | null }>,
  mode: 'optimo' | 'conservador' | 'urgente' = 'optimo'
): Promise<number> {
  const byViaje = new Map<string, { ids: string[]; fechas: Record<string, string> }>();
  for (const a of assignments) {
    const bucket = byViaje.get(a.viajeId) ?? { ids: [], fechas: {} };
    bucket.ids.push(a.practicaId);
    bucket.fechas[a.practicaId] = a.fechaTentativa;
    byViaje.set(a.viajeId, bucket);
  }
  let total = 0;
  for (const [viajeId, bucket] of byViaje) {
    const res = await applyViajePlan({
      viajeId,
      practicaIds: bucket.ids,
      mode,
      fechas: bucket.fechas,
    });
    total += res.updated;
  }
  return total;
}

async function upsert<T>(segment: string, id: string | null, body: Record<string, unknown>): Promise<T> {
  const json = await request<{ item: T }>(id ? `/postgrados/${segment}/${id}` : `/postgrados/${segment}`, {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(body),
  });
  return json.item;
}

async function remove(segment: string, id: string): Promise<void> {
  await request(`/postgrados/${segment}/${id}`, { method: 'DELETE' });
}

export const savePrograma = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoPrograma>('programas', id, body);
export const deletePrograma = (id: string) => remove('programas', id);

export const saveCohorte = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoCohorte>('cohortes', id, body);
export const deleteCohorte = (id: string) => remove('cohortes', id);

export const saveModulo = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoModulo>('modulos', id, body);
export const deleteModulo = (id: string) => remove('modulos', id);

export const saveTema = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoTema>('temas', id, body);
export const deleteTema = (id: string) => remove('temas', id);

export const saveProfesor = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoProfesor>('profesores', id, body);
export const deleteProfesor = (id: string) => remove('profesores', id);

export const saveViaje = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoViaje>('viajes', id, body);
export const deleteViaje = (id: string) => remove('viajes', id);

export const savePractica = (id: string | null, body: Record<string, unknown>) =>
  upsert<PostgradoPractica>('practicas', id, body);
export const deletePractica = (id: string) => remove('practicas', id);

export async function reorderPostgradosItems(
  entity: 'modulo' | 'tema' | 'practica',
  orderedIds: string[]
): Promise<number> {
  const json = await request<{ updated: number }>('/postgrados/reorder', {
    method: 'POST',
    body: JSON.stringify({ entity, orderedIds }),
  });
  return json.updated;
}

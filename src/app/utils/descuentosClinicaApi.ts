import { getGrooflowApiBase, getGrooflowToken } from '../services/repository/apiBase';
import type {
  DescuentoClinicaBeneficio,
  DescuentoClinicaBeneficioDraft,
  DescuentoClinicaDraft,
  DescuentoClinicaReviewAction,
  DescuentoClinicaSolicitud,
  DescuentoClinicaStats,
  DescuentoClinicaTipo,
} from '../types/descuentosClinica';

export class DescuentosClinicaApiError extends Error {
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
  if (!token) throw new DescuentosClinicaApiError('Sesión caducada. Vuelve a iniciar sesión.', 401);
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
    throw new DescuentosClinicaApiError(
      first && message === 'Revisa los campos indicados' ? first : message,
      res.status,
      fieldErrors
    );
  }
  return json as T;
}

function draftPayload(draft: DescuentoClinicaDraft, includePhoto: boolean) {
  return {
    tipo: draft.tipo,
    invitanteNombre: draft.invitanteNombre.trim() || null,
    propietarioNombre: draft.propietarioNombre.trim(),
    documento: draft.documento.trim(),
    telefono: draft.telefono.trim(),
    mascotaNombre: draft.mascotaNombre.trim(),
    mascotaFechaNac: draft.mascotaFechaNac.trim() || null,
    raza: draft.raza.trim() || null,
    especie: draft.especie.trim() || null,
    sede: draft.sede.trim() || null,
    colaboradorBukId: draft.colaboradorBukId,
    colaboradorNombre: draft.colaboradorNombre.trim() || null,
    relacionNota: draft.relacionNota.trim() || null,
    descuentoPct: draft.descuentoPct.trim() === '' ? null : Number(draft.descuentoPct),
    vigenciaHasta: draft.vigenciaHasta.trim() || null,
    notaSolicitud: draft.notaSolicitud.trim() || null,
    beneficiosTexto: draft.beneficiosTexto.trim() || null,
    planNombre: draft.planNombre.trim() || null,
    exclusionesNota: draft.exclusionesNota.trim() || null,
    ...(includePhoto && draft.photo ? { photo: draft.photo } : {}),
  };
}

export async function fetchDescuentosClinicaStats(): Promise<DescuentoClinicaStats> {
  const json = await request<{ stats: DescuentoClinicaStats }>('/descuentos-clinica/stats');
  return json.stats;
}

export async function listDescuentosClinica(filters: {
  q?: string;
  tipo?: string;
  estado?: string;
  grupo?: 'amigos' | 'colaboradores' | 'influencers' | '';
}): Promise<DescuentoClinicaSolicitud[]> {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.tipo) params.set('tipo', filters.tipo);
  if (filters.estado) params.set('estado', filters.estado);
  if (filters.grupo) params.set('grupo', filters.grupo);
  const qs = params.toString();
  const json = await request<{ items: DescuentoClinicaSolicitud[] }>(
    `/descuentos-clinica/solicitudes${qs ? `?${qs}` : ''}`
  );
  return json.items ?? [];
}

export async function createDescuentoClinica(draft: DescuentoClinicaDraft): Promise<DescuentoClinicaSolicitud> {
  const json = await request<{ item: DescuentoClinicaSolicitud }>('/descuentos-clinica/solicitudes', {
    method: 'POST',
    body: JSON.stringify(draftPayload(draft, true)),
  });
  return json.item;
}

export async function updateDescuentoClinica(
  id: string,
  draft: DescuentoClinicaDraft,
  includePhoto: boolean
): Promise<DescuentoClinicaSolicitud> {
  const json = await request<{ item: DescuentoClinicaSolicitud }>(
    `/descuentos-clinica/solicitudes/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(draftPayload(draft, includePhoto)),
    }
  );
  return json.item;
}

export async function deleteDescuentoClinica(id: string): Promise<void> {
  await request(`/descuentos-clinica/solicitudes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function reviewDescuentoClinica(
  id: string,
  action: DescuentoClinicaReviewAction,
  payload: { note?: string; descuentoPct?: number | null; vigenciaHasta?: string | null } = {}
): Promise<DescuentoClinicaSolicitud> {
  const json = await request<{ item: DescuentoClinicaSolicitud }>(
    `/descuentos-clinica/solicitudes/${encodeURIComponent(id)}/review`,
    {
      method: 'POST',
      body: JSON.stringify({ action, ...payload }),
    }
  );
  return json.item;
}

export async function fetchDescuentoClinicaPhoto(id: string): Promise<{ dataUrl: string; mime: string }> {
  return request<{ dataUrl: string; mime: string }>(
    `/descuentos-clinica/solicitudes/${encodeURIComponent(id)}/photo`
  );
}

export async function listDescuentoBeneficios(programa?: DescuentoClinicaTipo | ''): Promise<DescuentoClinicaBeneficio[]> {
  const params = new URLSearchParams();
  if (programa) params.set('programa', programa);
  const qs = params.toString();
  const json = await request<{ items: DescuentoClinicaBeneficio[] }>(
    `/descuentos-clinica/beneficios${qs ? `?${qs}` : ''}`
  );
  return json.items ?? [];
}

export async function createDescuentoBeneficio(
  draft: DescuentoClinicaBeneficioDraft
): Promise<DescuentoClinicaBeneficio> {
  const json = await request<{ item: DescuentoClinicaBeneficio }>('/descuentos-clinica/beneficios', {
    method: 'POST',
    body: JSON.stringify({
      programa: draft.programa,
      texto: draft.texto.trim(),
      nota: draft.nota.trim() || null,
      orden: draft.orden.trim() === '' ? null : Number(draft.orden),
    }),
  });
  return json.item;
}

export async function updateDescuentoBeneficio(
  id: string,
  draft: DescuentoClinicaBeneficioDraft
): Promise<DescuentoClinicaBeneficio> {
  const json = await request<{ item: DescuentoClinicaBeneficio }>(
    `/descuentos-clinica/beneficios/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        programa: draft.programa,
        texto: draft.texto.trim(),
        nota: draft.nota.trim() || null,
        orden: draft.orden.trim() === '' ? null : Number(draft.orden),
      }),
    }
  );
  return json.item;
}

export async function deleteDescuentoBeneficio(id: string): Promise<void> {
  await request(`/descuentos-clinica/beneficios/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

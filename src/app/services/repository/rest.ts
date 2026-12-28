/**
 * GrooFlow — REST adapter (PHP / Hostinger).
 */
import type {
  IDataRepository,
  IAuthRepository,
  IKVRepository,
  ICollectionRepository,
  AuthUser,
} from '../types';
import { getGrooflowApiBase, getGrooflowToken, setGrooflowToken } from './apiBase';
import { clearSensitiveLocalData } from '../../utils/clearSensitiveLocalData';
import { applyPettyCashMetaReopenTombstones } from '../../utils/pettyCashMeta';

type AuthListener = (user: AuthUser | null) => void;

const listeners = new Set<AuthListener>();

function notify(user: AuthUser | null): void {
  listeners.forEach((cb) => {
    try {
      cb(user);
    } catch (e) {
      console.warn('[rest auth]', e);
    }
  });
}

function toAuthUser(payload: {
  id?: string;
  email?: string;
  name?: string;
  existing?: boolean;
} | null | undefined): AuthUser | null {
  if (!payload?.id) return null;
  return {
    id: String(payload.id),
    email: String(payload.email || ''),
    name: payload.name,
    existing: payload.existing,
  };
}

/**
 * Tras un 409 en listas KV: conserva lo local (altas/edits del usuario) y agrega
 * filas remotas cuyo id aún no está en el payload local (altas concurrentes).
 */
function mergeKvListPreferLocal(remote: unknown[], local: unknown[]): unknown[] {
  const localIds = new Set<string>();
  for (const row of local) {
    if (row && typeof row === 'object' && 'id' in row) {
      const id = String((row as { id: unknown }).id ?? '');
      if (id) localIds.add(id);
    }
  }
  const remoteOnly: unknown[] = [];
  for (const row of remote) {
    if (!row || typeof row !== 'object' || !('id' in row)) continue;
    const id = String((row as { id: unknown }).id ?? '');
    if (!id || localIds.has(id)) continue;
    remoteOnly.push(row);
  }
  return remoteOnly.length === 0 ? local : [...local, ...remoteOnly];
}

function extractConflictRowKey(row: Record<string, unknown>): string {
  if ('id' in row && row.id != null && String(row.id) !== '') {
    return `id:${String(row.id)}`;
  }
  if ('weekKey' in row && row.weekKey != null && String(row.weekKey) !== '') {
    const scope = row.sedeId ?? row.sede ?? row.fundId ?? '';
    return `wk:${String(row.weekKey)}:${String(scope)}`;
  }
  return '';
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isKeyedObjectArray(arr: unknown[]): boolean {
  if (arr.length === 0) return true;
  return arr.some((row) => isPlainObject(row) && extractConflictRowKey(row) !== '');
}

/**
 * Tras un 409 en datasets objeto con listas hijas (`data:inventory`, `data:fleet`,
 * `data:pettyCashMeta`, `settings:asistencia`, `data:reconciliation`, etc.):
 * conserva todos los registros remotos ausentes en local (evita que una pestaña vieja
 * sobrescriba altas masivas recientes) y, cuando el mismo `id` existe en ambos lados,
 * conserva la versión con `updatedAt` más reciente.
 */
function mergeKvObjectListsOnConflict(
  remote: Record<string, unknown>,
  local: Record<string, unknown>,
  listFields: readonly string[]
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...remote, ...local };
  for (const field of listFields) {
    const rList = remote[field];
    const lList = local[field];
    if (!Array.isArray(rList) || !Array.isArray(lList)) continue;
    const remoteById = new Map<string, Record<string, unknown>>();
    for (const row of rList) {
      if (isPlainObject(row)) {
        const key = extractConflictRowKey(row);
        if (key) remoteById.set(key, row);
      }
    }
    const localIds = new Set<string>();
    const combined: unknown[] = [];
    for (const row of lList) {
      if (!isPlainObject(row)) {
        combined.push(row);
        continue;
      }
      const key = extractConflictRowKey(row);
      if (!key) {
        combined.push(row);
        continue;
      }
      localIds.add(key);
      const rObj = remoteById.get(key);
      if (rObj) {
        const rTs = Date.parse(String(rObj.updatedAt ?? ''));
        const lTs = Date.parse(String(row.updatedAt ?? ''));
        if (!Number.isNaN(rTs) && (Number.isNaN(lTs) || rTs > lTs)) {
          combined.push(rObj);
          continue;
        }
      }
      combined.push(row);
    }
    for (const row of rList) {
      if (!isPlainObject(row)) continue;
      const key = extractConflictRowKey(row);
      if (!key || localIds.has(key)) continue;
      combined.push(row);
    }
    merged[field] = combined;
  }
  return merged;
}

const KNOWN_OBJECT_LIST_FIELDS: Record<string, readonly string[]> = {
  'data:inventory': ['equipment', 'maintenance', 'categoryConfig'],
  'data:fleet': ['vehicles', 'maintenance', 'fuelEntries', 'inspections', 'checklistSections'],
  'data:pettyCashMeta': ['weekClosures', 'weekPreClosures', 'fundDeliveries', 'weekReopens'],
};

/**
 * Fusión defensiva ante 409 Conflict para cualquier payload KV de tipo objeto.
 * - `settings:alertReadState`: unión de arrays de strings (`readIds`, `dismissedIds`).
 * - Datasets con listas hijas con `id` (conocidos o detectados automáticamente):
 *   conserva remotos ausentes y el `updatedAt` más reciente en duplicados.
 * - Sub-objetos planos (ej. `settings:system` -> `accounting`, `pettyCash`, `providers`,
 *   `buk`, `bukPe`, `asistencia`, `productCatalog`, `smartCashFlow`, `sunat`): shallow merge
 *   por clave para no pisar cambios concurrentes de otra pestaña/módulo.
 */
function mergeKvObjectOnConflict(
  key: string,
  remote: Record<string, unknown>,
  local: Record<string, unknown>
): Record<string, unknown> {
  if (key === 'settings:alertReadState') {
    const merged: Record<string, unknown> = { ...remote, ...local };
    for (const field of ['readIds', 'dismissedIds']) {
      if (Array.isArray(remote[field]) || Array.isArray(local[field])) {
        const rArr = Array.isArray(remote[field]) ? (remote[field] as unknown[]) : [];
        const lArr = Array.isArray(local[field]) ? (local[field] as unknown[]) : [];
        merged[field] = Array.from(new Set([...rArr, ...lArr].map((x) => String(x))));
      }
    }
    return merged;
  }

  const knownFields = KNOWN_OBJECT_LIST_FIELDS[key];
  const allKeys = new Set([...Object.keys(remote), ...Object.keys(local)]);
  const detectedListFields: string[] = knownFields ? [...knownFields] : [];

  if (!knownFields) {
    for (const k of allKeys) {
      const rVal = remote[k];
      const lVal = local[k];
      if (
        Array.isArray(rVal) &&
        Array.isArray(lVal) &&
        (rVal.length > 0 || lVal.length > 0) &&
        isKeyedObjectArray(rVal) &&
        isKeyedObjectArray(lVal)
      ) {
        detectedListFields.push(k);
      }
    }
  }

  const base =
    detectedListFields.length > 0
      ? mergeKvObjectListsOnConflict(remote, local, detectedListFields)
      : { ...remote, ...local };

  if (key === 'data:pettyCashMeta') {
    return applyPettyCashMetaReopenTombstones(base) as Record<string, unknown>;
  }

  for (const k of allKeys) {
    if (detectedListFields.includes(k)) continue;
    const rVal = remote[k];
    const lVal = local[k];
    if (isPlainObject(rVal) && isPlainObject(lVal)) {
      base[k] = { ...rVal, ...lVal };
    }
  }
  return base;
}

// Hydration triggers autosaves for many domains at once. Keep that burst from
// exhausting the shared Hostinger MySQL connection pool.
const MAX_CONCURRENT_REQUESTS = 4;
let activeRequests = 0;
const pendingRequests: Array<() => void> = [];

export async function restFetch<T>(path: string, init?: RequestInit): Promise<T> {
  await new Promise<void>((resolve) => {
    if (activeRequests < MAX_CONCURRENT_REQUESTS) {
      activeRequests++;
      resolve();
    } else {
      pendingRequests.push(resolve);
    }
  });
  try {
    return await restFetchNow<T>(path, init);
  } finally {
    const next = pendingRequests.shift();
    if (next) next();
    else activeRequests--;
  }
}

async function restFetchNow<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getGrooflowToken();
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Groomers-Client', 'grooflow');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('X-Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${getGrooflowApiBase()}${path}`, {
    ...init,
    headers,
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
  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/auth/')) {
      setGrooflowToken('');
      notify(null);
    }
    const err =
      typeof json.error === 'string' && json.error.length < 180
        ? json.error
        : `HTTP ${res.status}`;
    const error = new Error(err) as Error & { status: number; errors?: Record<string, string> };
    error.status = res.status;
    error.errors = json.errors as Record<string, string> | undefined;
    throw error;
  }
  return json as T;
}

class RestAuthRepository implements IAuthRepository {
  async getSession(): Promise<AuthUser | null> {
    if (!getGrooflowToken()) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const data = await restFetch<{ user?: AuthUser }>('/auth/me');
        return toAuthUser(data.user);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const retryable = /HTTP 5\d\d|504|timeout|Time-out/i.test(msg);
        if (retryable && attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        return null;
      }
    }
    return null;
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const data = await restFetch<{ token?: string; user?: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: email, username: email, email, password }),
    });
    if (!data.token) throw new Error('No se recibió token de sesión');
    setGrooflowToken(data.token);
    const user = toAuthUser(data.user);
    if (!user) throw new Error('Login incompleto');
    notify(user);
    return user;
  }

  async signOut(): Promise<void> {
    const token = getGrooflowToken();
    setGrooflowToken('');
    // Cachés de Buk/RRHH, perfil y copia local del KV: no deben quedar para el siguiente usuario de la PC.
    clearSensitiveLocalData();
    notify(null);
    if (!token) return;
    try {
      await fetch(`${getGrooflowApiBase()}/auth/logout`, {
        method: 'POST',
        keepalive: true,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Groomers-Client': 'grooflow',
        },
      });
    } catch {
      /* ignore: el token ya se borró en local */
    }
  }

  async createUser(email: string, password: string, name: string): Promise<AuthUser> {
    const data = await restFetch<{ user?: AuthUser }>('/auth/create-user', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
    const user = toAuthUser(data.user);
    if (!user) throw new Error('No se pudo crear el usuario');
    return user;
  }

  async updateUserPassword(userId: string, newPassword: string): Promise<void> {
    await restFetch('/auth/password', {
      method: 'POST',
      body: JSON.stringify({ userId, password: newPassword }),
    });
  }

  async setUserAuthEnabled(userIdOrEmail: string, enabled: boolean): Promise<void> {
    await restFetch('/auth/enabled', {
      method: 'POST',
      body: JSON.stringify({ userId: userIdOrEmail, enabled }),
    });
  }

  async setOwnTheme(theme: 'dark' | 'light'): Promise<void> {
    try {
      await restFetch('/auth/theme', {
        method: 'POST',
        body: JSON.stringify({ theme }),
      });
    } catch {
      /* el tema ya quedó en localStorage y en grooflow_perfiles.extra_json */
    }
  }

  onAuthStateChange(callback: AuthListener): () => void {
    listeners.add(callback);
    void this.getSession().then(callback);
    return () => {
      listeners.delete(callback);
    };
  }
}

export const resourceRevisions = new Map<string, string>();

class RestKVRepository implements IKVRepository {
  async getMany(keys: string[]): Promise<Record<string, unknown>> {
    // Pedir solo las claves necesarias: el resto (RRHH, Turnos, snapshots de asistencia…) lo
    // carga cada módulo al abrirse, en vez de viajar en cada arranque.
    const query = keys.length > 0 ? `?keys=${encodeURIComponent(keys.join(','))}` : '';
    const data = await restFetch<{ values?: Record<string, unknown>; revisions?: Record<string, string> }>(`/bootstrap${query}`);
    for (const [key, revision] of Object.entries(data.revisions ?? {})) resourceRevisions.set(key, revision);
    const values = data.values && typeof data.values === 'object' ? data.values : {};
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(values, key)) {
        out[key] = values[key];
      }
    }
    return out;
  }

  async getWithStatus<T = unknown>(
    key: string,
    options?: { updateRevision?: boolean }
  ): Promise<{ ok: boolean; value: T | null; revision?: string }> {
    try {
      const data = await restFetch<{ value?: T | null; revision?: string }>(`/kv/${encodeURIComponent(key)}`);
      if (data.revision && options?.updateRevision !== false) {
        resourceRevisions.set(key, data.revision);
      }
      return {
        ok: true,
        value: (data.value ?? null) as T | null,
        revision: typeof data.revision === 'string' ? data.revision : undefined,
      };
    } catch {
      return { ok: false, value: null };
    }
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const { value } = await this.getWithStatus<T>(key);
    return value;
  }

  async set(key: string, value: unknown): Promise<void> {
    const maxAttempts = 3;
    let lastError: unknown;
    let payload = value;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const data = await restFetch<{ revision: string }>(`/kv/${encodeURIComponent(key)}`, {
          method: 'PUT',
          body: JSON.stringify({
            value: payload,
            // Si no hay revisión local, el servidor responde 409; abajo se refresca y reintenta.
            revision: resourceRevisions.get(key) ?? null,
          }),
        });
        resourceRevisions.set(key, data.revision);
        return;
      } catch (error) {
        lastError = error;
        const status = (error as { status?: number } | null)?.status;
        const msg = error instanceof Error ? error.message : String(error);
        const isConflict =
          status === 409 || /cambiaron|conflict|recarga antes de guardar/i.test(msg);
        if (!isConflict || attempt === maxAttempts) {
          throw error;
        }
        // 409: alinear revisión. Si el servidor ya tiene el mismo payload, listo.
        // Si no, reintentar PUT con revisión fresca (y unión por id en listas para no
        // perder altas concurrentes de otros usuarios en el mismo scope).
        try {
          const fresh = await restFetch<{ value?: unknown; revision?: string }>(
            `/kv/${encodeURIComponent(key)}`
          );
          if (typeof fresh.revision === 'string' && fresh.revision !== '') {
            resourceRevisions.set(key, fresh.revision);
          }
          if (
            Object.prototype.hasOwnProperty.call(fresh, 'value') &&
            JSON.stringify(fresh.value) === JSON.stringify(payload)
          ) {
            return;
          }
          if (Array.isArray(fresh.value) && Array.isArray(payload)) {
            payload = mergeKvListPreferLocal(fresh.value, payload);
          } else if (isPlainObject(fresh.value) && isPlainObject(payload)) {
            payload = mergeKvObjectOnConflict(key, fresh.value, payload);
          }
        } catch {
          /* reintentar con la revisión actualizada si el GET falló a medias */
        }
        // Continuar el loop: reintenta PUT con revisión actualizada.
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async setStrict(key: string, value: unknown): Promise<void> {
    const data = await restFetch<{ revision: string }>(`/kv/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value, revision: resourceRevisions.get(key) ?? null }),
    });
    resourceRevisions.set(key, data.revision);
  }

  async delete(key: string): Promise<void> {
    await restFetch(`/kv/${encodeURIComponent(key)}`, { method: 'DELETE', body: JSON.stringify({ revision: resourceRevisions.get(key) }) });
  }
}

class RestCollectionRepository<T extends { id: string }> implements ICollectionRepository<T> {
  constructor(private readonly name: string) {}

  async getAll(): Promise<T[]> {
    const data = await restFetch<{ items?: T[]; revision?: string }>(`/collections/${this.name}`);
    if (data.revision) resourceRevisions.set(`data:${this.name}`, data.revision);
    return Array.isArray(data.items) ? data.items : [];
  }

  async getById(id: string): Promise<T | null> {
    try {
      const data = await restFetch<{ item?: T }>(`/collections/${this.name}/${encodeURIComponent(id)}`);
      return data.item ?? null;
    } catch {
      return null;
    }
  }

  async create(record: T): Promise<T> {
    const data = await restFetch<{ item?: T }>(`/collections/${this.name}`, {
      method: 'POST',
      headers: { 'If-Match': resourceRevisions.get(`data:${this.name}`) ?? '' },
      body: JSON.stringify(record),
    });
    return data.item ?? record;
  }

  async update(id: string, partial: Partial<T>): Promise<T> {
    const data = await restFetch<{ item?: T }>(`/collections/${this.name}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'If-Match': resourceRevisions.get(`data:${this.name}`) ?? '' },
      body: JSON.stringify(partial),
    });
    if (!data.item) throw new Error(`No se pudo actualizar ${id}`);
    return data.item;
  }

  async delete(id: string): Promise<void> {
    await restFetch(`/collections/${this.name}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async upsertMany(records: T[]): Promise<void> {
    await restFetch(`/collections/${this.name}/upsert`, {
      method: 'POST',
      headers: { 'If-Match': resourceRevisions.get(`data:${this.name}`) ?? '' },
      body: JSON.stringify({ records }),
    });
  }
}

export const restRepository: IDataRepository = {
  auth: new RestAuthRepository(),
  kv: new RestKVRepository(),
  transactions: new RestCollectionRepository('transactions'),
  providers: new RestCollectionRepository('providers'),
  requests: new RestCollectionRepository('requests'),
  invoices: new RestCollectionRepository('invoices'),
  pettyCash: new RestCollectionRepository('pettyCash'),
  users: new RestCollectionRepository('users'),
  roles: new RestCollectionRepository('roles'),
  requisitions: new RestCollectionRepository('requisitions'),
};

export type RestAuditRow = {
  id: number;
  actor_user_id: string | null;
  actor_email?: string | null;
  actor_name?: string | null;
  action: string;
  target_user_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export async function restWriteAudit(
  action: string,
  metadata: Record<string, unknown>,
  targetUserId?: string | null
): Promise<void> {
  await restFetch('/audit', {
    method: 'POST',
    body: JSON.stringify({ action, metadata, targetUserId: targetUserId ?? null }),
  });
}

export async function restLoadAudit(limit = 80): Promise<RestAuditRow[]> {
  const data = await restFetch<{ rows?: RestAuditRow[] }>(
    `/audit?limit=${encodeURIComponent(String(limit))}`
  );
  return Array.isArray(data.rows) ? data.rows : [];
}

/**
 * Obtiene en una sola petición HTTP los hashes de revisión actuales para las claves KV dadas.
 * Usado por el polling multiusuario para descargar únicamente los recursos que cambiaron.
 */
export async function fetchRestKvRevisions(
  keys?: readonly string[]
): Promise<Record<string, string>> {
  const qs =
    keys && keys.length > 0
      ? `?keys=${encodeURIComponent(keys.join(','))}`
      : '';
  const data = await restFetch<{ revisions?: Record<string, string> }>(`/kv/revisions${qs}`);
  return data.revisions && typeof data.revisions === 'object' ? data.revisions : {};
}

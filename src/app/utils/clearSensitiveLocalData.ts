/**
 * Limpieza de datos personales (PII) guardados en el navegador al cerrar sesión.
 *
 * Evita que otro usuario en la misma PC vea datos residuales de colaboradores,
 * marcaciones de Buk, sueldos o el perfil del usuario anterior.
 *
 * Se borran solo claves conocidas con datos de negocio; las preferencias de UI
 * sin datos personales (tema, favoritos de menú, correo recordado, preferencias
 * de impresión) se conservan. La cola de reintentos SQL tampoco se toca: son
 * escrituras pendientes y borrarla perdería datos que aún no llegaron al servidor.
 */

/** Prefijos de claves con datos personales o de negocio. */
const SENSITIVE_PREFIXES = [
  'gooflow:buk-asistencia:', // caché de marcaciones Buk (RRHH)
  'gooflow:asistencia-snapshots:', // snapshots de asistencia
  'gooflow:asistencia-operational:', // contexto operativo de asistencia
  'grooflow_last_user', // perfil del último usuario (nombre, correo, sedes, rol)
  'grooflow_user_profile_extras_', // datos de perfil adicionales por usuario
];

/**
 * Copia local del KV (`grooflow_<clave>` con clave tipo `data:users`,
 * `settings:rrhh`…): el respaldo offline de api.saveKey guarda ahí datos completos.
 */
function isLocalKvMirrorKey(key: string): boolean {
  return key.startsWith('grooflow_') && key.slice('grooflow_'.length).includes(':');
}

export function isSensitiveStorageKey(key: string): boolean {
  return SENSITIVE_PREFIXES.some((prefix) => key.startsWith(prefix)) || isLocalKvMirrorKey(key);
}

function clearStorage(storage: Storage | undefined): number {
  if (!storage) return 0;
  const toRemove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && isSensitiveStorageKey(key)) toRemove.push(key);
  }
  for (const key of toRemove) {
    try {
      storage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  return toRemove.length;
}

/** Borra cachés con PII de localStorage y sessionStorage. Devuelve cuántas claves eliminó. */
export function clearSensitiveLocalData(): number {
  let removed = 0;
  try {
    removed += clearStorage(typeof localStorage !== 'undefined' ? localStorage : undefined);
  } catch {
    /* storage bloqueado (modo privado, políticas) */
  }
  try {
    removed += clearStorage(typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  } catch {
    /* ignore */
  }
  return removed;
}

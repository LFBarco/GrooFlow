/**
 * Registro global de guardados de módulos (Turnos, RRHH, Marketing, Accidentes…)
 * que todavía no se confirmaron en el servidor.
 *
 * useUnsavedWorkGuard lo consulta para avisar antes de cerrar o recargar (F5)
 * la pestaña: sin esto, un cambio en espera de guardado o con error se perdía en silencio.
 */

type ModuleSaveState = 'pending' | 'failed';

const unresolved = new Map<string, ModuleSaveState>();

/** Hay un cambio local en cola o guardándose. */
export function markModuleSavePending(key: string): void {
  unresolved.set(key, 'pending');
}

/** El último intento falló: el cambio solo existe en esta pestaña. */
export function markModuleSaveFailed(key: string): void {
  unresolved.set(key, 'failed');
}

/** El servidor confirmó el guardado (o ya no hay nada que guardar). */
export function clearModuleSave(key: string): void {
  unresolved.delete(key);
}

export function getUnresolvedModuleSaveCount(): number {
  return unresolved.size;
}

export function getUnresolvedModuleSaves(): Array<{ key: string; state: ModuleSaveState }> {
  return Array.from(unresolved, ([key, state]) => ({ key, state }));
}

export function resetModuleSavesForTests(): void {
  unresolved.clear();
}

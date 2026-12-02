import { beforeEach, describe, expect, it } from 'vitest';

import { moduleSaveRetryDelayMs } from '../hooks/useDebouncedKvSave';
import {
  clearModuleSave,
  getUnresolvedModuleSaveCount,
  getUnresolvedModuleSaves,
  markModuleSaveFailed,
  markModuleSavePending,
  resetModuleSavesForTests,
} from './moduleSaveRegistry';

describe('moduleSaveRegistry', () => {
  beforeEach(() => resetModuleSavesForTests());

  it('cuenta cambios sin confirmar hasta que el servidor los guarda', () => {
    markModuleSavePending('settings:turnos');
    markModuleSavePending('settings:rrhh');
    expect(getUnresolvedModuleSaveCount()).toBe(2);

    markModuleSaveFailed('settings:turnos');
    expect(getUnresolvedModuleSaves()).toContainEqual({ key: 'settings:turnos', state: 'failed' });
    expect(getUnresolvedModuleSaveCount()).toBe(2);

    clearModuleSave('settings:turnos');
    clearModuleSave('settings:rrhh');
    expect(getUnresolvedModuleSaveCount()).toBe(0);
  });
});

describe('moduleSaveRetryDelayMs', () => {
  it('espera cada vez más tras fallos, con tope de 60 s', () => {
    expect(moduleSaveRetryDelayMs(1)).toBe(5_000);
    expect(moduleSaveRetryDelayMs(2)).toBe(10_000);
    expect(moduleSaveRetryDelayMs(3)).toBe(20_000);
    expect(moduleSaveRetryDelayMs(10)).toBe(60_000);
  });
});

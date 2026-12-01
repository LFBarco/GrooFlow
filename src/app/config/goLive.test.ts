import { describe, expect, it } from 'vitest';

import { goLiveAlertSources, goLiveIncludesTreasury, isGoLiveExcludedModule } from './goLive';
import { roleHasModuleAccess } from '../utils/rolePermissions';

describe('goLive', () => {
  it('excluye módulos fuera del go-live inicial', () => {
    expect(isGoLiveExcludedModule('Honorarios')).toBe(true);
    expect(isGoLiveExcludedModule('Tesorería')).toBe(false);
    expect(isGoLiveExcludedModule('Transacciones')).toBe(false);
  });

  it('bloquea acceso RBAC a módulos excluidos aunque Finanzas sea true', () => {
    expect(
      roleHasModuleAccess(
        { Finanzas: true, Honorarios: true },
        'Honorarios'
      )
    ).toBe(false);
    expect(roleHasModuleAccess({ Finanzas: true, Tesorería: true }, 'Tesorería')).toBe(true);
    expect(roleHasModuleAccess({ Finanzas: true }, 'Transacciones')).toBe(true);
  });

  it('desactiva alertas de módulos excluidos', () => {
    const sources = goLiveAlertSources();
    expect(sources.invoices).toBe(true);
    /** Compras ya está en go-live; las alertas de solicitudes deben activarse. */
    expect(sources.purchaseRequests).toBe(true);
  });

  it('incluye capa de tesorería en flujo de caja', () => {
    expect(goLiveIncludesTreasury()).toBe(true);
  });
});

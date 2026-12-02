import { describe, expect, it } from 'vitest';

import { areaReplacement, categoryReplacement, renameTaxonomyValue } from './providerTaxonomy';

describe('providerTaxonomy', () => {
  const providers = [
    { id: '1', category: 'Insumos', area: 'Clínica' },
    { id: '2', category: 'Servicios', area: 'Grooming' },
  ];

  it('renombra solo las filas con el valor anterior', () => {
    const next = renameTaxonomyValue(providers, 'category', 'Insumos', 'Materiales');
    expect(next.map((p) => p.category)).toEqual(['Materiales', 'Servicios']);
    expect(next[1]).toBe(providers[1]);
  });

  it('devuelve la misma lista si nada cambia (evita re-render)', () => {
    expect(renameTaxonomyValue(providers, 'area', 'Inexistente', 'X')).toBe(providers);
  });

  it('al eliminar un área sin reemplazo la deja vacía', () => {
    const next = renameTaxonomyValue(providers, 'area', 'Clínica', areaReplacement('', []));
    expect(next[0].area).toBeUndefined();
  });

  it('reemplazos por defecto como antes', () => {
    expect(categoryReplacement('  ', [])).toBe('Otros');
    expect(categoryReplacement('', ['Insumos'])).toBe('Insumos');
    expect(areaReplacement(' Lab ', ['Clínica'])).toBe('Lab');
  });
});

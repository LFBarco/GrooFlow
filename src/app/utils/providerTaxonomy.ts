/**
 * Renombrado / eliminación de categorías y áreas comerciales de proveedores.
 * Se aplica igual a proveedores y a movimientos de caja chica (lógica pura, testeable).
 */
export type TaxonomyField = 'category' | 'area';

/** Reemplaza `from` por `to` en el campo indicado; devuelve la misma lista si no hay cambios. */
export function renameTaxonomyValue<T extends Partial<Record<TaxonomyField, string>>>(
  list: T[],
  field: TaxonomyField,
  from: string,
  to: string | undefined
): T[] {
  let changed = false;
  const next = list.map((item) => {
    if (item[field] !== from) return item;
    changed = true;
    return { ...item, [field]: to } as T;
  });
  return changed ? next : list;
}

/** Valor que reemplaza a una categoría eliminada (o «Otros» si no quedan categorías). */
export function categoryReplacement(replacement: string, categories: string[]): string {
  return replacement.trim() || categories[0] || 'Otros';
}

/** Valor que reemplaza a un área eliminada (undefined = sin área). */
export function areaReplacement(replacement: string, areas: string[]): string | undefined {
  return replacement.trim() || areas[0] || undefined;
}

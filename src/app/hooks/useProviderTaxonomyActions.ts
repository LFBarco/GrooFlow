import { useCallback, type Dispatch, type SetStateAction } from 'react';

import {
  areaReplacement,
  categoryReplacement,
  renameTaxonomyValue,
  type TaxonomyField,
} from '../utils/providerTaxonomy';

type WithTaxonomy = { category?: string; area?: string };

/**
 * Acciones de Configuración → categorías/áreas de proveedores: propagan el cambio a
 * proveedores y a caja chica. Extraído de App.tsx (plan de cierre, punto 9).
 */
export function useProviderTaxonomyActions<P extends WithTaxonomy, C extends WithTaxonomy>(input: {
  setProviders: Dispatch<SetStateAction<P[]>>;
  setPettyCashTransactions: Dispatch<SetStateAction<C[]>>;
  commercialCategories: string[];
  commercialAreas: string[];
}) {
  const { setProviders, setPettyCashTransactions, commercialCategories, commercialAreas } = input;

  const apply = useCallback(
    (field: TaxonomyField, from: string, to: string | undefined) => {
      setProviders((prev) => renameTaxonomyValue(prev, field, from, to));
      setPettyCashTransactions((prev) => renameTaxonomyValue(prev, field, from, to));
    },
    [setProviders, setPettyCashTransactions]
  );

  const applyProviderCategoryRename = useCallback(
    (from: string, to: string) => {
      const t = to.trim();
      if (!t || from === t) return;
      apply('category', from, t);
    },
    [apply]
  );

  const applyProviderAreaRename = useCallback(
    (from: string, to: string) => {
      const t = to.trim();
      if (!t || from === t) return;
      apply('area', from, t);
    },
    [apply]
  );

  const applyProviderCategoryRemoved = useCallback(
    (removed: string, replacement: string) => {
      apply('category', removed, categoryReplacement(replacement, commercialCategories));
    },
    [apply, commercialCategories]
  );

  const applyProviderAreaRemoved = useCallback(
    (removed: string, replacement: string) => {
      apply('area', removed, areaReplacement(replacement, commercialAreas));
    },
    [apply, commercialAreas]
  );

  return {
    applyProviderCategoryRename,
    applyProviderAreaRename,
    applyProviderCategoryRemoved,
    applyProviderAreaRemoved,
  };
}

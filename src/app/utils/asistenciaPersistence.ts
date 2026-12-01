import type { SystemSettings } from '../types';
import type {
  AsistenciaSettings,
  AsistenciaSedeProfile,
  AsistenciaStaffMember,
  BukAsistenciaIntegrationSettings,
} from '../types/asistencia';
import {
  mergeAsistenciaSettings,
  mergeAsistenciaStaffLists,
} from './asistenciaData';
import { isBukAsistenciaTokenRedacted, normalizeBukToken } from './bukAsistenciaApi';

/** Clave KV/SQL dedicada — no depende de `settings:system` (evita pérdida al recargar). */
export const ASISTENCIA_SETTINGS_KV_KEY = 'settings:asistencia';

function mergeByKey<T>(a: T[] | undefined, b: T[] | undefined, keyOf: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of a ?? []) map.set(keyOf(item), item);
  for (const item of b ?? []) map.set(keyOf(item), item);
  return [...map.values()];
}

/** Riqueza del perfil de sede (organigrama). Evita que un blob delgado pise el esquema guardado. */
export function sedeProfileOrgRichness(p?: AsistenciaSedeProfile | null): number {
  if (!p) return 0;
  return (
    (p.customOrgColumns?.length ?? 0) +
    (p.subOrgColumns?.length ?? 0) +
    (p.areaOrder?.length ?? 0) +
    Object.keys(p.cargoByColumn ?? {}).length +
    Object.keys(p.orgNodeStyles ?? {}).length +
    Object.keys(p.areaLabels ?? {}).length +
    (p.rootChildrenLayout ? 1 : 0) +
    (p.hideBuiltinColumns ? 1 : 0)
  );
}

/** Fusiona perfiles por sede sin perder columnas/cargos del organigrama. */
export function mergeSedeProfilesPreferRicher(
  a?: AsistenciaSedeProfile[] | null,
  b?: AsistenciaSedeProfile[] | null
): AsistenciaSedeProfile[] {
  const map = new Map<string, AsistenciaSedeProfile>();
  for (const item of a ?? []) {
    if (item?.sedeName) map.set(item.sedeName, item);
  }
  for (const item of b ?? []) {
    if (!item?.sedeName) continue;
    const prev = map.get(item.sedeName);
    if (!prev) {
      map.set(item.sedeName, item);
      continue;
    }
    const prevRich = sedeProfileOrgRichness(prev);
    const nextRich = sedeProfileOrgRichness(item);
    // Preferir el más rico en estructura; el otro aporta campos sueltos (recinto, horarios).
    if (nextRich > prevRich) {
      map.set(item.sedeName, {
        ...prev,
        ...item,
        customOrgColumns: item.customOrgColumns ?? prev.customOrgColumns,
        subOrgColumns: item.subOrgColumns ?? prev.subOrgColumns,
        areaOrder: item.areaOrder?.length ? item.areaOrder : prev.areaOrder,
        areaLabels: { ...(prev.areaLabels ?? {}), ...(item.areaLabels ?? {}) },
        cargoByColumn:
          item.cargoByColumn && Object.keys(item.cargoByColumn).length > 0
            ? item.cargoByColumn
            : prev.cargoByColumn,
        orgNodeStyles: { ...(prev.orgNodeStyles ?? {}), ...(item.orgNodeStyles ?? {}) },
      });
    } else {
      map.set(item.sedeName, {
        ...item,
        ...prev,
        bukRecintoCode: item.bukRecintoCode || prev.bukRecintoCode,
        scheduleStart: item.scheduleStart ?? prev.scheduleStart,
        scheduleEnd: item.scheduleEnd ?? prev.scheduleEnd,
        scheduleNightStart: item.scheduleNightStart ?? prev.scheduleNightStart,
        scheduleNightEnd: item.scheduleNightEnd ?? prev.scheduleNightEnd,
        scheduleToleranceMinutes:
          item.scheduleToleranceMinutes ?? prev.scheduleToleranceMinutes,
        customOrgColumns: prev.customOrgColumns ?? item.customOrgColumns,
        subOrgColumns: prev.subOrgColumns ?? item.subOrgColumns,
        areaOrder: prev.areaOrder?.length ? prev.areaOrder : item.areaOrder,
        areaLabels: { ...(item.areaLabels ?? {}), ...(prev.areaLabels ?? {}) },
        cargoByColumn:
          prev.cargoByColumn && Object.keys(prev.cargoByColumn).length > 0
            ? prev.cargoByColumn
            : item.cargoByColumn,
        orgNodeStyles: { ...(item.orgNodeStyles ?? {}), ...(prev.orgNodeStyles ?? {}) },
        hideEmptyAreas: prev.hideEmptyAreas ?? item.hideEmptyAreas,
        rootChildrenLayout: prev.rootChildrenLayout ?? item.rootChildrenLayout,
        rootChildrenPerRow: prev.rootChildrenPerRow ?? item.rootChildrenPerRow,
        hideBuiltinColumns: prev.hideBuiltinColumns ?? item.hideBuiltinColumns,
      });
    }
  }
  return [...map.values()];
}

/** Nunca pisar un token real con vacío / ********. */
export function mergeBukPreferRealToken(
  a?: BukAsistenciaIntegrationSettings | null,
  b?: BukAsistenciaIntegrationSettings | null
): BukAsistenciaIntegrationSettings {
  const merged: BukAsistenciaIntegrationSettings = { ...(a ?? {}), ...(b ?? {}) };
  const aTok = normalizeBukToken(a?.apiToken ?? '');
  const bTok = normalizeBukToken(b?.apiToken ?? '');
  if (!isBukAsistenciaTokenRedacted(bTok)) {
    merged.apiToken = bTok;
  } else if (!isBukAsistenciaTokenRedacted(aTok)) {
    merged.apiToken = aTok;
  } else {
    // Ambos vacíos/redactados: no dejar basura de máscara en el blob persistido.
    delete merged.apiToken;
  }
  if (
    Array.isArray(b?.catalogEndpoints) &&
    b!.catalogEndpoints!.length > 0
  ) {
    merged.catalogEndpoints = b!.catalogEndpoints;
  } else if (Array.isArray(a?.catalogEndpoints) && a!.catalogEndpoints!.length > 0) {
    merged.catalogEndpoints = a!.catalogEndpoints;
  }
  return merged;
}

export function asistenciaSettingsHasContent(
  partial?: Partial<AsistenciaSettings> | null
): boolean {
  if (!partial || typeof partial !== 'object') return false;
  return (
    (partial.staff?.length ?? 0) > 0 ||
    (partial.sedeProfiles?.length ?? 0) > 0 ||
    (partial.sedeMappings?.length ?? 0) > 0 ||
    (partial.costCenterSedeMappings?.length ?? 0) > 0 ||
    (partial.dispositivoSedeMappings?.length ?? 0) > 0 ||
    (partial.requirements?.length ?? 0) > 0 ||
    partial.buk?.enabled === true ||
    !!(partial.buk?.apiToken?.trim())
  );
}

/** Fusiona asistencia dedicada (SQL/KV) con legacy embebida en settings:system. */
export function resolveAsistenciaSettings(
  dedicated: Partial<AsistenciaSettings> | null | undefined,
  legacy: Partial<AsistenciaSettings> | null | undefined
): AsistenciaSettings {
  const fromDedicated = mergeAsistenciaSettings(dedicated);
  const fromLegacy = mergeAsistenciaSettings(legacy);

  const staff = mergeAsistenciaStaffLists(
    fromLegacy.staff,
    fromDedicated.staff
  ) as AsistenciaStaffMember[];

  const sedeProfiles = mergeSedeProfilesPreferRicher(
    fromLegacy.sedeProfiles,
    fromDedicated.sedeProfiles
  );
  const sedeMappings = mergeByKey(fromLegacy.sedeMappings, fromDedicated.sedeMappings, (m) => m.sedeName);
  const costCenterSedeMappings = mergeByKey(
    fromLegacy.costCenterSedeMappings,
    fromDedicated.costCenterSedeMappings,
    (m) => m.costCenterCode
  );
  const dispositivoSedeMappings = mergeByKey(
    fromLegacy.dispositivoSedeMappings,
    fromDedicated.dispositivoSedeMappings,
    (m) => String(m.dispositivoId ?? '').trim().toUpperCase()
  );
  const requirements = mergeByKey(fromLegacy.requirements, fromDedicated.requirements, (r) => r.id);

  return mergeAsistenciaSettings({
    ...fromLegacy,
    ...fromDedicated,
    staff,
    sedeProfiles,
    sedeMappings,
    costCenterSedeMappings,
    dispositivoSedeMappings,
    requirements,
    buk: mergeBukPreferRealToken(fromLegacy.buk, fromDedicated.buk),
  });
}

export function mergeAsistenciaIntoSystemSettings(
  settings: SystemSettings,
  asistencia: AsistenciaSettings
): SystemSettings {
  return { ...settings, asistencia };
}

/** Asistencia vive en `settings:asistencia`; no duplicar en `settings:system`. */
export function stripAsistenciaForSystemKv(settings: SystemSettings): SystemSettings {
  const { asistencia: _omit, ...rest } = settings;
  return rest as SystemSettings;
}

/** Aplica un parche de asistencia sobre el estado actual (nunca borra listas con arrays vacíos del patch). */
export function patchAsistenciaSettings(
  current: AsistenciaSettings | undefined,
  patch: Partial<AsistenciaSettings>
): AsistenciaSettings {
  const base = mergeAsistenciaSettings(current);
  const next = mergeAsistenciaSettings(patch);
  return mergeAsistenciaSettings({
    ...base,
    ...next,
    buk: mergeBukPreferRealToken(base.buk, next.buk),
    staff:
      Array.isArray(patch.staff) && patch.staff.length > 0 ? next.staff : base.staff,
    sedeProfiles:
      Array.isArray(patch.sedeProfiles) && patch.sedeProfiles.length > 0
        ? mergeSedeProfilesPreferRicher(base.sedeProfiles, next.sedeProfiles)
        : base.sedeProfiles,
    sedeMappings:
      Array.isArray(patch.sedeMappings) && patch.sedeMappings.length > 0
        ? next.sedeMappings
        : base.sedeMappings,
    costCenterSedeMappings: Array.isArray(patch.costCenterSedeMappings)
      ? next.costCenterSedeMappings
      : base.costCenterSedeMappings,
    dispositivoSedeMappings:
      Array.isArray(patch.dispositivoSedeMappings) && patch.dispositivoSedeMappings.length > 0
        ? next.dispositivoSedeMappings
        : base.dispositivoSedeMappings,
    requirements:
      Array.isArray(patch.requirements) && patch.requirements.length > 0
        ? next.requirements
        : base.requirements,
  });
}

export function patchSystemSettingsAsistencia(
  current: SystemSettings,
  asistenciaPatch: Partial<AsistenciaSettings>
): SystemSettings {
  return {
    ...current,
    asistencia: patchAsistenciaSettings(current.asistencia, asistenciaPatch),
  };
}

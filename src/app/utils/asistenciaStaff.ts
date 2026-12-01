import type {
  AsistenciaLiveConsolidatedSummary,
  AsistenciaLiveSedeSummary,
  AsistenciaLiveStatus,
  AsistenciaLiveSubAreaBlock,
  AsistenciaSettings,
  AsistenciaSedeProfile,
  AsistenciaShiftFilter,
  AsistenciaStaffLiveState,
  AsistenciaStaffMember,
  BukAsistenciaRecord,
} from '../types/asistencia';
import { resolveOrgColumns, resolveOrgSubColumns, resolveOrgColumnLabel, cargosForOrgColumn } from './asistenciaOrgColumns';
import { resolveOrgNodeStyle } from './asistenciaOrgChart';
import {
  isNightBukRecord,
  isSedeLeaderCargo,
  recordMatchesStaffShift,
  resolveStaffShiftForDate,
  scheduleLabelForShift,
  staffMatchesShiftFilter,
} from './asistenciaShift';
import {
  formatBukEntradaDisplay,
  formatBukRecintoLabel,
  formatBukSalidaDisplay,
  formatDayKey,
  hasBukEntradaMarcada,
  hasBukSalidaMarcada,
  hasBukSalidaMarcadaOnDate,
  isRecordOnDate,
  matchesBukRecintoConfig,
  mergeAsistenciaSettings,
  parseBukEntradaFormatMinutes,
  recordsOnDate,
  resolveBukEntryPunctuality,
} from './asistenciaData';
import { asistenciaRutMatchKey, asistenciaRutsMatch } from './asistenciaRut';
import {
  findBukRecordForStaffAnySede,
  indexBukRecordsForDate,
  resolveEffectiveSedeForLive,
  resolveSedeNameFromBukRecinto,
  staffSedeBase,
  type BukRecordsByRut,
  type LiveOrgMode,
} from './asistenciaSedeOperativa';
import {
  isStaffOutOfService,
  resolveStaffServiceStatus,
  serviceStatusLiveNote,
  serviceStatusToLiveStatus,
  shouldShowStaffOnOrgChart,
} from './asistenciaServiceStatus';
import { normalizeSedeKey } from './gestionSedes';

const DEFAULT_SCHEDULE = { start: '08:00', end: '18:00' };

const rutMatchKey = asistenciaRutMatchKey;
const rutsMatch = asistenciaRutsMatch;

function normalizePersonName(raw?: string | null): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function staffNameMatchesRecord(staff: AsistenciaStaffMember, r: BukAsistenciaRecord): boolean {
  const staffName = normalizePersonName(staff.fullName);
  if (staffName.length < 5) return false;
  const bukName = normalizePersonName(
    [r.nombre, r.apellido_paterno, r.apellido_materno].filter(Boolean).join(' ')
  );
  if (!bukName) return false;
  if (staffName === bukName) return true;
  // "iris quintero" ⊆ "iris maria quintero" o al revés
  if (bukName.includes(staffName) || staffName.includes(bukName)) return true;
  const staffParts = staffName.split(' ').filter((p) => p.length >= 3);
  const bukParts = new Set(bukName.split(' ').filter((p) => p.length >= 3));
  if (staffParts.length < 2) return false;
  const hits = staffParts.filter((p) => bukParts.has(p));
  return hits.length >= 2;
}

function entradaMinutes(record?: BukAsistenciaRecord): number | null {
  if (!record) return null;
  const fromFormat = parseBukEntradaFormatMinutes(record.entrada_format);
  if (fromFormat != null) return fromFormat;
  if (record.entrada) {
    const d = new Date(record.entrada);
    if (!Number.isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
  }
  return null;
}

function recordMatchesSede(
  r: BukAsistenciaRecord,
  sedeName: string,
  profile: AsistenciaSedeProfile | undefined,
  settings: AsistenciaSettings,
  sedeBase?: string | null
): boolean {
  const sedeKey = normalizeSedeKey(sedeName);
  if (!sedeKey) return false;

  const fromPunch = resolveSedeNameFromBukRecinto(r, settings, undefined, sedeBase);
  if (fromPunch && normalizeSedeKey(fromPunch) === sedeKey) return true;

  const code = (
    profile?.bukRecintoCode ??
    settings.sedeMappings?.find((m) => m.sedeName === sedeName)?.bukRecintoCode ??
    ''
  ).trim();
  if (code && matchesBukRecintoConfig(code, r)) return true;
  return false;
}

function recordMatchesStaff(r: BukAsistenciaRecord, staff: AsistenciaStaffMember): boolean {
  return rutsMatch(staff.rut, r.rut_trabajador);
}

function hasEntradaMarcada(r: BukAsistenciaRecord): boolean {
  return hasBukEntradaMarcada(r);
}

export function filterBukRecordsForSedeDate(
  records: BukAsistenciaRecord[],
  sedeName: string,
  settings: AsistenciaSettings,
  date: Date
): BukAsistenciaRecord[] {
  const merged = mergeAsistenciaSettings(settings);
  const profile = getSedeProfile(merged, sedeName);
  return recordsOnDate(records, date).filter((r) =>
    recordMatchesSede(r, sedeName, profile, merged)
  );
}

/** Explica por qué no hubo match Buk para un trabajador registrado. */
export function diagnoseStaffBukMatch(input: {
  staff: AsistenciaStaffMember;
  records: BukAsistenciaRecord[];
  sedeName: string;
  settings: AsistenciaSettings;
  date: Date;
}): string | undefined {
  const settings = mergeAsistenciaSettings(input.settings);
  const profile = getSedeProfile(settings, input.sedeName);
  const dateKey = formatDayKey(input.date);
  const onDate = recordsOnDate(input.records, input.date);
  const staffRut = rutMatchKey(input.staff.rut);

  if (onDate.length === 0) {
    return `Buk no tiene marcaciones para el ${dateKey}. Revisa la fecha del panel.`;
  }

  if (!staffRut) {
    return 'Configura el RUT del trabajador (debe coincidir con rut_trabajador en Buk).';
  }

  const byRutOnDate = onDate.filter((r) => rutsMatch(input.staff.rut, r.rut_trabajador));
  if (byRutOnDate.length === 0) {
    return `Buk no tiene marcación con RUT ${input.staff.rut?.trim()} el ${dateKey}.`;
  }

  const shiftMatches = byRutOnDate.filter((r) =>
    recordMatchesStaffShift(r, input.staff, input.date)
  );
  if (shiftMatches.length === 0) {
    const resolved = resolveStaffShiftForDate(input.staff, input.date);
    if (resolved === null) {
      return `El personal no tiene turno asignado este día (día libre en turno mixto).`;
    }
    const expected = resolved === 'night' ? 'noche' : 'día';
    const bukShifts = [
      ...new Set(
        byRutOnDate.map((r) => (isNightBukRecord(r) ? 'noche' : 'día'))
      ),
    ];
    return `Buk tiene marcación el ${dateKey}, pero en turno ${bukShifts.join('/')} y el personal está configurado como turno ${expected}. Ajusta el turno del personal o revisa turno_noche en Buk.`;
  }

  const atSede = shiftMatches.filter((r) =>
    recordMatchesSede(r, input.sedeName, profile, settings, staffSedeBase(input.staff, settings))
  );
  const bukCode = profile.bukRecintoCode?.trim();
  if (atSede.length === 0) {
    const recinto = formatBukRecintoLabel(byRutOnDate[0]!);
    const codeHint = bukCode
      ? ` Código configurado: «${bukCode}».`
      : ' Configura el código recinto Buk en Configuración sede.';
    return `RUT coincide en Buk pero en otro recinto: «${recinto}».${codeHint}`;
  }

  const record = atSede[0]!;
  if (!hasEntradaMarcada(record)) {
    const fmt = record.entrada_format?.trim() || '—';
    return `RUT coincide el ${dateKey} en «${input.sedeName}», pero sin hora de entrada válida (entrada_format: «${fmt}»).`;
  }

  return undefined;
}

function findBukRecordForStaff(
  staff: AsistenciaStaffMember,
  records: BukAsistenciaRecord[],
  sedeName: string,
  profile: AsistenciaSedeProfile | undefined,
  settings: AsistenciaSettings,
  date: Date
): BukAsistenciaRecord | undefined {
  const base = staffSedeBase(staff, settings);
  return records.find(
    (r) =>
      isRecordOnDate(r, date) &&
      recordMatchesSede(r, sedeName, profile, settings, base) &&
      recordMatchesStaff(r, staff) &&
      recordMatchesStaffShift(r, staff, date)
  );
}

function resolveLiveStatus(
  staff: AsistenciaStaffMember,
  record: BukAsistenciaRecord | undefined,
  date: Date,
  profile: AsistenciaSedeProfile
): Pick<AsistenciaStaffLiveState, 'status' | 'entradaFormat' | 'stillOnSite' | 'statusNote'> {
  const service = resolveStaffServiceStatus(staff.serviceStatus);
  if (isStaffOutOfService(service)) {
    return {
      status: serviceStatusToLiveStatus(service),
      stillOnSite: false,
      statusNote: serviceStatusLiveNote(service),
    };
  }

  if (!record || !hasEntradaMarcada(record)) {
    return { status: 'ausente', stillOnSite: false };
  }

  const entradaFormat =
    formatBukEntradaDisplay(record.entrada_format, record.entrada) ?? staff.expectedTime;

  // Salida puede caer al día siguiente (turno noche): usar hasBukSalidaMarcada, no solo same-day.
  if (hasBukSalidaMarcada(record) || hasBukSalidaMarcadaOnDate(record, date)) {
    const salidaDisplay =
      formatBukSalidaDisplay(record.salida_format, record.salida) ??
      record.salida_format?.trim();
    const punctuality = resolveBukEntryPunctuality(record, profile);
    const lateNote = punctuality === 'late' ? ' · llegó tarde' : '';
    return {
      status: 'presente',
      entradaFormat,
      stillOnSite: false,
      statusNote: salidaDisplay
        ? `Asistió · salida ${salidaDisplay}${lateNote}`
        : `Asistió · ya marcó salida${lateNote}`,
    };
  }

  if (resolveBukEntryPunctuality(record, profile) === 'late') {
    return {
      status: 'tarde',
      entradaFormat,
      stillOnSite: true,
      statusNote: 'En sede · llegó después de la tolerancia',
    };
  }

  return { status: 'trabajando', entradaFormat, stillOnSite: true };
}

function areaOrderForProfile(profile: AsistenciaSedeProfile): string[] {
  return resolveOrgColumns(profile).map((c) => c.id);
}

function areaLabelForProfile(profile: AsistenciaSedeProfile, columnId: string): string {
  return resolveOrgColumns(profile).find((c) => c.id === columnId)?.label ?? columnId;
}

export function getSedeProfile(
  settings: AsistenciaSettings,
  sedeName: string
): AsistenciaSedeProfile {
  const merged = mergeAsistenciaSettings(settings);
  const found = merged.sedeProfiles?.find((p) => p.sedeName === sedeName);
  const map = merged.sedeMappings?.find((m) => m.sedeName === sedeName);
  return {
    sedeName,
    scheduleStart: found?.scheduleStart ?? DEFAULT_SCHEDULE.start,
    scheduleEnd: found?.scheduleEnd ?? DEFAULT_SCHEDULE.end,
    scheduleNightStart: found?.scheduleNightStart,
    scheduleNightEnd: found?.scheduleNightEnd,
    scheduleToleranceMinutes: found?.scheduleToleranceMinutes,
    bukRecintoCode: found?.bukRecintoCode ?? map?.bukRecintoCode,
    areaLabels: found?.areaLabels,
    areaOrder: found?.areaOrder,
    customOrgColumns: found?.customOrgColumns,
    subOrgColumns: found?.subOrgColumns,
    cargoByColumn: found?.cargoByColumn,
    hideEmptyAreas: found?.hideEmptyAreas,
    hideBuiltinColumns: found?.hideBuiltinColumns,
    orgNodeStyles: found?.orgNodeStyles,
    rootChildrenLayout: found?.rootChildrenLayout,
    rootChildrenPerRow: found?.rootChildrenPerRow,
  };
}

export function staffForSede(
  settings: AsistenciaSettings,
  sedeName: string,
  shiftFilter: AsistenciaShiftFilter = 'all',
  date?: Date
): AsistenciaStaffMember[] {
  const merged = mergeAsistenciaSettings(settings);
  const sedeKey = normalizeSedeKey(sedeName);
  return (merged.staff ?? [])
    .filter((s) => {
      const base = staffSedeBase(s, merged);
      return normalizeSedeKey(base) === sedeKey && staffMatchesShiftFilter(s, shiftFilter, date);
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.fullName.localeCompare(b.fullName));
}

/**
 * Personal en el organigrama en vivo de esta sede.
 * @param orgMode `operativo` = donde marcó; `base` = sede Buk.pe.
 */
export function staffForSedeLive(
  settings: AsistenciaSettings,
  sedeName: string,
  records: BukAsistenciaRecord[],
  date: Date,
  shiftFilter: AsistenciaShiftFilter = 'all',
  visibleSedes?: string[],
  recordsByRut?: BukRecordsByRut,
  orgMode: LiveOrgMode = 'operativo'
): AsistenciaStaffMember[] {
  const merged = mergeAsistenciaSettings(settings);
  const sedeKey = normalizeSedeKey(sedeName);
  const byRut = recordsByRut ?? indexBukRecordsForDate(records, date);
  return (merged.staff ?? [])
    .filter((s) => staffMatchesShiftFilter(s, shiftFilter, date))
    .filter((s) => shouldShowStaffOnOrgChart(s.showOnOrgChart))
    .filter((s) => {
      const eff = resolveEffectiveSedeForLive(
        s,
        records,
        date,
        merged,
        visibleSedes,
        byRut,
        orgMode
      );
      return normalizeSedeKey(eff.effectiveSede) === sedeKey;
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.fullName.localeCompare(b.fullName));
}

export function defaultMatchHints(cargoLabel: string, area: string): {
  matchArea?: string;
  matchSpecialty?: string;
} {
  const c = cargoLabel.toLowerCase();
  if (c.includes('recep') || c.includes('counter')) {
    return { matchArea: 'COUNTER' };
  }
  if (c.includes('médico') || c.includes('medico')) {
    return { matchArea: 'MEDICOS VETERINARIOS', matchSpecialty: 'MEDICO' };
  }
  if (c.includes('asistente')) {
    return { matchArea: 'ASISTENTES VETERINARIOS' };
  }
  if (c.includes('peluqu')) return { matchArea: 'PELUQUEROS' };
  if (c.includes('bañ') || c.includes('banad')) return { matchArea: 'BANADORES' };
  if (c.includes('limpieza')) return { matchArea: 'LIMPIEZA' };
  if (c.includes('manten')) return { matchArea: 'SERVICIOS GENERALES' };
  if (area === 'medica') return { matchArea: 'MEDICOS VETERINARIOS' };
  if (area === 'peluqueria') return { matchArea: 'PELUQUEROS' };
  if (area === 'administracion') return { matchArea: 'COUNTER' };
  return {};
}

export function buildLiveSedeSummary(input: {
  sedeName: string;
  settings: AsistenciaSettings;
  records: BukAsistenciaRecord[];
  date: Date;
  shiftFilter?: AsistenciaShiftFilter;
  visibleSedes?: string[];
  recordsByRut?: BukRecordsByRut;
  orgMode?: LiveOrgMode;
}): AsistenciaLiveSedeSummary {
  const shiftFilter = input.shiftFilter ?? 'all';
  const orgMode = input.orgMode ?? 'operativo';
  const settings = mergeAsistenciaSettings(input.settings);
  const profile = getSedeProfile(settings, input.sedeName);
  const recordsByRut = input.recordsByRut ?? indexBukRecordsForDate(input.records, input.date);
  const staffList = staffForSedeLive(
    settings,
    input.sedeName,
    input.records,
    input.date,
    shiftFilter,
    input.visibleSedes,
    recordsByRut,
    orgMode
  );

  const liveStates: AsistenciaStaffLiveState[] = staffList.map((staff) => {
    const eff = resolveEffectiveSedeForLive(
      staff,
      input.records,
      input.date,
      settings,
      input.visibleSedes,
      recordsByRut,
      orgMode
    );
    const buk = eff.record ?? findBukRecordForStaffAnySede(staff, input.records, input.date, recordsByRut);
    const live = resolveLiveStatus(staff, buk, input.date, profile);
    let statusNote = live.statusNote;
    if (!isStaffOutOfService(staff.serviceStatus)) {
      if (orgMode === 'operativo' && eff.coveringFromBase && eff.sedeBase) {
        const coverNote = `Base: ${eff.sedeBase}${eff.bukRecintoHoy ? ` · ${eff.bukRecintoHoy}` : ''}`;
        statusNote = statusNote ? `${coverNote}. ${statusNote}` : coverNote;
      } else if (
        orgMode === 'base' &&
        eff.punchedAwayFromBase &&
        eff.sedeOperativaHoy
      ) {
        const hoyNote = `Hoy en ${eff.sedeOperativaHoy}${eff.bukRecintoHoy ? ` · ${eff.bukRecintoHoy}` : ''}`;
        statusNote = statusNote ? `${hoyNote}. ${statusNote}` : hoyNote;
      } else if (
        orgMode === 'operativo' &&
        !eff.coveringFromBase &&
        eff.punchedAwayFromBase &&
        eff.sedeOperativaHoy &&
        normalizeSedeKey(eff.sedeOperativaHoy) !== normalizeSedeKey(eff.sedeBase)
      ) {
        // Petmovil/Central: permanece en base pero marcó en otro lado.
        const hoyNote = `Marcó en ${eff.sedeOperativaHoy}`;
        statusNote = statusNote ? `${hoyNote}. ${statusNote}` : hoyNote;
      }
    }
    const matchHint =
      isStaffOutOfService(staff.serviceStatus)
        ? undefined
        : live.status === 'ausente' &&
            !statusNote &&
            input.records.length > 0 &&
            input.records.length <= 2500
          ? diagnoseStaffBukMatch({
              staff,
              records: input.records,
              sedeName: input.sedeName,
              settings: input.settings,
              date: input.date,
            })
          : undefined;
    return {
      staff,
      ...live,
      statusNote,
      matchHint,
      sedeBase: eff.sedeBase,
      sedeOperativaHoy: eff.sedeOperativaHoy,
      coveringFromBase: eff.coveringFromBase,
      bukRecintoHoy: eff.bukRecintoHoy,
    };
  });

  const onDate = [...recordsByRut.values()].flat();
  const bukRecintosOnDate = [
    ...new Set(onDate.map((r) => formatBukRecintoLabel(r)).filter(Boolean)),
  ];

  const managerState =
    liveStates.find((s) => s.staff.isManager) ??
    liveStates.find((s) => isSedeLeaderCargo(s.staff.cargoLabel)) ??
    null;

  const areas = areaOrderForProfile(profile)
    .map((columnId) => {
      const columnStaff = liveStates.filter((s) => s.staff.area === columnId);
      const buildSubTree = (parentId: string): AsistenciaLiveSubAreaBlock[] => {
        return resolveOrgSubColumns(profile, parentId).map((sub) => {
          const subStaff = liveStates.filter((s) => s.staff.area === sub.id);
          const children = buildSubTree(sub.id);
          const nestedStaff = children.flatMap((c) => [
            ...c.staff,
            ...(c.children?.flatMap(function flatten(n: AsistenciaLiveSubAreaBlock): AsistenciaStaffLiveState[] {
              return [...n.staff, ...(n.children?.flatMap(flatten) ?? [])];
            }) ?? []),
          ]);
          const all = [...subStaff, ...nestedStaff];
          const style = resolveOrgNodeStyle(profile, sub.id);
          const activeCount = all.filter(
            (s) => s.status === 'trabajando' || s.status === 'presente' || s.status === 'tarde'
          ).length;
          return {
            area: sub.id,
            label: resolveOrgColumnLabel(profile, sub.id),
            staff: subStaff,
            children: children.length > 0 ? children : undefined,
            activeCount,
            totalCount: all.length,
            color: style.color,
            childrenLayout: style.childrenLayout,
            childrenPerRow: style.childrenPerRow,
            cargoOrder: cargosForOrgColumn(profile, sub.id),
          };
        });
      };
      const subAreas = buildSubTree(columnId);
      const allInColumn = [
        ...columnStaff,
        ...subAreas.flatMap(function flatten(sa: AsistenciaLiveSubAreaBlock): AsistenciaStaffLiveState[] {
          return [
            ...sa.staff,
            ...(sa.children?.flatMap(flatten) ?? []),
          ];
        }),
      ];
      const activeCount = allInColumn.filter(
        (s) => s.status === 'trabajando' || s.status === 'presente' || s.status === 'tarde'
      ).length;
      const style = resolveOrgNodeStyle(profile, columnId);
      return {
        area: columnId,
        label: areaLabelForProfile(profile, columnId),
        staff: columnStaff,
        subAreas: subAreas.length > 0 ? subAreas : undefined,
        activeCount,
        totalCount: allInColumn.length,
        color: style.color,
        childrenLayout: style.childrenLayout,
        childrenPerRow: style.childrenPerRow,
        cargoOrder: cargosForOrgColumn(profile, columnId),
      };
    })
    // Raíces del organigrama siempre visibles. hideEmptyAreas solo poda subáreas vacías.
    .map((block) => {
      if (!profile.hideEmptyAreas) return block;
      const pruneSubs = (
        subs: AsistenciaLiveSubAreaBlock[] | undefined
      ): AsistenciaLiveSubAreaBlock[] | undefined => {
        if (!subs?.length) return undefined;
        const next = subs
          .map((s) => ({
            ...s,
            children: pruneSubs(s.children),
          }))
          .filter((s) => s.totalCount > 0 || (s.children?.length ?? 0) > 0);
        return next.length > 0 ? next : undefined;
      };
      return { ...block, subAreas: pruneSubs(block.subAreas) };
    });

  const workingCount = liveStates.filter((s) => s.status === 'trabajando').length;
  const absentCount = liveStates.filter(
    (s) => s.status === 'ausente' || s.status === 'vacaciones'
  ).length;
  const lateCount = liveStates.filter((s) => s.status === 'tarde').length;

  const criticalMissing = liveStates
    .filter(
      (s) =>
        s.staff.isCritical &&
        (s.status === 'ausente' || s.status === 'vacaciones') &&
        !isStaffOutOfService(s.staff.serviceStatus)
    )
    .map((s) => s.staff);

  const scheduleLabel = scheduleLabelForShift(shiftFilter, profile);

  return {
    sedeName: input.sedeName,
    scheduleLabel,
    workingCount,
    absentCount,
    lateCount,
    manager: managerState,
    areas,
    isOperational: criticalMissing.length === 0,
    criticalMissing,
    bukRecintosOnDate,
    recordsOnDateCount: onDate.length,
    rootChildrenLayout: profile.rootChildrenLayout ?? 'horizontal',
    rootChildrenPerRow: profile.rootChildrenPerRow ?? 3,
  };
}

export function isActiveStatus(status: AsistenciaLiveStatus): boolean {
  return status === 'trabajando' || status === 'presente' || status === 'tarde';
}

export function formatSedeDateLabel(date: Date): string {
  return formatDayKey(date);
}

export function buildLiveConsolidatedSummary(input: {
  sedeNames: string[];
  settings: AsistenciaSettings;
  records: BukAsistenciaRecord[];
  date: Date;
  shiftFilter?: AsistenciaShiftFilter;
  visibleSedes?: string[];
  orgMode?: LiveOrgMode;
}): AsistenciaLiveConsolidatedSummary {
  const recordsByRut = indexBukRecordsForDate(input.records, input.date);
  const sedes = input.sedeNames.map((sedeName) =>
    buildLiveSedeSummary({
      sedeName,
      settings: input.settings,
      records: input.records,
      date: input.date,
      shiftFilter: input.shiftFilter,
      visibleSedes: input.visibleSedes ?? input.sedeNames,
      recordsByRut,
      orgMode: input.orgMode ?? 'operativo',
    })
  );
  return {
    workingCount: sedes.reduce((n, s) => n + s.workingCount, 0),
    absentCount: sedes.reduce((n, s) => n + s.absentCount, 0),
    lateCount: sedes.reduce((n, s) => n + s.lateCount, 0),
    isFullyOperational: sedes.every((s) => s.isOperational),
    sedes,
  };
}

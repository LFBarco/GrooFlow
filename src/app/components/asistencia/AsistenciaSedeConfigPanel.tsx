import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CornerDownRight,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';

import type {
  AsistenciaChildrenPerRow,
  AsistenciaOrgChartColor,
  AsistenciaOrgNodeStyle,
  AsistenciaOrgSubColumn,
  AsistenciaSettings,
  AsistenciaStaffMember,
} from '../../types/asistencia';
import { ASISTENCIA_STAFF_AREA_LABELS, ASISTENCIA_WORK_SHIFT_LABELS } from '../../types/asistencia';
import { formatWeeklyShiftSummary } from '../../utils/asistenciaShift';
import { getSedeProfile, staffForSede } from '../../utils/asistenciaStaff';
import { mergeAsistenciaSettings } from '../../utils/asistenciaData';
import {
  diagnoseSedeStaff,
  normalizeStaffDocKey,
  syncBukRecintoCodeInSettings,
} from '../../utils/asistenciaStaffSync';
import {
  applyAddOrgColumn,
  applyAddOrgSubColumn,
  applyOrgColumnLabels,
  applyRemoveOrgColumn,
  applyRemoveOrgSubColumn,
  cargosForOrgColumn,
  cargoListToText,
  isBuiltinOrgColumnId,
  parseCargoListText,
  resolveOrgColumns,
  resolveOrgSubColumns,
} from '../../utils/asistenciaOrgColumns';
import { projectOrgTreeFromCollaborators } from '../../utils/asistenciaOrgFromCollaborators';
import { ORG_CHART_COLOR_OPTIONS, resolveOrgNodeStyle } from '../../utils/asistenciaOrgChart';
import {
  applyBukTurnosToAsistenciaStaff,
  fetchBukAsignacionTurnos,
} from '../../utils/asistenciaBukTurnos';
import { DEFAULT_BUK_ASISTENCIA_BASE_URL } from '../../utils/bukAsistenciaApi';
import { useHrCollaborators } from '../../hooks/useHrCollaborators';
import { toast } from 'sonner';
import { Textarea } from '../ui/textarea';
import { AsistenciaOrgConfigDialog } from './AsistenciaOrgConfigDialog';
import { AsistenciaStaffDialog } from './AsistenciaStaffDialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { appAlert, appConfirm } from '../ui/app-dialog';

const BUILTIN_BADGE: Record<string, string> = {
  administracion:
    'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:border-fuchsia-500/30',
  medica:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
  peluqueria:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/30',
};

const CUSTOM_BADGE =
  'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-500/30';

type Props = {
  sedeName: string;
  settings: AsistenciaSettings;
  sedeOptions?: string[];
  canConfigure: boolean;
  onSave: (
    updater: (prev: AsistenciaSettings) => AsistenciaSettings,
    successMessage?: string
  ) => Promise<boolean>;
};

export function AsistenciaSedeConfigPanel({ sedeName, settings, sedeOptions = [], canConfigure, onSave }: Props) {
  const { employees: hrCollaborators, loading: hrLoading } = useHrCollaborators();
  const profile = useMemo(() => getSedeProfile(settings, sedeName), [settings, sedeName]);
  const orgColumns = useMemo(() => resolveOrgColumns(profile), [profile]);
  const staff = useMemo(() => staffForSede(settings, sedeName), [settings, sedeName]);
  const diagnosis = useMemo(() => diagnoseSedeStaff(staff), [staff]);
  const [projectingOrg, setProjectingOrg] = useState(false);
  const [syncingTurnos, setSyncingTurnos] = useState(false);
  const [editSede, setEditSede] = useState(false);
  const [scheduleStart, setScheduleStart] = useState(profile.scheduleStart ?? '08:00');
  const [scheduleEnd, setScheduleEnd] = useState(profile.scheduleEnd ?? '19:00');
  const [scheduleNightStart, setScheduleNightStart] = useState(profile.scheduleNightStart ?? '19:00');
  const [scheduleNightEnd, setScheduleNightEnd] = useState(profile.scheduleNightEnd ?? '08:00');
  const [scheduleTolerance, setScheduleTolerance] = useState(
    String(profile.scheduleToleranceMinutes ?? 10)
  );
  const [bukCode, setBukCode] = useState(profile.bukRecintoCode ?? '');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<AsistenciaStaffMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [orgDialogOpen, setOrgDialogOpen] = useState(false);
  const [areaOrder, setAreaOrder] = useState<string[]>(() => orgColumns.map((c) => c.id));
  const [areaLabels, setAreaLabels] = useState<Record<string, string>>(() => {
    const labels: Record<string, string> = {};
    for (const col of orgColumns) {
      labels[col.id] = col.label;
    }
    return labels;
  });
  const [hideEmptyAreas, setHideEmptyAreas] = useState(profile.hideEmptyAreas ?? false);
  const [cargoByColumnText, setCargoByColumnText] = useState<Record<string, string>>(() => {
    const cols = resolveOrgColumns(profile);
    return Object.fromEntries(
      cols.map((c) => [
        c.id,
        cargoListToText(cargosForOrgColumn(profile, c.id)),
      ])
    );
  });
  const [newColumnLabel, setNewColumnLabel] = useState('');
  const [newSubColumnByParent, setNewSubColumnByParent] = useState<Record<string, string>>({});
  const [rootChildrenLayout, setRootChildrenLayout] = useState<'horizontal' | 'vertical'>(
    () => profile.rootChildrenLayout ?? 'horizontal'
  );
  const [rootChildrenPerRow, setRootChildrenPerRow] = useState<AsistenciaChildrenPerRow>(
    () => profile.rootChildrenPerRow ?? 3
  );
  const [nodeStyles, setNodeStyles] = useState<Record<string, AsistenciaOrgNodeStyle>>(() => {
    const styles: Record<string, AsistenciaOrgNodeStyle> = { ...(profile.orgNodeStyles ?? {}) };
    for (const col of resolveOrgColumns(profile)) {
      styles[col.id] = resolveOrgNodeStyle(profile, col.id);
    }
    for (const sub of profile.subOrgColumns ?? []) {
      styles[sub.id] = resolveOrgNodeStyle(profile, sub.id);
    }
    return styles;
  });

  const syncOrgFormFromProfile = (p = profile) => {
    const cols = resolveOrgColumns(p);
    setAreaOrder(cols.map((c) => c.id));
    const labels: Record<string, string> = {};
    for (const col of cols) labels[col.id] = col.label;
    for (const sub of p.subOrgColumns ?? []) {
      labels[sub.id] = p.areaLabels?.[sub.id]?.trim() || sub.label;
    }
    setAreaLabels(labels);
    setHideEmptyAreas(p.hideEmptyAreas ?? false);
    setRootChildrenLayout(p.rootChildrenLayout ?? 'horizontal');
    setRootChildrenPerRow(p.rootChildrenPerRow ?? 3);
    const styles: Record<string, AsistenciaOrgNodeStyle> = { ...(p.orgNodeStyles ?? {}) };
    for (const col of cols) styles[col.id] = resolveOrgNodeStyle(p, col.id);
    for (const sub of p.subOrgColumns ?? []) styles[sub.id] = resolveOrgNodeStyle(p, sub.id);
    setNodeStyles(styles);
    setCargoByColumnText(
      Object.fromEntries(
        cols.flatMap((c) => {
          const entries: [string, string][] = [
            [c.id, cargoListToText(cargosForOrgColumn(p, c.id))],
          ];
          const walk = (parentId: string) => {
            for (const sub of resolveOrgSubColumns(p, parentId)) {
              entries.push([sub.id, cargoListToText(cargosForOrgColumn(p, sub.id))]);
              walk(sub.id);
            }
          };
          walk(c.id);
          return entries;
        })
      )
    );
  };

  useEffect(() => {
    syncOrgFormFromProfile(profile);
    // Solo al cambiar de sede: no pisar borradores locales al agregar hijos.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync acotado a sede
  }, [sedeName]);

  useEffect(() => {
    const cols = resolveOrgColumns(profile);
    const validIds = new Set<string>([
      ...cols.map((c) => c.id),
      ...(profile.subOrgColumns ?? []).map((s) => s.id),
    ]);
    const nextOrder = cols.map((c) => c.id);
    setAreaOrder((prev) =>
      prev.length === nextOrder.length && prev.every((id, i) => id === nextOrder[i]) ? prev : nextOrder
    );
    setAreaLabels((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const col of cols) {
        if (!next[col.id]) {
          next[col.id] = col.label;
          changed = true;
        }
      }
      for (const sub of profile.subOrgColumns ?? []) {
        if (!next[sub.id]) {
          next[sub.id] = profile.areaLabels?.[sub.id]?.trim() || sub.label;
          changed = true;
        }
      }
      for (const id of Object.keys(next)) {
        if (!validIds.has(id)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setNodeStyles((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const col of cols) {
        if (!next[col.id]) {
          next[col.id] = resolveOrgNodeStyle(profile, col.id);
          changed = true;
        }
      }
      for (const sub of profile.subOrgColumns ?? []) {
        if (!next[sub.id]) {
          next[sub.id] = resolveOrgNodeStyle(profile, sub.id);
          changed = true;
        }
      }
      for (const id of Object.keys(next)) {
        if (!validIds.has(id)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setCargoByColumnText((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of validIds) {
        if (next[id] == null) {
          next[id] = cargoListToText(cargosForOrgColumn(profile, id));
          changed = true;
        }
      }
      for (const id of Object.keys(next)) {
        if (!validIds.has(id)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    // No incluir `profile` entero: getSedeProfile crea objeto nuevo cada vez y congela la UI.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps estables por campos
  }, [profile.customOrgColumns, profile.subOrgColumns, profile.areaOrder, profile.areaLabels, profile.orgNodeStyles]);

  const runSave = async (
    updater: (prev: AsistenciaSettings) => AsistenciaSettings,
    successMessage?: string
  ) => {
    if (saving) return false;
    setSaving(true);
    try {
      return await onSave(updater, successMessage);
    } finally {
      setSaving(false);
    }
  };

  const byColumn = useMemo(() => {
    const map: Record<string, AsistenciaStaffMember[]> = {};
    for (const col of orgColumns) {
      map[col.id] = [];
      const walk = (parentId: string) => {
        for (const sub of resolveOrgSubColumns(profile, parentId)) {
          map[sub.id] = [];
          walk(sub.id);
        }
      };
      walk(col.id);
    }
    for (const s of staff) {
      if (!map[s.area]) map[s.area] = [];
      map[s.area]!.push(s);
    }
    return map;
  }, [staff, orgColumns, profile.subOrgColumns]);

  const staffSections = useMemo(() => {
    const sections: { id: string; label: string; parentId: string; parentLabel?: string }[] = [];
    for (const col of orgColumns) {
      sections.push({ id: col.id, label: areaLabels[col.id] ?? col.label, parentId: col.id });
      const walk = (parentId: string, parentLabel: string) => {
        for (const sub of resolveOrgSubColumns(profile, parentId)) {
          const label = areaLabels[sub.id]?.trim() || sub.label;
          sections.push({
            id: sub.id,
            label,
            parentId: col.id,
            parentLabel,
          });
          walk(sub.id, label);
        }
      };
      walk(col.id, areaLabels[col.id] ?? col.label);
    }
    return sections;
  }, [orgColumns, profile.subOrgColumns, areaLabels]);

  const saveSedeProfile = async () => {
    const tolerance = Math.max(0, Math.min(120, Number(scheduleTolerance) || 10));
    const ok = await runSave((prev) => {
      const rest = (prev.sedeProfiles ?? []).filter((p) => p.sedeName !== sedeName);
      const withProfile = mergeAsistenciaSettings({
        ...prev,
        sedeProfiles: [
          ...rest,
          {
            ...profile,
            sedeName,
            scheduleStart,
            scheduleEnd,
            scheduleNightStart,
            scheduleNightEnd,
            scheduleToleranceMinutes: tolerance,
            bukRecintoCode: bukCode.trim() || undefined,
          },
        ],
      });
      return syncBukRecintoCodeInSettings(withProfile, sedeName, bukCode.trim());
    }, 'Configuración de sede guardada.');
    if (ok) setEditSede(false);
  };

  const buildOrgLayoutUpdater = useCallback(
    (overrides?: {
      nodeStyles?: Record<string, AsistenciaOrgNodeStyle>;
      rootChildrenLayout?: 'horizontal' | 'vertical';
      rootChildrenPerRow?: AsistenciaChildrenPerRow;
      cargoByColumnText?: Record<string, string>;
      areaLabels?: Record<string, string>;
      areaOrder?: string[];
      hideEmptyAreas?: boolean;
    }) => {
      const styles = overrides?.nodeStyles ?? nodeStyles;
      const rootLayout = overrides?.rootChildrenLayout ?? rootChildrenLayout;
      const rootPerRow = overrides?.rootChildrenPerRow ?? rootChildrenPerRow;
      const cargoText = overrides?.cargoByColumnText ?? cargoByColumnText;
      const labels = overrides?.areaLabels ?? areaLabels;
      const order = overrides?.areaOrder ?? areaOrder;
      const hideEmpty = overrides?.hideEmptyAreas ?? hideEmptyAreas;
      const allAreaIds = [
        ...order,
        ...(profile.subOrgColumns ?? []).map((s) => s.id),
      ];
      const cargoByColumn = Object.fromEntries(
        allAreaIds.map((columnId) => {
          const text =
            cargoText[columnId] ?? cargoListToText(cargosForOrgColumn(profile, columnId));
          const cargos = parseCargoListText(text);
          const fallback = cargosForOrgColumn({ ...profile, cargoByColumn: undefined }, columnId);
          return [columnId, cargos.length > 0 ? cargos : fallback] as const;
        })
      );
      const subOrgColumns: AsistenciaOrgSubColumn[] = (profile.subOrgColumns ?? []).map((sub) => ({
        ...sub,
        label: labels[sub.id]?.trim() || sub.label,
        color: styles[sub.id]?.color ?? sub.color,
        childrenLayout: styles[sub.id]?.childrenLayout ?? sub.childrenLayout ?? 'horizontal',
        childrenPerRow: styles[sub.id]?.childrenPerRow ?? sub.childrenPerRow ?? 3,
      }));
      const customOrgColumns = (profile.customOrgColumns ?? []).map((c) => ({
        ...c,
        color: styles[c.id]?.color ?? c.color,
        childrenLayout: styles[c.id]?.childrenLayout ?? c.childrenLayout ?? 'horizontal',
        childrenPerRow: styles[c.id]?.childrenPerRow ?? c.childrenPerRow ?? 3,
      }));
      const orgNodeStyles: Record<string, AsistenciaOrgNodeStyle> = {};
      for (const id of allAreaIds) {
        if (styles[id]) orgNodeStyles[id] = styles[id]!;
      }
      return (prev: AsistenciaSettings) =>
        applyOrgColumnLabels(prev, sedeName, labels, order, hideEmpty, cargoByColumn, subOrgColumns, {
          orgNodeStyles,
          customOrgColumns,
          rootChildrenLayout: rootLayout,
          rootChildrenPerRow: rootPerRow,
          hideBuiltinColumns: profile.hideBuiltinColumns,
        });
    },
    [
      areaLabels,
      areaOrder,
      cargoByColumnText,
      hideEmptyAreas,
      nodeStyles,
      profile,
      rootChildrenLayout,
      rootChildrenPerRow,
      sedeName,
    ]
  );

  const persistOrgLayout = useCallback(
    async (
      overrides?: Parameters<typeof buildOrgLayoutUpdater>[0],
      successMessage?: string
    ) => {
      if (saving) return false;
      setSaving(true);
      try {
        return await onSave(buildOrgLayoutUpdater(overrides), successMessage);
      } finally {
        setSaving(false);
      }
    },
    [buildOrgLayoutUpdater, onSave, saving]
  );

  const patchNodeStyle = (nodeId: string, patch: AsistenciaOrgNodeStyle) => {
    const next = {
      ...nodeStyles,
      [nodeId]: { ...nodeStyles[nodeId], ...patch },
    };
    setNodeStyles(next);
    void persistOrgLayout({ nodeStyles: next }, 'Disposición del organigrama actualizada.');
  };

  const saveOrgLayout = async () => {
    return persistOrgLayout(undefined, 'Estructura del organigrama guardada.');
  };

  const syncOrgFromCollaborators = async () => {
    if (hrLoading) {
      toast.message('Cargando colaboradores Buk.pe…');
      return;
    }
    if (hrCollaborators.length === 0) {
      toast.error('No hay colaboradores. Sincroniza primero en RRHH → Colaboradores.');
      return;
    }
    setProjectingOrg(true);
    try {
      const result = projectOrgTreeFromCollaborators({
        employees: hrCollaborators,
        settings,
        sedeName,
        visibleSedes: sedeOptions.length ? sedeOptions : [sedeName],
        reassignStaffAreas: true,
      });
      if (result.employeesUsed === 0) {
        toast.error(
          `Ningún colaborador tiene sede base «${sedeName}». Revisa centros de costo → sede.`
        );
        return;
      }
      const ok = await onSave(
        (prev) => {
          // Conservar token Buk; el proyectado trae sedeProfiles/staff actualizados.
          const projected = result.settings;
          const prevTok = (prev.buk?.apiToken || '').trim();
          const projTok = (projected.buk?.apiToken || '').trim();
          const keepTok =
            prevTok && !/^\*+$/.test(prevTok)
              ? prevTok
              : projTok && !/^\*+$/.test(projTok)
                ? projTok
                : prevTok || projTok;
          return {
            ...prev,
            ...projected,
            buk: { ...prev.buk, ...projected.buk, apiToken: keepTok },
            sedeProfiles: projected.sedeProfiles,
            staff: projected.staff,
          };
        },
        `Estructura Buk: ${result.families} familia(s), ${result.subareas} subárea(s), ${result.staffReassigned} persona(s) ubicadas.`
      );
      if (ok) {
        syncOrgFormFromProfile(getSedeProfile(result.settings, sedeName));
      }
    } finally {
      setProjectingOrg(false);
    }
  };

  const syncTurnosFromBuk = async () => {
    if (syncingTurnos || saving) return;
    setSyncingTurnos(true);
    try {
      const rows = await fetchBukAsignacionTurnos({
        baseUrl: settings.buk?.apiBaseUrl || DEFAULT_BUK_ASISTENCIA_BASE_URL,
        apiToken: settings.buk?.apiToken || '',
      });
      const applied = applyBukTurnosToAsistenciaStaff(settings, rows);
      if (applied.matched === 0) {
        toast.message(
          `API devolvió ${applied.totalApi} turno(s); ninguno coincidió por RUT con el personal de Asistencia.`
        );
        return;
      }
      await onSave(
        () => applied.settings,
        `Turnos Buk: ${applied.updated} ficha(s) actualizada(s) de ${applied.matched} coincidencia(s) (${applied.totalApi} en API).`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudieron sincronizar los turnos Buk.');
    } finally {
      setSyncingTurnos(false);
    }
  };

  const addColumn = async () => {
    const label = newColumnLabel.trim();
    if (!label) return;
    const flushed = await persistOrgLayout(undefined);
    if (!flushed && saving) return;
    const ok = await runSave(
      (prev) => applyAddOrgColumn(buildOrgLayoutUpdater()(prev), sedeName, label),
      'Columna agregada al organigrama.'
    );
    if (ok) setNewColumnLabel('');
  };

  const addSubColumn = async (parentColumnId: string) => {
    const label = (newSubColumnByParent[parentColumnId] ?? '').trim();
    if (!label) return;
    const parentStyle = nodeStyles[parentColumnId] ?? resolveOrgNodeStyle(profile, parentColumnId);
    const ok = await runSave(
      (prev) => {
        const withLayout = buildOrgLayoutUpdater()(prev);
        return applyAddOrgSubColumn(withLayout, sedeName, parentColumnId, label, {
          childrenLayout: 'horizontal',
          childrenPerRow: parentStyle.childrenPerRow ?? 3,
          color: parentStyle.color,
          orgNodeStyles: {
            [parentColumnId]: {
              color: parentStyle.color,
              childrenLayout: parentStyle.childrenLayout ?? 'horizontal',
              childrenPerRow: parentStyle.childrenPerRow ?? 3,
            },
          },
        });
      },
      'Subcolumna agregada.'
    );
    if (ok) {
      setNewSubColumnByParent((prev) => ({ ...prev, [parentColumnId]: '' }));
    }
  };

  const removeSubColumn = async (subColumnId: string) => {
    if (!await appConfirm('¿Eliminar esta subcolumna? El personal pasará a la columna principal.')) return;
    await runSave(
      (prev) => applyRemoveOrgSubColumn(prev, sedeName, subColumnId),
      'Subcolumna eliminada.'
    );
  };

  const removeColumn = async (columnId: string) => {
    if (isBuiltinOrgColumnId(columnId)) return;
    if (!await appConfirm('¿Eliminar esta columna del organigrama? El personal se moverá a Administración.')) return;
    await runSave(
      (prev) => applyRemoveOrgColumn(prev, sedeName, columnId),
      'Columna eliminada.'
    );
  };

  const moveArea = (index: number, dir: -1 | 1) => {
    setAreaOrder((order) => {
      const next = [...order];
      const target = index + dir;
      if (target < 0 || target >= next.length) return order;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  };

  const upsertStaff = async (member: AsistenciaStaffMember) => {
    const isEdit = member.id === editingStaff?.id;
    const ok = await runSave((prev) => {
      const others = (prev.staff ?? []).filter((s) => s.id !== member.id);
      let nextStaff = [...others, { ...member, sedeName }];
      if (member.isManager) {
        nextStaff = nextStaff.map((s) =>
          s.sedeName === sedeName && s.id !== member.id ? { ...s, isManager: false } : s
        );
      }
      return mergeAsistenciaSettings({ ...prev, staff: nextStaff });
    }, isEdit ? 'Personal actualizado.' : 'Personal agregado.');
    if (ok) setEditingStaff(null);
  };

  const removeStaff = async (id: string) => {
    if (!await appConfirm('¿Eliminar este miembro del personal?')) return;
    await runSave(
      (prev) =>
        mergeAsistenciaSettings({
          ...prev,
          staff: (prev.staff ?? []).filter((s) => s.id !== id),
        }),
      'Personal eliminado.'
    );
  };

  const badgeClass = (columnId: string) =>
    BUILTIN_BADGE[columnId] ?? CUSTOM_BADGE;

  return (
    <div className="space-y-6">
      <Card className="border-border bg-card dark:border-slate-800 dark:bg-slate-950/80">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <Building2 className="h-5 w-5 text-indigo-400" />
              Configuración de Sede
            </CardTitle>
            <CardDescription className="text-slate-400">
              Gestiona la información de tu sede y el personal.
            </CardDescription>
          </div>
          {canConfigure ? (
            editSede ? (
              <Button size="sm" disabled={saving} onClick={() => void saveSedeProfile()}>
                {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                Guardar
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="border-border text-foreground dark:border-slate-600 dark:text-slate-200"
                onClick={() => {
                  setScheduleStart(profile.scheduleStart ?? '08:00');
                  setScheduleEnd(profile.scheduleEnd ?? '18:00');
                  setScheduleNightStart(profile.scheduleNightStart ?? '20:00');
                  setScheduleNightEnd(profile.scheduleNightEnd ?? '08:00');
                  setScheduleTolerance(String(profile.scheduleToleranceMinutes ?? 10));
                  setBukCode(profile.bukRecintoCode ?? '');
                  setEditSede(true);
                }}
              >
                <Pencil className="h-4 w-4 mr-1" /> Editar Sede
              </Button>
            )
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-muted/40 dark:border-slate-800 dark:bg-slate-900/50 p-4">
              <p className="text-xs text-muted-foreground mb-1">Nombre de la Sede</p>
              <p className="text-lg font-semibold text-foreground">{sedeName}</p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 dark:border-slate-800 dark:bg-slate-900/50 p-4 sm:col-span-2">
              <p className="text-xs text-muted-foreground mb-1">Horario</p>
              {editSede ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] uppercase text-slate-500 w-12">Día</span>
                    <Input type="time" value={scheduleStart} onChange={(e) => setScheduleStart(e.target.value)} className="h-8 w-[110px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white" />
                    <span className="text-slate-500">-</span>
                    <Input type="time" value={scheduleEnd} onChange={(e) => setScheduleEnd(e.target.value)} className="h-8 w-[110px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] uppercase text-slate-500 w-12">Noche</span>
                    <Input type="time" value={scheduleNightStart} onChange={(e) => setScheduleNightStart(e.target.value)} className="h-8 w-[110px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white" />
                    <span className="text-slate-500">-</span>
                    <Input type="time" value={scheduleNightEnd} onChange={(e) => setScheduleNightEnd(e.target.value)} className="h-8 w-[110px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] uppercase text-slate-500 w-12">Tol.</span>
                    <Input
                      type="number"
                      min={0}
                      max={120}
                      value={scheduleTolerance}
                      onChange={(e) => setScheduleTolerance(e.target.value)}
                      className="h-8 w-[72px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                    />
                    <span className="text-xs text-muted-foreground">min después de entrada turno día (ej. 08:00 + 10 = hasta 08:10)</span>
                  </div>
                </div>
              ) : (
                <p className="text-sm font-semibold text-foreground">
                  Día {profile.scheduleStart} - {profile.scheduleEnd}
                  <span className="text-slate-500 font-normal mx-2">·</span>
                  Noche {profile.scheduleNightStart ?? '20:00'} - {profile.scheduleNightEnd ?? '08:00'}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border bg-muted/40 dark:border-slate-800 dark:bg-slate-900/50 p-4">
              <p className="text-xs text-muted-foreground mb-1">Personal Registrado</p>
              <p className="text-lg font-semibold text-foreground">{staff.length}</p>
            </div>
          </div>
          {editSede ? (
            <div className="mt-4 space-y-2">
              <Label className="text-slate-400 text-xs">
                ID dispositivo UDP/SPK (o obra_id)
              </Label>
              <Input
                value={bukCode}
                onChange={(e) => setBukCode(e.target.value)}
                placeholder="Ej. UDP3244900226 o 24734"
                className="max-w-md bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
              />
              <p className="text-[11px] text-slate-500">
                Preferible el <span className="text-foreground font-medium">ID dispositivo</span> del
                huellero (UDP…/SPK…, campo <code className="text-[10px]">dispositivo</code> en la API).
                También acepta obra_id numérico. Quien marca ahí aparece en esta sede del organigrama.
                Misma fuente que en «Estructura organizacional».
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="border-border bg-card dark:border-slate-800 dark:bg-slate-950/80">
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-foreground">Cómo evitar duplicados</CardTitle>
          <CardDescription className="text-slate-400">
            Esta sede es la base de control de calidad. El huellero se vincula con el{' '}
            <span className="text-foreground font-medium">ID dispositivo UDP/SPK (o obra_id)</span>, no creando otra sede.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <ol className="list-decimal list-inside space-y-1.5">
            <li>
              Guarda el <span className="text-foreground font-medium">ID dispositivo UDP/SPK (o obra_id)</span> en esta sede
              (arriba, al editar), p. ej. <code className="text-xs">UDP3244900226</code> o <code className="text-xs">24734</code>.
            </li>
            <li>
              Importa o sincroniza personal desde <span className="text-foreground font-medium">Colaboradores (Buk.pe)</span> con{' '}
              <span className="text-foreground font-medium">RUT/DNI</span>: si ya existe, se actualiza el mismo registro (no se crea otro).
            </li>
            <li>
              En el organigrama en vivo, la persona aparece donde <span className="text-foreground font-medium">marcó hoy</span>{' '}
              (huellero), aunque su sede base sea otra (centro de costo).
            </li>
          </ol>
          {(diagnosis.withoutRut.length > 0 || diagnosis.duplicateNameGroups.length > 0) && (
            <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-200 uppercase tracking-wide">Diagnóstico</p>
              {diagnosis.withoutRut.length > 0 && (
                <p className="text-amber-100/90 text-xs">
                  {diagnosis.withoutRut.length} persona(s) sin RUT — al sincronizar por nombre pueden
                  duplicarse. Completa el RUT en la ficha o vuelve a importar desde Colaboradores (Buk.pe).
                </p>
              )}
              {diagnosis.duplicateNameGroups.length > 0 && (
                <div className="text-amber-100/90 text-xs space-y-1">
                  <p>
                    {diagnosis.duplicateNameGroups.length} nombre(s) repetido(s) en esta sede:
                  </p>
                  <ul className="list-disc list-inside">
                    {diagnosis.duplicateNameGroups.slice(0, 8).map((g) => (
                      <li key={g.name}>
                        {g.name} ({g.members.length})
                        {g.members.some((m) => !normalizeStaffDocKey(m.rut))
                          ? ' — revisar RUT'
                          : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {diagnosis.duplicateRutGroups.length > 0 && (
                <p className="text-amber-100/90 text-xs">
                  {diagnosis.duplicateRutGroups.length} RUT(s) compartido(s) por más de una ficha —
                  fusiona o corrige manualmente.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {canConfigure ? (
        <Card className="border-border bg-card dark:border-slate-800 dark:bg-slate-950/80">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-foreground">
                <LayoutGrid className="h-5 w-5 text-cyan-400" />
                Estructura del organigrama
              </CardTitle>
              <CardDescription className="text-slate-400">
                Raíz = familia del cargo (Buk.pe), hijos = áreas, cargos visibles por subárea. Usa
                «Desde Colaboradores» para armar el árbol automáticamente.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-border text-foreground dark:border-slate-600 dark:text-slate-200"
                disabled={saving || projectingOrg || hrLoading}
                onClick={() => void syncOrgFromCollaborators()}
              >
                {projectingOrg || hrLoading ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : null}
                Desde Colaboradores
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-border text-foreground dark:border-slate-600 dark:text-slate-200"
                onClick={() => setOrgDialogOpen(true)}
              >
                Dotación Buk
              </Button>
              <Button type="button" size="sm" disabled={saving} onClick={() => void saveOrgLayout()}>
                {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                Guardar estructura
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-muted/30 p-3 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Disposición de columnas raíz</Label>
                <Select
                  value={rootChildrenLayout}
                  onValueChange={(v) => {
                    const next = v as 'horizontal' | 'vertical';
                    setRootChildrenLayout(next);
                    void persistOrgLayout(
                      { rootChildrenLayout: next },
                      'Disposición raíz actualizada.'
                    );
                  }}
                >
                  <SelectTrigger className="h-8 w-[200px] bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="horizontal">Horizontal (grilla)</SelectItem>
                    <SelectItem value="vertical">Vertical (apiladas)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {rootChildrenLayout === 'horizontal' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Familias por fila</Label>
                  <Select
                    value={String(rootChildrenPerRow)}
                    onValueChange={(v) => {
                      const next = Number(v) as AsistenciaChildrenPerRow;
                      setRootChildrenPerRow(next);
                      void persistOrgLayout(
                        { rootChildrenPerRow: next },
                        'Columnas por fila actualizadas.'
                      );
                    }}
                  >
                    <SelectTrigger className="h-8 w-[120px] bg-background border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {([2, 3, 4, 5, 6, 7] as AsistenciaChildrenPerRow[]).map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n} por fila
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <p className="text-[11px] text-muted-foreground max-w-sm pb-1">
                Jerarquía: Familia → área organizacional → cargo. Divide filas largas en 2 a 7
                columnas. Se ve en Hoy.
              </p>
            </div>

            <div className="space-y-2">
              {areaOrder.map((columnId, index) => {
                const builtin = isBuiltinOrgColumnId(columnId);
                const defaultLabel = builtin
                  ? ASISTENCIA_STAFF_AREA_LABELS[columnId]
                  : orgColumns.find((c) => c.id === columnId)?.label ?? columnId;
                const style = nodeStyles[columnId] ?? resolveOrgNodeStyle(profile, columnId);

                const renderSubTree = (parentId: string, depth: number): ReactNode => {
                  return resolveOrgSubColumns(profile, parentId).map((sub) => {
                    const subStyle = nodeStyles[sub.id] ?? resolveOrgNodeStyle(profile, sub.id);
                    return (
                      <div
                        key={sub.id}
                        className="space-y-2 rounded-lg border border-border/70 bg-background/60 p-2 dark:border-slate-700 dark:bg-slate-900/40"
                        style={{ marginLeft: Math.min(depth, 3) * 12 }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <CornerDownRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <Input
                            value={areaLabels[sub.id] ?? sub.label}
                            onChange={(e) =>
                              setAreaLabels((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder="Nombre hijo"
                            className="h-8 max-w-[180px] bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                          />
                          <Select
                            value={subStyle.color ?? 'default'}
                            onValueChange={(v) =>
                              patchNodeStyle(sub.id, { color: v as AsistenciaOrgChartColor })
                            }
                          >
                            <SelectTrigger className="h-8 w-[120px] bg-background border-border">
                              <SelectValue placeholder="Color" />
                            </SelectTrigger>
                            <SelectContent>
                              {ORG_CHART_COLOR_OPTIONS.map((c) => (
                                <SelectItem key={c.value} value={c.value}>
                                  {c.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Select
                            value={subStyle.childrenLayout ?? 'horizontal'}
                            onValueChange={(v) =>
                              patchNodeStyle(sub.id, {
                                childrenLayout: v as 'horizontal' | 'vertical',
                              })
                            }
                          >
                            <SelectTrigger className="h-8 w-[160px] bg-background border-border">
                              <SelectValue placeholder="Hijos" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="horizontal">Hijos horizontal</SelectItem>
                              <SelectItem value="vertical">Hijos vertical</SelectItem>
                            </SelectContent>
                          </Select>
                          {(subStyle.childrenLayout ?? 'horizontal') === 'horizontal' ? (
                            <Select
                              value={String(subStyle.childrenPerRow ?? 3)}
                              onValueChange={(v) =>
                                patchNodeStyle(sub.id, {
                                  childrenPerRow: Number(v) as AsistenciaChildrenPerRow,
                                })
                              }
                            >
                              <SelectTrigger className="h-8 w-[110px] bg-background border-border">
                                <SelectValue placeholder="Por fila" />
                              </SelectTrigger>
                              <SelectContent>
                                {([2, 3, 4, 5, 6, 7] as AsistenciaChildrenPerRow[]).map((n) => (
                                  <SelectItem key={n} value={String(n)}>
                                    {n} / fila
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-400 hover:text-red-400"
                            onClick={() => void removeSubColumn(sub.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="space-y-1.5 pl-5">
                          <Label className="text-xs text-muted-foreground">
                            Cargos en «{areaLabels[sub.id] ?? sub.label}»
                          </Label>
                          <Textarea
                            value={
                              cargoByColumnText[sub.id] ??
                              cargoListToText(cargosForOrgColumn(profile, sub.id))
                            }
                            onChange={(e) =>
                              setCargoByColumnText((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            onBlur={() =>
                              void persistOrgLayout(undefined, 'Cargos del organigrama guardados.')
                            }
                            placeholder={'Un cargo por línea\nEj. Asistente\nSupervisor'}
                            rows={2}
                            className="text-sm bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-y min-h-[56px]"
                          />
                        </div>
                        {renderSubTree(sub.id, depth + 1)}
                        <div className="flex flex-wrap items-end gap-2 pl-5">
                          <Input
                            value={newSubColumnByParent[sub.id] ?? ''}
                            onChange={(e) =>
                              setNewSubColumnByParent((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value,
                              }))
                            }
                            placeholder="Nuevo hijo bajo este nodo…"
                            className="h-8 max-w-xs bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void addSubColumn(sub.id);
                            }}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!(newSubColumnByParent[sub.id] ?? '').trim() || saving}
                            onClick={() => void addSubColumn(sub.id)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Hijo
                          </Button>
                        </div>
                      </div>
                    );
                  });
                };

                return (
                  <div
                    key={columnId}
                    className="rounded-xl border border-border bg-muted/40 dark:border-slate-800 dark:bg-slate-900/50 p-3 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground w-24 shrink-0">
                        Familia {index + 1}
                      </span>
                      <Input
                        value={areaLabels[columnId] ?? defaultLabel}
                        onChange={(e) =>
                          setAreaLabels((prev) => ({ ...prev, [columnId]: e.target.value }))
                        }
                        className="max-w-xs h-8 bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                      />
                      <Select
                        value={style.color ?? 'default'}
                        onValueChange={(v) =>
                          patchNodeStyle(columnId, { color: v as AsistenciaOrgChartColor })
                        }
                      >
                        <SelectTrigger className="h-8 w-[120px] bg-background border-border">
                          <SelectValue placeholder="Color" />
                        </SelectTrigger>
                        <SelectContent>
                          {ORG_CHART_COLOR_OPTIONS.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={style.childrenLayout ?? 'horizontal'}
                        onValueChange={(v) =>
                          patchNodeStyle(columnId, {
                            childrenLayout: v as 'horizontal' | 'vertical',
                          })
                        }
                      >
                        <SelectTrigger className="h-8 w-[160px] bg-background border-border">
                          <SelectValue placeholder="Hijos" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="horizontal">Hijos horizontal</SelectItem>
                          <SelectItem value="vertical">Hijos vertical</SelectItem>
                        </SelectContent>
                      </Select>
                      {(style.childrenLayout ?? 'horizontal') === 'horizontal' ? (
                        <Select
                          value={String(style.childrenPerRow ?? 3)}
                          onValueChange={(v) =>
                            patchNodeStyle(columnId, {
                              childrenPerRow: Number(v) as AsistenciaChildrenPerRow,
                            })
                          }
                        >
                          <SelectTrigger className="h-8 w-[110px] bg-background border-border">
                            <SelectValue placeholder="Por fila" />
                          </SelectTrigger>
                          <SelectContent>
                            {([2, 3, 4, 5, 6, 7] as AsistenciaChildrenPerRow[]).map((n) => (
                              <SelectItem key={n} value={String(n)}>
                                {n} / fila
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : null}
                      <span className="text-[10px] text-muted-foreground max-w-[140px]">
                        Afecta subáreas bajo este nodo (agrega hijos para verlo)
                      </span>
                      <div className="ml-auto flex gap-1">
                        {!builtin ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-400 hover:text-red-400"
                            onClick={() => void removeColumn(columnId)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400"
                          disabled={index === 0}
                          onClick={() => moveArea(index, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400"
                          disabled={index === areaOrder.length - 1}
                          onClick={() => moveArea(index, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-1.5 pl-0 sm:pl-24">
                      <Label className="text-xs text-muted-foreground">
                        Cargos visibles en esta{' '}
                        {resolveOrgSubColumns(profile, columnId).length > 0
                          ? 'familia (sin subárea)'
                          : 'familia'}
                      </Label>
                      <Textarea
                        value={
                          cargoByColumnText[columnId] ??
                          cargoListToText(cargosForOrgColumn(profile, columnId))
                        }
                        onChange={(e) =>
                          setCargoByColumnText((prev) => ({ ...prev, [columnId]: e.target.value }))
                        }
                        onBlur={() =>
                          void persistOrgLayout(undefined, 'Cargos del organigrama guardados.')
                        }
                        placeholder={'Un cargo por línea\nEj. Médico veterinario\nAsistente veterinario'}
                        rows={3}
                        className="text-sm bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-y min-h-[72px]"
                      />
                    </div>

                    <div className="space-y-2 pl-0 sm:pl-24 border-t border-border/60 pt-3 dark:border-slate-800">
                      <Label className="text-xs text-muted-foreground flex items-center gap-1">
                        <CornerDownRight className="h-3 w-3" />
                        Hijos / subáreas (área padre Buk)
                      </Label>
                      {renderSubTree(columnId, 0)}
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          value={newSubColumnByParent[columnId] ?? ''}
                          onChange={(e) =>
                            setNewSubColumnByParent((prev) => ({
                              ...prev,
                              [columnId]: e.target.value,
                            }))
                          }
                          placeholder="Ej. Recepción, Triaje, Quirófano…"
                          className="h-8 max-w-xs bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void addSubColumn(columnId);
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!(newSubColumnByParent[columnId] ?? '').trim() || saving}
                          onClick={() => void addSubColumn(columnId)}
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" /> Hijo
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-border bg-muted/30 dark:border-slate-700 dark:bg-slate-900/30 p-3">
              <div className="flex-1 min-w-[200px] space-y-1">
                <Label className="text-xs text-muted-foreground">Nueva columna raíz</Label>
                <Input
                  value={newColumnLabel}
                  onChange={(e) => setNewColumnLabel(e.target.value)}
                  placeholder="Ej. Recepción, Laboratorio…"
                  className="h-8 bg-background border-border text-foreground dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void addColumn();
                  }}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-border text-foreground dark:border-slate-600 dark:text-slate-200"
                disabled={!newColumnLabel.trim() || saving}
                onClick={() => void addColumn()}
              >
                <Plus className="h-4 w-4 mr-1" /> Agregar raíz
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Switch
                id="hide-empty-areas"
                checked={hideEmptyAreas}
                onCheckedChange={(v) => {
                  setHideEmptyAreas(v);
                  void persistOrgLayout(
                    { hideEmptyAreas: v },
                    v ? 'Subáreas vacías ocultas.' : 'Subáreas vacías visibles.'
                  );
                }}
              />
              <Label htmlFor="hide-empty-areas" className="text-sm text-muted-foreground">
                Ocultar subáreas vacías (las columnas raíz siempre se muestran)
              </Label>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-border bg-card dark:border-slate-800 dark:bg-slate-950/80">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <Users className="h-5 w-5 text-violet-400" />
              Gestión de Personal
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Agrega y administra el personal de cada área. Los cargos disponibles dependen del área seleccionada.
            </CardDescription>
          </div>
          {canConfigure ? (
            <div className="flex flex-wrap gap-2 justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-border text-foreground dark:border-slate-600"
                disabled={syncingTurnos || saving}
                onClick={() => void syncTurnosFromBuk()}
              >
                {syncingTurnos ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 mr-1" />
                )}
                Sync turnos Buk
              </Button>
              <Button
                className="bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 text-white border-0"
                data-testid="asistencia-add-staff"
                onClick={() => {
                  setEditingStaff(null);
                  setDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-1" /> Agregar Personal
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-6">
          {staffSections.map((section) => {
            const list = byColumn[section.id] ?? [];
            return (
              <div key={section.id} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass(section.parentId)}`}>
                    {section.parentLabel ? `${section.parentLabel} › ${section.label}` : section.label}
                  </span>
                  <span className="text-xs text-muted-foreground">{list.length} personas</span>
                </div>
                {list.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/30 dark:border-slate-700 dark:bg-slate-900/30 py-8 text-center text-sm text-muted-foreground">
                    No hay personal asignado a esta área
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((member) => (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 dark:border-slate-800 dark:bg-slate-900/50 p-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate">{member.fullName}</p>
                          <p className="text-xs text-muted-foreground">
                            {member.cargoLabel} · {member.expectedTime} ·{' '}
                            {formatWeeklyShiftSummary(member) ??
                              ASISTENCIA_WORK_SHIFT_LABELS[member.shift ?? 'day']}
                          </p>
                          {member.bukTurnoNombre || member.bukTurnoHorario ? (
                            <p className="text-[10px] text-cyan-600 dark:text-cyan-400 truncate">
                              Buk: {member.bukTurnoNombre || '—'}
                              {member.bukTurnoHorario ? ` · ${member.bukTurnoHorario}` : ''}
                              {member.shiftManualOverride ? ' · manual' : ''}
                            </p>
                          ) : null}
                          {member.isCritical ? (
                            <span className="text-[10px] text-amber-400">Puesto crítico</span>
                          ) : null}
                        </div>
                        {canConfigure ? (
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              onClick={() => {
                                setEditingStaff(member);
                                setDialogOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-400 hover:text-red-400"
                              onClick={() => void removeStaff(member.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <AsistenciaStaffDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        sedeName={sedeName}
        sedeProfile={profile}
        orgColumns={orgColumns}
        initial={editingStaff}
        onSave={(member) => void upsertStaff(member)}
      />

      <AsistenciaOrgConfigDialog
        open={orgDialogOpen}
        onOpenChange={setOrgDialogOpen}
        settings={settings}
        sedeOptions={sedeOptions.length ? sedeOptions : [sedeName]}
        onSave={(next) => {
          void runSave(
            (prev) =>
              mergeAsistenciaSettings({
                ...prev,
                requirements: next.requirements,
                costCenterSedeMappings: next.costCenterSedeMappings,
                dispositivoSedeMappings: next.dispositivoSedeMappings,
                sedeMappings: next.sedeMappings ?? prev.sedeMappings,
                sedeProfiles: next.sedeProfiles ?? prev.sedeProfiles,
              }),
            'Plantilla y mapeos de sede guardados.'
          );
        }}
      />
    </div>
  );
}

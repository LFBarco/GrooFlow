import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Download,
  GraduationCap,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  addDays,
  differenceInCalendarDays,
  format,
  max as maxDate,
  min as minDate,
  parseISO,
} from 'date-fns';

import type {
  PostgradoCohorte,
  PostgradoModulo,
  PostgradoPractica,
  PostgradoProfesor,
  PostgradoPrograma,
  PostgradoTema,
  PostgradoViaje,
  PostgradosBoard,
  PostgradosPlanning,
  PracticaEstado,
  SimilarityPair,
  SimilarityRecommendation,
} from '../../types/postgrados';
import { PRACTICA_ESTADO_LABEL, PRACTICA_ESTADOS } from '../../types/postgrados';
import {
  applyScenarioAssignments,
  applyViajePlan,
  deleteModulo,
  deletePractica,
  deletePrograma,
  deleteTema,
  fetchPostgradosBoard,
  fetchPostgradosPlanning,
  fetchPostgradosSimilarity,
  reorderPostgradosItems,
  saveCohorte,
  savePractica,
  saveProfesor,
  savePrograma,
  saveViaje,
  saveModulo,
  saveTema,
} from '../../utils/postgradosApi';
import { exportPostgradosPlanExcel } from '../../utils/postgradosExport';
import { MultiSortableRoot, SortableGroup, SortableList, SortableRow } from './PostgradosSortable';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';

type BoardView = 'tabla' | 'kanban' | 'gantt';

export function PostgradosModule() {
  const [board, setBoard] = useState<PostgradosBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('dashboard');
  const [view, setView] = useState<BoardView>('kanban');
  const [q, setQ] = useState('');
  const [pairs, setPairs] = useState<SimilarityPair[]>([]);
  const [recs, setRecs] = useState<SimilarityRecommendation[]>([]);
  const [simLoading, setSimLoading] = useState(false);
  const [planning, setPlanning] = useState<PostgradosPlanning | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [applying, setApplying] = useState(false);

  const [programaOpen, setProgramaOpen] = useState(false);
  const [editingPrograma, setEditingPrograma] = useState<PostgradoPrograma | null>(null);
  const [practicaOpen, setPracticaOpen] = useState(false);
  const [editingPractica, setEditingPractica] = useState<PostgradoPractica | null>(null);
  const [profesorOpen, setProfesorOpen] = useState(false);
  const [editingProfesor, setEditingProfesor] = useState<PostgradoProfesor | null>(null);
  const [viajeOpen, setViajeOpen] = useState(false);
  const [editingViaje, setEditingViaje] = useState<PostgradoViaje | null>(null);
  const [moduloOpen, setModuloOpen] = useState(false);
  const [editingModulo, setEditingModulo] = useState<PostgradoModulo | null>(null);
  const [temaOpen, setTemaOpen] = useState(false);
  const [editingTema, setEditingTema] = useState<PostgradoTema | null>(null);
  const [cohorteOpen, setCohorteOpen] = useState(false);
  const [editingCohorte, setEditingCohorte] = useState<PostgradoCohorte | null>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await fetchPostgradosBoard());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar Postgrados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadSimilarity = useCallback(async () => {
    setSimLoading(true);
    try {
      const data = await fetchPostgradosSimilarity();
      setPairs(data.pairs);
      setRecs(data.recommendations);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo calcular similitud.');
    } finally {
      setSimLoading(false);
    }
  }, []);

  const loadPlanning = useCallback(async () => {
    setPlanLoading(true);
    try {
      setPlanning(await fetchPostgradosPlanning());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar planificación.');
    } finally {
      setPlanLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'similitud') void loadSimilarity();
    if (tab === 'dashboard') void loadPlanning();
  }, [tab, loadSimilarity, loadPlanning]);

  const canAdd = !!board?.capabilities.agregar;
  const canEdit = !!board?.capabilities.editar;
  const canDelete = !!board?.capabilities.eliminar;

  const practicasFiltradas = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = [...(board?.practicas ?? [])].sort(
      (a, b) => a.postgradoId.localeCompare(b.postgradoId) || (a.orden ?? 0) - (b.orden ?? 0)
    );
    if (!term) return list;
    return list.filter((p) =>
      [p.titulo, p.tags, p.postgradoTitulo, p.profesorNombre, p.sede, p.estado]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term))
    );
  }, [board?.practicas, q]);

  const changeEstado = async (p: PostgradoPractica, estado: PracticaEstado) => {
    if (!canEdit) return;
    try {
      await savePractica(p.id, { ...practicaPayload(p), estado });
      toast.success(`Estado → ${PRACTICA_ESTADO_LABEL[estado]}`);
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo actualizar.');
    }
  };

  if (loading && !board) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando Postgrados…
      </div>
    );
  }

  if (error && !board) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <p>{error}</p>
        <Button variant="outline" onClick={() => void load()}>
          Reintentar
        </Button>
      </div>
    );
  }

  if (!board) return null;
  const stats = board.stats;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm dark:border-slate-700">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-violet-600 dark:text-violet-300">
            <GraduationCap className="h-5 w-5 shrink-0" />
            <span className="text-sm font-medium">Gestión académica</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Postgrados</h2>
          <p className="max-w-2xl text-sm text-muted-foreground hidden sm:block">
            Planifica módulos, temas teóricos y prácticas presenciales. Agrupa prácticas similares para aprovechar
            las visitas de profesores al país.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => { void load(); if (tab === 'dashboard') void loadPlanning(); }}>
            <RefreshCw className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Actualizar</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (!board) return;
              exportPostgradosPlanExcel(board, planning);
              toast.success('Excel descargado');
            }}
          >
            <Download className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Exportar</span>
          </Button>
          {canAdd ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => { setEditingPrograma(null); setProgramaOpen(true); }}>
                <Plus className="mr-1 h-4 w-4" /> Programa
              </Button>
              <Button size="sm" onClick={() => { setEditingPractica(null); setPracticaOpen(true); }}>
                <Plus className="mr-1 h-4 w-4" /> Práctica
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          { label: 'Programas', value: stats.programas },
          { label: 'Prácticas', value: stats.practicas },
          { label: 'Sin fecha', value: stats.sinFecha },
          { label: 'Viajes', value: stats.viajes },
          { label: 'Profesores', value: stats.profesores },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-border bg-card px-3 py-2.5 dark:border-slate-700">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-lg font-semibold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="tablero">Tablero prácticas</TabsTrigger>
          <TabsTrigger value="programas">Programas / módulos</TabsTrigger>
          <TabsTrigger value="viajes">Profesores / viajes</TabsTrigger>
          <TabsTrigger value="similitud">Similitud y fechas</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-3 space-y-4">
          <DashboardPanel
            planning={planning}
            loading={planLoading}
            canEdit={canEdit}
            applying={applying}
            onRefresh={() => void loadPlanning()}
            onApplyScenario={async (scenarioId) => {
              const sc = planning?.scenarios.find((s) => s.id === scenarioId);
              if (!sc || sc.asignaciones.length === 0) {
                toast.message('No hay asignaciones en este escenario.');
                return;
              }
              if (!window.confirm(`¿Aplicar escenario «${sc.id}» (${sc.cubiertas} prácticas)?`)) return;
              setApplying(true);
              try {
                const n = await applyScenarioAssignments(
                  sc.asignaciones.map((a) => ({
                    practicaId: a.practicaId,
                    viajeId: a.viajeId,
                    fechaTentativa: a.fechaTentativa,
                    profesorId: a.profesorId,
                  })),
                  sc.id as 'optimo' | 'conservador' | 'urgente'
                );
                toast.success(`${n} práctica(s) actualizada(s)`);
                await load();
                await loadPlanning();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'No se pudo aplicar');
              } finally {
                setApplying(false);
              }
            }}
          />
        </TabsContent>

        <TabsContent value="tablero" className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="max-w-sm"
              placeholder="Buscar práctica, tags, postgrado…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <div className="flex rounded-lg border border-border p-0.5 dark:border-slate-700">
              {(
                [
                  ['tabla', Table2, 'Tabla'],
                  ['kanban', LayoutGrid, 'Kanban'],
                  ['gantt', CalendarRange, 'Gantt'],
                ] as const
              ).map(([key, Icon, label]) => (
                <Button
                  key={key}
                  size="sm"
                  variant={view === key ? 'secondary' : 'ghost'}
                  className="h-8"
                  onClick={() => setView(key)}
                >
                  <Icon className="mr-1 h-3.5 w-3.5" /> {label}
                </Button>
              ))}
            </div>
          </div>

          {view === 'tabla' ? (
            <PracticasTabla
              rows={practicasFiltradas}
              canEdit={canEdit}
              canDelete={canDelete}
              onEdit={(p) => { setEditingPractica(p); setPracticaOpen(true); }}
              onDelete={async (p) => {
                if (!window.confirm(`¿Eliminar «${p.titulo}»?`)) return;
                try {
                  await deletePractica(p.id);
                  toast.success('Práctica eliminada');
                  void load();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
                }
              }}
              onEstado={changeEstado}
              canReorder={canEdit && !q.trim()}
              onReorder={async (orderedIds) => {
                try {
                  await reorderPostgradosItems('practica', orderedIds);
                  toast.success('Orden de prácticas actualizado');
                  void load();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : 'No se pudo reordenar');
                  throw e;
                }
              }}
            />
          ) : null}

          {view === 'kanban' ? (
            <PracticasKanban
              rows={practicasFiltradas}
              canEdit={canEdit}
              onOpen={(p) => { setEditingPractica(p); setPracticaOpen(true); }}
              onEstado={changeEstado}
            />
          ) : null}

          {view === 'gantt' ? <PracticasGantt rows={practicasFiltradas} viajes={board.viajes} /> : null}
        </TabsContent>

        <TabsContent value="programas" className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            {canAdd ? (
              <>
                <Button size="sm" onClick={() => { setEditingPrograma(null); setProgramaOpen(true); }}>
                  <Plus className="mr-1 h-4 w-4" /> Postgrado
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => { setEditingCohorte(null); setCohorteOpen(true); }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Cohorte
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => { setEditingModulo(null); setModuloOpen(true); }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Módulo
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => { setEditingTema(null); setTemaOpen(true); }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Tema teórico
                </Button>
              </>
            ) : null}
          </div>
          <ProgramasPanel
            board={board}
            canEdit={canEdit}
            canDelete={canDelete}
            onEditPrograma={(p) => { setEditingPrograma(p); setProgramaOpen(true); }}
            onEditCohorte={(c) => { setEditingCohorte(c); setCohorteOpen(true); }}
            onEditModulo={(m) => { setEditingModulo(m); setModuloOpen(true); }}
            onEditTema={(t) => { setEditingTema(t); setTemaOpen(true); }}
            onReload={() => void load()}
          />
        </TabsContent>

        <TabsContent value="viajes" className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            {canAdd ? (
              <>
                <Button
                  size="sm"
                  onClick={() => { setEditingProfesor(null); setProfesorOpen(true); }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Profesor
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => { setEditingViaje(null); setViajeOpen(true); }}
                >
                  <Plus className="mr-1 h-4 w-4" /> Viaje / ventana
                </Button>
              </>
            ) : null}
          </div>
          <ViajesPanel
            board={board}
            canEdit={canEdit}
            onEditProfesor={(p) => { setEditingProfesor(p); setProfesorOpen(true); }}
            onEditViaje={(v) => { setEditingViaje(v); setViajeOpen(true); }}
          />
        </TabsContent>

        <TabsContent value="similitud" className="mt-3 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Pares de prácticas entre distintos postgrados y recomendaciones por ventana de viaje.
            </p>
            <Button size="sm" variant="outline" onClick={() => void loadSimilarity()} disabled={simLoading}>
              {simLoading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}
              Recalcular
            </Button>
          </div>
          <SimilitudPanel
            pairs={pairs}
            recs={recs}
            canEdit={canEdit}
            applying={applying}
            onApplyRec={async (viajeId, practicaIds) => {
              if (practicaIds.length === 0) return;
              if (!window.confirm(`¿Colgar ${practicaIds.length} práctica(s) a este viaje?`)) return;
              setApplying(true);
              try {
                const res = await applyViajePlan({ viajeId, practicaIds, mode: 'optimo' });
                toast.success(`${res.updated} práctica(s) asignada(s)`);
                await load();
                await loadSimilarity();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'No se pudo aplicar');
              } finally {
                setApplying(false);
              }
            }}
          />
        </TabsContent>
      </Tabs>

      <ProgramaDialog
        open={programaOpen}
        onOpenChange={setProgramaOpen}
        editing={editingPrograma}
        onSaved={() => void load()}
      />
      <PracticaDialog
        open={practicaOpen}
        onOpenChange={setPracticaOpen}
        editing={editingPractica}
        board={board}
        onSaved={() => void load()}
      />
      <ProfesorDialog
        open={profesorOpen}
        onOpenChange={setProfesorOpen}
        editing={editingProfesor}
        onSaved={() => void load()}
      />
      <ViajeDialog
        open={viajeOpen}
        onOpenChange={setViajeOpen}
        board={board}
        editing={editingViaje}
        onSaved={() => void load()}
      />
      <ModuloDialog
        open={moduloOpen}
        onOpenChange={setModuloOpen}
        board={board}
        editing={editingModulo}
        onSaved={() => void load()}
      />
      <TemaDialog
        open={temaOpen}
        onOpenChange={setTemaOpen}
        board={board}
        editing={editingTema}
        onSaved={() => void load()}
      />
      <CohorteDialog
        open={cohorteOpen}
        onOpenChange={setCohorteOpen}
        board={board}
        editing={editingCohorte}
        onSaved={() => void load()}
      />
    </div>
  );
}

function DashboardPanel({
  planning,
  loading,
  canEdit,
  applying,
  onRefresh,
  onApplyScenario,
}: {
  planning: PostgradosPlanning | null;
  loading: boolean;
  canEdit: boolean;
  applying: boolean;
  onRefresh: () => void;
  onApplyScenario: (id: string) => void;
}) {
  if (loading && !planning) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Calculando planificación…
      </div>
    );
  }
  if (!planning) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground">
        <Button variant="outline" onClick={onRefresh}>
          Cargar dashboard
        </Button>
      </div>
    );
  }
  const { kpis, alerts, conflicts, scenarios } = planning;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Viajes próximos', value: kpis.viajesProximos },
          { label: 'Viajes sin prácticas', value: kpis.viajesHuecos },
          { label: 'Sin fecha', value: kpis.sinFecha },
          { label: 'Sin viaje', value: kpis.sinViaje },
          { label: 'Conflictos', value: kpis.conflictos },
          { label: 'Aprovechamiento', value: `${kpis.aprovechamiento}%` },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-border bg-card px-3 py-2.5 dark:border-slate-700">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-lg font-semibold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>

      {alerts.length > 0 ? (
        <section className="rounded-xl border border-amber-300/60 bg-amber-50/60 p-3 dark:border-amber-700/50 dark:bg-amber-950/30">
          <header className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4" /> Alertas
          </header>
          <ul className="space-y-1 text-sm">
            {alerts.map((a, i) => (
              <li key={`${a.tipo}-${i}`} className="text-amber-950 dark:text-amber-100">
                <span className="text-xs uppercase tracking-wide opacity-70">[{a.severidad}] </span>
                {a.mensaje}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border dark:border-slate-700">
          <header className="flex items-center justify-between border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
            <span>Escenarios de fechas</span>
            <Button size="sm" variant="ghost" onClick={onRefresh} disabled={loading}>
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </Button>
          </header>
          <div className="space-y-3 p-3">
            {scenarios.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Crea viajes y prácticas sin fecha para generar escenarios.
              </p>
            ) : (
              scenarios.map((sc) => (
                <article key={sc.id} className="rounded-lg border border-border p-3 dark:border-slate-700">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold capitalize">{sc.id}</h4>
                      <p className="text-xs text-muted-foreground">{sc.label}</p>
                      <p className="mt-1 text-xs tabular-nums">
                        Cubiertas: {sc.cubiertas} · Pendientes: {sc.pendientes}
                      </p>
                    </div>
                    {canEdit ? (
                      <Button
                        size="sm"
                        disabled={applying || sc.cubiertas === 0}
                        onClick={() => onApplyScenario(sc.id)}
                      >
                        Aplicar
                      </Button>
                    ) : null}
                  </div>
                  {sc.asignaciones.length > 0 ? (
                    <ul className="mt-2 max-h-36 space-y-0.5 overflow-y-auto text-xs text-muted-foreground">
                      {sc.asignaciones.slice(0, 8).map((a) => (
                        <li key={`${sc.id}-${a.practicaId}`}>
                          • {a.fechaTentativa}: {a.practicaTitulo}
                          {a.postgradoTitulo ? ` (${a.postgradoTitulo})` : ''}
                        </li>
                      ))}
                      {sc.asignaciones.length > 8 ? (
                        <li>… y {sc.asignaciones.length - 8} más</li>
                      ) : null}
                    </ul>
                  ) : null}
                </article>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border dark:border-slate-700">
          <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
            Conflictos ({conflicts.length})
          </header>
          <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto dark:divide-slate-700">
            {conflicts.length === 0 ? (
              <li className="p-4 text-sm text-muted-foreground">Sin conflictos detectados.</li>
            ) : (
              conflicts.map((c, i) => (
                <li key={`${c.tipo}-${i}`} className="px-3 py-2.5 text-sm">
                  <div
                    className={cn(
                      'mb-0.5 text-xs font-semibold uppercase',
                      c.severidad === 'alta' ? 'text-destructive' : 'text-amber-700 dark:text-amber-300'
                    )}
                  >
                    {c.severidad} · {c.tipo}
                  </div>
                  <p>{c.mensaje}</p>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}

function practicaPayload(p: PostgradoPractica) {
  return {
    postgradoId: p.postgradoId,
    cohorteId: p.cohorteId,
    moduloId: p.moduloId,
    titulo: p.titulo,
    orden: p.orden,
    tags: p.tags,
    duracionHoras: p.duracionHoras,
    sede: p.sede,
    sala: p.sala,
    equipo: p.equipo,
    profesorId: p.profesorId,
    viajeId: p.viajeId,
    fechaTentativa: p.fechaTentativa,
    fechaFin: p.fechaFin,
    estado: p.estado,
    nota: p.nota,
  };
}

function PracticasTabla({
  rows,
  canEdit,
  canDelete,
  canReorder,
  onEdit,
  onDelete,
  onEstado,
  onReorder,
}: {
  rows: PostgradoPractica[];
  canEdit: boolean;
  canDelete: boolean;
  canReorder: boolean;
  onEdit: (p: PostgradoPractica) => void;
  onDelete: (p: PostgradoPractica) => void;
  onEstado: (p: PostgradoPractica, e: PracticaEstado) => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
}) {
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Sin prácticas aún.</p>;
  }

  // DnD por postgrado para no mezclar órdenes de distintos programas.
  const byPg = useMemo(() => {
    const map = new Map<string, PostgradoPractica[]>();
    for (const r of rows) {
      const list = map.get(r.postgradoId) ?? [];
      list.push(r);
      map.set(r.postgradoId, list);
    }
    return [...map.entries()];
  }, [rows]);

  return (
    <div className="space-y-4">
      {byPg.map(([pgId, list]) => (
        <div key={pgId} className="overflow-x-auto rounded-xl border border-border dark:border-slate-700">
          <div className="border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground dark:border-slate-700">
            {list[0]?.postgradoTitulo || 'Postgrado'} · arrastra para reordenar
          </div>
          <SortableList
            ids={list.map((r) => r.id)}
            disabled={!canReorder}
            onReorder={onReorder}
            className="divide-y divide-border dark:divide-slate-700"
          >
            {list.map((r) => (
              <SortableRow key={r.id} id={r.id} disabled={!canReorder} className="px-2 py-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.4fr_1fr_7rem_1fr_9rem_auto] sm:items-center">
                  <div>
                    <div className="text-xs text-muted-foreground">#{r.orden}</div>
                    <div className="font-medium text-sm">{r.titulo}</div>
                    <div className="text-xs text-muted-foreground">{r.tags || '—'}</div>
                  </div>
                  <div className="text-sm text-muted-foreground">{r.postgradoTitulo || '—'}</div>
                  <div className="text-sm tabular-nums">{r.fechaTentativa || 'Sin fecha'}</div>
                  <div className="text-sm">{r.profesorNombre || '—'}</div>
                  <div>
                    {canEdit ? (
                      <Select value={r.estado} onValueChange={(v) => onEstado(r, v as PracticaEstado)}>
                        <SelectTrigger className="h-8 w-[9rem]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PRACTICA_ESTADOS.map((e) => (
                            <SelectItem key={e} value={e}>
                              {PRACTICA_ESTADO_LABEL[e]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-sm">{PRACTICA_ESTADO_LABEL[r.estado]}</span>
                    )}
                  </div>
                  <div className="flex justify-end gap-1">
                    {canEdit ? (
                      <Button size="sm" variant="ghost" onClick={() => onEdit(r)}>
                        Editar
                      </Button>
                    ) : null}
                    {canDelete ? (
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onDelete(r)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </SortableRow>
            ))}
          </SortableList>
        </div>
      ))}
    </div>
  );
}

function PracticasKanban({
  rows,
  canEdit,
  onOpen,
  onEstado,
}: {
  rows: PostgradoPractica[];
  canEdit: boolean;
  onOpen: (p: PostgradoPractica) => void;
  onEstado: (p: PostgradoPractica, e: PracticaEstado) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
      {PRACTICA_ESTADOS.map((estado) => {
        const col = rows.filter((r) => r.estado === estado);
        return (
          <section key={estado} className="rounded-xl border border-border bg-muted/20 dark:border-slate-700">
            <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
              {PRACTICA_ESTADO_LABEL[estado]}{' '}
              <span className="text-muted-foreground">({col.length})</span>
            </header>
            <div className="space-y-2 p-2 min-h-[120px]">
              {col.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpen(p)}
                  className="w-full rounded-lg border border-border bg-card p-2.5 text-left text-sm shadow-sm transition hover:border-violet-400 dark:border-slate-700"
                >
                  <div className="font-medium leading-snug">{p.titulo}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{p.postgradoTitulo}</div>
                  <div className="mt-1 text-xs tabular-nums text-muted-foreground">
                    {p.fechaTentativa || 'Sin fecha'}
                  </div>
                  {canEdit && estado !== 'cerrada' ? (
                    <div className="mt-2 flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                      {PRACTICA_ESTADOS.filter((e) => e !== estado).slice(0, 2).map((e) => (
                        <Button
                          key={e}
                          size="sm"
                          variant="outline"
                          className="h-6 px-1.5 text-[10px]"
                          onClick={() => onEstado(p, e)}
                        >
                          → {PRACTICA_ESTADO_LABEL[e]}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PracticasGantt({
  rows,
  viajes,
}: {
  rows: PostgradoPractica[];
  viajes: PostgradosBoard['viajes'];
}) {
  const dated = rows.filter((r) => r.fechaTentativa);
  const range = useMemo(() => {
    const dates: Date[] = [];
    for (const r of dated) {
      dates.push(parseISO(r.fechaTentativa!));
      if (r.fechaFin) dates.push(parseISO(r.fechaFin));
    }
    for (const v of viajes) {
      dates.push(parseISO(v.fechaDesde), parseISO(v.fechaHasta));
    }
    if (dates.length === 0) {
      const today = new Date();
      return { start: today, end: addDays(today, 60), days: 60 };
    }
    const start = minDate(dates);
    const end = maxDate([...dates, addDays(minDate(dates), 30)]);
    return { start, end, days: Math.max(30, differenceInCalendarDays(end, start) + 1) };
  }, [dated, viajes]);

  if (dated.length === 0 && viajes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Asigna fechas tentativas a prácticas o crea viajes para ver el Gantt.
      </p>
    );
  }

  const width = Math.max(720, range.days * 18);

  return (
    <div className="overflow-x-auto rounded-xl border border-border dark:border-slate-700">
      <div className="min-w-full p-3" style={{ width }}>
        <div className="mb-2 flex gap-2 text-xs text-muted-foreground">
          <span>{format(range.start, 'dd/MM/yyyy')}</span>
          <span className="ml-auto">{format(range.end, 'dd/MM/yyyy')}</span>
        </div>
        <div className="relative mb-4 h-8 rounded bg-violet-500/15">
          {viajes.map((v) => {
            const left = (differenceInCalendarDays(parseISO(v.fechaDesde), range.start) / range.days) * 100;
            const span =
              (differenceInCalendarDays(parseISO(v.fechaHasta), parseISO(v.fechaDesde)) + 1) / range.days * 100;
            return (
              <div
                key={v.id}
                className="absolute top-1 h-6 truncate rounded bg-violet-600/80 px-2 text-[11px] leading-6 text-white"
                style={{ left: `${Math.max(0, left)}%`, width: `${Math.max(2, span)}%` }}
                title={`${v.profesorNombre}: ${v.fechaDesde} → ${v.fechaHasta}`}
              >
                {v.profesorNombre || 'Viaje'}
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          {dated.map((p) => {
            const start = parseISO(p.fechaTentativa!);
            const end = p.fechaFin ? parseISO(p.fechaFin) : addDays(start, Math.max(0, Math.ceil((p.duracionHoras || 8) / 8) - 1));
            const left = (differenceInCalendarDays(start, range.start) / range.days) * 100;
            const span = (differenceInCalendarDays(end, start) + 1) / range.days * 100;
            return (
              <div key={p.id} className="grid grid-cols-[10rem_1fr] items-center gap-2 text-sm">
                <div className="truncate text-xs font-medium">{p.titulo}</div>
                <div className="relative h-7 rounded bg-muted/40">
                  <div
                    className={cn(
                      'absolute top-0.5 h-6 truncate rounded px-2 text-[11px] leading-6 text-white',
                      p.estado === 'confirmada' ? 'bg-emerald-600' : 'bg-sky-600'
                    )}
                    style={{ left: `${Math.max(0, left)}%`, width: `${Math.max(2, span)}%` }}
                  >
                    {p.postgradoTitulo || ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ProgramasPanel({
  board,
  canEdit,
  canDelete,
  onEditPrograma,
  onEditCohorte,
  onEditModulo,
  onEditTema,
  onReload,
}: {
  board: PostgradosBoard;
  canEdit: boolean;
  canDelete: boolean;
  onEditPrograma: (p: PostgradoPrograma) => void;
  onEditCohorte: (c: PostgradoCohorte) => void;
  onEditModulo: (m: PostgradoModulo) => void;
  onEditTema: (t: PostgradoTema) => void;
  onReload: () => void;
}) {
  if (board.programas.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Crea el primer postgrado.</p>;
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {board.programas.map((pg) => {
        const mods = board.modulos
          .filter((m) => m.postgradoId === pg.id)
          .sort((a, b) => a.orden - b.orden || Number(a.id) - Number(b.id));
        const cohortes = board.cohortes.filter((c) => c.postgradoId === pg.id);
        return (
          <article key={pg.id} className="rounded-xl border border-border bg-card p-4 dark:border-slate-700">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{pg.titulo}</h3>
                <p className="text-xs text-muted-foreground">
                  {[pg.codigo, pg.sede, pg.estado].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex gap-1">
                {canEdit ? (
                  <Button size="sm" variant="ghost" onClick={() => onEditPrograma(pg)}>
                    Editar
                  </Button>
                ) : null}
                {canDelete ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () => {
                      if (!window.confirm(`¿Eliminar postgrado «${pg.titulo}» y su contenido?`)) return;
                      try {
                        await deletePrograma(pg.id);
                        toast.success('Postgrado eliminado');
                        onReload();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            </div>
            {cohortes.length > 0 ? (
              <div className="mt-3 space-y-1 border-t border-border pt-3 dark:border-slate-700">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cohortes</p>
                {cohortes.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {c.nombre}
                      {c.anio ? ` · ${c.anio}` : ''}
                      {c.fechaInicio ? ` · ${c.fechaInicio}` : ''}
                    </span>
                    {canEdit ? (
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => onEditCohorte(c)}>
                        Editar
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mt-3 space-y-2 border-t border-border pt-3 dark:border-slate-700">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Módulos y temas (arrastra para ordenar)
              </p>
              {mods.length === 0 ? (
                <p className="text-xs text-muted-foreground">Sin módulos. Agrega el orden del plan.</p>
              ) : (
                <MultiSortableRoot disabled={!canEdit} className="space-y-2">
                  <SortableGroup
                    groupId={`mods-${pg.id}`}
                    ids={mods.map((m) => m.id)}
                    onReorder={async (orderedIds) => {
                      try {
                        await reorderPostgradosItems('modulo', orderedIds);
                        toast.success('Orden de módulos actualizado');
                        onReload();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : 'No se pudo reordenar');
                        throw e;
                      }
                    }}
                    className="space-y-2"
                  >
                    {mods.map((m) => {
                      const temas = board.temas
                        .filter((t) => t.moduloId === m.id)
                        .sort((a, b) => a.orden - b.orden || Number(a.id) - Number(b.id));
                      return (
                        <div key={m.id} className="rounded-lg border border-border p-2 dark:border-slate-700">
                          <SortableRow id={m.id} disabled={!canEdit}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-medium">
                                <span className="text-violet-700 dark:text-violet-300">{m.orden}. </span>
                                {m.titulo}
                              </div>
                              <div className="flex shrink-0 gap-1">
                                {canEdit ? (
                                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => onEditModulo(m)}>
                                    Editar
                                  </Button>
                                ) : null}
                                {canDelete ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-destructive"
                                    onClick={async () => {
                                      if (!window.confirm(`¿Eliminar módulo «${m.titulo}» y sus temas?`)) return;
                                      try {
                                        await deleteModulo(m.id);
                                        toast.success('Módulo eliminado');
                                        onReload();
                                      } catch (e) {
                                        toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
                                      }
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          </SortableRow>
                          {temas.length > 0 ? (
                            <SortableGroup
                              groupId={`temas-${m.id}`}
                              ids={temas.map((t) => t.id)}
                              className="mt-2 space-y-1 border-t border-dashed border-border pt-2 dark:border-slate-700"
                              onReorder={async (orderedIds) => {
                                try {
                                  await reorderPostgradosItems('tema', orderedIds);
                                  toast.success('Orden de temas actualizado');
                                  onReload();
                                } catch (e) {
                                  toast.error(e instanceof Error ? e.message : 'No se pudo reordenar');
                                  throw e;
                                }
                              }}
                            >
                              <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">
                                Temas teóricos
                              </p>
                              {temas.map((t) => (
                                <SortableRow key={t.id} id={t.id} disabled={!canEdit} className="rounded bg-muted/30 px-1 py-0.5">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span>
                                      <span className="font-semibold text-violet-700 dark:text-violet-300">
                                        {t.orden}.{' '}
                                      </span>
                                      {t.titulo}
                                    </span>
                                    <div className="flex gap-1">
                                      {canEdit ? (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 px-1.5 text-[10px]"
                                          onClick={() => onEditTema(t)}
                                        >
                                          Editar
                                        </Button>
                                      ) : null}
                                      {canDelete ? (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 px-1.5 text-destructive"
                                          onClick={async () => {
                                            if (!window.confirm(`¿Eliminar tema «${t.titulo}»?`)) return;
                                            try {
                                              await deleteTema(t.id);
                                              toast.success('Tema eliminado');
                                              onReload();
                                            } catch (e) {
                                              toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
                                            }
                                          }}
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </Button>
                                      ) : null}
                                    </div>
                                  </div>
                                </SortableRow>
                              ))}
                            </SortableGroup>
                          ) : (
                            <p className="mt-1 text-[11px] text-muted-foreground">Sin temas teóricos.</p>
                          )}
                        </div>
                      );
                    })}
                  </SortableGroup>
                </MultiSortableRoot>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function ViajesPanel({
  board,
  canEdit,
  onEditProfesor,
  onEditViaje,
}: {
  board: PostgradosBoard;
  canEdit: boolean;
  onEditProfesor: (p: PostgradoProfesor) => void;
  onEditViaje: (v: PostgradoViaje) => void;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-border dark:border-slate-700">
        <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
          Profesores visitantes
        </header>
        <ul className="divide-y divide-border dark:divide-slate-700">
          {board.profesores.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">Sin profesores.</li>
          ) : (
            board.profesores.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-2 px-3 py-2.5 text-sm">
                <div>
                  <div className="font-medium">{p.nombre}</div>
                  <div className="text-xs text-muted-foreground">
                    {[p.especialidad, p.paisOrigen].filter(Boolean).join(' · ') || '—'}
                  </div>
                </div>
                {canEdit ? (
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => onEditProfesor(p)}>
                    Editar
                  </Button>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>
      <section className="rounded-xl border border-border dark:border-slate-700">
        <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
          Ventanas de viaje
        </header>
        <ul className="divide-y divide-border dark:divide-slate-700">
          {board.viajes.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">Sin viajes cargados.</li>
          ) : (
            board.viajes.map((v) => (
              <li key={v.id} className="flex items-start justify-between gap-2 px-3 py-2.5 text-sm">
                <div>
                  <div className="font-medium">{v.profesorNombre || 'Profesor'}</div>
                  <div className="text-xs tabular-nums text-muted-foreground">
                    {v.fechaDesde} → {v.fechaHasta} · {v.estado}
                    {v.sedes ? ` · ${v.sedes}` : ''}
                  </div>
                </div>
                {canEdit ? (
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => onEditViaje(v)}>
                    Editar
                  </Button>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}

function SimilitudPanel({
  pairs,
  recs,
  canEdit,
  applying,
  onApplyRec,
}: {
  pairs: SimilarityPair[];
  recs: SimilarityRecommendation[];
  canEdit: boolean;
  applying: boolean;
  onApplyRec: (viajeId: string, practicaIds: string[]) => void;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-border dark:border-slate-700">
        <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
          Prácticas similares entre postgrados
        </header>
        <ul className="divide-y divide-border dark:divide-slate-700">
          {pairs.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">
              Aún no hay pares con similitud alta. Usa tags compartidos (ej. ecografía, cirugía).
            </li>
          ) : (
            pairs.slice(0, 15).map((pair, i) => (
              <li key={`${pair.a.id}-${pair.b.id}-${i}`} className="px-3 py-2.5 text-sm">
                <div className="mb-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  Similitud {pair.score}%
                </div>
                <div>
                  <span className="font-medium">{pair.a.titulo}</span>
                  <span className="text-muted-foreground"> ({pair.a.postgradoTitulo})</span>
                </div>
                <div>
                  <span className="font-medium">{pair.b.titulo}</span>
                  <span className="text-muted-foreground"> ({pair.b.postgradoTitulo})</span>
                </div>
              </li>
            ))
          )}
        </ul>
      </section>
      <section className="rounded-xl border border-border dark:border-slate-700">
        <header className="border-b border-border px-3 py-2 text-sm font-semibold dark:border-slate-700">
          Fechas tentativas por viaje
        </header>
        <ul className="divide-y divide-border dark:divide-slate-700">
          {recs.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">
              Crea ventanas de viaje de profesores para recibir recomendaciones.
            </li>
          ) : (
            recs.map((r) => (
              <li key={r.viaje.id} className="px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">{r.mensaje}</p>
                  {canEdit && r.sugeridas.length > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7"
                      disabled={applying}
                      onClick={() =>
                        onApplyRec(
                          r.viaje.id,
                          r.sugeridas.slice(0, 5).map((s) => s.practica.id)
                        )
                      }
                    >
                      Aplicar top 5
                    </Button>
                  ) : null}
                </div>
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {r.sugeridas.slice(0, 5).map((s) => (
                    <li key={s.practica.id}>
                      • {s.practica.titulo} ({s.practica.postgradoTitulo}) — fit {s.fit}
                    </li>
                  ))}
                </ul>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function ProgramaDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: PostgradoPrograma | null;
  onSaved: () => void;
}) {
  const [titulo, setTitulo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [sede, setSede] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitulo(editing?.titulo ?? '');
    setCodigo(editing?.codigo ?? '');
    setSede(editing?.sede ?? '');
    setDescripcion(editing?.descripcion ?? '');
  }, [open, editing]);

  const save = async () => {
    setBusy(true);
    try {
      await savePrograma(editing?.id ?? null, { titulo, codigo, sede, descripcion, estado: 'activo' });
      toast.success(editing ? 'Postgrado actualizado' : 'Postgrado creado');
      onOpenChange(false);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar postgrado' : 'Nuevo postgrado'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Código">
              <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} />
            </Field>
            <Field label="Sede base">
              <Input value={sede} onChange={(e) => setSede(e.target.value)} />
            </Field>
          </div>
          <Field label="Descripción">
            <Textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={3} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={busy || !titulo.trim()}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PracticaDialog({
  open,
  onOpenChange,
  editing,
  board,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: PostgradoPractica | null;
  board: PostgradosBoard;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    postgradoId: '',
    moduloId: '',
    titulo: '',
    tags: '',
    duracionHoras: '',
    sede: '',
    profesorId: '',
    viajeId: '',
    fechaTentativa: '',
    estado: 'idea' as PracticaEstado,
    nota: '',
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      postgradoId: editing?.postgradoId ?? board.programas[0]?.id ?? '',
      moduloId: editing?.moduloId ?? '',
      titulo: editing?.titulo ?? '',
      tags: editing?.tags ?? '',
      duracionHoras: editing?.duracionHoras != null ? String(editing.duracionHoras) : '',
      sede: editing?.sede ?? '',
      profesorId: editing?.profesorId ?? '',
      viajeId: editing?.viajeId ?? '',
      fechaTentativa: editing?.fechaTentativa ?? '',
      estado: editing?.estado ?? 'idea',
      nota: editing?.nota ?? '',
    });
  }, [open, editing, board.programas]);

  const mods = board.modulos.filter((m) => m.postgradoId === form.postgradoId);

  const save = async () => {
    setBusy(true);
    try {
      await savePractica(editing?.id ?? null, {
        postgradoId: form.postgradoId,
        moduloId: form.moduloId || null,
        titulo: form.titulo,
        tags: form.tags || null,
        duracionHoras: form.duracionHoras === '' ? null : Number(form.duracionHoras),
        sede: form.sede || null,
        profesorId: form.profesorId || null,
        viajeId: form.viajeId || null,
        fechaTentativa: form.fechaTentativa || null,
        estado: form.estado,
        nota: form.nota || null,
      });
      toast.success(editing ? 'Práctica actualizada' : 'Práctica creada');
      onOpenChange(false);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar práctica' : 'Nueva práctica presencial'}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Postgrado">
            <Select value={form.postgradoId} onValueChange={(v) => setForm((f) => ({ ...f, postgradoId: v, moduloId: '' }))}>
              <SelectTrigger>
                <SelectValue placeholder="Programa" />
              </SelectTrigger>
              <SelectContent>
                {board.programas.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Módulo (opcional)">
            <Select
              value={form.moduloId || '__none__'}
              onValueChange={(v) => setForm((f) => ({ ...f, moduloId: v === '__none__' ? '' : v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sin módulo</SelectItem>
                {mods.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.orden}. {m.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Título">
            <Input value={form.titulo} onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))} />
          </Field>
          <Field label="Tags (similitud)">
            <Input
              value={form.tags}
              onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
              placeholder="ecografía, cirugía blanda, endodoncia"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Horas">
              <Input
                value={form.duracionHoras}
                onChange={(e) => setForm((f) => ({ ...f, duracionHoras: e.target.value }))}
                inputMode="decimal"
              />
            </Field>
            <Field label="Fecha tentativa">
              <Input
                type="date"
                value={form.fechaTentativa}
                onChange={(e) => setForm((f) => ({ ...f, fechaTentativa: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Sede">
            <Input value={form.sede} onChange={(e) => setForm((f) => ({ ...f, sede: e.target.value }))} />
          </Field>
          <Field label="Profesor">
            <Select
              value={form.profesorId || '__none__'}
              onValueChange={(v) => setForm((f) => ({ ...f, profesorId: v === '__none__' ? '' : v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sin asignar</SelectItem>
                {board.profesores.filter((p) => p.activo).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Viaje">
            <Select
              value={form.viajeId || '__none__'}
              onValueChange={(v) => setForm((f) => ({ ...f, viajeId: v === '__none__' ? '' : v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sin viaje</SelectItem>
                {board.viajes.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.profesorNombre} · {v.fechaDesde}→{v.fechaHasta}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Estado">
            <Select value={form.estado} onValueChange={(v) => setForm((f) => ({ ...f, estado: v as PracticaEstado }))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRACTICA_ESTADOS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {PRACTICA_ESTADO_LABEL[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nota">
            <Textarea value={form.nota} onChange={(e) => setForm((f) => ({ ...f, nota: e.target.value }))} rows={2} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={busy || !form.titulo.trim() || !form.postgradoId}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProfesorDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: PostgradoProfesor | null;
  onSaved: () => void;
}) {
  const [nombre, setNombre] = useState('');
  const [especialidad, setEspecialidad] = useState('');
  const [paisOrigen, setPais] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNombre(editing?.nombre ?? '');
    setEspecialidad(editing?.especialidad ?? '');
    setPais(editing?.paisOrigen ?? '');
  }, [open, editing]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar profesor' : 'Nuevo profesor visitante'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Nombre">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Field>
          <Field label="Especialidad">
            <Input value={especialidad} onChange={(e) => setEspecialidad(e.target.value)} />
          </Field>
          <Field label="País de origen">
            <Input value={paisOrigen} onChange={(e) => setPais(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !nombre.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await saveProfesor(editing?.id ?? null, {
                  nombre,
                  especialidad,
                  paisOrigen,
                  activo: editing?.activo ?? true,
                });
                toast.success(editing ? 'Profesor actualizado' : 'Profesor creado');
                onOpenChange(false);
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ViajeDialog({
  open,
  onOpenChange,
  board,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  board: PostgradosBoard;
  editing: PostgradoViaje | null;
  onSaved: () => void;
}) {
  const [profesorId, setProfesorId] = useState('');
  const [fechaDesde, setDesde] = useState('');
  const [fechaHasta, setHasta] = useState('');
  const [sedes, setSedes] = useState('');
  const [estado, setEstado] = useState('tentativa');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProfesorId(editing?.profesorId ?? board.profesores[0]?.id ?? '');
    setDesde(editing?.fechaDesde ?? '');
    setHasta(editing?.fechaHasta ?? '');
    setSedes(editing?.sedes ?? '');
    setEstado(editing?.estado ?? 'tentativa');
  }, [open, editing, board.profesores]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar viaje' : 'Nueva ventana de viaje'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Profesor">
            <Select value={profesorId} onValueChange={setProfesorId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {board.profesores.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Desde">
              <Input type="date" value={fechaDesde} onChange={(e) => setDesde(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <Input type="date" value={fechaHasta} onChange={(e) => setHasta(e.target.value)} />
            </Field>
          </div>
          <Field label="Sedes">
            <Input value={sedes} onChange={(e) => setSedes(e.target.value)} placeholder="Lima, Arequipa…" />
          </Field>
          <Field label="Estado">
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['tentativa', 'confirmada', 'cancelada', 'cerrada'] as const).map((e) => (
                  <SelectItem key={e} value={e}>
                    {e}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !profesorId || !fechaDesde || !fechaHasta}
            onClick={async () => {
              setBusy(true);
              try {
                await saveViaje(editing?.id ?? null, {
                  profesorId,
                  fechaDesde,
                  fechaHasta,
                  sedes,
                  estado,
                });
                toast.success(editing ? 'Viaje actualizado' : 'Viaje creado');
                onOpenChange(false);
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CohorteDialog({
  open,
  onOpenChange,
  board,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  board: PostgradosBoard;
  editing: PostgradoCohorte | null;
  onSaved: () => void;
}) {
  const [postgradoId, setPg] = useState('');
  const [nombre, setNombre] = useState('');
  const [anio, setAnio] = useState(String(new Date().getFullYear()));
  const [fechaInicio, setInicio] = useState('');
  const [fechaFin, setFin] = useState('');
  const [cupos, setCupos] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPg(editing?.postgradoId ?? board.programas[0]?.id ?? '');
    setNombre(editing?.nombre ?? '');
    setAnio(editing?.anio != null ? String(editing.anio) : String(new Date().getFullYear()));
    setInicio(editing?.fechaInicio ?? '');
    setFin(editing?.fechaFin ?? '');
    setCupos(editing?.cupos != null ? String(editing.cupos) : '');
  }, [open, editing, board.programas]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cohorte' : 'Nueva cohorte / edición'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Postgrado">
            <Select value={postgradoId} onValueChange={setPg}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {board.programas.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nombre">
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Edición 2026-A" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Año">
              <Input value={anio} onChange={(e) => setAnio(e.target.value)} inputMode="numeric" />
            </Field>
            <Field label="Cupos">
              <Input value={cupos} onChange={(e) => setCupos(e.target.value)} inputMode="numeric" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Inicio">
              <Input type="date" value={fechaInicio} onChange={(e) => setInicio(e.target.value)} />
            </Field>
            <Field label="Fin">
              <Input type="date" value={fechaFin} onChange={(e) => setFin(e.target.value)} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !nombre.trim() || !postgradoId}
            onClick={async () => {
              setBusy(true);
              try {
                await saveCohorte(editing?.id ?? null, {
                  postgradoId,
                  nombre,
                  anio: anio === '' ? null : Number(anio),
                  fechaInicio: fechaInicio || null,
                  fechaFin: fechaFin || null,
                  cupos: cupos === '' ? null : Number(cupos),
                  estado: editing?.estado ?? 'activo',
                });
                toast.success(editing ? 'Cohorte actualizada' : 'Cohorte creada');
                onOpenChange(false);
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ModuloDialog({
  open,
  onOpenChange,
  board,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  board: PostgradosBoard;
  editing: PostgradoModulo | null;
  onSaved: () => void;
}) {
  const [postgradoId, setPg] = useState('');
  const [titulo, setTitulo] = useState('');
  const [orden, setOrden] = useState('1');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const pg = editing?.postgradoId ?? board.programas[0]?.id ?? '';
    setPg(pg);
    setTitulo(editing?.titulo ?? '');
    if (editing) {
      setOrden(String(editing.orden || 1));
    } else {
      const siblings = board.modulos.filter((m) => m.postgradoId === pg);
      const next = siblings.reduce((max, m) => Math.max(max, m.orden || 0), 0) + 1;
      setOrden(String(next));
    }
  }, [open, editing, board.programas, board.modulos]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar módulo' : 'Nuevo módulo (orden del plan)'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Postgrado">
            <Select
              value={postgradoId}
              onValueChange={(v) => {
                setPg(v);
                if (!editing) {
                  const siblings = board.modulos.filter((m) => m.postgradoId === v);
                  const next = siblings.reduce((max, m) => Math.max(max, m.orden || 0), 0) + 1;
                  setOrden(String(next));
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {board.programas.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.titulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Título">
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
          <Field label="Orden">
            <Input value={orden} onChange={(e) => setOrden(e.target.value)} inputMode="numeric" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !titulo.trim() || !postgradoId}
            onClick={async () => {
              setBusy(true);
              try {
                await saveModulo(editing?.id ?? null, {
                  postgradoId,
                  titulo,
                  orden: Math.max(1, Number(orden) || 1),
                });
                toast.success(editing ? 'Módulo actualizado' : 'Módulo creado');
                onOpenChange(false);
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemaDialog({
  open,
  onOpenChange,
  board,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  board: PostgradosBoard;
  editing: PostgradoTema | null;
  onSaved: () => void;
}) {
  const [moduloId, setModuloId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [orden, setOrden] = useState('1');
  const [enlaceExterno, setEnlace] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const mid = editing?.moduloId ?? board.modulos[0]?.id ?? '';
    setModuloId(mid);
    setTitulo(editing?.titulo ?? '');
    setEnlace(editing?.enlaceExterno ?? '');
    if (editing) {
      setOrden(String(editing.orden || 1));
    } else {
      const siblings = board.temas.filter((t) => t.moduloId === mid);
      const next = siblings.reduce((max, t) => Math.max(max, t.orden || 0), 0) + 1;
      setOrden(String(next));
    }
  }, [open, editing, board.modulos, board.temas]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar tema teórico' : 'Nuevo tema teórico'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Módulo">
            <Select
              value={moduloId}
              onValueChange={(v) => {
                setModuloId(v);
                if (!editing) {
                  const siblings = board.temas.filter((t) => t.moduloId === v);
                  const next = siblings.reduce((max, t) => Math.max(max, t.orden || 0), 0) + 1;
                  setOrden(String(next));
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {board.modulos
                  .slice()
                  .sort((a, b) => a.orden - b.orden)
                  .map((m) => {
                    const pg = board.programas.find((p) => p.id === m.postgradoId);
                    return (
                      <SelectItem key={m.id} value={m.id}>
                        {pg?.titulo}: {m.orden}. {m.titulo}
                      </SelectItem>
                    );
                  })}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Tema">
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
          <Field label="Orden">
            <Input value={orden} onChange={(e) => setOrden(e.target.value)} inputMode="numeric" />
          </Field>
          <Field label="Enlace al sistema teórico (opcional)">
            <Input value={enlaceExterno} onChange={(e) => setEnlace(e.target.value)} placeholder="https://…" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !titulo.trim() || !moduloId}
            onClick={async () => {
              setBusy(true);
              try {
                await saveTema(editing?.id ?? null, {
                  moduloId,
                  titulo,
                  tipo: 'teorico',
                  enlaceExterno,
                  orden: Math.max(1, Number(orden) || 1),
                });
                toast.success(editing ? 'Tema actualizado' : 'Tema creado');
                onOpenChange(false);
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
  DescuentoClinicaEstado,
  DescuentoClinicaSolicitud,
  DescuentoClinicaStats,
  DescuentoClinicaTipo,
} from '../../types/descuentosClinica';
import {
  deleteDescuentoClinica,
  fetchDescuentoClinicaPhoto,
  fetchDescuentosClinicaStats,
  listDescuentosClinica,
  reviewDescuentoClinica,
} from '../../utils/descuentosClinicaApi';
import {
  DESC_ESTADO_LABEL,
  DESC_ESTADO_TONE,
  DESC_TIPO_LABEL,
} from '../../utils/descuentosClinicaLabels';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';
import { DescuentoBeneficiosPanel } from './DescuentoBeneficiosPanel';
import { DescuentoInfluencersPanel } from './DescuentoInfluencersPanel';
import { DescuentoSolicitudDialog } from './DescuentoSolicitudDialog';

export type DescuentosClinicaModuleProps = {
  sedes?: string[];
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canReview?: boolean;
  canConfigure?: boolean;
};

const ALL = '__all__';

function EstadoBadge({ estado }: { estado: DescuentoClinicaEstado }) {
  return (
    <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium', DESC_ESTADO_TONE[estado])}>
      {DESC_ESTADO_LABEL[estado]}
    </span>
  );
}

function formatPct(n: number | null | undefined) {
  if (n == null) return '—';
  return `${n.toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`;
}

export function DescuentosClinicaModule({
  sedes = [],
  canAdd = false,
  canEdit = false,
  canDelete = false,
  canReview = false,
  canConfigure = false,
}: DescuentosClinicaModuleProps) {
  const [tab, setTab] = useState(canReview ? 'pendientes' : 'beneficios');
  const [items, setItems] = useState<DescuentoClinicaSolicitud[]>([]);
  const [stats, setStats] = useState<DescuentoClinicaStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [grupo, setGrupo] = useState<string>(ALL);
  const [estado, setEstado] = useState<string>(ALL);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogTipo, setDialogTipo] = useState<DescuentoClinicaTipo>('amigo_familiar');
  const [editing, setEditing] = useState<DescuentoClinicaSolicitud | null>(null);
  const [reviewing, setReviewing] = useState<DescuentoClinicaSolicitud | null>(null);
  const [photoOf, setPhotoOf] = useState<{ id: string; dataUrl: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([listDescuentosClinica({}), fetchDescuentosClinicaStats()]);
      setItems(list);
      setStats(st);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar Descuentos Clínica.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((i) => {
      if (grupo === 'amigos' && i.tipo !== 'amigo_familiar') return false;
      if (grupo === 'colaboradores' && i.tipo !== 'colaborador' && i.tipo !== 'excolaborador') return false;
      if (grupo === 'influencers' && i.tipo !== 'influencer') return false;
      if (estado !== ALL && i.estado !== estado) return false;
      if (!term) return true;
      return [
        i.propietarioNombre,
        i.documento,
        i.telefono,
        i.mascotaNombre,
        i.invitanteNombre,
        i.colaboradorNombre,
        i.planNombre,
        i.beneficiosTexto,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [items, q, grupo, estado]);

  const pendientes = useMemo(() => filtered.filter((i) => i.estado === 'pendiente'), [filtered]);
  const aprobados = useMemo(
    () => filtered.filter((i) => i.estado === 'aprobado' && i.tipo !== 'influencer'),
    [filtered]
  );

  const openCreate = (tipo: DescuentoClinicaTipo = 'amigo_familiar') => {
    setEditing(null);
    setDialogTipo(tipo);
    setDialogOpen(true);
  };

  const openEdit = (row: DescuentoClinicaSolicitud) => {
    setEditing(row);
    setDialogTipo(row.tipo);
    setDialogOpen(true);
  };

  const remove = async (row: DescuentoClinicaSolicitud) => {
    if (!window.confirm(`¿Eliminar la solicitud de ${row.propietarioNombre}?`)) return;
    try {
      await deleteDescuentoClinica(row.id);
      toast.success('Solicitud eliminada');
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  const showPhoto = async (row: DescuentoClinicaSolicitud) => {
    if (!row.hasPhoto) {
      toast.message('Sin foto adjunta');
      return;
    }
    try {
      const p = await fetchDescuentoClinicaPhoto(row.id);
      setPhotoOf({ id: row.id, dataUrl: p.dataUrl });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar la foto.');
    }
  };

  if (loading && items.length === 0) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando Descuentos Clínica…
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <p>{error}</p>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw className="mr-1 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm dark:border-slate-700">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-teal-600 dark:text-teal-300">
            <Percent className="h-5 w-5 shrink-0" />
            <span className="text-sm font-medium">Gestión · Clínica</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Descuentos Clínica</h2>
          <p className="max-w-2xl text-sm text-muted-foreground hidden sm:block">
            Recepción registra amigos/familiares y colaboradores. Gerencia o Auditoría aprueba. El counter solo aplica
            descuentos aprobados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Actualizar</span>
          </Button>
          {canAdd ? (
            <Button size="sm" onClick={() => openCreate('amigo_familiar')}>
              <Plus className="h-4 w-4 mr-1" /> Nueva solicitud
            </Button>
          ) : null}
        </div>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: 'Pendientes', value: stats.pendientes },
            { label: 'Aprobados', value: stats.aprobados },
            { label: 'Amigos / familiares', value: stats.amigos },
            { label: 'Colaboradores', value: stats.colaboradores },
            { label: 'Influencers', value: stats.influencers ?? 0 },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-border bg-card px-3 py-2.5 dark:border-slate-700">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="text-lg font-semibold tabular-nums">{k.value}</p>
            </div>
          ))}
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="beneficios">Beneficios</TabsTrigger>
          <TabsTrigger value="influencers">
            Influencers{stats ? ` (${stats.influencers ?? 0})` : ''}
          </TabsTrigger>
          <TabsTrigger value="consulta">Consulta counter</TabsTrigger>
          {canReview ? (
            <TabsTrigger value="pendientes">
              Pendientes{stats ? ` (${stats.pendientes})` : ''}
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="todas">Solicitudes</TabsTrigger>
        </TabsList>

        <TabsContent value="beneficios" className="mt-3">
          <DescuentoBeneficiosPanel canConfigure={canConfigure} />
        </TabsContent>

        <TabsContent value="influencers" className="mt-3">
          <DescuentoInfluencersPanel
            items={items}
            canConfigure={canConfigure}
            onCreate={() => openCreate('influencer')}
            onEdit={openEdit}
            onDelete={(r) => void remove(r)}
          />
        </TabsContent>

        <TabsContent value="consulta" className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            Solo descuentos <strong>aprobados</strong>. Busca por DNI o teléfono antes de aplicar el descuento en caja.
          </p>
          <FiltrosBusqueda q={q} setQ={setQ} grupo={grupo} setGrupo={setGrupo} estado={estado} setEstado={setEstado} />
          <SolicitudTable
            rows={aprobados}
            canEdit={false}
            canDelete={false}
            canReview={canReview}
            onEdit={openEdit}
            onDelete={(r) => void remove(r)}
            onReview={setReviewing}
            onPhoto={(r) => void showPhoto(r)}
            empty={q.trim() ? 'Sin descuentos aprobados para esa búsqueda.' : 'Escribe DNI o teléfono para consultar.'}
            highlightApproved
          />
        </TabsContent>

        {canReview ? (
          <TabsContent value="pendientes" className="mt-3 space-y-3">
            <FiltrosBusqueda q={q} setQ={setQ} grupo={grupo} setGrupo={setGrupo} estado={estado} setEstado={setEstado} />
            <SolicitudTable
              rows={pendientes}
              canEdit={canEdit}
              canDelete={canDelete}
              canReview={canReview}
              onEdit={openEdit}
              onDelete={(r) => void remove(r)}
              onReview={setReviewing}
              onPhoto={(r) => void showPhoto(r)}
              empty="No hay solicitudes pendientes."
            />
          </TabsContent>
        ) : null}

        <TabsContent value="todas" className="mt-3 space-y-3">
          <FiltrosBusqueda q={q} setQ={setQ} grupo={grupo} setGrupo={setGrupo} estado={estado} setEstado={setEstado} />
          <SolicitudTable
            rows={filtered.filter((i) => i.tipo !== 'influencer')}
            canEdit={canEdit}
            canDelete={canDelete}
            canReview={canReview}
            onEdit={openEdit}
            onDelete={(r) => void remove(r)}
            onReview={setReviewing}
            onPhoto={(r) => void showPhoto(r)}
            empty="Sin solicitudes."
          />
        </TabsContent>
      </Tabs>

      <DescuentoSolicitudDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        sedes={sedes}
        defaultSede={sedes[0] ?? ''}
        defaultTipo={dialogTipo}
        allowInfluencer={canConfigure}
        onSaved={() => void load()}
      />

      <ReviewDialog
        solicitud={reviewing}
        onOpenChange={(v) => !v && setReviewing(null)}
        onDone={() => {
          setReviewing(null);
          void load();
        }}
      />

      <Dialog open={!!photoOf} onOpenChange={(v) => !v && setPhotoOf(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Foto de la mascota</DialogTitle>
          </DialogHeader>
          {photoOf ? (
            <img src={photoOf.dataUrl} alt="Mascota" className="max-h-[70vh] w-full rounded-lg object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FiltrosBusqueda({
  q,
  setQ,
  grupo,
  setGrupo,
  estado,
  setEstado,
}: {
  q: string;
  setQ: (v: string) => void;
  grupo: string;
  setGrupo: (v: string) => void;
  estado: string;
  setEstado: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-[12rem] flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Buscar DNI, teléfono, mascota, propietario…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Select value={grupo} onValueChange={setGrupo}>
        <SelectTrigger className="w-[11rem]">
          <SelectValue placeholder="Grupo" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos los programas</SelectItem>
          <SelectItem value="amigos">Amigos / familiares</SelectItem>
          <SelectItem value="colaboradores">Colaboradores</SelectItem>
          <SelectItem value="influencers">Influencers</SelectItem>
        </SelectContent>
      </Select>
      <Select value={estado} onValueChange={setEstado}>
        <SelectTrigger className="w-[10rem]">
          <SelectValue placeholder="Estado" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos los estados</SelectItem>
          {(Object.keys(DESC_ESTADO_LABEL) as DescuentoClinicaEstado[]).map((e) => (
            <SelectItem key={e} value={e}>
              {DESC_ESTADO_LABEL[e]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SolicitudTable({
  rows,
  canEdit,
  canDelete,
  canReview,
  onEdit,
  onDelete,
  onReview,
  onPhoto,
  empty,
  highlightApproved,
}: {
  rows: DescuentoClinicaSolicitud[];
  canEdit: boolean;
  canDelete: boolean;
  canReview: boolean;
  onEdit: (r: DescuentoClinicaSolicitud) => void;
  onDelete: (r: DescuentoClinicaSolicitud) => void;
  onReview: (r: DescuentoClinicaSolicitud) => void;
  onPhoto: (r: DescuentoClinicaSolicitud) => void;
  empty: string;
  highlightApproved?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border dark:border-slate-700">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="p-2.5 font-medium">Propietario</th>
            <th className="p-2.5 font-medium">Documento</th>
            <th className="p-2.5 font-medium">Mascota</th>
            <th className="p-2.5 font-medium">Programa</th>
            <th className="p-2.5 font-medium">Descuento</th>
            <th className="p-2.5 font-medium">Estado</th>
            <th className="p-2.5 font-medium text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className={cn(
                'border-t border-border dark:border-slate-700',
                highlightApproved && r.estado === 'aprobado' && 'bg-emerald-50/40 dark:bg-emerald-950/20'
              )}
            >
              <td className="p-2.5">
                <div className="font-medium">{r.propietarioNombre}</div>
                <div className="text-xs text-muted-foreground">
                  {r.telefono}
                  {r.sede ? ` · ${r.sede}` : ''}
                </div>
              </td>
              <td className="p-2.5 font-mono text-xs">{r.documento}</td>
              <td className="p-2.5">
                <div>{r.mascotaNombre}</div>
                <div className="text-xs text-muted-foreground">
                  {[r.especie, r.raza].filter(Boolean).join(' · ') || '—'}
                </div>
              </td>
              <td className="p-2.5">
                <div>{DESC_TIPO_LABEL[r.tipo]}</div>
                <div className="text-xs text-muted-foreground">
                  {r.tipo === 'amigo_familiar'
                    ? r.invitanteNombre || '—'
                    : r.colaboradorNombre || '—'}
                </div>
              </td>
              <td className="p-2.5 tabular-nums">
                {formatPct(r.descuentoPct)}
                {r.vigenciaHasta ? (
                  <div className="text-xs text-muted-foreground">hasta {r.vigenciaHasta}</div>
                ) : null}
              </td>
              <td className="p-2.5">
                <EstadoBadge estado={r.estado} />
              </td>
              <td className="p-2.5">
                <div className="flex flex-wrap justify-end gap-1">
                  {r.hasPhoto ? (
                    <Button size="sm" variant="ghost" onClick={() => onPhoto(r)}>
                      Foto
                    </Button>
                  ) : null}
                  {canReview && r.estado === 'pendiente' ? (
                    <Button size="sm" variant="outline" onClick={() => onReview(r)}>
                      Revisar
                    </Button>
                  ) : null}
                  {canReview && r.estado === 'aprobado' ? (
                    <Button size="sm" variant="ghost" onClick={() => onReview(r)}>
                      Anular
                    </Button>
                  ) : null}
                  {canEdit && r.estado === 'pendiente' ? (
                    <Button size="sm" variant="ghost" onClick={() => onEdit(r)}>
                      Editar
                    </Button>
                  ) : null}
                  {(canDelete && r.estado !== 'aprobado') || (r.tipo === 'influencer' && canReview) ? (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onDelete(r)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReviewDialog({
  solicitud,
  onOpenChange,
  onDone,
}: {
  solicitud: DescuentoClinicaSolicitud | null;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState('');
  const [pct, setPct] = useState('');
  const [vigencia, setVigencia] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | 'annul' | 'reopen' | null>(null);

  useEffect(() => {
    if (!solicitud) return;
    setNote('');
    setPct(solicitud.descuentoPct != null ? String(solicitud.descuentoPct) : '');
    setVigencia(solicitud.vigenciaHasta ?? '');
    setBusy(null);
  }, [solicitud]);

  if (!solicitud) return null;

  const act = async (action: 'approve' | 'reject' | 'annul' | 'reopen') => {
    setBusy(action);
    try {
      await reviewDescuentoClinica(solicitud.id, action, {
        note: note.trim() || undefined,
        descuentoPct: pct.trim() === '' ? null : Number(pct),
        vigenciaHasta: vigencia.trim() || null,
      });
      toast.success(
        action === 'approve'
          ? 'Descuento aprobado'
          : action === 'reject'
            ? 'Solicitud rechazada'
            : action === 'annul'
              ? 'Descuento anulado'
              : 'Solicitud reabierta'
      );
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo completar la revisión.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={!!solicitud} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Revisar descuento</DialogTitle>
          <DialogDescription>
            {solicitud.propietarioNombre} · {solicitud.documento} · {DESC_TIPO_LABEL[solicitud.tipo]}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <p>
            Mascota: <strong>{solicitud.mascotaNombre}</strong>
            {solicitud.sede ? ` · ${solicitud.sede}` : ''}
          </p>
          {solicitud.estado === 'pendiente' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>% descuento</Label>
                  <Input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" />
                </div>
                <div className="space-y-1">
                  <Label>Vigencia hasta</Label>
                  <Input type="date" value={vigencia} onChange={(e) => setVigencia(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Nota de revisión</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <Label>Nota</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </div>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          {solicitud.estado === 'pendiente' ? (
            <>
              <Button
                variant="outline"
                className="text-destructive"
                disabled={!!busy}
                onClick={() => void act('reject')}
              >
                {busy === 'reject' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <XCircle className="mr-1 h-4 w-4" />}
                Rechazar
              </Button>
              <Button disabled={!!busy} onClick={() => void act('approve')}>
                {busy === 'approve' ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1 h-4 w-4" />
                )}
                Aprobar
              </Button>
            </>
          ) : null}
          {solicitud.estado === 'aprobado' ? (
            <Button variant="destructive" disabled={!!busy} onClick={() => void act('annul')}>
              {busy === 'annul' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Anular descuento
            </Button>
          ) : null}
          {solicitud.estado === 'rechazado' || solicitud.estado === 'anulado' ? (
            <Button disabled={!!busy} onClick={() => void act('reopen')}>
              {busy === 'reopen' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Reabrir
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import type {
  DescuentoClinicaBeneficio,
  DescuentoClinicaBeneficioDraft,
  DescuentoClinicaTipo,
} from '../../types/descuentosClinica';
import {
  createDescuentoBeneficio,
  deleteDescuentoBeneficio,
  DescuentosClinicaApiError,
  listDescuentoBeneficios,
  updateDescuentoBeneficio,
} from '../../utils/descuentosClinicaApi';
import { DESC_TIPO_LABEL } from '../../utils/descuentosClinicaLabels';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';

type ProgramaCatalogo = Exclude<DescuentoClinicaTipo, 'influencer'>;

const PROGRAMAS: ProgramaCatalogo[] = ['colaborador', 'amigo_familiar', 'excolaborador'];

const PROGRAMA_HEADER: Record<ProgramaCatalogo, string> = {
  colaborador: 'COLABORADOR',
  amigo_familiar: 'Friends & Family',
  excolaborador: 'EX COLABORADOR',
};

type Props = {
  canConfigure?: boolean;
};

function emptyDraft(programa: ProgramaCatalogo = 'colaborador'): DescuentoClinicaBeneficioDraft {
  return { programa, texto: '', nota: '', orden: '' };
}

export function DescuentoBeneficiosPanel({ canConfigure = false }: Props) {
  const [items, setItems] = useState<DescuentoClinicaBeneficio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DescuentoClinicaBeneficio | null>(null);
  const [draft, setDraft] = useState<DescuentoClinicaBeneficioDraft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setItems(await listDescuentoBeneficios());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los beneficios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byPrograma = useMemo(() => {
    const map: Record<ProgramaCatalogo, DescuentoClinicaBeneficio[]> = {
      colaborador: [],
      amigo_familiar: [],
      excolaborador: [],
    };
    for (const item of items) {
      if (map[item.programa]) map[item.programa].push(item);
    }
    return map;
  }, [items]);

  const openCreate = (programa: ProgramaCatalogo) => {
    setEditing(null);
    setDraft(emptyDraft(programa));
    setFieldErrors({});
    setDialogOpen(true);
  };

  const openEdit = (item: DescuentoClinicaBeneficio) => {
    setEditing(item);
    setDraft({
      programa: item.programa,
      texto: item.texto,
      nota: item.nota ?? '',
      orden: String(item.orden),
    });
    setFieldErrors({});
    setDialogOpen(true);
  };

  const save = async () => {
    setBusy(true);
    setFieldErrors({});
    try {
      if (editing) await updateDescuentoBeneficio(editing.id, draft);
      else await createDescuentoBeneficio(draft);
      toast.success(editing ? 'Beneficio actualizado' : 'Beneficio agregado');
      setDialogOpen(false);
      void load();
    } catch (e) {
      if (e instanceof DescuentosClinicaApiError) {
        setFieldErrors(e.fieldErrors);
        toast.error(e.message);
      } else {
        toast.error(e instanceof Error ? e.message : 'No se pudo guardar.');
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: DescuentoClinicaBeneficio) => {
    if (!window.confirm('¿Eliminar este beneficio del catálogo?')) return;
    try {
      await deleteDescuentoBeneficio(item.id);
      toast.success('Beneficio eliminado');
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[20vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando beneficios…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-border p-6 text-center text-sm text-muted-foreground">
        <p>{error}</p>
        <Button className="mt-3" variant="outline" size="sm" onClick={() => void load()}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Beneficios estándar por programa (colaborador, friends & family, excolaborador). Los influencers van en su
        propia pestaña, uno a uno.
      </p>

      <div className="grid gap-4 lg:grid-cols-3">
        {PROGRAMAS.map((programa) => (
          <section
            key={programa}
            className="overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:border-slate-700"
          >
            <header className="flex items-center justify-between gap-2 bg-orange-500 px-3 py-2.5 text-white">
              <div>
                <h3 className="text-sm font-bold tracking-wide">{PROGRAMA_HEADER[programa]}</h3>
                <p className="text-[11px] text-orange-50/90">Beneficio</p>
              </div>
              {canConfigure ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 shrink-0 bg-white/95 text-orange-700 hover:bg-white"
                  onClick={() => openCreate(programa)}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Agregar
                </Button>
              ) : null}
            </header>
            <ul className="divide-y divide-border dark:divide-slate-700">
              {byPrograma[programa].length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">Sin beneficios cargados.</li>
              ) : (
                byPrograma[programa].map((b) => (
                  <li key={b.id} className="flex gap-2 px-3 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug text-foreground">{b.texto}</p>
                      {b.nota ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{b.nota}</p> : null}
                    </div>
                    {canConfigure ? (
                      <div className="flex shrink-0 flex-col gap-0.5">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(b)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          onClick={() => void remove(b)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))
              )}
            </ul>
          </section>
        ))}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar beneficio' : 'Agregar beneficio'}</DialogTitle>
            <DialogDescription>
              Texto visible para counter. Usa una línea clara, por ejemplo «Rayos X: 50%».
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Programa</Label>
              <Select
                value={draft.programa}
                onValueChange={(v) => setDraft((d) => ({ ...d, programa: v as ProgramaCatalogo }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROGRAMAS.map((p: ProgramaCatalogo) => (
                    <SelectItem key={p} value={p}>
                      {DESC_TIPO_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.programa ? <p className="text-xs text-destructive">{fieldErrors.programa}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label>Beneficio</Label>
              <Textarea
                value={draft.texto}
                onChange={(e) => setDraft((d) => ({ ...d, texto: e.target.value }))}
                rows={3}
                placeholder="Ej. Vacunas: 60%."
              />
              {fieldErrors.texto ? <p className="text-xs text-destructive">{fieldErrors.texto}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label>Nota / excepción (opcional)</Label>
              <Input
                value={draft.nota}
                onChange={(e) => setDraft((d) => ({ ...d, nota: e.target.value }))}
                placeholder="Ej. No aplica para especialidades externas."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Orden (opcional)</Label>
              <Input
                value={draft.orden}
                onChange={(e) => setDraft((d) => ({ ...d, orden: e.target.value }))}
                inputMode="numeric"
                placeholder="Automático si lo dejas vacío"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

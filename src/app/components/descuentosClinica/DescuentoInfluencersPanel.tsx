import { useMemo, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';

import type { DescuentoClinicaSolicitud } from '../../types/descuentosClinica';
import { INFLUENCER_PROTOCOLO } from '../../utils/descuentosClinicaLabels';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

type Props = {
  items: DescuentoClinicaSolicitud[];
  canConfigure?: boolean;
  onCreate: () => void;
  onEdit: (row: DescuentoClinicaSolicitud) => void;
  onDelete: (row: DescuentoClinicaSolicitud) => void;
};

export function DescuentoInfluencersPanel({
  items,
  canConfigure = false,
  onCreate,
  onEdit,
  onDelete,
}: Props) {
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = items.filter((i) => i.tipo === 'influencer' && i.estado === 'aprobado');
    if (!term) return list;
    return list.filter((i) =>
      [i.propietarioNombre, i.mascotaNombre, i.documento, i.telefono, i.planNombre, i.beneficiosTexto, i.exclusionesNota]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term))
    );
  }, [items, q]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-600/40 bg-emerald-600 px-4 py-3 text-sm leading-relaxed text-white shadow-sm">
        <div className="mb-1 flex items-center gap-2 font-semibold tracking-wide">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Protocolo de entrega
        </div>
        <p className="text-[13px] text-emerald-50">{INFLUENCER_PROTOCOLO}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Buscar influencer, mascota, plan…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {canConfigure ? (
          <Button onClick={onCreate}>
            <Plus className="mr-1 h-4 w-4" /> Nuevo influencer
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {q.trim()
            ? 'No hay influencers que coincidan con la búsqueda.'
            : canConfigure
              ? 'Aún no hay influencers. Agrega el primero con sus beneficios.'
              : 'Aún no hay influencers cargados.'}
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((row) => (
            <article
              key={row.id}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm dark:border-slate-700"
            >
              <header className="flex items-start justify-between gap-2 bg-sky-700 px-3 py-2.5 text-white">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-sky-100">
                    <Sparkles className="h-3.5 w-3.5" /> Influencer
                  </div>
                  <h3 className="truncate text-base font-bold leading-tight">{row.propietarioNombre}</h3>
                </div>
                {canConfigure ? (
                  <div className="flex shrink-0 gap-0.5">
                    <Button
                      size="icon"
                      variant="secondary"
                      className="h-8 w-8 bg-white/95 text-sky-800 hover:bg-white"
                      onClick={() => onEdit(row)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="secondary"
                      className="h-8 w-8 bg-white/95 text-rose-700 hover:bg-white"
                      onClick={() => onDelete(row)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : null}
              </header>
              <div className="space-y-2.5 p-3 text-sm">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Mascota(s)</p>
                  <p className="font-medium text-foreground">{row.mascotaNombre}</p>
                </div>
                {row.planNombre ? (
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Plan</p>
                    <p className="text-foreground">{row.planNombre}</p>
                  </div>
                ) : null}
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Beneficios</p>
                  <p className="whitespace-pre-wrap leading-relaxed text-foreground">
                    {row.beneficiosTexto || '—'}
                  </p>
                </div>
                {row.exclusionesNota ? (
                  <div className="rounded-lg border border-amber-300/60 bg-amber-50 px-2.5 py-2 text-xs text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100">
                    <span className="font-semibold">No incluye: </span>
                    {row.exclusionesNota}
                  </div>
                ) : null}
                {(row.documento || row.telefono || row.sede) && (
                  <p className="border-t border-border pt-2 text-xs text-muted-foreground dark:border-slate-700">
                    {[row.documento, row.telefono, row.sede].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

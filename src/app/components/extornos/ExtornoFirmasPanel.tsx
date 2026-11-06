import { useEffect, useState } from 'react';
import { Loader2, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  deleteExtornoFirma,
  ExtornosApiError,
  listExtornoFirmas,
  saveExtornoFirma,
  type ExtornoFirmaGuardada,
} from '../../utils/extornosApi';
import { ExtornoSignaturePad } from './ExtornoSignaturePad';

export function ExtornoFirmasPanel({
  onChange,
}: {
  onChange?: (items: ExtornoFirmaGuardada[]) => void;
}) {
  const [items, setItems] = useState<ExtornoFirmaGuardada[]>([]);
  const [loading, setLoading] = useState(true);
  const [nombre, setNombre] = useState('');
  const [cargo, setCargo] = useState('');
  const [firma, setFirma] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const next = await listExtornoFirmas();
      setItems(next);
      onChange?.(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudieron cargar las firmas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSave = async () => {
    if (!nombre.trim()) {
      toast.error('Indica el nombre de quien firma.');
      return;
    }
    if (!firma) {
      toast.error('Dibuja o sube la firma.');
      return;
    }
    setSaving(true);
    try {
      const next = await saveExtornoFirma({
        nombre: nombre.trim(),
        cargo: cargo.trim() || undefined,
        firma,
        esPredeterminada: items.length === 0,
      });
      setItems(next);
      onChange?.(next);
      setFirma(undefined);
      toast.success('Firma guardada. Puedes reutilizarla al aprobar.');
    } catch (e) {
      toast.error(e instanceof ExtornosApiError ? e.message : e instanceof Error ? e.message : 'No se guardó');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
        <div>
          <h3 className="font-medium">Nueva firma</h3>
          <p className="text-xs text-muted-foreground">
            Queda asociada a tu usuario. Al aprobar un extorno puedes elegirla sin volver a dibujarla.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Nombre</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y apellido" />
          </div>
          <div className="space-y-1">
            <Label>Cargo</Label>
            <Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ej. Auditoría" />
          </div>
        </div>
        <ExtornoSignaturePad label="Firma (dibujar o subir imagen)" value={firma} onChange={setFirma} />
        <Button disabled={saving} onClick={() => void onSave()}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Guardar firma
        </Button>
      </div>

      <div className="space-y-2 rounded-xl border border-border/70 bg-card p-4">
        <h3 className="font-medium">Firmas guardadas</h3>
        {loading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no tienes firmas almacenadas.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-lg border p-2">
                <img src={f.dataUrl} alt="" className="h-14 w-28 rounded bg-slate-50 object-contain" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {f.nombre}
                    {f.esPredeterminada ? (
                      <span className="ml-2 inline-flex items-center text-xs text-amber-600">
                        <Star className="mr-0.5 h-3 w-3" /> Predeterminada
                      </span>
                    ) : null}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{f.cargo || 'Sin cargo'}</div>
                </div>
                {!f.esPredeterminada ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void saveExtornoFirma(
                        { nombre: f.nombre, cargo: f.cargo || undefined, esPredeterminada: true },
                        f.id
                      ).then((next) => {
                        setItems(next);
                        onChange?.(next);
                      })
                    }
                  >
                    Usar por defecto
                  </Button>
                ) : null}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() =>
                    void deleteExtornoFirma(f.id).then((next) => {
                      setItems(next);
                      onChange?.(next);
                      toast.success('Firma eliminada del catálogo');
                    })
                  }
                >
                  <Trash2 className="h-4 w-4 text-rose-600" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

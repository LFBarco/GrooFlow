import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { ExtornoSignaturePad } from '../extornos/ExtornoSignaturePad';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  fetchFirmasBanco,
  fetchFirmasCapabilities,
  fetchMiFirma,
  FirmasApiError,
  saveMiFirma,
  type FirmaPerfil,
  type FirmasCapabilities,
} from '../../utils/firmasApi';

export function BancoFirmasModule() {
  const [caps, setCaps] = useState<FirmasCapabilities | null>(null);
  const [banco, setBanco] = useState<FirmaPerfil[]>([]);
  const [perfil, setPerfil] = useState<FirmaPerfil | null>(null);
  const [png, setPng] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const [c, me] = await Promise.all([fetchFirmasCapabilities(), fetchMiFirma()]);
    setCaps(c);
    setPerfil(me.item);
    setPng(me.item.firmaPng || undefined);
    try {
      const b = await fetchFirmasBanco();
      setBanco(b.items);
    } catch {
      setBanco([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    load()
      .catch((e) => {
        if (!alive) return;
        const msg = e instanceof FirmasApiError ? e.message : e instanceof Error ? e.message : 'No se pudo cargar el banco de firmas';
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [load]);

  const savePerfil = async () => {
    if (!perfil) return;
    if (!perfil.nombre.trim() || !perfil.documento.trim() || !perfil.email.trim()) {
      toast.error('Nombre, documento y correo son obligatorios');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveMiFirma({
        nombre: perfil.nombre.trim(),
        documento: perfil.documento.trim(),
        email: perfil.email.trim(),
        cargo: perfil.cargo.trim(),
        area: perfil.area.trim(),
        firmaPng: png ?? '',
      });
      setPerfil(saved.item);
      setPng(saved.item.firmaPng || undefined);
      try {
        setBanco((await fetchFirmasBanco()).items);
      } catch {
        /* ignore */
      }
      toast.success('Registro de firma guardado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando banco de firmas
      </div>
    );
  }

  if (error || !perfil) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6 text-center">
        <h1 className="text-xl font-semibold">Banco de firmas</h1>
        <p className="text-sm text-rose-600">{error || 'No se pudo abrir tu registro de firma.'}</p>
        <p className="text-sm text-muted-foreground">
          Si no tienes permiso, pídele a un administrador que te asigne el menú <strong>Banco de firmas</strong>.
        </p>
        <Button variant="outline" onClick={() => { setLoading(true); void load().finally(() => setLoading(false)); }}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">Banco de firmas</h1>
        <p className="text-sm text-slate-500">
          Registra aquí tu identidad y, si quieres, tu firma dibujada. En Extornos (auditoría) podrás firmar con sello electrónico o con esta firma guardada.
        </p>
        {caps?.userId ? <p className="mt-1 text-xs text-muted-foreground">Usuario #{caps.userId}</p> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <h2 className="font-medium">Mi registro</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Nombre</Label>
              <Input value={perfil.nombre} onChange={(e) => setPerfil({ ...perfil, nombre: e.target.value })} />
            </div>
            <div>
              <Label>Número de documento</Label>
              <Input value={perfil.documento} onChange={(e) => setPerfil({ ...perfil, documento: e.target.value })} />
            </div>
            <div>
              <Label>Email</Label>
              <Input value={perfil.email} onChange={(e) => setPerfil({ ...perfil, email: e.target.value })} />
            </div>
            <div>
              <Label>Cargo</Label>
              <Input value={perfil.cargo} onChange={(e) => setPerfil({ ...perfil, cargo: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Área</Label>
              <Input value={perfil.area} onChange={(e) => setPerfil({ ...perfil, area: e.target.value })} />
            </div>
          </div>
          <ExtornoSignaturePad label="Firma manuscrita (opcional)" value={png} onChange={setPng} />
          <Button onClick={() => void savePerfil()} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Guardar registro
          </Button>
        </div>
        <div className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Personas registradas</h2>
          {banco.map((p) => (
            <div key={p.userId} className="rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
              <p className="font-medium">{p.nombre}</p>
              <p className="text-slate-500">{[p.cargo, p.area].filter(Boolean).join(' · ') || 'Sin cargo'}</p>
              <p className="mt-1 text-xs text-slate-500">
                Doc. {p.documento} · {p.hasFirma ? 'Con firma dibujada' : 'Solo firma electrónica'}
              </p>
            </div>
          ))}
          {banco.length === 0 && <p className="text-sm text-slate-500">Todavía no hay firmas registradas.</p>}
        </div>
      </div>
    </div>
  );
}

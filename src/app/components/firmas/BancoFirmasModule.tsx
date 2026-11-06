import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Info, Loader2, PenLine, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ExtornoSignaturePad } from '../extornos/ExtornoSignaturePad';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  createFirmaDocumento,
  deleteFirmaDocumento,
  fetchDocumentoArchivo,
  fetchFirmaDocumento,
  fetchDocumentoConstancia,
  fetchFirmaDocumentos,
  fetchFirmasBanco,
  fetchFirmasCapabilities,
  fetchMiFirma,
  firmarDocumento,
  FirmasApiError,
  rechazarDocumento,
  saveMiFirma,
  type FirmaDocumento,
  type FirmaPerfil,
  type FirmasCapabilities,
  type FirmaSello,
} from '../../utils/firmasApi';

function SelloElectronico({ sello }: { sello: FirmaSello }) {
  const rows: Array<[string, string]> = [
    ['Nombre', sello.nombre],
    ['Número de Documento', sello.documento],
    ['Email', sello.email],
    ['Fecha', sello.fecha],
    ['IP', sello.ip],
    ['Token', sello.token],
  ];
  return (
    <div className="border-l-4 border-slate-900 pl-4 dark:border-slate-100">
      <p className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-50">
        {sello.accion === 'rechazado' ? 'Rechazado electrónicamente por:' : 'Firmado electrónicamente por:'}
      </p>
      {sello.firmaPng ? <img src={sello.firmaPng} alt="Firma registrada" className="mb-3 h-16 object-contain" /> : null}
      <table className="text-sm text-slate-800 dark:text-slate-100">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th className="w-44 border border-slate-300 px-2 py-1 text-left font-semibold dark:border-slate-600">{label}</th>
              <td className="border border-slate-300 px-2 py-1 font-mono text-[13px] dark:border-slate-600">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

export function BancoFirmasModule() {
  const [caps, setCaps] = useState<FirmasCapabilities | null>(null);
  const [banco, setBanco] = useState<FirmaPerfil[]>([]);
  const [docs, setDocs] = useState<FirmaDocumento[]>([]);
  const [perfil, setPerfil] = useState<FirmaPerfil | null>(null);
  const [png, setPng] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'documentos' | 'banco'>('documentos');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [active, setActive] = useState<FirmaDocumento | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [draft, setDraft] = useState({ titulo: '', firmanteUserId: '', modo: 'electronica' as 'electronica' | 'manuscrita', file: null as File | null });

  const load = useCallback(async () => {
    const [c, b, me] = await Promise.all([fetchFirmasCapabilities(), fetchFirmasBanco(), fetchMiFirma()]);
    setCaps(c);
    setBanco(b.items);
    setPerfil(me.item);
    setPng(me.item.firmaPng || undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    load()
      .catch((e) => {
        if (alive) toast.error(e instanceof Error ? e.message : 'No se pudo cargar el banco de firmas');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [load]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const openDoc = async (doc: FirmaDocumento) => {
    setActive(doc);
    setRejecting(false);
    setMotivo(doc.motivo || '');
    setPreviewUrl(null);
    try {
      const full = await fetchFirmaDocumento(doc.id);
      setActive(full.item);
      const blob = await fetchDocumentoArchivo(doc.id);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (e) {
      toast.error(e instanceof FirmasApiError ? e.message : 'No se pudo abrir el documento');
    }
  };

  const savePerfil = async () => {
    if (!perfil) return;
    setSaving(true);
    try {
      const saved = await saveMiFirma({ ...perfil, firmaPng: png ?? '' });
      setPerfil(saved.item);
      setPng(saved.item.firmaPng || undefined);
      setBanco(await fetchFirmasBanco().then((r) => r.items));
      toast.success('Registro de firma guardado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const upload = async () => {
    if (!draft.file || !draft.titulo.trim() || !draft.firmanteUserId) {
      toast.error('Completa título, firmante y archivo');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(draft.file);
      await createFirmaDocumento({
        titulo: draft.titulo.trim(),
        nombreArchivo: draft.file.name,
        dataUrl,
        modo: draft.modo,
        firmanteUserId: Number(draft.firmanteUserId),
      });
      setDocs((await fetchFirmaDocumentos()).items);
      setUploadOpen(false);
      setDraft({ titulo: '', firmanteUserId: '', modo: 'electronica', file: null });
      toast.success('Documento enviado para firma');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo enviar');
    } finally {
      setBusy(false);
    }
  };

  const sign = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await firmarDocumento(active.id);
      setActive(res.item);
      setDocs((await fetchFirmaDocumentos()).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo firmar');
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!active) return;
    if (!rejecting) {
      setRejecting(true);
      return;
    }
    setBusy(true);
    try {
      const res = await rechazarDocumento(active.id, motivo.trim());
      setActive(res.item);
      setDocs((await fetchFirmaDocumentos()).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo rechazar');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc: FirmaDocumento) => {
    if (!window.confirm(`¿Eliminar ${doc.nombreArchivo}?`)) return;
    try {
      await deleteFirmaDocumento(doc.id);
      setDocs((await fetchFirmaDocumentos()).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo eliminar');
    }
  };

  const downloadConstancia = async (doc: FirmaDocumento) => {
    try {
      const blob = await fetchDocumentoConstancia(doc.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo descargar la constancia');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando banco de firmas
      </div>
    );
  }

  const mine = caps?.userId ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">Banco de firmas</h1>
          <p className="text-sm text-slate-500">
            Aquí cada gerente o jefe registra su identidad y su firma. En Extornos, auditoría usa ese registro: sello electrónico o la firma ya guardada.
          </p>
        </div>
      </div>

      {perfil && (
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
            <ExtornoSignaturePad label="Firma manuscrita" value={png} onChange={setPng} />
            <Button onClick={savePerfil} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Guardar registro
            </Button>
          </div>
          <div className="space-y-2">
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
      )}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar documento</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Título</Label>
              <Input value={draft.titulo} onChange={(e) => setDraft({ ...draft, titulo: e.target.value })} />
            </div>
            <div>
              <Label>Quién firma</Label>
              <Select value={draft.firmanteUserId || undefined} onValueChange={(v) => setDraft({ ...draft, firmanteUserId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Elige del banco de firmas" />
                </SelectTrigger>
                <SelectContent>
                  {banco.map((p) => (
                    <SelectItem key={p.userId} value={String(p.userId)}>
                      {p.nombre}
                      {p.cargo ? ` · ${p.cargo}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Tipo de firma</Label>
              <Select value={draft.modo} onValueChange={(v) => setDraft({ ...draft, modo: v as 'electronica' | 'manuscrita' })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="electronica">Firma electrónica (sello en el documento)</SelectItem>
                  <SelectItem value="manuscrita">Firma dibujada del registro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>PDF o imagen</Label>
              <Input
                type="file"
                accept="application/pdf,image/*"
                onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={upload} disabled={busy}>
              Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!active}
        onOpenChange={(open) => {
          if (!open) {
            setActive(null);
            setRejecting(false);
          }
        }}
      >
        <DialogContent className="flex max-h-[min(92vh,900px)] w-[min(860px,calc(100vw-1.5rem))] max-w-[860px] flex-col overflow-hidden sm:max-w-[860px]">
          <DialogHeader>
            <DialogTitle>Firmar documento</DialogTitle>
          </DialogHeader>
          {active && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              {active.estado === 'firmado' && active.sello ? (
                <div className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" /> Firmaste exitosamente el documento.
                </div>
              ) : active.estado === 'pendiente' ? (
                <div className="flex items-start gap-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  Haz clic en el documento para revisarlo antes de firmar o rechazar.
                </div>
              ) : null}
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:border-slate-700"
                onClick={() => previewUrl && window.open(previewUrl, '_blank', 'noopener')}
              >
                <FileText className="h-4 w-4" /> {active.nombreArchivo}
              </button>
              {previewUrl && active.mime.startsWith('image/') && (
                <img src={previewUrl} alt="" className="max-h-64 w-full rounded-md object-contain" />
              )}
              {previewUrl && active.mime === 'application/pdf' && (
                <iframe title={active.nombreArchivo} src={previewUrl} className="h-72 w-full rounded-md border" />
              )}
              {active.sello && <SelloElectronico sello={active.sello} />}
              {rejecting && active.estado === 'pendiente' && (
                <div>
                  <Label>Motivo del rechazo</Label>
                  <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => setActive(null)}>
              {active?.estado === 'pendiente' ? 'Cancelar' : 'Cerrar'}
            </Button>
            {active?.estado === 'firmado' && (
              <Button onClick={() => downloadConstancia(active)}>Descargar constancia</Button>
            )}
            {active?.estado === 'pendiente' && active.firmanteUserId === mine && (
              <>
                <Button variant="outline" className="border-rose-300 text-rose-700" onClick={reject} disabled={busy}>
                  Rechazar
                </Button>
                <Button onClick={sign} disabled={busy}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Firmar
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

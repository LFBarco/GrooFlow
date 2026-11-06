import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import type { ExtornoDraft, ExtornoSolicitud, ExtornoTemplate } from '../../types/extornos';
import { compressReceiptImage } from '../common/ReceiptCapture';
import { createExtorno, ExtornosApiError, fileToDataUrl, updateExtorno } from '../../utils/extornosApi';
import { EXTORNO_METODO_LABEL } from '../../utils/extornosLabels';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';

function emptyDraft(sedes: string[], adminName: string): ExtornoDraft {
  const today = new Date().toISOString().slice(0, 10);
  return {
    sede: sedes[0] ?? '',
    fechaSolicitud: today,
    clienteNombre: '',
    clienteDocumento: '',
    clienteCorreo: '',
    mascotaNombre: '',
    parentesco: '',
    boleta: '',
    monto: '',
    motivo: '',
    cuentaBancaria: '',
    entidadBancaria: '',
    metodoPagoSolicitado: 'transferencia',
    adminSolicitaNombre: adminName,
  };
}

function fromItem(item: ExtornoSolicitud): ExtornoDraft {
  return {
    sede: item.sede,
    fechaSolicitud: item.fechaSolicitud,
    clienteNombre: item.clienteNombre,
    clienteDocumento: item.clienteDocumento,
    clienteCorreo: item.clienteCorreo || '',
    mascotaNombre: item.mascotaNombre,
    parentesco: item.parentesco || '',
    boleta: item.boleta,
    monto: String(item.monto),
    motivo: item.motivo,
    cuentaBancaria: item.cuentaBancaria || '',
    entidadBancaria: item.entidadBancaria || '',
    metodoPagoSolicitado: item.metodoPagoSolicitado || 'transferencia',
    adminSolicitaNombre: item.adminSolicitaNombre,
  };
}

export function ExtornoSolicitudDialog({
  open,
  onOpenChange,
  sedes,
  template,
  editing,
  adminName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sedes: string[];
  template: ExtornoTemplate | null;
  editing: ExtornoSolicitud | null;
  adminName: string;
  onSaved: (item: ExtornoSolicitud) => void;
}) {
  const [draft, setDraft] = useState<ExtornoDraft>(() => emptyDraft(sedes, adminName));
  const [saving, setSaving] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const boletaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setDraft(editing ? fromItem(editing) : emptyDraft(sedes, adminName));
  }, [open, editing, sedes, adminName]);

  const adminFields = useMemo(() => {
    const fields = (template?.fields ?? []).filter((f) => f.section === 'admin' && f.enabled);
    return fields.slice().sort((a, b) => a.orden - b.orden);
  }, [template]);

  const set = (patch: Partial<ExtornoDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const payload = (submit: boolean) => ({
    ...draft,
    plantillaId: template?.id || undefined,
    monto: draft.monto === '' ? null : Number(draft.monto.replace(',', '.')),
    submit,
    boletaAdjunto: draft.boletaAdjunto,
    boletaAdjuntoNombre: draft.boletaAdjuntoNombre,
  });

  const save = async (submit: boolean) => {
    setSaving(true);
    setFieldErrors({});
    try {
      const body = payload(submit);
      const item = editing
        ? await updateExtorno(editing.id, body)
        : await createExtorno(body);
      toast.success(submit ? 'Solicitud enviada a auditoría' : 'Borrador guardado');
      onSaved(item);
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ExtornosApiError) {
        setFieldErrors(e.fieldErrors);
        toast.error(e.message);
      } else {
        toast.error(e instanceof Error ? e.message : 'No se pudo guardar');
      }
    } finally {
      setSaving(false);
    }
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
    setReadingFile(true);
    try {
      if (file.type === 'application/pdf') {
        if (file.size > 3_500_000) {
          toast.error('El PDF supera 3.5 MB.');
          return;
        }
        const dataUrl = await fileToDataUrl(file);
        set({ boletaAdjunto: dataUrl, boletaAdjuntoNombre: file.name });
      } else if (file.type.startsWith('image/')) {
        const dataUrl = await compressReceiptImage(file);
        set({ boletaAdjunto: dataUrl, boletaAdjuntoNombre: file.name.replace(/\.\w+$/, '.jpg') });
      } else {
        toast.error('Formato no admitido. Usa una foto o un PDF.');
      }
    } catch {
      toast.error('No se pudo leer el archivo');
    } finally {
      setReadingFile(false);
      if (boletaInputRef.current) boletaInputRef.current.value = '';
    }
  };

  const renderField = (key: string, label: string, required?: boolean) => {
    const err = fieldErrors[key];
    const commonLabel = (
      <Label className="text-sm">
        {label}
        {required ? ' *' : ''}
      </Label>
    );
    switch (key) {
      case 'sede':
        return (
          <div key={key} className="space-y-1.5">
            {commonLabel}
            {sedes.length > 0 ? (
              <Select value={draft.sede || '__none__'} onValueChange={(v) => set({ sede: v === '__none__' ? '' : v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona sede" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Selecciona sede</SelectItem>
                  {sedes.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input value={draft.sede} onChange={(e) => set({ sede: e.target.value })} />
            )}
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      case 'fechaSolicitud':
        return (
          <div key={key} className="space-y-1.5">
            {commonLabel}
            <Input type="date" value={draft.fechaSolicitud} onChange={(e) => set({ fechaSolicitud: e.target.value })} />
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      case 'motivo':
        return (
          <div key={key} className="space-y-1.5 sm:col-span-2">
            {commonLabel}
            <Textarea rows={3} value={draft.motivo} onChange={(e) => set({ motivo: e.target.value })} />
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      case 'metodoPagoSolicitado':
        return (
          <div key={key} className="space-y-1.5">
            {commonLabel}
            <Select
              value={draft.metodoPagoSolicitado || 'transferencia'}
              onValueChange={(v) => set({ metodoPagoSolicitado: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(EXTORNO_METODO_LABEL).map(([k, lab]) => (
                  <SelectItem key={k} value={k}>
                    {lab}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      case 'monto':
        return (
          <div key={key} className="space-y-1.5">
            {commonLabel}
            <Input
              inputMode="decimal"
              placeholder="0.00"
              value={draft.monto}
              onChange={(e) => set({ monto: e.target.value })}
            />
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      default: {
        const map: Record<string, keyof ExtornoDraft> = {
          clienteNombre: 'clienteNombre',
          clienteDocumento: 'clienteDocumento',
          clienteCorreo: 'clienteCorreo',
          mascotaNombre: 'mascotaNombre',
          parentesco: 'parentesco',
          boleta: 'boleta',
          cuentaBancaria: 'cuentaBancaria',
          entidadBancaria: 'entidadBancaria',
          adminSolicitaNombre: 'adminSolicitaNombre',
        };
        const dk = map[key];
        if (!dk) return null;
        return (
          <div key={key} className="space-y-1.5">
            {commonLabel}
            <Input
              type={key === 'clienteCorreo' ? 'email' : 'text'}
              value={String(draft[dk] ?? '')}
              onChange={(e) => set({ [dk]: e.target.value } as Partial<ExtornoDraft>)}
            />
            {err ? <p className="text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.codigo}` : 'Nueva solicitud de extorno'}</DialogTitle>
        </DialogHeader>
        {editing?.notaObservacion ? (
          <div className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-100">
            Observación de auditoría: {editing.notaObservacion}
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {adminFields.map((f) => renderField(f.key, f.label, f.required))}
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Boleta firmada y sellada por el médico *</Label>
            <button
              type="button"
              disabled={readingFile}
              onClick={() => boletaInputRef.current?.click()}
              className={`flex min-h-[108px] w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-4 text-sm transition ${
                fieldErrors.boletaAdjunto
                  ? 'border-rose-500/60 bg-rose-500/5'
                  : 'border-emerald-500/40 hover:bg-emerald-500/5'
              }`}
            >
              {readingFile ? (
                <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
              ) : draft.boletaAdjunto?.startsWith('data:image/') ? (
                <>
                  <img src={draft.boletaAdjunto} alt="Boleta adjunta" className="max-h-36 rounded-md object-contain" />
                  <span className="text-xs text-muted-foreground">Toca para cambiar</span>
                </>
              ) : draft.boletaAdjunto?.startsWith('data:application/pdf') ? (
                <>
                  <FileText className="h-7 w-7 text-emerald-500" />
                  <span className="font-medium">PDF adjunto</span>
                  <span className="text-xs text-muted-foreground">{draft.boletaAdjuntoNombre || 'Toca para cambiar'}</span>
                </>
              ) : (
                <>
                  <Camera className="h-7 w-7 text-emerald-500" />
                  <span className="font-medium">Tomar foto o subir PDF</span>
                  <span className="text-center text-xs text-muted-foreground">
                    {editing?.adjuntos?.some((a) => a.tipo === 'boleta')
                      ? 'Ya hay una boleta adjunta. Toca para reemplazarla'
                      : 'Requerido para enviar · recomendado para auditoría'}
                  </span>
                </>
              )}
            </button>
            <input
              ref={boletaInputRef}
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              className="hidden"
              onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
            />
            {fieldErrors.boletaAdjunto ? (
              <p className="text-xs text-rose-600">{fieldErrors.boletaAdjunto}</p>
            ) : null}
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" disabled={saving} onClick={() => void save(false)}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Guardar borrador
          </Button>
          <Button type="button" disabled={saving} onClick={() => void save(true)}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Enviar a auditoría
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

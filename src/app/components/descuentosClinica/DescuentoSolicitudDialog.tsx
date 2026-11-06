import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import { useHrCollaborators } from '../../hooks/useHrCollaborators';
import {
  draftFromSolicitud,
  emptyDescuentoDraft,
  type DescuentoClinicaDraft,
  type DescuentoClinicaSolicitud,
  type DescuentoClinicaTipo,
} from '../../types/descuentosClinica';
import {
  createDescuentoClinica,
  DescuentosClinicaApiError,
  fetchDescuentoClinicaPhoto,
  updateDescuentoClinica,
} from '../../utils/descuentosClinicaApi';
import { DESC_TIPO_LABEL } from '../../utils/descuentosClinicaLabels';
import { compressReceiptImage } from '../common/ReceiptCapture';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: DescuentoClinicaSolicitud | null;
  sedes: string[];
  defaultSede?: string;
  /** Prefija el programa al abrir alta (ej. influencer). */
  defaultTipo?: DescuentoClinicaTipo;
  /** Si false, oculta programas que recepción no debería crear (influencer). */
  allowInfluencer?: boolean;
  onSaved: (item: DescuentoClinicaSolicitud) => void;
};

export function DescuentoSolicitudDialog({
  open,
  onOpenChange,
  editing,
  sedes,
  defaultSede = '',
  defaultTipo = 'amigo_familiar',
  allowInfluencer = false,
  onSaved,
}: Props) {
  const { employees, loading: loadingColabs } = useHrCollaborators();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<DescuentoClinicaDraft>(() => emptyDescuentoDraft(defaultSede, defaultTipo));
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [colabQ, setColabQ] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setPhotoChanged(false);
    setColabQ('');
    if (editing) {
      setDraft(draftFromSolicitud(editing));
      setPhotoPreview('');
      if (editing.hasPhoto) {
        void fetchDescuentoClinicaPhoto(editing.id)
          .then((p) => setPhotoPreview(p.dataUrl))
          .catch(() => undefined);
      }
    } else {
      setDraft(emptyDescuentoDraft(defaultSede, defaultTipo));
      setPhotoPreview('');
    }
  }, [open, editing, defaultSede, defaultTipo]);

  const set = (patch: Partial<DescuentoClinicaDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const isColabTipo = draft.tipo === 'colaborador' || draft.tipo === 'excolaborador';
  const isInfluencer = draft.tipo === 'influencer';
  const tipoOptions = (Object.keys(DESC_TIPO_LABEL) as DescuentoClinicaTipo[]).filter(
    (t) => t !== 'influencer' || allowInfluencer || editing?.tipo === 'influencer'
  );

  const colabOptions = useMemo(() => {
    const term = colabQ.trim().toLowerCase();
    const list = term
      ? employees.filter((e) => e.fullName.toLowerCase().includes(term) || String(e.documentNumber || '').includes(term))
      : employees;
    return list.slice(0, 40);
  }, [employees, colabQ]);

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      const item = editing
        ? await updateDescuentoClinica(editing.id, draft, photoChanged)
        : await createDescuentoClinica(draft);
      toast.success(
        editing
          ? isInfluencer
            ? 'Ficha de influencer actualizada'
            : 'Solicitud actualizada'
          : isInfluencer
            ? 'Influencer registrado'
            : 'Solicitud enviada a aprobación'
      );
      onSaved(item);
      onOpenChange(false);
    } catch (e) {
      if (e instanceof DescuentosClinicaApiError) {
        setErrors(e.fieldErrors);
        toast.error(e.message);
      } else {
        toast.error(e instanceof Error ? e.message : 'No se pudo guardar.');
      }
    } finally {
      setBusy(false);
    }
  };

  const onPhoto = async (file: File | null) => {
    if (!file) return;
    setPhotoBusy(true);
    try {
      if (!file.type.startsWith('image/')) {
        throw new Error('Solo se admiten imágenes JPG, PNG o WEBP.');
      }
      const dataUrl = await compressReceiptImage(file);
      set({ photo: dataUrl });
      setPhotoChanged(true);
      setPhotoPreview(dataUrl);
      setErrors((er) => ({ ...er, photo: '' }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Foto inválida');
    } finally {
      setPhotoBusy(false);
      if (cameraRef.current) cameraRef.current.value = '';
      if (galleryRef.current) galleryRef.current.value = '';
    }
  };

  const clearPhoto = () => {
    set({ photo: '' });
    setPhotoChanged(true);
    setPhotoPreview('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editing
              ? isInfluencer
                ? 'Editar influencer'
                : 'Editar solicitud'
              : isInfluencer
                ? 'Nuevo influencer'
                : 'Nueva solicitud de descuento'}
          </DialogTitle>
          <DialogDescription>
            {isInfluencer
              ? 'Cada influencer tiene beneficios propios. La recepción los consulta en la pestaña Influencers.'
              : 'Recepción registra los datos. Gerencia o Auditoría aprueba antes de que el counter aplique el descuento.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1.5">
            <Label>Programa</Label>
            <Select
              value={draft.tipo}
              onValueChange={(v) => set({ tipo: v as DescuentoClinicaTipo })}
              disabled={!!editing && editing.tipo === 'influencer'}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tipoOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {DESC_TIPO_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.tipo ? <p className="text-xs text-destructive">{errors.tipo}</p> : null}
          </div>

          {draft.tipo === 'amigo_familiar' ? (
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Quién invita</Label>
              <Input
                value={draft.invitanteNombre}
                onChange={(e) => set({ invitanteNombre: e.target.value })}
                placeholder="Nombre de quien invita al programa"
              />
              {errors.invitanteNombre ? (
                <p className="text-xs text-destructive">{errors.invitanteNombre}</p>
              ) : null}
            </div>
          ) : null}

          {isColabTipo ? (
            <div className="sm:col-span-2 space-y-1.5">
              <Label>{draft.tipo === 'excolaborador' ? 'Excolaborador' : 'Colaborador'}</Label>
              <Input
                value={colabQ || draft.colaboradorNombre}
                onChange={(e) => {
                  setColabQ(e.target.value);
                  set({ colaboradorNombre: e.target.value, colaboradorBukId: null });
                }}
                placeholder={loadingColabs ? 'Cargando…' : 'Buscar por nombre o documento'}
              />
              {colabQ.trim() && colabOptions.length > 0 ? (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-border">
                  {colabOptions.map((c) => (
                    <button
                      key={c.bukId}
                      type="button"
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        set({
                          colaboradorBukId: c.bukId,
                          colaboradorNombre: c.fullName,
                          sede: draft.sede || c.sede || '',
                        });
                        setColabQ('');
                      }}
                    >
                      {c.fullName}
                      {c.sede ? <span className="text-muted-foreground"> · {c.sede}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
              {errors.colaboradorNombre ? (
                <p className="text-xs text-destructive">{errors.colaboradorNombre}</p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label>{isInfluencer ? 'Nombre del influencer' : 'Propietario'}</Label>
            <Input
              value={draft.propietarioNombre}
              onChange={(e) => set({ propietarioNombre: e.target.value })}
              placeholder={isInfluencer ? 'Ej. Paul Martin' : undefined}
            />
            {errors.propietarioNombre ? (
              <p className="text-xs text-destructive">{errors.propietarioNombre}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label>DNI / CE{isInfluencer ? ' (opcional)' : ''}</Label>
            <Input
              value={draft.documento}
              onChange={(e) => set({ documento: e.target.value })}
              inputMode="numeric"
            />
            {errors.documento ? <p className="text-xs text-destructive">{errors.documento}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>Teléfono{isInfluencer ? ' (opcional)' : ''}</Label>
            <Input
              value={draft.telefono}
              onChange={(e) => set({ telefono: e.target.value })}
              inputMode="tel"
            />
            {errors.telefono ? <p className="text-xs text-destructive">{errors.telefono}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>Sede</Label>
            {sedes.length > 0 ? (
              <Select value={draft.sede || '__none__'} onValueChange={(v) => set({ sede: v === '__none__' ? '' : v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Sede" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sin sede</SelectItem>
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
          </div>

          <div className={isInfluencer ? 'sm:col-span-2 space-y-1.5' : 'space-y-1.5'}>
            <Label>{isInfluencer ? 'Mascota(s) afiliada(s)' : 'Mascota'}</Label>
            <Input
              value={draft.mascotaNombre}
              onChange={(e) => set({ mascotaNombre: e.target.value })}
              placeholder={isInfluencer ? 'Ej. Eva y Luna / Catalina y Ozzy' : undefined}
            />
            {errors.mascotaNombre ? (
              <p className="text-xs text-destructive">{errors.mascotaNombre}</p>
            ) : null}
          </div>

          {isInfluencer ? (
            <>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Plan afiliado (opcional)</Label>
                <Input
                  value={draft.planNombre}
                  onChange={(e) => set({ planNombre: e.target.value })}
                  placeholder="Ej. Plan Salud Protección / Plan Salud Perros Senior"
                />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Beneficios específicos</Label>
                <Textarea
                  value={draft.beneficiosTexto}
                  onChange={(e) => set({ beneficiosTexto: e.target.value })}
                  rows={6}
                  placeholder="Consultas, vacunas, baños, especialidades, etc."
                />
                {errors.beneficiosTexto ? (
                  <p className="text-xs text-destructive">{errors.beneficiosTexto}</p>
                ) : null}
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Exclusiones / no incluye</Label>
                <Textarea
                  value={draft.exclusionesNota}
                  onChange={(e) => set({ exclusionesNota: e.target.value })}
                  rows={2}
                  placeholder="Ej. No incluye ecografías, ambulancia, farmacia…"
                />
              </div>
            </>
          ) : null}
          {!isInfluencer ? (
            <>
              <div className="space-y-1.5">
                <Label>Fecha de nacimiento</Label>
                <Input
                  type="date"
                  value={draft.mascotaFechaNac}
                  onChange={(e) => set({ mascotaFechaNac: e.target.value })}
                />
                {errors.mascotaFechaNac ? (
                  <p className="text-xs text-destructive">{errors.mascotaFechaNac}</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label>Especie</Label>
                <Input
                  value={draft.especie}
                  onChange={(e) => set({ especie: e.target.value })}
                  placeholder="Perro, gato…"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Raza</Label>
                <Input value={draft.raza} onChange={(e) => set({ raza: e.target.value })} />
              </div>
            </>
          ) : null}

          {!isInfluencer ? (
            <>
              <div className="space-y-1.5">
                <Label>Descuento sugerido %</Label>
                <Input
                  value={draft.descuentoPct}
                  onChange={(e) => set({ descuentoPct: e.target.value })}
                  inputMode="decimal"
                  placeholder="Opcional"
                />
                {errors.descuentoPct ? (
                  <p className="text-xs text-destructive">{errors.descuentoPct}</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label>Vigencia hasta</Label>
                <Input
                  type="date"
                  value={draft.vigenciaHasta}
                  onChange={(e) => set({ vigenciaHasta: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Relación / nota</Label>
                <Input
                  value={draft.relacionNota}
                  onChange={(e) => set({ relacionNota: e.target.value })}
                  placeholder="Parentesco u observación breve"
                />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label>Nota de solicitud</Label>
                <Textarea
                  value={draft.notaSolicitud}
                  onChange={(e) => set({ notaSolicitud: e.target.value })}
                  rows={2}
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Nota interna (opcional)</Label>
              <Textarea
                value={draft.notaSolicitud}
                onChange={(e) => set({ notaSolicitud: e.target.value })}
                rows={2}
              />
            </div>
          )}

          <div className="sm:col-span-2 space-y-1.5">
            <Label>Foto de la mascota</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => cameraRef.current?.click()}
                className={cn(
                  'relative flex min-h-[110px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-3 text-sm transition',
                  errors.photo
                    ? 'border-rose-500/60 bg-rose-500/5'
                    : 'border-teal-500/40 hover:bg-teal-500/5'
                )}
              >
                {photoBusy ? (
                  <Loader2 className="h-7 w-7 animate-spin text-teal-500" />
                ) : photoPreview ? (
                  <>
                    <img src={photoPreview} alt="Mascota" className="max-h-28 rounded-md object-contain" />
                    <span className="text-xs text-muted-foreground">Toca para volver a tomar</span>
                  </>
                ) : (
                  <>
                    <Camera className="h-7 w-7 text-teal-500" />
                    <span className="font-medium">Tomar foto</span>
                    <span className="text-xs text-muted-foreground">Abre la cámara del celular</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => galleryRef.current?.click()}
                className="flex min-h-[110px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-400/50 p-3 text-sm transition hover:bg-muted/40"
              >
                <ImagePlus className="h-7 w-7 text-slate-500" />
                <span className="font-medium">Galería</span>
                <span className="text-xs text-muted-foreground">Elegir imagen existente</span>
              </button>
            </div>
            {photoPreview ? (
              <Button type="button" variant="ghost" size="sm" className="mt-1 h-8 px-2" onClick={clearPhoto}>
                <X className="mr-1 h-3.5 w-3.5" /> Quitar foto
              </Button>
            ) : null}
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void onPhoto(e.target.files?.[0] ?? null)}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void onPhoto(e.target.files?.[0] ?? null)}
            />
            {errors.photo ? <p className="text-xs text-destructive">{errors.photo}</p> : null}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {editing ? 'Guardar' : isInfluencer ? 'Registrar influencer' : 'Solicitar aprobación'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

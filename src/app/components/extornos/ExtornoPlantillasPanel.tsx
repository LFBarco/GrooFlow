import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  FilePlus2,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import type { ExtornoFieldSection, ExtornoFieldType, ExtornoPlantilla, ExtornoTemplateField } from '../../types/extornos';
import {
  createExtornoPlantilla,
  deleteExtornoPlantilla,
  duplicateExtornoPlantilla,
  ExtornosApiError,
  updateExtornoPlantilla,
} from '../../utils/extornosApi';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { cn } from '../ui/utils';

const SECTION_LABEL: Record<ExtornoFieldSection, string> = {
  admin: 'Administrador',
  auditoria: 'Auditoría',
  finanzas: 'Finanzas / Tesorería',
};

const TYPE_LABEL: Record<ExtornoFieldType, string> = {
  text: 'Texto',
  email: 'Correo',
  date: 'Fecha',
  money: 'Monto',
  textarea: 'Texto largo',
  select: 'Lista',
  sede: 'Sede',
};

const BUILTIN_CATALOG: ExtornoTemplateField[] = [
  { key: 'sede', label: 'Sede', type: 'sede', section: 'admin', required: true, enabled: true, orden: 10 },
  { key: 'fechaSolicitud', label: 'Fecha de solicitud', type: 'date', section: 'admin', required: true, enabled: true, orden: 20 },
  { key: 'clienteNombre', label: 'Nombre y apellido del cliente', type: 'text', section: 'admin', required: true, enabled: true, orden: 30 },
  { key: 'clienteDocumento', label: 'DNI / C.E / Pasaporte', type: 'text', section: 'admin', required: true, enabled: true, orden: 40 },
  { key: 'clienteCorreo', label: 'Correo', type: 'email', section: 'admin', required: false, enabled: true, orden: 50 },
  { key: 'mascotaNombre', label: 'Mascota', type: 'text', section: 'admin', required: true, enabled: true, orden: 60 },
  { key: 'parentesco', label: 'Parentesco con dueño', type: 'text', section: 'admin', required: false, enabled: true, orden: 70 },
  { key: 'boleta', label: 'Boleta', type: 'text', section: 'admin', required: true, enabled: true, orden: 80 },
  { key: 'monto', label: 'Monto', type: 'money', section: 'admin', required: true, enabled: true, orden: 90 },
  { key: 'motivo', label: 'Motivo', type: 'textarea', section: 'admin', required: true, enabled: true, orden: 100 },
  { key: 'cuentaBancaria', label: 'Cuenta bancaria', type: 'text', section: 'admin', required: false, enabled: true, orden: 110 },
  { key: 'entidadBancaria', label: 'Entidad bancaria', type: 'text', section: 'admin', required: false, enabled: true, orden: 120 },
  { key: 'metodoPagoSolicitado', label: 'Método de pago solicitado', type: 'select', section: 'admin', required: false, enabled: true, orden: 130, options: ['transferencia', 'visa', 'efectivo', 'otro'] },
  { key: 'adminSolicitaNombre', label: 'Administrador que solicita', type: 'text', section: 'admin', required: true, enabled: true, orden: 140 },
  { key: 'fechaRecepcion', label: 'Fecha de recepción', type: 'date', section: 'auditoria', required: false, enabled: true, orden: 210 },
  { key: 'validacionNota', label: 'Validación de extorno', type: 'textarea', section: 'auditoria', required: false, enabled: true, orden: 220 },
  { key: 'auditorNombre', label: 'Nombre del auditor', type: 'text', section: 'auditoria', required: false, enabled: true, orden: 230 },
  { key: 'fechaProceso', label: 'Fecha de proceso', type: 'date', section: 'finanzas', required: false, enabled: true, orden: 310 },
  { key: 'metodoPagoReal', label: 'Método de pago', type: 'select', section: 'finanzas', required: false, enabled: true, orden: 320, options: ['transferencia', 'visa', 'efectivo', 'otro'] },
  { key: 'autorizadoPor', label: 'Autorizado por', type: 'text', section: 'finanzas', required: false, enabled: true, orden: 330 },
  { key: 'referenciaPago', label: 'Referencia / nro. operación', type: 'text', section: 'finanzas', required: false, enabled: true, orden: 340 },
];

function sortFields(fields: ExtornoTemplateField[] | null | undefined) {
  return (Array.isArray(fields) ? fields : []).slice().sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}

function PreviewField({ field }: { field: ExtornoTemplateField }) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {field.label}
        {field.required ? <span className="text-rose-500"> *</span> : null}
      </div>
      {field.type === 'textarea' ? (
        <div className="h-14 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-400">
          {field.placeholder || 'Texto…'}
        </div>
      ) : field.type === 'select' || field.type === 'sede' ? (
        <div className="flex h-9 items-center rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-400">
          Seleccionar…
        </div>
      ) : (
        <div className="flex h-9 items-center rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-400">
          {field.placeholder || TYPE_LABEL[field.type]}
        </div>
      )}
    </div>
  );
}

export function ExtornoPlantillasPanel({
  items: itemsProp,
  onChange,
}: {
  items: ExtornoPlantilla[];
  onChange: (items: ExtornoPlantilla[]) => void;
}) {
  const items = Array.isArray(itemsProp) ? itemsProp : [];
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<ExtornoPlantilla | null>(null);
  const [draftNombre, setDraftNombre] = useState('');
  const [draftTitulo, setDraftTitulo] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftFields, setDraftFields] = useState<ExtornoTemplateField[]>([]);
  const [sectionFilter, setSectionFilter] = useState<'all' | ExtornoFieldSection>('all');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [newNombre, setNewNombre] = useState('');
  const [newTitulo, setNewTitulo] = useState('SOLICITUD DE EXTORNO');
  const [newMode, setNewMode] = useState<'blank' | 'standard' | 'clone'>('standard');
  const [cloneFrom, setCloneFrom] = useState('');

  const openEditor = (p: ExtornoPlantilla) => {
    setEditor(p);
    setDraftNombre(p.nombre);
    setDraftTitulo(p.titulo);
    setDraftDesc(p.descripcion || '');
    setDraftFields(sortFields(p.fields));
    setSectionFilter('all');
  };

  const visibleFields = useMemo(() => {
    const sorted = sortFields(draftFields);
    if (sectionFilter === 'all') return sorted;
    return sorted.filter((f) => f.section === sectionFilter);
  }, [draftFields, sectionFilter]);

  const missingBuiltin = useMemo(() => {
    const keys = new Set(draftFields.map((f) => f.key));
    return BUILTIN_CATALOG.filter((f) => !keys.has(f.key));
  }, [draftFields]);

  const upsertLocal = (item: ExtornoPlantilla) => {
    onChange(
      [...items.filter((x) => x.id !== item.id), item].sort((a, b) => {
        if (a.esDefault !== b.esDefault) return a.esDefault ? -1 : 1;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
    );
  };

  const createForm = async () => {
    const nombre = newNombre.trim() || 'Nuevo formulario';
    setBusy(true);
    try {
      let item: ExtornoPlantilla;
      if (newMode === 'clone') {
        const from = cloneFrom || items[0]?.id;
        if (!from) throw new Error('No hay formulario para duplicar');
        item = await duplicateExtornoPlantilla(from, nombre);
        if (newTitulo.trim()) {
          item = await updateExtornoPlantilla(item.id, { titulo: newTitulo.trim(), nombre });
        }
      } else if (newMode === 'blank') {
        item = await createExtornoPlantilla({
          nombre,
          titulo: newTitulo.trim() || 'SOLICITUD DE EXTORNO',
          fields: [
            { key: 'sede', label: 'Sede', type: 'sede', section: 'admin', required: true, enabled: true, orden: 10 },
            { key: 'clienteNombre', label: 'Cliente', type: 'text', section: 'admin', required: true, enabled: true, orden: 20 },
            { key: 'monto', label: 'Monto', type: 'money', section: 'admin', required: true, enabled: true, orden: 30 },
            { key: 'motivo', label: 'Motivo', type: 'textarea', section: 'admin', required: true, enabled: true, orden: 40 },
            {
              key: 'adminSolicitaNombre',
              label: 'Administrador',
              type: 'text',
              section: 'admin',
              required: true,
              enabled: true,
              orden: 50,
            },
          ],
        });
      } else {
        item = await createExtornoPlantilla({
          nombre,
          titulo: newTitulo.trim() || 'SOLICITUD DE EXTORNO',
          fields: BUILTIN_CATALOG,
        });
      }
      upsertLocal(item);
      setCreateOpen(false);
      setNewNombre('');
      openEditor(item);
      toast.success('Formulario creado');
    } catch (e) {
      toast.error(e instanceof ExtornosApiError ? e.message : 'No se pudo crear');
    } finally {
      setBusy(false);
    }
  };

  const saveEditor = async () => {
    if (!editor) return;
    setBusy(true);
    try {
      const item = await updateExtornoPlantilla(editor.id, {
        nombre: draftNombre.trim() || editor.nombre,
        titulo: draftTitulo.trim() || editor.titulo,
        descripcion: draftDesc.trim() || null,
        fields: sortFields(draftFields).map((f, i) => ({ ...f, orden: (i + 1) * 10 })),
      });
      upsertLocal(item);
      setEditor(item);
      setDraftFields(sortFields(item.fields));
      toast.success('Formulario guardado');
    } catch (e) {
      toast.error(e instanceof ExtornosApiError ? e.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  };

  const setDefault = async (p: ExtornoPlantilla) => {
    setBusy(true);
    try {
      const item = await updateExtornoPlantilla(p.id, { esDefault: true, activo: true });
      onChange(
        items.map((x) =>
          x.id === item.id ? item : { ...x, esDefault: false }
        )
      );
      toast.success(`“${item.nombre}” es ahora la predeterminada`);
    } catch (e) {
      toast.error(e instanceof ExtornosApiError ? e.message : 'No se pudo actualizar');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: ExtornoPlantilla) => {
    if (!confirm(`¿Eliminar el formulario “${p.nombre}”?`)) return;
    setBusy(true);
    try {
      await deleteExtornoPlantilla(p.id);
      onChange(items.filter((x) => x.id !== p.id));
      if (editor?.id === p.id) setEditor(null);
      toast.success('Formulario eliminado');
    } catch (e) {
      toast.error(e instanceof ExtornosApiError ? e.message : 'No se pudo eliminar');
    } finally {
      setBusy(false);
    }
  };

  const moveField = (key: string, dir: -1 | 1) => {
    const sorted = sortFields(draftFields);
    const idx = sorted.findIndex((f) => f.key === key);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= sorted.length) return;
    const tmp = sorted[idx];
    sorted[idx] = sorted[j];
    sorted[j] = tmp;
    setDraftFields(sorted.map((f, i) => ({ ...f, orden: (i + 1) * 10 })));
  };

  const patchField = (key: string, patch: Partial<ExtornoTemplateField>) => {
    setDraftFields((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  };

  const addCustomField = () => {
    const n = draftFields.filter((f) => f.custom).length + 1;
    const key = `extra_campo_${Date.now().toString(36)}`;
    setDraftFields((prev) =>
      sortFields([
        ...prev,
        {
          key,
          label: `Campo personalizado ${n}`,
          type: 'text',
          section: sectionFilter === 'all' ? 'admin' : sectionFilter,
          required: false,
          enabled: true,
          orden: (prev.length + 1) * 10,
          custom: true,
          placeholder: '',
        },
      ])
    );
  };

  const addBuiltin = (field: ExtornoTemplateField) => {
    setDraftFields((prev) => sortFields([...prev, { ...field, orden: (prev.length + 1) * 10 }]));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-rose-200/70 bg-gradient-to-br from-rose-50 via-white to-slate-50 p-4 dark:border-rose-900/40 dark:from-rose-950/30 dark:via-background dark:to-background">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Formularios / plantillas</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Crea varios formularios de extorno, edítalos visualmente y marca uno como predeterminado para las nuevas
            solicitudes.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} disabled={busy}>
          <FilePlus2 className="mr-1.5 h-4 w-4" /> Nuevo formulario
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((p) => (
          <div
            key={p.id}
            className={cn(
              'group relative overflow-hidden rounded-2xl border bg-card p-4 shadow-sm transition hover:shadow-md',
              p.esDefault ? 'border-rose-300 ring-1 ring-rose-200 dark:border-rose-700 dark:ring-rose-900' : 'border-border/70'
            )}
          >
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500 via-amber-400 to-slate-300" />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate font-semibold">{p.nombre}</h3>
                  {p.esDefault ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-800 dark:bg-rose-900/50 dark:text-rose-100">
                      <Star className="h-3 w-3" /> Predeterminada
                    </span>
                  ) : null}
                  {!p.activo ? (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-700">Inactiva</span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-sm text-muted-foreground">{p.titulo}</p>
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
              {p.descripcion || 'Sin descripción'}
            </p>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>{p.camposActivos} campos activos</span>
              <span>v{p.version}</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => openEditor(p)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
              </Button>
              {!p.esDefault ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void setDefault(p)}>
                  <Star className="mr-1 h-3.5 w-3.5" /> Predeterminada
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  void duplicateExtornoPlantilla(p.id)
                    .then((item) => {
                      upsertLocal(item);
                      toast.success('Copia creada');
                      openEditor(item);
                    })
                    .catch((e) => toast.error(e instanceof Error ? e.message : 'Error'));
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
              {!p.esDefault ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(p)}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </Button>
              ) : null}
            </div>
          </div>
        ))}
        {items.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            Aún no hay formularios. Crea el primero para empezar.
          </div>
        ) : null}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nuevo formulario de extorno</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nombre interno</Label>
              <Input
                placeholder="Ej. Extorno por transferencia"
                value={newNombre}
                onChange={(e) => setNewNombre(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Título en la planilla</Label>
              <Input value={newTitulo} onChange={(e) => setNewTitulo(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Partir de</Label>
              <Select value={newMode} onValueChange={(v) => setNewMode(v as typeof newMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Plantilla completa estándar</SelectItem>
                  <SelectItem value="blank">Formulario mínimo</SelectItem>
                  <SelectItem value="clone">Duplicar uno existente</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {newMode === 'clone' ? (
              <div className="space-y-1">
                <Label>Formulario a duplicar</Label>
                <Select
                  value={cloneFrom || items[0]?.id || undefined}
                  onValueChange={setCloneFrom}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((p) => (
                      <SelectItem key={p.id} value={p.id || 'x'}>
                        {p.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={busy || (newMode === 'clone' && !cloneFrom && !items[0])} onClick={() => void createForm()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Crear y editar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editor} onOpenChange={(o) => !o && setEditor(null)}>
        <DialogContent className="flex max-h-[94vh] max-w-6xl flex-col gap-0 overflow-hidden p-0">
          {editor ? (
            <>
              <div className="border-b bg-slate-950 px-5 py-4 text-white">
                <DialogHeader>
                  <DialogTitle className="text-white">Editar formulario · {editor.nombre}</DialogTitle>
                </DialogHeader>
                <p className="mt-1 text-xs text-slate-300">
                  Activa, ordena y personaliza campos. Agrega campos propios si el estándar no alcanza.
                </p>
              </div>
              <div className="grid min-h-0 flex-1 gap-0 overflow-hidden lg:grid-cols-[1.15fr_0.85fr]">
                <div className="min-h-0 space-y-3 overflow-y-auto p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Nombre</Label>
                      <Input value={draftNombre} onChange={(e) => setDraftNombre(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Título planilla</Label>
                      <Input value={draftTitulo} onChange={(e) => setDraftTitulo(e.target.value)} />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Descripción</Label>
                      <Textarea rows={2} value={draftDesc} onChange={(e) => setDraftDesc(e.target.value)} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={sectionFilter}
                      onValueChange={(v) => setSectionFilter(v as typeof sectionFilter)}
                    >
                      <SelectTrigger className="w-[200px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas las secciones</SelectItem>
                        <SelectItem value="admin">Administrador</SelectItem>
                        <SelectItem value="auditoria">Auditoría</SelectItem>
                        <SelectItem value="finanzas">Finanzas</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button type="button" size="sm" variant="secondary" onClick={addCustomField}>
                      <Plus className="mr-1 h-3.5 w-3.5" /> Campo personalizado
                    </Button>
                    {missingBuiltin.length > 0 ? (
                      <Select
                        onValueChange={(key) => {
                          const f = missingBuiltin.find((x) => x.key === key);
                          if (f) addBuiltin(f);
                        }}
                      >
                        <SelectTrigger className="w-[220px]">
                          <SelectValue placeholder="Añadir campo estándar" />
                        </SelectTrigger>
                        <SelectContent>
                          {missingBuiltin.map((f) => (
                            <SelectItem key={f.key} value={f.key}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    {visibleFields.map((f) => (
                      <div
                        key={f.key}
                        className={cn(
                          'rounded-xl border p-3',
                          f.enabled ? 'border-border bg-background' : 'border-dashed bg-muted/30 opacity-70'
                        )}
                      >
                        <div className="flex flex-wrap items-start gap-2">
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                className="max-w-sm font-medium"
                                value={f.label}
                                onChange={(e) => patchField(f.key, { label: e.target.value })}
                              />
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {SECTION_LABEL[f.section]}
                              </span>
                              {f.custom ? (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                                  Personalizado
                                </span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap gap-3 text-xs">
                              <label className="inline-flex items-center gap-1.5">
                                <Checkbox
                                  checked={f.enabled}
                                  onCheckedChange={(v) => patchField(f.key, { enabled: Boolean(v) })}
                                />
                                Visible
                              </label>
                              <label className="inline-flex items-center gap-1.5">
                                <Checkbox
                                  checked={f.required}
                                  onCheckedChange={(v) => patchField(f.key, { required: Boolean(v) })}
                                />
                                Obligatorio
                              </label>
                              {f.custom ? (
                                <>
                                  <Select
                                    value={f.type}
                                    onValueChange={(v) => patchField(f.key, { type: v as ExtornoFieldType })}
                                  >
                                    <SelectTrigger className="h-8 w-[130px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {Object.entries(TYPE_LABEL).map(([k, lab]) => (
                                        <SelectItem key={k} value={k}>
                                          {lab}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Select
                                    value={f.section}
                                    onValueChange={(v) => patchField(f.key, { section: v as ExtornoFieldSection })}
                                  >
                                    <SelectTrigger className="h-8 w-[150px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="admin">Administrador</SelectItem>
                                      <SelectItem value="auditoria">Auditoría</SelectItem>
                                      <SelectItem value="finanzas">Finanzas</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </>
                              ) : null}
                            </div>
                            {f.custom && f.type === 'select' ? (
                              <Input
                                className="text-xs"
                                placeholder="Opciones separadas por coma"
                                value={(f.options || []).join(', ')}
                                onChange={(e) =>
                                  patchField(f.key, {
                                    options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                                  })
                                }
                              />
                            ) : null}
                          </div>
                          <div className="flex flex-col gap-1">
                            <Button type="button" size="icon" variant="ghost" onClick={() => moveField(f.key, -1)}>
                              <ArrowUp className="h-4 w-4" />
                            </Button>
                            <Button type="button" size="icon" variant="ghost" onClick={() => moveField(f.key, 1)}>
                              <ArrowDown className="h-4 w-4" />
                            </Button>
                            {f.custom ? (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setDraftFields((prev) => prev.filter((x) => x.key !== f.key))}
                              >
                                <Trash2 className="h-4 w-4 text-rose-600" />
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                    {visibleFields.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No hay campos en esta sección.</p>
                    ) : null}
                  </div>
                </div>

                <div className="min-h-0 overflow-y-auto border-t bg-slate-100/80 p-4 dark:border-border dark:bg-slate-950/40 lg:border-l lg:border-t-0">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Eye className="h-4 w-4" /> Vista previa
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setPreviewOpen((v) => !v)}>
                      {previewOpen ? 'Ocultar' : 'Mostrar'}
                    </Button>
                  </div>
                  {previewOpen ? (
                    <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
                      <div className="bg-[#1e3a5f] px-4 py-3 text-center text-sm font-semibold tracking-wide text-white">
                        {draftTitulo || 'SOLICITUD DE EXTORNO'}
                      </div>
                      <div className="space-y-4 p-4">
                        {(['admin', 'auditoria', 'finanzas'] as ExtornoFieldSection[]).map((sec) => {
                          const fields = sortFields(draftFields).filter((f) => f.enabled && f.section === sec);
                          if (!fields.length) return null;
                          return (
                            <div key={sec}>
                              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#1e3a5f] dark:text-sky-300">
                                {SECTION_LABEL[sec]}
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                {fields.map((f) => (
                                  <div key={f.key} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                                    <PreviewField field={f} />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3">
                <Button variant="outline" onClick={() => setEditor(null)}>
                  Cerrar
                </Button>
                <Button disabled={busy} onClick={() => void saveEditor()}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Guardar cambios
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useId, useRef, useState } from 'react';
import { Download, Eye, FileText, ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';

import type { FleetVehicleDocument } from '../../types/fleet';
import { compressReceiptImage } from '../common/ReceiptCapture';
import { Button } from '../ui/button';
import { Label } from '../ui/label';

const MAX_FILE_BYTES = 1_800_000;

function newDocId() {
  return `fvdoc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isPdf(doc: FleetVehicleDocument | undefined): boolean {
  if (!doc) return false;
  return (
    (doc.mimeType || '').toLowerCase().includes('pdf') ||
    doc.dataUrl.startsWith('data:application/pdf') ||
    /\.pdf$/i.test(doc.fileName || '')
  );
}

function isImage(doc: FleetVehicleDocument | undefined): boolean {
  if (!doc) return false;
  if (isPdf(doc)) return false;
  return (
    (doc.mimeType || '').toLowerCase().startsWith('image/') ||
    doc.dataUrl.startsWith('data:image/') ||
    /\.(jpe?g|png|gif|webp|bmp)$/i.test(doc.fileName || '')
  );
}

type Props = {
  label: string;
  hint?: string;
  value?: FleetVehicleDocument;
  onChange: (next: FleetVehicleDocument | undefined) => void;
  disabled?: boolean;
};

/** Campo de adjunto (foto/PDF) con vista previa y descarga, para SOAT / póliza. */
export function FleetVehicleDocumentField({ label, hint, value, onChange, disabled }: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const pickFile = async (file: File | undefined) => {
    if (!file || disabled) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error(`Archivo muy grande (máx ~1.8 MB): ${file.name}`);
      return;
    }
    const okType =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(jpe?g|png|gif|webp|bmp|pdf)$/i.test(file.name);
    if (!okType) {
      toast.error('Usa una foto (JPG/PNG) o un PDF.');
      return;
    }
    setBusy(true);
    try {
      let dataUrl: string;
      let mimeType = file.type || 'application/octet-stream';
      let fileName = file.name;
      if (file.type.startsWith('image/')) {
        dataUrl = await compressReceiptImage(file);
        mimeType = 'image/jpeg';
        if (!/\.jpe?g$/i.test(fileName)) {
          fileName = fileName.replace(/\.[^.]+$/, '') + '.jpg';
        }
      } else {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
      }
      onChange({
        id: value?.id || newDocId(),
        fileName,
        mimeType,
        dataUrl,
        uploadedAt: new Date().toISOString(),
      });
      toast.success(`${label} adjuntado.`);
    } catch {
      toast.error('No se pudo leer el archivo.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3 sm:col-span-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Label className="text-sm font-medium">{label}</Label>
          {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
        </div>
        {!disabled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            {value ? 'Cambiar' : 'Subir'}
          </Button>
        ) : null}
      </div>

      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        className="hidden"
        disabled={disabled || busy}
        onChange={(e) => void pickFile(e.target.files?.[0])}
      />

      {value?.dataUrl ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs">
            {isPdf(value) ? (
              <FileText className="h-4 w-4 shrink-0 text-rose-500" />
            ) : isImage(value) ? (
              <ImageIcon className="h-4 w-4 shrink-0 text-sky-500" />
            ) : (
              <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate font-medium" title={value.fileName}>
              {value.fileName}
            </span>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={() => setPreviewOpen(true)}>
            <Eye className="mr-1 h-3.5 w-3.5" />
            Ver
          </Button>
          <Button type="button" size="sm" variant="outline" asChild>
            <a href={value.dataUrl} download={value.fileName}>
              <Download className="mr-1 h-3.5 w-3.5" />
              Descargar
            </a>
          </Button>
          {!disabled ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:text-rose-500"
              onClick={() => onChange(undefined)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border/80 bg-background/50 px-3 py-4 text-xs text-muted-foreground transition hover:bg-muted/40 disabled:opacity-50"
        >
          <Paperclip className="h-4 w-4" />
          Toma una foto o sube PDF / imagen
        </button>
      )}

      {previewOpen && value?.dataUrl ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={value.fileName}
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative flex max-h-[92vh] w-[min(96vw,56rem)] flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium">{value.fileName}</p>
              <div className="flex shrink-0 gap-2">
                <Button type="button" size="sm" variant="outline" asChild>
                  <a href={value.dataUrl} download={value.fileName}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    Descargar
                  </a>
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewOpen(false)}>
                  Cerrar
                </Button>
              </div>
            </div>
            <div className="flex min-h-[50vh] flex-1 items-center justify-center overflow-auto rounded-lg bg-muted/30 p-2">
              {isPdf(value) ? (
                <iframe title={value.fileName} src={value.dataUrl} className="h-[70vh] w-full rounded-md bg-white" />
              ) : (
                <img
                  src={value.dataUrl}
                  alt={value.fileName}
                  className="max-h-[75vh] max-w-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

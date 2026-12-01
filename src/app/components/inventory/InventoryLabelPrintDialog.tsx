import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';

import type { InventoryEquipment } from '../../types/inventory';
import {
  LABEL_SIZE_PRESETS,
  downloadLabelPngSample,
  loadLabelPrintOptions,
  printInventoryLabels,
  saveLabelPrintOptions,
  type LabelPrintOptions,
  type LabelSizeId,
  type LabelSymbology,
} from '../../utils/inventoryLabelPrint';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Switch } from '../ui/switch';

type InventoryLabelPrintDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  equipment: InventoryEquipment[];
  /** Texto de origen: "seleccionados" o "filtrados". */
  scopeLabel: string;
  /** Tras imprimir: actualizar fecha de impresión en el inventario. */
  onPrinted?: (equipmentIds: string[]) => void;
};

export function InventoryLabelPrintDialog({
  open,
  onOpenChange,
  equipment,
  scopeLabel,
  onPrinted,
}: InventoryLabelPrintDialogProps) {
  const [opts, setOpts] = useState<LabelPrintOptions>(() => loadLabelPrintOptions());
  const [printing, setPrinting] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (open) setOpts(loadLabelPrintOptions());
  }, [open]);

  const update = (partial: Partial<LabelPrintOptions>) => {
    setOpts((prev) => {
      const next = { ...prev, ...partial };
      saveLabelPrintOptions(next);
      return next;
    });
  };

  const preset = LABEL_SIZE_PRESETS.find((p) => p.id === opts.sizeId) ?? LABEL_SIZE_PRESETS[0];
  const printable = equipment.filter((e) => e.code.trim());
  const totalLabels = printable.length * opts.copies;
  const sheets = preset.sheet ? Math.ceil(totalLabels / (preset.sheet.cols * preset.sheet.rows)) : 0;

  const print = async () => {
    setPrinting(true);
    try {
      const n = await printInventoryLabels(printable, opts);
      if (n === 0) {
        toast.error('No hay equipos con código para imprimir.');
      } else {
        onPrinted?.(printable.map((e) => e.id));
        toast.success('Vista previa abierta', {
          description: `Configure papel ${preset.widthMm}×${preset.heightMm} mm en la térmica, luego pulse «Imprimir etiqueta».`,
        });
        onOpenChange(false);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo imprimir.';
      toast.error(msg, {
        description: 'Permita ventanas emergentes para este sitio e intente de nuevo.',
      });
    } finally {
      setPrinting(false);
    }
  };

  const downloadSample = async () => {
    const sample = printable[0];
    if (!sample) {
      toast.error('No hay equipos con código.');
      return;
    }
    setDownloading(true);
    try {
      await downloadLabelPngSample(sample, opts);
      toast.success('PNG descargado', {
        description: 'Ábralo en Fotos/Paint e imprímalo a la térmica. Si ahí sí sale, el fallo es el tamaño de papel en Chrome.',
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo descargar el PNG.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-sky-500" />
            Imprimir etiquetas
          </DialogTitle>
          <DialogDescription className="space-y-1.5">
            <span className="block">
              {printable.length} equipo(s) {scopeLabel}. Rollo térmico recomendado:{' '}
              <strong>50 × 25 mm</strong>.
            </span>
            <span className="block text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
              Si la luz parpadea 2 veces y no imprime: en Windows configure el papel de la térmica a{' '}
              <strong>
                {preset.widthMm}×{preset.heightMm} mm
              </strong>{' '}
              (Preferencias de impresión). Luego en Chrome: márgenes Ninguno · escala 100 % · sin “Ajustar a
              la página”.
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Tamaño de etiqueta</Label>
            <Select value={opts.sizeId} onValueChange={(v) => update({ sizeId: v as LabelSizeId })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LABEL_SIZE_PRESETS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">{preset.hint}</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Tipo de código</Label>
            <Select value={opts.symbology} onValueChange={(v) => update({ symbology: v as LabelSymbology })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="qr">QR (cámara del celular o lector 2D)</SelectItem>
                <SelectItem value="barcode">Código de barras Code128 (cualquier lector)</SelectItem>
                <SelectItem value="both">QR + código de barras</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
              Nombre
              <Switch checked={opts.showName} onCheckedChange={(v) => update({ showName: v })} />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
              Sede/ubicación
              <Switch checked={opts.showSede} onCheckedChange={(v) => update({ showSede: v })} />
            </label>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Copias por equipo</Label>
            <Input
              type="number"
              min={1}
              max={20}
              value={opts.copies}
              onChange={(e) => update({ copies: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
              className="w-24"
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Total: <span className="font-semibold text-foreground">{totalLabels}</span> etiqueta(s)
            {preset.sheet ? ` en ${sheets} hoja(s) A4` : ''}.
          </p>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2 sm:justify-between sm:space-x-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => void downloadSample()}
            disabled={downloading || printable.length === 0}
          >
            Descargar PNG prueba
          </Button>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void print()} disabled={printing || printable.length === 0}>
              <Printer className="h-4 w-4 mr-1" />
              Vista previa / Imprimir
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import React, { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import { Download, FileSpreadsheet, Loader2, Upload, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { InventoryCategoryDef, InventoryDataset } from '../../types/inventory';
import {
  applyInventoryImport,
  downloadInventoryImportTemplate,
  parseInventoryImportFile,
  type InventoryImportParseResult,
} from '../../utils/inventoryImportExport';

interface InventoryImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataset: InventoryDataset;
  categories: InventoryCategoryDef[];
  sedeOptions: string[];
  defaultSede: string;
  currentUserName?: string;
  onApplyImport: (
    nextDataset: InventoryDataset,
    summary: { createdCount: number; updatedCount: number }
  ) => Promise<boolean>;
}

export function InventoryImportDialog({
  open,
  onOpenChange,
  dataset,
  categories,
  sedeOptions,
  defaultSede,
  currentUserName,
  onApplyImport,
}: InventoryImportDialogProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<InventoryImportParseResult | null>(null);

  const reset = () => {
    setFileName('');
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setParsing(true);
    setFileName(file.name);
    try {
      const parsed = await parseInventoryImportFile(file, {
        dataset,
        categories,
        sedeOptions,
        defaultSede,
        currentUserName,
      });
      setResult(parsed);
      if (parsed.rows.length === 0) {
        toast.warning('El archivo no contiene filas de equipos válidas.');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo leer el archivo Excel/CSV.');
      setResult(null);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = async () => {
    if (!result) return;
    const validCount = result.createCount + result.updateCount;
    if (validCount === 0) {
      toast.error('No hay filas válidas para importar.');
      return;
    }
    setSaving(true);
    try {
      const { nextDataset, createdCount, updatedCount } = applyInventoryImport(dataset, result.rows);
      const ok = await onApplyImport(nextDataset, { createdCount, updatedCount });
      if (ok) {
        handleClose(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const validTotal = result ? result.createCount + result.updateCount : 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            Importar equipos (crear o actualizar)
          </DialogTitle>
          <DialogDescription>
            Sube un archivo Excel (.xlsx / .xls) o CSV. Si el <strong>Código</strong> ya existe, se actualizan
            solo las celdas con datos; si el Código está vacío o es nuevo, se crea un equipo nuevo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">
              ¿Primera vez? Descarga la plantilla con los encabezados oficiales, ejemplos e instrucciones.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => downloadInventoryImportTemplate(categories, sedeOptions)}
            >
              <Download className="h-4 w-4 mr-1.5" />
              Descargar plantilla Excel
            </Button>
          </div>

          <div
            className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center cursor-pointer hover:bg-muted/30 transition-colors"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0] ?? null;
              void handleFileChange(f);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
            {parsing ? (
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
            ) : (
              <Upload className="h-7 w-7 text-muted-foreground" />
            )}
            <div className="text-sm font-medium">
              {fileName ? `Archivo seleccionado: ${fileName}` : 'Haz clic o arrastra tu archivo Excel / CSV aquí'}
            </div>
            <div className="text-xs text-muted-foreground">
              Formatos admitidos: .xlsx, .xls, .csv (hoja «Equipos» o primera hoja)
            </div>
          </div>

          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className="gap-1.5 border-emerald-300 bg-emerald-50 text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Nuevos: {result.createCount}
                </Badge>
                <Badge variant="outline" className="gap-1.5 border-blue-300 bg-blue-50 text-blue-800">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizaciones: {result.updateCount}
                </Badge>
                {result.errorCount > 0 && (
                  <Badge variant="outline" className="gap-1.5 border-rose-300 bg-rose-50 text-rose-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Con error (se omiten): {result.errorCount}
                  </Badge>
                )}
              </div>

              <div className="rounded-lg border overflow-auto max-h-[300px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14">Fila</TableHead>
                      <TableHead className="w-28">Acción</TableHead>
                      <TableHead>Código</TableHead>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Sede</TableHead>
                      <TableHead>Detalle</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.rows.map((r) => (
                      <TableRow key={`${r.rowNumber}-${r.code}`}>
                        <TableCell className="text-xs text-muted-foreground">{r.rowNumber}</TableCell>
                        <TableCell>
                          {r.action === 'create' && (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[11px]">
                              Crear
                            </Badge>
                          )}
                          {r.action === 'update' && (
                            <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-[11px]">
                              Actualizar
                            </Badge>
                          )}
                          {r.action === 'error' && (
                            <Badge variant="destructive" className="text-[11px]">
                              Error
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{r.code}</TableCell>
                        <TableCell className="text-xs font-medium">{r.name || '—'}</TableCell>
                        <TableCell className="text-xs">{r.categoryLabel}</TableCell>
                        <TableCell className="text-xs">{r.sede}</TableCell>
                        <TableCell className="text-xs text-rose-600">
                          {r.error || (r.action === 'update' ? 'Actualiza campos llenos' : 'Alta nueva')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={saving || parsing || validTotal === 0}
          >
            {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
            Importar {validTotal > 0 ? `${validTotal} equipo(s)` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

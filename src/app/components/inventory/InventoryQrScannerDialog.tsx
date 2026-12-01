import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Keyboard, AlertTriangle } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

type InventoryQrScannerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (raw: string) => void;
  title?: string;
  description?: string;
  placeholder?: string;
  /** Inventario suele ir en mayúsculas; facturas SUNAT deben conservar el texto del QR. */
  preserveCase?: boolean;
  /** Evita abrir el teclado en móvil mientras se usa la cámara (recomendado para facturas). */
  autofocusManual?: boolean;
};

export function InventoryQrScannerDialog({
  open,
  onOpenChange,
  onScan,
  title = 'Escanear código de equipo',
  description = 'Apunta la cámara al QR o código de barras. Con un lector USB, escanea directamente sobre el campo de abajo.',
  placeholder = 'Ej. ANE-SJL-002',
  preserveCase = false,
  autofocusManual = true,
}: InventoryQrScannerDialogProps) {
  const rawId = useId();
  const regionId = `qr-region-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [starting, setStarting] = useState(false);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (!scanner) return;
    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
      scanner.clear();
    } catch {
      /* ignorar errores al cerrar la cámara */
    }
  }, []);

  const handleDecoded = useCallback(
    (raw: string) => {
      if (handledRef.current) return;
      handledRef.current = true;
      void stopScanner();
      onScan(raw);
    },
    [onScan, stopScanner]
  );

  useEffect(() => {
    let cancelled = false;
    let startTimer: ReturnType<typeof setTimeout> | undefined;

    if (!open) {
      handledRef.current = false;
      setCameraError(null);
      setManualCode('');
      void stopScanner();
      return;
    }

    handledRef.current = false;
    setCameraError(null);
    setStarting(true);

    const startScanner = async () => {
      // Esperar animación del Dialog + que el contenedor tenga tamaño real (diálogos anidados).
      let el: HTMLElement | null = null;
      for (let i = 0; i < 40; i++) {
        el = document.getElementById(regionId);
        if (el && el.clientWidth > 40 && el.clientHeight > 40) break;
        await new Promise((r) => setTimeout(r, 50));
      }

      if (cancelled) return;

      if (!el || el.clientWidth < 40) {
        setCameraError('No se pudo inicializar el visor de la cámara. Puedes pegar el texto del QR abajo.');
        setStarting(false);
        return;
      }

      try {
        const scanner = new Html5Qrcode(regionId, {
          verbose: false,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
          ],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;

        const config = {
          fps: 12,
          qrbox: (w: number, h: number) => ({
            width: Math.max(180, Math.floor(Math.min(w * 0.88, 360))),
            height: Math.max(180, Math.floor(Math.min(h * 0.72, 280))),
          }),
          aspectRatio: 1.333,
        };

        // facingMode es más fiable en móviles que elegir por id de cámara.
        try {
          await scanner.start(
            { facingMode: 'environment' },
            config,
            (text) => handleDecoded(text),
            () => undefined
          );
        } catch {
          if (cancelled) return;
          const cameras = await Html5Qrcode.getCameras().catch(() => []);
          if (cancelled) return;
          if (!cameras || cameras.length === 0) {
            setCameraError(
              'No se detectó cámara o falta permiso en el navegador. Puedes pegar el texto del QR abajo.'
            );
            setStarting(false);
            return;
          }
          const rear = cameras.find((c) => /back|rear|environment/i.test(c.label));
          const cameraId = rear?.id ?? cameras[cameras.length - 1].id;
          await scanner.start(
            cameraId,
            config,
            (text) => handleDecoded(text),
            () => undefined
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            typeof err === 'string'
              ? err
              : err instanceof Error
                ? err.message
                : 'No se pudo acceder a la cámara. Usa el texto del QR abajo.';
          setCameraError(msg);
        }
      } finally {
        if (!cancelled) {
          setStarting(false);
        }
      }
    };

    // Dar tiempo a que el Dialog termine de montarse (sobre todo anidado en Cashback).
    startTimer = setTimeout(() => {
      void startScanner();
    }, 320);

    return () => {
      cancelled = true;
      if (startTimer) clearTimeout(startTimer);
      void stopScanner();
    };
  }, [open, regionId, handleDecoded, stopScanner]);

  const submitManual = () => {
    const code = manualCode.trim();
    if (!code) return;
    handledRef.current = true;
    void stopScanner();
    onScan(code);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="z-[70] max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-sky-500" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div
            id={regionId}
            className="flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-sky-500/20 bg-muted/30 [&_video]:h-auto [&_video]:w-full [&_video]:rounded-lg"
          />

          {starting && (
            <p className="animate-pulse text-center text-sm text-sky-400">Iniciando cámara…</p>
          )}

          {cameraError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>{cameraError}</span>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Keyboard className="h-3.5 w-3.5" />
              Pegar / ingreso manual del QR
            </Label>
            <div className="flex gap-2">
              <Input
                autoFocus={autofocusManual}
                placeholder={placeholder}
                value={manualCode}
                onChange={(e) =>
                  setManualCode(preserveCase ? e.target.value : e.target.value.toUpperCase())
                }
                onKeyDown={(e) => e.key === 'Enter' && submitManual()}
                className="bg-background border-border font-mono text-sm"
              />
              <Button
                type="button"
                variant="default"
                className="bg-sky-600 text-white hover:bg-sky-500"
                onClick={submitManual}
              >
                Usar
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

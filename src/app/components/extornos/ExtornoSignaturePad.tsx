import { useEffect, useRef } from 'react';
import { Button } from '../ui/button';
import { Label } from '../ui/label';

/** Lienzo de firma digital (PNG data URL). No redibuja mientras el trazo sale del propio lienzo. */
export function ExtornoSignaturePad({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const emitted = useRef<string | undefined>(undefined);
  const ready = useRef(false);

  const ensureSize = () => {
    const c = canvasRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const pxW = Math.max(1, Math.round(rect.width * dpr));
    const pxH = Math.max(1, Math.round(rect.height * dpr));
    if (c.width !== pxW || c.height !== pxH) {
      c.width = pxW;
      c.height = pxH;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return { ctx, w: rect.width, h: rect.height };
  };

  const paint = (src?: string) => {
    const sized = ensureSize();
    if (!sized) return;
    sized.ctx.fillStyle = '#f8fafc';
    sized.ctx.fillRect(0, 0, sized.w, sized.h);
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const again = ensureSize();
      if (!again) return;
      again.ctx.fillStyle = '#f8fafc';
      again.ctx.fillRect(0, 0, again.w, again.h);
      again.ctx.drawImage(img, 8, 8, Math.max(10, again.w - 16), Math.max(10, again.h - 16));
    };
    img.src = src;
  };

  useEffect(() => {
    if (!ready.current) {
      ready.current = true;
      emitted.current = value;
      paint(value);
      return;
    }
    if (value === emitted.current) return;
    emitted.current = value;
    paint(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const cssPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const r = c.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const commit = () => {
    const c = canvasRef.current;
    if (!c) return;
    const url = c.toDataURL('image/png');
    emitted.current = url;
    onChange(url);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{label}</Label>
        <div className="flex gap-1">
          <label className="inline-flex cursor-pointer items-center rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted">
            Subir imagen
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const url = typeof reader.result === 'string' ? reader.result : '';
                  if (!url.startsWith('data:image/')) return;
                  emitted.current = url;
                  onChange(url);
                  paint(url);
                };
                reader.readAsDataURL(f);
              }}
            />
          </label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              emitted.current = undefined;
              onChange(undefined);
              paint(undefined);
            }}
          >
            Limpiar
          </Button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="h-36 w-full touch-none rounded-md border border-slate-300 bg-slate-50"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          last.current = cssPos(e);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const sized = ensureSize();
          if (!sized) return;
          const p = cssPos(e);
          sized.ctx.beginPath();
          sized.ctx.moveTo(last.current.x, last.current.y);
          sized.ctx.lineTo(p.x, p.y);
          sized.ctx.stroke();
          last.current = p;
        }}
        onPointerUp={(e) => {
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          if (drawing.current) commit();
          drawing.current = false;
          last.current = null;
        }}
        onPointerCancel={() => {
          drawing.current = false;
          last.current = null;
        }}
      />
    </div>
  );
}

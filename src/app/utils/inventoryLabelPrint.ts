import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

import type { InventoryEquipment } from '../types/inventory';
import {
  buildInventoryQrPayload,
  formatInventoryLabelPrintDate,
  type InventoryPublicUrlOptions,
} from './inventoryCodeGenerator';

const LABEL_MONTH_ABBR = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
] as const;

/** Mes y año en la esquina inferior derecha de la etiqueta (ej. NOV 2026). */
export function formatLabelPeriod(date = new Date()): string {
  return `${LABEL_MONTH_ABBR[date.getMonth()]} ${date.getFullYear()}`;
}

export type LabelSymbology = 'qr' | 'barcode' | 'both';

export type LabelSizeId = '50x25' | '60x40' | '62x29' | 'tape24' | 'a4-21';

export type LabelSizePreset = {
  id: LabelSizeId;
  label: string;
  hint: string;
  widthMm: number;
  heightMm: number;
  /** Hoja A4 con varias etiquetas (impresora común). */
  sheet?: { cols: number; rows: number; marginTopMm: number; marginLeftMm: number; gapXMm: number; gapYMm: number };
};

export const LABEL_SIZE_PRESETS: LabelSizePreset[] = [
  { id: '50x25', label: '50 × 25 mm', hint: 'Rollo térmico estándar (Zebra, TSC, Xprinter)', widthMm: 50, heightMm: 25 },
  { id: '60x40', label: '60 × 40 mm', hint: 'Rollo térmico, más legible', widthMm: 60, heightMm: 40 },
  { id: '62x29', label: '62 × 29 mm', hint: 'Brother QL (DK-11209)', widthMm: 62, heightMm: 29 },
  { id: 'tape24', label: 'Cinta 24 mm', hint: 'Brother P-touch TZe laminada (24 × 60 mm)', widthMm: 60, heightMm: 24 },
  {
    id: 'a4-21',
    label: 'Hoja A4 (21 etiquetas)',
    hint: 'Hoja adhesiva 63,5 × 38,1 mm en impresora común',
    widthMm: 63.5,
    heightMm: 38.1,
    sheet: { cols: 3, rows: 7, marginTopMm: 15.1, marginLeftMm: 7.2, gapXMm: 2.5, gapYMm: 0 },
  },
];

export type LabelPrintOptions = {
  sizeId: LabelSizeId;
  symbology: LabelSymbology;
  showName: boolean;
  showSede: boolean;
  /** Copias por equipo. */
  copies: number;
};

export const DEFAULT_LABEL_PRINT_OPTIONS: LabelPrintOptions = {
  sizeId: '50x25',
  symbology: 'qr',
  showName: true,
  showSede: true,
  copies: 1,
};

const PREFS_KEY = 'grooflow_inventory_label_prefs_v3';

export function loadLabelPrintOptions(): LabelPrintOptions {
  try {
    const raw = localStorage.getItem(PREFS_KEY) ?? localStorage.getItem('grooflow_inventory_label_prefs');
    if (!raw) return { ...DEFAULT_LABEL_PRINT_OPTIONS };
    const parsed = JSON.parse(raw) as Partial<LabelPrintOptions>;
    const merged = { ...DEFAULT_LABEL_PRINT_OPTIONS, ...parsed };
    if (!LABEL_SIZE_PRESETS.some((p) => p.id === merged.sizeId)) merged.sizeId = DEFAULT_LABEL_PRINT_OPTIONS.sizeId;
    merged.copies = Math.min(20, Math.max(1, Math.round(Number(merged.copies) || 1)));
    return merged;
  } catch {
    return { ...DEFAULT_LABEL_PRINT_OPTIONS };
  }
}

export function saveLabelPrintOptions(opts: LabelPrintOptions): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(opts));
  } catch {
    /* almacenamiento no disponible */
  }
}

type LabelEquipment = Pick<InventoryEquipment, 'id' | 'code' | 'name' | 'sede' | 'floor' | 'room'>;

type LabelMetrics = {
  w: number;
  h: number;
  pad: number;
  periodH: number;
  gap: number;
  qrSide: number;
  qrSideBoth: number;
  codeMaxMm: number;
  nameMm: number;
  sedeMm: number;
  periodMm: number;
  compact: boolean;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Dibuja QR térmico nítido: módulos enteros en negro puro (sin antialias).
 * Evita el “tramado” que impide escanear tras imprimir.
 */
export function drawCrispThermalQr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sidePx: number,
  payload: string,
  opts?: { quietZone?: number; errorCorrection?: 'L' | 'M' | 'Q' | 'H'; minModulePx?: number }
): { drawPx: number; modulePx: number } {
  const quiet = opts?.quietZone ?? 3;
  const ecc = opts?.errorCorrection ?? 'M';
  const minModule = opts?.minModulePx ?? 4;
  const qr = QRCode.create(payload, { errorCorrectionLevel: ecc });
  const n = qr.modules.size;
  const total = n + quiet * 2;
  let modulePx = Math.floor(sidePx / total);
  if (modulePx < minModule) {
    // Preferir módulos más grandes aunque el QR quede un poco más chico centrado.
    modulePx = minModule;
  }
  const drawPx = modulePx * total;
  const ox = x + Math.floor((sidePx - drawPx) / 2);
  const oy = y + Math.floor((sidePx - drawPx) / 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, sidePx, sidePx);
  ctx.fillStyle = '#000000';
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(ox + (col + quiet) * modulePx, oy + (row + quiet) * modulePx, modulePx, modulePx);
      }
    }
  }
  return { drawPx, modulePx };
}

/** QR como PNG 1-bit (módulos enteros). */
export async function renderQrPngDataUrl(
  eq: LabelEquipment,
  printedAtOrOpts: Date | string | InventoryPublicUrlOptions = new Date(),
  opts?: { quietZone?: number; errorCorrection?: 'L' | 'M' | 'Q' | 'H'; pixelSize?: number }
): Promise<string> {
  const pixels = opts?.pixelSize ?? 280;
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible.');
  drawCrispThermalQr(ctx, 0, 0, pixels, buildInventoryQrPayload(eq, printedAtOrOpts), {
    quietZone: opts?.quietZone ?? 3,
    errorCorrection: opts?.errorCorrection ?? 'M',
    minModulePx: 4,
  });
  return canvas.toDataURL('image/png');
}

/** @deprecated Preferir renderQrPngDataUrl para impresión térmica. */
export async function renderQrSvg(
  eq: LabelEquipment,
  printedAtOrOpts: Date | string | InventoryPublicUrlOptions = new Date(),
  opts?: { quietZone?: number; errorCorrection?: 'L' | 'M' | 'Q' | 'H' }
): Promise<string> {
  const dataUrl = await renderQrPngDataUrl(eq, printedAtOrOpts, opts);
  return `<img src="${dataUrl}" alt="QR" width="280" height="280" />`;
}

/** Fuerza blanco/negro puro: las térmicas tramanean grises y el QR deja de escanearse. */
function forcePureBlackWhite(ctx: CanvasRenderingContext2D, w: number, h: number, threshold = 160): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = lum < threshold ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Code128 como PNG (compatible con drivers térmicos). */
export function renderBarcodePngDataUrl(code: string): string {
  const canvas = document.createElement('canvas');
  JsBarcode(canvas, code, {
    format: 'CODE128',
    displayValue: false,
    margin: 4,
    width: 3,
    height: 80,
    background: '#ffffff',
    lineColor: '#000000',
  });
  return canvas.toDataURL('image/png');
}

/** @deprecated Preferir renderBarcodePngDataUrl. */
export function renderBarcodeSvg(code: string): string {
  return `<img src="${renderBarcodePngDataUrl(code)}" alt="BAR" />`;
}

function locationLine(eq: LabelEquipment): string {
  const parts = [eq.sede];
  if (eq.floor) parts.push(`P${eq.floor}`);
  if (eq.room) parts.push(`C${eq.room}`);
  return parts.filter(Boolean).join(' · ');
}

/**
 * Métricas calibradas por tamaño de etiqueta térmica.
 * 50×25: QR ~18,5 mm (legible) + texto a la derecha con tipografía clara.
 */
function labelMetrics(preset: LabelSizePreset): LabelMetrics {
  const { widthMm: w, heightMm: h, id } = preset;
  const compact = h <= 26 || id === '50x25' || id === 'tape24';

  if (id === '50x25') {
    return {
      w,
      h,
      // QR grande (~22 mm) = módulos ≥4 dots a 203 DPI → escaneo fiable en térmica.
      pad: 0.9,
      periodH: 2.4,
      gap: 1.4,
      qrSide: 22.0,
      qrSideBoth: 16.5,
      codeMaxMm: 3.6,
      nameMm: 3.1,
      sedeMm: 2.5,
      periodMm: 2.0,
      compact: true,
    };
  }
  if (id === 'tape24') {
    return {
      w,
      h,
      pad: 1.0,
      periodH: 2.3,
      gap: 1.3,
      qrSide: 17.5,
      qrSideBoth: 13.5,
      codeMaxMm: 3.4,
      nameMm: 2.9,
      sedeMm: 2.3,
      periodMm: 1.9,
      compact: true,
    };
  }
  if (id === '62x29') {
    return {
      w,
      h,
      pad: 1.4,
      periodH: 2.6,
      gap: 1.8,
      qrSide: 21.5,
      qrSideBoth: 16,
      codeMaxMm: 4.2,
      nameMm: 3.4,
      sedeMm: 2.7,
      periodMm: 2.1,
      compact: false,
    };
  }
  if (id === '60x40') {
    return {
      w,
      h,
      pad: 1.8,
      periodH: 2.9,
      gap: 2.0,
      qrSide: 28,
      qrSideBoth: 20,
      codeMaxMm: 4.6,
      nameMm: 3.8,
      sedeMm: 3.0,
      periodMm: 2.3,
      compact: false,
    };
  }
  // a4-21 y otros
  return {
    w,
    h,
    pad: 1.6,
    periodH: 2.6,
    gap: 1.8,
    qrSide: Math.min(h - 5.5, w * 0.42),
    qrSideBoth: Math.min(h * 0.45, w * 0.36),
    codeMaxMm: 3.6,
    nameMm: 3.0,
    sedeMm: 2.4,
    periodMm: 1.9,
    compact: false,
  };
}

/** Tamaño de letra para que el código quepa en una línea. */
function codeFontMm(code: string, availableMm: number, maxMm: number): number {
  const fit = availableMm / (Math.max(code.length, 1) * 0.56);
  return Math.max(2.0, Math.min(maxMm, fit));
}

/** Ajusta el tamaño en px para que una línea quepa en `maxWidth` usando medida real de canvas. */
function fitSingleLineFontPx(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxPx: number,
  minPx: number,
  fontWeight = '900'
): number {
  let fs = Math.round(maxPx);
  const floor = Math.max(10, Math.round(minPx));
  while (fs > floor) {
    ctx.font = `${fontWeight} ${fs}px Arial, Helvetica, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return fs;
    fs -= 1;
  }
  return floor;
}

/** Divide texto en hasta `maxLines` líneas sin dibujar aún (para centrar verticalmente). */
function measureWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      out.push(line);
      line = words[i];
      if (out.length >= maxLines) return out;
    } else {
      line = test;
    }
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
}

/** 8 px/mm ≈ 203 DPI (resolución típica de impresoras térmicas de escritorio). */
const THERMAL_PX_PER_MM = 8;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  let cy = y;
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineHeight;
      lines += 1;
      if (lines >= maxLines) return cy;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) {
    ctx.fillText(line, x, cy);
    cy += lineHeight;
  }
  return cy;
}

/**
 * Rasteriza UNA etiqueta completa a PNG (203 DPI).
 * Las térmicas (Xprinter/Zebra/TSC) suelen imprimir HTML/CSS en blanco; un bitmap sí quema.
 */
export async function renderLabelBitmapPng(
  eq: LabelEquipment,
  opts: LabelPrintOptions,
  preset: LabelSizePreset = LABEL_SIZE_PRESETS.find((p) => p.id === opts.sizeId) ?? LABEL_SIZE_PRESETS[0]
): Promise<string> {
  const m = labelMetrics(preset);
  const px = THERMAL_PX_PER_MM;
  const W = Math.round(m.w * px);
  const H = Math.round(m.h * px);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas no disponible.');

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  const pad = Math.round(m.pad * px);
  const gap = Math.round(m.gap * px);
  const periodH = Math.round(m.periodH * px);
  const bodyBottom = H - pad - periodH;
  const rawCode = eq.code.trim();
  const period = formatLabelPeriod();
  // URL corta (sin ?printed=): menos módulos → cuadrados más grandes y legibles.
  const qrPayload = buildInventoryQrPayload(
    { ...eq, code: rawCode },
    { includePrinted: false }
  );
  const qrSideMm = opts.symbology === 'both' ? m.qrSideBoth : m.qrSide;
  const qrPx = Math.max(140, Math.round(qrSideMm * px));

  const drawPeriod = () => {
    ctx.font = `bold ${Math.round(m.periodMm * px)}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(period, W - pad, H - pad - m.periodMm * px);
    ctx.textAlign = 'left';
  };

  const finish = () => {
    forcePureBlackWhite(ctx, W, H, 168);
    return canvas.toDataURL('image/png');
  };

  if (opts.symbology === 'barcode') {
    const barH = Math.max(5.5, m.h * (m.compact ? 0.26 : 0.34)) * px;
    const barCanvas = document.createElement('canvas');
    JsBarcode(barCanvas, rawCode, {
      format: 'CODE128',
      displayValue: false,
      margin: 2,
      width: 2,
      height: Math.round(barH),
      background: '#ffffff',
      lineColor: '#000000',
    });
    let y = pad;
    if (opts.showName && eq.name) {
      ctx.font = `bold ${Math.round(m.nameMm * px)}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = 'center';
      y = wrapText(ctx, eq.name, W / 2, y, W - pad * 2, m.nameMm * px * 1.15, 1);
      ctx.textAlign = 'left';
      y += 2;
    }
    const barW = Math.min(W - pad * 2, barCanvas.width);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(barCanvas, (W - barW) / 2, y, barW, barH);
    y += barH + 3;
    ctx.font = `bold ${Math.round(codeFontMm(rawCode, m.w - m.pad * 2, m.codeMaxMm) * px)}px Consolas, "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(rawCode, W / 2, y);
    y += m.codeMaxMm * px * 1.2;
    if (opts.showSede) {
      ctx.font = `bold ${Math.round(m.sedeMm * px)}px Arial, Helvetica, sans-serif`;
      ctx.fillText(locationLine(eq), W / 2, y);
    }
    ctx.textAlign = 'left';
    drawPeriod();
    return finish();
  }

  const qrX = pad;
  const qrY = pad + Math.max(0, Math.floor((H - pad * 2 - qrPx) / 2));
  drawCrispThermalQr(ctx, qrX, qrY, qrPx, qrPayload, {
    quietZone: 3,
    // M: tolera manchas de térmica; L produce QR más chico pero frágil.
    errorCorrection: 'M',
    minModulePx: 4,
  });

  const textX = pad + qrPx + gap;
  const textW = Math.max(40, W - textX - pad);

  // Medir bloque de texto completo para centrarlo verticalmente en el espacio disponible
  const codeFs = fitSingleLineFontPx(ctx, rawCode, textW, m.codeMaxMm * px, 16, '900');
  const codeLineH = Math.round(codeFs * 1.18);

  const nameFs = Math.round(m.nameMm * px);
  const nameLineH = Math.round(nameFs * 1.18);
  let nameLines: string[] = [];
  if (opts.showName && eq.name) {
    ctx.font = `bold ${nameFs}px Arial, Helvetica, sans-serif`;
    nameLines = measureWrappedLines(ctx, eq.name.trim(), textW, 2);
  }

  let sedeFs = Math.round(m.sedeMm * px);
  let sedeText = '';
  if (opts.showSede) {
    const rawSede = locationLine(eq);
    sedeFs = fitSingleLineFontPx(ctx, rawSede, textW, m.sedeMm * px, 14, 'bold');
    ctx.font = `bold ${sedeFs}px Arial, Helvetica, sans-serif`;
    let s = rawSede;
    while (s.length > 3 && ctx.measureText(s).width > textW) s = s.slice(0, -1);
    if (s !== rawSede) s = `${s.slice(0, -1)}…`;
    sedeText = s;
  }

  const sectionGap = Math.max(4, Math.round(px * 0.6));
  const totalTextH =
    codeLineH +
    (nameLines.length > 0 ? sectionGap + nameLines.length * nameLineH : 0) +
    (sedeText ? sectionGap + Math.round(sedeFs * 1.15) : 0);

  const areaTop = pad;
  const areaBottom = opts.symbology === 'both'
    ? bodyBottom - Math.round(Math.max(4.5, m.h * 0.18) * px) - 6
    : H - pad - Math.round(m.periodMm * px) - 4;
  const availH = Math.max(totalTextH, areaBottom - areaTop);
  let ty = areaTop + Math.max(0, Math.floor((availH - totalTextH) / 2));

  ctx.font = `900 ${codeFs}px Arial, Helvetica, sans-serif`;
  ctx.fillText(rawCode, textX, ty);
  ty += codeLineH;

  if (nameLines.length > 0) {
    ty += sectionGap;
    ctx.font = `bold ${nameFs}px Arial, Helvetica, sans-serif`;
    for (const line of nameLines) {
      ctx.fillText(line, textX, ty);
      ty += nameLineH;
    }
  }

  if (sedeText) {
    ty += sectionGap;
    ctx.font = `bold ${sedeFs}px Arial, Helvetica, sans-serif`;
    ctx.fillText(sedeText, textX, ty);
  }

  if (opts.symbology === 'both') {
    const barH = Math.max(4.5, m.h * 0.18) * px;
    const barCanvas = document.createElement('canvas');
    JsBarcode(barCanvas, rawCode, {
      format: 'CODE128',
      displayValue: false,
      margin: 1,
      width: 2,
      height: Math.round(barH),
      background: '#ffffff',
      lineColor: '#000000',
    });
    const barY = bodyBottom - barH - 2;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(barCanvas, pad, barY, W - pad * 2, barH);
  }

  drawPeriod();
  return finish();
}

async function labelInnerHtml(eq: LabelEquipment, opts: LabelPrintOptions, preset: LabelSizePreset): Promise<string> {
  const rawCode = eq.code.trim();
  const m = labelMetrics(preset);
  const printedIso = formatInventoryLabelPrintDate();
  const period = formatLabelPeriod();
  const textWidth = (qr: number) => Math.max(8, m.w - m.pad * 2 - qr - m.gap);
  const codeDiv = (avail: number) =>
    `<div class="code" style="font-size:${codeFontMm(rawCode, avail, m.codeMaxMm).toFixed(2)}mm">${escapeHtml(rawCode)}</div>`;
  const name =
    opts.showName && eq.name ? `<div class="name">${escapeHtml(eq.name)}</div>` : '';
  const sede = opts.showSede ? `<div class="sede">${escapeHtml(locationLine(eq))}</div>` : '';
  const periodEl = `<div class="period">${escapeHtml(period)}</div>`;

  // PNG crisp (módulos enteros). URL corta en etiquetas compactas.
  const qrSideMm = opts.symbology === 'both' ? m.qrSideBoth : m.qrSide;
  const qrPx = Math.max(180, Math.round(qrSideMm * 12));
  const qrPng =
    opts.symbology !== 'barcode'
      ? await renderQrPngDataUrl(
          { ...eq, code: rawCode },
          { includePrinted: false, printedAt: printedIso },
          { quietZone: 3, errorCorrection: 'M', pixelSize: qrPx }
        )
      : '';
  const qr = qrPng
    ? `<div class="qr"><img class="qr-img" src="${qrPng}" alt="QR" width="${qrPx}" height="${qrPx}" /></div>`
    : '';
  const bar = opts.symbology !== 'qr'
    ? `<div class="bar"><img class="bar-img" src="${renderBarcodePngDataUrl(rawCode)}" alt="BAR" /></div>`
    : '';

  if (opts.symbology === 'barcode') {
    return `<div class="lbl lbl-bar"><div class="body">${name}${bar}${codeDiv(m.w - m.pad * 2)}${sede}</div>${periodEl}</div>`;
  }
  if (opts.symbology === 'both') {
    return `<div class="lbl lbl-both"><div class="body"><div class="row">${qr}<div class="txt">${codeDiv(textWidth(m.qrSideBoth))}${name}${sede}</div></div>${bar}</div>${periodEl}</div>`;
  }
  return `<div class="lbl lbl-qr"><div class="body"><div class="row">${qr}<div class="txt">${codeDiv(textWidth(m.qrSide))}${name}${sede}</div></div></div>${periodEl}</div>`;
}

function labelCss(preset: LabelSizePreset): string {
  const m = labelMetrics(preset);
  const { w, h, pad, periodH, gap, qrSide, qrSideBoth, nameMm, sedeMm, periodMm, compact } = m;
  const wIn = (w / 25.4).toFixed(4);
  const hIn = (h / 25.4).toFixed(4);
  const page = preset.sheet
    ? `@page { size: A4; margin: 0; }
       .sheet { width: 210mm; height: 297mm; box-sizing: border-box;
         padding: ${preset.sheet.marginTopMm}mm 0 0 ${preset.sheet.marginLeftMm}mm;
         display: grid; grid-template-columns: repeat(${preset.sheet.cols}, ${w}mm);
         grid-auto-rows: ${h}mm; column-gap: ${preset.sheet.gapXMm}mm; row-gap: ${preset.sheet.gapYMm}mm;
         page-break-after: always; }
       .sheet:last-child { page-break-after: auto; }`
    : `@page { size: ${w}mm ${h}mm; margin: 0; }
       @page { size: ${wIn}in ${hIn}in; margin: 0; }
       html, body { width: ${w}mm; height: ${h}mm; }
       .cell { page-break-after: always; page-break-inside: avoid; }
       .cell:last-child { page-break-after: auto; }`;
  const nameClamp = compact ? 1 : 2;
  const txtGap = compact ? 0.35 : 0.55;
  return `
    ${page}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      background: #fff; color: #000;
      font-family: Arial, Helvetica, "Segoe UI", sans-serif;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
      color-adjust: exact;
      overflow: hidden;
    }
    .cell {
      width: ${w}mm; height: ${h}mm; overflow: hidden;
      position: relative; background: #fff;
    }
    .lbl {
      width: ${w}mm; height: ${h}mm;
      padding: ${pad}mm;
      display: flex; flex-direction: column;
      justify-content: stretch; align-items: stretch;
    }
    .body {
      flex: 1 1 auto; min-height: 0;
      display: flex; flex-direction: column; justify-content: center;
      gap: ${compact ? 0.35 : 0.55}mm;
    }
    .row {
      display: flex; flex-direction: row; align-items: center;
      gap: ${gap}mm; min-height: 0; width: 100%;
    }
    .qr {
      width: ${qrSide.toFixed(2)}mm; height: ${qrSide.toFixed(2)}mm;
      flex: 0 0 ${qrSide.toFixed(2)}mm;
      background: #fff;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden;
    }
    .lbl-both .qr {
      width: ${qrSideBoth.toFixed(2)}mm; height: ${qrSideBoth.toFixed(2)}mm;
      flex: 0 0 ${qrSideBoth.toFixed(2)}mm;
    }
    .qr-img, .bar-img {
      display: block; width: 100%; height: 100%;
      object-fit: contain; image-rendering: pixelated;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .bar-img { object-fit: fill; }
    .txt {
      flex: 1 1 auto; min-width: 0;
      display: flex; flex-direction: column; justify-content: center;
      gap: ${txtGap}mm; overflow: hidden;
    }
    .code {
      font-family: "Consolas", "Courier New", Courier, monospace;
      font-weight: 700; line-height: 1.08;
      white-space: nowrap; overflow: hidden; text-overflow: clip;
      letter-spacing: -0.02em; color: #000;
    }
    .name {
      font-size: ${nameMm.toFixed(2)}mm; line-height: 1.12; font-weight: 700;
      overflow: hidden; color: #111;
      display: -webkit-box; -webkit-line-clamp: ${nameClamp}; -webkit-box-orient: vertical;
      word-break: break-word;
    }
    .sede {
      font-size: ${sedeMm.toFixed(2)}mm; line-height: 1.1; font-weight: 500;
      color: #222; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .period {
      flex: 0 0 ${periodH.toFixed(2)}mm; height: ${periodH.toFixed(2)}mm;
      display: flex; align-items: flex-end; justify-content: flex-end;
      font-size: ${periodMm.toFixed(2)}mm; font-weight: 700;
      letter-spacing: 0.06em; line-height: 1; color: #111;
      font-family: Arial, Helvetica, sans-serif;
    }
    .bar { width: 100%; height: ${Math.max(5.5, h * (compact ? 0.26 : 0.34)).toFixed(2)}mm; }
    .lbl-both .bar { height: ${Math.max(4.5, h * 0.2).toFixed(2)}mm; flex: none; }
    .lbl-both .name { -webkit-line-clamp: 1; }
    .lbl-bar .body { align-items: center; text-align: center; }
    .lbl-bar .name { -webkit-line-clamp: 1; }
    @media print {
      html, body { margin: 0 !important; padding: 0 !important; }
      .cell, .lbl { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;
}

export async function buildLabelsHtml(
  equipment: LabelEquipment[],
  opts: LabelPrintOptions
): Promise<string> {
  const preset = LABEL_SIZE_PRESETS.find((p) => p.id === opts.sizeId) ?? LABEL_SIZE_PRESETS[0];
  const copies = Math.min(20, Math.max(1, Math.round(opts.copies || 1)));

  // Rollo térmico: una imagen bitmap por etiqueta (203 DPI). Evita HTML/CSS en blanco.
  if (!preset.sheet) {
    const imgs: string[] = [];
    for (const eq of equipment) {
      if (!eq.code.trim()) continue;
      const png = await renderLabelBitmapPng(eq, opts, preset);
      for (let i = 0; i < copies; i++) {
        imgs.push(
          `<div class="cell"><img class="label-bmp" src="${png}" width="${Math.round(preset.widthMm * THERMAL_PX_PER_MM)}" height="${Math.round(preset.heightMm * THERMAL_PX_PER_MM)}" alt="${escapeHtml(eq.code)}" /></div>`
        );
      }
    }
    const w = preset.widthMm;
    const h = preset.heightMm;
    const wIn = (w / 25.4).toFixed(4);
    const hIn = (h / 25.4).toFixed(4);
    const css = `
      @page { size: ${w}mm ${h}mm; margin: 0; }
      @page { size: ${wIn}in ${hIn}in; margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body {
        width: ${w}mm; background: #fff; color: #000;
        -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact;
      }
      .cell {
        width: ${w}mm; height: ${h}mm; overflow: hidden;
        page-break-after: always; page-break-inside: avoid; break-after: page;
      }
      .cell:last-child { page-break-after: auto; break-after: auto; }
      .label-bmp {
        display: block; width: ${w}mm; height: ${h}mm;
        image-rendering: pixelated; image-rendering: crisp-edges;
        -webkit-print-color-adjust: exact; print-color-adjust: exact;
      }
      @media screen {
        body { padding: 16px; font-family: Arial, Helvetica, sans-serif; width: auto; max-width: 720px; margin: 0 auto; }
        .toolbar {
          position: sticky; top: 0; z-index: 2; background: #0f172a; color: #fff;
          padding: 12px 14px; border-radius: 10px; margin-bottom: 14px;
          display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
        }
        .toolbar button {
          border: 0; border-radius: 8px; padding: 10px 14px; font-weight: 700; cursor: pointer;
          background: #38bdf8; color: #0f172a;
        }
        .toolbar button.secondary { background: #e2e8f0; color: #0f172a; }
        .help {
          background: #fff7ed; border: 1px solid #fdba74; color: #9a3412;
          border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; font-size: 13px; line-height: 1.45;
        }
        .help ol { margin: 8px 0 0 18px; }
        .preview-wrap { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
        .cell {
          width: auto; height: auto; page-break-after: auto;
          border: 1px dashed #94a3b8; box-shadow: 0 8px 24px rgba(15,23,42,.12);
        }
        .label-bmp { width: ${Math.max(280, w * 6)}px; height: auto; }
      }
      @media print {
        .toolbar, .help { display: none !important; }
        html, body { margin: 0 !important; padding: 0 !important; width: ${w}mm !important; }
      }
    `;
    const toolbar = `
      <div class="toolbar no-print">
        <button type="button" id="btn-print">Imprimir etiqueta</button>
        <button type="button" class="secondary" id="btn-dl">Descargar PNG de prueba</button>
        <span style="opacity:.85;font-size:12px">Tamaño: ${w} × ${h} mm · ${imgs.length} etiqueta(s)</span>
      </div>
      <div class="help no-print">
        <strong>Si la luz parpadea y no sale nada, el driver tiene mal el tamaño del papel.</strong>
        <ol>
          <li>Antes de imprimir: Windows → Impresoras → su térmica → <em>Preferencias de impresión</em> → papel/etiqueta <strong>${w} × ${h} mm</strong> (o personalizado).</li>
          <li>En Chrome: impresora térmica · Más opciones · Papel <strong>${w}×${h} mm</strong> · Márgenes <strong>Ninguno</strong> · Escala <strong>100%</strong> · desactive “Ajustar a la página”.</li>
          <li>Prueba: <em>Descargar PNG</em> → ábralo en Fotos/Paint → Imprimir a la térmica. Si ahí sí sale, el problema era el tamaño de papel en el navegador.</li>
        </ol>
      </div>`;
    const script = `<script>
(function(){
  var btn=document.getElementById('btn-print');
  var dl=document.getElementById('btn-dl');
  if(btn) btn.addEventListener('click', function(){ window.focus(); window.print(); });
  if(dl) dl.addEventListener('click', function(){
    var img=document.querySelector('.label-bmp');
    if(!img) return;
    var a=document.createElement('a');
    a.href=img.getAttribute('src');
    a.download='etiqueta-prueba-${w}x${h}.png';
    a.click();
  });
})();
</script>`;
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiqueta ${w}×${h} mm</title><style>${css}</style></head><body>${toolbar}<div class="preview-wrap">${imgs.join('')}</div>${script}</body></html>`;
  }

  // Hoja A4: layout HTML clásico
  const cells: string[] = [];
  for (const eq of equipment) {
    if (!eq.code.trim()) continue;
    const inner = await labelInnerHtml(eq, opts, preset);
    for (let i = 0; i < copies; i++) cells.push(`<div class="cell">${inner}</div>`);
  }
  const perSheet = preset.sheet.cols * preset.sheet.rows;
  const sheets: string[] = [];
  for (let i = 0; i < cells.length; i += perSheet) {
    sheets.push(`<div class="sheet">${cells.slice(i, i + perSheet).join('')}</div>`);
  }
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas inventario</title><style>${labelCss(preset)}</style></head><body>${sheets.join('')}</body></html>`;
}

function openPrintPreview(html: string, preset: LabelSizePreset): void {
  const blob = new Blob([html], { type: 'text/html;charset=UTF-8' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank', 'width=780,height=640');
  if (w) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }, 180_000);
    return;
  }
  URL.revokeObjectURL(url);
  // Popup bloqueado: iframe visible mínimo + print manual no aplica; forzar iframe con botón no sirve.
  // Fallback: iframe e imprimir tras cargar (usuario ya hizo click en Imprimir del diálogo).
  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'Impresión etiquetas inventario');
  const previewW = preset.sheet ? 794 : Math.max(400, Math.round(preset.widthMm * 8));
  const previewH = preset.sheet ? 1123 : Math.max(220, Math.round(preset.heightMm * 8));
  iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${previewW}px;height:${previewH}px;border:0;`;
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    throw new Error('Permita ventanas emergentes para imprimir, o desbloquee popups de este sitio.');
  }
  doc.open();
  doc.write(html);
  doc.close();
  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  };
  const tryPrint = () => {
    try {
      win.focus();
      win.print();
    } catch {
      /* ignore */
    }
  };
  win.addEventListener('afterprint', () => setTimeout(cleanup, 800), { once: true });
  const start = () => setTimeout(tryPrint, 400);
  if (doc.readyState === 'complete') start();
  else win.addEventListener('load', start, { once: true });
  setTimeout(cleanup, 120_000);
}

/**
 * Abre vista previa de etiquetas (bitmap 203 DPI en rollos térmicos).
 * El usuario confirma impresión desde la vista previa o el diálogo del sistema.
 */
export async function printInventoryLabels(
  equipment: LabelEquipment[],
  opts: LabelPrintOptions
): Promise<number> {
  const printable = equipment.filter((e) => e.code.trim());
  if (printable.length === 0) return 0;
  const preset = LABEL_SIZE_PRESETS.find((p) => p.id === opts.sizeId) ?? LABEL_SIZE_PRESETS[0];
  const html = await buildLabelsHtml(printable, opts);
  openPrintPreview(html, preset);
  return printable.length;
}

/** Descarga la primera etiqueta como PNG (diagnóstico de driver/papel). */
export async function downloadLabelPngSample(
  equipment: LabelEquipment,
  opts: LabelPrintOptions
): Promise<void> {
  const preset = LABEL_SIZE_PRESETS.find((p) => p.id === opts.sizeId) ?? LABEL_SIZE_PRESETS[0];
  const png = await renderLabelBitmapPng(equipment, opts, preset);
  const a = document.createElement('a');
  a.href = png;
  a.download = `etiqueta-${equipment.code.replace(/[^a-zA-Z0-9-_]/g, '_')}-${preset.widthMm}x${preset.heightMm}.png`;
  a.click();
}

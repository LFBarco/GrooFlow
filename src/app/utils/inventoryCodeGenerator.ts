import type { InventoryEquipment } from '../types/inventory';
import { getRouterBasename } from '../routes';

/** Abreviatura de sede para códigos (Miraflores → MIR, San Juan de Lurigancho → SJL). */
const SEDE_SKIP_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e']);

export function abbrevSede(sede: string): string {
  const clean = sede.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const words = clean
    .split(/\s+/)
    .filter((w) => w && !SEDE_SKIP_WORDS.has(w.toLowerCase()));
  if (words.length === 0) return 'SED';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 4)
    .toUpperCase();
}

/** Segmento piso + consultorio: P2 + C03 → P2C03 */
export function formatFloorRoomSegment(floor?: string, room?: string): string {
  const f = (floor || '').trim();
  const r = (room || '').trim();
  let p = '';
  let c = '';
  if (f) {
    const digits = f.replace(/\D/g, '');
    p = digits ? `P${digits}` : `P${f.slice(0, 2).toUpperCase()}`;
  }
  if (r) {
    const digits = r.replace(/\D/g, '');
    c = digits ? `C${digits.padStart(2, '0').slice(-2)}` : `C${r.replace(/\s/g, '').slice(0, 3).toUpperCase()}`;
  }
  if (p && c) return `${p}${c}`;
  return p || c || '';
}

export type GenerateEquipmentCodeInput = {
  categoryPrefix: string;
  sede: string;
  floor?: string;
  room?: string;
  existingEquipment: InventoryEquipment[];
  excludeId?: string;
};

/**
 * Genera código único: `{PREFIJO}-{SEDE}-{PISOCONS}-{NNN}`
 * Ej: IMG-MIR-P2C03-001, ANE-SIS-002 (sin piso/consultorio).
 */
export function generateEquipmentCode(input: GenerateEquipmentCodeInput): string {
  const prefix =
    input.categoryPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'EQP';
  const sedeAbbr = abbrevSede(input.sede);
  const loc = formatFloorRoomSegment(input.floor, input.room);
  const base = loc ? `${prefix}-${sedeAbbr}-${loc}` : `${prefix}-${sedeAbbr}`;

  const existingCodes = new Set(
    input.existingEquipment
      .filter((e) => e.id !== input.excludeId)
      .map((e) => e.code.trim().toUpperCase())
  );

  let n = 1;
  let code = `${base}-${String(n).padStart(3, '0')}`;
  while (existingCodes.has(code.toUpperCase())) {
    n += 1;
    code = `${base}-${String(n).padStart(3, '0')}`;
  }
  return code;
}

/** Fecha de impresión embebida en el QR (yyyy-MM-dd). */
export function formatInventoryLabelPrintDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type InventoryPublicUrlOptions = {
  /** Incluir ?printed=yyyy-MM-dd (más denso). En 50×25 conviene omitirlo. */
  includePrinted?: boolean;
  printedAt?: Date | string;
};

/**
 * URL pública de ficha del equipo (escaneo del QR abre esta página).
 */
export function buildInventoryPublicUrl(
  code: string,
  printedAtOrOpts: Date | string | InventoryPublicUrlOptions = new Date()
): string {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return '';

  const opts: InventoryPublicUrlOptions =
    printedAtOrOpts instanceof Date || typeof printedAtOrOpts === 'string'
      ? { includePrinted: true, printedAt: printedAtOrOpts }
      : printedAtOrOpts;

  const includePrinted = opts.includePrinted !== false;
  const printedRaw = opts.printedAt ?? new Date();
  const printed =
    typeof printedRaw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(printedRaw)
      ? printedRaw.slice(0, 10)
      : formatInventoryLabelPrintDate(
          printedRaw instanceof Date ? printedRaw : new Date()
        );

  const basename = getRouterBasename().replace(/\/$/, '') || '';
  const path = includePrinted
    ? `${basename}/e/${encodeURIComponent(normalized)}?printed=${printed}`
    : `${basename}/e/${encodeURIComponent(normalized)}`;
  if (typeof window === 'undefined') return path;
  try {
    return new URL(path, window.location.href).toString();
  } catch {
    const origin = window.location?.origin || '';
    return origin ? `${origin}${path}` : path;
  }
}

/**
 * Contenido del QR: URL pública del equipo.
 * Etiquetas antiguas (solo código) siguen siendo válidas al escanear en inventario.
 */
export function buildInventoryQrPayload(
  eq: Pick<InventoryEquipment, 'code'>,
  printedAtOrOpts: Date | string | InventoryPublicUrlOptions = new Date()
): string {
  return buildInventoryPublicUrl(eq.code, printedAtOrOpts);
}

export function describeCodePattern(prefix: string): string {
  return `${prefix || 'EQP'}-SEDE-P2C03-001 (piso y consultorio opcionales)`;
}

export type InventoryQrScanPayload = {
  id?: string;
  code?: string;
  printedAt?: string;
};

/** Extrae código de inventario desde path `/e/CODIGO` o URL completa. */
export function extractInventoryCodeFromUrl(raw: string): InventoryQrScanPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const hasScheme = /^https?:\/\//i.test(trimmed);
    const url = hasScheme
      ? new URL(trimmed)
      : new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'https://local');
    const path = url.pathname.replace(/\/+$/, '');
    const match = path.match(/\/e\/([^/]+)$/i);
    if (!match) return null;
    const code = decodeURIComponent(match[1]).replace(/'/g, '-').toUpperCase();
    const printed = (url.searchParams.get('printed') || '').trim();
    return {
      code,
      printedAt: /^\d{4}-\d{2}-\d{2}/.test(printed) ? printed.slice(0, 10) : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Interpreta texto del QR/código de barras (URL pública, código plano o JSON antiguo).
 * Un lector USB configurado en inglés sobre Windows en español teclea `'` en lugar de `-`.
 */
export function parseInventoryQrScan(raw: string): InventoryQrScanPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fromUrl = extractInventoryCodeFromUrl(trimmed);
  if (fromUrl?.code) return fromUrl;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed.app === 'grooflow' && parsed.type === 'inventory') {
        const id = typeof parsed.id === 'string' ? parsed.id.trim() : '';
        const code = typeof parsed.code === 'string' ? parsed.code.trim() : '';
        if (id || code) return { id: id || undefined, code: code || undefined };
      }
    } catch {
      /* texto no JSON válido */
    }
  }

  return { code: trimmed.replace(/'/g, '-').toUpperCase() };
}

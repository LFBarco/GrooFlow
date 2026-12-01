import type { PrestamoDraft, PrestamoMoneda } from '../types/prestamos';

export type PrestamoCuotaImport = {
  nroCuota: number;
  fechaVencimiento: string;
  saldoCapital: number;
  amortizacion: number;
  interes: number;
  seguroDesgravamen: number;
  cuota: number;
};

export type PrestamoPdfExtractResult = {
  fields: Partial<PrestamoDraft>;
  cuotas: PrestamoCuotaImport[];
  found: string[];
  warnings: string[];
  source: 'pdfjs' | 'paste' | 'raw' | 'none';
  textPreview: string;
};

/** Parsea montos PE/US (350,000.00) y EU (350.000,00). */
export function toNum(raw: string): number | undefined {
  let s = String(raw ?? '')
    .replace(/\s/g, '')
    .replace(/S\/\.?/gi, '')
    .replace(/US\$|USD|\$/gi, '')
    .replace(/[^\d.,\-]/g, '');
  if (!s || s === '-' || s === '.' || s === ',') return undefined;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // El separador decimal es el que aparece al final.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      // 350.000,00
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // 350,000.00
      s = s.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    // 350,00 → decimal; 350,000 → miles (sin decimales)
    const frac = s.split(',')[1] ?? '';
    s = frac.length === 3 && !frac.includes('.') ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (hasDot && !hasComma) {
    const frac = s.split('.')[1] ?? '';
    if (frac.length === 3 && s.split('.').length === 2) {
      // Ambiguo: 12.025 podría ser miles. Si hay ≥2 puntos es miles.
      // Un solo punto + 3 decimales → miles (12.025 → 12025) solo si parte entera corta?
      // Preferimos decimal bancario cuando hay exactamente 2 dígitos; 3 → miles.
      s = s.replace(/\./g, '');
    }
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function pickMoneda(text: string): PrestamoMoneda | undefined {
  if (/\b(US\$|USD|D[OÓ]LARES?)\b/i.test(text)) return 'DOLARES';
  if (/\b(S\/\.?|PEN|SOLES?)\b/i.test(text)) return 'SOLES';
  return undefined;
}

function normalizeDate(raw: string): string | undefined {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (!m) return undefined;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const d = String(m[1]).padStart(2, '0');
  const mo = String(m[2]).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function firstMatchNum(src: string, patterns: RegExp[]): number | undefined {
  for (const re of patterns) {
    const m = src.match(re);
    if (!m?.[1]) continue;
    const n = toNum(m[1]);
    if (n !== undefined) return n;
  }
  return undefined;
}

function firstMatchDate(src: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = src.match(re);
    if (!m?.[1]) continue;
    const iso = normalizeDate(m[1]);
    if (iso) return iso;
  }
  return undefined;
}

/** Filas de cronograma BCP/BBVA: fecha + montos (saldo, amort, interés, seguro, [comisión], cuota). */
export function parseCronogramaRows(text: string): PrestamoCuotaImport[] {
  const lines = text
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rowRe =
    /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})(?:\s+|[,;|]+)([\d.,\s]+)$/;
  const moneyRe = /(?<!\d)(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})|\d+[.,]\d{2}|\d+)(?!\d)/g;
  const out: PrestamoCuotaImport[] = [];
  let nro = 0;

  const pushFromParts = (fechaRaw: string, moneyParts: string[]) => {
    const nums = moneyParts.map(toNum).filter((n): n is number => n !== undefined);
    if (nums.length < 4) return;
    const fecha = normalizeDate(fechaRaw);
    if (!fecha) return;

    // Heurística columnas:
    // BCP: saldo, amort, interés, seguro, comisión, cuota (6)
    // BCP sin comisión / BBVA: saldo, amort, interés, seguro, cuota (5)
    // Gracia BBVA: saldo, amort=0, interés, [seguro=0], cuota≈interés (4–5)
    let saldoCapital = 0;
    let amortizacion = 0;
    let interes = 0;
    let seguroDesgravamen = 0;
    let cuota = 0;

    if (nums.length >= 6) {
      [saldoCapital, amortizacion, interes, seguroDesgravamen, , cuota] = nums;
    } else if (nums.length === 5) {
      [saldoCapital, amortizacion, interes, seguroDesgravamen, cuota] = nums;
      // Si "seguro" parece cuota grande y cuota chica, reordenar (saldo,amort,int,cuota) sin seguro
      if (seguroDesgravamen > cuota && cuota < 1 && amortizacion === 0) {
        cuota = seguroDesgravamen;
        seguroDesgravamen = 0;
      }
    } else {
      // 4: saldo, amort, interés, cuota (seguro 0) — típico BBVA gracia
      [saldoCapital, amortizacion, interes, cuota] = nums;
      seguroDesgravamen = 0;
      if (Math.abs(cuota - (amortizacion + interes)) > 1 && amortizacion === 0) {
        // a veces cuota = interés
        cuota = interes;
      }
    }

    // Descartar filas basura (totales / encabezados numéricos)
    if (saldoCapital <= 0 && amortizacion <= 0 && interes <= 0 && cuota <= 0) return;
    if (cuota <= 0 && interes <= 0) return;

    nro += 1;
    out.push({
      nroCuota: nro,
      fechaVencimiento: fecha,
      saldoCapital,
      amortizacion,
      interes,
      seguroDesgravamen,
      cuota: cuota > 0 ? cuota : round2(amortizacion + interes + seguroDesgravamen),
    });
  };

  for (const line of lines) {
    const m = line.match(rowRe);
    if (m) {
      const moneyChunk = m[2];
      const parts = [...moneyChunk.matchAll(moneyRe)].map((x) => x[1]);
      pushFromParts(m[1], parts);
      continue;
    }

    // Misma línea con nro de cuota delante: "10 14/04/2025 300,000.00 ..."
    const withNro = line.match(
      /^\d{1,3}\s+(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})\s+(.+)$/
    );
    if (withNro) {
      const parts = [...withNro[2].matchAll(moneyRe)].map((x) => x[1]);
      pushFromParts(withNro[1], parts);
    }
  }

  // Fallback: texto continuo (pdfjs a veces une líneas con espacios)
  if (out.length < 2) {
    out.length = 0;
    nro = 0;
    const flat = text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ');
    const re =
      /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})\s+(?=\d{1,3}(?:[.,]\d{3})+[.,]\d{2}|\d+[.,]\d{2})((?:\s*(?:\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+[.,]\d{2})){4,6})/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(flat)) !== null) {
      const parts = [...mm[2].matchAll(moneyRe)].map((x) => x[1]);
      pushFromParts(mm[1], parts);
    }
  }

  out.forEach((c, i) => {
    c.nroCuota = i + 1;
  });
  return out;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function inferSeguroPct(cuotas: PrestamoCuotaImport[]): number | undefined {
  const samples = cuotas
    .filter((c) => c.saldoCapital > 1000 && c.seguroDesgravamen > 0)
    .map((c) => (c.seguroDesgravamen / c.saldoCapital) * 100)
    .filter((p) => p > 0 && p < 5);
  if (samples.length === 0) return undefined;
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  return Math.round(avg * 1e6) / 1e6;
}

function inferGraciaMeses(cuotas: PrestamoCuotaImport[]): number {
  let g = 0;
  for (const c of cuotas) {
    if (c.amortizacion <= 0.009) g += 1;
    else break;
  }
  return g;
}

/** Heurísticas best-effort sobre texto plano de un cronograma/contrato (BCP / BBVA / genérico). */
export function extractPrestamoFieldsFromText(text: string): PrestamoPdfExtractResult {
  const found: string[] = [];
  const warnings: string[] = [];
  const fields: Partial<PrestamoDraft> = {};
  const src = text.replace(/\u00a0/g, ' ');

  const monto = firstMatchNum(src, [
    /importe\s+desembolsado\s*[:=]?\s*(?:S\/\.?)?\s*([\d.,]+)/i,
    /importe\s+concedido\s*[:=]?\s*(?:S\/\.?)?\s*([\d.,]+)/i,
    /(?:monto|capital|importe)\s*(?:del\s+pr[eé]stamo)?\s*[:=]?\s*(?:de\s+)?(?:S\/\.?|US\$|USD)?\s*([\d.,]+)/i,
    /desembolso\s*[:=]?\s*(?:S\/\.?)?\s*([\d.,]{5,})/i,
  ]);
  if (monto && monto > 0) {
    fields.monto = monto;
    found.push('monto');
  }

  const tasa = firstMatchNum(src, [
    /tasa\s+compensatoria\s+efectiva\s+anual(?:\s+fija)?\s*\(?\s*tea\s*\)?\s*[:=]?\s*([\d.,]+)\s*%/i,
    /tasa\s+efectiva\s+anual\s*[:=]?\s*([\d.,]+)\s*%/i,
    /tasa\s+costo\s+efectivo\s+anual[^\d%]{0,40}([\d.,]+)\s*%/i,
    /\btea\b\s*[:=]?\s*([\d.,]+)\s*%/i,
    /([\d.,]+)\s*%\s*(?:anual|tea)\b/i,
  ]);
  if (tasa !== undefined && tasa > 0 && tasa < 200) {
    fields.tasaAnual = tasa;
    fields.tasaConvencion = 'tea_compuesta';
    found.push('tasaAnual');
  }

  const plazo = firstMatchNum(src, [
    /cuotas\s+por\s+pagar\s*[:=]?\s*(\d{1,3})/i,
    /plazo\s*[:=]?\s*0*(\d{1,3})\s*(?:meses|me)?/i,
    /plazo\s*[:=]?\s*(\d{1,3})\s*meses/i,
    /(\d{1,3})\s*meses/i,
  ]);
  if (plazo !== undefined && plazo >= 1 && plazo <= 360) {
    fields.plazoMeses = Math.round(plazo);
    found.push('plazoMeses');
  }

  const gracia = firstMatchNum(src, [
    /per[ií]odo\s+de\s+gracia\s*(?:\(en\s+meses\))?\s*[:=]?\s*(\d{1,3})/i,
    /gracia\s*[:=]?\s*(\d{1,3})\s*(?:meses)?/i,
  ]);
  if (gracia !== undefined && gracia >= 0 && gracia <= 120) {
    fields.periodoGraciaMeses = Math.round(gracia);
    found.push('periodoGraciaMeses');
  }

  const nombre =
    src.match(/nombre\s+cliente\s*[:=]?\s*([A-ZÁÉÍÓÚÑ0-9][A-ZÁÉÍÓÚÑa-záéíóúñ0-9 .&'-]{2,80})/i) ||
    src.match(/(?:cliente|deudor|titular|solicitante)\s*[:=]\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ .'-]{3,80})/i);
  if (nombre) {
    fields.nombre = nombre[1].trim().replace(/\s+/g, ' ').slice(0, 190);
    found.push('nombre');
  }

  const moneda = pickMoneda(src);
  if (moneda) {
    fields.moneda = moneda;
    found.push('moneda');
  }

  const desembolso = firstMatchDate(src, [
    /fecha\s+desembolso\s*[:=]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})/i,
    /fecha\s+de\s+formalizaci[oó]n\s*[:=]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i,
    /desembolsado\s*el\s*[:=]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i,
  ]);
  if (desembolso) {
    fields.fechaDesembolso = desembolso;
    found.push('fechaDesembolso');
  }

  const cuotas = parseCronogramaRows(src);
  if (cuotas.length > 0) {
    found.push(`cuotas(${cuotas.length})`);
    fields.cuotas = cuotas;
    if (!fields.plazoMeses) {
      fields.plazoMeses = cuotas.length;
      found.push('plazoMeses');
    }
    if (fields.periodoGraciaMeses === undefined) {
      const g = inferGraciaMeses(cuotas);
      if (g > 0) {
        fields.periodoGraciaMeses = g;
        found.push('periodoGraciaMeses');
      }
    }
    const segPct = inferSeguroPct(cuotas);
    if (segPct !== undefined) {
      fields.tasaSeguroMensual = segPct;
      fields.seguroModo = 'auto';
      found.push('tasaSeguroMensual');
    } else if (cuotas.every((c) => c.seguroDesgravamen <= 0)) {
      fields.seguroModo = 'none';
      found.push('seguroModo');
    }
    // Primera cuota del cronograma importado
    if (cuotas[0]?.fechaVencimiento) {
      fields.fechaInicio = cuotas[0].fechaVencimiento;
      found.push('fechaInicio');
    }
  }

  if (found.length === 0) {
    warnings.push(
      'No se detectaron campos. Si subiste una foto (WhatsApp/JPG), no hay texto: usa el PDF original o pega el texto del cronograma.'
    );
  } else if (cuotas.length === 0) {
    warnings.push(
      'Cabecera parcial OK, pero no se leyeron filas del cronograma. Pega la tabla (fecha, saldo, amortización, interés, seguro, cuota) para importar montos exactos del banco.'
    );
  } else {
    warnings.push(
      `Se importarán ${cuotas.length} cuota(s) tal cual el banco (interés/seguro/cuota exactos). Verifica antes de guardar.`
    );
  }

  return {
    fields,
    cuotas,
    found,
    warnings,
    source: 'paste',
    textPreview: src.slice(0, 500),
  };
}

type PdfJsTextItem = { str?: string; transform?: number[] };

/** Agrupa ítems pdfjs por línea (coordenada Y) para no perder filas del cronograma. */
function textContentToLines(items: PdfJsTextItem[]): string {
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const it of items) {
    const str = (it.str ?? '').trim();
    if (!str) continue;
    const tr = it.transform;
    const y = tr && tr.length >= 6 ? Math.round(Number(tr[5]) * 2) / 2 : 0;
    const x = tr && tr.length >= 5 ? Number(tr[4]) : 0;
    const list = rows.get(y) ?? [];
    list.push({ x, s: str });
    rows.set(y, list);
  }
  const ys = [...rows.keys()].sort((a, b) => b - a);
  return ys
    .map((y) =>
      (rows.get(y) ?? [])
        .sort((a, b) => a.x - b.x)
        .map((p) => p.s)
        .join(' ')
    )
    .join('\n');
}

/** Extrae texto de un PDF con pdfjs-dist si está disponible; si no, intenta heurística sobre bytes/ASCII. */
export async function extractPrestamoFieldsFromPdfFile(file: File): Promise<PrestamoPdfExtractResult> {
  const name = (file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  if (!isPdf) {
    return {
      fields: {},
      cuotas: [],
      found: [],
      warnings: [
        'El archivo no es PDF (parece foto/imagen). La extracción no hace OCR. Sube el PDF del banco o pega el texto del cronograma.',
      ],
      source: 'none',
      textPreview: '',
    };
  }

  try {
    const pdfjs = await import('pdfjs-dist');
    const version = (pdfjs as { version?: string }).version || '3.11.174';
    try {
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdfjs-dist/${version}/build/pdf.worker.min.js`;
    } catch {
      /* sin worker: best-effort */
    }

    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    const parts: string[] = [];
    const maxPages = Math.min(doc.numPages, 12);
    for (let i = 1; i <= maxPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      parts.push(textContentToLines(content.items as PdfJsTextItem[]));
    }
    const text = parts.join('\n');
    if (!text.trim()) {
      return {
        fields: {},
        cuotas: [],
        found: [],
        warnings: [
          'El PDF no tiene texto seleccionable (escaneado). Pega el texto del cronograma o usa un PDF digital del banco.',
        ],
        source: 'none',
        textPreview: '',
      };
    }
    const result = extractPrestamoFieldsFromText(text);
    return { ...result, source: 'pdfjs' };
  } catch {
    const raw = await readFileAsTextHeuristic(file);
    if (raw.trim().length > 40) {
      const result = extractPrestamoFieldsFromText(raw);
      return {
        ...result,
        source: 'raw',
        warnings: [
          ...result.warnings,
          'pdfjs no disponible o falló; se usó heurística sobre el archivo (sin OCR).',
        ],
      };
    }
    return {
      fields: {},
      cuotas: [],
      found: [],
      warnings: [
        'No se pudo extraer texto del PDF (sin OCR). Pega el texto del cronograma o completa el formulario.',
      ],
      source: 'none',
      textPreview: '',
    };
  }
}

async function readFileAsTextHeuristic(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || c >= 160) {
      out += String.fromCharCode(c);
    } else {
      out += ' ';
    }
  }
  return out
    .replace(/[^\S\n]+/g, ' ')
    .split(/\n/)
    .map((l) => l.trim())
    .filter((l) => /[A-Za-zÁÉÍÓÚáéíóúñÑ]{4,}/.test(l) || /\d{2,}/.test(l))
    .join('\n')
    .slice(0, 80000);
}

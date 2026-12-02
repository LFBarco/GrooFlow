import { loadXlsx, type XlsxModule } from '../../utils/loadXlsx';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

export async function readSpreadsheetRows(file: ArrayBuffer): Promise<Record<string, unknown>[]> {
  XLSX = await loadXlsx();
  const wb = XLSX.read(file, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

export async function downloadWorkbook(filename: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

/**
 * Carga diferida de SheetJS (xlsx, ~424 KB): se descarga la primera vez que se exporta o
 * importa una hoja de cálculo, no al abrir la app ni el módulo.
 */
export type XlsxModule = typeof import('xlsx');

let pending: Promise<XlsxModule> | null = null;

export function loadXlsx(): Promise<XlsxModule> {
  if (!pending) {
    pending = import('xlsx').catch((error) => {
      pending = null; // permitir reintento si falló la descarga del chunk
      throw error;
    });
  }
  return pending;
}

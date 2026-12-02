import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { loadXlsx, type XlsxModule } from './loadXlsx';

import type { ConfigStructure } from '../data/initialData';
import {
  iterConceptRows,
  resolvedCell,
  type LayerVisibility,
  type TripleLayerDailyMatrix,
} from './tripleLayerCashFlow';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

export type CashFlowCsvExportInput = {
  filename: string;
  columns: Date[];
  matrixDaily: TripleLayerDailyMatrix;
  visibility: LayerVisibility;
  config: ConfigStructure;
  today: Date;
  endBalances: number[];
  initialBalance: number;
};

/** Descarga la matriz diaria como Excel (.xlsx). */
export async function downloadCashFlowCsv(input: CashFlowCsvExportInput): Promise<void> {
  XLSX = await loadXlsx();
  const { filename, columns, matrixDaily, visibility, config, today, endBalances, initialBalance } =
    input;

  const dayHeaders = columns.map((d) => format(d, 'd/M', { locale: es }));
  const aoa: (string | number)[][] = [
    ['Sección', 'Categoría', 'Subcategoría', 'Concepto', ...dayHeaders, 'Total'],
  ];

  const sections: Array<{ label: string; kind: 'income' | 'expense' }> = [
    { label: 'Ingresos', kind: 'income' },
    { label: 'Egresos', kind: 'expense' },
  ];

  for (const section of sections) {
    for (const row of iterConceptRows(config).filter((r) => r.kind === section.kind)) {
      const amounts = columns.map((date) =>
        Math.round(
          resolvedCell(
            matrixDaily,
            visibility,
            row.category,
            row.subcategory,
            row.conceptName,
            date,
            today
          ).amount * 100
        ) / 100
      );
      const total = amounts.reduce((s, v) => s + v, 0);
      aoa.push([
        section.label,
        row.category,
        row.subcategory ?? '',
        row.conceptName ?? '',
        ...amounts,
        total,
      ]);
    }
  }

  aoa.push(['', '', '', 'Saldo inicial', ...columns.map(() => ''), initialBalance]);
  aoa.push([
    '',
    '',
    '',
    'Saldo final',
    ...endBalances,
    endBalances[endBalances.length - 1] ?? 0,
  ]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Flujo de caja');
  XLSX.writeFile(wb, filename.replace(/\.csv$/i, '.xlsx'));
}

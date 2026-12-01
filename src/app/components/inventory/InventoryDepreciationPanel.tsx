import { BookOpen, Calculator } from 'lucide-react';

import type { InventoryDataset, InventoryEquipment } from '../../types/inventory';
import { getCategoryLabel, resolveEquipmentDepreciationClassId } from '../../utils/inventoryCategoryConfig';
import {
  PERU_DEPRECIATION_TABLE,
  PERU_DEPRECIATION_YEAR,
  calculateStraightLineDepreciation,
  getPeruDepreciationClass,
} from '../../utils/inventoryDepreciationPeru';
import { isEquipmentAccountingFixedAsset } from '../../utils/inventoryData';
import { formatCurrencyEs } from '../../utils/numberFormat';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';

type InventoryDepreciationPanelProps = {
  dataset: InventoryDataset;
  equipment: InventoryEquipment[];
};

export function InventoryDepreciationPanel({ dataset, equipment }: InventoryDepreciationPanelProps) {
  const owned = equipment.filter(
    (e) => isEquipmentAccountingFixedAsset(e) && e.status !== 'inactive'
  );

  const byClass = PERU_DEPRECIATION_TABLE.map((cls) => {
    const rows = owned.filter(
      (e) => resolveEquipmentDepreciationClassId(dataset, e.category, e.depreciationClassId) === cls.id
    );
    const purchase = rows.reduce((s, e) => s + e.purchaseValue, 0);
    const book = rows.reduce((s, e) => s + e.currentValue, 0);
    return { cls, count: rows.length, purchase, book, dep: Math.max(0, purchase - book) };
  }).filter((r) => r.count > 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-sky-600" />
            Tabla de depreciación SUNAT {PERU_DEPRECIATION_YEAR} (Perú)
          </CardTitle>
          <CardDescription>
            Tasas del Art. 39 LIR y Art. 22 del Reglamento de la Ley del Impuesto a la Renta. Salvo
            edificios (tasa fija 5%), son <strong>máximos anuales</strong> en línea recta; la
            depreciación deducible no puede superar lo contabilizado ni el tope.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Clasificación tributaria</TableHead>
                <TableHead className="text-right">Tasa anual</TableHead>
                <TableHead className="text-right">Vida útil</TableHead>
                <TableHead>Base legal</TableHead>
                <TableHead>Ejemplos</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PERU_DEPRECIATION_TABLE.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium max-w-[220px]">{row.label}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.annualPct}%
                    <span className="block text-[10px] text-muted-foreground font-normal">
                      {row.fixedRate ? 'fija' : 'máximo'}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.usefulLifeYears} años</TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {row.legalRef}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[260px]">
                    {row.examples}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-[11px] text-muted-foreground mt-3">
            En el modal del activo, la categoría se relaciona con una clasificación SUNAT y se calcula
            el valor en libros. Equipos en consignación no deprecian patrimonio de la clínica.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Calculator className="h-4 w-4 text-emerald-600" />
            Resumen por clasificación (equipos propios activos)
          </CardTitle>
          <CardDescription>
            {owned.length} equipo(s) propio(s) no dados de baja. Valores según ficha (compra vs valor
            actual).
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {byClass.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay equipos propios activos para resumir.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Clasificación</TableHead>
                  <TableHead className="text-right">Equipos</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Valor libros</TableHead>
                  <TableHead className="text-right">Depreciación acum.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byClass.map(({ cls, count, purchase, book, dep }) => (
                  <TableRow key={cls.id}>
                    <TableCell>
                      <div className="font-medium">{cls.label}</div>
                      <Badge variant="outline" className="mt-1 text-[10px]">
                        {cls.annualPct}% / {cls.usefulLifeYears} años
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{count}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrencyEs(purchase)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrencyEs(book)}</TableCell>
                    <TableCell className="text-right tabular-nums text-amber-700 dark:text-amber-400">
                      {formatCurrencyEs(dep)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {owned.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Detalle teórico SUNAT (línea recta)</CardTitle>
            <CardDescription>
              Compara el valor en ficha con el cálculo automático según tasa y fecha de compra.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Equipo</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Clase SUNAT</TableHead>
                  <TableHead className="text-right">Teórico</TableHead>
                  <TableHead className="text-right">En ficha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...owned]
                  .sort((a, b) => a.code.localeCompare(b.code))
                  .slice(0, 40)
                  .map((e) => {
                    const classId = resolveEquipmentDepreciationClassId(
                      dataset,
                      e.category,
                      e.depreciationClassId
                    );
                    const cls = getPeruDepreciationClass(classId);
                    const calc = calculateStraightLineDepreciation({
                      purchaseValue: e.purchaseValue,
                      purchaseDate: e.purchaseDate,
                      annualPct: e.depreciationAnnualPct ?? cls?.annualPct ?? 10,
                    });
                    return (
                      <TableRow key={e.id}>
                        <TableCell className="font-mono text-xs">{e.code}</TableCell>
                        <TableCell className="max-w-[160px] truncate">{e.name}</TableCell>
                        <TableCell className="text-xs">{getCategoryLabel(dataset, e.category)}</TableCell>
                        <TableCell className="text-xs">{cls?.label ?? classId}</TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatCurrencyEs(calc.bookValue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          {formatCurrencyEs(e.currentValue)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
            {owned.length > 40 && (
              <p className="text-[11px] text-muted-foreground mt-2">
                Mostrando 40 de {owned.length}. Abra el modal del activo para recalcular.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

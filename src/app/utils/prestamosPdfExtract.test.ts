import { describe, expect, it } from 'vitest';
import {
  extractPrestamoFieldsFromText,
  parseCronogramaRows,
  toNum,
} from './prestamosPdfExtract';

describe('toNum', () => {
  it('parsea formato PE/US con miles y decimales', () => {
    expect(toNum('350,000.00')).toBe(350000);
    expect(toNum('S/ 12,025.84')).toBe(12025.84);
    expect(toNum('3,948.73')).toBe(3948.73);
  });

  it('parsea formato EU', () => {
    expect(toNum('350.000,00')).toBe(350000);
    expect(toNum('12.025,84')).toBe(12025.84);
  });
});

describe('extractPrestamoFieldsFromText BCP', () => {
  const sample = `
Cronograma de pagos
Crédito Negocios - Financiamiento de capital de trabajo
Nro de crédito: 100-191-30000001564643
Nombre cliente: PETMAX SAC
Importe desembolsado: S/ 350,000.00
Monto total del interés por pagar: S/ 70,163.60
Cantidad total por pagar: S/ 396,808.19
Tasa compensatoria efectiva anual fija (TEA): 15.00 %
Fecha de Emisión del Cronograma: 07/02/2024
Fecha desembolso: 07/02/2024
Período de Gracia (en meses): 0
Cuotas por pagar: 33
Periodicidad: MENSUAL
Moneda SOLES

07/06/2024 326,195.23 8,051.82 3,948.73 25.28 0.00 12,025.84
07/07/2024 318,143.41 8,274.96 3,727.02 23.86 0.00 12,025.84
07/08/2024 309,868.46 8,250.74 3,751.09 24.01 0.00 12,025.84
`;

  it('detecta cabecera BCP y filas de cuota', () => {
    const r = extractPrestamoFieldsFromText(sample);
    expect(r.fields.monto).toBe(350000);
    expect(r.fields.tasaAnual).toBe(15);
    expect(r.fields.plazoMeses).toBe(33);
    expect(r.fields.periodoGraciaMeses).toBe(0);
    expect(r.fields.nombre).toMatch(/PETMAX/i);
    expect(r.fields.moneda).toBe('SOLES');
    expect(r.fields.fechaDesembolso).toBe('2024-02-07');
    expect(r.cuotas.length).toBeGreaterThanOrEqual(3);
    expect(r.cuotas[0]?.cuota).toBe(12025.84);
    expect(r.cuotas[0]?.interes).toBe(3948.73);
    expect(r.cuotas[0]?.seguroDesgravamen).toBe(25.28);
  });
});

describe('parseCronogramaRows BBVA gracia', () => {
  it('lee filas con amortización 0', () => {
    const text = `
12/07/2024 300,000.00 0.00 2,990.47 2,990.47
12/08/2024 300,000.00 0.00 3,090.67 3,090.67
14/04/2025 300,000.00 10,855.93 3,291.16 14,147.09
`;
    const rows = parseCronogramaRows(text);
    expect(rows.length).toBe(3);
    expect(rows[0]?.amortizacion).toBe(0);
    expect(rows[0]?.interes).toBe(2990.47);
    expect(rows[2]?.amortizacion).toBe(10855.93);
  });
});

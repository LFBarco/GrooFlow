import { describe, expect, it } from 'vitest';
import {
  adjustWeekendToMonday,
  buildDueDates,
  buildScheduleSbs,
  calcInteres,
  cuotaFijaPorFactoresAcumulados,
  nextBusinessDay,
  parseYmd,
  formatYmd,
  tedFromTea,
  tasaSeguroDiariaFromMensual,
} from './prestamosScheduleSbs';

describe('TED y seguro diario', () => {
  it('TED base 360 desde TEA 15%', () => {
    const ted = tedFromTea(15);
    expect(ted).toBeCloseTo(Math.pow(1.15, 1 / 360) - 1, 12);
  });
  it('seguro diario desde % mensual 0.00775', () => {
    expect(tasaSeguroDiariaFromMensual(0.00775)).toBeCloseTo(0.00775 / 100 / 30, 15);
  });
});

describe('SBS interest BBVA gracia', () => {
  it('cuota 1: 30 días → 2,990.47', () => {
    expect(calcInteres(300000, 12.64, 30)).toBe(2990.47);
  });
  it('cuota con 32 días → 3,190.90', () => {
    expect(calcInteres(300000, 12.64, 32)).toBe(3190.9);
  });
  it('cuota con 29 días → 2,890.31', () => {
    expect(calcInteres(300000, 12.64, 29)).toBe(2890.31);
  });
});

describe('día hábil BBVA', () => {
  it('12/10/2024 sábado → lunes 14', () => {
    const d = nextBusinessDay(parseYmd('2024-10-12'));
    expect(formatYmd(d)).toBe('2024-10-14');
  });
});

describe('Factores por días acumulados', () => {
  it('cuota fija = monto / Σ 1/(1+r)^D', () => {
    const ted = tedFromTea(15);
    const seg = tasaSeguroDiariaFromMensual(0.00775);
    const r = ted + seg;
    const diasAcum = [31, 61, 92];
    const suma = diasAcum.reduce((s, D) => s + 1 / Math.pow(1 + r, D), 0);
    const expected = Number((100000 / suma).toFixed(2));
    expect(cuotaFijaPorFactoresAcumulados(100000, diasAcum, r)).toBe(expected);
  });
});

describe('Caso BCP fecha fija + seguro incluido', () => {
  it('genera cuota constante (cap+int+seg) y cierra saldo en 0', () => {
    const rows = buildScheduleSbs({
      monto: 326195.23,
      tasaAnual: 15,
      plazoMeses: 33,
      fechaDesembolso: '2024-05-07',
      fechaPrimeraCuota: '2024-06-07',
      periodoGraciaMeses: 0,
      reglaVencimiento: 'fijo',
      tasaSeguroMensual: 0.00775,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });
    expect(rows).toHaveLength(33);
    expect(rows[0]?.fechaVencimiento).toBe('2024-06-07');
    expect(rows[0]?.dias).toBe(31);
    expect(rows[1]?.dias).toBe(30);

    // Interés con TED^días
    expect(rows[0]?.interes).toBe(calcInteres(326195.23, 15, 31));
    expect(rows[0]?.interes).toBeCloseTo(3949.5, 1);

    // Cuota constante en cuotas intermedias (última puede diferir al cerrar)
    const mid = rows.slice(0, -1);
    const c0 = mid[0]!.cuota;
    for (const r of mid) {
      expect(r.cuota).toBe(c0);
    }
    expect(c0).toBeGreaterThan(11000);
    expect(c0).toBeLessThan(13000);

    // Seguro proporcional a días
    expect(rows[0]?.seguroDesgravamen).toBeGreaterThan(0);
    expect(rows[0]?.seguroDesgravamen).toBe(
      Number(((326195.23 * (0.00775 / 100) * 31) / 30).toFixed(2))
    );

    const last = rows[rows.length - 1]!;
    expect(last.saldoCapital).toBe(0);
    expect(last.amortizacion).toBe(last.saldoInicio);
  });

  it('acepta tasa seguro editable 0.00732', () => {
    const rows = buildScheduleSbs({
      monto: 100000,
      tasaAnual: 12,
      plazoMeses: 12,
      fechaDesembolso: '2025-01-15',
      fechaPrimeraCuota: '2025-02-15',
      tasaSeguroMensual: 0.00732,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });
    expect(rows[0]?.seguroDesgravamen).toBeGreaterThan(0);
    expect(rows[0]?.cuota).toBe(rows[1]?.cuota);
  });
});

describe('Caso BCP PETMAX — cronograma vigente (corte)', () => {
  it('usa saldo_inicial_corte y fecha previa: 31 días, seguro 25.28 con tasa 0.00732%', () => {
    const rows = buildScheduleSbs({
      monto: 350000,
      saldoInicialCorte: 334247.05,
      tasaAnual: 15,
      plazoMeses: 33,
      fechaDesembolso: '2024-02-07',
      fechaUltimoVencimientoPrevio: '2024-05-07',
      fechaPrimeraCuota: '2024-06-07',
      periodoGraciaMeses: 0,
      reglaVencimiento: 'fijo',
      tasaSeguroMensual: 0.00732,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });
    expect(rows).toHaveLength(33);
    expect(rows[0]?.dias).toBe(31);
    expect(rows[0]?.saldoInicio).toBe(334247.05);
    // Seguro BCP: Saldo × (0.00732/100) × (31/30) = 25.28
    expect(rows[0]?.seguroDesgravamen).toBe(25.28);
    // Interés SBS sobre saldo inicial del tramo
    expect(rows[0]?.interes).toBe(calcInteres(334247.05, 15, 31));
    expect(rows[0]?.interes).toBe(4046.99);
    // Cuota constante en tramo (última puede diferir al cerrar)
    expect(rows[0]?.cuota).toBe(rows[1]?.cuota);
    expect(rows[rows.length - 1]?.saldoCapital).toBe(0);
  });

  it('default 0.0075% da seguro ~25.90; 0.00732% replica PDF PETMAX 25.28', () => {
    const base = {
      monto: 350000,
      saldoInicialCorte: 334247.05,
      tasaAnual: 15,
      plazoMeses: 33,
      fechaDesembolso: '2024-02-07',
      fechaUltimoVencimientoPrevio: '2024-05-07',
      fechaPrimeraCuota: '2024-06-07',
      seguroModo: 'auto' as const,
      seguroModalidad: 'incluido' as const,
      reglaVencimiento: 'fijo' as const,
    };
    const withDefault = buildScheduleSbs({ ...base, tasaSeguroMensual: 0.0075 });
    const withPetmax = buildScheduleSbs({ ...base, tasaSeguroMensual: 0.00732 });
    expect(withDefault[0]?.seguroDesgravamen).toBe(25.9);
    expect(withPetmax[0]?.seguroDesgravamen).toBe(25.28);
  });

  it('corte parcial en cuota 4 de 36: mantiene cuotas 1–3 originales y recalcula 4–36 desde saldo_inicial_corte', () => {
    const rows = buildScheduleSbs({
      monto: 350000,
      tasaAnual: 15,
      plazoMeses: 36,
      fechaDesembolso: '2024-02-07',
      fechaPrimeraCuota: '2024-03-07',
      fechaCuotaCorte: '2024-06-07',
      saldoInicialCorte: 334247.05,
      fechaUltimoVencimientoPrevio: '2024-05-07',
      periodoGraciaMeses: 0,
      reglaVencimiento: 'fijo',
      tasaSeguroMensual: 0.00732,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });

    expect(rows).toHaveLength(36);

    // Cuotas 1–3 (marzo, abril, mayo 2024): cálculo original sobre 350,000
    expect(rows[0]?.esHistorica).toBe(true);
    expect(rows[0]?.saldoInicio).toBe(350000);
    expect(rows[0]?.fechaVencimiento).toBe('2024-03-07');
    expect(rows[2]?.esHistorica).toBe(true);
    expect(rows[2]?.fechaVencimiento).toBe('2024-05-07');

    // Cuota 4 (07/06/2024): arranca con saldoInicialCorte = 334,247.05 y 31 días desde 07/05/2024
    const c4 = rows[3]!;
    expect(c4.nroCuota).toBe(4);
    expect(c4.fechaVencimiento).toBe('2024-06-07');
    expect(c4.esCorte).toBe(true);
    expect(c4.dias).toBe(31);
    expect(c4.saldoInicio).toBe(334247.05);
    expect(c4.seguroDesgravamen).toBe(25.28);
    // Saldo capital resultante = saldoInicialCorte - amortizacion (nunca contra 350,000)
    expect(c4.saldoCapital).toBe(Number((334247.05 - c4.amortizacion).toFixed(2)));
    expect(c4.saldoCapital).toBeLessThan(334247.05);

    // Tramo reprogramado (cuotas 4 a 35) mantiene cuota constante; cuota 36 cierra en 0
    for (let i = 4; i < 35; i++) {
      expect(rows[i]?.cuota).toBe(c4.cuota);
    }
    expect(rows[35]?.saldoCapital).toBe(0);
  });
});

describe('ajuste fin de semana BBVA', () => {
  it('sábado → lunes (+2), domingo → lunes (+1)', () => {
    expect(formatYmd(adjustWeekendToMonday(parseYmd('2024-10-12')))).toBe('2024-10-14');
    expect(formatYmd(adjustWeekendToMonday(parseYmd('2025-10-12')))).toBe('2025-10-13');
    expect(formatYmd(adjustWeekendToMonday(parseYmd('2024-07-12')))).toBe('2024-07-12');
  });
  it('nextBusinessDay sigue existiendo para feriados', () => {
    const d = nextBusinessDay(parseYmd('2024-10-12'));
    expect(formatYmd(d)).toBe('2024-10-14');
  });
});

describe('Caso BBVA hábil + gracia parcial', () => {
  it('traslada sábados/domingos al lunes y el mes siguiente vuelve al día 12', () => {
    const dues = buildDueDates({
      monto: 300000,
      tasaAnual: 12.64,
      plazoMeses: 33,
      fechaDesembolso: '2024-06-12',
      fechaPrimeraCuota: '2024-07-12',
      reglaVencimiento: 'habil',
    });
    expect(dues[0]).toBe('2024-07-12');
    expect(dues[3]).toBe('2024-10-14'); // 12/10 sábado → lunes 14
    expect(dues[4]).toBe('2024-11-12'); // noviembre vuelve al día base 12
    expect(dues[9]).toBe('2025-04-14'); // 12/04/2025 sábado → 14
    expect(dues[12]).toBe('2025-07-14'); // 12/07/2025 sábado → 14
    expect(dues[15]).toBe('2025-10-13'); // 12/10/2025 domingo → 13

    const rows = buildScheduleSbs({
      monto: 300000,
      tasaAnual: 12.64,
      plazoMeses: 33,
      fechaDesembolso: '2024-06-12',
      fechaPrimeraCuota: '2024-07-12',
      periodoGraciaMeses: 9,
      graciaTipo: 'parcial',
      reglaVencimiento: 'habil',
      tasaSeguroMensual: 0,
      seguroModo: 'none',
      seguroModalidad: 'incluido',
    });
    expect(rows[0]?.amortizacion).toBe(0);
    expect(rows[0]?.interes).toBe(2990.47);
    expect(rows[0]?.cuota).toBe(2990.47);
    expect(rows[0]?.saldoCapital).toBe(300000); // gracia: saldo no baja
    expect(rows[3]?.fechaVencimiento).toBe('2024-10-14');
    expect(rows[3]?.dias).toBe(32);
    expect(rows[3]?.interes).toBe(3190.9);
    expect(rows[4]?.dias).toBe(29);
    expect(rows[4]?.interes).toBe(2890.31);
    expect(rows[8]?.amortizacion).toBe(0); // aún gracia (9 meses: 0..8)
    expect(rows[9]?.amortizacion).toBeGreaterThan(0);
    expect(rows[9]?.fechaVencimiento).toBe('2025-04-14');
    // Saldo estilo BBVA: después de amortizar la cuota 10
    expect(rows[9]?.saldoInicio).toBe(300000);
    expect(rows[9]?.saldoCapital).toBe(
      Number((300000 - (rows[9]?.amortizacion ?? 0)).toFixed(2))
    );
    // Cuota constante amortización ≈ 14,147.09 (con fechas hábil)
    const cAmort = rows[9]!.cuota;
    expect(cAmort).toBeCloseTo(14147.09, 0);
    expect(rows[10]?.cuota).toBe(cAmort);
  });

  it('corte parcial con diasInteresCorte=30 cobra 30 días de interés y 31 días de seguro en la cuota de corte', () => {
    const rows = buildScheduleSbs({
      monto: 350000,
      tasaAnual: 15,
      plazoMeses: 36,
      fechaDesembolso: '2024-02-07',
      fechaPrimeraCuota: '2024-03-07',
      fechaCuotaCorte: '2024-06-07',
      saldoInicialCorte: 334247.05,
      fechaUltimoVencimientoPrevio: '2024-05-07',
      diasInteresCorte: 30,
      reglaVencimiento: 'fijo',
      tasaSeguroMensual: 0.00732,
      seguroModo: 'auto',
      seguroModalidad: 'incluido',
    });

    expect(rows).toHaveLength(36);
    const c4 = rows[3]!;
    expect(c4.fechaVencimiento).toBe('2024-06-07');
    expect(c4.esCorte).toBe(true);
    expect(c4.dias).toBe(31); // días reales para seguro
    expect(c4.seguroDesgravamen).toBe(25.28); // 31 días
    expect(c4.interes).toBe(3915.68); // 30 días comerciales
    expect(c4.saldoCapital).toBe(Number((334247.05 - c4.amortizacion).toFixed(2)));
    // Cuota constante desde la 4 a la 35 y cierre exacto en 0.00 en la 36
    expect(rows[4]!.cuota).toBe(c4.cuota);
    expect(rows[35]!.saldoCapital).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';

import {
  abbrevSede,
  buildInventoryPublicUrl,
  buildInventoryQrPayload,
  extractInventoryCodeFromUrl,
  formatFloorRoomSegment,
  formatInventoryLabelPrintDate,
  generateEquipmentCode,
  parseInventoryQrScan,
} from './inventoryCodeGenerator';

describe('inventoryCodeGenerator', () => {
  it('abbrevSede acorta nombres de sede', () => {
    expect(abbrevSede('Miraflores')).toBe('MIR');
    expect(abbrevSede('San Juan de Lurigancho')).toBe('SJL');
  });

  it('formatFloorRoomSegment combina piso y consultorio', () => {
    expect(formatFloorRoomSegment('2', '03')).toBe('P2C03');
    expect(formatFloorRoomSegment('', '5')).toBe('C05');
  });

  it('generateEquipmentCode incrementa secuencia', () => {
    const code1 = generateEquipmentCode({
      categoryPrefix: 'IMG',
      sede: 'Miraflores',
      floor: '2',
      room: '3',
      existingEquipment: [],
    });
    expect(code1).toBe('IMG-MIR-P2C03-001');

    const code2 = generateEquipmentCode({
      categoryPrefix: 'IMG',
      sede: 'Miraflores',
      floor: '2',
      room: '3',
      existingEquipment: [{ id: '1', code: code1 } as never],
    });
    expect(code2).toBe('IMG-MIR-P2C03-002');
  });

  it('parseInventoryQrScan lee JSON GrooFlow o código plano', () => {
    expect(
      parseInventoryQrScan(
        JSON.stringify({ app: 'grooflow', type: 'inventory', id: 'eq1', code: 'IMG-MIR-001' })
      )
    ).toEqual({ id: 'eq1', code: 'IMG-MIR-001' });
    expect(parseInventoryQrScan('ANE-SJL-002')).toEqual({ code: 'ANE-SJL-002' });
    expect(parseInventoryQrScan('')).toBeNull();
  });

  it('parseInventoryQrScan corrige lector USB con distribución de teclado distinta', () => {
    expect(parseInventoryQrScan("ane'sjl'002")).toEqual({ code: 'ANE-SJL-002' });
  });

  it('parseInventoryQrScan lee URL pública del QR', () => {
    expect(
      parseInventoryQrScan(
        'https://gestionveterinariagroomers.com/grooflow/e/IMG-MIR-001?printed=2026-11-17'
      )
    ).toEqual({ code: 'IMG-MIR-001', printedAt: '2026-11-17' });
  });

  it('extractInventoryCodeFromUrl tolera path relativo', () => {
    expect(extractInventoryCodeFromUrl('/grooflow/e/ANE-SJL-002?printed=2026-01-05')).toEqual({
      code: 'ANE-SJL-002',
      printedAt: '2026-01-05',
    });
  });

  it('buildInventoryQrPayload genera URL pública con fecha de impresión', () => {
    const url = buildInventoryQrPayload({ code: ' img-mir-001 ' }, '2026-11-17');
    expect(url).toContain('/e/IMG-MIR-001?printed=2026-11-17');
    expect(url.startsWith('http') || url.startsWith('/')).toBe(true);
    expect(buildInventoryPublicUrl('ANE-SJL-002', '2026-11-17')).toContain(
      '/e/ANE-SJL-002?printed=2026-11-17'
    );
    expect(
      buildInventoryPublicUrl('ANE-SJL-002', { includePrinted: false })
    ).toMatch(/\/e\/ANE-SJL-002$/);
    expect(formatInventoryLabelPrintDate(new Date('2026-11-17T12:00:00'))).toBe('2026-11-17');
  });
});

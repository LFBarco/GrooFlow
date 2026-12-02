import type * as XLSXTypes from 'xlsx';
import { loadXlsx, type XlsxModule } from './loadXlsx';
import { format } from 'date-fns';

import type { PostgradosBoard, PostgradosPlanning } from '../types/postgrados';
import { PRACTICA_ESTADO_LABEL } from '../types/postgrados';

/** SheetJS bajo demanda: lo asigna cada función de exportar/importar (ver loadXlsx). */
let XLSX: XlsxModule;

function download(wb: XLSXTypes.WorkBook, name: string): void {
  XLSX.writeFile(wb, name, { compression: true });
}

function sheet(headers: string[], rows: Array<Array<string | number | null>>, widths?: number[]): XLSXTypes.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((h, i) => ({ wch: widths?.[i] ?? Math.max(12, h.length + 2) }));
  return ws;
}

export async function exportPostgradosPlanExcel(board: PostgradosBoard, planning?: PostgradosPlanning | null): Promise<void> {
  XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      ['Postgrado', 'Código', 'Sede', 'Estado', 'Descripción'],
      board.programas.map((p) => [p.titulo, p.codigo, p.sede, p.estado, p.descripcion]),
      [28, 12, 16, 12, 40]
    ),
    'Programas'
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      ['Postgrado', 'Cohorte', 'Año', 'Inicio', 'Fin', 'Cupos', 'Estado'],
      board.cohortes.map((c) => {
        const pg = board.programas.find((p) => p.id === c.postgradoId);
        return [pg?.titulo ?? '', c.nombre, c.anio, c.fechaInicio, c.fechaFin, c.cupos, c.estado];
      }),
      [28, 18, 8, 12, 12, 8, 12]
    ),
    'Cohortes'
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      [
        'Práctica',
        'Postgrado',
        'Módulo',
        'Tags',
        'Horas',
        'Sede',
        'Sala',
        'Equipo',
        'Profesor',
        'Fecha',
        'Fin',
        'Estado',
        'Viaje',
        'Nota',
      ],
      board.practicas.map((p) => [
        p.titulo,
        p.postgradoTitulo ?? '',
        p.moduloTitulo ?? '',
        p.tags,
        p.duracionHoras,
        p.sede,
        p.sala,
        p.equipo,
        p.profesorNombre ?? '',
        p.fechaTentativa,
        p.fechaFin,
        PRACTICA_ESTADO_LABEL[p.estado] ?? p.estado,
        p.viajeId ?? '',
        p.nota,
      ]),
      [28, 22, 18, 20, 8, 14, 12, 14, 18, 12, 12, 12, 10, 24]
    ),
    'Prácticas'
  );

  XLSX.utils.book_append_sheet(
    wb,
    sheet(
      ['Profesor', 'Desde', 'Hasta', 'Sedes', 'Estado', 'Nota'],
      board.viajes.map((v) => [v.profesorNombre ?? '', v.fechaDesde, v.fechaHasta, v.sedes, v.estado, v.nota]),
      [22, 12, 12, 20, 12, 28]
    ),
    'Viajes'
  );

  if (planning) {
    XLSX.utils.book_append_sheet(
      wb,
      sheet(
        ['Severidad', 'Tipo', 'Mensaje'],
        planning.conflicts.map((c) => [c.severidad, c.tipo, c.mensaje]),
        [10, 16, 70]
      ),
      'Conflictos'
    );
  }

  download(wb, `postgrados_plan_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
}

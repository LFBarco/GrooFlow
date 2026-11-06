export type DescuentoClinicaTipo = 'amigo_familiar' | 'colaborador' | 'excolaborador' | 'influencer';
export type DescuentoClinicaEstado = 'pendiente' | 'aprobado' | 'rechazado' | 'anulado';
export type DescuentoClinicaReviewAction = 'approve' | 'reject' | 'annul' | 'reopen';

export type DescuentoClinicaBeneficio = {
  id: string;
  programa: Exclude<DescuentoClinicaTipo, 'influencer'>;
  texto: string;
  nota: string | null;
  orden: number;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DescuentoClinicaBeneficioDraft = {
  programa: Exclude<DescuentoClinicaTipo, 'influencer'>;
  texto: string;
  nota: string;
  orden: string;
};

export type DescuentoClinicaSolicitud = {
  id: string;
  tipo: DescuentoClinicaTipo;
  estado: DescuentoClinicaEstado;
  invitanteNombre: string | null;
  propietarioNombre: string;
  documento: string;
  telefono: string;
  mascotaNombre: string;
  mascotaFechaNac: string | null;
  raza: string | null;
  especie: string | null;
  sede: string | null;
  colaboradorBukId: number | null;
  colaboradorNombre: string | null;
  relacionNota: string | null;
  descuentoPct: number | null;
  vigenciaHasta: string | null;
  notaSolicitud: string | null;
  beneficiosTexto: string | null;
  planNombre: string | null;
  exclusionesNota: string | null;
  notaRevision: string | null;
  createdByNombre: string | null;
  revisadoByNombre: string | null;
  revisadoAt: string | null;
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DescuentoClinicaDraft = {
  tipo: DescuentoClinicaTipo;
  invitanteNombre: string;
  propietarioNombre: string;
  documento: string;
  telefono: string;
  mascotaNombre: string;
  mascotaFechaNac: string;
  raza: string;
  especie: string;
  sede: string;
  colaboradorBukId: number | null;
  colaboradorNombre: string;
  relacionNota: string;
  descuentoPct: string;
  vigenciaHasta: string;
  notaSolicitud: string;
  beneficiosTexto: string;
  planNombre: string;
  exclusionesNota: string;
  photo: string;
};

export type DescuentoClinicaStats = {
  pendientes: number;
  aprobados: number;
  amigos: number;
  colaboradores: number;
  influencers: number;
};

export function emptyDescuentoDraft(sede = '', tipo: DescuentoClinicaTipo = 'amigo_familiar'): DescuentoClinicaDraft {
  return {
    tipo,
    invitanteNombre: '',
    propietarioNombre: '',
    documento: '',
    telefono: '',
    mascotaNombre: '',
    mascotaFechaNac: '',
    raza: '',
    especie: '',
    sede,
    colaboradorBukId: null,
    colaboradorNombre: '',
    relacionNota: '',
    descuentoPct: '',
    vigenciaHasta: '',
    notaSolicitud: '',
    beneficiosTexto: '',
    planNombre: '',
    exclusionesNota: '',
    photo: '',
  };
}

export function draftFromSolicitud(s: DescuentoClinicaSolicitud): DescuentoClinicaDraft {
  return {
    tipo: s.tipo,
    invitanteNombre: s.invitanteNombre ?? '',
    propietarioNombre: s.propietarioNombre,
    documento: s.documento,
    telefono: s.telefono,
    mascotaNombre: s.mascotaNombre,
    mascotaFechaNac: s.mascotaFechaNac ?? '',
    raza: s.raza ?? '',
    especie: s.especie ?? '',
    sede: s.sede ?? '',
    colaboradorBukId: s.colaboradorBukId,
    colaboradorNombre: s.colaboradorNombre ?? '',
    relacionNota: s.relacionNota ?? '',
    descuentoPct: s.descuentoPct != null ? String(s.descuentoPct) : '',
    vigenciaHasta: s.vigenciaHasta ?? '',
    notaSolicitud: s.notaSolicitud ?? '',
    beneficiosTexto: s.beneficiosTexto ?? '',
    planNombre: s.planNombre ?? '',
    exclusionesNota: s.exclusionesNota ?? '',
    photo: '',
  };
}

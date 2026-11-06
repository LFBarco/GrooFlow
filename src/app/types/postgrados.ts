export type PostgradoEstado = 'borrador' | 'activo' | 'cerrado';
export type PracticaEstado = 'idea' | 'tentativa' | 'confirmada' | 'ejecutada' | 'cerrada';
export type ViajeEstado = 'tentativa' | 'confirmada' | 'cancelada' | 'cerrada';

export type PostgradoPrograma = {
  id: string;
  titulo: string;
  codigo: string | null;
  sede: string | null;
  descripcion: string | null;
  estado: PostgradoEstado;
  createdByNombre?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoCohorte = {
  id: string;
  postgradoId: string;
  nombre: string;
  anio: number | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  cupos: number | null;
  estado: PostgradoEstado;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoModulo = {
  id: string;
  postgradoId: string;
  cohorteId: string | null;
  titulo: string;
  orden: number;
  prerequisitoModuloId: string | null;
  duracionDias: number | null;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoTema = {
  id: string;
  moduloId: string;
  titulo: string;
  tipo: 'teorico' | 'practico';
  orden: number;
  enlaceExterno: string | null;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoProfesor = {
  id: string;
  nombre: string;
  especialidad: string | null;
  paisOrigen: string | null;
  email: string | null;
  telefono: string | null;
  nota: string | null;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoViaje = {
  id: string;
  profesorId: string;
  fechaDesde: string;
  fechaHasta: string;
  sedes: string | null;
  estado: ViajeEstado;
  nota: string | null;
  profesorNombre?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradoPractica = {
  id: string;
  postgradoId: string;
  cohorteId: string | null;
  moduloId: string | null;
  titulo: string;
  orden: number;
  tags: string | null;
  duracionHoras: number | null;
  sede: string | null;
  sala: string | null;
  equipo: string | null;
  profesorId: string | null;
  viajeId: string | null;
  fechaTentativa: string | null;
  fechaFin: string | null;
  estado: PracticaEstado;
  nota: string | null;
  postgradoTitulo?: string | null;
  moduloTitulo?: string | null;
  profesorNombre?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PostgradosStats = {
  programas: number;
  practicas: number;
  sinFecha: number;
  viajes: number;
  profesores: number;
  porEstado: Record<string, number>;
};

export type PostgradosBoard = {
  programas: PostgradoPrograma[];
  cohortes: PostgradoCohorte[];
  modulos: PostgradoModulo[];
  temas: PostgradoTema[];
  profesores: PostgradoProfesor[];
  viajes: PostgradoViaje[];
  practicas: PostgradoPractica[];
  stats: PostgradosStats;
  capabilities: {
    ver: boolean;
    agregar: boolean;
    editar: boolean;
    eliminar: boolean;
    configurar: boolean;
  };
};

export type SimilarityPair = {
  score: number;
  a: PostgradoPractica;
  b: PostgradoPractica;
};

export type SimilarityRecommendation = {
  viaje: PostgradoViaje;
  sugeridas: Array<{ practica: PostgradoPractica; fit: number }>;
  mensaje: string;
};

export type PlanningConflict = {
  tipo: string;
  severidad: 'alta' | 'media' | 'baja' | string;
  mensaje: string;
  a: PostgradoPractica;
  b: PostgradoPractica;
};

export type PlanningAlert = {
  tipo: string;
  severidad: 'alta' | 'media' | 'baja' | string;
  mensaje: string;
};

export type PlanningAssignment = {
  practicaId: string;
  practicaTitulo: string;
  postgradoTitulo: string | null;
  viajeId: string;
  profesorId: string;
  profesorNombre: string | null;
  fechaTentativa: string;
  estadoSugerido: PracticaEstado;
};

export type PlanningScenario = {
  id: 'optimo' | 'conservador' | 'urgente' | string;
  label: string;
  asignaciones: PlanningAssignment[];
  cubiertas: number;
  pendientes: number;
};

export type PlanningKpis = {
  viajesProximos: number;
  viajesHuecos: number;
  sinFecha: number;
  sinViaje: number;
  conflictos: number;
  aprovechamiento: number;
};

export type PostgradosPlanning = {
  conflicts: PlanningConflict[];
  scenarios: PlanningScenario[];
  alerts: PlanningAlert[];
  kpis: PlanningKpis;
};

export const PRACTICA_ESTADOS: PracticaEstado[] = [
  'idea',
  'tentativa',
  'confirmada',
  'ejecutada',
  'cerrada',
];

export const PRACTICA_ESTADO_LABEL: Record<PracticaEstado, string> = {
  idea: 'Idea',
  tentativa: 'Tentativa',
  confirmada: 'Confirmada',
  ejecutada: 'Ejecutada',
  cerrada: 'Cerrada',
};

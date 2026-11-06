import type { DescuentoClinicaEstado, DescuentoClinicaTipo } from '../types/descuentosClinica';

export const DESC_TIPO_LABEL: Record<DescuentoClinicaTipo, string> = {
  amigo_familiar: 'Amigo / familiar',
  colaborador: 'Colaborador',
  excolaborador: 'Excolaborador',
  influencer: 'Influencer',
};

export const INFLUENCER_PROTOCOLO =
  'TODO PRODUCTO QUE SE ENTREGUE A INFLUENCERS DEBE ESTAR PREVIAMENTE COORDINADO CON JULLIANA. NO SE ENTREGA NINGÚN PRODUCTO SIN AUTORIZACIÓN. UNA VEZ AUTORIZADO SE COORDINA LA ENTREGA O RECOJO, SE GENERA UNA GUÍA INTERNA CON FECHA Y FIRMA DEL INFLUENCER (NO DEL PAREJA, ESPOSO O FAMILIAR). NADA SALE DE LA TIENDA SIN COORDINAR CON JULLIANA Y GIANELLA.';

export const DESC_ESTADO_LABEL: Record<DescuentoClinicaEstado, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  anulado: 'Anulado',
};

export const DESC_ESTADO_TONE: Record<DescuentoClinicaEstado, string> = {
  pendiente: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  aprobado: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  rechazado: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  anulado: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

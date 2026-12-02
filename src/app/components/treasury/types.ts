export type PaymentStatus = 'pending' | 'scheduled' | 'in_transit' | 'paid' | 'reconciled';
export type BankMovementStatus = 'unmatched' | 'matched' | 'review_required';

export interface Invoice {
  id: string;
  providerName: string;
  providerRuc: string;
  amount: number;
  currency: 'PEN' | 'USD';
  /** Tipo de cambio opcional aplicado a esta obligación si es USD. */
  exchangeRate?: number;
  issueDate: Date;
  dueDate: Date; // Fecha de vencimiento real
  tentativePaymentDate: Date; // Fecha planificada de pago
  category: string;
  /** Subcategoría del Flujo de Caja (evita caer en la primera por defecto). */
  subcategory?: string;
  /** Concepto específico del Flujo de Caja. */
  concept?: string;
  /** Id de la suscripción origen (evita duplicar proyección automática en Flujo de Caja). */
  subscriptionId?: string;
  /** Id de solicitud de compra origen (puente Compras → Tesorería). */
  sourcePurchaseRequestId?: string;
  status: PaymentStatus;
  branchId: string; // Sede
  description: string;
  documentType: 'Factura' | 'RxH' | 'Servicio' | 'Planilla';
  documentNumber: string;
  fileUrl?: string;
}

export interface BankMovement {
  id: string;
  operationNumber: string;
  description: string;
  amount: number; // Negativo para egresos
  date: Date;
  status: BankMovementStatus;
  matchedInvoiceId?: string;
}

export interface Subscription {
  id: string;
  name: string;
  providerName: string;
  providerRuc?: string;
  amount: number;
  /** Moneda del gasto recurrente (default 'PEN'). */
  currency?: 'PEN' | 'USD';
  /** Tipo de cambio pactado opcional si currency === 'USD' (si falta, usa el TC global del sistema). */
  exchangeRate?: number;
  frequency: 'monthly' | 'weekly' | 'quarterly';
  dayOfMonth: number;
  category: string;
  /** Subcategoría del Flujo de Caja para proyectar en la fila exacta. */
  subcategory?: string;
  /** Concepto del Flujo de Caja para proyectar en la fila exacta. */
  concept?: string;
  /** Sede / sucursal asociada. */
  branchId?: string;
  /** Si es false, se pausa su proyección automática en Flujo de Caja. */
  active?: boolean;
  autoGenerate: boolean;
  lastGenerated?: Date;
  nextDueDate: Date;
}

export interface TreasuryStats {
  totalPending: number;
  totalScheduledToday: number;
  bankBalance: number;
  projectedBalance: number;
}

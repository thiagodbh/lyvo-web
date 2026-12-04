// GERADO por scripts/sync-shared.cjs a partir de types.ts. Não edite aqui.
// @ts-nocheck

export type TransactionType = 'INCOME' | 'EXPENSE';
export type FixedBillStatus = 'PAID' | 'UNPAID';
export type ForecastType = 'EXPECTED_INCOME' | 'EXPECTED_EXPENSE';
export type ForecastStatus = 'PENDING' | 'RECEIVED' | 'PAID';

export interface Transaction {
  id: string;
  type: TransactionType;
  value: number;
  description: string;
  date: string; // ISO String YYYY-MM-DD
  category: string;
  relatedCardId?: string; // If present, it belongs to a credit card bill
  billingMonth?: string; // Formato YYYY-MM
}

export interface FixedBill {
  id: string;
  name: string;
  baseValue: number;
  dueDay: number;
  category: string;
  isRecurring: boolean;
  startMonth: string; // Formato YYYY-MM
  endedAt?: string;   // Formato YYYY-MM
  paidMonths: string[]; // Chaves no formato YYYY-MM
  skippedMonths: string[]; // Chaves no formato YYYY-MM para exclusão pontual
  endMonth?: string | null;
  /** Ajustes de um mês só ("YYYY-MM" → valores daquele mês), feitos em "alterar somente este mês" */
  overrides?: Record<string, Partial<Pick<FixedBill, 'name' | 'baseValue' | 'dueDay' | 'category'>>>;
  /** BILL (conta fixa, padrão) ou SUBSCRIPTION (assinatura: Netflix, Spotify...) */
  kind?: 'BILL' | 'SUBSCRIPTION';
  /** Assinatura: paga no Pix (vira conta a pagar) ou no cartão (vira compra na fatura, sozinha) */
  paymentMethod?: 'PIX' | 'CARD';
  cardId?: string | null;
  frequency?: 'MONTHLY' | 'YEARLY';
}

export interface CreditCard {
  id: string;
  name: string;
  limit: number;
  dueDay: number;
  bestPurchaseDay: number;
  color: string;
  brand: 'visa' | 'mastercard' | 'other';
  paidInvoices: string[]; // Array of "YYYY-MM" strings indicating paid invoices
}

export interface Forecast {
  id: string;
  type: ForecastType;
  value: number;
  expectedDate: string;
  description: string;
  // Adicionado campo category para suportar categorização de previsões financeiras
  category: string;
  isRecurring: boolean;
  status: ForecastStatus;
  startMonth: string; // Formato YYYY-MM
  endedAt?: string;   // Formato YYYY-MM
  skippedMonths: string[]; // Chaves no formato YYYY-MM
}

export interface BudgetLimit {
  id: string;
  category: string;
  monthlyLimit: number;
  spent: number; // Calculated on the fly usually, but storing for mock simplicity
}

export type EventSource = 'INTERNAL' | 'GOOGLE' | 'OUTLOOK';

export interface CalendarCategory {
  id: string;
  name: string;
  color: string; // hex
}

export interface CalendarEvent {
  id: string;
  title: string;
  dateTime: string; // ISO String
  description?: string;
  location?: string;
  source: EventSource;
  color?: string; // Hex color (e.g. '#3b82f6')
  type?: 'EVENT' | 'TASK' | 'REMINDER';
  status?: string;
  completed?: boolean;
  categoryId?: string;
  recurringDays?: number[];
  recurringExceptions?: string[]; // 'YYYY-MM-DD' dates to skip
  recurringEndDate?: string; // 'YYYY-MM-DD' last inclusive occurrence
  googleEventId?: string;
  reminderMinutes?: number;
}

export interface CalendarConnection {
  id: string;
  accountName: string;
  connectionStatus: 'CONNECTED' | 'DISCONNECTED';
  source: 'GOOGLE' | 'OUTLOOK';
  lastSyncDate: string;
}

export enum AppTab {
  CHAT = 'CHAT',
  FINANCE = 'FINANCE',
  AGENDA = 'AGENDA',
  PROFILE = 'PROFILE'
}

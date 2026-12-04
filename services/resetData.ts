// "Zerar dados": monta o plano do que apagar e do que desmarcar, sem tocar no banco (dá para testar).
// O store executa o plano em lotes.
import type { CalendarEvent, CreditCard, FixedBill, Forecast, Transaction } from '../types';
import type { Goal } from './goals';

export type ResetScope =
  | { mode: 'ALL'; transactions: boolean; bills: boolean; forecasts: boolean; goals: boolean; cards: boolean; events: boolean }
  | { mode: 'PERIOD'; from: string; to: string }; // YYYY-MM, inclusivo

export interface ResetData {
  transactions: Transaction[]; fixedBills: FixedBill[]; forecasts: Forecast[]; goals: Goal[];
  creditCards: CreditCard[]; events: CalendarEvent[];
}

export interface ResetPlan {
  delete: { col: string; id: string }[];
  /** campos a regravar em documentos que ficam (desmarcar "pago" de meses apagados etc.) */
  update: { col: string; id: string; data: Record<string, any> }[];
  counts: { transactions: number; bills: number; forecasts: number; goals: number; cards: number; events: number };
}

/** Mês em que o lançamento aparece: fatura do cartão para compras no cartão, data para o resto. */
export const txMonth = (t: Transaction) => String(((t as any).relatedCardId && (t as any).billingMonth) || t.date || '').slice(0, 7);
const inRange = (k: string, from: string, to: string) => k >= from && k <= to;

export function buildResetPlan(d: ResetData, s: ResetScope): ResetPlan {
  const plan: ResetPlan = { delete: [], update: [], counts: { transactions: 0, bills: 0, forecasts: 0, goals: 0, cards: 0, events: 0 } };
  const del = (col: string, items: { id: string }[], key: keyof ResetPlan['counts']) => {
    items.forEach((x) => plan.delete.push({ col, id: x.id }));
    plan.counts[key] += items.length;
  };

  if (s.mode === 'ALL') {
    if (s.transactions) del('transactions', d.transactions, 'transactions');
    if (s.bills) del('fixedBills', d.fixedBills, 'bills');
    if (s.forecasts) del('forecasts', d.forecasts, 'forecasts');
    if (s.goals) del('goals', d.goals, 'goals');
    if (s.cards) del('creditCards', d.creditCards, 'cards');
    if (s.events) del('events', d.events, 'events');
    // lançamentos apagados, cadastros mantidos: nada fica marcado como pago sem o pagamento
    if (s.transactions) {
      if (!s.bills) d.fixedBills.filter((b) => (b.paidMonths || []).length).forEach((b) => plan.update.push({ col: 'fixedBills', id: b.id, data: { paidMonths: [] } }));
      if (!s.cards) d.creditCards.filter((c) => (c.paidInvoices || []).length).forEach((c) => plan.update.push({ col: 'creditCards', id: c.id, data: { paidInvoices: [] } }));
    }
    return plan;
  }

  const { from, to } = s;
  const gone = d.transactions.filter((t) => inRange(txMonth(t), from, to));
  del('transactions', gone, 'transactions');

  for (const b of d.fixedBills) {
    const patch: Record<string, any> = {};
    const paid = (b.paidMonths || []).filter((m) => !inRange(m, from, to));
    if (paid.length !== (b.paidMonths || []).length) patch.paidMonths = paid;
    // assinatura no cartão: a cobrança apagada não deve ser recriada sozinha
    const charged = gone.filter((t: any) => t.subscriptionId === b.id && t.subscriptionMonth).map((t: any) => t.subscriptionMonth as string);
    if (charged.length) patch.skippedMonths = [...new Set([...(b.skippedMonths || []), ...charged])];
    if (Object.keys(patch).length) plan.update.push({ col: 'fixedBills', id: b.id, data: patch });
  }
  for (const c of d.creditCards) {
    const paid = (c.paidInvoices || []).filter((m) => !inRange(m, from, to));
    if (paid.length !== (c.paidInvoices || []).length) plan.update.push({ col: 'creditCards', id: c.id, data: { paidInvoices: paid } });
  }
  // previsão confirmada vira lançamento e marca o mês; se o lançamento sumiu, a previsão volta a ficar pendente
  for (const f of d.forecasts) {
    const confirmed = (f.skippedMonths || []).filter((m) => inRange(m, from, to) && gone.some((t) => t.description === f.description && txMonth(t) === m));
    if (confirmed.length) plan.update.push({ col: 'forecasts', id: f.id, data: { skippedMonths: f.skippedMonths.filter((m) => !confirmed.includes(m)) } });
  }
  return plan;
}

export const totalItems = (p: ResetPlan) => p.delete.length;

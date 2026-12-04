// GERADO por scripts/sync-shared.cjs a partir de services/subscriptions.ts. Não edite aqui.
// @ts-nocheck
// Assinaturas (Netflix, Spotify, academia...): regras puras, sem Firebase, para poder testar.
//
// Uma assinatura é guardada junto das contas fixas (coleção fixedBills) com kind = "SUBSCRIPTION".
// - Pix: funciona como conta fixa (marca como paga no mês e vira um lançamento).
// - Cartão: NÃO entra em contas a pagar. Na data de cobrança de cada mês, vira UM lançamento no cartão,
//   na fatura certa (pelo melhor dia de compra do cartão). Id fixo por mês: nunca cobra duas vezes.
import type { CreditCard, FixedBill, Transaction } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addMonths = (key: string, n: number) => { const [y, m] = key.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return monthKeyOf(d); };
const monthsBetween = (a: string, b: string) => { const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };

export const isSubscription = (b: FixedBill) => b.kind === 'SUBSCRIPTION';
export const isCardSubscription = (b: FixedBill) => isSubscription(b) && b.paymentMethod === 'CARD' && !!b.cardId;

/** A assinatura está ativa neste mês (começou, não foi encerrada, não foi pulada)? */
export function activeIn(b: FixedBill, key: string) {
  if (key < b.startMonth) return false;
  if (b.endedAt && key > b.endedAt) return false;
  return true;
}

/** Ela cobra neste mês? Mensal: todo mês ativo. Anual: só no mês de aniversário. */
export function chargesIn(b: FixedBill, key: string) {
  if (!activeIn(b, key) || (b.skippedMonths || []).includes(key)) return false;
  if (b.frequency === 'YEARLY') return monthsBetween(b.startMonth, key) % 12 === 0;
  return true;
}

/** Dia da cobrança no mês, ajustado para meses curtos (dia 31 em fevereiro → dia 28/29). */
export function chargeDate(b: FixedBill, key: string) {
  const [y, m] = key.split('-').map(Number);
  const o = b.overrides?.[key];
  const day = Math.min(Math.max(1, Number(o?.dueDay ?? b.dueDay) || 1), new Date(y, m, 0).getDate());
  return `${key}-${pad(day)}`;
}

/** Fatura em que a compra cai: a partir do melhor dia de compra, vai para a fatura do mês seguinte. */
export function billingMonthFor(dateStr: string, card: CreditCard) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(y, m - 1, 1);
  if (d >= card.bestPurchaseDay) base.setMonth(base.getMonth() + 1);
  return monthKeyOf(base);
}

export const chargeId = (billId: string, key: string) => `sub_${billId}_${key}`;

/** Próxima cobrança a partir de hoje (inclui hoje se ainda não foi lançada). */
export function nextCharge(b: FixedBill, today: Date) {
  let key = monthKeyOf(today) < b.startMonth ? b.startMonth : monthKeyOf(today);
  for (let i = 0; i < 25; i++, key = addMonths(key, 1)) {
    if (!chargesIn(b, key)) continue;
    const date = chargeDate(b, key);
    if (date >= ymd(today)) return { key, date };
  }
  return null;
}

export type PendingCharge = { id: string; key: string; data: Omit<Transaction, 'id'> & Record<string, any> };

/**
 * Cobranças de cartão que já deveriam estar na fatura e ainda não existem.
 * Olha no máximo 12 meses para trás (assinatura cadastrada com início antigo não gera histórico infinito).
 */
export function dueCardCharges(bills: FixedBill[], cards: CreditCard[], transactions: Transaction[], today: Date): PendingCharge[] {
  const existing = new Set(transactions.map((t) => t.id));
  const todayStr = ymd(today);
  const out: PendingCharge[] = [];
  for (const b of bills) {
    if (!isCardSubscription(b)) continue;
    const card = cards.find((c) => c.id === b.cardId);
    if (!card) continue;
    let key = b.startMonth;
    const floor = addMonths(monthKeyOf(today), -12);
    if (key < floor) key = floor;
    for (; key <= monthKeyOf(today); key = addMonths(key, 1)) {
      if (!chargesIn(b, key)) continue;
      const date = chargeDate(b, key);
      if (date > todayStr) continue;
      const id = chargeId(b.id, key);
      if (existing.has(id)) continue;
      const o = b.overrides?.[key] || {};
      out.push({
        id, key,
        data: {
          type: 'EXPENSE',
          value: Number(o.baseValue ?? b.baseValue) || 0,
          description: String(o.name ?? b.name).trim(),
          category: String(o.category ?? b.category),
          date,
          relatedCardId: card.id,
          billingMonth: billingMonthFor(date, card),
          paymentMethod: 'CREDIT_CARD',
          subscriptionId: b.id,
          subscriptionMonth: key,
        } as any,
      });
    }
  }
  return out;
}

/** Valor por mês para o total do painel (anual dividido por 12). */
export const monthlyEquivalent = (b: FixedBill) => (b.frequency === 'YEARLY' ? (Number(b.baseValue) || 0) / 12 : Number(b.baseValue) || 0);

/**
 * Cobranças de assinatura que ainda vão cair na fatura `invoiceKey` (YYYY-MM) e não foram lançadas.
 * Serve para a previsão de saídas: a fatura "real" só tem o que já foi cobrado.
 * A compra entra na fatura do mês dela (antes do melhor dia) ou na do mês seguinte (a partir dele).
 */
export function upcomingCardCharges(bills: FixedBill[], cards: CreditCard[], transactions: Transaction[], invoiceKey: string): { bill: FixedBill; cardId: string; date: string; value: number }[] {
  const existing = new Set(transactions.map((t) => t.id));
  const out: { bill: FixedBill; cardId: string; date: string; value: number }[] = [];
  for (const b of bills) {
    if (!isCardSubscription(b)) continue;
    const card = cards.find((c) => c.id === b.cardId);
    if (!card) continue;
    for (const key of [addMonths(invoiceKey, -1), invoiceKey]) {
      if (!chargesIn(b, key)) continue;
      const date = chargeDate(b, key);
      if (billingMonthFor(date, card) !== invoiceKey || existing.has(chargeId(b.id, key))) continue;
      out.push({ bill: b, cardId: card.id, date, value: Number(b.overrides?.[key]?.baseValue ?? b.baseValue) || 0 });
    }
  }
  return out;
}

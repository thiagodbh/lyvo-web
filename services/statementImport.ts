// Importação de fatura/extrato: regras puras (sem Firebase), para poder testar.
//
// Anti-duplicidade, nesta ordem, sempre 1 para 1 (dois cafés de R$ 8 no mesmo dia continuam sendo dois):
// 1. Mesma "impressão digital" de um lançamento importado antes (mesma descrição, data, valor e parcela)
//    → já importado, não entra. É o caso de mandar a mesma fatura de novo uma semana depois.
// 2. Mesmo valor em até 3 dias (ou, em parcela, mesma parcela na mesma fatura) de um lançamento do mesmo
//    cartão/conta → "parece já lançado": fica desmarcado, a pessoa decide. É o caso de ter lançado à mão pelo chat.
import type { Transaction } from '../types';

export type ImportKind = 'PURCHASE' | 'INSTALLMENT' | 'FEE' | 'REFUND' | 'PAYMENT' | 'TRANSFER' | 'INCOME' | 'OTHER';
export interface ParsedItem {
  date: string; description: string; amount: number; direction: 'DEBIT' | 'CREDIT'; kind: ImportKind | string;
  installmentNumber: number; installmentTotal: number; category: string;
}
export interface ParsedStatement {
  docType: 'CARD_INVOICE' | 'BANK_STATEMENT' | 'OTHER'; issuer: string; cardLast4: string;
  dueDate: string; closingDate: string; total: number; items: ParsedItem[];
}
/** Para onde vai: um cartão (fatura) ou a conta (extrato). */
export type Target = { type: 'CARD'; cardId: string; invoiceMonth: string } | { type: 'ACCOUNT' };

export type RowStatus = 'NEW' | 'IMPORTED' | 'LIKELY_DUP' | 'SKIP';
export interface Row {
  key: string;
  item: ParsedItem;
  fp: string;
  status: RowStatus;
  /** por que não entra ou por que está desmarcado */
  note?: string;
  match?: Transaction;
  selected: boolean;
  category: string;
  /** valor com sinal como vai para o app: despesa positiva, estorno negativo */
  value: number;
  type: 'INCOME' | 'EXPENSE';
}

const norm = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
/** Descrição sem números, pontuação e sufixo de parcela: "IFD*RESTAURANTE 03/10" e "IFOOD *RESTAURANTE" ficam parecidas. */
export const descKey = (s: string) => norm(s).replace(/\(?\d+\s*\/\s*\d+\)?/g, ' ').replace(/[^A-Z]/g, '');
const cents = (n: number) => Math.round(Math.abs(Number(n) || 0) * 100);
const dayNum = (d: string) => { const [y, m, dd] = String(d).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, dd) / 864e5; };

export function fingerprint(i: ParsedItem, target: Target) {
  const where = target.type === 'CARD' ? `C:${target.cardId}` : 'A';
  return [where, i.direction, i.date, cents(i.amount), descKey(i.description).slice(0, 24), i.installmentNumber || 0, i.installmentTotal || 0].join('|');
}

/** Lançamentos do mesmo cartão/conta, que podem ser o mesmo da fatura. */
function pool(existing: Transaction[], target: Target) {
  return existing.filter((t: any) => {
    if (/\(Ref: PGTO_/.test(t.description || '') || /^Resíduo Fatura Anterior/.test(t.description || '')) return false;
    return target.type === 'CARD' ? t.relatedCardId === target.cardId : !t.relatedCardId;
  });
}

const installmentTag = (i: ParsedItem) => (i.installmentTotal > 1 ? ` (${i.installmentNumber}/${i.installmentTotal})` : '');

export function buildRows(parsed: ParsedStatement, existing: Transaction[], target: Target, pickCategory: (c: string, type: 'INCOME' | 'EXPENSE') => string): Row[] {
  const candidates = pool(existing, target);
  const byFp = new Map<string, Transaction[]>();
  candidates.forEach((t: any) => { if (t.importFp) byFp.set(t.importFp, [...(byFp.get(t.importFp) || []), t]); });
  const used = new Set<string>();
  const seenInDoc = new Map<string, number>();

  return parsed.items.map((item, idx) => {
    // mesmo lançamento repetido no próprio documento (ex.: 2 cafés) ganha sufixo para a impressão digital continuar única
    const base = fingerprint(item, target);
    const n = (seenInDoc.get(base) || 0) + 1;
    seenInDoc.set(base, n);
    const fp = n > 1 ? `${base}|#${n}` : base;

    const isCard = target.type === 'CARD';
    const refund = isCard && (item.kind === 'REFUND' || (item.direction === 'CREDIT' && item.kind !== 'PAYMENT'));
    const type: 'INCOME' | 'EXPENSE' = !isCard && item.direction === 'CREDIT' ? 'INCOME' : 'EXPENSE';
    const value = refund ? -Math.abs(item.amount) : Math.abs(item.amount);
    const row: Row = {
      key: `${idx}`, item, fp, status: 'NEW', selected: true, value, type,
      category: refund ? pickCategory(item.category, 'EXPENSE') : pickCategory(item.category, type),
    };

    // pagamento da fatura: o app tem fluxo próprio (marcar como paga); no extrato, as compras do cartão já contam
    if (item.kind === 'PAYMENT') {
      return { ...row, status: 'SKIP', selected: false, note: isCard ? 'Pagamento da fatura: marque a fatura como paga no app' : 'Pagamento de fatura de cartão: as compras do cartão já contam como gasto' };
    }

    const exact = (byFp.get(fp) || []).find((t) => !used.has(t.id));
    if (exact) { used.add(exact.id); return { ...row, status: 'IMPORTED', selected: false, match: exact, note: 'Já importado antes' }; }

    const sameType = (t: Transaction) => (t.type === 'INCOME') === (type === 'INCOME');
    const fuzzy = candidates.find((t: any) => {
      if (used.has(t.id) || !sameType(t) || cents(t.value) !== cents(value)) return false;
      if (isCard && item.installmentTotal > 1) {
        // parcela lançada pelo app: "(3/10)" na mesma fatura
        return t.billingMonth === (target as any).invoiceMonth && String(t.description).includes(`(${item.installmentNumber}/${item.installmentTotal})`);
      }
      return Math.abs(dayNum(t.date) - dayNum(item.date)) <= 3;
    });
    if (fuzzy) {
      used.add(fuzzy.id);
      // já veio de uma importação anterior (descrição mudou um pouco de uma versão da fatura para outra): é o mesmo
      if ((fuzzy as any).importFp) return { ...row, status: 'IMPORTED', selected: false, match: fuzzy, note: 'Já importado antes' };
      return { ...row, status: 'LIKELY_DUP', selected: false, match: fuzzy, note: 'Parece já lançado' };
    }

    return row;
  });
}

/** Documento do Firestore para cada linha marcada. */
export function toTransactions(rows: Row[], target: Target, importId: string) {
  return rows.filter((r) => r.selected).map((r) => {
    const i = r.item;
    const desc = (r.value < 0 ? 'Estorno: ' : '') + i.description + (i.installmentTotal > 1 && !/\d+\s*\/\s*\d+/.test(i.description) ? installmentTag(i) : '');
    return {
      type: r.type, value: r.value, description: desc, category: r.category, date: i.date,
      ...(target.type === 'CARD' ? { relatedCardId: target.cardId, billingMonth: target.invoiceMonth, paymentMethod: 'CREDIT_CARD' } : {}),
      importFp: r.fp, importId, source: 'IMPORT',
    };
  });
}

/** Mês da fatura: o do vencimento; sem vencimento, o mês seguinte ao da compra mais recente. */
export function guessInvoiceMonth(parsed: ParsedStatement) {
  if (parsed.dueDate) return parsed.dueDate.slice(0, 7);
  const last = parsed.items.map((i) => i.date).sort().pop();
  if (!last) { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
  const [y, m] = last.split('-').map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Soma do que a fatura cobra (compras + encargos − estornos), para conferir com o total impresso. */
export function invoiceSum(items: ParsedItem[]) {
  return Math.round(items.reduce((s, i) => (i.kind === 'PAYMENT' ? s : s + (i.direction === 'CREDIT' ? -i.amount : i.amount)), 0) * 100) / 100;
}

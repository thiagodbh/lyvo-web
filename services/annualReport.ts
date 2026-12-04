// Relatório anual (DRE pessoal) e apoio ao Imposto de Renda — regras puras, sem Firebase, para poder testar.
//
// Duas formas de olhar o mesmo dinheiro:
// - COMPETENCIA: cada compra no mês em que pesa no bolso. Cartão entra no mês da fatura, na categoria da compra.
//   Pagamento de fatura NÃO é despesa aqui (as compras já foram contadas) — senão contaria duas vezes.
// - CAIXA: só o que entrou e saiu da conta. Compras no cartão não aparecem; o pagamento da fatura aparece.
// "Resíduo de fatura anterior" é saldo rolado de uma fatura para a outra, nunca é gasto novo.
import type { CreditCard, Transaction } from '../types';

export type Basis = 'COMPETENCIA' | 'CAIXA';
export type IRKind =
  | 'SAUDE' | 'EDUCACAO' | 'PREVIDENCIA' | 'PENSAO'          // despesas dedutíveis
  | 'TRIB_PJ' | 'TRIB_PF' | 'ISENTO' | 'EXCLUSIVO'           // rendimentos
  | 'NONE';

/** Classificação de IR guardada no lançamento (campo `ir`). Sem ele, vale a sugestão automática. */
export interface IRInfo {
  kind: IRKind;
  doc?: string;      // CPF/CNPJ do prestador (despesa) ou da fonte pagadora (rendimento)
  provider?: string; // nome do prestador / fonte pagadora
  who?: string;      // beneficiário: "Titular" ou nome do dependente
}

export const DEDUCTIBLE: IRKind[] = ['SAUDE', 'EDUCACAO', 'PREVIDENCIA', 'PENSAO'];
export const INCOME_KINDS: IRKind[] = ['TRIB_PJ', 'TRIB_PF', 'ISENTO', 'EXCLUSIVO', 'NONE'];
export const EXPENSE_KINDS: IRKind[] = ['SAUDE', 'EDUCACAO', 'PREVIDENCIA', 'PENSAO', 'NONE'];

export function irLabel(kind: IRKind, type: 'INCOME' | 'EXPENSE'): string {
  switch (kind) {
    case 'SAUDE': return 'Saúde';
    case 'EDUCACAO': return 'Educação';
    case 'PREVIDENCIA': return 'Previdência privada (PGBL)';
    case 'PENSAO': return 'Pensão alimentícia (judicial)';
    case 'TRIB_PJ': return 'Tributável — de empresa (PJ)';
    case 'TRIB_PF': return 'Tributável — de pessoa física/exterior (carnê-leão)';
    case 'ISENTO': return 'Isento / não tributável';
    case 'EXCLUSIVO': return 'Tributação exclusiva (13º, aplicações)';
    default: return type === 'INCOME' ? 'Não classificado' : 'Não dedutível';
  }
}

/** Limite anual de dedução com educação por pessoa (vigente na declaração 2026). */
export const EDUCATION_LIMIT = 3561.5;
/** PGBL deduz até 12% dos rendimentos tributáveis. */
export const PGBL_RATE = 0.12;

// ─── utilidades ──────────────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
export const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const norm = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// estorno no cartão é despesa negativa: reduz o gasto da categoria
const val = (t: Transaction) => { const n = Number(t.value); return isFinite(n) ? (t.type === 'INCOME' ? Math.abs(n) : n) : 0; };
const ymOf = (date: string) => String(date || '').slice(0, 7);

export const isInvoicePayment = (t: Transaction) => /\(Ref: PGTO_/.test(t.description || '');
export const isResidual = (t: Transaction) => /^Resíduo Fatura Anterior/.test(t.description || '');
const cardOf = (t: Transaction) => (t as any).relatedCardId as string | undefined;

/** Mês (YYYY-MM) em que o lançamento entra no relatório, ou null se não entra nesta base. */
export function reportMonth(t: Transaction, basis: Basis): string | null {
  if (isResidual(t)) return null;
  if (cardOf(t)) return basis === 'CAIXA' ? null : ((t as any).billingMonth || ymOf(t.date));
  if (basis === 'COMPETENCIA' && isInvoicePayment(t)) return null;
  return ymOf(t.date);
}

// ─── IR: sugestão automática ─────────────────────────────────────────────────
export function suggestIR(t: Transaction): IRKind {
  const s = norm(`${t.category} ${t.description}`);
  if (t.type === 'INCOME') {
    if (/\b13\b|decimo terceiro|rendimento de aplica|cdb|lci|lca|tesouro/.test(s)) return 'EXCLUSIVO';
    if (/salario|pro.?labore|ferias|holerite|folha/.test(s)) return 'TRIB_PJ';
    return 'NONE';
  }
  if (isInvoicePayment(t) || isResidual(t)) return 'NONE';
  if (/farmac|drogaria|remedio|medicamento|estetic|academia|vgbl/.test(s)) return 'NONE';
  if (/plano de saude|unimed|amil|hapvida|notredame|sulamerica|bradesco saude|odonto|dentist|medic|consulta|psicolog|psiquiatr|terapia|fisioterap|fonoaudio|hospital|exame|laborat|clinica|\bsaude\b/.test(s)) return 'SAUDE';
  if (/escola|colegio|faculdade|universidade|pos.?gradua|mba\b|creche|mensalidade escolar|\beducacao\b/.test(s)) return 'EDUCACAO';
  if (/pgbl|previdencia/.test(s)) return 'PREVIDENCIA';
  if (/pensao alimenticia/.test(s)) return 'PENSAO';
  return 'NONE';
}

/** Classificação efetiva: a que o usuário salvou ou, sem ela, a sugestão. */
export function irOf(t: Transaction): IRInfo & { suggested: boolean } {
  const saved = (t as any).ir as IRInfo | undefined;
  if (saved && saved.kind) return { ...saved, suggested: false };
  return { kind: suggestIR(t), suggested: true };
}

// ─── CPF / CNPJ ──────────────────────────────────────────────────────────────
export const onlyDigits = (s: string) => String(s || '').replace(/\D/g, '');

export function isValidCPF(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function isValidCNPJ(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

export const isValidDoc = (v: string) => isValidCPF(v) || isValidCNPJ(v);

export function formatDoc(v: string) {
  const d = onlyDigits(v).slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

// ─── lançamentos do relatório ────────────────────────────────────────────────
export interface ReportFilters {
  year: number;
  from: number; // 0..11
  to: number;   // 0..11
  basis: Basis;
  source: string;        // 'ALL' | 'ACCOUNT' | id do cartão
  categories: string[];  // vazio = todas
  type: 'ALL' | 'INCOME' | 'EXPENSE';
  search: string;
}

export interface Entry {
  t: Transaction;
  month: number;   // 0..11 dentro do ano do relatório
  type: 'INCOME' | 'EXPENSE';
  value: number;
  category: string;
  source: string;  // "Conta" ou nome do cartão
  ir: IRInfo & { suggested: boolean };
}

export const catOf = (t: Transaction) => (String(t.category || '').trim() || 'Outros');

export function entriesFor(transactions: Transaction[], cards: CreditCard[], f: ReportFilters): Entry[] {
  const q = norm(f.search).trim();
  const out: Entry[] = [];
  for (const t of transactions) {
    const ym = reportMonth(t, f.basis);
    if (!ym || Number(ym.slice(0, 4)) !== f.year) continue;
    const month = Number(ym.slice(5, 7)) - 1;
    if (month < f.from || month > f.to) continue;
    const card = cardOf(t);
    if (f.source === 'ACCOUNT' && card) continue;
    if (f.source !== 'ALL' && f.source !== 'ACCOUNT' && card !== f.source) continue;
    if (f.type !== 'ALL' && t.type !== f.type) continue;
    const category = catOf(t);
    if (f.categories.length && !f.categories.includes(category)) continue;
    if (q && !norm(`${t.description} ${category}`).includes(q)) continue;
    out.push({
      t, month, type: t.type === 'INCOME' ? 'INCOME' : 'EXPENSE', value: val(t), category,
      source: card ? (cards.find((c) => c.id === card)?.name || 'Cartão') : 'Conta',
      ir: irOf(t),
    });
  }
  return out.sort((a, b) => (a.t.date < b.t.date ? 1 : a.t.date > b.t.date ? -1 : 0));
}

// ─── DRE ─────────────────────────────────────────────────────────────────────
export interface DRERow { category: string; months: number[]; total: number }
export interface DRE {
  income: DRERow[];
  expense: DRERow[];
  totalIncome: number[];  // por mês (12)
  totalExpense: number[];
  result: number[];
  accumulated: number[];
  sum: { income: number; expense: number; result: number };
}

const zeros = () => Array(12).fill(0) as number[];
const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildDRE(entries: Entry[], from = 0, to = 11): DRE {
  const group = (type: 'INCOME' | 'EXPENSE') => {
    const map = new Map<string, number[]>();
    for (const e of entries) {
      if (e.type !== type) continue;
      const m = map.get(e.category) || zeros();
      m[e.month] += e.value;
      map.set(e.category, m);
    }
    return [...map.entries()]
      .map(([category, months]) => ({ category, months: months.map(round2), total: round2(months.reduce((s, v) => s + v, 0)) }))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  };
  const income = group('INCOME'), expense = group('EXPENSE');
  const col = (rows: DRERow[]) => zeros().map((_, i) => round2(rows.reduce((s, r) => s + r.months[i], 0)));
  const totalIncome = col(income), totalExpense = col(expense);
  const result = totalIncome.map((v, i) => round2(v - totalExpense[i]));
  let acc = 0;
  const accumulated = result.map((v, i) => (i < from || i > to ? 0 : round2((acc += v))));
  const sumOf = (a: number[]) => round2(a.reduce((s, v) => s + v, 0));
  return { income, expense, totalIncome, totalExpense, result, accumulated, sum: { income: sumOf(totalIncome), expense: sumOf(totalExpense), result: sumOf(result) } };
}

// ─── Imposto de Renda ────────────────────────────────────────────────────────
// O IR é por ano-calendário e pela data do pagamento: usa a data do lançamento (compra no cartão = data da compra),
// independente da base e dos filtros da DRE.
export interface IRGroup { key: string; doc: string; provider: string; who: string; total: number; entries: Entry[] }
export interface IRSummary {
  year: number;
  income: { kind: IRKind; total: number; months: number[]; entries: Entry[] }[];
  taxable: number;
  deductions: { kind: IRKind; total: number; groups: IRGroup[] }[];
  education: { who: string; total: number; deductible: number }[];
  pgblCap: number;
  missingDoc: Entry[];  // dedutíveis sem CPF/CNPJ válido
  suggested: Entry[];   // classificados automaticamente, ainda não confirmados
}

export function irEntries(transactions: Transaction[], cards: CreditCard[], year: number): Entry[] {
  const out: Entry[] = [];
  for (const t of transactions) {
    if (isResidual(t) || isInvoicePayment(t)) continue;
    if (Number(String(t.date).slice(0, 4)) !== year) continue;
    const card = cardOf(t);
    out.push({
      t, month: Number(String(t.date).slice(5, 7)) - 1, type: t.type === 'INCOME' ? 'INCOME' : 'EXPENSE', value: val(t),
      category: catOf(t), source: card ? (cards.find((c) => c.id === card)?.name || 'Cartão') : 'Conta', ir: irOf(t),
    });
  }
  return out.sort((a, b) => (a.t.date < b.t.date ? -1 : 1));
}

export function buildIR(entries: Entry[], year: number): IRSummary {
  const income = INCOME_KINDS.map((kind) => {
    const es = entries.filter((e) => e.type === 'INCOME' && e.ir.kind === kind);
    const months = zeros();
    es.forEach((e) => (months[e.month] += e.value));
    return { kind, total: round2(es.reduce((s, e) => s + e.value, 0)), months: months.map(round2), entries: es };
  }).filter((g) => g.total > 0);
  const taxable = round2(income.filter((g) => g.kind === 'TRIB_PJ' || g.kind === 'TRIB_PF').reduce((s, g) => s + g.total, 0));

  const ded = entries.filter((e) => e.type === 'EXPENSE' && DEDUCTIBLE.includes(e.ir.kind));
  const deductions = DEDUCTIBLE.map((kind) => {
    const map = new Map<string, IRGroup>();
    for (const e of ded.filter((x) => x.ir.kind === kind)) {
      const doc = onlyDigits(e.ir.doc || '');
      const who = (e.ir.who || 'Titular').trim() || 'Titular';
      // a declaração soma por prestador e por beneficiário; sem documento, agrupa pela descrição
      const key = `${doc || 'sem:' + norm(e.ir.provider || e.t.description)}|${norm(who)}`;
      const g = map.get(key) || { key, doc, provider: e.ir.provider || e.t.description, who, total: 0, entries: [] };
      g.total = round2(g.total + e.value);
      g.entries.push(e);
      map.set(key, g);
    }
    const groups = [...map.values()].sort((a, b) => b.total - a.total);
    return { kind, total: round2(groups.reduce((s, g) => s + g.total, 0)), groups };
  }).filter((d) => d.total > 0);

  const eduBy = new Map<string, number>();
  ded.filter((e) => e.ir.kind === 'EDUCACAO').forEach((e) => { const w = (e.ir.who || 'Titular').trim() || 'Titular'; eduBy.set(w, (eduBy.get(w) || 0) + e.value); });
  const education = [...eduBy.entries()].map(([who, total]) => ({ who, total: round2(total), deductible: round2(Math.min(total, EDUCATION_LIMIT)) }));

  return {
    year, income, taxable, deductions, education,
    pgblCap: round2(taxable * PGBL_RATE),
    missingDoc: ded.filter((e) => e.ir.kind !== 'PREVIDENCIA' && !isValidDoc(e.ir.doc || '')),
    suggested: entries.filter((e) => e.ir.suggested && e.ir.kind !== 'NONE'),
  };
}

export const monthKey = (year: number, m: number) => `${year}-${pad(m + 1)}`;

// GERADO por scripts/sync-shared.cjs a partir de services/goals.ts. Não edite aqui.
// @ts-nocheck
// Metas (caixinhas): regras puras, sem Firebase, para poder testar.
// A meta é dinheiro separado para um objetivo. Guardar/retirar fica no histórico da própria meta;
// não vira despesa nem receita (o dinheiro continua sendo da pessoa, só mudou de "gaveta").

export interface GoalEntry { at: string; amount: number; note?: string } // amount > 0 guardou, < 0 retirou
export interface Goal {
  id: string;
  name: string;
  emoji: string;
  target: number;
  saved: number;
  deadline?: string | null; // YYYY-MM
  entries: GoalEntry[];
  createdAt?: string;
  completedAt?: string | null;
}

export const GOAL_SUGGESTIONS: { name: string; emoji: string }[] = [
  { name: 'Reserva de emergência', emoji: '🛟' },
  { name: 'Viagem', emoji: '✈️' },
  { name: 'Carro', emoji: '🚗' },
  { name: 'Casa própria', emoji: '🏠' },
  { name: 'Estudos', emoji: '🎓' },
  { name: 'Casamento', emoji: '💍' },
];

const EMOJI_RULES: [RegExp, string][] = [
  [/emerg|reserva|imprevist/, '🛟'], [/viag|ferias|praia|europa|disney/, '✈️'], [/carro|moto|veicul/, '🚗'],
  [/casa|apto|apartamento|imovel|reforma|mudanca/, '🏠'], [/estud|curso|faculdade|pos|mba|intercambio/, '🎓'],
  [/casamento|noiv|alianca/, '💍'], [/bebe|filho|maternidade/, '🍼'], [/celular|iphone|notebook|computador|pc/, '📱'],
  [/pet|cachorro|gato/, '🐾'], [/aposent|futuro|invest/, '🌱'], [/presente|natal|aniversario/, '🎁'], [/saude|cirurgia|dente/, '🩺'],
];
const norm = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const emojiFor = (name: string) => EMOJI_RULES.find(([r]) => r.test(norm(name)))?.[1] || '🎯';

const ymNow = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const monthsBetween = (from: string, to: string) => {
  const [ay, am] = from.split('-').map(Number); const [by, bm] = to.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
};

export const progress = (g: Goal) => (g.target > 0 ? Math.min(1, Math.max(0, g.saved / g.target)) : 0);
export const remaining = (g: Goal) => Math.max(0, Math.round((g.target - g.saved) * 100) / 100);

/** Meses que faltam até o prazo, contando o mês atual (prazo dez, hoje dez → 1). */
export function monthsLeft(g: Goal, today = new Date()) {
  if (!g.deadline) return null;
  return Math.max(0, monthsBetween(ymNow(today), g.deadline) + 1);
}

/** Quanto guardar por mês para chegar no prazo. */
export function monthlyNeeded(g: Goal, today = new Date()) {
  const m = monthsLeft(g, today);
  if (m === null || remaining(g) <= 0) return 0;
  return m > 0 ? Math.ceil(remaining(g) / m) : remaining(g);
}

/** Guardado neste mês (líquido). */
export function savedThisMonth(g: Goal, today = new Date()) {
  const k = ymNow(today);
  return (g.entries || []).filter((e) => String(e.at).slice(0, 7) === k).reduce((s, e) => s + e.amount, 0);
}

export type GoalStatus = 'DONE' | 'LATE' | 'BEHIND' | 'ON_TRACK' | 'NO_DEADLINE';
/** No ritmo = já guardou neste mês o que precisava para o mês. */
export function status(g: Goal, today = new Date()): GoalStatus {
  if (g.saved >= g.target && g.target > 0) return 'DONE';
  if (!g.deadline) return 'NO_DEADLINE';
  const m = monthsLeft(g, today)!;
  if (m <= 0) return 'LATE';
  // valor do mês calculado como se o mês ainda não tivesse começado
  const before = { ...g, saved: g.saved - savedThisMonth(g, today) };
  return savedThisMonth(g, today) >= monthlyNeeded(before, today) ? 'ON_TRACK' : 'BEHIND';
}

export const STATUS_LABEL: Record<GoalStatus, string> = {
  DONE: 'Meta batida', LATE: 'Prazo passou', BEHIND: 'Falta guardar este mês', ON_TRACK: 'No ritmo', NO_DEADLINE: 'Sem prazo',
};

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (k?: string | null) => (k ? `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}` : '');

/** Aplica um "guardar" (amount > 0) ou "retirar" (amount < 0). Não deixa o saldo da meta ficar negativo. */
export function applyEntry(g: Goal, amount: number, note = '', at = new Date().toISOString()): Goal {
  const value = Math.round(amount * 100) / 100;
  const real = value < 0 ? -Math.min(-value, g.saved) : value;
  if (!real) return g;
  const saved = Math.round((g.saved + real) * 100) / 100;
  const entries = [{ at, amount: real, ...(note ? { note } : {}) }, ...(g.entries || [])].slice(0, 200);
  const completedAt = saved >= g.target && g.target > 0 ? (g.completedAt || at) : null;
  return { ...g, saved, entries, completedAt };
}

/** Acha a meta pelo nome que a pessoa falou no chat ("viagem", "reserva"). */
export function findGoal(goals: Goal[], name: string): Goal | null {
  const q = norm(name);
  if (!q) return goals.length === 1 ? goals[0] : null;
  return goals.find((g) => norm(g.name) === q)
    || goals.find((g) => norm(g.name).includes(q) || q.includes(norm(g.name)))
    || goals.find((g) => norm(g.name).split(/\s+/).some((w) => w.length > 3 && q.includes(w)))
    || null;
}

/** As que aparecem na tela principal: em andamento, a mais perto do prazo primeiro. */
export function featured(goals: Goal[], n = 2) {
  return goals.filter((g) => !g.completedAt)
    .sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : (a.deadline || '9999') > (b.deadline || '9999') ? 1 : progress(b) - progress(a))
    .slice(0, n);
}

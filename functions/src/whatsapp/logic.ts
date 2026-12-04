// Regras do WhatsApp que não dependem de rede: contexto de datas, montagem dos lançamentos e textos de resposta.
// Testável isolado. Usa as mesmas regras do app (pasta shared).
import { INCOME_CATEGORIES, pickCategory } from "../shared/categories";

const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const dayLabel = (ymd: string, today: Date) => {
  if (ymd === iso(today)) return "hoje";
  const y = new Date(today); y.setDate(y.getDate() - 1);
  if (ymd === iso(y)) return "ontem";
  const [Y, M, D] = ymd.split("-").map(Number);
  return `${WD[new Date(Y, M - 1, D).getDay()]} ${pad(D)}/${pad(M)}`;
};

/** Mesmo texto de contexto que o app manda para a IA (datas prontas + nomes reais do usuário). */
export function buildContext(t: Date, u: { expense: string[]; used: string[]; cards: string[]; goals: string[] }) {
  const dow = (t.getDay() + 6) % 7;
  const mon = new Date(t.getFullYear(), t.getMonth(), t.getDate() - dow);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const lastMon = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7);
  const lastSun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 1);
  const m0 = new Date(t.getFullYear(), t.getMonth(), 1), m1 = new Date(t.getFullYear(), t.getMonth() + 1, 0);
  const p0 = new Date(t.getFullYear(), t.getMonth() - 1, 1), p1 = new Date(t.getFullYear(), t.getMonth(), 0);
  const add = (n: number) => iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n));
  const back = (n: number) => iso(new Date(t.getFullYear(), t.getMonth() - n, 1));
  const head = `Hoje é ${t.toLocaleDateString("pt-BR", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}. `;
  const dates = `[Datas] hoje=${iso(t)}; ontem=${add(-1)}; amanhã=${add(1)}; esta semana=${iso(mon)} a ${iso(sun)}; semana passada=${iso(lastMon)} a ${iso(lastSun)}; próximos 7 dias=${iso(t)} a ${add(7)}; este mês=${iso(m0)} a ${iso(m1)}; mês passado=${iso(p0)} a ${iso(p1)}; últimos 30 dias=${add(-30)} a ${iso(t)}; últimos 3 meses=${back(2)} a ${iso(t)}; últimos 6 meses=${back(5)} a ${iso(t)}; este ano=${t.getFullYear()}-01-01 a ${iso(t)}. Para "de X até hoje" use endDate=hoje. `;
  const user = `[Usuário] categorias de despesa: ${u.expense.join(", ") || "padrão"}; categorias de receita: ${INCOME_CATEGORIES.join(", ")}; outras categorias já usadas: ${u.used.join(", ") || "nenhuma"}; cartões: ${u.cards.join(", ") || "nenhum"}; metas: ${u.goals.join(", ") || "nenhuma"}. [Mensagem] `;
  return head + dates + user;
}

/** Data que a IA devolveu, validada; sem data (ou absurda), hoje. */
export function safeDate(s: any, today: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return iso(today);
  const y = Number(String(s).slice(0, 4));
  return y < today.getFullYear() - 1 || y > today.getFullYear() + 1 ? `${today.getFullYear()}${String(s).slice(4)}` : String(s);
}

export function findCard<T extends { name: string }>(cards: T[], name: string): T | null {
  const n = String(name || "").toLowerCase().trim();
  if (!n) return cards.length === 1 ? cards[0] : null;
  return cards.find((c) => c.name.toLowerCase().trim() === n) || cards.find((c) => c.name.toLowerCase().includes(n) || n.includes(c.name.toLowerCase().trim())) || null;
}

/** Mês da fatura (mesma regra do app): a partir do melhor dia de compra, vai para o mês seguinte. */
export function billingMonth(dateStr: string, bestPurchaseDay: number) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const b = new Date(y, m - 1, 1);
  if (d >= bestPurchaseDay) b.setMonth(b.getMonth() + 1);
  return `${b.getFullYear()}-${pad(b.getMonth() + 1)}`;
}

/** Lançamentos de uma compra no cartão, parcelada ou não (igual ao app). */
export function cardDocs(t: { value: number; description: string; category: string; date: string }, card: { id: string; bestPurchaseDay: number }, installments: number) {
  const n = Math.max(1, Math.min(48, Math.floor(installments || 1)));
  const [y, m, d] = t.date.split("-").map(Number);
  const per = Math.round((t.value / n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => {
    const dt = new Date(y, m - 1 + i, d, 12);
    const ds = iso(dt);
    return { type: "EXPENSE", value: per, description: n > 1 ? `${t.description} (${i + 1}/${n})` : t.description, category: t.category, date: ds, relatedCardId: card.id, billingMonth: billingMonth(ds, card.bestPurchaseDay) };
  });
}

export function categoryFor(suggested: string, type: "INCOME" | "EXPENSE", expenseCats: string[]) {
  return pickCategory(suggested, type === "INCOME" ? INCOME_CATEGORIES : expenseCats.length ? expenseCats : ["Outros"]);
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthName = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;

export const HELP = [
  "Oi! Eu sou o *Lyvo* 👋 Pode me mandar do jeito que você fala:",
  "",
  "• _gastei 50 no mercado_",
  "• _recebi 3000 de salário_",
  "• _comprei 600 no cartão nubank em 3x_",
  "• _dentista sexta às 14h_",
  "• _quanto gastei este mês?_",
  "• _guardei 200 na viagem_",
  "",
  "Também entendo *áudio* e *foto de comprovante*. 🎙️📷",
].join("\n");

export const isGreeting = (s: string) => /^\s*(oi+|ol[áa]|opa|e a[ií]|bom dia|boa tarde|boa noite|menu|ajuda|help|come[çc]ar)\s*[!.?]*\s*$/i.test(s);
export const LINK_RE = /vincular\s+lyvo[-\s]?(\d{6})/i;

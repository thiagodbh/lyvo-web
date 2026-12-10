// Jornada dos 14 primeiros dias: uma mensagem por etapa, escolhida conforme o uso de cada cliente.
// Sai como notificação no celular (quando o cliente permitiu) e como a primeira fala do chat ao abrir o app.
// Roda dentro do agendador de 5 em 5 min (a cada 30 min), só entre 9h e 21h de Brasília.
import * as admin from "firebase-admin";
import { hasAccess } from "./billing/engine";

const db = () => admin.firestore();
const DAY = 864e5;
const BRT = -3; // Brasília, sem horário de verão

export interface Seg {
  name: string; tx: number; lastTxAt: number | null; now: number;
  cards: number; bills: number; forecasts: number; limits: number; goals: number;
}
type Msg = { title: string; body: string } | null;
export interface Step { id: string; day: number; hour: number; label: string; pick: (s: Seg) => Msg }

const first = (n: string) => (n || "").trim().split(/\s+/)[0] || "";
const hi = (s: Seg) => (first(s.name) ? `, ${first(s.name)}` : "");
const lapsed = (s: Seg) => s.tx > 0 && !!s.lastTxAt && s.now - s.lastTxAt > 3 * DAY;
const setup = (s: Seg) => s.cards + s.bills + s.forecasts + s.limits;

export const STEPS: Step[] = [
  { id: "d0", day: 0, hour: -1, label: "2h após o cadastro (só quem não lançou)", pick: (s) => s.tx > 0 ? null : (
    { title: "Seu primeiro lançamento leva 5 segundos ⚡", body: "Abra o chat e escreva o último gasto que você fez. Ex.: \"almoço 32 no pix\"." }) },
  { id: "d1", day: 1, hour: 9, label: "Dia 1 · 9h", pick: (s) => s.tx === 0
    ? { title: `Bom dia${hi(s)}! ☀️`, body: "Comece pelo café: mande \"café 8 no pix\" no chat e veja o Lyvo organizar sozinho." }
    : { title: `Bom dia${hi(s)}! ☀️`, body: "Você já começou. Hoje é só lançar cada gasto na hora: 5 segundos cada." } },
  { id: "d2", day: 2, hour: 20, label: "Dia 2 · 20h", pick: (s) => s.tx === 0 && setup(s) > 0
    ? { title: "Sua estrutura já está pronta 👏", body: "Contas e cartões cadastrados. Falta o principal: lance um gasto de hoje no chat." }
    : s.tx === 0
      ? { title: "Fecha o dia comigo? 🌙", body: "Lembra de um gasto de hoje? Mande no chat e o Lyvo cuida do resto." }
      : { title: "Fechamento do dia 🌙", body: "Lançou tudo de hoje? Leva 1 minuto e o seu mês vai tomando forma." } },
  { id: "d3", day: 3, hour: 12, label: "Dia 3 · 12h", pick: (s) => s.cards === 0
    ? { title: "Usa cartão de crédito? 💳", body: "Cadastre seu cartão e o Lyvo coloca cada compra na fatura certa e mostra o melhor dia de compra." }
    : s.bills === 0
      ? { title: "Nunca mais esqueça uma conta 📌", body: "Cadastre aluguel, luz e internet uma vez em Contas fixas. O Lyvo lembra antes de vencer." }
      : s.tx === 0
        ? { title: "Tudo pronto para começar ✅", body: "Cartões e contas no lugar. Agora é só mandar seus gastos no chat." }
        : { title: "Dica: áudio também vale 🎙️", body: "Sem tempo de digitar? Mande um áudio: \"gastei 40 no mercado no débito\"." } },
  { id: "d5", day: 5, hour: 19, label: "Dia 5 · 19h", pick: (s) => s.forecasts === 0
    ? { title: "Quanto vai sobrar este mês? 🔮", body: "Cadastre seu salário em Previsibilidade e veja hoje como o mês vai fechar." }
    : { title: "Já olhou sua previsão? 🔮", body: "Abra Finanças e veja quanto deve sobrar no fim do mês." } },
  { id: "d7", day: 7, hour: 10, label: "Dia 7 · 10h (resumo da semana)", pick: (s) => s.tx === 0
    ? { title: "Uma semana de Lyvo 📅", body: "Ainda dá tempo de criar o hábito: uma mensagem por gasto. Comece pelo próximo que fizer hoje." }
    : lapsed(s)
      ? { title: "Sentimos sua falta 👋", body: "Lance os gastos dos últimos dias agora, um por mensagem. Em 2 minutos você coloca tudo em dia." }
      : s.tx >= 10
        ? { title: `1ª semana: ${s.tx} lançamentos 🎉`, body: "Você já sabe para onde vai o seu dinheiro. Veja o resumo em Finanças." }
        : { title: `1ª semana: ${s.tx} lançamento${s.tx > 1 ? "s" : ""} 👍`, body: "Bom começo! Quanto mais você lança, mais certa fica a previsão do seu mês." } },
  { id: "d10", day: 10, hour: 20, label: "Dia 10 · 20h", pick: (s) => s.tx === 0
    ? { title: "Vamos destravar? 💬", body: "Mande um gasto no chat e depois pergunte \"quanto gastei este mês?\". É assim que o Lyvo trabalha por você." }
    : s.limits === 0
      ? { title: "Quer gastar menos com algo? 🎯", body: "Defina um limite por categoria e o Lyvo avisa quando você estiver chegando perto." }
      : { title: "Já pensou numa meta? 🐷", body: "Crie uma meta (viagem, reserva) em Finanças e guarde pelo chat: \"guardei 100 na viagem\"." } },
  { id: "d13", day: 13, hour: 10, label: "Dia 13 · 10h", pick: (s) => s.tx === 0
    ? { title: "Posso te ajudar? 💬", body: "Se algo travou, escreva para lyvo-suporte@googlegroups.com. Ou mande um gasto agora no chat." }
    : s.tx >= 15 && !lapsed(s)
      ? { title: "2 semanas de hábito 💪", body: `${s.tx} lançamentos! Você já está no controle do seu dinheiro. Continue assim.` }
      : { title: "2 semanas de Lyvo ✨", body: "Abra Finanças e veja seu mês até aqui. Cada lançamento deixa a previsão mais certa." } },
];

const ms = (v: any): number | null => v?.toMillis?.() ?? (typeof v === "number" ? v : typeof v === "string" && v ? Date.parse(v) || null : null);
/** dia do calendário em Brasília (número de dias desde 1970) */
const brDay = (t: number) => Math.floor((t + BRT * 3600e3) / DAY);
const brHour = (t: number) => new Date(t + BRT * 3600e3).getUTCHours();

/** Qual etapa está na hora para este cliente agora (no máximo uma). */
export function dueStep(createdAt: number, sent: Record<string, any>, now: number): Step | null {
  const hour = brHour(now);
  if (hour < 9 || hour >= 21) return null;
  const day = brDay(now) - brDay(createdAt);
  if (day < 0 || day > 13) return null;
  for (const st of STEPS) {
    if (sent[st.id]) continue;
    if (st.id === "d0") {
      const age = now - createdAt;
      if (age >= 2 * 3600e3 && age <= 20 * 3600e3) return st;
      continue;
    }
    if (st.day === day && hour >= st.hour) return st;
  }
  return null;
}

async function count(col: string, uid: string) {
  return (await db().collection(col).where("uid", "==", uid).count().get()).data().count;
}

export async function runOnboarding(now = Date.now()) {
  const cfg = (await db().doc("config/onboarding").get()).data() || {};
  if (cfg.enabled === false) return { skipped: "disabled" };
  const hour = brHour(now);
  if (hour < 9 || hour >= 21) return { skipped: "quiet_hours" };

  const since = admin.firestore.Timestamp.fromMillis(now - 15 * DAY);
  const users = await db().collection("users").where("createdAt", ">=", since).get();
  let sent = 0;
  for (const doc of users.docs) {
    const u = doc.data();
    const createdAt = ms(u.createdAt);
    if (!createdAt || u.blocked || u.isAdmin || !hasAccess(u as any, now)) continue;
    const step = dueStep(createdAt, u.onboarding?.sent || {}, now);
    if (!step) continue;

    const [cards, bills, forecasts, limits, goals] = await Promise.all(
      ["creditCards", "fixedBills", "forecasts", "budgetLimits", "goals"].map((c) => count(c, doc.id)));
    const seg: Seg = { name: u.name || "", tx: u.usage?.transactions || 0, lastTxAt: ms(u.usage?.lastTxAt), now, cards, bills, forecasts, limits, goals };
    const msg = step.pick(seg);
    const at = admin.firestore.Timestamp.fromMillis(now);
    if (!msg) { // etapa não se aplica a este cliente: marca para não reavaliar
      await doc.ref.set({ onboarding: { sent: { [step.id]: at } } }, { merge: true });
      continue;
    }

    let push: "sent" | "no_token" | "failed" = "no_token";
    if (u.fcmToken) {
      try {
        await admin.messaging().send({
          token: u.fcmToken,
          notification: { title: msg.title, body: msg.body },
          data: { kind: "onboarding", step: step.id, url: "/" },
          webpush: { fcmOptions: { link: "https://www.meulyvo.com/" }, notification: { icon: "https://meulyvo.com/icons/icon-192.png", badge: "https://meulyvo.com/icons/badge-96.png" } },
        });
        push = "sent";
      } catch { push = "failed"; }
    }
    await doc.ref.set({
      onboarding: { sent: { [step.id]: at } },
      nudge: { title: msg.title, body: msg.body, step: step.id, at }, // o chat mostra isto ao abrir o app
    }, { merge: true });
    await db().collection("onboardingLog").add({ uid: doc.id, email: u.email || null, name: u.name || null, step: step.id, title: msg.title, body: msg.body, push, at, seg: { tx: seg.tx, cards, bills, forecasts, limits, goals } });
    sent++;
  }
  return { sent };
}

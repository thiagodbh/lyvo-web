// Processa cada mensagem gravada pelo webhook: identifica a conta, entende (IA), executa no servidor e responde.
// Uma resposta por mensagem (cada resposta tem custo na Meta). Erros viram aviso ao usuário + registro no admin.
import * as admin from "firebase-admin";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { GEMINI_API_KEY, runAssistant } from "../ai";
import { hasAccess } from "../billing/engine";
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, pushEventToGoogle, deleteGoogleEvent } from "../googleCal";
import { answerQuery } from "../shared/assistantQuery";
import { applyEntry, findGoal, progress } from "../shared/goals";
import { getMedia, markReadTyping, sendButtons, sendText } from "./api";
import { WA_DAILY_LIMIT, WA_PHONE_ID, WA_TOKEN } from "./config";
import { HELP, LINK_RE, buildContext, cardDocs, categoryFor, dayLabel, findCard, iso, isGreeting, money, monthName, safeDate } from "./logic";

const db = () => admin.firestore();
const FV = admin.firestore.FieldValue;
const TS = admin.firestore.Timestamp;

async function load<T = any>(col: string, uid: string): Promise<T[]> {
  const s = await db().collection(col).where("uid", "==", uid).get();
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
}

const undoBtn = (id: string) => [{ id: `undo:${id}`, title: "Desfazer" }];

export const whatsappProcess = onDocumentCreated(
  { document: "waInbound/{id}", region: "southamerica-east1", secrets: [GEMINI_API_KEY, WA_TOKEN, WA_PHONE_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET], timeoutSeconds: 120, memory: "512MiB" },
  async (event) => {
    process.env.TZ = "America/Sao_Paulo"; // datas do usuário (hoje, este mês) no fuso de Brasília
    const ref = event.data?.ref;
    const m: any = event.data?.data();
    if (!ref || !m) return;
    const from = String(m.from);
    const text = String(m.text || "").trim();
    const done = (status: string, extra: Record<string, any> = {}) => ref.update({ status, processedAt: FV.serverTimestamp(), ...extra }).catch(() => undefined);

    // mensagem atrasada (fila depois de uma queda): não responde fora de contexto
    if (m.ts && Date.now() / 1000 - m.ts > 15 * 60) return done("stale");

    let uid: string | null = null;
    try {
      // 1) vincular conta
      const lm = LINK_RE.exec(text);
      if (lm) return done("linked", { result: await link(from, lm[1], m.name, m.wamid) });

      // 2) só conversa com quem vinculou; o resto fica para atendimento humano no WhatsApp Business
      const linkDoc = await db().doc(`waLinks/${from}`).get();
      if (!linkDoc.exists) return done("unlinked");
      uid = String(linkDoc.data()!.uid);

      const user = (await db().collection("users").doc(uid).get()).data();
      if (!user || user.blocked || !hasAccess(user)) {
        await sendText(from, "Seu acesso ao Lyvo expirou. Para continuar lançando por aqui, renove em meulyvo.com 💙", uid, m.wamid);
        return done("no_access");
      }

      // 3) anti-abuso
      const dayKey = iso(new Date());
      const usageRef = db().doc(`waUsage/${dayKey.slice(0, 7)}/users/${uid}`);
      const used = (await usageRef.get()).get(`in.${dayKey.slice(8, 10)}`) || 0;
      if (used >= WA_DAILY_LIMIT) return done("limit");
      await usageRef.set({ in: { [dayKey.slice(8, 10)]: FV.increment(1) }, inTotal: FV.increment(1) }, { merge: true });
      await db().doc(`waUsage/${dayKey.slice(0, 7)}`).set({ in: FV.increment(1) }, { merge: true });

      await markReadTyping(m.wamid);

      // 4) botões
      if (m.buttonId?.startsWith("undo:")) return done("undo", { result: await undo(uid, from, m.buttonId.slice(5), m.wamid) });

      // 5) saudação/ajuda: sem gastar IA
      if (m.type === "text" && isGreeting(text)) {
        await sendText(from, HELP.replace("Oi!", `Oi${user.name ? `, ${String(user.name).split(" ")[0]}` : ""}!`), uid);
        return done("help");
      }

      // 6) mídia
      const media: { mimeType: string; data: string }[] = [];
      if (m.mediaId) {
        if (m.type === "document" && m.mime === "application/pdf") {
          await sendText(from, "Para importar fatura ou extrato em PDF, use o app: Finanças → Meus Cartões → *Importar fatura*. Por aqui eu leio fotos de comprovante e áudios. 📷🎙️", uid, m.wamid);
          return done("pdf");
        }
        if (!["audio", "image"].includes(m.type)) {
          await sendText(from, "Esse tipo de arquivo eu ainda não leio. Mande texto, áudio ou foto. 🙂", uid, m.wamid);
          return done("unsupported");
        }
        media.push(await getMedia(m.mediaId));
      }

      // 7) contexto do usuário e IA (o mesmo assistente do app)
      const [limits, cards, goals, txs] = await Promise.all([load("budgetLimits", uid), load("creditCards", uid), load("goals", uid), load("transactions", uid)]);
      const expense = [...new Set(limits.map((b: any) => String(b.category || "").trim()).filter(Boolean))].slice(0, 30);
      const usedCats = [...new Set(txs.map((t: any) => String(t.category || "").trim()).filter(Boolean))].filter((c) => !expense.includes(c)).slice(0, 20);
      const ctx = buildContext(new Date(), { expense, used: usedCats, cards: cards.map((c: any) => c.name).filter(Boolean), goals: goals.map((g: any) => g.name).filter(Boolean) });
      const prompt = ctx + (text || (m.type === "audio" ? "(o usuário mandou um áudio: entenda o que ele disse)" : "(o usuário mandou uma foto: leia o comprovante)"));
      const ai = await runAssistant({ uid, isAdmin: false, text: prompt, media, v: 3, channel: "whatsapp" });

      // 8) executar
      const reply = await execute(uid, ai, { from, wamid: m.wamid, user, limits, cards, goals, txs, expense, text });
      return done("ok", { action: ai.data?.action || "UNKNOWN", reply: reply.slice(0, 500) });
    } catch (e: any) {
      console.error("whatsappProcess", from, e);
      await db().collection("waErrors").add({ kind: "process", from, uid, wamid: m.wamid, error: String(e?.message || e).slice(0, 500), at: FV.serverTimestamp() }).catch(() => undefined);
      if (uid) await sendText(from, "Tive um problema para registrar isso agora. 😕 Pode mandar de novo em instantes?", uid, m.wamid).catch(() => undefined);
      return done("error", { error: String(e?.message || e).slice(0, 300) });
    }
  },
);

// ─── vincular ────────────────────────────────────────────────────────────────
async function link(from: string, code: string, name: string, wamid: string) {
  const codeRef = db().doc(`waLinkCodes/${code}`);
  const c = (await codeRef.get()).data();
  if (!c || (c.expiresAt?.toMillis?.() || 0) < Date.now()) {
    await sendText(from, "Esse código expirou ou não existe. Gere outro no app: *Configurações → WhatsApp → Conectar*.", null, wamid);
    return "invalid";
  }
  const uid = String(c.uid);
  // um número por conta: tira o vínculo antigo desta conta, se houver
  const old = await db().collection("waLinks").where("uid", "==", uid).get();
  const batch = db().batch();
  old.docs.filter((d) => d.id !== from).forEach((d) => batch.delete(d.ref));
  batch.set(db().doc(`waLinks/${from}`), { uid, name: name || "", linkedAt: FV.serverTimestamp() });
  batch.set(db().collection("users").doc(uid), { whatsapp: { phone: from, linkedAt: FV.serverTimestamp() } }, { merge: true });
  batch.delete(codeRef);
  await batch.commit();
  await sendText(from, `✅ WhatsApp conectado ao seu Lyvo!\n\n${HELP}`, uid);
  return "ok";
}

// ─── desfazer ────────────────────────────────────────────────────────────────
async function undo(uid: string, from: string, actionId: string, wamid: string) {
  const ref = db().doc(`waActions/${actionId}`);
  const a = (await ref.get()).data();
  if (!a || a.uid !== uid) { await sendText(from, "Não achei esse registro para desfazer.", uid, wamid); return "missing"; }
  if (a.undone) { await sendText(from, "Isso já foi desfeito. 👍", uid, wamid); return "already"; }
  if (a.kind === "goal") {
    await db().doc(`goals/${a.goalId}`).update(a.before);
  } else {
    const batch = db().batch();
    (a.ids || []).forEach((id: string) => batch.delete(db().doc(`${a.col}/${id}`)));
    await batch.commit();
    if (a.col === "events" && a.googleEventId) await deleteGoogleEvent(uid, a.googleEventId).catch(() => undefined);
  }
  await ref.update({ undone: true, undoneAt: FV.serverTimestamp() });
  await sendText(from, "↩️ Desfeito.", uid, wamid);
  return "ok";
}

async function remember(data: Record<string, any>) {
  const ref = db().collection("waActions").doc();
  await ref.set({ ...data, at: FV.serverTimestamp() });
  return ref.id;
}

// ─── executar a ação da IA ───────────────────────────────────────────────────
async function execute(uid: string, ai: { message: string; data: any }, c: any): Promise<string> {
  const d = ai.data || {};
  const today = new Date();
  const send = async (body: string, undoId?: string) => {
    if (undoId) await sendButtons(c.from, body, undoBtn(undoId), uid, c.wamid);
    else await sendText(c.from, body, uid, c.wamid);
    return body;
  };

  if (d.action === "ADD_TRANSACTION" || d.action === "ADD_CREDIT_TRANSACTION") {
    const td = d.transactionDetails || {};
    const value = Math.abs(Number(td.value) || 0);
    if (!value) return send("Qual foi o valor? Ex.: _gastei 50 no mercado_.");
    const credit = d.action === "ADD_CREDIT_TRANSACTION";
    const type: "INCOME" | "EXPENSE" = !credit && td.type === "INCOME" ? "INCOME" : "EXPENSE";
    const category = categoryFor(td.category, type, c.expense);
    const date = safeDate(td.date, today);
    const description = String(td.description || category).trim().slice(0, 120);
    const base = { uid, createdAt: TS.now(), source: "WHATSAPP" };

    if (credit) {
      const card: any = findCard(c.cards, td.cardName);
      if (!card) {
        return send(c.cards.length ? `Em qual cartão? Os seus: ${c.cards.map((x: any) => `*${x.name}*`).join(", ")}. Mande de novo dizendo o cartão.` : "Você ainda não tem cartão cadastrado. Cadastre no app em Finanças → Meus Cartões.");
      }
      const docs = cardDocs({ value, description, category, date }, card, Number(td.installments) || 1);
      const batch = db().batch();
      const ids = docs.map((x) => { const r = db().collection("transactions").doc(); batch.set(r, { ...x, ...base }); return r.id; });
      await batch.commit();
      const id = await remember({ uid, kind: "tx", col: "transactions", ids });
      const parc = docs.length > 1 ? ` em ${docs.length}x de ${money(docs[0].value)}` : "";
      return send(`💳 *${money(value)}*${parc} no ${card.name}\n${description} · ${category}\nFatura de ${monthName(docs[0].billingMonth)}`, id);
    }

    const r = db().collection("transactions").doc();
    await r.set({ type, value, description, category, date, ...base });
    const id = await remember({ uid, kind: "tx", col: "transactions", ids: [r.id] });
    let msg = `${type === "INCOME" ? "💰 Receita" : "✅ Despesa"} de *${money(value)}*\n${description} · ${category} · ${dayLabel(date, today)}`;
    if (type === "EXPENSE") msg += budgetNote(c.limits, c.txs, category, value, date);
    return send(msg, id);
  }

  if (d.action === "ADD_EVENT") {
    const ed = d.eventDetails || {};
    const date = safeDate(ed.date, today);
    const time = /^\d{2}:\d{2}$/.test(String(ed.time || "")) ? ed.time : "09:00";
    const dateTime = new Date(`${date}T${time}:00-03:00`).toISOString();
    const title = String(ed.title || "Compromisso").slice(0, 120);
    const r = db().collection("events").doc();
    await r.set({ uid, title, dateTime, description: String(ed.description || ""), location: "", source: "INTERNAL", createdAt: TS.now(), via: "WHATSAPP" });
    await pushEventToGoogle(uid, r.id, { title, dateTime, description: ed.description }).catch((e) => console.error("pushEventToGoogle", e));
    const g = (await r.get()).get("googleEventId");
    const id = await remember({ uid, kind: "event", col: "events", ids: [r.id], googleEventId: g || null });
    return send(`📅 Marcado: *${title}*\n${dayLabel(date, today)} às ${time}${g ? "\nTambém no seu Google Agenda." : ""}`, id);
  }

  if (d.action === "GOAL") {
    const gd = d.goalDetails || {};
    const amount = Math.abs(Number(gd.amount) || 0);
    const goal: any = findGoal(c.goals, gd.goalName || "");
    if (!c.goals.length) return send("Você ainda não tem metas. Crie no app em Finanças → Metas, e depois é só me dizer _guardei 200 na viagem_.");
    if (!goal) return send(`Em qual meta? As suas: ${c.goals.map((g: any) => `${g.emoji} *${g.name}*`).join(", ")}.`);
    if (!amount) return send(`Quanto você quer ${gd.operation === "WITHDRAW" ? "retirar de" : "guardar em"} ${goal.name}?`);
    const before = { saved: goal.saved || 0, entries: goal.entries || [], completedAt: goal.completedAt ?? null };
    const next = applyEntry({ ...goal, entries: goal.entries || [], saved: Number(goal.saved) || 0, target: Number(goal.target) || 0 }, gd.operation === "WITHDRAW" ? -amount : amount, "pelo WhatsApp");
    await db().doc(`goals/${goal.id}`).update({ saved: next.saved, entries: next.entries, completedAt: next.completedAt ?? null });
    const id = await remember({ uid, kind: "goal", goalId: goal.id, before });
    const done = next.completedAt && !goal.completedAt ? "\n🎉 *Meta batida!*" : "";
    return send(`${gd.operation === "WITHDRAW" ? "↩️ Retirado" : "🐷 Guardado"}! ${goal.emoji} ${goal.name}\n${money(next.saved)} de ${money(next.target)} (${Math.floor(progress(next) * 100)}%)${done}`, id);
  }

  if (d.action === "QUERY") {
    const [fixedBills, forecasts, events] = await Promise.all([load("fixedBills", uid), load("forecasts", uid), load("events", uid)]);
    const qd = { ...(d.queryDetails || { intent: "SUMMARY" }) };
    if (/at[ée]\s+(hoje|agora)|\bdesde\b|[úu]ltim[oa]s?\s+\d*\s*(dias|semanas|meses)/i.test(c.text) && !qd.endDate) qd.endDate = iso(today);
    let answer: string;
    try {
      answer = answerQuery(qd as any, { transactions: c.txs, creditCards: c.cards, fixedBills, forecasts, budgetLimits: c.limits, events, goals: c.goals } as any);
    } catch (e) {
      console.error("answerQuery", e);
      answer = "Não consegui montar essa resposta agora. Tente de outro jeito, por exemplo: _quanto gastei com mercado este mês?_";
    }
    return send(answer.replace(/\*\*/g, "*"));
  }

  return send(ai.message && ai.data?.action === "UNKNOWN" && !/oscila|versão nova/i.test(ai.message) ? ai.message : HELP);
}

/** Aviso de limite de categoria quando o gasto cruza 80% ou 100% no mês. */
function budgetNote(limits: any[], txs: any[], category: string, value: number, date: string) {
  const lim = limits.find((l) => l.category === category);
  const cap = Number(lim?.monthlyLimit || lim?.limit || 0);
  if (!cap) return "";
  const month = date.slice(0, 7);
  const before = txs.filter((t) => t.type === "EXPENSE" && t.category === category && String((t.relatedCardId && t.billingMonth) || t.date).slice(0, 7) === month)
    .reduce((s, t) => s + (Number(t.value) || 0), 0);
  const after = before + value;
  const pctB = before / cap, pctA = after / cap;
  if (pctA >= 1 && pctB < 1) return `\n\n🚨 Você passou do limite de *${category}*: ${money(after)} de ${money(cap)} no mês.`;
  if (pctA >= 0.8 && pctB < 0.8) return `\n\n⚠️ Você já usou *${Math.round(pctA * 100)}%* do limite de ${category} (${money(after)} de ${money(cap)}).`;
  return "";
}

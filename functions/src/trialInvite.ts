// Teste de 48 h por convite — recuperação de checkout (não divulgado).
// - adminRecovery (admin): lista quem abriu o checkout e não comprou, gera o link pessoal e mede a conversão.
// - trialInvitePeek (público): o link mostra "Olá, <nome>" e o e-mail para entrar — só com o token secreto.
// - trialInviteRedeem (logado): ativa 48 h na conta DONA do convite (uso único, um teste por conta)
//   e avisa os administradores (push + painel).

import * as admin from "firebase-admin";
import * as crypto from "crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { isAdmin, ADMIN_EMAILS } from "./admin";
import { hasAccess } from "./billing/engine";

const db = () => admin.firestore();
const FV = admin.firestore.FieldValue;
const TS = admin.firestore.Timestamp;
const HOURS = 48;
const INVITE_VALID_DAYS = 7;
const SITE = "https://meulyvo.com";
const PAID = ["active", "past_due", "canceled", "courtesy"];
const ms = (t: any) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : null);
const firstName = (n: unknown) => String(n || "").trim().split(/\s+/)[0] || "";
const isPaying = (u: any) => !!(u?.access && PAID.includes(u.access.status) && hasAccess(u));

function inviteState(inv: any, now = Date.now()) {
  if (inv.convertedAt) return "converted";
  if (inv.redeemedAt) return (ms(inv.trialEndsAt) || 0) > now ? "in_trial" : "trial_ended";
  if ((ms(inv.expiresAt) || 0) < now) return "expired";
  return "sent";
}

async function notifyAdmins(title: string, body: string, link: string) {
  // push para as contas de administrador que ativaram notificações no app (best effort)
  const emails = String(ADMIN_EMAILS.value() || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const tokens: string[] = [];
  for (const email of emails) {
    const q = await db().collection("users").where("email", "==", email).limit(3).get().catch(() => null);
    q?.docs.forEach((d) => { const t = d.data().fcmToken; if (t) tokens.push(t); });
  }
  await db().collection("adminNotifications").add({ title, body, link, createdAt: FV.serverTimestamp(), read: false });
  for (const token of tokens) {
    await admin.messaging().send({ token, notification: { title, body }, webpush: { fcmOptions: { link } } }).catch(() => undefined);
  }
}

// ─── painel ──────────────────────────────────────────────────────────────────
export const adminRecovery = onCall({ timeoutSeconds: 60 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login");
  if (!isAdmin(req)) throw new HttpsError("permission-denied", "Acesso restrito a administradores");
  const d = req.data || {};
  const now = Date.now();

  if (d.action === "abandoned") {
    // quem abriu o pagamento (registro do clique de pagar, desde 23/12/2026) e não está pagando
    const profiles = await db().collection("trackingProfiles").where("checkout.at", ">", TS.fromMillis(0)).get();
    const invites = await db().collection("trialInvites").get();
    const byUid = new Map<string, any>();
    invites.docs.forEach((x) => { const v = x.data(); const cur = byUid.get(v.uid); if (!cur || (ms(v.createdAt) || 0) > (ms(cur.createdAt) || 0)) byUid.set(v.uid, { id: x.id, ...v }); });
    const rows: any[] = [];
    for (const p of profiles.docs) {
      const u = (await db().doc(`users/${p.id}`).get()).data();
      if (!u || isPaying(u)) continue;
      const c = p.data().checkout || {};
      const inv = byUid.get(p.id);
      rows.push({
        uid: p.id, name: u.name || "", email: u.email || "", phone: u.phone || "",
        plan: c.plan || null, provider: c.provider || null, checkoutAt: ms(c.at), utmContent: c.utm?.utm_content || p.data().signup?.utm?.utm_content || null,
        inTrial: (ms(u.trialEndsAt) || 0) > now,
        invite: inv ? { state: inviteState(inv, now), createdAt: ms(inv.createdAt), redeemedAt: ms(inv.redeemedAt), link: `${SITE}/?teste=${inv.id}` } : null,
      });
    }
    return rows.sort((a, b) => (b.checkoutAt || 0) - (a.checkoutAt || 0));
  }

  if (d.action === "create") {
    const uid = String(d.uid || "");
    const u = (await db().doc(`users/${uid}`).get()).data();
    if (!u) throw new HttpsError("not-found", "Usuário não encontrado");
    if (isPaying(u)) throw new HttpsError("failed-precondition", "Essa pessoa já é assinante.");
    const prev = await db().collection("trialInvites").where("uid", "==", uid).get();
    if (prev.docs.some((x) => x.data().redeemedAt)) throw new HttpsError("failed-precondition", "Essa pessoa já usou o teste de 48 h.");
    // reaproveita um convite ainda válido (o mesmo link, para não confundir)
    const live = prev.docs.find((x) => inviteState(x.data(), now) === "sent");
    const token = live ? live.id : crypto.randomBytes(18).toString("base64url");
    if (!live) {
      await db().doc(`trialInvites/${token}`).set({
        uid, hours: HOURS, createdAt: FV.serverTimestamp(), createdBy: req.auth.token.email || req.auth.uid,
        expiresAt: TS.fromMillis(now + INVITE_VALID_DAYS * 864e5), name: u.name || "", email: u.email || "",
      });
    }
    const link = `${SITE}/?teste=${token}`;
    const nome = firstName(u.name) || "tudo bem";
    const message = `Oi, ${nome}! Vi que você chegou a escolher seu plano no Lyvo e não finalizou. Liberei 48 horas de acesso completo para você testar antes de decidir, sem cartão e sem compromisso: ${link}\n\nÉ só entrar com o seu e-mail e senha. Qualquer dúvida, me chama aqui.`;
    const expiresAt = live ? (ms(live.data().expiresAt) || null) : now + INVITE_VALID_DAYS * 864e5;
    return { link, message, phone: u.phone || "", reused: !!live, expiresAt };
  }

  if (d.action === "invites") {
    const snap = await db().collection("trialInvites").orderBy("createdAt", "desc").limit(500).get();
    const rows = snap.docs.map((x) => { const v = x.data(); return {
      token: x.id, uid: v.uid, name: v.name, email: v.email, state: inviteState(v, now),
      createdAt: ms(v.createdAt), redeemedAt: ms(v.redeemedAt), trialEndsAt: ms(v.trialEndsAt), convertedAt: ms(v.convertedAt),
      planId: v.convertedPlanId || null, value: v.convertedValue || null, link: `${SITE}/?teste=${x.id}`,
    }; });
    const sent = rows.length, activated = rows.filter((r) => r.redeemedAt).length, converted = rows.filter((r) => r.convertedAt).length;
    return { rows, metrics: { sent, activated, converted, revenue: rows.reduce((a, r) => a + (Number(r.value) || 0), 0),
      activationRate: sent ? activated / sent : 0, conversionRate: activated ? converted / activated : 0 } };
  }

  if (d.action === "notifications") {
    const s = await db().collection("adminNotifications").orderBy("createdAt", "desc").limit(20).get();
    return s.docs.map((x) => ({ id: x.id, ...x.data(), createdAt: ms(x.data().createdAt) }));
  }
  throw new HttpsError("invalid-argument", `Ação desconhecida: ${d.action}`);
});

// ─── link ────────────────────────────────────────────────────────────────────
const tokenOk = (t: unknown) => typeof t === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(t);

/** Público: quem tem o link vê o primeiro nome e o e-mail da conta (para entrar com a senha). */
export const trialInvitePeek = onCall({ cors: true }, async (req) => {
  const token = req.data?.token;
  if (!tokenOk(token)) return { state: "invalid" };
  const inv = (await db().doc(`trialInvites/${token}`).get()).data();
  if (!inv) return { state: "invalid" };
  const state = inviteState(inv);
  return { state, firstName: firstName(inv.name), email: inv.email || "", hours: inv.hours || HOURS };
});

/** Logado: ativa o teste na conta dona do convite. */
export const trialInviteRedeem = onCall(async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Entre na sua conta para ativar o teste");
  const token = req.data?.token;
  if (!tokenOk(token)) return { ok: false, reason: "invalid", message: "Esse link de teste não é válido." };
  const ref = db().doc(`trialInvites/${token}`);
  const userRef = db().doc(`users/${req.auth.uid}`);
  const out = await db().runTransaction(async (tx) => {
    const [is, us] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    const inv = is.data(); const u = us.data() || {};
    if (!inv) return { ok: false, reason: "invalid", message: "Esse link de teste não é válido." };
    if (inv.uid !== req.auth!.uid) return { ok: false, reason: "other_account", message: `Esse teste foi liberado para ${inv.email || "outra conta"}. Saia e entre com esse e-mail.` };
    if (inv.redeemedAt) {
      const end = ms(inv.trialEndsAt) || 0;
      return end > Date.now() ? { ok: true, already: true, trialEndsAt: end } : { ok: false, reason: "used", message: "Você já usou o seu teste de 48 horas." };
    }
    if ((ms(inv.expiresAt) || 0) < Date.now()) return { ok: false, reason: "expired", message: "Esse link de teste expirou. Fale com a gente pelo WhatsApp." };
    if (isPaying(u)) return { ok: true, already: true, paying: true };
    const end = Date.now() + (inv.hours || HOURS) * 3600e3;
    tx.update(ref, { redeemedAt: FV.serverTimestamp(), trialEndsAt: TS.fromMillis(end) });
    tx.set(userRef, { trialEndsAt: TS.fromMillis(end), plan: "trial", trialSource: "invite", trialInviteToken: token }, { merge: true });
    return { ok: true, trialEndsAt: end, name: inv.name, email: inv.email };
  });
  if (out.ok && !(out as any).already) {
    await notifyAdmins("🎯 Teste de 48 h ativado", `${(out as any).name || (out as any).email} ativou o teste. Acaba ${new Date((out as any).trialEndsAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.`, `${SITE}/?view=admin#recuperacao`).catch(() => undefined);
  }
  return out;
});

/** Chamado pelo motor de cobrança: primeira compra de quem ativou um convite → conversão. */
export async function markInviteConversion(uid: string, planId: string | null, value: number) {
  const q = await db().collection("trialInvites").where("uid", "==", uid).get();
  const inv = q.docs.find((x) => x.data().redeemedAt && !x.data().convertedAt);
  if (!inv) return;
  await inv.ref.update({ convertedAt: FV.serverTimestamp(), convertedPlanId: planId, convertedValue: value });
  const v = inv.data();
  await notifyAdmins("💰 Teste convertido", `${v.name || v.email} assinou depois do teste (${planId || "plano"}).`, `${SITE}/?view=admin#recuperacao`).catch(() => undefined);
}

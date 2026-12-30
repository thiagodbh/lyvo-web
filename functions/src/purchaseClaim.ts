// "Paguei com outro e-mail": vincula à conta logada uma compra que o webhook guardou em pendingAccess
// (o gateway casa a compra pelo e-mail; e-mail diferente do cadastro = compra sem dono).
// Segurança: só libera se o CELULAR da compra for o mesmo do cadastro (o checkout já vai com o celular preenchido),
// a compra for recente e ainda não tiver dono. Fora disso, orienta a falar com o suporte.
// O Purchase da Meta não é reenviado: ele é único por transação (metaEvents, create atômico).

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { applyPendingAccess } from "./billing/engine";

const db = () => admin.firestore();
const FV = admin.firestore.FieldValue;
const MAX_AGE_MS = 72 * 3600e3;
const MAX_TRIES_PER_DAY = 8;
const SUPPORT = "lyvo-suporte@googlegroups.com";

/** Últimos 11 dígitos (DDD + número), ignorando +55 e máscara. */
export const phoneKey = (v: unknown) => String(v || "").replace(/\D/g, "").slice(-11);
const ms = (t: any) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : 0);

export const claimPurchase = onCall({ timeoutSeconds: 20 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Entre na sua conta.");
  const email = String(req.data?.email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "Confira o e-mail digitado." };

  // limite de tentativas (evita adivinhar e-mails)
  const day = new Date().toISOString().slice(0, 10);
  const triesRef = db().doc(`purchaseClaims/${uid}`);
  const tries = await db().runTransaction(async (tx) => {
    const d = (await tx.get(triesRef)).data() || {};
    const n = d.day === day ? Number(d.count || 0) + 1 : 1;
    tx.set(triesRef, { day, count: n, lastEmail: email, at: FV.serverTimestamp() }, { merge: true });
    return n;
  });
  if (tries > MAX_TRIES_PER_DAY) return { ok: false, message: `Muitas tentativas hoje. Escreva para ${SUPPORT} que liberamos à mão.` };

  const user = (await db().doc(`users/${uid}`).get()).data() || {};
  const pending = await db().doc(`pendingAccess/${email}`).get();
  if (!pending.exists) {
    return { ok: false, message: "Ainda não chegou nenhuma compra com esse e-mail. Pix confirma em segundos; cartão, em alguns minutos. Tente de novo daqui a pouco." };
  }
  const p = pending.data() as { fromEventId?: string; createdAt?: any };
  const ev = p.fromEventId ? (await db().doc(`billingEvents/${p.fromEventId}`).get()).data() : null;
  const recent = Date.now() - ms(p.createdAt) <= MAX_AGE_MS;
  const samePhone = !!ev?.phone && !!user.phone && phoneKey(ev.phone) === phoneKey(user.phone) && phoneKey(user.phone).length >= 10;

  if (!recent || !samePhone) {
    await db().collection("adminNotifications").add({
      title: "Compra com outro e-mail aguardando vínculo",
      body: `${user.email || uid} diz que pagou com ${email}. Confira em Assinaturas e libere à mão se for a mesma pessoa.`,
      link: "https://meulyvo.com/?view=admin#subscriptions", createdAt: FV.serverTimestamp(), read: false,
    }).catch(() => undefined);
    return { ok: false, message: `Encontramos uma compra com esse e-mail, mas não conseguimos confirmar que é sua (o celular é diferente do cadastro). Avisamos a equipe; se preferir, escreva para ${SUPPORT}.` };
  }

  await applyPendingAccess(uid, email);
  await db().doc(`users/${uid}`).set({ purchaseEmail: email }, { merge: true });
  if (p.fromEventId) await db().doc(`billingEvents/${p.fromEventId}`).set({ claimedBy: uid, claimedAt: FV.serverTimestamp() }, { merge: true });
  return { ok: true, message: "Compra encontrada! Liberando seu acesso…" };
});

// App → WhatsApp: gera o código de vínculo (vale 15 min) e desvincula.
import * as admin from "firebase-admin";
import * as crypto from "crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { LYVO_WA_NUMBER } from "./config";

const db = () => admin.firestore();

export const waLinkStart = onCall({ timeoutSeconds: 15 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login");
  const uid = req.auth.uid;
  // limpa códigos antigos desta conta
  const old = await db().collection("waLinkCodes").where("uid", "==", uid).get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
  let code = "";
  for (let i = 0; i < 5; i++) {
    code = String(crypto.randomInt(100000, 1000000));
    const ok = await db().doc(`waLinkCodes/${code}`).create({ uid, expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 15 * 60e3) }).then(() => true).catch(() => false);
    if (ok) break;
  }
  const text = `Vincular LYVO-${code}`;
  return { code, number: LYVO_WA_NUMBER, text, url: `https://wa.me/${LYVO_WA_NUMBER}?text=${encodeURIComponent(text)}` };
});

export const waUnlink = onCall({ timeoutSeconds: 15 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login");
  const uid = req.auth.uid;
  const links = await db().collection("waLinks").where("uid", "==", uid).get();
  const batch = db().batch();
  links.docs.forEach((d) => batch.delete(d.ref));
  batch.set(db().collection("users").doc(uid), { whatsapp: admin.firestore.FieldValue.delete() }, { merge: true });
  await batch.commit();
  return { ok: true };
});

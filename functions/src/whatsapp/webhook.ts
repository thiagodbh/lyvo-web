// Porta de entrada: a Meta chama esta URL a cada mensagem. Confere a assinatura, grava e responde 200 rápido.
// O processamento acontece em outra função (processor.ts), disparada pela gravação — se a Meta reenviar,
// o id da mensagem (wamid) impede processar duas vezes.
import * as admin from "firebase-admin";
import * as crypto from "crypto";
import { onRequest } from "firebase-functions/v2/https";
import { WA_APP_SECRET, WA_VERIFY_TOKEN } from "./config";

const FV = admin.firestore.FieldValue;

function validSignature(raw: Buffer, header: string | undefined, secret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header);
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

/** Extrai o que importa de uma mensagem do webhook. */
export function normalizeMessage(m: any, contacts: any[]) {
  const base: any = { wamid: String(m.id), from: String(m.from), type: String(m.type), ts: Number(m.timestamp) || 0, name: contacts?.find((c) => c.wa_id === m.from)?.profile?.name || "" };
  if (m.type === "text") base.text = String(m.text?.body || "").slice(0, 4000);
  if (m.type === "audio") { base.mediaId = m.audio?.id; base.mime = m.audio?.mime_type; }
  if (m.type === "image") { base.mediaId = m.image?.id; base.mime = m.image?.mime_type; base.text = String(m.image?.caption || "").slice(0, 1000); }
  if (m.type === "document") { base.mediaId = m.document?.id; base.mime = m.document?.mime_type; base.text = String(m.document?.caption || "").slice(0, 1000); }
  if (m.type === "interactive") { base.buttonId = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || ""; base.text = m.interactive?.button_reply?.title || ""; }
  if (m.type === "button") { base.buttonId = m.button?.payload || ""; base.text = m.button?.text || ""; }
  return base;
}

export const whatsappWebhook = onRequest({ secrets: [WA_APP_SECRET, WA_VERIFY_TOKEN], timeoutSeconds: 30, memory: "256MiB" }, async (req, res) => {
  // 1) verificação ao cadastrar o webhook na Meta
  if (req.method === "GET") {
    const ok = req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === WA_VERIFY_TOKEN.value();
    res.status(ok ? 200 : 403).send(ok ? String(req.query["hub.challenge"] || "") : "forbidden");
    return;
  }
  if (req.method !== "POST") { res.status(405).send("method"); return; }

  // 2) só aceita o que a Meta assinou
  if (!validSignature(req.rawBody, req.get("x-hub-signature-256"), WA_APP_SECRET.value())) {
    console.warn("whatsappWebhook: assinatura inválida");
    res.status(401).send("signature");
    return;
  }

  const db = admin.firestore();
  try {
    for (const entry of req.body?.entry || []) {
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        for (const m of v.messages || []) {
          const msg = normalizeMessage(m, v.contacts || []);
          // create() falha se já existe: reenvio da Meta não processa de novo
          await db.collection("waInbound").doc(msg.wamid).create({ ...msg, status: "new", receivedAt: FV.serverTimestamp() })
            .catch((e: any) => { if (Number(e?.code) !== 6) throw e; });
        }
        for (const s of v.statuses || []) {
          if (s.status === "failed") {
            await db.collection("waErrors").add({ kind: "delivery", to: s.recipient_id, wamid: s.id, error: s.errors?.[0]?.title || s.errors?.[0]?.message || "falha", at: FV.serverTimestamp() });
          }
        }
      }
    }
    await db.doc("systemStatus/whatsapp").set({ lastWebhookAt: FV.serverTimestamp() }, { merge: true });
    res.status(200).send("ok");
  } catch (e: any) {
    console.error("whatsappWebhook", e);
    res.status(500).send("error"); // a Meta tenta de novo
  }
});

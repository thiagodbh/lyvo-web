// Cliente da Graph API do WhatsApp: enviar texto/botões, marcar como lida, baixar mídia.
import * as admin from "firebase-admin";
import { GRAPH, WA_PHONE_ID, WA_TOKEN } from "./config";

const FV = admin.firestore.FieldValue;
const month = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);

async function post(payload: any) {
  const res = await fetch(`${GRAPH}/${WA_PHONE_ID.value()}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_TOKEN.value()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${data?.error?.message || "falha ao enviar"}`);
  return data;
}

/** Conta mensagens enviadas (cada resposta é cobrada pela Meta depois das 1.000 grátis do mês). */
async function count(uid: string | null, kind: string) {
  await admin.firestore().doc(`waUsage/${month()}`).set({ out: FV.increment(1), [`out_${kind}`]: FV.increment(1), updatedAt: FV.serverTimestamp() }, { merge: true }).catch(() => undefined);
  if (uid) await admin.firestore().doc(`waUsage/${month()}/users/${uid}`).set({ out: FV.increment(1) }, { merge: true }).catch(() => undefined);
}

export async function sendText(to: string, body: string, uid: string | null = null, replyTo?: string) {
  const r = await post({ to, type: "text", text: { body: body.slice(0, 4096), preview_url: false }, ...(replyTo ? { context: { message_id: replyTo } } : {}) });
  await count(uid, "text");
  return r?.messages?.[0]?.id as string | undefined;
}

/** Mensagem com até 3 botões (título até 20 caracteres). */
export async function sendButtons(to: string, body: string, buttons: { id: string; title: string }[], uid: string | null = null, replyTo?: string) {
  const r = await post({
    to, type: "interactive", ...(replyTo ? { context: { message_id: replyTo } } : {}),
    interactive: { type: "button", body: { text: body.slice(0, 1024) }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })) } },
  });
  await count(uid, "buttons");
  return r?.messages?.[0]?.id as string | undefined;
}

/** Marca como lida e mostra "digitando…" enquanto o Lyvo pensa (não é cobrado). */
export async function markReadTyping(wamid: string) {
  await post({ status: "read", message_id: wamid, typing_indicator: { type: "text" } }).catch(() => undefined);
}

/** Baixa áudio/imagem enviados pelo usuário (até 10 MB). */
export async function getMedia(mediaId: string): Promise<{ mimeType: string; data: string }> {
  const auth = { Authorization: `Bearer ${WA_TOKEN.value()}` };
  const meta: any = await (await fetch(`${GRAPH}/${mediaId}`, { headers: auth })).json();
  if (!meta?.url) throw new Error("mídia indisponível");
  if (Number(meta.file_size) > 10_000_000) throw new Error("mídia grande demais");
  const bin = await fetch(meta.url, { headers: auth });
  if (!bin.ok) throw new Error(`mídia ${bin.status}`);
  const buf = Buffer.from(await bin.arrayBuffer());
  return { mimeType: String(meta.mime_type || "application/octet-stream").split(";")[0], data: buf.toString("base64") };
}

/** O token e o número estão ok? (Diagnóstico do admin) */
export async function ping() {
  const res = await fetch(`${GRAPH}/${WA_PHONE_ID.value()}?fields=display_phone_number,verified_name,quality_rating`, { headers: { Authorization: `Bearer ${WA_TOKEN.value()}` } });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  return data as { display_phone_number?: string; verified_name?: string; quality_rating?: string };
}

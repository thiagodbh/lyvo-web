// Google Agenda: segredos e envio de evento, usados pelo app (index.ts) e pelo WhatsApp.
import * as admin from "firebase-admin";
import { defineSecret } from "firebase-functions/params";

export const GOOGLE_CLIENT_ID = defineSecret("GOOGLE_CLIENT_ID");
export const GOOGLE_CLIENT_SECRET = defineSecret("GOOGLE_CLIENT_SECRET");

async function token(uid: string) {
  const snap = await admin.firestore().collection("googleConnections").doc(uid).get();
  const refreshToken = snap.data()?.refresh_token as string | undefined;
  if (!refreshToken) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GOOGLE_CLIENT_ID.value(), client_secret: GOOGLE_CLIENT_SECRET.value(), refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  const data: any = await res.json();
  return res.ok ? (data.access_token as string) : null;
}

/** Cria o evento no Google Agenda de quem tem o Google conectado e grava o googleEventId. Sem Google, não faz nada. */
export async function pushEventToGoogle(uid: string, eventId: string, ev: { title: string; dateTime: string; description?: string; location?: string }) {
  const conn = await admin.firestore().collection("calendarConnections")
    .where("uid", "==", uid).where("source", "==", "GOOGLE").where("connectionStatus", "==", "CONNECTED").limit(1).get();
  if (conn.empty) return;
  const t = await token(uid);
  if (!t) return;
  const start = new Date(ev.dateTime);
  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: ev.title || "(Sem titulo)", description: ev.description || "", location: ev.location || "",
      start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 3600e3).toISOString() },
    }),
  });
  const data: any = await res.json();
  if (res.ok && data.id) await admin.firestore().collection("events").doc(eventId).update({ googleEventId: data.id });
}

/** Apaga no Google um evento criado pelo Lyvo (desfazer pelo WhatsApp). */
export async function deleteGoogleEvent(uid: string, googleEventId: string) {
  const t = await token(uid);
  if (!t) return;
  await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${googleEventId}`, { method: "DELETE", headers: { Authorization: `Bearer ${t}` } });
}

// Rastreio Meta (Pixel + API de Conversões).
// - trackVisit / trackAttribution: o navegador informa visita, cadastro e clique de pagar; IP e user agent
//   são lidos aqui (o navegador não sabe o próprio IP) e ficam em coleções que só o servidor lê.
// - metaOnBillingEvent: quando o motor de cobrança aplica a PRIMEIRA compra aprovada, nasce um registro em
//   metaEvents/{event_id} (create atômico = uma vez por transação) e o Purchase é enviado.
// - metaRetry: reenvia pendentes/falhos com espera crescente; depois de 7 dias marca "expirado".
// - adminTracking: painel /admin → Rastreio (só administradores).
// Nada de renda, gastos, mensagens, CPF ou dado financeiro do usuário vai para a Meta.

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { MAX_AGE_MS, backoffMs, buildPurchase, redact, sendEvents, GRAPH_VERSION, PIXEL_ID } from "./capi";
import { isAdmin } from "../admin";
import { markInviteConversion } from "../trialInvite";

export const META_CAPI_TOKEN = defineSecret("META_CAPI_TOKEN");
const db = () => admin.firestore();
const FV = admin.firestore.FieldValue;
const TS = admin.firestore.Timestamp;
const CONFIG = () => db().doc("serverConfig/metaTracking");
const SITE = "https://meulyvo.com/";

interface TrackingConfig { enabled: boolean; testMode: boolean; testEventCode: string; }
async function getConfig(): Promise<TrackingConfig> {
  const s = (await CONFIG().get()).data() || {};
  // nasce desligado e em modo de teste: nada é enviado até você ligar no painel
  return { enabled: s.enabled === true, testMode: s.testMode !== false, testEventCode: String(s.testEventCode || "") };
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const key = (v: unknown) => (str(v, 80).replace(/[.\/#$\[\]~*]/g, "_") || "(sem utm_content)");
const today = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // dia em Brasília
const ms = (t: any) => (t?.toMillis ? t.toMillis() : null);

function clientIp(req: any): string | null {
  const xf = String(req?.rawRequest?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || req?.rawRequest?.ip || null;
}
const clientUa = (req: any) => str(req?.rawRequest?.headers?.["user-agent"], 400) || null;

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"];
function pickUtm(o: any) {
  const out: Record<string, string> = {};
  UTM_KEYS.forEach((k) => { const v = str(o?.[k], 150); if (v) out[k] = v; });
  return out;
}

// ─── navegador → servidor ────────────────────────────────────────────────────
/** Conta 1 visita por navegador por dia (o front controla). Sem dado pessoal: só o utm_content. */
export const trackVisit = onCall({ cors: true }, async (req) => {
  const content = key(req.data?.utm_content);
  // mapa aninhado: em set+merge, "a.b" vira um campo literal com ponto no nome (não um caminho)
  await db().doc(`trackingDaily/${today()}`).set({
    visits: FV.increment(1),
    visitsByContent: { [content]: FV.increment(1) },
    updatedAt: FV.serverTimestamp(),
  }, { merge: true });
  return { ok: true };
});

/** Etapas do funil antes do cadastro (o front manda no máx. 1 de cada por sessão). Sem dado pessoal. */
const FUNNEL_STEPS: Record<string, string> = {
  cta: "ctaClicks", open: "signupOpens", start: "signupStarts", plans: "planViews",
  // envio do cadastro: cada tentativa e o resultado (o front limita a 20 por sessão)
  submit: "signupSubmits", invalid: "signupInvalid", error: "signupErrors", ok: "signupOk",
};
const SIGNUP_FIELDS = ["name", "phone", "email", "password"];
const errKey = (v: unknown) => String(v || "desconhecido").toLowerCase().replace(/^auth\//, "").replace(/[^a-z0-9-]/g, "_").slice(0, 40) || "desconhecido";
const POSITIONS = ["nav", "menu", "hero", "match", "plans_annual", "plans_monthly", "final", "sticky", "faq"];
export const trackFunnel = onCall({ cors: true }, async (req) => {
  const field = FUNNEL_STEPS[str(req.data?.step, 20)];
  if (!field) throw new HttpsError("invalid-argument", "Etapa inválida");
  const content = key(req.data?.utm_content);
  const patch: Record<string, unknown> = {
    [field]: FV.increment(1),
    [`${field}ByContent`]: { [content]: FV.increment(1) },
    updatedAt: FV.serverTimestamp(),
  };
  const pos = str(req.data?.position, 20);
  if (field === "ctaClicks" && POSITIONS.includes(pos)) patch.ctaByPosition = { [pos]: FV.increment(1) };
  if (field === "signupInvalid") {
    const fs = str(req.data?.detail, 60).split(",").filter((f) => SIGNUP_FIELDS.includes(f));
    if (fs.length) patch.invalidByField = Object.fromEntries(fs.map((f) => [f, FV.increment(1)]));
  }
  if (field === "signupErrors") patch.errorsByCode = { [errKey(req.data?.detail)]: FV.increment(1) };
  await db().doc(`trackingDaily/${today()}`).set(patch, { merge: true });
  return { ok: true };
});

/** Cadastro e clique de pagar: guarda fbp/fbc/UTMs/URL/IP/user agent e o consentimento. */
export const trackAttribution = onCall(async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login");
  const d = req.data || {};
  const stage = d.stage === "checkout" ? "checkout" : "signup";
  const consent = d.consent === "granted" ? "granted" : d.consent === "denied" ? "denied" : null;
  const snap: Record<string, unknown> = {
    fbp: str(d.fbp, 120) || null,
    fbc: str(d.fbc, 300) || null,
    utm: pickUtm(d.utm),
    landingUrl: str(d.landingUrl, 500) || null,
    pageUrl: str(d.pageUrl, 500) || null,
    userAgent: clientUa(req),
    ip: clientIp(req),
    at: FV.serverTimestamp(),
  };
  if (stage === "checkout") { snap.plan = str(d.plan, 40) || null; snap.provider = str(d.provider, 20) || null; snap.value = Number(d.value) || null; }
  const ref = db().doc(`trackingProfiles/${req.auth.uid}`);
  const patch: Record<string, unknown> = { [stage]: snap, updatedAt: FV.serverTimestamp() };
  if (consent) { patch.consent = consent; patch.consentAt = FV.serverTimestamp(); }
  await ref.set(patch, { merge: true });
  // funil: no máximo 1 cadastro por usuário; checkouts contam cada clique, por dia
  const utmContent = key((snap.utm as any).utm_content || (await ref.get()).data()?.signup?.utm?.utm_content);
  if (stage === "signup") {
    await db().doc(`trackingEvents/signup_${req.auth.uid}`).set({ type: "signup", uid: req.auth.uid, utmContent, at: FV.serverTimestamp() }, { merge: false });
  } else {
    await db().doc(`trackingEvents/checkout_${req.auth.uid}_${today()}`).set({ type: "checkout", uid: req.auth.uid, utmContent, plan: snap.plan, provider: snap.provider, at: FV.serverTimestamp() });
  }
  return { ok: true };
});

// ─── Purchase ────────────────────────────────────────────────────────────────
const PURCHASE_RESULTS = ["applied", "pending_user", "unmatched_plan"];
const safeId = (s: string) => s.replace(/[\/.#$\[\]]/g, "_").slice(0, 400);

function eventIdFor(b: any): string {
  // Lastlink: PaymentId (ID da transação). Olimpo: a consulta não traz o ID da transação → recorrência + hora do pagamento.
  if (b.externalPaymentId) return `${b.provider}_${b.externalPaymentId}`;
  return `${b.provider}_${b.externalSubscriptionId || "sem_assinatura"}_${ms(b.occurredAt)}`;
}

/** Primeira compra aprovada → metaEvents/{event_id}. Renovação, Pix pendente, teste e duplicado não entram. */
export const metaOnBillingEvent = onDocumentWritten({ document: "billingEvents/{id}", secrets: [META_CAPI_TOKEN] }, async (e) => {
  const b = e.data?.after?.data();
  if (!b || b.isTest || b.type !== "PAYMENT_APPROVED" || !PURCHASE_RESULTS.includes(b.result)) return;
  // conversão do teste de 48 h por convite (marca só uma vez)
  if (b.uid) await markInviteConversion(b.uid, b.planId || null, Number(b.amount) || 0).catch(() => undefined);
  const eventId = eventIdFor(b);
  const ref = db().collection("metaEvents").doc(safeId(eventId));
  const uid = b.uid || null;
  const profile = uid ? (await db().doc(`trackingProfiles/${uid}`).get()).data() : null;
  const user = uid ? (await db().doc(`users/${uid}`).get()).data() : null;
  const utm = profile?.checkout?.utm && Object.keys(profile.checkout.utm).length ? profile.checkout.utm
    : profile?.signup?.utm && Object.keys(profile.signup.utm).length ? profile.signup.utm
    : pickUtm(user?.acquisition || b.utm || {});
  const occurred = b.occurredAt?.toDate ? b.occurredAt.toDate() : new Date();
  // 26/12/2026: Purchase é enviado para toda venda confirmada, sem depender do aceite de cookies.
  // Compra sem conta vinculada (ex.: LastLink com outro e-mail) vai só com e-mail/telefone do comprador.
  const linked = !!uid;
  try {
    await ref.create({
      eventId, billingEventId: e.params.id, uid, provider: b.provider, planId: b.planId || null,
      value: Number(b.amount) || 0, currency: b.currency || "BRL", eventTime: TS.fromDate(occurred),
      utm, utmContent: key(utm.utm_content),
      status: "pending", linked,
      note: linked ? null : "Compra sem conta no Lyvo com este e-mail (não associada): enviada só com e-mail/telefone do comprador",
      attempts: 0, nextAttemptAt: TS.now(), createdAt: FV.serverTimestamp(),
    });
  } catch (err: any) {
    if (!(Number(err?.code) === 6 || /already exists/i.test(String(err?.message)))) throw err;
    // já registrado: uma vez por transação. Exceção: pagou antes de criar a conta (sem uid) e agora a conta existe
    const cur = (await ref.get()).data();
    if (!(cur && !cur.uid && uid)) return;
    // a conta apareceu depois: vincula (painel/UTMs); se ainda não foi aceito, reenvia já com fbp/fbc/IP da conta
    await ref.update({ uid, linked: true, utm, utmContent: key(utm.utm_content), note: null,
      ...(cur.status === "sent" ? {} : { status: "pending", nextAttemptAt: TS.now() }) });
  }
  await attempt(ref, await getConfig(), false);
});

/** Monta os dados a partir do registro + cadastro (nada é guardado em duplicidade no metaEvents). */
async function buildFor(m: any) {
  const b = (await db().doc(`billingEvents/${m.billingEventId}`).get()).data() || {};
  const profile = m.uid ? (await db().doc(`trackingProfiles/${m.uid}`).get()).data() || {} : {};
  const user = m.uid ? (await db().doc(`users/${m.uid}`).get()).data() || {} : {};
  const src = profile.checkout?.ip ? profile.checkout : profile.signup || {};
  return buildPurchase({
    eventId: m.eventId,
    eventTime: m.eventTime.toDate(),
    value: m.value,
    currency: m.currency,
    planId: m.planId,
    orderId: b.externalPaymentId || b.externalSubscriptionId || null,
    eventSourceUrl: profile.checkout?.pageUrl || profile.signup?.landingUrl || SITE,
    email: b.email || user.email || null,
    phone: b.phone || user.phone || null,
    uid: m.uid,
    fbp: profile.checkout?.fbp || profile.signup?.fbp || user.attribution?.fbp || null,
    fbc: profile.checkout?.fbc || profile.signup?.fbc || user.attribution?.fbc || null,
    ip: src.ip || null,
    userAgent: src.userAgent || user.attribution?.userAgent || null,
  });
}

async function attempt(ref: FirebaseFirestore.DocumentReference, cfg: TrackingConfig, manual: boolean) {
  const m = (await ref.get()).data();
  if (!m || m.status === "sent") return { status: m?.status || "missing" };
  if (Date.now() - m.eventTime.toMillis() > MAX_AGE_MS - 3600e3) {
    await ref.update({ status: "expired", nextAttemptAt: null, note: "Passou de 7 dias: a Meta recusa" });
    return { status: "expired" };
  }
  if (!cfg.enabled || (cfg.testMode && !manual)) {
    await ref.update({ note: !cfg.enabled ? "Rastreio desligado no painel" : "Modo de teste: compras reais aguardam", nextAttemptAt: TS.fromMillis(Date.now() + 15 * 60e3) });
    return { status: "pending" };
  }
  const event = await buildFor(m);
  const testCode = cfg.testMode ? cfg.testEventCode : null;
  const r = await sendEvents(META_CAPI_TOKEN.value(), [event], testCode);
  const attempts = (m.attempts || 0) + 1;
  await ref.update({
    status: r.ok ? (testCode ? "test_sent" : "sent") : "failed",
    attempts, lastAttemptAt: FV.serverTimestamp(),
    nextAttemptAt: r.ok ? null : TS.fromMillis(Date.now() + backoffMs(attempts)),
    response: { status: r.status, body: r.body }, payloadPreview: redact(event),
    note: r.ok ? null : String(r.body?.error?.message || r.body?.error?.error_user_msg || "Falha no envio").slice(0, 300),
    ...(r.ok ? { sentAt: FV.serverTimestamp() } : {}),
  });
  return { status: r.ok ? "sent" : "failed", response: r.body };
}

export const metaRetry = onSchedule({ schedule: "every 15 minutes", secrets: [META_CAPI_TOKEN], timeoutSeconds: 120 }, async () => {
  const cfg = await getConfig();
  // só índice simples: registros encerrados (enviado, ignorado, expirado) ficam com nextAttemptAt = null e não voltam aqui
  const due = await db().collection("metaEvents").where("nextAttemptAt", "<=", TS.now()).limit(100).get();
  for (const d of due.docs) {
    if (!["pending", "failed"].includes(d.data().status)) { await d.ref.update({ nextAttemptAt: null }); continue; }
    try { await attempt(d.ref, cfg, false); } catch (e: any) { await d.ref.update({ note: `erro interno: ${String(e?.message || e).slice(0, 200)}` }); }
  }
});

// ─── painel ──────────────────────────────────────────────────────────────────
export const adminTracking = onCall({ secrets: [META_CAPI_TOKEN], timeoutSeconds: 60 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login");
  if (!isAdmin(req)) throw new HttpsError("permission-denied", "Acesso restrito a administradores");
  const d = req.data || {};
  switch (d.action) {
    case "getConfig": return { ...(await getConfig()), pixelId: PIXEL_ID, graphVersion: GRAPH_VERSION };
    case "saveConfig": {
      const c = { enabled: d.enabled === true, testMode: d.testMode !== false, testEventCode: str(d.testEventCode, 40) };
      await CONFIG().set({ ...c, updatedAt: FV.serverTimestamp(), updatedBy: req.auth.token.email || req.auth.uid });
      return c;
    }
    case "summary": {
      const from = str(d.from, 10) || today(); const to = str(d.to, 10) || today();
      const fromTs = TS.fromDate(new Date(`${from}T00:00:00-03:00`)); const toTs = TS.fromDate(new Date(`${to}T23:59:59-03:00`));
      type R = { visits: number; ctaClicks: number; signupOpens: number; signupStarts: number; planViews: number; signups: number; checkouts: number; purchases: number; sent: number; noConsent: number; unmatched: number; otherPending: number; revenue: number };
      const zero = (): R => ({ visits: 0, ctaClicks: 0, signupOpens: 0, signupStarts: 0, planViews: 0, signups: 0, checkouts: 0, purchases: 0, sent: 0, noConsent: 0, unmatched: 0, otherPending: 0, revenue: 0 });
      const rows: Record<string, R> = {};
      const row = (k: string) => (rows[k] ||= zero());
      const positions: Record<string, number> = {};
      const invalidByField: Record<string, number> = {};
      const errorsByCode: Record<string, number> = {};
      const sends = { signupSubmits: 0, signupInvalid: 0, signupErrors: 0, signupOk: 0 };
      const days = await db().collection("trackingDaily").where(admin.firestore.FieldPath.documentId(), ">=", from).where(admin.firestore.FieldPath.documentId(), "<=", to).get();
      days.docs.forEach((x) => {
        const v = x.data();
        Object.entries(v.visitsByContent || {}).forEach(([k, n]) => { row(k).visits += Number(n) || 0; });
        (["ctaClicks", "signupOpens", "signupStarts", "planViews"] as const).forEach((f) => {
          Object.entries(v[`${f}ByContent`] || {}).forEach(([k, n]) => { row(k)[f] += Number(n) || 0; });
        });
        Object.entries(v.ctaByPosition || {}).forEach(([k, n]) => { positions[k] = (positions[k] || 0) + (Number(n) || 0); });
        Object.entries(v.invalidByField || {}).forEach(([k, n]) => { invalidByField[k] = (invalidByField[k] || 0) + (Number(n) || 0); });
        Object.entries(v.errorsByCode || {}).forEach(([k, n]) => { errorsByCode[k] = (errorsByCode[k] || 0) + (Number(n) || 0); });
        (Object.keys(sends) as (keyof typeof sends)[]).forEach((f) => { sends[f] += Number(v[f]) || 0; });
        // visitas gravadas antes da correção (campo literal "visitsByContent.<utm_content>")
        Object.entries(v).forEach(([k, n]) => { if (k.startsWith("visitsByContent.")) row(k.slice(16)).visits += Number(n) || 0; });
      });
      const evs = await db().collection("trackingEvents").where("at", ">=", fromTs).where("at", "<=", toTs).get();
      evs.docs.forEach((x) => { const v = x.data(); if (v.type === "signup") row(v.utmContent).signups++; else if (v.type === "checkout") row(v.utmContent).checkouts++; });
      const buys = await db().collection("metaEvents").where("eventTime", ">=", fromTs).where("eventTime", "<=", toTs).get();
      // todas as compras pagas contam; o envio à Meta é separado
      buys.docs.forEach((x) => {
        const v = x.data(); const r = row(v.utmContent);
        r.purchases++; r.revenue += Number(v.value) || 0;
        if (v.status === "sent") r.sent++;
        else if (v.status === "skipped") r.noConsent++;
        else if (v.status === "unmatched") r.unmatched++;
        else r.otherPending++;
      });
      const total = Object.values(rows).reduce((a, r) => { (Object.keys(a) as (keyof R)[]).forEach((k) => { a[k] += r[k]; }); return a; }, zero());
      return { from, to, total, positions, sends, invalidByField, errorsByCode, byContent: Object.entries(rows).map(([utmContent, r]) => ({ utmContent, ...r })).sort((a, b) => b.purchases - a.purchases || b.signups - a.signups || b.visits - a.visits) };
    }
    case "purchases": {
      const s = await db().collection("metaEvents").orderBy("createdAt", "desc").limit(Math.min(Number(d.limit) || 300, 1000)).get();
      const now = Date.now();
      return s.docs.map((x) => {
        const v = x.data();
        // alerta: venda paga sem Purchase aceito há mais de 1 h
        const late = v.status === "unmatched" || (["pending", "failed", "expired", "skipped"].includes(v.status) && (ms(v.createdAt) || now) < now - 3600e3);
        return { id: x.id, eventId: v.eventId, provider: v.provider, planId: v.planId, value: v.value, currency: v.currency,
          eventTime: ms(v.eventTime), createdAt: ms(v.createdAt), sentAt: ms(v.sentAt), status: v.status, attempts: v.attempts || 0,
          note: v.note || null, response: v.response || null, payloadPreview: v.payloadPreview || null, utm: v.utm || {}, alert: late, linked: v.linked !== false && !!v.uid };
      });
    }
    case "resend": {
      const ref = db().collection("metaEvents").doc(safeId(str(d.id, 400)));
      const m = (await ref.get()).data();
      if (!m) throw new HttpsError("not-found", "Registro não encontrado");
      if (m.status === "sent") return { status: "sent", note: "Já aceito pela Meta" };
      if ((m.status === "skipped" || m.status === "unmatched") && d.force !== true) return { status: m.status, note: m.note };
      if (m.status === "skipped" || m.status === "unmatched") await ref.update({ status: "pending", nextAttemptAt: TS.now() });
      return attempt(ref, await getConfig(), true);
    }
    case "sendTest": {
      const cfg = await getConfig();
      if (!cfg.testEventCode) throw new HttpsError("failed-precondition", "Preencha o test_event_code no painel");
      const event = buildPurchase({
        eventId: `teste_${Date.now()}`, eventTime: new Date(), value: 197.9, currency: "BRL", planId: "annual", orderId: `teste_${Date.now()}`,
        eventSourceUrl: SITE, email: req.auth.token.email || null, phone: null, uid: req.auth.uid,
        fbp: str(d.fbp, 120) || null, fbc: null, ip: clientIp(req), userAgent: clientUa(req),
      });
      const r = await sendEvents(META_CAPI_TOKEN.value(), [event], cfg.testEventCode);
      return { ok: r.ok, status: r.status, response: r.body, payload: redact(event) };
    }
    default: throw new HttpsError("invalid-argument", `Ação desconhecida: ${d.action}`);
  }
});

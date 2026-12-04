// Teste de ponta a ponta do WhatsApp com Firestore, Meta e Gemini simulados.
// Fluxo: webhook (assinatura) → waInbound → processor → lançamentos + respostas.
const path = require("path");
const crypto = require("crypto");
const Module = require("module");
const LIB = path.resolve(__dirname, "..", "lib");

// ── Firestore em memória ─────────────────────────────────────────────────────
const store = new Map(); // path -> data
let autoId = 0;
const SERVER_TS = { __ts: true };
const INC = (n) => ({ __inc: n });
const DEL = { __del: true };
const tsNow = () => ({ toMillis: () => Date.now(), toDate: () => new Date() });
function getPath(o, p) { return p.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o); }
function merge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && v.__inc !== undefined) target[k] = (Number(target[k]) || 0) + v.__inc;
    else if (v && v.__ts) target[k] = tsNow();
    else if (v && v.__del) delete target[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && !v.toMillis) { target[k] = target[k] && typeof target[k] === "object" ? target[k] : {}; merge(target[k], v); }
    else target[k] = v;
  }
  return target;
}
function deep(o) { if (Array.isArray(o)) return o.map(deep); if (o && typeof o === 'object' && !o.toMillis) return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)])); return o; }
function clean(src) { return merge({}, src); }
function snap(p) {
  const data = store.get(p);
  return { id: p.split("/").pop(), exists: !!data, ref: docRef(p), data: () => (data ? deep(data) : undefined), get: (f) => (data ? getPath(data, f) : undefined) };
}
function docRef(p) {
  return {
    id: p.split("/").pop(), path: p,
    get: async () => snap(p),
    set: async (d, o) => { store.set(p, o?.merge ? merge(store.get(p) || {}, d) : clean(d)); },
    update: async (d) => { if (!store.has(p)) throw new Error("no doc " + p); const cur = store.get(p); for (const [k, v] of Object.entries(d)) { if (k.includes(".")) { const ks = k.split("."); let o = cur; ks.slice(0, -1).forEach((x) => (o = o[x] = o[x] || {})); merge(o, { [ks.at(-1)]: v }); } else merge(cur, { [k]: v }); } },
    create: async (d) => { if (store.has(p)) { const e = new Error("exists"); e.code = 6; throw e; } store.set(p, clean(d)); },
    delete: async () => { store.delete(p); },
    collection: (c) => colRef(`${p}/${c}`),
  };
}
function colRef(c, filters = [], lim = 0) {
  const q = {
    doc: (id) => docRef(`${c}/${id || "auto" + ++autoId}`),
    add: async (d) => { const r = docRef(`${c}/auto${++autoId}`); await r.set(d); return r; },
    where: (f, op, v) => colRef(c, [...filters, [f, op, v]], lim),
    limit: (n) => colRef(c, filters, n),
    get: async () => {
      let docs = [...store.keys()].filter((k) => k.startsWith(c + "/") && k.split("/").length === c.split("/").length + 1).map(snap);
      docs = docs.filter((s) => filters.every(([f, op, v]) => { const x = s.get(f); return op === "==" ? x === v : op === ">" ? (x?.toMillis?.() ?? x) > (v?.toMillis?.() ?? v) : true; }));
      if (lim) docs = docs.slice(0, lim);
      return { docs, empty: !docs.length, size: docs.length };
    },
    count: () => ({ get: async () => ({ data: () => ({ count: (store.size) }) }) }),
  };
  return q;
}
const firestore = () => ({
  collection: (c) => colRef(c), doc: (p) => docRef(p),
  batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => r.set(d, o)), update: (r, d) => ops.push(() => r.update(d)), delete: (r) => ops.push(() => r.delete()), commit: async () => { for (const o of ops) await o(); } }; },
});
firestore.FieldValue = { increment: INC, serverTimestamp: () => SERVER_TS, delete: () => DEL };
firestore.Timestamp = { now: tsNow, fromMillis: (ms) => ({ toMillis: () => ms, toDate: () => new Date(ms) }), fromDate: (d) => ({ toMillis: () => d.getTime(), toDate: () => d }) };
const fakeAdmin = { firestore, initializeApp: () => {} };

// ── Gemini simulado: devolve a próxima resposta da fila ──────────────────────
const aiQueue = [];
const fakeGenai = { GoogleGenAI: class { constructor() { this.models = { generateContent: async (req) => { const r = aiQueue.shift(); fakeGenai.lastReq = req; return { text: JSON.stringify(r), usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 80 } }; } }; } }, Type: new Proxy({}, { get: (_, k) => k }) };

const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
  if (req === "firebase-admin") return fakeAdmin;
  if (req === "@google/genai") return fakeGenai;
  return origLoad.apply(this, arguments);
};

// ── Meta simulada ────────────────────────────────────────────────────────────
const sent = [];
global.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.includes("/messages")) { const b = JSON.parse(init.body); sent.push(b); return { ok: true, json: async () => ({ messages: [{ id: "out" + sent.length }] }) }; }
  if (url.includes("graph.facebook.com/v23.0/MEDIA1")) return { ok: true, json: async () => ({ url: "https://lookaside/media1", mime_type: "audio/ogg; codecs=opus", file_size: 1000 }) };
  if (url.includes("lookaside/media1")) return { ok: true, arrayBuffer: async () => Buffer.from("OGGDATA") };
  throw new Error("fetch inesperado " + url);
};

Object.assign(process.env, { WA_TOKEN: "t", WA_APP_SECRET: "appsecret", WA_VERIFY_TOKEN: "verify", WA_PHONE_ID: "PHONE", GEMINI_API_KEY: "g", GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "y" });

const { whatsappWebhook } = require(path.join(LIB, "whatsapp/webhook.js"));
const { whatsappProcess } = require(path.join(LIB, "whatsapp/processor.js"));

let ok = true;
const check = (c, m) => { console.log(c ? "✓" : "✗", m); if (!c) ok = false; };

async function webhook(body, sign = true) {
  const raw = Buffer.from(JSON.stringify(body));
  const sig = "sha256=" + crypto.createHmac("sha256", "appsecret").update(raw).digest("hex");
  let status = 0, out = "";
  const req = { method: "POST", rawBody: raw, body, get: (h) => (h === "x-hub-signature-256" ? (sign ? sig : "sha256=bad") : undefined), query: {}, headers: {} };
  const res = { status: (s) => { status = s; return res; }, send: (x) => { out = x; return res; } };
  await whatsappWebhook(req, res);
  return status;
}
let n = 0;
const msg = (from, extra) => ({ entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name: "Thiago" } }], messages: [{ id: "wamid." + ++n, from, timestamp: String(Math.floor(Date.now() / 1000)), ...extra }] } }] }] });
async function deliver(body) {
  const st = await webhook(body);
  const id = body.entry[0].changes[0].value.messages[0].id;
  const data = store.get(`waInbound/${id}`);
  if (data && data.status === "new") await whatsappProcess.run({ data: { ref: docRef(`waInbound/${id}`), data: () => data }, params: { id } });
  return { st, id, doc: store.get(`waInbound/${id}`) };
}
const lastText = () => { const s = sent.filter((x) => !x.status).at(-1); return s?.text?.body || s?.interactive?.body?.text || ""; };
const txs = () => [...store.entries()].filter(([k]) => k.startsWith("transactions/")).map(([, v]) => v);

(async () => {
  const P = "5531999990000";
  // dados do usuário
  store.set("users/u1", { name: "Thiago Rodrigues", active: true });
  store.set("budgetLimits/b1", { uid: "u1", category: "Alimentação", monthlyLimit: 100 });
  store.set("creditCards/c1", { uid: "u1", name: "Nubank", bestPurchaseDay: 5, paidInvoices: [] });
  store.set("goals/g1", { uid: "u1", name: "Viagem", emoji: "✈️", target: 1000, saved: 100, entries: [] });
  store.set("waLinkCodes/123456", { uid: "u1", expiresAt: { toMillis: () => Date.now() + 60000 } });

  check((await webhook(msg(P, { type: "text", text: { body: "oi" } }), false)) === 401, "assinatura falsa recusada");

  let r = await deliver(msg(P, { type: "text", text: { body: "gastei 50 no mercado" } }));
  check(r.doc.status === "unlinked" && !txs().length && !sent.length, "número sem vínculo: silêncio, nada lançado");

  r = await deliver(msg(P, { type: "text", text: { body: "Vincular LYVO-123456" } }));
  check(store.get(`waLinks/${P}`)?.uid === "u1" && !store.has("waLinkCodes/123456"), "vinculou e queimou o código");
  check(lastText().includes("conectado"), "respondeu boas-vindas");

  // hasAccess pode olhar campos diferentes; garante acesso
  const eng = require(path.join(LIB, "billing/engine.js"));
  check(eng.hasAccess(store.get("users/u1")) === true || console.log("  (acesso:", store.get("users/u1"), ")"), "usuário de teste tem acesso");

  aiQueue.push({ action: "ADD_TRANSACTION", transactionDetails: { type: "EXPENSE", value: 85, description: "Mercado", category: "Alimentacao" }, responseMessage: "ok" });
  r = await deliver(msg(P, { type: "text", text: { body: "gastei 85 no mercado" } }));
  const t1 = txs().find((t) => t.description === "Mercado");
  check(t1 && t1.value === 85 && t1.category === "Alimentação" && t1.source === "WHATSAPP", "lançou despesa com categoria do usuário");
  check(sent.filter((x) => !x.status).at(-1).type === "interactive" && lastText().includes("85%"), "resposta com botão Desfazer e alerta de 80% do limite: " + JSON.stringify(lastText()));
  const undoId = sent.filter((x) => !x.status).at(-1).interactive.action.buttons[0].reply.id;

  // reenvio da Meta do mesmo webhook não duplica
  const dupBody = msg(P, { type: "text", text: { body: "gastei 85 no mercado" } });
  dupBody.entry[0].changes[0].value.messages[0].id = r.id;
  const before = sent.length; await webhook(dupBody);
  check(sent.length === before && txs().filter((t) => t.description === "Mercado").length === 1, "reenvio do mesmo wamid ignorado");

  r = await deliver(msg(P, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: undoId, title: "Desfazer" } } }));
  check(!txs().some((t) => t.description === "Mercado") && lastText().includes("Desfeito"), "Desfazer apagou o lançamento");
  r = await deliver(msg(P, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: undoId, title: "Desfazer" } } }));
  check(lastText().includes("já foi desfeito"), "Desfazer duas vezes é seguro");

  aiQueue.push({ action: "ADD_CREDIT_TRANSACTION", transactionDetails: { type: "EXPENSE", value: 600, description: "Tênis", category: "Compras", cardName: "nubank", installments: 3, date: "2026-12-04" }, responseMessage: "ok" });
  r = await deliver(msg(P, { type: "text", text: { body: "comprei um tênis de 600 no nubank em 3x" } }));
  const ten = txs().filter((t) => t.description.startsWith("Tênis"));
  check(ten.length === 3 && ten[0].value === 200 && ten[0].billingMonth === "2026-12" && ten[2].billingMonth === "2027-02", "cartão parcelado em 3 faturas: " + ten.map((t) => t.billingMonth));

  aiQueue.push({ action: "GOAL", goalDetails: { goalName: "viagem", amount: 200, operation: "DEPOSIT" }, responseMessage: "ok" });
  r = await deliver(msg(P, { type: "audio", audio: { id: "MEDIA1", mime_type: "audio/ogg; codecs=opus" } }));
  check(store.get("goals/g1").saved === 300 && lastText().includes("30%"), "áudio → guardou na meta: " + lastText().replace(/\n/g, " | "));
  check(fakeGenai.lastReq.contents[0].parts.some((p) => p.inlineData?.mimeType === "audio/ogg"), "áudio enviado à IA como audio/ogg");

  aiQueue.push({ action: "QUERY", queryDetails: { intent: "SPENDING" }, responseMessage: "..." });
  r = await deliver(msg(P, { type: "text", text: { body: "quanto gastei este mês?" } }));
  check(r.doc.status === "ok" && /R\$/.test(lastText()), "pergunta respondida: " + lastText().split("\n")[0]);

  aiQueue.push({ action: "ADD_EVENT", eventDetails: { title: "Dentista", date: "2026-12-05", time: "14:00" }, responseMessage: "ok" });
  r = await deliver(msg(P, { type: "text", text: { body: "dentista amanhã 14h" } }));
  const ev = [...store.entries()].find(([k, v]) => k.startsWith("events/") && v.title === "Dentista")?.[1];
  check(ev && ev.dateTime === "2026-12-05T17:00:00.000Z" && lastText().includes("14:00"), "evento no horário de Brasília: " + ev?.dateTime);
  const replies = () => sent.filter((x) => !x.status).length; const s0 = replies();
  r = await deliver(msg(P, { type: "text", text: { body: "Oi" } }));
  check(r.doc.status === "help" && replies() === s0 + 1 && lastText().includes("Oi, Thiago"), "oi → ajuda sem gastar IA");

  aiQueue.push({ action: "ADD_TRANSACTION", transactionDetails: { type: "EXPENSE", value: 0 }, responseMessage: "ok" });
  r = await deliver(msg(P, { type: "text", text: { body: "gastei no mercado" } }));
  check(lastText().includes("Qual foi o valor"), "sem valor: pergunta o valor");

  // mensagem velha não responde
  const old = msg(P, { type: "text", text: { body: "gastei 10" } });
  old.entry[0].changes[0].value.messages[0].timestamp = String(Math.floor(Date.now() / 1000) - 3600);
  r = await deliver(old);
  check(r.doc.status === "stale", "mensagem de 1h atrás ignorada");

  // acesso expirado
  store.get("users/u1").blocked = true;
  r = await deliver(msg(P, { type: "text", text: { body: "gastei 30" } }));
  check(r.doc.status === "no_access" && lastText().includes("expirou"), "sem acesso: avisa e não lança");

  console.log(ok ? "\nTUDO OK" : "\nFALHOU");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });

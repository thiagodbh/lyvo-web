// API de Conversões da Meta: montagem e envio do Purchase. Funções puras aqui (testáveis sem Firebase).
// Versão conferida na doc oficial em 23/12/2026: Graph API v27.0 (lançada em 04/11/2026).

import * as crypto from "crypto";

export const GRAPH_VERSION = "v27.0";
export const PIXEL_ID = "1514829287274616";
export const MAX_AGE_MS = 7 * 864e5; // a Meta recusa eventos com mais de 7 dias

export const sha256 = (s: string) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

export function normEmail(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

/** Telefone só com dígitos e com DDI. Números brasileiros (10/11 dígitos) ganham 55. */
export function normPhone(v: unknown): string | null {
  let d = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return null;
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d.length >= 12 && d.length <= 15 ? d : null;
}

export interface PurchaseInput {
  eventId: string;
  eventTime: Date;
  value: number;
  currency: string;
  planId: string | null;
  orderId: string | null;
  eventSourceUrl: string;
  email: string | null;
  phone: string | null;
  uid: string | null;
  fbp: string | null;
  fbc: string | null;
  ip: string | null;
  userAgent: string | null;
}

function originOnly(u?: string): string | undefined {
  if (!u) return undefined;
  try { return new URL(u).origin + "/"; } catch { return undefined; }
}

/** Monta o evento. Só identificadores (com hash) e dados da compra — nada de renda, gastos, mensagens ou CPF. */
export function buildPurchase(p: PurchaseInput) {
  const em = normEmail(p.email);
  const ph = normPhone(p.phone);
  const user_data: Record<string, unknown> = {};
  if (em) user_data.em = [sha256(em)];
  if (ph) user_data.ph = [sha256(ph)];
  if (p.uid) user_data.external_id = [sha256(p.uid)];
  if (p.fbp) user_data.fbp = p.fbp;
  if (p.fbc) user_data.fbc = p.fbc;
  if (p.ip) user_data.client_ip_address = p.ip;
  if (p.userAgent) user_data.client_user_agent = p.userAgent;
  const custom_data: Record<string, unknown> = {
    currency: (p.currency || "BRL").toUpperCase(),
    value: Math.round(p.value * 100) / 100,
  };
  if (p.planId) { custom_data.content_ids = [p.planId]; custom_data.content_type = "product"; custom_data.content_name = p.planId; }
  if (p.orderId) custom_data.order_id = p.orderId;
  return {
    event_name: "Purchase",
    event_time: Math.floor(p.eventTime.getTime() / 1000),
    event_id: p.eventId,
    action_source: "website",
    // o Pixel está na categoria "Serviço financeiro" (configuração básica da Meta): nada depois do domínio
    event_source_url: originOnly(p.eventSourceUrl),
    user_data,
    custom_data,
  };
}

/** Para mostrar no painel sem expor hash/IP inteiros. */
export function redact(event: any) {
  const u = event?.user_data || {};
  return {
    ...event,
    user_data: Object.fromEntries(Object.entries(u).map(([k, v]) => [k,
      k === "client_user_agent" ? String(v).slice(0, 40) + "…" :
      k === "client_ip_address" ? String(v).replace(/(\d+)$|([0-9a-f]+)$/i, "x") :
      Array.isArray(v) ? v.map((h) => String(h).slice(0, 10) + "…") : String(v).slice(0, 14) + "…"])),
  };
}

type Fetcher = (url: string, init: any) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
let fetcher: Fetcher = (u, i) => fetch(u, i) as any;
export const __setFetcher = (f: Fetcher) => { fetcher = f; };

export interface SendResult { ok: boolean; status: number; body: any; }

/** Envia um lote. O token vai no corpo (não na URL) para não aparecer em logs de requisição. */
export async function sendEvents(token: string, events: any[], testEventCode?: string | null): Promise<SendResult> {
  if (!token) return { ok: false, status: 0, body: { error: { message: "META_CAPI_TOKEN não configurado" } } };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const body: Record<string, unknown> = { data: events, access_token: token };
    if (testEventCode) body.test_event_code = testEventCode;
    const res = await fetcher(`https://graph.facebook.com/${GRAPH_VERSION}/${PIXEL_ID}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json: any; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 500) }; }
    // nunca devolve nada que contenha o token
    return { ok: res.ok && !json?.error, status: res.status, body: scrub(json, token) };
  } catch (e: any) {
    return { ok: false, status: 0, body: { error: { message: e?.name === "AbortError" ? "Tempo esgotado" : String(e?.message || e) } } };
  } finally {
    clearTimeout(t);
  }
}

function scrub(o: any, token: string): any {
  try { return JSON.parse(JSON.stringify(o).split(token).join("[token]")); } catch { return o; }
}

/** Próxima tentativa: 5 min, 10, 20, 40… até 6 h. */
export const backoffMs = (attempts: number) => Math.min(5 * 60e3 * 2 ** Math.max(0, attempts - 1), 6 * 3600e3);

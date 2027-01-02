// Pixel da Meta — só em páginas públicas (landing, cadastro) e no clique de pagar.
// Nunca carrega nem envia nada dentro do app logado (chat, finanças, agenda).
// - autoConfig desligado: o Pixel não coleta cliques/metadados da página sozinho
// - disablePushState: num app de página única, troca de tela não vira PageView automático
// - sem correspondência avançada: nenhum e-mail/telefone vai pelo navegador
// - carrega em toda visita às páginas públicas (decisão de 26/12/2026: marcação independente de cookies)
// Purchase NUNCA sai daqui: vai só pelo servidor, quando o gateway confirma o pagamento.

import { getFunctions, httpsCallable } from 'firebase/functions';
import { clarityEvent } from './clarity';
import { getAcquisition } from './acquisition';
import './firebase';

export const PIXEL_ID = '1514829287274616';
const CONSENT_KEY = 'lyvo_consent_ads_v1';
const VISIT_KEY = 'lyvo_visit_day_v1';

export type Consent = 'granted' | 'denied' | null;

export function getConsent(): Consent {
  try { const v = localStorage.getItem(CONSENT_KEY); return v === 'granted' || v === 'denied' ? v : null; } catch { return null; }
}
export function setConsent(v: 'granted' | 'denied') {
  try { localStorage.setItem(CONSENT_KEY, v); } catch { /* */ }
  window.dispatchEvent(new CustomEvent('lyvo-consent', { detail: v }));
}

let loaded = false;
function load(): boolean {
  if (loaded) return true;
  const w = window as any;
  if (!w.fbq) {
    const n: any = function (...args: any[]) { n.callMethod ? n.callMethod.apply(n, args) : n.queue.push(args); };
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    w.fbq = n; w._fbq = n;
    w.fbq.disablePushState = true;
    const s = document.createElement('script');
    s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }
  w.fbq('set', 'autoConfig', false, PIXEL_ID);
  w.fbq('init', PIXEL_ID); // sem 3º argumento = sem correspondência avançada
  loaded = true;
  return true;
}

const newId = (p: string) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function track(event: string, params?: Record<string, unknown>) {
  if (!load()) return;
  (window as any).fbq('track', event, params || {}, { eventID: newId(event) });
}

let pageViewSent = false;
/** Evita duplicar evento ao reabrir modal, voltar à página ou dar refresh na mesma sessão. */
function once(key: string): boolean {
  try {
    const k = `lyvo_px_${key}`;
    if (sessionStorage.getItem(k)) return false;
    sessionStorage.setItem(k, '1');
    return true;
  } catch { return true; }
}
const canTrack = () => true;

function trackCustom(event: string, params?: Record<string, unknown>) {
  if (!load()) return;
  (window as any).fbq('trackCustom', event, params || {}, { eventID: newId(event) });
}

/** Funil próprio (painel → Rastreio): no máx. 1 de cada etapa por sessão. Falha silenciosa. */
function funnel(step: 'cta' | 'open' | 'start' | 'plans', extra: Record<string, string> = {}) {
  if (!once(`f_${step}`)) return;
  sendFunnel(step, extra);
}
function sendFunnel(step: string, extra: Record<string, string> = {}) {
  clarityEvent(`funil_${step}`);
  try { httpsCallable(getFunctions(), 'trackFunnel')({ step, utm_content: currentUtmContent(), ...extra }).catch(() => {}); } catch { /* */ }
}
/** utm_content do anúncio desta visita (o da URL vence o 1º toque guardado). */
export function currentUtmContent(): string {
  try { return new URLSearchParams(location.search).get('utm_content') || getAcquisition().utm_content || ''; } catch { return ''; }
}

/** Landing page aberta (só deslogado). Uma vez por sessão: refresh não duplica. */
export function trackPageView() { if (pageViewSent || !once('pageview')) { pageViewSent = true; load(); return; } if (load()) { (window as any).fbq('track', 'PageView'); pageViewSent = true; } }
/** Seção de planos apareceu na tela (ViewContent + PlanView). Uma vez por sessão. */
export function trackViewContent() {
  if (once('viewcontent')) track('ViewContent', { content_type: 'product', content_ids: ['annual', 'monthly'], content_name: 'Planos Lyvo' });
  if (once('planview')) trackCustom('PlanView');
  funnel('plans');
}
export type CtaPosition = 'nav' | 'menu' | 'hero' | 'match' | 'plans_annual' | 'plans_monthly' | 'final' | 'sticky' | 'faq';
/** Clique num CTA de compra, com a posição. 1 por posição por sessão. */
// Pixel em "Serviço financeiro" (configuração básica): a Meta descarta parâmetros personalizados.
// A posição, a origem e os erros ficam no funil próprio (painel → Rastreio); para a Meta vai só o nome do evento.
export function trackCTAClick(position: CtaPosition) {
  if (once(`cta_${position}`)) trackCustom('CTAClick');
  funnel('cta', { position });
}
/** Abriu o modal de cadastro (CadastroOpen + Lead, que já existia). 1 por sessão. */
export function trackCadastroOpen(position?: string) {
  void position;
  if (once('cadastro_open')) trackCustom('CadastroOpen');
  if (once('lead')) track('Lead', { content_name: 'Cadastro Lyvo' });
  funnel('open');
}
/** Começou a preencher o cadastro (1º campo tocado). 1 por sessão. */
export function trackCadastroStart() {
  if (once('cadastro_start')) trackCustom('CadastroStart');
  funnel('start');
}
/** Escolheu/trocou o plano (card de planos ou troca no modal). 1 por plano por sessão. */
export function trackPlanSelect(planId: string, value: number, source: string) {
  void source;
  if (once(`plan_select_${planId}`)) trackCustom('PlanSelect', { content_ids: [planId], value, currency: 'BRL' });
}
/**
 * Cada envio do cadastro e o resultado, sem dado pessoal: 'submit' (clicou), 'invalid' (campos barrados no
 * front, com os nomes dos campos), 'error' (Firebase recusou, com o código) e 'ok'. Até 20 por sessão.
 */
export function trackSignupAttempt(outcome: 'submit' | 'invalid' | 'error' | 'ok', detail = '') {
  try {
    const k = 'lyvo_px_attempts'; const n = Number(sessionStorage.getItem(k) || 0);
    if (n >= 20) return; sessionStorage.setItem(k, String(n + 1));
  } catch { /* */ }
  if (outcome === 'submit' && once('cadastro_submit')) trackCustom('CadastroSubmit');
  sendFunnel(outcome, detail ? { detail: detail.slice(0, 60) } : {});
}
/** Conta criada de fato (depois do signUp). Uma vez por sessão. */
export function trackCompleteRegistration() { if (!canTrack() || !once('registration')) return; track('CompleteRegistration', { status: true }); }
/** Abriu o pagamento (única exceção dentro do app logado). Uma vez por plano por sessão. */
export function trackInitiateCheckout(planId: string, value: number) { if (!canTrack() || !once(`checkout_${planId}`)) return; track('InitiateCheckout', { content_ids: [planId], content_type: 'product', value, currency: 'BRL', num_items: 1 }); }

// ─── atribuição ──────────────────────────────────────────────────────────────
function cookie(name: string): string | null {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}

/** _fbc: o cookie do Pixel, ou montado a partir do fbclid (formato fb.1.<timestamp>.<fbclid>). */
function fbc(acq: Record<string, string>): string | null {
  const c = cookie('_fbc');
  if (c) return c;
  const id = acq.fbclid;
  if (!id) return null;
  const ts = Date.parse(acq.firstSeenAt || '') || Date.now();
  return `fb.1.${ts}.${id}`;
}

/** O que vai para o cadastro do usuário (sem IP: o servidor lê o IP na hora). */
export function attributionSnapshot() {
  const acq = getAcquisition();
  const utm: Record<string, string> = {};
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'].forEach((k) => { if (acq[k]) utm[k] = acq[k]; });
  return {
    fbp: cookie('_fbp'),
    fbc: fbc(acq),
    fbclid: acq.fbclid || null,
    utm,
    landingUrl: acq.landingUrl || (acq.landing ? `${location.origin}${acq.landing}` : null),
    userAgent: navigator.userAgent.slice(0, 400),
    consent: getConsent(),
  };
}

/** Envia ao servidor (que guarda IP e user agent). Falha silenciosa: rastreio nunca pode travar cadastro ou pagamento. */
export async function sendAttribution(stage: 'signup' | 'checkout', extra: Record<string, unknown> = {}) {
  try {
    const a = attributionSnapshot();
    await httpsCallable(getFunctions(), 'trackAttribution')({ stage, ...a, pageUrl: location.href.split('#')[0].slice(0, 500), ...extra });
  } catch { /* */ }
}

/** 1 visita por navegador por dia, com o utm_content (sem dado pessoal; não depende de cookie de anúncio). */
export function countVisit() {
  try {
    const d = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(VISIT_KEY) === d) return;
    localStorage.setItem(VISIT_KEY, d);
    httpsCallable(getFunctions(), 'trackVisit')({ utm_content: getAcquisition().utm_content || '' }).catch(() => {});
  } catch { /* */ }
}

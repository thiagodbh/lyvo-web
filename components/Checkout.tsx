// Checkout único do Lyvo: usado no paywall, no perfil (durante o teste) e a partir da landing.
// Planos, preços e gateways vêm de config/billing (editados no admin → Planos/Gateways).
import { useEffect, useRef, useState } from "react";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { auth, db } from "../services/firebase";
import { sendAttribution, trackInitiateCheckout } from "../services/metaPixel";
import { validateBRMobile } from "../services/validation";
import { SUPPORT_EMAIL, SUPPORT_WA_LABEL, supportWaLink } from "../services/support";

const GUARANTEE = "7 dias de garantia: não gostou, devolvemos 100%. Sem perguntas.";
/** Garantia com o caminho real do reembolso (suporte por WhatsApp ou e-mail). */
export const GUARANTEE_MECHANIC = `Em até 7 dias, se o Lyvo não servir pra você, peça reembolso pelo WhatsApp de suporte (${SUPPORT_WA_LABEL}) ou pelo e-mail ${SUPPORT_EMAIL} e devolvemos o valor pago.`;

/** Abriu o pagamento: InitiateCheckout no Pixel (com consentimento) + atribuição/IP no servidor para o Purchase. */
function markCheckout(plan: { id: string; price: number }, provider: string) {
  trackInitiateCheckout(plan.id, plan.price);
  sendAttribution("checkout", { plan: plan.id, provider, value: plan.price });
}

export type ProviderId = "olimpopay" | "lastlink" | "kiwify" | "hotmart" | "cakto";
export type PaywallPlan = {
  id: string;
  name: string;
  price: number;
  interval: string;
  installmentsText?: string;
  highlight?: boolean;
  active: boolean;
  features?: string[];
  checkout: Partial<Record<ProviderId, string>>;
};
export type BillingConfig = {
  plans: PaywallPlan[];
  providerOrder: ProviderId[];
  providers: Record<string, { enabled: boolean; mode?: "api" | "link" }>;
  trialDays?: number;
};

// Usado se config/billing ainda não existir (ou não carregar): Lastlink principal (a Olimpo Pay fica de reserva)
export const FALLBACK_BILLING: BillingConfig = {
  plans: [
    // anual em promoção de Ano Novo até 31/01/2027 (services/promo.ts); preço cheio: 197.9
    { id: "annual", name: "Plano Anual", price: 149.9, interval: "year", installmentsText: "ou até 5x no cartão", highlight: true, active: true,
      features: ["Economize mais e tenha acesso completo ao LYVO o ano inteiro."],
      checkout: { lastlink: "https://lastlink.com/p/CA05DE2CE/checkout-payment/" } },
    { id: "monthly", name: "Plano Mensal", price: 24.9, interval: "month", active: true,
      features: ["Cancele quando quiser. Sem fidelidade."],
      checkout: { lastlink: "https://lastlink.com/p/CE5BD085C/checkout-payment/" } },
  ],
  providerOrder: ["lastlink", "olimpopay"],
  providers: { olimpopay: { enabled: true, mode: "api" }, lastlink: { enabled: true, mode: "link" } },
  trialDays: 3,
};

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  olimpopay: "Olimpo Pay", lastlink: "Lastlink", kiwify: "Kiwify", hotmart: "Hotmart", cakto: "Cakto",
};
/** Quem processa o pagamento hoje (o 1º gateway do 1º plano visível), para o rodapé "Pagamento processado por…". */
export function primaryProviderLabel(cfg: BillingConfig): string {
  const plan = visiblePlans(cfg)[0];
  const r = plan ? routesFor(cfg, plan)[0] : null;
  return r ? PROVIDER_LABEL[r.provider] : "parceiro de pagamento seguro";
}

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const PER: Record<string, string> = { month: "/ mês", quarter: "/ trimestre", semester: "/ semestre", year: "/ ano", lifetime: "" };
const OLIMPO_INTERVALS = ["month", "quarter", "semester", "year"];
export const CHECKOUT_FLAG = "lyvo_checkout_started";
const INTENT_KEY = "lyvo_plan_intent";

export type Route = { provider: ProviderId; url?: string };

/** Gateways que atendem o plano, em ordem de prioridade. O 1º é o principal; os demais são fallback. */
export function routesFor(cfg: BillingConfig, plan: PaywallPlan): Route[] {
  const out: Route[] = [];
  for (const p of cfg.providerOrder) {
    if (!cfg.providers[p]?.enabled) continue;
    if (p === "olimpopay") { if (OLIMPO_INTERVALS.includes(plan.interval)) out.push({ provider: p }); continue; }
    if (plan.checkout?.[p]) out.push({ provider: p, url: plan.checkout[p] });
  }
  return out;
}

export async function loadBillingConfig(): Promise<BillingConfig> {
  try {
    const s = await getDoc(doc(db, "config", "billing"));
    if (s.exists() && Array.isArray(s.data().plans)) return { ...FALLBACK_BILLING, ...(s.data() as BillingConfig) };
  } catch { /* usa o padrão */ }
  return FALLBACK_BILLING;
}

export function useBillingConfig() {
  const [cfg, setCfg] = useState<BillingConfig>(FALLBACK_BILLING);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { loadBillingConfig().then((c) => { setCfg(c); setLoaded(true); }); }, []);
  return { cfg, loaded };
}

export const visiblePlans = (cfg: BillingConfig) =>
  cfg.plans.filter((p) => p.active && routesFor(cfg, p).length).sort((a, b) => Number(!!b.highlight) - Number(!!a.highlight));

/** Intenção de compra vinda da landing ou de link (?assinar=1 / ?plano=annual): sobrevive ao cadastro/login. */
export function setPlanIntent(planId: string) { try { sessionStorage.setItem(INTENT_KEY, planId || "any"); } catch { /* */ } }
export function takePlanIntent(): string | null {
  let v: string | null = null;
  try { v = sessionStorage.getItem(INTENT_KEY); sessionStorage.removeItem(INTENT_KEY); } catch { /* */ }
  const q = new URLSearchParams(window.location.search);
  if (!v && (q.get("assinar") || q.get("plano"))) v = q.get("plano") || "any";
  if (q.has("assinar") || q.has("plano")) {
    // limpa o link para não reabrir ao recarregar
    q.delete("assinar"); q.delete("plano");
    try { window.history.replaceState(null, "", window.location.pathname + (q.toString() ? `?${q}` : "") + window.location.hash); } catch { /* */ }
  }
  return v;
}

/** Conta é ASSINANTE (no teste, hasAccess já é true e não serve). Mesma leitura do servidor: só o webhook grava `access`. */
export function isPaidAccess(d: any, now = Date.now()): boolean {
  if (!d) return false;
  const a = d.access;
  if (!a) return d.active === true;
  const end = a.currentPeriodEnd?.toMillis ? a.currentPeriodEnd.toMillis() : Number(a.currentPeriodEnd || 0);
  return ["active", "past_due", "courtesy"].includes(a.status) && (!end || end > now);
}

/** Pede à Olimpo uma conferência (só serve para compra feita lá; falha em silêncio) e lê o que o servidor gravou. */
async function readPaid(): Promise<{ paid: boolean; doc: any }> {
  try { await httpsCallable(getFunctions(), "olimpoSyncMine", { timeout: 8000 })({}); } catch { /* Lastlink ou Olimpo fora: vale o webhook */ }
  const uid = auth.currentUser?.uid;
  if (!uid) return { paid: false, doc: null };
  const d = (await getDoc(doc(db, "users", uid))).data() || null;
  return { paid: isPaidAccess(d), doc: d };
}
/** Paywall: o acesso (pago) já foi liberado? */
export async function verifyPayment(): Promise<boolean> { return (await readPaid()).paid; }
/** Durante o teste: a conta já virou assinante? */
export async function verifyPaid(): Promise<boolean> { return (await readPaid()).paid; }

// ─── Compra por link (Lastlink): tela de espera + retorno ────────────────────
// A Lastlink não documenta redirecionamento depois do pagamento aprovado. Então:
// 1) o pagamento abre em outra aba e esta aba vira "Confirmando pagamento", que acompanha users/{uid} em tempo real;
// 2) https://www.meulyvo.com/?checkout=retorno leva à mesma tela (para pôr na entrega do produto / página de obrigado).
// O acesso é liberado SÓ pelo webhook no servidor; esta tela apenas observa. A marca fica no localStorage
// (o sessionStorage não existe em outra aba nem sobrevive ao navegador do Instagram recarregar a página).
const PENDING_KEY = "lyvo_checkout_pending_v1";
const PENDING_TTL = 6 * 3600e3;
const PENDING_EVENT = "lyvo-checkout-pending";
export type PendingCheckout = { at: number; plan?: string; url?: string; provider?: string; via?: "click" | "return"; hidden?: boolean };

export function getPendingCheckout(): PendingCheckout | null {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    if (!v?.at || Date.now() - v.at > PENDING_TTL) { localStorage.removeItem(PENDING_KEY); return null; }
    return v;
  } catch { return null; }
}
export function setPendingCheckout(p: PendingCheckout) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* */ }
  window.dispatchEvent(new CustomEvent(PENDING_EVENT));
}
export function clearPendingCheckout() {
  try { localStorage.removeItem(PENDING_KEY); } catch { /* */ }
  window.dispatchEvent(new CustomEvent(PENDING_EVENT));
}

/** ?checkout=retorno (voltou do pagamento): marca a espera e limpa a URL. Chamado uma vez ao carregar. */
export function captureCheckoutReturn(): boolean {
  const q = new URLSearchParams(window.location.search);
  if (q.get("checkout") !== "retorno") return false;
  const cur = getPendingCheckout();
  setPendingCheckout({ ...(cur || {}), at: cur?.at || Date.now(), via: cur?.via || "return", hidden: false });
  try { sessionStorage.setItem("lyvo_checkout_return", "1"); } catch { /* */ }
  q.delete("checkout");
  try { window.history.replaceState(null, "", window.location.pathname + (q.toString() ? `?${q}` : "") + window.location.hash); } catch { /* */ }
  return true;
}
/** Chegou pelo link de retorno nesta aba (para a landing pedir login com o e-mail do cadastro). */
export function cameFromCheckoutReturn(): boolean {
  try { return sessionStorage.getItem("lyvo_checkout_return") === "1"; } catch { return false; }
}

/** Checkout da Lastlink já com nome, e-mail e celular do cadastro (parâmetros documentados por ela: name, email, phone). */
export function prefillCheckoutUrl(url: string, provider: ProviderId, who: { name?: string; email?: string; phone?: string }): string {
  if (provider !== "lastlink") return url;
  try {
    const u = new URL(url);
    const add: [string, string][] = [];
    if (who.name?.trim()) add.push(["name", who.name.trim()]);
    if (who.email?.trim()) add.push(["email", who.email.trim().toLowerCase()]);
    const d = (who.phone || "").replace(/\D/g, "");
    if (d.length === 10 || d.length === 11) add.push(["phone", `55${d}`]);
    else if ((d.length === 12 || d.length === 13) && d.startsWith("55")) add.push(["phone", d]);
    add.forEach(([k]) => u.searchParams.delete(k));
    // encodeURIComponent (espaço vira %20, não "+"), como no exemplo da Lastlink
    const extra = add.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
    const base = u.toString();
    return extra ? `${base}${u.search ? "&" : "?"}${extra}` : base;
  } catch { return url; }
}

/** Espera de pagamento em tempo real (users/{uid}). Some sozinha quando o servidor libera o acesso. */
export function CheckoutWaiting({ onPaid }: { onPaid?: () => void }) {
  const [pending, setPending] = useState<PendingCheckout | null>(() => getPendingCheckout());
  const [paid, setPaid] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [showOther, setShowOther] = useState(false);
  const [otherEmail, setOtherEmail] = useState("");
  const [claimMsg, setClaimMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [claiming, setClaiming] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    const sync = () => setPending(getPendingCheckout());
    window.addEventListener(PENDING_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(PENDING_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);

  // acompanha o doc do usuário: o webhook grava `access` e a tela reage na hora (Pix ou cartão, nesta aba ou ao voltar)
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!pending || !uid) return;
    const unsub = onSnapshot(doc(db, "users", uid), (s) => {
      const isPaid = isPaidAccess(s.data());
      if (isPaid && !done.current) {
        done.current = true;
        clearPendingCheckout();
        setPaid(true);
        setTimeout(() => { if (onPaid) onPaid(); else window.location.replace(window.location.origin + "/"); }, 1600);
      }
    }, () => { /* sem permissão/offline: o botão "Já paguei" continua funcionando */ });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.at]);

  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => setElapsed(Date.now() - pending.at), 5000);
    setElapsed(Date.now() - pending.at);
    return () => clearInterval(id);
  }, [pending?.at]);

  if (paid) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-sm space-y-2 rounded-2xl bg-white p-6 text-center shadow-2xl">
          <div className="text-4xl">🎉</div>
          <p className="text-lg font-bold text-emerald-800">Pagamento confirmado!</p>
          <p className="text-sm text-gray-600">Sua assinatura está ativa. Abrindo o Lyvo…</p>
        </div>
      </div>
    );
  }
  if (!pending || pending.hidden) return null;

  const email = auth.currentUser?.email || "";
  const claim = async (e: any) => {
    e.preventDefault();
    setClaiming(true); setClaimMsg(null);
    try {
      const r: any = (await httpsCallable(getFunctions(), "claimPurchase", { timeout: 20000 })({ email: otherEmail })).data;
      setClaimMsg({ ok: !!r?.ok, text: r?.message || (r?.ok ? "Compra encontrada. Liberando…" : "Não encontramos essa compra.") });
    } catch { setClaimMsg({ ok: false, text: "Não conseguimos conferir agora. Tente de novo em instantes." }); }
    finally { setClaiming(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-6 text-left shadow-2xl sm:rounded-2xl" role="dialog" aria-label="Confirmando pagamento">
        <div className="flex items-center gap-3">
          <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-[3px] border-teal-600 border-t-transparent" aria-hidden />
          <div>
            <h2 className="text-lg font-bold text-gray-900">Confirmando pagamento</h2>
            <p className="text-sm text-gray-500">Assim que for aprovado, o Lyvo abre aqui sozinho.</p>
          </div>
        </div>
        <ul className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-sm text-gray-700">
          <li>⚡ <strong>Pix:</strong> costuma confirmar em segundos depois de pago.</li>
          <li>💳 <strong>Cartão:</strong> pode levar alguns minutos.</li>
          <li>📧 Pague com o e-mail do seu cadastro{email ? <>: <strong className="break-words">{email}</strong></> : null}.</li>
        </ul>
        {pending.url && (
          <a href={pending.url} target="_blank" rel="noopener noreferrer" className="block w-full rounded-xl bg-lyvo-primary py-3 text-center font-bold text-white hover:bg-lyvo-dark">
            Abrir a página de pagamento
          </a>
        )}
        {elapsed > 2 * 60e3 && (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>Já pagou e ainda não abriu?</p>
            {!showOther ? (
              <button type="button" onClick={() => setShowOther(true)} className="font-bold underline">Paguei com outro e-mail</button>
            ) : (
              <form onSubmit={claim} className="space-y-2">
                <input type="email" required value={otherEmail} onChange={(e) => setOtherEmail(e.target.value)} placeholder="E-mail usado no pagamento"
                  className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 outline-none focus:border-teal-600" aria-label="E-mail usado no pagamento" />
                <button type="submit" disabled={claiming} className="w-full rounded-lg bg-gray-900 py-2.5 font-semibold text-white disabled:opacity-60">
                  {claiming ? "Procurando…" : "Procurar minha compra"}
                </button>
              </form>
            )}
            {claimMsg && <p className={claimMsg.ok ? "text-emerald-800" : ""}>{claimMsg.text}</p>}
            <p className="text-xs">Se nada resolver, escreva para <strong className="select-all">lyvo-suporte@googlegroups.com</strong> que liberamos à mão.</p>
          </div>
        )}
        <button type="button" onClick={() => setPendingCheckout({ ...pending, hidden: true })} className="w-full text-sm text-gray-400 hover:text-gray-600">
          Fechar (continuo conferindo em segundo plano)
        </button>
      </div>
    </div>
  );
}

const startedAt = (): number => { try { return Number(sessionStorage.getItem(CHECKOUT_FLAG) || 0); } catch { return 0; } };
const clearStarted = () => { try { sessionStorage.removeItem(CHECKOUT_FLAG); } catch { /* */ } };

/** Quem voltou do pagamento (na mesma aba ou trocando de aba) tem a assinatura conferida sozinha. */
export function usePendingCheckoutWatcher(enabled: boolean, onPaid: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const check = async () => {
      const t = startedAt();
      if (!t || busy || document.visibilityState !== "visible") return;
      if (Date.now() - t > 3 * 3600e3) { clearStarted(); return; }
      busy = true;
      try { if (await verifyPaid()) { clearStarted(); onPaid(); } } catch { /* tenta de novo na próxima volta */ } finally { busy = false; }
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}

const maskCpf = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
};
const maskPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length > 10 ? d.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, "($1) $2-$3") : d.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, "($1) $2-$3");
};

export function useProfileBasics() {
  const [profile, setProfile] = useState<{ name: string; phone: string }>({ name: "", phone: "" });
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (uid) getDoc(doc(db, "users", uid)).then((s) => {
      const d = s.data() || {};
      setProfile({ name: d.name || "", phone: d.phone || "" });
    }).catch(() => {});
  }, []);
  return profile;
}

/**
 * Inicia a compra: Olimpo Pay (pede CPF) ou link do gateway, conforme a ordem configurada no admin.
 * Link (Lastlink): abre em OUTRA aba já preenchido e esta aba vira a espera. Se não veio de um toque
 * (ex.: plano escolhido na landing antes do cadastro), o navegador bloquearia a aba nova: mostra um botão.
 */
export function useStartCheckout(cfg: BillingConfig) {
  const [olimpoPlan, setOlimpoPlan] = useState<PaywallPlan | null>(null);
  const [linkPlan, setLinkPlan] = useState<{ plan: PaywallPlan; url: string; provider: ProviderId } | null>(null);
  const profile = useProfileBasics();
  const open = (plan: PaywallPlan, url: string, provider: ProviderId) => {
    markCheckout(plan, provider);
    setPendingCheckout({ at: Date.now(), plan: plan.id, url, provider, via: "click" });
  };
  const start = (plan: PaywallPlan, opts: { gesture?: boolean } = { gesture: true }) => {
    const [primary] = routesFor(cfg, plan);
    if (!primary) return;
    if (primary.provider === "olimpopay") { setOlimpoPlan(plan); return; }
    const url = prefillCheckoutUrl(primary.url!, primary.provider, { name: profile.name, phone: profile.phone, email: auth.currentUser?.email || "" });
    if (!opts.gesture) { setLinkPlan({ plan, url, provider: primary.provider }); return; }
    let w: Window | null = null;
    try { w = window.open(url, "_blank"); if (w) w.opener = null; } catch { /* */ }
    if (!w) { setLinkPlan({ plan, url, provider: primary.provider }); return; } // bloqueado: pede o toque
    open(plan, url, primary.provider);
  };
  const linkModal = linkPlan ? (() => {
    const { plan, url, provider } = linkPlan;
    const yearly = plan.interval === "year";
    const price = brl(plan.price);
    // anual: sempre pelo valor do mês (decisão do Thiago, 31/12); o total aparece na página da Lastlink
    const monthTxt = `${brl(Math.floor((plan.price / 12) * 100) / 100)}/mês`;
    return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={() => setLinkPlan(null)}>
      <div className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-6 text-left shadow-2xl sm:rounded-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Resumo do pagamento">
        <div className="flex items-start gap-3">
          <img src="/brand/lyvo-icon-128.png" alt="" className="h-10 w-10 object-contain" />
          <div>
            <h2 className="text-lg font-bold text-gray-900">Conta criada. Falta o pagamento.</h2>
            <p className="mt-0.5 text-sm text-gray-500">Seu nome, e-mail e WhatsApp já vão preenchidos. Lá você só escolhe Pix ou cartão.</p>
          </div>
        </div>
        <dl className="divide-y divide-gray-100 rounded-xl border border-gray-200 text-sm">
          <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-gray-500">Plano</dt><dd className="font-semibold text-gray-900">{yearly ? "Anual" : "Mensal"}</dd></div>
          <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-gray-500">Valor</dt><dd className="font-bold text-gray-900">{yearly ? `${monthTxt} no plano anual` : `${price}/mês`}</dd></div>
          {!yearly && <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-gray-500">Renovação</dt><dd className="text-right text-gray-900">{price} por mês, até você cancelar</dd></div>}
        </dl>
        <a href={url} target="_blank" rel="noopener noreferrer"
          onClick={() => { open(plan, url, provider); setLinkPlan(null); }}
          className="block w-full rounded-xl bg-lyvo-primary py-3.5 text-center font-bold text-white hover:bg-lyvo-dark">
          {yearly ? "Ir para o pagamento e começar" : `Pagar ${price} e começar`}
        </a>
        <p className="text-center text-xs text-gray-500">Pagamento seguro na {PROVIDER_LABEL[provider]}. Use o mesmo e-mail do cadastro.</p>
        <p className="rounded-xl bg-teal-50 px-4 py-3 text-xs font-medium leading-relaxed text-teal-900">🛡️ {GUARANTEE_MECHANIC}</p>
        <p className="text-center text-xs text-gray-500">Dúvida? Suporte: <a href={supportWaLink()} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal-700 underline">WhatsApp {SUPPORT_WA_LABEL}</a></p>
        <button type="button" onClick={() => setLinkPlan(null)} className="w-full text-sm text-gray-400 hover:text-gray-600">Agora não</button>
      </div>
    </div>
    );
  })() : null;
  return { start, olimpoPlan, closeOlimpo: () => setOlimpoPlan(null), linkModal };
}

export function OlimpoCheckoutModal({ plan, profile, fallback, onClose }: {
  plan: PaywallPlan; profile: { name: string; phone: string }; fallback: Route[]; onClose: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState(maskPhone(profile.phone || ""));
  // nome e celular já vieram do cadastro: não pede de novo (só mostra, com opção de alterar)
  const [editContact, setEditContact] = useState(() => !((profile.name || "").trim().length >= 3 && !validateBRMobile(profile.phone || "")));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  // depois de abrir a Olimpo em outra aba, este modal vira a tela de espera que confere o pagamento sozinha
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [checking, setChecking] = useState(false);
  const [waitMsg, setWaitMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!payUrl || paid) return;
    let alive = true;
    const t0 = Date.now();
    const tick = async () => {
      if (!alive || document.visibilityState !== "visible") return;
      try { if (await verifyPaid()) { if (!alive) return; setPaid(true); clearStarted(); setTimeout(() => window.location.reload(), 1800); } } catch { /* */ }
    };
    const id = setInterval(() => { if (Date.now() - t0 > 20 * 60e3) clearInterval(id); else tick(); }, 6000);
    document.addEventListener("visibilitychange", tick);
    return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [payUrl, paid]);

  const submit = async (e: any) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    // abre a aba já no clique (depois de um await o navegador bloqueia como pop-up)
    let win: Window | null = null;
    try { win = window.open("", "_blank"); } catch { /* */ }
    try {
      const r: any = (await httpsCallable(getFunctions(), "olimpoCheckout", { timeout: 30000 })({
        planId: plan.id, name, document: cpf.replace(/\D/g, ""), phone: phone.replace(/\D/g, ""),
      })).data;
      try { sessionStorage.setItem(CHECKOUT_FLAG, String(Date.now())); } catch { /* */ }
      markCheckout(plan, "olimpopay");
      if (win && !win.closed) { win.location.href = r.url; setPayUrl(r.url); setBusy(false); }
      else window.location.href = r.url; // pop-up bloqueado: segue na mesma aba e confere na volta
    } catch (ex: any) {
      try { win?.close(); } catch { /* */ }
      const code = String(ex?.code || "");
      if (code.endsWith("invalid-argument") || code.endsWith("resource-exhausted") || code.endsWith("permission-denied")) {
        setErr(ex?.message || "Confira os dados e tente novamente.");
      } else {
        // Olimpo indisponível → próximo gateway da lista (fallback)
        const next = fallback.find((r) => r.url);
        if (next?.url) setFallbackUrl(next.url);
        else setErr("Pagamento indisponível no momento. Tente novamente em alguns minutos.");
      }
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <form onSubmit={submit} onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-6 text-left shadow-2xl sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <img src="/brand/lyvo-icon-128.png" alt="" className="h-10 w-10 object-contain" />
          <div>
            <h2 className="text-lg font-bold text-gray-900">{plan.name} · {plan.interval === "year" ? `${brl(Math.floor((plan.price / 12) * 100) / 100)}/mês` : `${brl(plan.price)} ${PER[plan.interval] || ""}`}</h2>
            <p className="mt-0.5 text-sm text-gray-500">Pix ou cartão. Você será levado para a página segura da Olimpo Pay.</p>
          </div>
        </div>

        {payUrl ? (
          paid ? (
            <div className="space-y-2 rounded-xl bg-emerald-50 p-5 text-center">
              <div className="text-3xl">🎉</div>
              <p className="font-bold text-emerald-800">Pagamento confirmado!</p>
              <p className="text-sm text-emerald-700">Sua assinatura está ativa. Atualizando o Lyvo…</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
                <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
                <span>Conclua o pagamento na aba da Olimpo Pay. Assim que ele cair, liberamos aqui sozinho. Pode voltar para esta aba.</span>
              </div>
              <a href={payUrl} target="_blank" rel="noreferrer" className="block w-full rounded-xl border border-gray-300 py-3 text-center text-sm font-semibold text-gray-800 hover:bg-gray-50">
                Abrir a página de pagamento de novo
              </a>
              <button type="button" disabled={checking} onClick={async () => {
                  setChecking(true); setWaitMsg(null);
                  try {
                    if (await verifyPaid()) { setPaid(true); clearStarted(); setTimeout(() => window.location.reload(), 1800); }
                    else setWaitMsg("Ainda não caiu. Pix costuma levar segundos; cartão, alguns minutos.");
                  } catch { setWaitMsg("Não conseguimos conferir agora. Se você já pagou, o acesso é liberado em até 15 minutos."); }
                  finally { setChecking(false); }
                }}
                className="w-full rounded-xl bg-lyvo-primary py-3 font-bold text-white hover:bg-lyvo-dark disabled:opacity-60">
                {checking ? "Conferindo…" : "Já paguei"}
              </button>
              {waitMsg && <p className="text-center text-xs text-gray-500">{waitMsg}</p>}
            </div>
          )
        ) : fallbackUrl ? (
          <div className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            <p>Nosso pagamento principal está instável agora. Você pode concluir pelo checkout alternativo:</p>
            <a href={fallbackUrl} target="_blank" rel="noreferrer"
              onClick={() => { try { sessionStorage.setItem(CHECKOUT_FLAG, String(Date.now())); } catch { /* */ } markCheckout(plan, "fallback"); }}
              className="block w-full rounded-xl bg-gray-900 py-3 text-center font-semibold text-white hover:bg-gray-800">
              Pagar pelo checkout alternativo
            </a>
            <p className="text-xs">Use o mesmo e-mail da sua conta para o acesso ser liberado automaticamente.</p>
          </div>
        ) : (<>
          {!editContact ? (
            <div className="flex items-start justify-between gap-3 rounded-xl bg-gray-50 px-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-semibold text-gray-900">{name}</p>
                <p className="text-gray-500">{phone}</p>
              </div>
              <button type="button" onClick={() => setEditContact(true)} className="shrink-0 text-xs font-bold text-teal-700">Alterar</button>
            </div>
          ) : (<>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">Nome completo</span>
            <input required minLength={3} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name"
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 outline-none focus:border-teal-600" />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">Celular</span>
            <input required inputMode="tel" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} placeholder="(00) 00000-0000" autoComplete="tel"
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 outline-none focus:border-teal-600" />
          </label>
          </>)}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">CPF</span>
            <input required inputMode="numeric" value={cpf} onChange={(e) => setCpf(maskCpf(e.target.value))} placeholder="000.000.000-00"
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 outline-none focus:border-teal-600" />
            <span className="mt-1 block text-xs text-gray-400">Exigido para emitir a cobrança. Não fica salvo no Lyvo.</span>
          </label>
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <button type="submit" disabled={busy}
            className="w-full rounded-xl bg-lyvo-primary py-3.5 font-bold text-white hover:bg-lyvo-dark disabled:opacity-60">
            {busy ? "Gerando pagamento…" : "Ir para o pagamento"}
          </button>
          <p className="text-center text-xs font-semibold text-teal-700">🛡️ {GUARANTEE}</p>
        </>)}
        <button type="button" onClick={onClose} className="w-full text-sm text-gray-400 hover:text-gray-600">Cancelar</button>
      </form>
    </div>
  );
}

/** Escolha de plano dentro do app (durante o teste): abre pelo Perfil, por ?assinar=1 ou vindo da landing. */
export function SubscribeModal({ onClose, preselect }: { onClose: () => void; preselect?: string | null }) {
  const { cfg } = useBillingConfig();
  const profile = useProfileBasics();
  const { start, olimpoPlan, closeOlimpo, linkModal } = useStartCheckout(cfg);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const plans = visiblePlans(cfg);

  // veio da landing com um plano escolhido: já abre o pagamento desse plano
  useEffect(() => {
    if (!preselect || preselect === "any") return;
    const p = plans.find((x) => x.id === preselect);
    if (p) start(p, { gesture: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselect, plans.length]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center gap-3">
          <img src="/brand/lyvo-icon-128.png" alt="" className="h-11 w-11 object-contain" />
          <div className="flex-1">
            <h2 className="text-xl font-bold text-gray-900">Assine o Lyvo</h2>
            <p className="text-sm text-gray-500">Seu histórico continua exatamente onde está.</p>
          </div>
          <button onClick={onClose} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-200" aria-label="Fechar">✕</button>
        </div>
        <div className="space-y-3">
          {plans.map((plan) => (
            <button key={plan.id} onClick={() => start(plan)}
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition hover:shadow-md ${plan.highlight ? "border-lyvo-primary bg-teal-50/60" : "border-gray-200 bg-white"}`}>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-gray-900">{plan.name}</span>
                  {plan.highlight && <span className="rounded-full bg-lyvo-primary px-2 py-0.5 text-[10px] font-bold uppercase text-white">Melhor escolha</span>}
                </div>
                <div className="mt-0.5 text-sm text-gray-600">
                  {plan.interval === "year"
                    ? <><strong>{brl(Math.floor((plan.price / 12) * 100) / 100)}/mês</strong> no plano anual · menos de {brl(Math.ceil((plan.price / 365) * 100) / 100)} por dia</>
                    : <><strong>{brl(plan.price)}</strong> {PER[plan.interval] || ""}</>}
                </div>
                {plan.features?.[0] && <div className="mt-1 text-xs text-gray-500">{plan.features[0]}</div>}
              </div>
              <span className="text-lyvo-primary text-xl">→</span>
            </button>
          ))}
          {!plans.length && <p className="text-sm text-gray-500">Os planos estão temporariamente indisponíveis.</p>}
        </div>
        <div className="mt-5 rounded-2xl bg-gray-50 p-4">
          <button disabled={checking} onClick={async () => {
              setChecking(true); setMsg(null);
              try { if (await verifyPaid()) { clearStarted(); window.location.reload(); return; } setMsg("Ainda não identificamos o pagamento. Pix costuma cair em segundos; cartão em alguns minutos."); }
              catch { setMsg("Não conseguimos verificar agora. Se você já pagou, o acesso é liberado automaticamente em até 15 minutos."); }
              finally { setChecking(false); }
            }}
            className="w-full rounded-xl border border-gray-300 bg-white py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-60">
            {checking ? "Verificando…" : "Já paguei: verificar"}
          </button>
          {msg && <p className="mt-2 text-xs text-gray-500">{msg}</p>}
        </div>
        <p className="mt-4 text-center text-xs text-gray-400">🔐 Pagamento processado pela {primaryProviderLabel(cfg)}. O Lyvo não armazena dados do seu cartão.</p>
      </div>
      {olimpoPlan && (
        <OlimpoCheckoutModal plan={olimpoPlan} profile={profile} fallback={routesFor(cfg, olimpoPlan).slice(1)} onClose={closeOlimpo} />
      )}
      {linkModal}
    </div>
  );
}

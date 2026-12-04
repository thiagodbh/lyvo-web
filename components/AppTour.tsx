// Tour guiado do app: um holofote desliza entre as partes reais de cada tela e um cartão fixo explica,
// com pequenas animações que mostram a função acontecendo. Navega sozinho entre as abas.
// Aparece uma vez por conta; dá para rever em Perfil.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { X, ArrowRight, ArrowLeft, Check, FileText } from 'lucide-react';
import { auth, db } from '../services/firebase';
import { AppTab } from '../types';

const EASE = 'cubic-bezier(.22,1,.36,1)';

// ─── animações explicativas (leves, só CSS + um timer) ───────────────────────
function useLoop(ms: number) {
  const [t, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT((x) => x + 1), ms); return () => clearInterval(id); }, [ms]);
  return t;
}

function ChatDemo() {
  const full = 'gastei 35 no almoço';
  const t = useLoop(90);
  const cycle = t % 60; // ~5,4 s por volta
  const typed = full.slice(0, Math.min(full.length, Math.max(0, cycle - 2)));
  const sent = cycle > full.length + 6;
  const answered = cycle > full.length + 14;
  return (
    <div className="space-y-2 rounded-2xl bg-[#EFEAE2] p-3">
      {!sent ? (
        <div className="flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs text-gray-700 shadow-sm">
          <span className="min-h-[1rem] flex-1">{typed}<span className="tour-caret">|</span></span>
          <span className="rounded-full bg-[#3A86FF] px-2 py-0.5 text-[10px] font-bold text-white">enviar</span>
        </div>
      ) : (
        <div className="flex justify-end"><span className="tour-pop rounded-2xl rounded-tr-sm bg-[#3A86FF] px-3 py-1.5 text-xs text-white">{full}</span></div>
      )}
      {answered && (
        <div className="flex"><span className="tour-pop rounded-2xl rounded-tl-sm bg-white px-3 py-1.5 text-xs text-gray-800 shadow-sm">✅ <b>R$ 35,00</b> · Almoço · Alimentação</span></div>
      )}
    </div>
  );
}

function Bar({ pct, color, delay = 0 }: { pct: number; color: string; delay?: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
      <div className="tour-fill h-full rounded-full" style={{ ['--w' as any]: `${pct}%`, background: color, animationDelay: `${delay}ms` }} />
    </div>
  );
}

function ForecastDemo() {
  return (
    <div className="space-y-2.5 rounded-2xl bg-gray-50 p-3 text-xs">
      <div><div className="mb-1 flex justify-between"><span className="text-gray-600">Vai entrar (salário + extras)</span><b className="text-emerald-600">R$ 6.500</b></div><Bar pct={100} color="#10b981" /></div>
      <div><div className="mb-1 flex justify-between"><span className="text-gray-600">Contas, faturas e assinaturas</span><b className="text-orange-600">R$ 4.700</b></div><Bar pct={72} color="#f47230" delay={250} /></div>
      <div className="tour-pop flex items-center justify-between rounded-xl bg-white px-3 py-2 shadow-sm" style={{ animationDelay: '900ms' }}>
        <span className="font-semibold text-gray-700">Fecha o mês com</span><b className="text-base text-lyvo-primary">+ R$ 1.800</b>
      </div>
    </div>
  );
}

function ImportDemo() {
  const rows = [['iFood', '42,90'], ['Uber', '18,40'], ['Mercado BH', '236,10']];
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-gray-50 p-3">
      <div className="tour-pdf flex h-14 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-white shadow-sm"><FileText className="h-5 w-5 text-red-500" /><span className="text-[8px] font-bold text-gray-500">PDF</span></div>
      <div className="flex-1 space-y-1">
        {rows.map(([n, v], k) => (
          <div key={n} className="tour-slide flex items-center justify-between rounded-lg bg-white px-2 py-1 text-[11px] shadow-sm" style={{ animationDelay: `${400 + k * 220}ms` }}>
            <span className="flex items-center gap-1 text-gray-700"><Check className="h-3 w-3 text-emerald-500" />{n}</span><span className="tabular-nums text-gray-900">R$ {v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SubsDemo() {
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-gray-50 p-3 text-xs">
      <span className="rounded-xl bg-white px-2.5 py-2 font-semibold text-gray-800 shadow-sm">🎬 Netflix · R$ 55,90</span>
      <ArrowRight className="tour-nudge h-4 w-4 shrink-0 text-gray-400" />
      <span className="tour-pop rounded-xl bg-white px-2.5 py-2 text-gray-700 shadow-sm" style={{ animationDelay: '600ms' }}>💳 cai 1x na <b>fatura certa</b></span>
    </div>
  );
}

function LimitDemo() {
  return (
    <div className="rounded-2xl bg-gray-50 p-3 text-xs">
      <div className="mb-1 flex justify-between"><span className="font-semibold text-gray-700">🍽️ Alimentação</span><span className="tour-pop font-bold text-orange-600" style={{ animationDelay: '1100ms' }}>85% · faltam 12 dias</span></div>
      <Bar pct={85} color="linear-gradient(90deg,#0D9488 0%,#0D9488 70%,#f47230 100%)" />
    </div>
  );
}

function GoalDemo() {
  return (
    <div className="rounded-2xl bg-gray-50 p-3 text-xs">
      <div className="mb-1 flex justify-between"><span className="font-semibold text-gray-700">✈️ Viagem de julho</span><b className="text-gray-900">62%</b></div>
      <Bar pct={62} color="#0D9488" />
      <p className="tour-pop mt-1.5 text-gray-500" style={{ animationDelay: '900ms' }}>Guarde <b className="text-gray-800">R$ 380/mês</b> e chega lá no prazo.</p>
    </div>
  );
}

// ─── passos ──────────────────────────────────────────────────────────────────
type Step = { tab: AppTab; target?: string; chapter: string; title: string; body: React.ReactNode; demo?: React.ReactNode };

export const TOUR_STEPS: Step[] = [
  { tab: AppTab.CHAT, chapter: 'Boas-vindas', title: 'Seu assessor, por dentro', body: <>Em 1 minuto você vê o que o Lyvo faz, direto nas telas do app: <b>chat</b>, <b>finanças</b> e <b>agenda</b>.</> },
  { tab: AppTab.CHAT, target: 'chat-input', chapter: 'Chat', title: 'Fale do seu jeito', body: <>Escreva como numa conversa, mande <b>áudio</b> 🎙️ ou <b>foto do comprovante</b> 📷. O Lyvo entende e lança sozinho.</>, demo: <ChatDemo /> },
  { tab: AppTab.FINANCE, target: 'fin-summary', chapter: 'Finanças', title: 'O mês num olhar', body: <>Quanto entrou, quanto saiu e o saldo. O olhinho 👁 esconde os valores quando tiver gente por perto.</> },
  { tab: AppTab.FINANCE, target: 'fin-goals', chapter: 'Finanças', title: 'Metas', body: <>Separe dinheiro para seus planos. O Lyvo calcula quanto guardar por mês.</>, demo: <GoalDemo /> },
  { tab: AppTab.FINANCE, target: 'fin-bills', chapter: 'Finanças', title: 'Contas fixas', body: <>Aluguel, luz, internet: cadastre uma vez e marque como paga a cada mês. Nada vence esquecido.</> },
  { tab: AppTab.FINANCE, target: 'fin-subs', chapter: 'Finanças', title: 'Assinaturas', body: <>Netflix, Spotify, academia. No cartão, a cobrança entra uma vez só, na data e na fatura certa. No Pix, vira conta do mês.</>, demo: <SubsDemo /> },
  { tab: AppTab.FINANCE, target: 'fin-cards', chapter: 'Finanças', title: 'Cartões e faturas', body: <>Veja a fatura antes de fechar. Em <b>Importar fatura</b>, mande o PDF do banco e o Lyvo lança tudo, sem duplicar.</>, demo: <ImportDemo /> },
  { tab: AppTab.FINANCE, target: 'fin-transactions', chapter: 'Finanças', title: 'Tudo o que aconteceu', body: <>Todos os lançamentos do mês, com valor e categoria. Toque para editar ou apagar.</> },
  { tab: AppTab.FINANCE, target: 'fin-forecast', chapter: 'Finanças', title: 'Previsibilidade', body: <>Cadastre o que se repete, como o <b>salário</b>, e o Lyvo junta com contas, faturas e assinaturas para mostrar <b>hoje</b> como o mês vai fechar.</>, demo: <ForecastDemo /> },
  { tab: AppTab.FINANCE, target: 'fin-limits', chapter: 'Finanças', title: 'Limites por categoria', body: <>Defina quanto quer gastar em cada categoria e veja quando está chegando perto.</>, demo: <LimitDemo /> },
  { tab: AppTab.AGENDA, target: 'agenda-google', chapter: 'Agenda', title: 'Agenda junto', body: <>Compromissos e vencimentos no mesmo lugar. Conecte o Google Agenda aqui e tudo fica sincronizado.</> },
  { tab: AppTab.CHAT, chapter: 'Pronto', title: 'Agora é com você', body: <>Faça seu primeiro lançamento: escreva um gasto de hoje no chat. Leva 5 segundos.<span className="mt-2 block text-xs text-gray-500">Dá para rever este tour em Perfil.</span></> },
];

const TOUR_KEY = 'lyvo_tour_done';
export const tourSeenLocally = () => { try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; } };

async function markDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* */ }
  const uid = auth.currentUser?.uid;
  if (uid) await setDoc(doc(db, 'users', uid), { tourDoneAt: serverTimestamp() }, { merge: true }).catch(() => undefined);
}

type Rect = { top: number; left: number; width: number; height: number; r: number };
const NAV_H = 64;
const centerRect = (): Rect => ({ top: window.innerHeight / 2, left: window.innerWidth / 2, width: 0, height: 0, r: 999 });

export default function AppTour({ onTab, onClose }: { onTab: (t: AppTab) => void; onClose: (finished: boolean) => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect>(centerRect());
  const [ready, setReady] = useState(false); // holofote no lugar: mostra o texto
  const [dock, setDock] = useState<'top' | 'bottom' | 'center'>('center');
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(240);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;

  // posiciona o holofote no alvo; o cartão fica do lado oposto (em cima ou embaixo), sem cobrir o alvo
  const place = (el: HTMLElement | null) => {
    if (!el) { setRect(centerRect()); setDock('center'); setReady(true); return; }
    const r = el.getBoundingClientRect();
    const pad = 8, H = window.innerHeight, W = window.innerWidth;
    const top = Math.max(r.top - pad, 10);
    // alvo alto (lista longa): destaca só o começo, para sobrar espaço para o cartão
    const bottom = Math.min(r.bottom + pad, H - NAV_H - 6, Math.max(top + 120, H - NAV_H - cardRef.current!.offsetHeight - 28));
    setRect({ top, left: Math.max(r.left - pad, 8), width: Math.min(r.width + pad * 2, W - 16), height: Math.max(bottom - top, 44), r: 20 });
    setDock((top + bottom) / 2 > H / 2 ? 'top' : 'bottom');
    setReady(true);
  };

  useEffect(() => {
    setReady(false);
    onTab(step.tab);
    if (!step.target) { const t = setTimeout(() => place(null), 120); return () => clearTimeout(t); }
    let stop = false, tries = 0, timer = 0;
    const find = () => {
      if (stop) return;
      const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
      if (el && el.getBoundingClientRect().width > 0) {
        // alvo grande: começa pelo topo dele; alvo pequeno: no meio da tela
        el.scrollIntoView({ block: el.getBoundingClientRect().height > window.innerHeight * 0.4 ? 'start' : 'center', behavior: 'smooth' });
        timer = window.setTimeout(() => !stop && place(el), 420);
        return;
      }
      if (++tries < 40) timer = window.setTimeout(find, 75);
      else place(null); // alvo não existe nesta tela: explica no centro
    };
    timer = window.setTimeout(find, 60);
    return () => { stop = true; clearTimeout(timer); };
  }, [i]);

  // reposiciona se a tela mudar de tamanho
  useEffect(() => {
    if (!step.target) return;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => place(document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null)); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [i]);

  useLayoutEffect(() => { if (cardRef.current && cardRef.current.offsetHeight !== cardH) setCardH(cardRef.current.offsetHeight); });

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') back(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const finish = (done: boolean) => { markDone(); onClose(done); };
  const next = () => (last ? finish(true) : setI(i + 1));
  const back = () => i > 0 && setI(i - 1);

  const H = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardTop = dock === 'center'
    ? Math.max(16, (H - cardH) / 2)
    : dock === 'top'
      ? Math.max(12, rect.top - cardH - 14)
      : Math.min(H - NAV_H - cardH - 10, rect.top + rect.height + 14);

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label="Tour do Lyvo">
      {/* holofote: um único recorte que desliza e muda de tamanho entre os alvos */}
      <div className="pointer-events-none absolute"
        style={{
          top: rect.top, left: rect.left, width: rect.width, height: rect.height, borderRadius: rect.r,
          boxShadow: '0 0 0 9999px rgba(5,10,20,0.64), 0 0 0 2px rgba(255,255,255,0.9), 0 0 32px 4px rgba(13,148,136,0.45)',
          transition: `top .55s ${EASE}, left .55s ${EASE}, width .55s ${EASE}, height .55s ${EASE}, border-radius .55s ${EASE}`,
        }} />
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      {/* cartão: o mesmo elemento o tempo todo; só a posição desliza e o conteúdo troca com fade */}
      <div className="absolute inset-x-0 flex justify-center px-4" style={{ top: cardTop, transition: `top .55s ${EASE}` }}>
        <div ref={cardRef} className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_-10px_rgba(0,0,0,0.45)]">
          <div className="h-1 bg-gray-100">
            <div className="h-full bg-lyvo-primary" style={{ width: `${((i + 1) / TOUR_STEPS.length) * 100}%`, transition: `width .55s ${EASE}` }} />
          </div>
          <div className="p-5">
            <div key={i} className={`tour-content ${ready ? 'is-in' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lyvo-primary">{step.chapter} · {i + 1}/{TOUR_STEPS.length}</p>
                  <p className="mt-0.5 font-poppins text-lg font-bold leading-tight text-gray-900">{step.title}</p>
                </div>
                <button onClick={() => finish(false)} aria-label="Pular tour" className="-mr-1.5 -mt-1 rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{step.body}</p>
              {step.demo && <div key={ready ? 'on' : 'off'} className="mt-3">{ready ? step.demo : <div className="invisible">{step.demo}</div>}</div>}
            </div>

            <div className="mt-4 flex items-center gap-2">
              {i === 0 ? <button onClick={() => finish(false)} className="text-xs font-semibold text-gray-400 hover:text-gray-600">Agora não</button> : <span className="text-[11px] text-gray-400">✕ para pular</span>}
              <div className="flex-1" />
              {i > 0 && !last && <button onClick={back} aria-label="Voltar" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><ArrowLeft className="h-4 w-4" /></button>}
              <button onClick={next} className="flex items-center gap-1.5 rounded-full bg-lyvo-primary px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-lyvo-dark">
                {i === 0 ? 'Começar' : last ? 'Fazer meu 1º lançamento' : 'Próximo'}{!last && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .tour-content{opacity:0;transform:translateY(6px);transition:opacity .35s ${EASE},transform .35s ${EASE}}
        .tour-content.is-in{opacity:1;transform:none}
        .tour-pop{animation:tourPop .45s ${EASE} both}
        .tour-slide{animation:tourSlide .5s ${EASE} both}
        .tour-fill{width:var(--w);animation:tourFill 1.1s ${EASE} both}
        .tour-caret{animation:tourBlink 1s steps(1) infinite;color:#3A86FF;margin-left:1px}
        .tour-pdf{animation:tourPdf 2.6s ${EASE} infinite}
        .tour-nudge{animation:tourNudge 1.6s ease-in-out infinite}
        @keyframes tourPop{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:none}}
        @keyframes tourSlide{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
        @keyframes tourFill{from{width:0}to{width:var(--w)}}
        @keyframes tourBlink{50%{opacity:0}}
        @keyframes tourPdf{0%,100%{transform:none}20%{transform:translateY(-3px) rotate(-4deg)}40%{transform:none}}
        @keyframes tourNudge{0%,100%{transform:none}50%{transform:translateX(4px)}}
        @media (prefers-reduced-motion: reduce){.tour-content,.tour-pop,.tour-slide,.tour-fill,.tour-pdf,.tour-nudge{animation:none!important;transition:none!important}}
      `}</style>
    </div>
  );
}

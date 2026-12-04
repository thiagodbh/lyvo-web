// Tour guiado do app: destaca cada parte real da tela (holofote) e explica em uma frase o que ela faz.
// Navega sozinho entre as abas. Aparece uma vez para cada conta nova; dá para rever em Perfil.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { X, ArrowRight, ArrowLeft } from 'lucide-react';
import { auth, db } from '../services/firebase';
import { AppTab } from '../types';

type Step = {
  tab: AppTab;
  target?: string; // data-tour do elemento; sem alvo = cartão no centro
  emoji: string;
  title: string;
  body: React.ReactNode;
};

const Ex = ({ children }: { children: React.ReactNode }) => (
  <span className="mr-1.5 mt-1.5 inline-block rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">“{children}”</span>
);

export const TOUR_STEPS: Step[] = [
  { tab: AppTab.CHAT, emoji: '👋', title: 'Bem-vindo ao Lyvo!', body: <>Em 1 minuto você vê tudo o que o Lyvo faz por você, direto nas telas do app.</> },
  { tab: AppTab.CHAT, target: 'chat-input', emoji: '💬', title: 'Fale do seu jeito', body: <>Escreva como numa conversa. O Lyvo entende e lança sozinho.<br /><Ex>gastei 35 no almoço</Ex><Ex>recebi 3000 de salário</Ex><Ex>quanto gastei este mês?</Ex></> },
  { tab: AppTab.CHAT, target: 'chat-media', emoji: '🎙️', title: 'Áudio e foto também', body: <>Toque no microfone e fale, ou tire foto de um comprovante. O Lyvo lê e registra.</> },
  { tab: AppTab.CHAT, target: 'chat-manual', emoji: '✍️', title: 'Prefere preencher?', body: <>Esses botões abrem o formulário de despesa, receita ou compromisso.</> },
  { tab: AppTab.FINANCE, target: 'fin-summary', emoji: '📊', title: 'Seu mês num olhar', body: <>Quanto entrou, quanto saiu e o saldo. O olhinho 👁 esconde os valores quando tiver gente por perto.</> },
  { tab: AppTab.FINANCE, target: 'fin-goals', emoji: '🐷', title: 'Metas', body: <>Separe dinheiro para seus planos. O Lyvo diz quanto guardar por mês para chegar lá.</> },
  { tab: AppTab.FINANCE, target: 'fin-bills', emoji: '🧾', title: 'Contas fixas', body: <>Aluguel, luz, internet: cadastre uma vez e marque como paga todo mês. Nada vence esquecido.</> },
  { tab: AppTab.FINANCE, target: 'fin-cards', emoji: '💳', title: 'Cartões e faturas', body: <>Veja a fatura antes de fechar. Em <b>Importar fatura</b>, mande o PDF do banco e o Lyvo lança tudo de uma vez.</> },
  { tab: AppTab.AGENDA, target: 'agenda-google', emoji: '📅', title: 'Agenda junto', body: <>Compromissos e contas no mesmo lugar. Conecte o Google Agenda aqui e tudo fica sincronizado.</> },
  { tab: AppTab.CHAT, emoji: '🚀', title: 'Agora é com você', body: <>Faça seu primeiro lançamento: escreva um gasto de hoje no chat. Leva 5 segundos.<br /><span className="mt-2 block text-xs text-gray-500">Dá para rever este tour em Perfil.</span></> },
];

const TOUR_KEY = 'lyvo_tour_done';
export const tourSeenLocally = () => { try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; } };

async function markDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* */ }
  const uid = auth.currentUser?.uid;
  if (uid) await setDoc(doc(db, 'users', uid), { tourDoneAt: serverTimestamp() }, { merge: true }).catch(() => undefined);
}

type Rect = { top: number; left: number; width: number; height: number };

export default function AppTour({ onTab, onClose }: { onTab: (t: AppTab) => void; onClose: (finished: boolean) => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;

  // troca de aba e acha o alvo (a tela pode demorar um pouco para desenhar)
  useEffect(() => {
    onTab(step.tab);
    setRect(null);
    if (!step.target) return;
    let tries = 0, raf = 0, stop = false;
    const find = () => {
      if (stop) return;
      const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
      const r = el?.getBoundingClientRect();
      if (el && r && r.width > 0) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => { if (!stop) measure(); }, 350);
        return;
      }
      if (++tries < 40) raf = window.setTimeout(find, 75) as unknown as number;
    };
    find();
    return () => { stop = true; clearTimeout(raf); };
  }, [i]);

  const measure = useCallback(() => {
    if (!step.target) return setRect(null);
    const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    const pad = 6;
    // alvo maior que a tela (ex.: lista longa): destaca só o pedaço visível
    const top = Math.max(r.top - pad, 8), bottom = Math.min(r.bottom + pad, window.innerHeight - 72);
    setRect({ top, left: Math.max(r.left - pad, 6), width: Math.min(r.width + pad * 2, window.innerWidth - 12), height: Math.max(bottom - top, 40) });
  }, [i]);

  useLayoutEffect(() => {
    if (!step.target) return;
    const on = () => measure();
    window.addEventListener('resize', on);
    window.addEventListener('scroll', on, true);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('scroll', on, true); };
  }, [measure]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') back(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const finish = (done: boolean) => { markDone(); onClose(done); };
  const next = () => (last ? finish(true) : setI(i + 1));
  const back = () => i > 0 && setI(i - 1);

  // cartão embaixo quando o alvo está em cima, e vice-versa; sem alvo, no centro
  const centered = !step.target || !rect;
  const cardBelow = rect ? rect.top + rect.height / 2 < window.innerHeight / 2 : false;

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label="Tour do Lyvo">
      {/* fundo escuro com recorte no alvo */}
      {rect ? (
        <div className="pointer-events-none absolute rounded-2xl ring-2 ring-white/90 transition-all duration-300 ease-out"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height, boxShadow: '0 0 0 9999px rgba(5,10,20,0.62)' }} />
      ) : (
        <div className="absolute inset-0 bg-[rgba(5,10,20,0.62)] transition-opacity" />
      )}
      {/* bloqueia cliques no app durante o tour */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      <div className={`absolute inset-x-0 flex justify-center px-4 transition-all duration-300 ${centered ? 'top-1/2 -translate-y-1/2' : cardBelow ? '' : ''}`}
        style={centered ? undefined : cardBelow
          ? { top: Math.min(rect!.top + rect!.height + 14, window.innerHeight - 260) }
          : { bottom: Math.min(window.innerHeight - rect!.top + 14, window.innerHeight - 260) }}>
        <div key={i} className="w-full max-w-sm animate-[tourIn_.28s_ease-out] rounded-3xl bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-xl">{step.emoji}</span>
              <p className="font-poppins text-lg font-bold leading-tight text-gray-900">{step.title}</p>
            </div>
            <button onClick={() => finish(false)} aria-label="Pular tour" className="-mr-1 -mt-1 rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
          </div>
          <div className="mt-2.5 text-sm leading-relaxed text-gray-600">{step.body}</div>

          <div className="mt-4 flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-label={`Passo ${i + 1} de ${TOUR_STEPS.length}`}>
              {TOUR_STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-lyvo-primary' : k < i ? 'w-1.5 bg-teal-300' : 'w-1.5 bg-gray-200'}`} />)}
            </div>
            {i > 0 && !last && <button onClick={back} aria-label="Voltar" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><ArrowLeft className="h-4 w-4" /></button>}
            <button onClick={next} className="flex items-center gap-1.5 rounded-full bg-lyvo-primary px-4 py-2 text-sm font-bold text-white hover:bg-lyvo-dark">
              {i === 0 ? 'Começar' : last ? 'Fazer meu 1º lançamento' : 'Próximo'}{!last && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
          {i === 0 && <button onClick={() => finish(false)} className="mt-3 w-full text-center text-xs font-semibold text-gray-400">Agora não</button>}
        </div>
      </div>
      <style>{`@keyframes tourIn{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

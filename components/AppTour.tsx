// Tour do Lyvo: um "celular" dentro do cartão mostra cada função acontecendo (telas animadas que replicam o app),
// com texto curto e narração opcional por voz. Aparece uma vez por conta; dá para rever em Perfil.
import React, { useEffect, useRef, useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { X, ArrowRight, ArrowLeft, Volume2, VolumeX, Check, FileText, Send, Mic, Camera, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { auth, db } from '../services/firebase';

const EASE = 'cubic-bezier(.22,1,.36,1)';

// ─── linha do tempo: avança fases em loop ────────────────────────────────────
function useTimeline(durations: number[], loop = true) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!loop && phase >= durations.length - 1) return;
    const t = setTimeout(() => setPhase((p) => (p + 1) % durations.length), durations[phase]);
    return () => clearTimeout(t);
  }, [phase]);
  return phase;
}
/** Texto sendo digitado. */
function useTyping(text: string, active: boolean, speed = 55) {
  const [n, setN] = useState(0);
  useEffect(() => { setN(0); }, [text, active]);
  useEffect(() => {
    if (!active || n >= text.length) return;
    const t = setTimeout(() => setN(n + 1), speed);
    return () => clearTimeout(t);
  }, [n, active, text]);
  return text.slice(0, active ? n : 0);
}
/** Número contando até o valor. */
function useCount(to: number, active: boolean, ms = 900) {
  const [v, setV] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    if (!active) { cur.current = 0; setV(0); return; }
    const start = performance.now(), from = cur.current;
    let raf = 0;
    const tick = (now: number) => { const p = Math.min(1, (now - start) / ms); cur.current = from + (to - from) * (1 - Math.pow(1 - p, 3)); setV(cur.current); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, active]);
  return v;
}
const brl = (v: number, cents = false) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;

// ─── moldura do celular ──────────────────────────────────────────────────────
function Phone({ title, children, tone = 'light' }: { title: string; children: React.ReactNode; tone?: 'light' | 'chat' }) {
  return (
    <div className="relative mx-auto h-full w-full max-w-[250px] rounded-[2.2rem] bg-gray-900 p-[7px] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)]">
      <div className={`relative flex h-full flex-col overflow-hidden rounded-[1.75rem] ${tone === 'chat' ? 'bg-[#E5DDD5]' : 'bg-[#F5F7FA]'}`}>
        <div className="relative flex items-center justify-between bg-white px-4 pb-1.5 pt-2 text-[9px] font-semibold text-gray-900">
          <span>9:41</span><span className="absolute left-1/2 top-1.5 h-3.5 w-16 -translate-x-1/2 rounded-full bg-gray-900" /><span>100%</span>
        </div>
        <div className="flex items-center gap-1.5 border-b border-gray-100 bg-white px-3 pb-2">
          <img src="/brand/lyvo-icon-128.png" alt="" className="h-4 w-4" />
          <span className="text-[11px] font-bold text-gray-900">{title}</span>
        </div>
        <div className="relative flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
const Pop: React.FC<{ show: boolean; children: React.ReactNode; className?: string; delay?: number }> = ({ show, children, className = '', delay = 0 }) => (
  <div className={className} style={{ opacity: show ? 1 : 0, transform: show ? 'none' : 'translateY(8px) scale(.97)', transition: `opacity .45s ${EASE} ${delay}ms, transform .45s ${EASE} ${delay}ms` }}>{children}</div>
);
const Finger = ({ x, y, tap }: { x: string; y: string; tap: boolean }) => (
  <div className="pointer-events-none absolute z-20 h-7 w-7 rounded-full border-2 border-white bg-gray-900/30 shadow-lg"
    style={{ left: x, top: y, transform: `translate(-50%,-50%) scale(${tap ? 0.8 : 1})`, transition: `left .7s ${EASE}, top .7s ${EASE}, transform .15s` }} />
);

// ─── cenas ───────────────────────────────────────────────────────────────────
function SceneWelcome() {
  const p = useTimeline([300, 500, 500, 600, 4000], false);
  const items = [['💬', 'Chat'], ['📊', 'Finanças'], ['📅', 'Agenda']];
  return (
    <Phone title="Lyvo">
      <div className="flex h-full flex-col items-center justify-center gap-5 px-4">
        <Pop show={p >= 0}><img src="/brand/lyvo-icon-128.png" alt="" className="h-16 w-16" /></Pop>
        <div className="flex gap-2">
          {items.map(([e, l], k) => (
            <Pop key={l} show={p >= k + 1}><div className="flex w-16 flex-col items-center rounded-2xl bg-white py-2.5 shadow-sm"><span className="text-xl">{e}</span><span className="mt-1 text-[9px] font-bold text-gray-700">{l}</span></div></Pop>
          ))}
        </div>
        <Pop show={p >= 4}><p className="text-center text-[11px] font-semibold text-gray-600">Tudo num lugar só.</p></Pop>
      </div>
    </Phone>
  );
}

const CHAT_SCRIPT = [
  { u: 'paguei 45 no mercado no pix', a: '✅ Despesa · R$ 45,00\nMercado · Alimentação · Pix' },
  { u: 'comprei um tênis de 300 no nubank em 3x', a: '💳 3x de R$ 100,00 no Nubank\nPrimeira parcela na fatura de jan' },
  { u: 'recebi 4000 de salário', a: '💰 Receita · R$ 4.000,00\nSalário · hoje' },
  { u: 'dentista sexta às 14h', a: '📅 Marcado: Dentista\nsex 12/12 às 14:00' },
];
function SceneChat() {
  const [k, setK] = useState(0);
  const [stage, setStage] = useState<'type' | 'sent' | 'answer'>('type');
  const item = CHAT_SCRIPT[k];
  const typed = useTyping(item.u, stage === 'type', 45);
  const [log, setLog] = useState<{ u: string; a: string }[]>([]);
  useEffect(() => {
    if (stage === 'type' && typed.length === item.u.length) { const t = setTimeout(() => setStage('sent'), 350); return () => clearTimeout(t); }
    if (stage === 'sent') { const t = setTimeout(() => setStage('answer'), 700); return () => clearTimeout(t); }
    if (stage === 'answer') {
      const t = setTimeout(() => { setLog((l) => [...l, item].slice(-2)); setK((k + 1) % CHAT_SCRIPT.length); setStage('type'); }, 1700);
      return () => clearTimeout(t);
    }
  }, [stage, typed]);
  return (
    <Phone title="Lyvo Assistente" tone="chat">
      <div className="flex h-full flex-col">
        <div className="flex flex-1 flex-col justify-end gap-1.5 overflow-hidden p-2.5">
          {log.map((m, i) => (
            <div key={`${i}-${m.u}`} className="space-y-1.5 opacity-60">
              <div className="flex justify-end"><span className="max-w-[80%] rounded-2xl rounded-tr-sm bg-[#3A86FF] px-2.5 py-1.5 text-[10px] text-white">{m.u}</span></div>
              <div className="flex"><span className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-tl-sm bg-white px-2.5 py-1.5 text-[10px] text-gray-800">{m.a}</span></div>
            </div>
          ))}
          <Pop show={stage !== 'type'} className="flex justify-end"><span className="max-w-[80%] rounded-2xl rounded-tr-sm bg-[#3A86FF] px-2.5 py-1.5 text-[10px] text-white">{item.u}</span></Pop>
          {stage === 'sent' && <div className="flex"><span className="rounded-2xl bg-white px-3 py-2 text-[10px] text-gray-400"><span className="tour-dots">● ● ●</span></span></div>}
          <Pop show={stage === 'answer'} className="flex"><span className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-tl-sm bg-white px-2.5 py-1.5 text-[10px] font-medium text-gray-800 shadow-sm">{item.a}</span></Pop>
        </div>
        <div className="flex items-center gap-1.5 bg-white p-2">
          <div className="flex flex-1 items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5">
            <span className="min-h-[12px] flex-1 truncate text-[10px] text-gray-800">{stage === 'type' ? typed : ''}{stage === 'type' && <span className="tour-caret">|</span>}</span>
            <Camera className="h-3 w-3 text-gray-400" /><Mic className="h-3 w-3 text-gray-400" />
          </div>
          <span className={`flex h-6 w-6 items-center justify-center rounded-full ${stage === 'type' && typed ? 'bg-[#3A86FF]' : 'bg-gray-200'}`}><Send className="h-3 w-3 text-white" /></span>
        </div>
      </div>
    </Phone>
  );
}

function SceneSummary() {
  const p = useTimeline([200, 1300, 1600, 1400, 1800]);
  const inc = useCount(4000, p >= 1), exp = useCount(1245, p >= 1);
  const hidden = p === 3;
  const val = (v: number) => (hidden ? 'R$ ••••' : brl(v));
  return (
    <Phone title="Financeiro">
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between text-[10px] text-gray-500"><span className="font-semibold">Dezembro 2026</span>
          <span className={`flex h-6 w-6 items-center justify-center rounded-full ${p === 2 || p === 3 ? 'bg-teal-50 ring-2 ring-teal-300' : 'bg-gray-100'}`} style={{ transition: 'all .3s' }}>{hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}</span></div>
        <div className="rounded-xl border-l-4 border-emerald-500 bg-white p-2.5 shadow-sm"><p className="text-[8px] font-bold uppercase text-gray-400">Receitas</p><p className="text-sm font-bold text-emerald-600">{val(inc)}</p></div>
        <div className="rounded-xl border-l-4 border-red-400 bg-white p-2.5 shadow-sm"><p className="text-[8px] font-bold uppercase text-gray-400">Despesas</p><p className="text-sm font-bold text-red-500">{val(exp)}</p></div>
        <div className="rounded-xl bg-lyvo-primary p-2.5 text-white shadow-sm"><p className="text-[8px] font-bold uppercase opacity-80">Saldo</p><p className="text-base font-bold">{val(inc - exp)}</p></div>
      </div>
    </Phone>
  );
}

function SceneBills() {
  const p = useTimeline([600, 900, 500, 1500, 900, 500, 2200]);
  const bills = [['🏠', 'Aluguel', 1800, 10], ['💡', 'Luz', 180, 15], ['📶', 'Internet', 100, 20]] as const;
  const paid0 = p >= 2, paid1 = p >= 5;
  const fingerAt = p < 3 ? ['84%', '14%'] : ['84%', '33%'];
  return (
    <Phone title="Contas Fixas">
      <div className="relative h-full space-y-2 p-3">
        {bills.map(([e, n, v, d], k) => {
          const paid = (k === 0 && paid0) || (k === 1 && paid1);
          return (
            <div key={n} className="flex items-center gap-2 rounded-xl bg-white p-2.5 shadow-sm">
              <span className="text-base">{e}</span>
              <div className="flex-1"><p className={`text-[11px] font-bold ${paid ? 'text-gray-400 line-through' : 'text-gray-900'}`} style={{ transition: 'color .3s' }}>{n}</p><p className="text-[9px] text-gray-400">vence dia {d} · {brl(v)}</p></div>
              <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold ${paid ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-50 text-orange-600'}`}>{paid ? 'PAGO' : 'ABERTO'}</span>
              <span className={`relative h-4 w-7 rounded-full ${paid ? 'bg-emerald-500' : 'bg-gray-200'}`} style={{ transition: 'background .3s' }}><span className="absolute top-0.5 h-3 w-3 rounded-full bg-white shadow" style={{ left: paid ? 14 : 2, transition: `left .3s ${EASE}` }} /></span>
            </div>
          );
        })}
        <Pop show={p >= 6}><div className="rounded-xl bg-emerald-50 p-2 text-center text-[10px] font-semibold text-emerald-800">2 de 3 pagas · falta {brl(100)} este mês</div></Pop>
        {p >= 1 && p <= 5 && <Finger x={fingerAt[0]} y={fingerAt[1]} tap={p === 2 || p === 5} />}
      </div>
    </Phone>
  );
}

function SceneSubs() {
  const p = useTimeline([700, 1200, 1300, 2600]);
  return (
    <Phone title="Assinaturas">
      <div className="space-y-2.5 p-3">
        <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 shadow-sm"><span>🎬</span><div className="flex-1"><p className="text-[11px] font-bold">Netflix</p><p className="text-[9px] text-gray-400">cartão Nubank · cobra dia 27</p></div><b className="text-[11px]">R$ 55,90</b></div>
        <div className="flex items-center gap-2 rounded-xl bg-white p-2.5 shadow-sm"><span>🏋️</span><div className="flex-1"><p className="text-[11px] font-bold">Academia</p><p className="text-[9px] text-gray-400">Pix · todo dia 5</p></div><b className="text-[11px]">R$ 120,00</b></div>
        <div className="relative h-20 overflow-hidden rounded-xl border-2 border-dashed border-purple-200 bg-purple-50/50 p-2">
          <p className="text-[9px] font-bold uppercase text-purple-700">Fatura Nubank · jan</p>
          <div className="absolute left-2 right-2 rounded-lg bg-white px-2 py-1.5 text-[10px] shadow" style={{ top: p >= 1 ? 30 : -40, opacity: p >= 1 ? 1 : 0, transition: `top .9s ${EASE}, opacity .4s` }}>🎬 Netflix · R$ 55,90 <span className="text-gray-400">· 27/12</span></div>
        </div>
        <Pop show={p >= 2}><p className="text-center text-[10px] text-gray-600">Entra <b>uma vez</b>, na fatura certa. Sem duplicar.</p></Pop>
      </div>
    </Phone>
  );
}

function SceneCards() {
  const p = useTimeline([600, 1800, 2000, 1600, 2400]);
  const days = Array.from({ length: 10 }, (_, k) => k + 1);
  return (
    <Phone title="Meus Cartões">
      <div className="space-y-2.5 p-3">
        <div className="rounded-xl bg-gradient-to-br from-purple-600 to-purple-800 p-3 text-white shadow-md">
          <div className="flex justify-between text-[10px]"><b>Nubank</b><span className="opacity-80">fatura dez</span></div>
          <p className="mt-2 text-base font-bold">R$ 1.240,00</p>
          <div className="mt-1 h-1 rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: '38%' }} /></div>
          <p className="mt-1 text-[9px] opacity-90">Melhor dia de compra: <b>5</b></p>
        </div>
        <div className="rounded-xl bg-white p-2.5 shadow-sm">
          <p className="mb-1.5 text-[9px] font-bold uppercase text-gray-400">Se você compra no dia…</p>
          <div className="flex gap-0.5">
            {days.map((d) => <span key={d} className={`flex h-5 flex-1 items-center justify-center rounded text-[8px] font-bold ${(p === 1 && d === 4) ? 'bg-orange-500 text-white scale-110' : (p >= 2 && d === 6) ? 'bg-emerald-500 text-white scale-110' : d === 5 ? 'bg-lyvo-primary text-white' : 'bg-gray-100 text-gray-500'}`} style={{ transition: 'all .3s' }}>{d}</span>)}
          </div>
          <div className="relative mt-2 h-9">
            <Pop show={p === 1 || p === 0} className="absolute inset-0"><p className="text-[10px] leading-snug text-gray-700">Dia 4: entra na fatura de <b>dez</b>, que vence logo.</p></Pop>
            <Pop show={p >= 2} className="absolute inset-0"><p className="text-[10px] leading-snug text-gray-700">Dia 5 em diante: fatura de <b>jan</b>. <span className="font-semibold text-emerald-600">Quase 40 dias para pagar.</span></p></Pop>
          </div>
        </div>
        <Pop show={p >= 3}><div className="flex items-center gap-2 rounded-xl bg-teal-50 p-2 text-[10px] text-teal-900"><FileText className="h-4 w-4 shrink-0 text-red-500" /><span><b>Importar fatura:</b> mande o PDF do banco e tudo entra sozinho.</span></div></Pop>
      </div>
    </Phone>
  );
}

function SceneTransactions() {
  const p = useTimeline([400, 400, 400, 400, 400, 2600]);
  const rows = [['🛒', 'Mercado', 'Pix · Alimentação', -45], ['👟', 'Tênis (1/3)', 'Nubank · Compras', -100], ['💰', 'Salário', 'Receita', 4000], ['⛽', 'Posto Shell', 'Débito · Transporte', -150], ['🍽️', 'Almoço', 'Pix · Alimentação', -38]] as const;
  return (
    <Phone title="Transações">
      <div className="space-y-1.5 p-3">
        {rows.map(([e, n, s, v], k) => (
          <Pop key={n} show={p >= k}><div className="flex items-center gap-2 rounded-xl bg-white p-2 shadow-sm"><span className="text-sm">{e}</span><div className="flex-1"><p className="text-[10px] font-bold text-gray-900">{n}</p><p className="text-[8px] text-gray-400">{s}</p></div><b className={`text-[10px] ${v > 0 ? 'text-emerald-600' : 'text-gray-900'}`}>{v > 0 ? '+ ' : '− '}{brl(Math.abs(v))}</b></div></Pop>
        ))}
      </div>
    </Phone>
  );
}

function SceneForecast() {
  // 0 form vazio · 1 descrição · 2 valor · 3 dia · 4 liga "repete" · 5 salva · 6 projeção · 7 contas descontam · 8 resultado
  const p = useTimeline([500, 1300, 1100, 900, 900, 900, 1300, 1900, 3200]);
  const desc = useTyping('Salário', p >= 1, 90);
  const valor = useTyping('4.000,00', p >= 2, 80);
  const income = useCount(4000, p >= 6, 800);
  const out = [['🏠 Aluguel', 1800], ['💳 Fatura Nubank', 1240], ['💡 Luz e internet', 280], ['🎬 Assinaturas', 176]] as const;
  const outSum = out.reduce((s, [, v]) => s + v, 0);
  const result = useCount(4000 - outSum, p >= 8, 700);
  const showForm = p <= 5;
  return (
    <Phone title="Previsibilidade">
      <div className="relative h-full">
        <div className="absolute inset-0 space-y-2 p-3" style={{ opacity: showForm ? 1 : 0, transform: showForm ? 'none' : 'translateY(-14px)', transition: `all .5s ${EASE}` }}>
          <p className="text-[11px] font-bold text-gray-900">Nova receita prevista</p>
          {[['Descrição', desc], ['Valor', p >= 2 ? `R$ ${valor}` : ''], ['Todo dia', p >= 3 ? '5' : '']].map(([l, v]) => (
            <div key={l} className={`rounded-lg border bg-white px-2.5 py-1.5 ${(l === 'Descrição' && p === 1) || (l === 'Valor' && p === 2) || (l === 'Todo dia' && p === 3) ? 'border-lyvo-primary ring-2 ring-teal-100' : 'border-gray-200'}`}><p className="text-[8px] font-bold uppercase text-gray-400">{l}</p><p className="min-h-[14px] text-[11px] font-semibold text-gray-900">{v}</p></div>
          ))}
          <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-2"><span className="text-[10px] font-semibold text-gray-700">Repete todo mês</span>
            <span className={`relative h-4 w-7 rounded-full ${p >= 4 ? 'bg-lyvo-primary' : 'bg-gray-200'}`} style={{ transition: 'background .3s' }}><span className="absolute top-0.5 h-3 w-3 rounded-full bg-white shadow" style={{ left: p >= 4 ? 14 : 2, transition: `left .3s ${EASE}` }} /></span></div>
          <div className={`rounded-lg py-2 text-center text-[11px] font-bold text-white ${p >= 5 ? 'scale-95 bg-lyvo-dark' : 'bg-lyvo-primary'}`} style={{ transition: 'all .2s' }}>{p >= 5 ? '✓ Salvo' : 'Salvar'}</div>
        </div>
        <div className="absolute inset-0 space-y-1.5 p-3" style={{ opacity: showForm ? 0 : 1, transform: showForm ? 'translateY(14px)' : 'none', transition: `all .5s ${EASE}` }}>
          <p className="text-[9px] font-bold uppercase text-gray-400">Como dezembro vai fechar</p>
          <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5"><span className="text-[10px] font-semibold text-emerald-800">💰 Salário · dia 5</span><b className="text-[11px] text-emerald-700">+ {brl(income)}</b></div>
          {out.map(([n, v], k) => (
            <Pop key={n} show={p >= 7} delay={k * 160}><div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 shadow-sm"><span className="text-[10px] text-gray-700">{n}</span><b className="text-[10px] text-orange-600">− {brl(v)}</b></div></Pop>
          ))}
          <Pop show={p >= 8}><div className="mt-1 flex items-center justify-between rounded-xl bg-lyvo-primary px-3 py-2 text-white shadow-md"><span className="text-[10px] font-semibold">Vai sobrar</span><b className="text-sm">+ {brl(result)}</b></div></Pop>
        </div>
      </div>
    </Phone>
  );
}

function SceneLimits() {
  const p = useTimeline([500, 1400, 1200, 2600]);
  const rows = [['🍽️ Alimentação', 85, 600], ['🚗 Transporte', 40, 400], ['🎉 Lazer', 62, 300]] as const;
  return (
    <Phone title="Limites por categoria">
      <div className="relative h-full space-y-2.5 p-3">
        {rows.map(([n, pct, cap], k) => (
          <div key={n} className="rounded-xl bg-white p-2.5 shadow-sm">
            <div className="mb-1 flex justify-between text-[10px]"><span className="font-semibold text-gray-800">{n}</span><span className={`font-bold ${pct >= 80 && p >= 2 ? 'text-orange-600' : 'text-gray-500'}`}>{p >= 1 ? pct : 0}% de {brl(cap)}</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full" style={{ width: p >= 1 ? `${pct}%` : '0%', background: pct >= 80 && p >= 2 ? '#f47230' : '#0D9488', transition: `width 1.1s ${EASE} ${k * 150}ms, background .4s` }} /></div>
          </div>
        ))}
        <Pop show={p >= 2}><div className="rounded-xl bg-gray-900 px-3 py-2 text-[10px] text-white shadow-lg">⚠️ Você já usou <b>85%</b> de Alimentação e ainda faltam 12 dias.</div></Pop>
      </div>
    </Phone>
  );
}

function SceneGoals() {
  const p = useTimeline([600, 1300, 1400, 2600]);
  const saved = useCount(p >= 3 ? 3100 : 2700, p >= 1, 900);
  return (
    <Phone title="Metas">
      <div className="space-y-2.5 p-3">
        <div className="rounded-xl bg-white p-3 shadow-sm">
          <div className="flex items-center gap-2"><span className="text-xl">✈️</span><div className="flex-1"><p className="text-[11px] font-bold">Viagem de julho</p><p className="text-[9px] text-gray-400">{brl(saved)} de R$ 5.000</p></div><b className="text-[12px]">{Math.floor((saved / 5000) * 100)}%</b></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-lyvo-primary" style={{ width: `${(saved / 5000) * 100}%` }} /></div>
          <p className="mt-1.5 text-[9px] text-gray-500">Guarde <b className="text-gray-800">R$ 380/mês</b> para chegar em jul/27.</p>
        </div>
        <Pop show={p >= 2}><div className="flex justify-end"><span className="rounded-2xl rounded-tr-sm bg-[#3A86FF] px-2.5 py-1.5 text-[10px] text-white">guardei 400 na viagem</span></div></Pop>
        <Pop show={p >= 3}><div className="flex"><span className="rounded-2xl rounded-tl-sm bg-white px-2.5 py-1.5 text-[10px] text-gray-800 shadow-sm">🐷 Guardado! Viagem: 62%</span></div></Pop>
      </div>
    </Phone>
  );
}

function SceneAgenda() {
  const p = useTimeline([500, 700, 700, 900, 2600]);
  const ev = [['seg', '09:00', 'Reunião', 'bg-blue-100 text-blue-800', 1], ['qua', '18:30', 'Pilates', 'bg-emerald-100 text-emerald-800', 2], ['sex', '14:00', 'Dentista', 'bg-purple-100 text-purple-800', 3]] as const;
  return (
    <Phone title="Agenda">
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between rounded-xl bg-white p-2 shadow-sm">
          <span className="text-[10px] font-semibold text-gray-700">Google Agenda</span>
          <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-600"><RefreshCw className={`h-3 w-3 ${p === 3 ? 'animate-spin' : ''}`} />{p >= 4 ? 'sincronizado' : 'conectado'}</span>
        </div>
        {ev.map(([d, h, t, c, k]) => (
          <Pop key={t} show={p >= k}><div className="flex items-center gap-2 rounded-xl bg-white p-2 shadow-sm"><span className="w-7 text-center text-[9px] font-bold uppercase text-gray-400">{d}</span><span className={`flex-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold ${c}`}>{h} · {t}</span></div></Pop>
        ))}
        <Pop show={p >= 3}><div className="flex items-center gap-2 rounded-xl bg-white p-2 shadow-sm"><span className="w-7 text-center text-[9px] font-bold uppercase text-gray-400">dia 10</span><span className="flex-1 rounded-lg bg-orange-50 px-2 py-1.5 text-[10px] font-semibold text-orange-700">💸 Vence: Aluguel</span></div></Pop>
      </div>
    </Phone>
  );
}

function SceneFinal() {
  return (
    <Phone title="Lyvo Assistente" tone="chat">
      <div className="flex h-full flex-col justify-end">
        <div className="p-3"><Pop show><div className="rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[11px] text-gray-800 shadow-sm">Pronto! Me conta um gasto de hoje. 🙂</div></Pop></div>
        <div className="flex items-center gap-1.5 bg-white p-2"><div className="tour-glow flex-1 rounded-full bg-gray-100 px-3 py-2 text-[10px] text-gray-400 ring-2 ring-teal-300">Digite aqui…</div></div>
      </div>
    </Phone>
  );
}

// ─── roteiro ─────────────────────────────────────────────────────────────────
type Step = { chapter: string; title: string; text: string; say?: string; Scene: React.FC };
export const TOUR_STEPS: Step[] = [
  { chapter: 'Boas-vindas', title: 'Seu assessor, por dentro', text: 'Em 1 minuto você vê o que o Lyvo faz por você: chat, finanças e agenda, tudo num lugar só.', Scene: SceneWelcome },
  { chapter: 'Chat', title: 'Tudo começa pelo chat', text: 'Lance qualquer coisa do seu jeito: despesa ou receita, no Pix ou no cartão, e até compromissos na agenda. Por texto, áudio ou foto do comprovante.', say: 'Tudo começa pelo chat. Escreva do seu jeito: uma despesa no Pix, uma compra parcelada no cartão, o salário que entrou, ou um compromisso. Também dá para mandar áudio ou a foto do comprovante. O Lyvo entende e lança sozinho.', Scene: SceneChat },
  { chapter: 'Finanças', title: 'O mês num olhar', text: 'Quanto entrou, quanto saiu e o saldo. O olhinho esconde os valores quando tiver gente por perto.', Scene: SceneSummary },
  { chapter: 'Finanças', title: 'Contas fixas', text: 'Cadastre aluguel, luz e internet uma vez. Todo mês, um toque marca como paga, e você vê o que ainda falta.', Scene: SceneBills },
  { chapter: 'Finanças', title: 'Assinaturas', text: 'No cartão, a cobrança entra uma vez só, na data e na fatura certa. No Pix, vira conta do mês.', Scene: SceneSubs },
  { chapter: 'Finanças', title: 'Cartões e o melhor dia', text: 'O Lyvo sabe o melhor dia de compra de cada cartão: comprando a partir dele, a compra cai na fatura seguinte e você ganha quase 40 dias para pagar. E dá para importar a fatura em PDF.', say: 'Cada cartão tem o seu melhor dia de compra. Comprando antes dele, a compra entra na fatura deste mês. A partir dele, vai para a fatura seguinte, e você ganha quase quarenta dias para pagar. O Lyvo faz essa conta para você. E, se quiser, importe o PDF da fatura e tudo entra de uma vez.', Scene: SceneCards },
  { chapter: 'Finanças', title: 'Tudo o que aconteceu', text: 'Cada lançamento do mês com valor, forma de pagamento e categoria. Toque para editar ou apagar.', Scene: SceneTransactions },
  { chapter: 'Finanças', title: 'Previsibilidade', text: 'Cadastre uma vez o que se repete, como o salário. O Lyvo junta com contas, faturas e assinaturas e mostra hoje como o mês vai fechar.', say: 'Agora, a previsibilidade. Cadastre uma vez o que se repete, como o seu salário, todo dia cinco. O Lyvo junta com o aluguel, as contas, a fatura do cartão e as assinaturas, e mostra hoje quanto vai sobrar no fim do mês.', Scene: SceneForecast },
  { chapter: 'Finanças', title: 'Limites por categoria', text: 'Defina quanto quer gastar em cada categoria. Quando estiver chegando perto, o Lyvo avisa.', Scene: SceneLimits },
  { chapter: 'Finanças', title: 'Metas', text: 'Separe dinheiro para seus planos. O Lyvo calcula quanto guardar por mês, e você guarda até pelo chat.', Scene: SceneGoals },
  { chapter: 'Agenda', title: 'Agenda junto', text: 'Compromissos e vencimentos no mesmo lugar, sincronizados com o seu Google Agenda.', Scene: SceneAgenda },
  { chapter: 'Pronto', title: 'Agora é com você', text: 'Faça seu primeiro lançamento: escreva um gasto de hoje no chat. Leva 5 segundos. Dá para rever este tour em Perfil.', say: 'Agora é com você. Escreva um gasto de hoje no chat. Leva cinco segundos.', Scene: SceneFinal },
];

const TOUR_KEY = 'lyvo_tour_done';
export const tourSeenLocally = () => { try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; } };
async function markDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* */ }
  const uid = auth.currentUser?.uid;
  if (uid) await setDoc(doc(db, 'users', uid), { tourDoneAt: serverTimestamp() }, { merge: true }).catch(() => undefined);
}

// ─── narração (voz do próprio aparelho, em português) ────────────────────────
const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
function pickVoice() {
  const vs = window.speechSynthesis?.getVoices?.() || [];
  const pt = vs.filter((v) => /^pt(-|_)BR/i.test(v.lang));
  return pt.find((v) => /natural|neural|premium|enhanced|luciana|francisca|google/i.test(v.name)) || pt[0] || vs.find((v) => /^pt/i.test(v.lang)) || null;
}
function speak(text: string) {
  if (!canSpeak()) return;
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) u.voice = v;
  u.lang = 'pt-BR'; u.rate = 1.04; u.pitch = 1;
  s.speak(u);
}

// ─── tour ────────────────────────────────────────────────────────────────────
export default function AppTour({ onClose }: { onTab?: (t: any) => void; onClose: (finished: boolean) => void }) {
  const [i, setI] = useState(0);
  const [voice, setVoice] = useState(false);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;
  const Scene = step.Scene;
  const startedRef = useRef(false);

  useEffect(() => { if (canSpeak()) window.speechSynthesis.getVoices(); }, []);
  useEffect(() => { if (voice && startedRef.current) speak(step.say || `${step.title}. ${step.text}`); }, [i, voice]);
  useEffect(() => () => { if (canSpeak()) window.speechSynthesis.cancel(); }, []);

  const finish = (done: boolean) => { if (canSpeak()) window.speechSynthesis.cancel(); markDone(); onClose(done); };
  const next = () => { startedRef.current = true; if (last) finish(true); else setI(i + 1); };
  const back = () => { if (i > 0) setI(i - 1); };
  const start = (withVoice: boolean) => { startedRef.current = true; setVoice(withVoice); setI(1); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); if (e.key === 'ArrowRight' && i > 0) next(); if (e.key === 'ArrowLeft') back(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[rgba(5,10,20,0.72)] p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Tour do Lyvo"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top))', paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
      <div className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-[2rem] bg-gradient-to-b from-teal-50 to-white shadow-[0_30px_80px_-10px_rgba(0,0,0,0.55)] sm:max-w-3xl sm:flex-row">
        <div className="relative flex shrink-0 items-center justify-center px-6 pb-2 pt-5 sm:w-[46%] sm:py-8" style={{ height: 'min(52vh, 440px)' }}>
          <div key={i} className="tour-scene h-full w-full"><Scene /></div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col bg-white p-5 sm:justify-center sm:p-8">
          <div className="mb-3 h-1 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-lyvo-primary" style={{ width: `${((i + 1) / TOUR_STEPS.length) * 100}%`, transition: `width .55s ${EASE}` }} />
          </div>
          <div key={i} className="tour-text min-h-0 flex-1 overflow-y-auto sm:flex-none">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-lyvo-primary">{step.chapter} · {i + 1}/{TOUR_STEPS.length}</p>
                <p className="mt-0.5 font-poppins text-xl font-bold leading-tight text-gray-900">{step.title}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {i > 0 && canSpeak() && (
                  <button onClick={() => { if (voice) window.speechSynthesis.cancel(); setVoice(!voice); startedRef.current = true; }} aria-label={voice ? 'Desligar narração' : 'Ligar narração'}
                    className={`rounded-full p-1.5 ${voice ? 'bg-teal-50 text-lyvo-primary' : 'text-gray-400 hover:bg-gray-100'}`}>{voice ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
                )}
                <button onClick={() => finish(false)} aria-label="Fechar tour" className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-4 w-4" /></button>
              </div>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">{step.text}</p>
          </div>

          {i === 0 ? (
            <div className="mt-4 space-y-2">
              {canSpeak() && <button onClick={() => start(true)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white hover:bg-lyvo-dark"><Volume2 className="h-4 w-4" />Começar com narração</button>}
              <button onClick={() => start(false)} className={`w-full rounded-xl py-3 text-sm font-bold ${canSpeak() ? 'border border-gray-200 text-gray-700 hover:bg-gray-50' : 'bg-lyvo-primary text-white'}`}>{canSpeak() ? 'Começar sem som' : 'Começar'}</button>
              <button onClick={() => finish(false)} className="w-full pt-1 text-xs font-semibold text-gray-400">Agora não</button>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-2">
              <button onClick={back} aria-label="Voltar" className="rounded-full border border-gray-200 p-2.5 text-gray-600 hover:bg-gray-50"><ArrowLeft className="h-4 w-4" /></button>
              <button onClick={next} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white hover:bg-lyvo-dark">
                {last ? <><Check className="h-4 w-4" />Fazer meu 1º lançamento</> : <>Próximo<ArrowRight className="h-4 w-4" /></>}
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .tour-scene{animation:tourScene .6s ${EASE} both}
        .tour-text{animation:tourText .5s ${EASE} both}
        .tour-caret{animation:tourBlink 1s steps(1) infinite;color:#3A86FF;margin-left:1px}
        .tour-dots{animation:tourDots 1s ease-in-out infinite;letter-spacing:2px}
        .tour-glow{animation:tourGlow 1.6s ease-in-out infinite}
        @keyframes tourScene{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
        @keyframes tourText{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        @keyframes tourBlink{50%{opacity:0}}
        @keyframes tourDots{50%{opacity:.35}}
        @keyframes tourGlow{50%{box-shadow:0 0 0 4px rgba(13,148,136,.18)}}
        @media (prefers-reduced-motion: reduce){.tour-scene,.tour-text,.tour-dots,.tour-glow{animation:none!important}}
      `}</style>
    </div>
  );
}

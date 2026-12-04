// Zerar dados: tudo (escolhendo o quê) ou só um período. Mostra exatamente o que vai sumir e pede confirmação digitada.
import React, { useMemo, useState } from 'react';
import { X, AlertTriangle, Loader2, Check } from 'lucide-react';
import { store } from '../services/firestoreStore';
import { buildResetPlan, ResetScope } from '../services/resetData';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const label = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(0, 4)}`;
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const WORD = 'ZERAR';

const ALL_OPTIONS: { key: 'transactions' | 'bills' | 'forecasts' | 'goals' | 'cards' | 'events'; title: string; hint: string; def: boolean }[] = [
  { key: 'transactions', title: 'Lançamentos', hint: 'Receitas, despesas e compras no cartão', def: true },
  { key: 'bills', title: 'Contas fixas e assinaturas', hint: 'Os cadastros e o histórico de pagos', def: true },
  { key: 'forecasts', title: 'Previsões', hint: 'Receitas e despesas previstas', def: true },
  { key: 'goals', title: 'Metas', hint: 'As caixinhas e o que foi guardado', def: true },
  { key: 'cards', title: 'Cartões', hint: 'Os cartões cadastrados', def: false },
  { key: 'events', title: 'Agenda', hint: 'Eventos do Lyvo. Nada é apagado no Google Agenda', def: false },
];

export default function ResetData({ onClose }: { onClose: () => void }) {
  const now = new Date();
  // meses que têm algum lançamento, para o período não oferecer meses vazios
  const months = useMemo(() => {
    const ks = new Set<string>([ym(now)]);
    store.transactions.forEach((t: any) => { const k = String((t.relatedCardId && t.billingMonth) || t.date || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(k)) ks.add(k); });
    return [...ks].sort();
  }, []);
  const [mode, setMode] = useState<'PERIOD' | 'ALL'>('PERIOD');
  const [from, setFrom] = useState(ym(now));
  const [to, setTo] = useState(ym(now));
  const [opts, setOpts] = useState(() => Object.fromEntries(ALL_OPTIONS.map((o) => [o.key, o.def])) as Record<string, boolean>);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState('');

  const scope: ResetScope = mode === 'PERIOD' ? { mode, from: from <= to ? from : to, to: from <= to ? to : from } : { mode, ...(opts as any) };
  const plan = useMemo(() => buildResetPlan({
    transactions: store.transactions, fixedBills: store.fixedBills, forecasts: store.forecasts, goals: store.goals, creditCards: store.creditCards, events: store.events,
  }, scope), [mode, from, to, opts]);
  const c = plan.counts;
  const summary = [
    c.transactions && `${c.transactions} lançamento(s)`, c.bills && `${c.bills} conta(s) fixa(s)/assinatura(s)`, c.forecasts && `${c.forecasts} previsão(ões)`,
    c.goals && `${c.goals} meta(s)`, c.cards && `${c.cards} cartão(ões)`, c.events && `${c.events} evento(s)`,
  ].filter(Boolean) as string[];
  const canRun = plan.delete.length > 0 && typed.trim().toUpperCase() === WORD && !busy;

  const run = async () => {
    if (!canRun) return;
    setBusy(true); setErr('');
    try { await store.applyResetPlan(plan); setDone(plan.delete.length); }
    catch (e) { console.error(e); setErr('Não consegui apagar tudo. Tente de novo; o que já foi apagado não volta.'); }
    finally { setBusy(false); }
  };

  const sel = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-800 focus:border-red-400 focus:outline-none';
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={busy ? undefined : onClose}>
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Zerar dados">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">Zerar dados</h3>
          <button onClick={onClose} disabled={busy} className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-30" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        {done !== null ? (
          <div className="px-6 py-8 text-center" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }}>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50"><Check className="h-7 w-7 text-emerald-600" /></div>
            <p className="mt-4 text-lg font-bold text-gray-900">Pronto, dados zerados</p>
            <p className="mt-1 text-sm text-gray-500">{done} item(ns) apagado(s).</p>
            <button onClick={onClose} className="mt-6 w-full rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white">Fechar</button>
          </div>
        ) : (
          <>
            <div className="space-y-5 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 text-sm font-semibold" role="radiogroup">
                {([['PERIOD', 'Um período'], ['ALL', 'Tudo']] as const).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={mode === k} onClick={() => { setMode(k); setTyped(''); }}
                    className={`rounded-lg py-2 ${mode === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>{l}</button>
                ))}
              </div>

              {mode === 'PERIOD' ? (
                <div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="mb-1 text-xs font-semibold text-gray-500">De</p>
                      <select className={sel} value={from} onChange={(e) => { setFrom(e.target.value); setTyped(''); }}>{months.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></div>
                    <div><p className="mb-1 text-xs font-semibold text-gray-500">Até</p>
                      <select className={sel} value={to} onChange={(e) => { setTo(e.target.value); setTyped(''); }}>{months.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-gray-500">
                    Apaga os lançamentos desses meses (compras no cartão pelo mês da fatura) e desmarca as contas e faturas pagas nesses meses.
                    Cartões, contas fixas, assinaturas, previsões e metas continuam cadastrados.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {ALL_OPTIONS.map((o) => (
                    <li key={o.key}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-gray-50 p-3">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-red-500" checked={!!opts[o.key]} onChange={(e) => { setOpts({ ...opts, [o.key]: e.target.checked }); setTyped(''); }} />
                        <span className="text-sm text-gray-700"><b>{o.title}</b><br /><span className="text-xs text-gray-500">{o.hint}</span></span>
                      </label>
                    </li>
                  ))}
                  <li className="px-1 text-xs text-gray-500">Seu perfil, plano e categorias não são apagados.</li>
                </ul>
              )}

              <div className={`rounded-2xl p-4 ${plan.delete.length ? 'bg-red-50' : 'bg-gray-50'}`}>
                {plan.delete.length ? (
                  <>
                    <p className="flex items-center gap-2 text-sm font-bold text-red-700"><AlertTriangle className="h-4 w-4" />Isso não pode ser desfeito</p>
                    <p className="mt-1 text-sm text-red-700">Vai apagar {summary.join(', ')}.</p>
                    <p className="mt-2 text-xs text-red-600/80">Quer guardar uma cópia antes? Em Finanças → Relatório anual → Baixar planilha.</p>
                  </>
                ) : <p className="text-sm text-gray-500">Nada para apagar com essa escolha.</p>}
              </div>

              {plan.delete.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-gray-500">Para confirmar, digite <b>{WORD}</b></p>
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" placeholder={WORD}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold tracking-widest focus:border-red-400 focus:outline-none" />
                </div>
              )}
              {err && <p className="text-sm text-red-600">{err}</p>}
            </div>

            <div className="border-t border-gray-100 px-6 py-4" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
              <button onClick={run} disabled={!canRun}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 py-3.5 text-sm font-bold text-white hover:bg-red-600 disabled:opacity-40">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {busy ? 'Apagando…' : mode === 'PERIOD' ? `Zerar ${from === to ? label(from) : `${label(scope.mode === 'PERIOD' ? scope.from : from)} a ${label(scope.mode === 'PERIOD' ? scope.to : to)}`}` : 'Zerar tudo'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

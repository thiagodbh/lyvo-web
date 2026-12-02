import { useState } from 'react';
import { Repeat, Plus, Edit2, X, CreditCard as CardIcon, Check } from 'lucide-react';
import { store } from '../services/firestoreStore';
import { chargesIn, isCardSubscription, monthlyEquivalent, nextCharge } from '../services/subscriptions';
import type { FixedBill } from '../types';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pad = (n: number) => String(n).padStart(2, '0');
const fmtDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Props = { month: number; year: number; fmt: (v: number) => string; onChanged: () => void };

/** Painel de assinaturas: Pix funciona como conta fixa; cartão vira compra na fatura, sozinha, na data de cobrança. */
export default function SubscriptionsPanel({ month, year, fmt, onChanged }: Props) {
  const key = `${year}-${pad(month + 1)}`;
  const subs = store.getSubscriptionsByMonth(month, year).sort((a, b) => a.dueDay - b.dueDay);
  const [editing, setEditing] = useState<FixedBill | null | 'new'>(null);
  const [expand, setExpand] = useState(false);
  const monthly = subs.reduce((s, b) => s + monthlyEquivalent(b), 0);
  const today = new Date();
  const shown = expand ? subs : subs.slice(0, 4);

  return (
    <div className="bg-white p-5 rounded-3xl shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Repeat className="w-5 h-5 text-lyvo-primary" />
            <h2 className="text-lg font-bold text-lyvo-text">Assinaturas</h2>
          </div>
          {subs.length > 0 && <p className="text-xs text-gray-400 mt-0.5 ml-7">{fmt(monthly)} por mês · {subs.length} ativa{subs.length > 1 ? 's' : ''}</p>}
        </div>
        <button onClick={() => setEditing('new')} className="text-lyvo-primary text-sm font-bold flex items-center bg-teal-50 px-3 py-1.5 rounded-xl transition-colors">
          <Plus className="w-4 h-4 mr-1" /> Adicionar
        </button>
      </div>

      {subs.length === 0 ? (
        <button onClick={() => setEditing('new')} className="w-full rounded-xl border border-dashed border-gray-200 py-4 text-sm text-gray-500 hover:bg-gray-50">
          Netflix, Spotify, academia… cadastre e o Lyvo lança sozinho na data de cobrança.
        </button>
      ) : (
        <div className="space-y-1">
          {shown.map((b) => {
            const card = isCardSubscription(b) ? store.creditCards.find((c) => c.id === b.cardId) : null;
            const due = chargesIn(b, key);
            const charge = card ? store.getSubscriptionCharge(b.id, key) : null;
            const paidPix = !card && (b.paidMonths || []).includes(key);
            const next = nextCharge(b, today);
            const per = b.frequency === 'YEARLY' ? '/ano' : '/mês';
            return (
              <div key={b.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-sm font-black text-lyvo-primary">
                    {b.name.trim()[0]?.toUpperCase() || '•'}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-gray-900 text-sm">{b.name}</p>
                    <p className="truncate text-[11px] text-gray-400">
                      {fmt(b.baseValue)}{per} · {card ? <><CardIcon className="inline h-3 w-3 -mt-0.5" /> {card.name.trim()}</> : 'Pix'} · dia {b.dueDay}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {card ? (
                    charge ? <span className="flex items-center gap-1 text-[10px] font-black uppercase text-green-600"><Check className="h-3 w-3" /> Na fatura</span>
                      : <span className="text-[10px] font-bold text-gray-400">{due ? `cobra ${fmtDay(`${key}-${pad(Math.min(b.dueDay, new Date(year, month + 1, 0).getDate()))}`)}` : next ? `próx. ${MONTHS[Number(next.key.slice(5)) - 1]}` : '—'}</span>
                  ) : due ? (
                    <button onClick={() => { store.toggleFixedBillStatus(b.id, month, year); onChanged(); }}
                      className={`w-10 h-6 rounded-full p-1 transition-colors ${paidPix ? 'bg-lyvo-primary' : 'bg-gray-200'}`} aria-label={paidPix ? 'Marcar como não paga' : 'Marcar como paga'}>
                      <div className={`w-4 h-4 bg-white rounded-full shadow transform transition-transform ${paidPix ? 'translate-x-4' : ''}`} />
                    </button>
                  ) : <span className="text-[10px] font-bold text-gray-400">{next ? `próx. ${MONTHS[Number(next.key.slice(5)) - 1]}` : '—'}</span>}
                  <button onClick={() => setEditing(b)} className="p-1 text-gray-300 hover:text-lyvo-primary" aria-label={`Editar ${b.name}`}><Edit2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
          {subs.length > 4 && (
            <button onClick={() => setExpand(!expand)} className="w-full py-2 text-lyvo-primary text-xs font-black uppercase tracking-widest hover:bg-gray-50 rounded-xl">
              {expand ? 'Ver menos' : `Ver todas (${subs.length})`}
            </button>
          )}
        </div>
      )}

      {editing && <SubscriptionModal sub={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </div>
  );
}

// ─── formulário ──────────────────────────────────────────────────────────────
function SubscriptionModal({ sub, onClose, onSaved }: { sub: FixedBill | null; onClose: () => void; onSaved: () => void }) {
  const cards = store.creditCards;
  const cats = [...new Set(store.budgetLimits.map((l) => l.category.trim()).filter(Boolean))];
  const defaultCat = cats.find((c) => /assin|stream/i.test(c)) || cats.find((c) => /lazer/i.test(c)) || cats[0] || 'Outros';
  const todayIso = (() => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; })();
  const [name, setName] = useState(sub?.name || '');
  const [value, setValue] = useState(sub ? String(sub.baseValue).replace('.', ',') : '');
  const [category, setCategory] = useState(sub?.category || defaultCat);
  const [method, setMethod] = useState<'PIX' | 'CARD'>(sub?.paymentMethod || (cards.length ? 'CARD' : 'PIX'));
  const [cardId, setCardId] = useState(sub?.cardId || cards[0]?.id || '');
  const [frequency, setFrequency] = useState<'MONTHLY' | 'YEARLY'>(sub?.frequency || 'MONTHLY');
  // nova assinatura: data em branco de propósito — a pessoa escolhe quando é a próxima cobrança (evita lançar algo na hora sem querer)
  const [first, setFirst] = useState(sub ? `${sub.startMonth}-${pad(Math.min(sub.dueDay, new Date(+sub.startMonth.slice(0, 4), +sub.startMonth.slice(5, 7), 0).getDate()))}` : '');
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [err, setErr] = useState('');

  const num = parseFloat(value.replace(/\./g, '').replace(',', '.'));
  const valid = name.trim() && num > 0 && (method === 'PIX' || cardId) && /^\d{4}-\d{2}-\d{2}$/.test(first);
  const card = cards.find((c) => c.id === cardId);
  const firstDay = Number(first.slice(8, 10));
  const invoiceHint = method === 'CARD' && card && valid
    ? `Cai na fatura de ${(() => { const [y, m] = first.split('-').map(Number); const b = new Date(y, m - 1 + (firstDay >= card.bestPurchaseDay ? 1 : 0), 1); return `${MONTHS[b.getMonth()]}/${String(b.getFullYear()).slice(2)}`; })()} do ${card.name.trim()} (melhor dia de compra: ${card.bestPurchaseDay}).`
    : '';

  const save = async () => {
    if (!valid) { setErr('Preencha nome, valor e forma de pagamento.'); return; }
    setBusy(true); setErr('');
    const data = { name: name.trim(), baseValue: num, category, dueDay: firstDay, paymentMethod: method, cardId: method === 'CARD' ? cardId : null, frequency };
    try {
      // anual: mudar a data muda o mês de aniversário
      if (sub) await store.updateSubscription(sub.id, frequency === 'YEARLY' ? { ...data, startMonth: first.slice(0, 7) } : data);
      else await store.addSubscription({ ...data, startMonth: first.slice(0, 7) });
      onSaved();
    } catch (e) { console.error(e); setErr('Não consegui salvar. Tente de novo.'); } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!sub) return;
    setBusy(true);
    try { await store.cancelSubscription(sub.id); onSaved(); } catch { setErr('Não consegui cancelar.'); } finally { setBusy(false); }
  };

  const input = 'w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-semibold text-gray-900 outline-none focus:border-lyvo-primary focus:bg-white';
  const label = 'mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-500';
  const seg = (on: boolean) => `flex-1 rounded-lg py-2 text-xs font-bold transition ${on ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">{sub ? 'Editar assinatura' : 'Nova assinatura'}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div><label className={label}>Nome</label><input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Netflix, Spotify, academia…" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>Valor (R$)</label><input className={input} value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="39,90" /></div>
            <div><label className={label}>Cobrança</label>
              <div className="flex rounded-xl bg-gray-100 p-1"><button className={seg(frequency === 'MONTHLY')} onClick={() => setFrequency('MONTHLY')}>Mensal</button><button className={seg(frequency === 'YEARLY')} onClick={() => setFrequency('YEARLY')}>Anual</button></div>
            </div>
          </div>
          <div><label className={label}>{sub ? 'Dia da cobrança' : 'Próxima cobrança'}</label>
            <input type="date" className={input} value={first} onChange={(e) => setFirst(e.target.value)} />
            <p className="mt-1 text-xs text-gray-400">
              {!first ? 'Escolha a data da próxima cobrança.' : frequency === 'MONTHLY' ? `Cobra todo dia ${firstDay}.` : 'Cobra uma vez por ano nesta data.'}
              {!sub && first && first <= todayIso && method === 'CARD' ? ' Como a data é hoje ou já passou, a cobrança deste mês entra na fatura agora.' : ''}
              {sub ? ' Vale para as próximas cobranças.' : ''}
            </p>
          </div>
          <div><label className={label}>Paga com</label>
            <div className="flex rounded-xl bg-gray-100 p-1">
              <button className={seg(method === 'CARD')} onClick={() => setMethod('CARD')} disabled={!cards.length}>Cartão de crédito</button>
              <button className={seg(method === 'PIX')} onClick={() => setMethod('PIX')}>Pix / débito</button>
            </div>
            {method === 'CARD' && (cards.length ? (
              <select className={`${input} mt-2`} value={cardId} onChange={(e) => setCardId(e.target.value)}>
                {cards.map((c) => <option key={c.id} value={c.id}>{c.name.trim()}</option>)}
              </select>
            ) : <p className="mt-2 text-xs text-amber-600">Cadastre um cartão em Meus Cartões para usar esta opção.</p>)}
            <p className="mt-1.5 text-xs text-gray-500">
              {method === 'CARD'
                ? `Na data de cobrança o Lyvo lança sozinho no cartão, uma vez por ${frequency === 'MONTHLY' ? 'mês' : 'ano'}. ${invoiceHint}`
                : 'Aparece para marcar como paga no mês, como uma conta fixa.'}
            </p>
          </div>
          <div><label className={label}>Categoria</label>
            <select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
              {[...new Set([category, ...cats])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          {sub && (confirmCancel ? (
            <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              Cancelar {sub.name}? Para de cobrar a partir do próximo mês. Cobranças que já foram lançadas continuam.
              <div className="mt-2 flex gap-2">
                <button onClick={cancel} disabled={busy} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">Sim, cancelar</button>
                <button onClick={() => setConfirmCancel(false)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-700">Voltar</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmCancel(true)} className="text-sm font-semibold text-red-500">Cancelar assinatura</button>
          ))}
        </div>
        <div className="space-y-2 border-t border-gray-100 px-6 py-4" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
          {err && <p className="text-sm text-red-500">{err}</p>}
          <button onClick={save} disabled={busy || !valid} className="w-full rounded-xl bg-lyvo-primary py-3.5 font-bold text-white hover:bg-lyvo-dark disabled:opacity-50">
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

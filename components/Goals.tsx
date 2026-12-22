// Metas (caixinhas).
// Tela principal: só um cartão enxuto (as 2 metas mais próximas do prazo). Todo o resto mora na tela de Metas:
// lista, detalhe da meta, guardar/retirar, histórico, criar e editar.
import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronRight, Plus, Minus, Pencil, Trash2, Check, PiggyBank, ChevronDown } from 'lucide-react';
import { store } from '../services/firestoreStore';
import { useHideValues, brl } from '../services/privacy';
import {
  Goal, GOAL_SUGGESTIONS, emojiFor, featured, monthLabel, monthlyNeeded, monthsLeft, progress, remaining, status, STATUS_LABEL,
} from '../services/goals';

const useGoals = () => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener('lyvo:data-changed', on);
    return () => window.removeEventListener('lyvo:data-changed', on);
  }, []);
  return store.goals;
};

// sem centavos onde o espaço é curto
const short = (v: number, hidden: boolean) => (hidden ? 'R$ ••••' : `R$ ${Math.round(v).toLocaleString('pt-BR')}`);
const pct = (g: Goal) => `${Math.floor(progress(g) * 100)}%`;
const parseMoney = (s: string) => { const n = Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };

function Bar({ g, thick }: { g: Goal; thick?: boolean }) {
  const done = progress(g) >= 1;
  return (
    <div className={`${thick ? 'h-2.5' : 'h-1.5'} overflow-hidden rounded-full bg-gray-100`}>
      <div className={`h-full rounded-full transition-all ${done ? 'bg-emerald-500' : 'bg-lyvo-primary'}`} style={{ width: `${Math.max(progress(g) * 100, g.saved > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

// ─── Cartão da tela principal ────────────────────────────────────────────────
export function GoalsCard() {
  const goals = useGoals();
  const [hidden] = useHideValues();
  const [open, setOpen] = useState<null | 'list' | 'new' | string>(null);
  const top = featured(goals, 2);
  const active = goals.filter((g) => !g.completedAt).length;

  return (
    <>
      {goals.length === 0 ? (
        <button onClick={() => setOpen('new')} className="flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left shadow-sm transition-shadow hover:shadow-md">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50"><PiggyBank className="h-5 w-5 text-lyvo-primary" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-gray-900">Metas</span>
            <span className="block text-xs text-gray-500">Separe dinheiro para seus planos</span>
          </span>
          <span className="shrink-0 rounded-full bg-lyvo-primary px-3 py-1.5 text-xs font-bold text-white">Criar meta</span>
        </button>
      ) : (
        <div className="rounded-3xl bg-white p-5 shadow-sm">
          <button onClick={() => setOpen('list')} className="mb-3 flex w-full items-center justify-between text-left">
            <span className="flex items-center gap-2 text-lg font-bold text-lyvo-text"><PiggyBank className="h-5 w-5 text-lyvo-primary" />Metas</span>
            <span className="flex items-center text-xs font-bold text-lyvo-primary">{active > top.length ? `Ver todas (${active})` : 'Ver todas'}<ChevronRight className="h-4 w-4" /></span>
          </button>
          {top.length === 0 && <p className="text-sm text-gray-500">Todas as metas foram batidas. 🎉</p>}
          <ul className="space-y-3.5">
            {top.map((g) => (
              <li key={g.id}>
                <button onClick={() => setOpen(g.id)} className="w-full text-left">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl leading-none">{g.emoji}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{g.name}</span>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-gray-900">{pct(g)}</span>
                  </div>
                  <div className="mt-2 pl-8"><Bar g={g} /></div>
                  <p className="mt-1 pl-8 text-xs tabular-nums text-gray-500">{short(g.saved, hidden)} de {short(g.target, hidden)}</p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && <GoalsScreen initial={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ─── Tela de Metas ───────────────────────────────────────────────────────────
export function GoalsScreen({ initial, onClose }: { initial: 'list' | 'new' | string; onClose: () => void }) {
  const goals = useGoals();
  const [hidden] = useHideValues();
  const [detail, setDetail] = useState<string | null>(initial !== 'list' && initial !== 'new' ? initial : null);
  const [form, setForm] = useState<null | 'new' | string>(initial === 'new' ? 'new' : null);
  const [showDone, setShowDone] = useState(false);
  const active = goals.filter((g) => !g.completedAt);
  const done = goals.filter((g) => g.completedAt);
  const total = goals.reduce((s, g) => s + g.saved, 0);
  const g = goals.find((x) => x.id === detail) || null;

  // abriu direto em "nova meta" ou numa meta: fechar volta para fora, não para a lista
  const closeForm = () => { setForm(null); if (initial === 'new' && !goals.length) onClose(); };

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !form && !detail) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [form, detail, onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-lyvo-bg" role="dialog" aria-modal="true" aria-label="Metas">
      <div className="bg-white shadow-sm" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3">
          <button onClick={onClose} aria-label="Fechar" className="-ml-2 rounded-full p-2 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          <h1 className="min-w-0 flex-1 truncate font-poppins text-lg font-bold text-lyvo-text">Metas</h1>
          <button onClick={() => setForm('new')} className="flex items-center gap-1 rounded-full bg-lyvo-primary px-3 py-1.5 text-sm font-bold text-white hover:bg-lyvo-dark"><Plus className="h-4 w-4" />Nova</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">
          {goals.length > 0 && (
            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <p className="text-xs font-medium text-gray-500">Guardado nas metas</p>
              <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-lyvo-primary">{brl(total, hidden)}</p>
            </div>
          )}

          {goals.length === 0 && (
            <div className="rounded-3xl bg-white p-6 text-center shadow-sm">
              <PiggyBank className="mx-auto h-10 w-10 text-lyvo-primary" />
              <p className="mt-3 font-bold text-gray-900">Separe dinheiro para o que importa</p>
              <p className="mt-1 text-sm text-gray-500">Defina quanto quer juntar e até quando. O Lyvo diz quanto guardar por mês.</p>
              <button onClick={() => setForm('new')} className="mt-5 rounded-xl bg-lyvo-primary px-5 py-3 text-sm font-bold text-white">Criar primeira meta</button>
            </div>
          )}

          {active.map((x) => <GoalCard key={x.id} g={x} hidden={hidden} onOpen={() => setDetail(x.id)} />)}

          {done.length > 0 && (
            <div>
              <button onClick={() => setShowDone(!showDone)} className="flex w-full items-center justify-between px-1 py-2 text-sm font-bold text-gray-500">
                Metas batidas ({done.length})<ChevronDown className={`h-4 w-4 transition-transform ${showDone ? 'rotate-180' : ''}`} />
              </button>
              {showDone && <div className="space-y-3">{done.map((x) => <GoalCard key={x.id} g={x} hidden={hidden} onOpen={() => setDetail(x.id)} />)}</div>}
            </div>
          )}

          {goals.length > 0 && (
            <p className="px-1 text-[11px] leading-relaxed text-gray-400">
              Guardar numa meta não conta como gasto: o dinheiro continua seu, só fica separado. No chat, dá para dizer “guardei 200 na viagem”.
            </p>
          )}
        </div>
      </div>

      {g && !form && <GoalDetail g={g} hidden={hidden} onClose={() => { setDetail(null); if (initial !== 'list' && initial !== 'new') onClose(); }} onEdit={() => setForm(g.id)} />}
      {form && <GoalForm goal={form === 'new' ? null : goals.find((x) => x.id === form) || null} onClose={closeForm} onSaved={(id) => { setForm(null); if (id) setDetail(id); }} />}
    </div>
  );
}

function GoalCard({ g, hidden, onOpen }: { key?: string; g: Goal; hidden: boolean; onOpen: () => void }) {
  const st = status(g);
  const need = monthlyNeeded(g);
  return (
    <button onClick={onOpen} className="w-full rounded-3xl bg-white p-5 text-left shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-50 text-2xl">{g.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate font-bold text-gray-900">{g.name}</p>
            <p className="shrink-0 text-sm font-bold tabular-nums text-gray-900">{pct(g)}</p>
          </div>
          <p className="text-xs tabular-nums text-gray-500">{brl(g.saved, hidden)} de {brl(g.target, hidden)}{g.deadline ? ` · até ${monthLabel(g.deadline)}` : ''}</p>
        </div>
      </div>
      <div className="mt-3"><Bar g={g} thick /></div>
      <p className={`mt-2.5 text-xs font-medium ${st === 'DONE' ? 'text-emerald-600' : st === 'BEHIND' || st === 'LATE' ? 'text-orange-600' : 'text-gray-500'}`}>
        {st === 'DONE' ? 'Meta batida 🎉' : st === 'LATE' ? `Prazo passou · faltam ${brl(remaining(g), hidden)}` : need > 0 ? `${st === 'ON_TRACK' ? 'No ritmo · ' : ''}Guarde ${brl(need, hidden)}/mês` : `Faltam ${brl(remaining(g), hidden)}`}
      </p>
    </button>
  );
}

// ─── Detalhe da meta ─────────────────────────────────────────────────────────
function GoalDetail({ g, hidden, onClose, onEdit }: { g: Goal; hidden: boolean; onClose: () => void; onEdit: () => void }) {
  const [move, setMove] = useState<null | 'in' | 'out'>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const st = status(g);
  const need = monthlyNeeded(g);
  const m = monthsLeft(g);
  const p = progress(g);
  const R = 52, C = 2 * Math.PI * R;

  return (
    <Sheet onClose={onClose} label={g.name}>
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-3xl">{g.emoji}</span>
          <div>
            <p className="text-lg font-bold text-gray-900">{g.name}</p>
            <p className="text-xs text-gray-500">{g.deadline ? `Até ${monthLabel(g.deadline)}${m ? ` · ${m} ${m === 1 ? 'mês' : 'meses'}` : ''}` : 'Sem prazo'}</p>
          </div>
        </div>
        <div className="flex gap-1">
          <button onClick={onEdit} aria-label="Editar meta" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><Pencil className="h-4 w-4" /></button>
          <button onClick={onClose} aria-label="Fechar" className="rounded-full bg-gray-100 p-2 text-gray-600"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-5">
        <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={R} fill="none" stroke="#f1f5f9" strokeWidth="10" />
          <circle cx="60" cy="60" r={R} fill="none" stroke={p >= 1 ? '#10b981' : '#0D9488'} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${C * p} ${C}`} />
        </svg>
        <div className="min-w-0">
          <p className="text-3xl font-bold tabular-nums text-gray-900">{pct(g)}</p>
          <p className="text-sm tabular-nums text-gray-500">{brl(g.saved, hidden)} de {brl(g.target, hidden)}</p>
          <p className={`mt-1 text-xs font-semibold ${st === 'DONE' || st === 'ON_TRACK' ? 'text-emerald-600' : st === 'NO_DEADLINE' ? 'text-gray-500' : 'text-orange-600'}`}>{STATUS_LABEL[st]}</p>
        </div>
      </div>

      {st !== 'DONE' && (
        <p className="mt-4 rounded-2xl bg-teal-50/70 px-4 py-3 text-sm text-teal-900">
          {need > 0 ? <>Guarde <b>{brl(need, hidden)} por mês</b> para chegar em {monthLabel(g.deadline)}.</> : <>Faltam <b>{brl(remaining(g), hidden)}</b>. Sem prazo, você guarda no seu ritmo.</>}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => setMove('in')} className="flex items-center justify-center gap-1.5 rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white hover:bg-lyvo-dark"><Plus className="h-4 w-4" />Guardar</button>
        <button onClick={() => setMove('out')} disabled={g.saved <= 0} className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"><Minus className="h-4 w-4" />Retirar</button>
      </div>

      <div className="mt-6">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">Histórico</p>
        {g.entries.length === 0 && <p className="text-sm text-gray-400">Nada guardado ainda.</p>}
        <ul className="divide-y divide-gray-50">
          {g.entries.slice(0, 12).map((e, i) => (
            <li key={i} className="flex items-center justify-between py-2 text-sm">
              <span className="text-gray-600">{new Date(e.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}{e.note ? <span className="text-gray-400"> · {e.note}</span> : ''}</span>
              <span className={`font-semibold tabular-nums ${e.amount > 0 ? 'text-lyvo-primary' : 'text-gray-500'}`}>{e.amount > 0 ? '+' : '−'} {brl(Math.abs(e.amount), hidden)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 border-t border-gray-100 pt-4">
        {confirmDel ? (
          <div className="flex items-center gap-2">
            <p className="flex-1 text-sm text-gray-600">Excluir a meta e o histórico?</p>
            <button onClick={() => setConfirmDel(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50">Não</button>
            <button onClick={async () => { await store.deleteGoal(g.id); onClose(); }} className="rounded-lg bg-red-500 px-3 py-2 text-sm font-bold text-white">Excluir</button>
          </div>
        ) : (
          <button onClick={() => setConfirmDel(true)} className="flex items-center gap-1.5 text-sm font-semibold text-red-500"><Trash2 className="h-4 w-4" />Excluir meta</button>
        )}
      </div>

      {move && <AmountSheet g={g} mode={move} suggestion={need} hidden={hidden} onClose={() => setMove(null)} />}
    </Sheet>
  );
}

function AmountSheet({ g, mode, suggestion, hidden, onClose }: { g: Goal; mode: 'in' | 'out'; suggestion: number; hidden: boolean; onClose: () => void }) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const n = parseMoney(value);
  const max = mode === 'out' ? g.saved : Infinity;
  const chips = (mode === 'in' ? [suggestion, 50, 100, 200] : [g.saved]).filter((v, i, a) => v > 0 && a.indexOf(v) === i).slice(0, 4);
  const ok = n > 0 && n <= max;
  const save = async () => {
    if (!ok) return;
    setSaving(true);
    try { await store.moveGoal(g.id, mode === 'in' ? n : -n); onClose(); } finally { setSaving(false); }
  };
  return (
    <Sheet onClose={onClose} label={mode === 'in' ? 'Guardar' : 'Retirar'} z="z-[120]">
      <p className="text-lg font-bold text-gray-900">{mode === 'in' ? `Guardar em ${g.name}` : `Retirar de ${g.name}`}</p>
      <div className="mt-4 flex items-baseline gap-2 border-b-2 border-lyvo-primary pb-2">
        <span className="text-xl font-bold text-gray-400">R$</span>
        <input autoFocus inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()}
          className="w-full bg-transparent text-3xl font-bold tabular-nums text-gray-900 outline-none placeholder:text-gray-300" />
      </div>
      {mode === 'out' && <p className="mt-2 text-xs text-gray-500">Disponível na meta: {brl(g.saved, hidden)}</p>}
      {n > max && <p className="mt-1 text-xs text-red-500">Mais do que tem guardado.</p>}
      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c} onClick={() => setValue(String(c).replace('.', ','))} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-200">
              {mode === 'out' ? 'Tudo' : c === suggestion ? `${brl(c, hidden)} (do mês)` : brl(c, hidden)}
            </button>
          ))}
        </div>
      )}
      <button onClick={save} disabled={!ok || saving} className="mt-6 w-full rounded-xl bg-lyvo-primary py-3.5 text-sm font-bold text-white hover:bg-lyvo-dark disabled:opacity-40">
        {saving ? 'Salvando…' : mode === 'in' ? 'Guardar' : 'Retirar'}
      </button>
    </Sheet>
  );
}

// ─── Criar / editar ──────────────────────────────────────────────────────────
function GoalForm({ goal, onClose, onSaved }: { goal: Goal | null; onClose: () => void; onSaved: (id?: string) => void }) {
  const now = new Date();
  const [name, setName] = useState(goal?.name || '');
  const [emoji, setEmoji] = useState(goal?.emoji || '');
  const [target, setTarget] = useState(goal ? String(goal.target).replace('.', ',') : '');
  const [deadline, setDeadline] = useState<string>(goal?.deadline || '');
  const [initial, setInitial] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const t = parseMoney(target);
  const shownEmoji = emoji || emojiFor(name);

  // próximos 5 anos para o prazo
  const months = useMemo(() => Array.from({ length: 60 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }), []);
  const preview = t > 0 && deadline ? monthlyNeeded({ id: '', name, emoji: '', target: t, saved: (goal?.saved || 0) + (goal ? 0 : parseMoney(initial)), deadline, entries: [] }) : 0;

  const save = async () => {
    if (name.trim().length < 2) return setErr('Dê um nome para a meta.');
    if (!(t > 0)) return setErr('Informe quanto quer juntar.');
    setSaving(true);
    try {
      if (goal) { await store.updateGoal(goal.id, { name: name.trim(), emoji: shownEmoji, target: t, deadline: deadline || null }); onSaved(goal.id); }
      else { const id = await store.addGoal({ name, emoji: shownEmoji, target: t, deadline: deadline || null, initial: parseMoney(initial) }); onSaved(id || undefined); }
    } catch { setErr('Não consegui salvar. Tente de novo.'); setSaving(false); }
  };

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-3 text-base focus:border-lyvo-primary focus:outline-none';
  const label = 'mb-1.5 block text-xs font-semibold text-gray-500';
  return (
    <Sheet onClose={onClose} label={goal ? 'Editar meta' : 'Nova meta'} z="z-[110]">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-lg font-bold text-gray-900">{goal ? 'Editar meta' : 'Nova meta'}</p>
        <button onClick={onClose} aria-label="Fechar" className="rounded-full bg-gray-100 p-2 text-gray-600"><X className="h-4 w-4" /></button>
      </div>

      {!goal && (
        <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
          {GOAL_SUGGESTIONS.map((s) => (
            <button key={s.name} onClick={() => { setName(s.name); setEmoji(s.emoji); }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${name === s.name ? 'border-lyvo-primary bg-teal-50 font-semibold text-lyvo-primary' : 'border-gray-200 text-gray-700'}`}>
              {s.emoji} {s.name}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label className={label}>Nome</label>
          <div className="flex gap-2">
            <span className="flex w-12 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-2xl">{shownEmoji}</span>
            <input className={input} placeholder="Ex.: Viagem para a praia" value={name} onChange={(e) => { setName(e.target.value); setEmoji(''); }} maxLength={40} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Quero juntar</label>
            <input className={input} inputMode="decimal" placeholder="R$ 0,00" value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
          <div>
            <label className={label}>Até quando</label>
            <select className={`${input} bg-white`} value={deadline} onChange={(e) => setDeadline(e.target.value)}>
              <option value="">Sem prazo</option>
              {months.map((k) => <option key={k} value={k}>{monthLabel(k)}</option>)}
            </select>
          </div>
        </div>
        {!goal && (
          <div>
            <label className={label}>Já tenho guardado (opcional)</label>
            <input className={input} inputMode="decimal" placeholder="R$ 0,00" value={initial} onChange={(e) => setInitial(e.target.value)} />
          </div>
        )}
      </div>

      {preview > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-teal-50/70 px-4 py-3 text-sm text-teal-900">
          <Check className="mt-0.5 h-4 w-4 shrink-0" /><span>Você precisa guardar <b>{preview.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b> por mês.</span>
        </p>
      )}
      {err && <p className="mt-3 text-sm text-red-500">{err}</p>}
      <button onClick={save} disabled={saving} className="mt-5 w-full rounded-xl bg-lyvo-primary py-3.5 text-sm font-bold text-white hover:bg-lyvo-dark disabled:opacity-50">
        {saving ? 'Salvando…' : goal ? 'Salvar' : 'Criar meta'}
      </button>
    </Sheet>
  );
}

// folha que sobe de baixo no celular e vira janela no computador
function Sheet({ children, onClose, label, z = 'z-[105]' }: { children: React.ReactNode; onClose: () => void; label: string; z?: string }) {
  return (
    <div className={`fixed inset-0 ${z} flex items-end justify-center bg-black/40 sm:items-center`} onClick={onClose}>
      <div role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl" style={{ maxHeight: "calc(100dvh - max(16px, env(safe-area-inset-top)))", paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}>
        {children}
      </div>
    </div>
  );
}

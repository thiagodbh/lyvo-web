// Relatório anual: DRE do ano mês a mês, lançamentos editáveis e apoio ao Imposto de Renda, com download em Excel.
// Abre por cima de Finanças (painel à parte), não ocupa espaço na tela principal.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, ChevronLeft, ChevronRight, Download, Eye, EyeOff, Search, SlidersHorizontal, Check, AlertTriangle,
  Sparkles, Info, Loader2, FileSpreadsheet, Receipt, LayoutList, Landmark,
} from 'lucide-react';
import { store } from '../services/firestoreStore';
import { useHideValues, brl } from '../services/privacy';
import { IncomeExpenseChart } from './FinanceCharts';
import { INCOME_CATEGORIES } from '../services/categories';
import {
  Basis, buildDRE, buildIR, EDUCATION_LIMIT, Entry, entriesFor, EXPENSE_KINDS, formatDoc, INCOME_KINDS, IRKind,
  irEntries, irLabel, irOf, isValidDoc, MONTHS, norm, onlyDigits, ReportFilters, DEDUCTIBLE,
} from '../services/annualReport';
import type { Transaction } from '../types';

type Tab = 'DRE' | 'LIST' | 'IR';
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ddmm = (d: string) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`;

export default function AnnualReport({ onClose, initialYear }: { onClose: () => void; initialYear?: number }) {
  const [hidden, toggleHide] = useHideValues();
  const fmt = (v: number) => brl(v, hidden);
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('DRE');
  const [year, setYear] = useState(initialYear || new Date().getFullYear());
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(11);
  const [basis, setBasis] = useState<Basis>('COMPETENCIA');
  const [source, setSource] = useState('ALL');
  const [categories, setCategories] = useState<string[]>([]);
  const [type, setType] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [showCats, setShowCats] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [tab]);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener('lyvo:data-changed', on);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !editing) onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('lyvo:data-changed', on); window.removeEventListener('keydown', esc); };
  }, [editing, onClose]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const filters: ReportFilters = { year, from, to, basis, source, categories, type: tab === 'LIST' ? type : 'ALL', search: tab === 'LIST' ? search : '' };
  const entries = useMemo(() => entriesFor(store.transactions, store.creditCards, filters), [tick, year, from, to, basis, source, categories, type, search, tab]);
  const dreEntries = useMemo(() => entriesFor(store.transactions, store.creditCards, { ...filters, type: 'ALL', search: '' }), [tick, year, from, to, basis, source, categories]);
  const dre = useMemo(() => buildDRE(dreEntries, from, to), [dreEntries, from, to]);
  const irE = useMemo(() => irEntries(store.transactions, store.creditCards, year), [tick, year]);
  const ir = useMemo(() => buildIR(irE, year), [irE, year]);
  // categorias disponíveis no ano (sem o filtro de categoria, para poder marcar/desmarcar)
  const allCats = useMemo(() => {
    const es = entriesFor(store.transactions, store.creditCards, { ...filters, categories: [], type: 'ALL', search: '' });
    const m = new Map<string, 'INCOME' | 'EXPENSE'>();
    es.forEach((e) => m.set(e.category, e.type));
    return [...m.entries()].sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] === 'INCOME' ? -1 : 1));
  }, [tick, year, from, to, basis, source]);

  const pendingCount = new Set([...ir.missingDoc, ...ir.suggested].map((e) => e.t.id)).size;
  const months = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const savings = dre.sum.income > 0 ? dre.sum.result / dre.sum.income : 0;
  const now = new Date();
  const lastMonthWithData = months.filter((m) => dre.totalIncome[m] || dre.totalExpense[m]);
  const avgExpense = lastMonthWithData.length ? dre.sum.expense / lastMonthWithData.length : 0;
  const best = lastMonthWithData.length ? lastMonthWithData.reduce((a, b) => (dre.result[b] > dre.result[a] ? b : a)) : -1;
  const worst = lastMonthWithData.length ? lastMonthWithData.reduce((a, b) => (dre.result[b] < dre.result[a] ? b : a)) : -1;
  const topExp = dre.expense[0];

  const filterText = [
    from === 0 && to === 11 ? 'ano inteiro' : `${MONTHS[from]} a ${MONTHS[to]}`,
    source === 'ALL' ? 'todas as origens' : source === 'ACCOUNT' ? 'só conta' : `cartão ${store.creditCards.find((c) => c.id === source)?.name || ''}`,
    categories.length ? `categorias: ${categories.join(', ')}` : 'todas as categorias',
  ].join(' · ');

  const download = async () => {
    setBusy(true);
    try {
      const { downloadAnnualXlsx } = await import('../services/annualExport');
      await downloadAnnualXlsx({ filters: { ...filters, type: 'ALL', search: '' }, entries: dreEntries, irEntries: irE, filterText });
      setToast('Planilha baixada.');
    } catch (e) {
      console.error(e);
      setToast('Não consegui gerar a planilha. Tente de novo.');
    } finally { setBusy(false); }
  };

  const drill = (cat: string | null, m: number | null, t: 'INCOME' | 'EXPENSE' | 'ALL' = 'ALL') => {
    if (cat) setCategories([cat]);
    if (m !== null) { setFrom(m); setTo(m); }
    setType(t);
    setTab('LIST');
  };

  const confirmSuggestions = async () => {
    setBusy(true);
    try {
      for (const e of ir.suggested) await store.updateTransaction(e.t.id, { ir: { ...(e.t as any).ir, kind: e.ir.kind } } as any);
      setToast(`${ir.suggested.length} classificação(ões) confirmada(s).`);
    } catch { setToast('Não consegui salvar. Tente de novo.'); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-lyvo-bg" role="dialog" aria-modal="true" aria-label="Relatório anual">
      {/* topo */}
      <div className="bg-white shadow-sm" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <button onClick={onClose} aria-label="Fechar" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-poppins text-base font-bold text-lyvo-text sm:text-lg"><span className="sm:hidden">Relatório</span><span className="hidden sm:inline">Relatório anual</span></h1>
            <p className="hidden truncate text-xs text-lyvo-subtext sm:block">Seu ano financeiro, mês a mês</p>
          </div>
          <div className="flex items-center rounded-full bg-gray-100 px-1 py-1 text-sm font-bold text-lyvo-text">
            <button onClick={() => setYear(year - 1)} aria-label="Ano anterior" className="rounded-full p-1 hover:bg-gray-200"><ChevronLeft className="h-4 w-4" /></button>
            <span className="w-12 text-center tabular-nums">{year}</span>
            <button onClick={() => setYear(year + 1)} disabled={year >= now.getFullYear() + 1} aria-label="Próximo ano" className="rounded-full p-1 hover:bg-gray-200 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <button onClick={toggleHide} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} className="rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200">
            {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button onClick={download} disabled={busy} className="flex items-center gap-2 rounded-full bg-lyvo-primary px-3 py-2 text-sm font-bold text-white shadow-sm hover:bg-lyvo-dark disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="hidden sm:inline">Baixar Excel</span>
          </button>
        </div>
        {/* abas */}
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4">
          {([['DRE', 'Visão do ano', 'Ano', LayoutList], ['LIST', 'Lançamentos', 'Lançamentos', Receipt], ['IR', 'Imposto de Renda', 'IR', Landmark]] as const).map(([k, label, short, Icon]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${tab === k ? 'border-lyvo-primary text-lyvo-primary' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
              <Icon className="h-4 w-4" /><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span>
              {k === 'IR' && pendingCount > 0 && <span className="ml-0.5 rounded-full bg-orange-100 px-1.5 text-[10px] font-bold text-orange-700">{pendingCount}</span>}
            </button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-4">
          {tab !== 'IR' && (
            <FilterBar {...{ from, to, setFrom, setTo, basis, setBasis, source, setSource, categories, setCategories, showCats, setShowCats, allCats }} />
          )}

          {tab === 'DRE' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi label="Receitas" value={fmt(dre.sum.income)} tone="teal" />
                <Kpi label="Despesas" value={fmt(dre.sum.expense)} tone="orange" />
                <Kpi label={dre.sum.result >= 0 ? 'Sobrou no período' : 'Faltou no período'} value={hidden ? fmt(0) : `${dre.sum.result >= 0 ? '+' : '−'} ${fmt(Math.abs(dre.sum.result))}`} tone={dre.sum.result >= 0 ? 'good' : 'bad'} />
                <Kpi label="Taxa de poupança" value={hidden ? '••%' : `${(savings * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`} hint="quanto da receita sobrou" tone={savings >= 0 ? 'good' : 'bad'} />
              </div>

              {lastMonthWithData.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {topExp && <Pill>Maior gasto: <b>{topExp.category}</b> ({dre.sum.expense ? Math.round((topExp.total / dre.sum.expense) * 100) : 0}% das despesas)</Pill>}
                  <Pill>Gasto médio: <b>{fmt(avgExpense)}</b>/mês</Pill>
                  {best >= 0 && lastMonthWithData.length > 1 && <Pill>Melhor mês: <b>{MONTHS_LONG[best]}</b></Pill>}
                  {worst >= 0 && lastMonthWithData.length > 1 && worst !== best && <Pill>Mês mais apertado: <b>{MONTHS_LONG[worst]}</b></Pill>}
                </div>
              )}

              <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
                <h3 className="text-base font-bold text-gray-900">Entradas x saídas</h3>
                <p className="mb-3 text-xs text-gray-400">{basis === 'CAIXA' ? 'Base caixa' : 'Base competência'} · {from === 0 && to === 11 ? `ano de ${year}` : `${MONTHS[from]} a ${MONTHS[to]} de ${year}`}</p>
                <div className="h-[300px]">
                  <IncomeExpenseChart data={months.map((m) => ({ month: MONTHS[m], income: dre.totalIncome[m], expense: dre.totalExpense[m] }))} fmt={fmt} hidden={hidden}
                    summary={{ label: 'Resultado do período', value: dre.sum.result }} />
                </div>
              </div>

              <DRETable dre={dre} months={months} fmt={fmt} hidden={hidden} onCell={drill} />
              <p className="px-1 text-[11px] leading-relaxed text-gray-400">
                {basis === 'CAIXA'
                  ? 'Base caixa: mostra só o que entrou e saiu da conta. Compras no cartão aparecem como "pagamento de fatura" no mês em que você pagou.'
                  : 'Base competência: cada compra do cartão entra no mês da fatura, na categoria dela. O pagamento da fatura não é somado de novo, senão o gasto contaria duas vezes.'}
                {' '}Toque num valor da tabela para ver os lançamentos.
              </p>
            </>
          )}

          {tab === 'LIST' && (
            <EntryList entries={entries} fmt={fmt} type={type} setType={setType} search={search} setSearch={setSearch} onEdit={(t) => setEditing(t)} />
          )}

          {tab === 'IR' && (
            <IRPanel ir={ir} year={year} fmt={fmt} busy={busy} onEdit={(t) => setEditing(t)} onConfirm={confirmSuggestions} onDownload={download} />
          )}
        </div>
      </div>

      {editing && <EditEntry t={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setToast('Lançamento atualizado.'); }} />}

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 z-[120] flex justify-center px-4" style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}>
          <div className="rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white shadow-lg">{toast}</div>
        </div>
      )}
    </div>
  );
}

// ─── pedaços ─────────────────────────────────────────────────────────────────
function Kpi({ label, value, tone, hint }: { label: string; value: string; tone: 'teal' | 'orange' | 'good' | 'bad'; hint?: string }) {
  const color = { teal: 'text-lyvo-primary', orange: 'text-orange-600', good: 'text-emerald-600', bad: 'text-red-500' }[tone];
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className={`mt-1 truncate text-lg font-bold sm:text-xl tabular-nums tracking-tight ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-gray-400">{hint}</p>}
    </div>
  );
}

const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border border-gray-200 bg-white px-3 py-1 text-gray-600">{children}</span>
);

function FilterBar(p: {
  from: number; to: number; setFrom: (n: number) => void; setTo: (n: number) => void; basis: Basis; setBasis: (b: Basis) => void;
  source: string; setSource: (s: string) => void; categories: string[]; setCategories: (c: string[]) => void;
  showCats: boolean; setShowCats: (b: boolean) => void; allCats: [string, 'INCOME' | 'EXPENSE'][];
}) {
  const sel = 'rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-sm font-medium text-gray-800 focus:border-lyvo-primary focus:outline-none';
  const presets: [string, number, number][] = [['Ano todo', 0, 11], ['1º sem.', 0, 5], ['2º sem.', 6, 11]];
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 text-gray-400" />
        <div className="flex items-center gap-1.5">
          <select aria-label="Mês inicial" className={sel} value={p.from} onChange={(e) => { const v = Number(e.target.value); p.setFrom(v); if (v > p.to) p.setTo(v); }}>
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <span className="text-xs text-gray-400">até</span>
          <select aria-label="Mês final" className={sel} value={p.to} onChange={(e) => { const v = Number(e.target.value); p.setTo(v); if (v < p.from) p.setFrom(v); }}>
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
        </div>
        <div className="flex gap-1">
          {presets.map(([l, a, b]) => (
            <button key={l} onClick={() => { p.setFrom(a); p.setTo(b); }}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.from === a && p.to === b ? 'bg-lyvo-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{l}</button>
          ))}
        </div>
        <select aria-label="Origem" className={sel} value={p.source} onChange={(e) => p.setSource(e.target.value)}>
          <option value="ALL">Conta e cartões</option>
          <option value="ACCOUNT">Só conta</option>
          {store.creditCards.map((c) => <option key={c.id} value={c.id}>Cartão {c.name}</option>)}
        </select>
        <div className="relative">
          <button onClick={() => p.setShowCats(!p.showCats)} className={`${sel} flex items-center gap-1.5`}>
            Categorias {p.categories.length > 0 && <span className="rounded-full bg-lyvo-primary px-1.5 text-[10px] font-bold text-white">{p.categories.length}</span>}
          </button>
          {p.showCats && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => p.setShowCats(false)} />
              <div className="absolute left-0 z-20 mt-1 max-h-72 w-64 overflow-y-auto rounded-2xl border border-gray-100 bg-white p-2 shadow-xl">
                <div className="mb-1 flex items-center justify-between px-2 py-1">
                  <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Filtrar</span>
                  {p.categories.length > 0 && <button onClick={() => p.setCategories([])} className="text-xs font-semibold text-lyvo-primary">Limpar</button>}
                </div>
                {p.allCats.length === 0 && <p className="px-2 py-3 text-xs text-gray-400">Sem lançamentos no período.</p>}
                {p.allCats.map(([c, t]) => {
                  const on = p.categories.includes(c);
                  return (
                    <button key={c} onClick={() => p.setCategories(on ? p.categories.filter((x) => x !== c) : [...p.categories, c])}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-gray-50">
                      <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? 'border-lyvo-primary bg-lyvo-primary' : 'border-gray-300'}`}>{on && <Check className="h-3 w-3 text-white" />}</span>
                      <span className="flex-1 truncate">{c}</span>
                      <span className={`h-1.5 w-1.5 rounded-full ${t === 'INCOME' ? 'bg-lyvo-primary' : 'bg-orange-400'}`} />
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div className="ml-auto flex rounded-xl bg-gray-100 p-0.5 text-xs font-semibold" role="radiogroup" aria-label="Base">
          {([['COMPETENCIA', 'Competência'], ['CAIXA', 'Caixa']] as const).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={p.basis === k} onClick={() => p.setBasis(k)}
              className={`rounded-lg px-2.5 py-1.5 ${p.basis === k ? 'bg-white text-lyvo-text shadow-sm' : 'text-gray-500'}`}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

function DRETable({ dre, months, fmt, hidden, onCell }: {
  dre: ReturnType<typeof buildDRE>; months: number[]; fmt: (v: number) => string; hidden: boolean;
  onCell: (cat: string | null, m: number | null, t?: 'INCOME' | 'EXPENSE' | 'ALL') => void;
}) {
  const money = (v: number) => (hidden ? '•••' : v ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');
  const signed = (v: number) => (hidden ? '•••' : v ? `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '–');
  const total = (a: number[]) => months.reduce((s, m) => s + a[m], 0);
  const pct = (v: number) => (hidden || !dre.sum.income ? '' : `${((v / dre.sum.income) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
  const stick = 'sticky left-0 z-[1] min-w-[150px] whitespace-nowrap';
  const cell = 'whitespace-nowrap px-3 py-2 text-right tabular-nums';
  const empty = !dre.income.length && !dre.expense.length;

  const Section = ({ label, rows, t }: { label: string; rows: typeof dre.income; t: 'INCOME' | 'EXPENSE' }) => (
    <>
      <tr className="bg-gray-50">
        <td className={`${stick} bg-gray-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-gray-500`}>{label}</td>
        <td colSpan={months.length + 2} />
      </tr>
      {rows.map((r) => (
        <tr key={r.category} className="group border-b border-gray-50 hover:bg-teal-50/40">
          <td className={`${stick} max-w-[180px] truncate bg-white px-3 py-2 pl-5 text-gray-700 group-hover:bg-teal-50`} title={r.category}>{r.category}</td>
          {months.map((m) => (
            <td key={m} className={`${cell} ${r.months[m] ? 'cursor-pointer text-gray-800 hover:text-lyvo-primary hover:underline' : 'text-gray-300'}`}
              onClick={() => r.months[m] && onCell(r.category, m, t)}>{money(r.months[m])}</td>
          ))}
          <td className={`${cell} cursor-pointer font-bold text-gray-900`} onClick={() => onCell(r.category, null, t)}>{money(total(r.months))}</td>
          <td className={`${cell} text-xs text-gray-400`}>{pct(total(r.months))}</td>
        </tr>
      ))}
      <tr className={t === 'INCOME' ? 'bg-teal-50' : 'bg-orange-50'}>
        <td className={`${stick} px-3 py-2 font-bold ${t === 'INCOME' ? 'bg-teal-50 text-teal-800' : 'bg-orange-50 text-orange-800'}`}>Total de {t === 'INCOME' ? 'receitas' : 'despesas'}</td>
        {months.map((m) => <td key={m} className={`${cell} font-semibold text-gray-900`}>{money((t === 'INCOME' ? dre.totalIncome : dre.totalExpense)[m])}</td>)}
        <td className={`${cell} font-bold text-gray-900`}>{money(total(t === 'INCOME' ? dre.totalIncome : dre.totalExpense))}</td>
        <td className={`${cell} text-xs text-gray-500`}>{pct(total(t === 'INCOME' ? dre.totalIncome : dre.totalExpense))}</td>
      </tr>
    </>
  );

  return (
    <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
      <div className="flex items-baseline justify-between px-5 pt-5">
        <div>
          <h3 className="text-base font-bold text-gray-900">Demonstrativo do ano (DRE)</h3>
          <p className="text-xs text-gray-400">Receitas, despesas e o que sobrou em cada mês · valores em R$</p>
        </div>
      </div>
      {empty ? (
        <p className="px-5 py-10 text-center text-sm text-gray-400">Nenhum lançamento neste período com esses filtros.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-gray-400">
                <th className={`${stick} bg-white px-3 py-2 text-left font-semibold`}>Categoria</th>
                {months.map((m) => <th key={m} className="px-3 py-2 text-right font-semibold">{MONTHS[m]}</th>)}
                <th className="px-3 py-2 text-right font-semibold text-gray-600">Total</th>
                <th className="px-3 py-2 text-right font-semibold">% rec.</th>
              </tr>
            </thead>
            <tbody>
              <Section label="Receitas" rows={dre.income} t="INCOME" />
              <tr><td colSpan={months.length + 3} className="h-2" /></tr>
              <Section label="Despesas" rows={dre.expense} t="EXPENSE" />
              <tr><td colSpan={months.length + 3} className="h-2" /></tr>
              <tr className="bg-lyvo-primary text-white">
                <td className={`${stick} bg-lyvo-primary px-3 py-2.5 font-bold`}>Resultado do mês</td>
                {months.map((m) => <td key={m} className={`${cell} font-bold ${dre.result[m] < 0 ? 'text-red-100' : ''}`}>{signed(dre.result[m])}</td>)}
                <td className={`${cell} font-bold`}>{signed(dre.sum.result)}</td>
                <td className={`${cell} text-xs`}>{pct(dre.sum.result)}</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className={`${stick} bg-white px-3 py-2 text-gray-600`}>Acumulado</td>
                {months.map((m) => <td key={m} className={`${cell} ${dre.accumulated[m] < 0 ? 'text-red-500' : 'text-gray-700'}`}>{signed(dre.accumulated[m])}</td>)}
                <td colSpan={2} />
              </tr>
              <tr>
                <td className={`${stick} bg-white px-3 py-2 text-gray-600`}>Taxa de poupança</td>
                {months.map((m) => {
                  const v = dre.totalIncome[m] ? dre.result[m] / dre.totalIncome[m] : null;
                  return <td key={m} className={`${cell} text-xs ${v !== null && v < 0 ? 'text-red-500' : 'text-gray-500'}`}>{hidden || v === null ? '–' : `${Math.round(v * 100)}%`}</td>;
                })}
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EntryList({ entries, fmt, type, setType, search, setSearch, onEdit }: {
  entries: Entry[]; fmt: (v: number) => string; type: 'ALL' | 'INCOME' | 'EXPENSE'; setType: (t: any) => void;
  search: string; setSearch: (s: string) => void; onEdit: (t: Transaction) => void;
}) {
  const [limit, setLimit] = useState(200);
  const byMonth = new Map<number, Entry[]>();
  entries.slice(0, limit).forEach((e) => { const a = byMonth.get(e.month) || []; a.push(e); byMonth.set(e.month, a); });
  const inc = entries.filter((e) => e.type === 'INCOME').reduce((s, e) => s + e.value, 0);
  const exp = entries.filter((e) => e.type === 'EXPENSE').reduce((s, e) => s + e.value, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar descrição ou categoria"
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-lyvo-primary focus:outline-none" />
        </div>
        <div className="flex rounded-xl bg-gray-100 p-0.5 text-xs font-semibold">
          {([['ALL', 'Tudo'], ['INCOME', 'Receitas'], ['EXPENSE', 'Despesas']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setType(k)} className={`rounded-lg px-3 py-1.5 ${type === k ? 'bg-white text-lyvo-text shadow-sm' : 'text-gray-500'}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <Pill>{entries.length} lançamento(s)</Pill>
        {inc > 0 && <Pill>Receitas <b className="text-lyvo-primary">{fmt(inc)}</b></Pill>}
        {exp > 0 && <Pill>Despesas <b className="text-orange-600">{fmt(exp)}</b></Pill>}
      </div>
      {entries.length === 0 && <p className="rounded-2xl bg-white py-10 text-center text-sm text-gray-400">Nada encontrado com esses filtros.</p>}
      {[...byMonth.entries()].map(([m, es]) => (
        <div key={m} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <div className="flex items-center justify-between bg-gray-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-gray-500">
            <span>{MONTHS_LONG[m]}</span>
            <span className="tabular-nums normal-case">{(() => { const r = es.reduce((s, e) => s + (e.type === 'INCOME' ? e.value : -e.value), 0); return `${r >= 0 ? '+' : '−'} ${fmt(Math.abs(r))}`; })()}</span>
          </div>
          <ul className="divide-y divide-gray-50">
            {es.map((e) => (
              <li key={e.t.id}>
                <button onClick={() => onEdit(e.t)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-gray-50">
                  <span className="w-10 shrink-0 text-xs tabular-nums text-gray-400">{ddmm(e.t.date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-900">{e.t.description || '(sem descrição)'}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                      <span>{e.category}</span><span className="text-gray-300">·</span><span>{e.source}</span>
                      {e.ir.kind !== 'NONE' && <IRBadge kind={e.ir.kind} type={e.type} suggested={e.ir.suggested} missing={DEDUCTIBLE.includes(e.ir.kind) && e.ir.kind !== 'PREVIDENCIA' && !isValidDoc(e.ir.doc || '')} />}
                    </span>
                  </span>
                  <span className={`shrink-0 text-sm font-bold tabular-nums ${e.type === 'INCOME' ? 'text-lyvo-primary' : 'text-gray-900'}`}>
                    {e.type === 'INCOME' ? '+' : '−'} {fmt(e.value)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {entries.length > limit && (
        <button onClick={() => setLimit(limit + 300)} className="w-full rounded-xl py-2 text-xs font-bold uppercase tracking-widest text-lyvo-primary hover:bg-white">
          Mostrar mais ({entries.length - limit})
        </button>
      )}
    </div>
  );
}

function IRBadge({ kind, type, suggested, missing }: { kind: IRKind; type: 'INCOME' | 'EXPENSE'; suggested: boolean; missing?: boolean }) {
  const short: Partial<Record<IRKind, string>> = { SAUDE: 'IR · Saúde', EDUCACAO: 'IR · Educação', PREVIDENCIA: 'IR · PGBL', PENSAO: 'IR · Pensão', TRIB_PJ: 'IR · Tributável PJ', TRIB_PF: 'IR · Carnê-leão', ISENTO: 'IR · Isento', EXCLUSIVO: 'IR · Exclusivo' };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${missing ? 'bg-red-50 text-red-600' : suggested ? 'bg-orange-50 text-orange-700' : 'bg-teal-50 text-teal-700'}`}
      title={irLabel(kind, type) + (suggested ? ' (sugestão automática)' : '') + (missing ? ' — falta CPF/CNPJ' : '')}>
      {suggested && <Sparkles className="h-2.5 w-2.5" />}{missing && <AlertTriangle className="h-2.5 w-2.5" />}{short[kind] || 'IR'}
    </span>
  );
}

function IRPanel({ ir, year, fmt, busy, onEdit, onConfirm, onDownload }: {
  ir: ReturnType<typeof buildIR>; year: number; fmt: (v: number) => string; busy: boolean;
  onEdit: (t: Transaction) => void; onConfirm: () => void; onDownload: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [allPend, setAllPend] = useState(false);
  const pendList = [...ir.missingDoc, ...ir.suggested.filter((e) => !ir.missingDoc.includes(e))];
  const unclassified = ir.income.find((g) => g.kind === 'NONE');
  const pendings = pendList.length;
  const dedTotal = ir.deductions.reduce((s, d) => s + d.total, 0);

  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-2xl border border-teal-100 bg-teal-50/60 p-4 text-sm text-teal-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <b>Ano-calendário {year} → declaração de {year + 1}.</b> Aqui o Lyvo junta o que você lançou do jeito que a Receita pede:
          rendimentos por tipo e pagamentos dedutíveis por prestador. Toque num item para corrigir a classificação ou informar o CPF/CNPJ.
          Confira com seus comprovantes e informes de rendimentos. Isto organiza, não substitui um contador.
        </p>
      </div>

      {/* pendências */}
      <div className={`rounded-2xl border p-4 ${pendings ? 'border-orange-200 bg-orange-50/60' : 'border-emerald-100 bg-emerald-50/60'}`}>
        <div className="flex flex-wrap items-center gap-3">
          {pendings ? <AlertTriangle className="h-5 w-5 text-orange-600" /> : <Check className="h-5 w-5 text-emerald-600" />}
          <div className="min-w-[200px] flex-1 text-sm">
            <p className="font-bold text-gray-900">{pendings ? `${pendings} lançamento(s) para revisar antes de declarar` : 'Tudo certo por aqui'}</p>
            <p className="text-xs text-gray-600">
              {ir.missingDoc.length > 0 && `${ir.missingDoc.length} dedutível(is) sem CPF/CNPJ do prestador. `}
              {ir.suggested.length > 0 && `${ir.suggested.length} classificado(s) automaticamente, aguardando sua confirmação.`}
              {!pendings && 'Nada sem documento e nenhuma sugestão pendente.'}
            </p>
          </div>
          {ir.suggested.length > 0 && (
            <button onClick={onConfirm} disabled={busy} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-orange-700 shadow-sm hover:bg-orange-100 disabled:opacity-50">
              Confirmar sugestões
            </button>
          )}
        </div>
        {pendings > 0 && (
          <ul className="mt-3 divide-y divide-orange-100 rounded-xl bg-white/70">
            {pendList.slice(0, allPend ? 200 : 5).map((e) => (
              <li key={e.t.id}>
                <button onClick={() => onEdit(e.t)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-white">
                  <span className="w-10 text-xs tabular-nums text-gray-400">{ddmm(e.t.date)}</span>
                  <span className="min-w-0 flex-1 truncate">{e.t.description}</span>
                  <IRBadge kind={e.ir.kind} type={e.type} suggested={e.ir.suggested} missing={ir.missingDoc.includes(e)} />
                  <span className="text-xs font-semibold tabular-nums text-gray-700">{fmt(e.value)}</span>
                </button>
              </li>
            ))}
            {pendList.length > 5 && (
              <li><button onClick={() => setAllPend(!allPend)} className="w-full py-2 text-xs font-bold text-orange-700 hover:bg-white">
                {allPend ? 'Ver menos' : `Ver todas (${pendList.length})`}
              </button></li>
            )}
          </ul>
        )}
        {ir.missingDoc.length > 0 && <p className="mt-2 text-[11px] text-gray-500">Dica: ao informar o CPF/CNPJ de um lançamento, marque “aplicar aos iguais” e os outros meses do mesmo prestador já saem preenchidos.</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* rendimentos */}
        <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="text-base font-bold text-gray-900">Rendimentos recebidos</h3>
          <p className="mb-3 text-xs text-gray-400">Por tipo de tributação · tributáveis somam {fmt(ir.taxable)}</p>
          {ir.income.length === 0 && <p className="py-6 text-center text-sm text-gray-400">Nenhuma receita lançada em {year}.</p>}
          <ul className="space-y-2">
            {ir.income.map((g) => (
              <li key={g.kind} className="rounded-xl border border-gray-100">
                <button onClick={() => setOpen(open === 'i' + g.kind ? null : 'i' + g.kind)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
                  <span className="min-w-0 flex-1 text-sm font-medium text-gray-800">{irLabel(g.kind, 'INCOME')}</span>
                  <span className="text-sm font-bold tabular-nums text-gray-900">{fmt(g.total)}</span>
                  <ChevronRight className={`h-4 w-4 text-gray-400 transition-transform ${open === 'i' + g.kind ? 'rotate-90' : ''}`} />
                </button>
                {g.kind === 'TRIB_PF' && (
                  <p className="mx-3 mb-2 rounded-lg bg-orange-50 px-2 py-1.5 text-[11px] text-orange-800">
                    Recebido de pessoa física ou do exterior exige carnê-leão mês a mês (pagamento até o último dia útil do mês seguinte).
                  </p>
                )}
                {g.kind === 'NONE' && <p className="mx-3 mb-2 text-[11px] text-gray-500">Classifique para saber o que é tributável (toque para ver).</p>}
                {open === 'i' + g.kind && <EntryMini entries={g.entries} fmt={fmt} onEdit={onEdit} />}
              </li>
            ))}
          </ul>
          {unclassified && unclassified.total > 0 && ir.income.length > 1 && (
            <p className="mt-3 text-[11px] text-gray-400">“Não classificado” não entra no total tributável.</p>
          )}
        </div>

        {/* deduções */}
        <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="text-base font-bold text-gray-900">Pagamentos dedutíveis</h3>
          <p className="mb-3 text-xs text-gray-400">Agrupados por prestador e beneficiário, como na ficha “Pagamentos Efetuados” · total {fmt(dedTotal)}</p>
          {ir.deductions.length === 0 && (
            <p className="py-6 text-center text-sm text-gray-400">Nenhuma despesa de saúde, educação, PGBL ou pensão encontrada. Toque num lançamento em “Lançamentos” para classificar.</p>
          )}
          <div className="space-y-4">
            {ir.deductions.map((d) => (
              <div key={d.kind}>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{irLabel(d.kind, 'EXPENSE')}</p>
                  <p className="text-sm font-bold tabular-nums text-gray-900">{fmt(d.total)}</p>
                </div>
                <ul className="space-y-1.5">
                  {d.groups.map((g) => (
                    <li key={g.key} className="rounded-xl border border-gray-100">
                      <button onClick={() => setOpen(open === g.key ? null : g.key)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-800">{g.provider}</span>
                          <span className={`text-[11px] ${g.doc && isValidDoc(g.doc) ? 'text-gray-500' : d.kind === 'PREVIDENCIA' ? 'text-gray-400' : 'font-semibold text-red-500'}`}>
                            {g.doc ? formatDoc(g.doc) : d.kind === 'PREVIDENCIA' ? 'CNPJ da seguradora (opcional aqui)' : 'Falta CPF/CNPJ'} · {g.who}
                          </span>
                        </span>
                        <span className="text-sm font-semibold tabular-nums text-gray-900">{fmt(g.total)}</span>
                        <ChevronRight className={`h-4 w-4 text-gray-400 transition-transform ${open === g.key ? 'rotate-90' : ''}`} />
                      </button>
                      {open === g.key && <EntryMini entries={g.entries} fmt={fmt} onEdit={onEdit} />}
                    </li>
                  ))}
                </ul>
                {d.kind === 'EDUCACAO' && ir.education.map((e) => (
                  <LimitBar key={e.who} label={`Educação · ${e.who}`} used={e.total} limit={EDUCATION_LIMIT} fmt={fmt} note="limite por pessoa (regra da declaração 2026; confira se mudou)" />
                ))}
                {d.kind === 'PREVIDENCIA' && (
                  <LimitBar label="PGBL" used={d.total} limit={ir.pgblCap} fmt={fmt} note="até 12% dos rendimentos tributáveis · só no modelo completo" />
                )}
                {d.kind === 'SAUDE' && <p className="mt-1.5 text-[11px] text-gray-400">Saúde não tem limite. Farmácia, estética e academia não entram.</p>}
              </div>
            ))}
          </div>
        </div>
      </div>

      <button onClick={onDownload} disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white py-3 text-sm font-bold text-lyvo-text shadow-sm hover:bg-gray-50 disabled:opacity-60">
        <FileSpreadsheet className="h-4 w-4 text-lyvo-primary" /> Baixar planilha com a aba “Imposto de Renda”
      </button>
    </div>
  );
}

function LimitBar({ label, used, limit, fmt, note }: { key?: string; label: string; used: number; limit: number; fmt: (v: number) => string; note: string }) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const over = used > limit;
  return (
    <div className="mt-2 rounded-xl bg-gray-50 px-3 py-2">
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="font-semibold text-gray-700">{label}</span>
        <span className="tabular-nums text-gray-500">{fmt(Math.min(used, limit))} dedutível de {fmt(limit)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200">
        <div className={`h-full rounded-full ${over ? 'bg-orange-400' : 'bg-lyvo-primary'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[10px] text-gray-400">{over ? `Passou ${fmt(used - limit)} do limite (o excedente não deduz). ` : ''}{note}</p>
    </div>
  );
}

function EntryMini({ entries, fmt, onEdit }: { entries: Entry[]; fmt: (v: number) => string; onEdit: (t: Transaction) => void }) {
  return (
    <ul className="divide-y divide-gray-50 border-t border-gray-100">
      {entries.map((e) => (
        <li key={e.t.id}>
          <button onClick={() => onEdit(e.t)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-gray-50">
            <span className="w-10 tabular-nums text-gray-400">{ddmm(e.t.date)}</span>
            <span className="min-w-0 flex-1 truncate text-gray-700">{e.t.description}</span>
            {e.ir.suggested && <Sparkles className="h-3 w-3 text-orange-500" />}
            <span className="font-semibold tabular-nums text-gray-800">{fmt(e.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ─── edição de um lançamento ─────────────────────────────────────────────────
function EditEntry({ t, onClose, onSaved }: { t: Transaction; onClose: () => void; onSaved: () => void }) {
  const isIncome = t.type === 'INCOME';
  const saved = (t as any).ir;
  const current = irOf(t);
  const [description, setDescription] = useState(t.description || '');
  const [value, setValue] = useState(String(Number(t.value) || 0).replace('.', ','));
  const [date, setDate] = useState(String(t.date).slice(0, 10));
  const [category, setCategory] = useState(t.category || '');
  const [kind, setKind] = useState<IRKind>(current.kind);
  const [docNum, setDocNum] = useState(formatDoc(saved?.doc || ''));
  const [provider, setProvider] = useState(saved?.provider || '');
  const [who, setWho] = useState(saved?.who || 'Titular');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  // mesmo prestador todo mês (plano de saúde, escola): corrigir um e aplicar aos iguais do ano
  const similar = useMemo(() => {
    const key = norm(t.description).replace(/\d+\/\d+|\(\d+\/\d+\)/g, '').trim();
    const y = String(t.date).slice(0, 4);
    return store.transactions.filter((x) => x.id !== t.id && x.type === t.type && String(x.date).slice(0, 4) === y
      && norm(x.description).replace(/\d+\/\d+|\(\d+\/\d+\)/g, '').trim() === key);
  }, [t]);
  const [applyAll, setApplyAll] = useState(true);

  const cats = useMemo(() => {
    const base = isIncome ? INCOME_CATEGORIES : store.budgetLimits.map((b) => b.category);
    const used = store.transactions.filter((x) => x.type === t.type).map((x) => x.category);
    return [...new Set([...base, ...used, t.category].map((c) => String(c || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }, [t]);
  const whos = useMemo(() => [...new Set(['Titular', ...store.transactions.map((x: any) => x.ir?.who).filter(Boolean)])], []);
  const deductible = !isIncome && DEDUCTIBLE.includes(kind);
  const askDoc = deductible || (isIncome && (kind === 'TRIB_PJ' || kind === 'TRIB_PF'));
  const docOk = !onlyDigits(docNum) || isValidDoc(docNum);

  const save = async () => {
    const v = Number(value.replace(/\./g, '').replace(',', '.'));
    if (!description.trim()) return setErr('Informe a descrição.');
    if (!isFinite(v) || v <= 0) return setErr('Informe um valor maior que zero.');
    if (!docOk) return setErr('CPF/CNPJ inválido. Confira os números.');
    const irData: any = { kind };
    if (askDoc && onlyDigits(docNum)) irData.doc = onlyDigits(docNum);
    if (askDoc && provider.trim()) irData.provider = provider.trim();
    if (deductible) irData.who = who.trim() || 'Titular';
    const patch: any = { description: description.trim(), value: v, category, ir: irData };
    if (date && date !== String(t.date).slice(0, 10)) patch.date = date;
    setSaving(true);
    try {
      await store.updateTransaction(t.id, patch);
      if (applyAll && similar.length) for (const x of similar) await store.updateTransaction(x.id, { ir: irData, category } as any);
      onSaved();
    }
    catch { setErr('Não consegui salvar. Tente de novo.'); setSaving(false); }
  };

  const input = 'w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-lyvo-primary focus:outline-none';
  const label = 'mb-1 block text-xs font-semibold text-gray-500';
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-poppins text-lg font-bold text-lyvo-text">Editar {isIncome ? 'receita' : 'despesa'}</h3>
          <button onClick={onClose} aria-label="Fechar" className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3">
          <div><label className={label}>Descrição</label><input className={input} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>Valor (R$)</label><input className={input} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></div>
            <div><label className={label}>Data</label><input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div>
            <label className={label}>Categoria</label>
            <select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
              {cats.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-3">
            <label className={label}>Imposto de Renda</label>
            <select className={`${input} bg-white`} value={kind} onChange={(e) => setKind(e.target.value as IRKind)}>
              {(isIncome ? INCOME_KINDS : EXPENSE_KINDS).map((k) => <option key={k} value={k}>{irLabel(k, t.type)}</option>)}
            </select>
            {!saved && current.kind !== 'NONE' && <p className="mt-1 flex items-center gap-1 text-[11px] text-orange-700"><Sparkles className="h-3 w-3" />Sugestão automática. Salve para confirmar.</p>}
            {askDoc && (
              <div className="mt-3 space-y-3">
                <div>
                  <label className={label}>CPF/CNPJ {isIncome ? 'da fonte pagadora' : 'do prestador'}{kind === 'PREVIDENCIA' ? ' (opcional)' : ''}</label>
                  <input className={`${input} bg-white ${!docOk ? 'border-red-300' : ''}`} inputMode="numeric" placeholder="000.000.000-00 ou 00.000.000/0000-00"
                    value={docNum} onChange={(e) => setDocNum(formatDoc(e.target.value))} />
                  {!docOk && <p className="mt-1 text-[11px] text-red-500">Número inválido.</p>}
                </div>
                <div><label className={label}>Nome {isIncome ? 'da fonte pagadora' : 'do prestador'}</label><input className={`${input} bg-white`} placeholder="Ex.: Clínica Sorriso" value={provider} onChange={(e) => setProvider(e.target.value)} /></div>
                {deductible && (
                  <div>
                    <label className={label}>Beneficiário (quem usou o serviço)</label>
                    <input className={`${input} bg-white`} list="lyvo-who" value={who} onChange={(e) => setWho(e.target.value)} />
                    <datalist id="lyvo-who">{whos.map((w) => <option key={w} value={w} />)}</datalist>
                  </div>
                )}
              </div>
            )}
          </div>
          {similar.length > 0 && (
            <label className="flex items-start gap-2 rounded-xl bg-teal-50/60 px-3 py-2.5 text-sm text-gray-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-teal-600" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} />
              <span>Aplicar categoria e IR aos iguais: <b>mais {similar.length} lançamento(s) “{t.description}”</b> em {String(t.date).slice(0, 4)}</span>
            </label>
          )}
          {err && <p className="text-sm font-medium text-red-500">{err}</p>}
          <button onClick={save} disabled={saving} className="w-full rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white hover:bg-lyvo-dark disabled:opacity-60">
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

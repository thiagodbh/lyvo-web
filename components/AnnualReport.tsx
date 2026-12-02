// Relatório anual: o ano em uma tela, pensado para o celular.
// Resultado do período, os meses (toque para ver as categorias) e para onde foi o dinheiro. O detalhe completo vai no Excel.
// Base competência: compra no cartão entra no mês da fatura, na categoria dela; pagamento de fatura não conta de novo.
import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ChevronDown, Download, Eye, EyeOff, Loader2 } from 'lucide-react';
import { store } from '../services/firestoreStore';
import { useHideValues, brl } from '../services/privacy';
import { buildDRE, entriesFor, ReportFilters } from '../services/annualReport';

const MONTHS_LONG = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const PERIODS: [string, number, number][] = [['Ano todo', 0, 11], ['1º semestre', 0, 5], ['2º semestre', 6, 11]];

export default function AnnualReport({ onClose, initialYear }: { onClose: () => void; initialYear?: number }) {
  const [hidden, toggleHide] = useHideValues();
  const fmt = (v: number) => brl(v, hidden);
  const now = new Date();
  const [tick, setTick] = useState(0);
  const [year, setYear] = useState(Math.min(initialYear || now.getFullYear(), now.getFullYear()));
  const [period, setPeriod] = useState(0);
  const [openMonth, setOpenMonth] = useState<number | null>(null);
  const [allCats, setAllCats] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('lyvo:data-changed', on);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('lyvo:data-changed', on); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);

  const [, from, to] = PERIODS[period];
  const filters: ReportFilters = { year, from, to, basis: 'COMPETENCIA', source: 'ALL', categories: [], type: 'ALL', search: '' };
  const entries = useMemo(() => entriesFor(store.transactions, store.creditCards, filters), [tick, year, period]);
  const dre = useMemo(() => buildDRE(entries, from, to), [entries, from, to]);

  // meses do período até o mês atual (mês futuro só aparece se já tiver fatura), mais recente primeiro
  const lastMonth = year < now.getFullYear() ? 11 : now.getMonth();
  const months = Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .filter((m) => m <= lastMonth || dre.totalIncome[m] || dre.totalExpense[m]).reverse();
  const savings = dre.sum.income > 0 ? Math.round((dre.sum.result / dre.sum.income) * 100) : null;
  const catsShown = allCats ? dre.expense : dre.expense.slice(0, 5);
  const signed = (v: number) => (hidden ? fmt(0) : `${v >= 0 ? '+' : '−'} ${fmt(Math.abs(v))}`);
  // sem centavos na linha do mês, para caber no celular
  const short = (v: number) => (hidden ? '•••' : Math.round(v).toLocaleString('pt-BR'));
  const periodName = period === 0 ? String(year) : `${PERIODS[period][0].toLowerCase()} de ${year}`;

  const download = async () => {
    setBusy(true);
    try {
      const { downloadAnnualXlsx } = await import('../services/annualExport');
      await downloadAnnualXlsx({ filters, entries, filterText: PERIODS[period][0].toLowerCase() });
      setToast('Planilha baixada.');
    } catch (e) {
      console.error(e);
      setToast('Não consegui gerar a planilha. Tente de novo.');
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-lyvo-bg" role="dialog" aria-modal="true" aria-label="Relatório anual">
      <div className="bg-white shadow-sm" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3">
          <button onClick={onClose} aria-label="Fechar" className="-ml-2 rounded-full p-2 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          <h1 className="min-w-0 flex-1 truncate font-poppins text-lg font-bold text-lyvo-text">Meu ano</h1>
          <div className="flex items-center rounded-full bg-gray-100 p-1 text-sm font-bold text-lyvo-text">
            <button onClick={() => { setYear(year - 1); setOpenMonth(null); }} aria-label="Ano anterior" className="rounded-full p-1 hover:bg-gray-200"><ChevronLeft className="h-4 w-4" /></button>
            <span className="w-11 text-center tabular-nums">{year}</span>
            <button onClick={() => { setYear(year + 1); setOpenMonth(null); }} disabled={year >= now.getFullYear()} aria-label="Próximo ano" className="rounded-full p-1 hover:bg-gray-200 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <button onClick={toggleHide} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} className="rounded-full bg-gray-100 p-2 text-gray-600 hover:bg-gray-200">
            {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">
          {/* período */}
          <div className="flex gap-2 overflow-x-auto">
            {PERIODS.map(([l], i) => (
              <button key={l} onClick={() => { setPeriod(i); setOpenMonth(null); }}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${period === i ? 'bg-lyvo-primary text-white' : 'bg-white text-gray-600 shadow-sm'}`}>{l}</button>
            ))}
          </div>

          {/* resumo */}
          <div className="rounded-3xl bg-white p-5 shadow-sm">
            <p className="text-xs font-medium text-gray-500">{dre.sum.result >= 0 ? 'Sobrou' : 'Faltou'} em {periodName}</p>
            <p className={`mt-1 text-3xl font-bold tabular-nums tracking-tight ${dre.sum.result >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{signed(dre.sum.result)}</p>
            {savings !== null && !hidden && (
              <p className="mt-1 text-xs text-gray-500">{savings >= 0 ? `Você guardou ${savings}% do que recebeu` : `Você gastou ${Math.abs(savings)}% a mais do que recebeu`}</p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-gray-100 pt-4">
              <div>
                <p className="text-xs text-gray-500">Entrou</p>
                <p className="truncate text-lg font-bold tabular-nums text-lyvo-primary">{fmt(dre.sum.income)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Saiu</p>
                <p className="truncate text-lg font-bold tabular-nums text-orange-600">{fmt(dre.sum.expense)}</p>
              </div>
            </div>
          </div>

          {/* mês a mês */}
          <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
            <h3 className="px-5 pb-1 pt-5 text-base font-bold text-gray-900">Mês a mês</h3>
            <p className="px-5 pb-2 text-xs text-gray-400">Toque no mês para ver as categorias</p>
            {months.length === 0 && <p className="px-5 pb-6 text-sm text-gray-400">Nenhum lançamento neste período.</p>}
            <ul className="divide-y divide-gray-100">
              {months.map((m) => {
                const inc = dre.totalIncome[m], exp = dre.totalExpense[m], res = dre.result[m];
                const open = openMonth === m;
                const empty = !inc && !exp;
                const incs = dre.income.filter((r) => r.months[m] > 0).sort((a, b) => b.months[m] - a.months[m]);
                const cats = dre.expense.filter((r) => r.months[m] > 0).sort((a, b) => b.months[m] - a.months[m]);
                return (
                  <li key={m}>
                    <button disabled={empty} onClick={() => setOpenMonth(open ? null : m)} aria-expanded={open}
                      className="flex w-full items-center gap-3 px-5 py-3.5 text-left active:bg-gray-50 disabled:cursor-default">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-gray-900">{MONTHS_LONG[m]}</span>
                        <span className="block truncate text-xs tabular-nums text-gray-500">
                          {empty ? 'Sem lançamentos' : <>Entrou {short(inc)} · Saiu {short(exp)}</>}
                        </span>
                      </span>
                      {!empty && <span className={`shrink-0 text-sm font-bold tabular-nums ${res >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{signed(res)}</span>}
                      {!empty && <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />}
                    </button>
                    {open && (
                      <div className="space-y-1 bg-gray-50 px-5 py-3">
                        {incs.map((r) => <Line key={'i' + r.category} name={r.category} value={fmt(r.months[m])} income />)}
                        {cats.map((r) => <Line key={'e' + r.category} name={r.category} value={fmt(r.months[m])} />)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* para onde foi */}
          {dre.expense.length > 0 && (
            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-base font-bold text-gray-900">Para onde foi o dinheiro</h3>
              <ul className="space-y-3">
                {catsShown.map((r) => {
                  const pct = dre.sum.expense ? (r.total / dre.sum.expense) * 100 : 0;
                  return (
                    <li key={r.category}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate font-medium text-gray-800">{r.category}</span>
                        <span className="shrink-0 tabular-nums text-gray-900"><b>{fmt(r.total)}</b> <span className="text-xs text-gray-400">{Math.round(pct)}%</span></span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-orange-400" style={{ width: `${Math.max(pct, 1.5)}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {dre.expense.length > 5 && (
                <button onClick={() => setAllCats(!allCats)} className="mt-3 w-full rounded-xl py-2 text-xs font-bold uppercase tracking-widest text-lyvo-primary hover:bg-gray-50">
                  {allCats ? 'Ver menos' : `Ver todas (${dre.expense.length})`}
                </button>
              )}
            </div>
          )}

          <p className="px-1 text-[11px] leading-relaxed text-gray-400">
            Compras no cartão contam no mês da fatura. O pagamento da fatura não é somado de novo, para o gasto não contar duas vezes.
          </p>
        </div>
      </div>

      {/* baixar: fixo embaixo, ao alcance do polegar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[105] flex justify-center px-4" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
        <button onClick={download} disabled={busy || !entries.length}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-lyvo-primary px-5 py-3 text-sm font-bold text-white shadow-lg hover:bg-lyvo-dark disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Baixar planilha
        </button>
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 z-[120] flex justify-center px-4" style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }}>
          <div className="rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white shadow-lg">{toast}</div>
        </div>
      )}
    </div>
  );
}

function Line({ name, value, income }: { key?: string; name: string; value: string; income?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5 text-sm">
      <span className="flex min-w-0 items-center gap-2 text-gray-700">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${income ? 'bg-lyvo-primary' : 'bg-orange-400'}`} />
        <span className="truncate">{name}</span>
      </span>
      <span className={`shrink-0 tabular-nums ${income ? 'font-semibold text-lyvo-primary' : 'text-gray-800'}`}>{income ? '+ ' : ''}{value}</span>
    </div>
  );
}

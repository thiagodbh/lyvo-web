// Importar fatura do cartão ou extrato do banco: a pessoa manda o PDF ou prints, a IA lê, o app mostra
// para revisão (sem duplicar o que já existe) e grava tudo de uma vez.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Upload, FileText, Loader2, Check, ChevronDown, AlertTriangle, Undo2, CreditCard as CardIcon, Landmark } from 'lucide-react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { store } from '../services/firestoreStore';
import { INCOME_CATEGORIES, pickCategory } from '../services/categories';
import { buildRows, guessInvoiceMonth, invoiceSum, ParsedStatement, Row, Target, toTransactions } from '../services/statementImport';

type Step = 'PICK' | 'READING' | 'REVIEW' | 'DONE';
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const monthLabel = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1]}/${k.slice(0, 4)}`;
const addMonths = (k: string, n: number) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** PDF vai como está; imagem é reduzida para ~2000px (prints de celular ficam bem menores e a leitura não piora). */
async function toPart(f: File): Promise<{ mime: string; data: string }> {
  const b64 = (blob: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = fail; r.readAsDataURL(blob); });
  if (f.type === 'application/pdf') return { mime: 'application/pdf', data: await b64(f) };
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.85));
    return { mime: 'image/jpeg', data: await b64(blob) };
  } finally { URL.revokeObjectURL(url); }
}

export default function StatementImport({ onClose, initialCardId }: { onClose: () => void; initialCardId?: string }) {
  const cards = store.creditCards;
  const [step, setStep] = useState<Step>('PICK');
  const [dest, setDest] = useState<string>(initialCardId || cards[0]?.id || 'ACCOUNT');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [invoiceMonth, setInvoiceMonth] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [showImported, setShowImported] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ids: string[]; count: number; total: number; skipped: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const expenseCats = useMemo(() => [...new Set(store.budgetLimits.map((b) => b.category).filter(Boolean))], []);
  const pick = (c: string, type: 'INCOME' | 'EXPENSE') => pickCategory(c, type === 'INCOME' ? INCOME_CATEGORIES : expenseCats.length ? expenseCats : ['Outros']);
  const target: Target = dest === 'ACCOUNT' ? { type: 'ACCOUNT' } : { type: 'CARD', cardId: dest, invoiceMonth };

  // refaz a conferência quando muda o destino ou o mês da fatura
  useEffect(() => { if (parsed) setRows(buildRows(parsed, store.transactions, target, pick)); }, [parsed, dest, invoiceMonth]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && step !== 'READING' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [step, onClose]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const ok = [...list].filter((f) => f.type === 'application/pdf' || f.type.startsWith('image/'));
    setError(ok.length < list.length ? 'Alguns arquivos foram ignorados: use PDF ou imagem.' : '');
    setFiles((prev) => [...prev, ...ok].slice(0, 6));
  };

  const read = async () => {
    setError('');
    setStep('READING');
    try {
      const parts = await Promise.all(files.map(toPart));
      const fn = httpsCallable(getFunctions(), 'aiImportStatement', { timeout: 180000 });
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const res: any = (await fn({ files: parts, kind: dest === 'ACCOUNT' ? 'ACCOUNT' : 'CARD', today, expenseCategories: expenseCats, incomeCategories: INCOME_CATEGORIES })).data;
      if (!res?.items?.length) {
        setError(res?.docType === 'OTHER' ? 'Não reconheci uma fatura ou extrato nesse arquivo.' : 'Não encontrei lançamentos nesse arquivo.');
        setStep('PICK');
        return;
      }
      // fatura lida com "Conta" escolhida (ou o contrário): ajusta o destino para não importar no lugar errado
      if (res.docType === 'CARD_INVOICE' && dest === 'ACCOUNT' && cards[0]) setDest(cards[0].id);
      if (res.docType === 'BANK_STATEMENT' && dest !== 'ACCOUNT') setDest('ACCOUNT');
      setInvoiceMonth(guessInvoiceMonth(res));
      setParsed(res);
      setStep('REVIEW');
    } catch (e: any) {
      setError(e?.message || 'Não consegui ler o arquivo. Tente de novo.');
      setStep('PICK');
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const importId = `imp_${Date.now()}`;
      const docs = toTransactions(rows, target, importId);
      const ids = await store.importTransactions(docs);
      setResult({ ids, count: docs.length, total: docs.reduce((s, t) => s + (t.type === 'INCOME' ? 0 : t.value), 0), skipped: rows.filter((r) => r.status === 'IMPORTED' || r.status === 'LIKELY_DUP').length });
      setStep('DONE');
    } catch (e) {
      console.error(e);
      setError('Não consegui salvar. Tente de novo.');
    } finally { setSaving(false); }
  };

  const undo = async () => {
    if (!result) return;
    setSaving(true);
    try { await store.undoImport(result.ids); onClose(); } finally { setSaving(false); }
  };

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const selected = rows.filter((r) => r.selected);
  const selectedTotal = selected.reduce((s, r) => s + (r.type === 'INCOME' ? r.value : -r.value), 0);
  const groups = {
    NEW: rows.filter((r) => r.status === 'NEW'),
    LIKELY_DUP: rows.filter((r) => r.status === 'LIKELY_DUP'),
    IMPORTED: rows.filter((r) => r.status === 'IMPORTED'),
    SKIP: rows.filter((r) => r.status === 'SKIP'),
  };
  const sum = parsed ? invoiceSum(parsed.items) : 0;
  const totalMatches = parsed && parsed.total > 0 && dest !== 'ACCOUNT' ? Math.abs(sum - parsed.total) < 0.05 : null;
  const destName = dest === 'ACCOUNT' ? 'Conta' : cards.find((c) => c.id === dest)?.name || 'Cartão';

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-lyvo-bg" role="dialog" aria-modal="true" aria-label="Importar fatura">
      <div className="bg-white shadow-sm" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3">
          <button onClick={onClose} disabled={step === 'READING'} aria-label="Fechar" className="-ml-2 rounded-full p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-30"><X className="h-5 w-5" /></button>
          <h1 className="min-w-0 flex-1 truncate font-poppins text-lg font-bold text-lyvo-text">Importar fatura ou extrato</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">

          {(step === 'PICK' || step === 'READING') && (
            <>
              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <p className="mb-3 text-sm font-bold text-gray-900">Para onde vão os lançamentos?</p>
                <div className="flex flex-wrap gap-2">
                  {cards.map((c) => (
                    <button key={c.id} disabled={step === 'READING'} onClick={() => setDest(c.id)}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${dest === c.id ? 'border-lyvo-primary bg-lyvo-primary text-white' : 'border-gray-200 bg-white text-gray-700'}`}>
                      <CardIcon className="h-4 w-4" />Fatura {c.name}
                    </button>
                  ))}
                  <button disabled={step === 'READING'} onClick={() => setDest('ACCOUNT')}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${dest === 'ACCOUNT' ? 'border-lyvo-primary bg-lyvo-primary text-white' : 'border-gray-200 bg-white text-gray-700'}`}>
                    <Landmark className="h-4 w-4" />Extrato da conta
                  </button>
                </div>
              </div>

              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <input ref={inputRef} type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                <button onClick={() => inputRef.current?.click()} disabled={step === 'READING'}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 px-4 py-8 text-center hover:border-lyvo-primary hover:bg-teal-50/40 disabled:opacity-50">
                  <Upload className="h-7 w-7 text-lyvo-primary" />
                  <span className="text-sm font-bold text-gray-900">Escolher PDF ou prints</span>
                  <span className="text-xs text-gray-500">PDF baixado do app do banco ou prints da fatura (até 6 arquivos)</span>
                </button>
                {files.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {files.map((f, i) => (
                      <li key={i} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                        <FileText className="h-4 w-4 shrink-0 text-gray-400" />
                        <span className="min-w-0 flex-1 truncate text-gray-700">{f.name}</span>
                        {step === 'PICK' && <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remover" className="text-gray-400 hover:text-gray-700"><X className="h-4 w-4" /></button>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-gray-400">
                  Pode mandar a mesma fatura de novo depois de novas compras: o que já foi importado é reconhecido e não entra duas vezes.
                </p>
              </div>

              {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
              {step === 'READING' && (
                <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-4 text-sm text-gray-700 shadow-sm">
                  <Loader2 className="h-5 w-5 animate-spin text-lyvo-primary" />
                  Lendo seu documento… pode levar até 1 minuto.
                </div>
              )}
            </>
          )}

          {step === 'REVIEW' && parsed && (
            <>
              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <p className="text-xs font-medium text-gray-500">{parsed.issuer || 'Documento'}{parsed.dueDate ? ` · vence ${ddmm(parsed.dueDate)}` : ''}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select value={dest} onChange={(e) => setDest(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-sm font-semibold text-gray-800">
                    {cards.map((c) => <option key={c.id} value={c.id}>Fatura {c.name}</option>)}
                    <option value="ACCOUNT">Extrato da conta</option>
                  </select>
                  {dest !== 'ACCOUNT' && (
                    <select value={invoiceMonth} onChange={(e) => setInvoiceMonth(e.target.value)} aria-label="Mês da fatura" className="rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-sm font-semibold text-gray-800">
                      {[-2, -1, 0, 1, 2].map((n) => { const k = addMonths(guessInvoiceMonth(parsed), n); return <option key={k} value={k}>Fatura de {monthLabel(k)}</option>; })}
                    </select>
                  )}
                </div>
                {totalMatches !== null && (
                  <p className={`mt-3 flex items-start gap-1.5 text-xs ${totalMatches ? 'text-emerald-700' : 'text-orange-700'}`}>
                    {totalMatches ? <Check className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />}
                    {totalMatches
                      ? `A soma dos lançamentos bate com o total da fatura (${brl(parsed.total)}).`
                      : `A soma lida (${brl(sum)}) é diferente do total da fatura (${brl(parsed.total)}). Confira se faltou alguma página.`}
                  </p>
                )}
              </div>

              <Section title={`Novos (${groups.NEW.length})`} hint="Marcados para importar. Toque para desmarcar.">
                {groups.NEW.map((r) => <RowItem key={r.key} r={r} onToggle={() => setRow(r.key, { selected: !r.selected })} onCategory={(c) => setRow(r.key, { category: c })} cats={r.type === 'INCOME' ? INCOME_CATEGORIES : expenseCats} />)}
                {!groups.NEW.length && <p className="px-5 py-4 text-sm text-gray-400">Nada novo neste documento.</p>}
              </Section>

              {groups.LIKELY_DUP.length > 0 && (
                <Section title={`Parecem já lançados (${groups.LIKELY_DUP.length})`} hint="Mesmo valor e data de algo que você já tem. Ficam de fora, a não ser que você marque." tone="orange">
                  {groups.LIKELY_DUP.map((r) => <RowItem key={r.key} r={r} onToggle={() => setRow(r.key, { selected: !r.selected })} onCategory={(c) => setRow(r.key, { category: c })} cats={r.type === 'INCOME' ? INCOME_CATEGORIES : expenseCats} />)}
                </Section>
              )}

              {groups.IMPORTED.length > 0 && (
                <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
                  <button onClick={() => setShowImported(!showImported)} className="flex w-full items-center justify-between px-5 py-4 text-left">
                    <span>
                      <span className="block text-sm font-bold text-gray-900">Já importados antes ({groups.IMPORTED.length})</span>
                      <span className="block text-xs text-gray-500">Não entram de novo.</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${showImported ? 'rotate-180' : ''}`} />
                  </button>
                  {showImported && <ul className="divide-y divide-gray-50 border-t border-gray-100">{groups.IMPORTED.map((r) => <Plain key={r.key} r={r} />)}</ul>}
                </div>
              )}

              {groups.SKIP.length > 0 && (
                <Section title={`Não entram (${groups.SKIP.length})`} hint={groups.SKIP[0].note}>
                  {groups.SKIP.map((r) => <Plain key={r.key} r={r} />)}
                </Section>
              )}

              {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            </>
          )}

          {step === 'DONE' && result && (
            <div className="rounded-3xl bg-white p-6 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50"><Check className="h-7 w-7 text-emerald-600" /></div>
              <p className="mt-4 text-lg font-bold text-gray-900">{result.count} lançamento(s) importado(s)</p>
              <p className="mt-1 text-sm text-gray-500">
                {dest === 'ACCOUNT' ? 'Na sua conta' : `Na fatura ${destName} de ${monthLabel(invoiceMonth)}`}
                {result.skipped ? ` · ${result.skipped} já existiam e ficaram de fora` : ''}
              </p>
              <button onClick={onClose} className="mt-6 w-full rounded-xl bg-lyvo-primary py-3 text-sm font-bold text-white hover:bg-lyvo-dark">Ver em Finanças</button>
              <button onClick={undo} disabled={saving} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-50">
                <Undo2 className="h-4 w-4" />Desfazer importação
              </button>
            </div>
          )}
        </div>
      </div>

      {(step === 'PICK' || step === 'REVIEW') && (
        <div className="fixed inset-x-0 bottom-0 z-[105] border-t border-gray-100 bg-white/95 px-4 pt-3 backdrop-blur" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
          <div className="mx-auto max-w-2xl">
            {step === 'PICK' ? (
              <button onClick={read} disabled={!files.length} className="w-full rounded-xl bg-lyvo-primary py-3.5 text-sm font-bold text-white shadow-sm hover:bg-lyvo-dark disabled:opacity-40">
                Ler {files.length > 1 ? `${files.length} arquivos` : 'documento'}
              </button>
            ) : (
              <button onClick={save} disabled={saving || !selected.length} className="flex w-full items-center justify-center gap-2 rounded-xl bg-lyvo-primary py-3.5 text-sm font-bold text-white shadow-sm hover:bg-lyvo-dark disabled:opacity-40">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {selected.length ? `Importar ${selected.length} · ${brl(Math.abs(selectedTotal))}` : 'Nada selecionado'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, tone, children }: { title: string; hint?: string; tone?: 'orange'; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
      <div className="px-5 pb-2 pt-4">
        <p className={`text-sm font-bold ${tone === 'orange' ? 'text-orange-700' : 'text-gray-900'}`}>{title}</p>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
      </div>
      <ul className="divide-y divide-gray-50">{children}</ul>
    </div>
  );
}

function RowItem({ r, onToggle, onCategory, cats }: { key?: string; r: Row; onToggle: () => void; onCategory: (c: string) => void; cats: string[] }) {
  const options = [...new Set([...cats, r.category])];
  return (
    <li className="flex items-start gap-3 px-5 py-3">
      <button onClick={onToggle} aria-label={r.selected ? 'Desmarcar' : 'Marcar'}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${r.selected ? 'border-lyvo-primary bg-lyvo-primary' : 'border-gray-300 bg-white'}`}>
        {r.selected && <Check className="h-3.5 w-3.5 text-white" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={`truncate text-sm font-medium ${r.selected ? 'text-gray-900' : 'text-gray-400'}`}>{r.item.description}</p>
          <p className={`shrink-0 text-sm font-bold tabular-nums ${r.value < 0 || r.type === 'INCOME' ? 'text-emerald-600' : r.selected ? 'text-gray-900' : 'text-gray-400'}`}>
            {r.value < 0 || r.type === 'INCOME' ? '+ ' : ''}{brl(Math.abs(r.value))}
          </p>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <span className="tabular-nums">{ddmm(r.item.date)}</span>
          {r.item.installmentTotal > 1 && <span className="rounded bg-gray-100 px-1.5">{r.item.installmentNumber}/{r.item.installmentTotal}</span>}
          {r.value < 0 && <span className="rounded bg-emerald-50 px-1.5 text-emerald-700">estorno</span>}
          <select value={r.category} onChange={(e) => onCategory(e.target.value)} aria-label="Categoria"
            className="max-w-[160px] rounded-lg border border-gray-200 bg-white px-1.5 py-0.5 text-xs text-gray-700">
            {options.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        {r.match && <p className="mt-1 text-[11px] text-orange-700">Igual a “{r.match.description}” de {ddmm(r.match.date)}</p>}
      </div>
    </li>
  );
}

function Plain({ r }: { key?: string; r: Row }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2.5 text-sm">
      <span className="w-10 shrink-0 text-xs tabular-nums text-gray-400">{ddmm(r.item.date)}</span>
      <span className="min-w-0 flex-1 truncate text-gray-500">{r.item.description}</span>
      <span className="shrink-0 tabular-nums text-gray-400">{brl(r.item.amount)}</span>
    </li>
  );
}

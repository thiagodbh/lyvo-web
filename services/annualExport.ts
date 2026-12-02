// Planilha do relatório anual (.xlsx): Resumo (DRE com fórmulas), Lançamentos e Imposto de Renda.
// O exceljs é carregado só quando o usuário clica em baixar (não pesa na abertura do app).
import {
  buildDRE, buildIR, EDUCATION_LIMIT, Entry, formatDoc, irLabel, isValidDoc, MONTHS, ReportFilters, DRE, IRSummary,
} from './annualReport';

const TEAL = 'FF0D9488', TEAL_SOFT = 'FFE6F4F2', GRAY = 'FFF1F5F9', LINE = 'FFE2E8F0', INK = 'FF0F172A', MUTED = 'FF64748B';
const MONEY = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"–"';
const PCT = '0.0%;[Red]-0.0%;"–"';

const col = (n: number) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export async function downloadAnnualXlsx(opts: {
  filters: ReportFilters; entries: Entry[]; irEntries: Entry[]; userName?: string; filterText: string;
}) {
  const ExcelJS: any = (await import('exceljs')).default;
  const { filters: f, entries } = opts;
  const dre = buildDRE(entries, f.from, f.to);
  const ir = buildIR(opts.irEntries, f.year);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Lyvo';
  wb.created = new Date();

  resumo(wb, dre, f, opts);
  lancamentos(wb, entries, f);
  impostoDeRenda(wb, ir, f.year);

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Lyvo-Relatorio-${f.year}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ─── helpers de estilo ───────────────────────────────────────────────────────
function title(ws: any, text: string, sub: string, width: number) {
  ws.mergeCells(1, 1, 1, width);
  ws.getCell(1, 1).value = text;
  ws.getCell(1, 1).font = { name: 'Calibri', size: 16, bold: true, color: { argb: TEAL } };
  ws.getRow(1).height = 26;
  ws.mergeCells(2, 1, 2, width);
  ws.getCell(2, 1).value = sub;
  ws.getCell(2, 1).font = { size: 10, color: { argb: MUTED } };
}

function header(row: any, from = 1) {
  row.eachCell({ includeEmpty: false }, (c: any, n: number) => {
    if (n < from) return;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
    c.alignment = { vertical: 'middle', horizontal: n === 1 ? 'left' : 'center', wrapText: true };
    c.border = { bottom: { style: 'thin', color: { argb: TEAL } } };
  });
  row.height = 22;
}

function band(row: any, argb: string, bold = true, color = INK) {
  row.eachCell({ includeEmpty: true }, (c: any) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    c.font = { bold, color: { argb: color } };
  });
}

function lineBelow(row: any) {
  row.eachCell({ includeEmpty: true }, (c: any) => { c.border = { ...(c.border || {}), bottom: { style: 'hair', color: { argb: LINE } } }; });
}

function setup(ws: any, landscape = true) {
  ws.pageSetup = { orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  ws.headerFooter = { oddFooter: '&L&8Gerado pelo Lyvo&R&8Página &P de &N' };
}

// ─── Resumo (DRE) ────────────────────────────────────────────────────────────
function resumo(wb: any, dre: DRE, f: ReportFilters, opts: { userName?: string; filterText: string }) {
  const ws = wb.addWorksheet('Resumo', { views: [{ state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: false }] });
  const months = Array.from({ length: f.to - f.from + 1 }, (_, i) => f.from + i);
  const W = months.length + 3; // descrição + meses + total + % receitas
  const basis = f.basis === 'CAIXA' ? 'Caixa (o que entrou e saiu da conta)' : 'Competência (cartão no mês da fatura)';
  title(ws, `Relatório financeiro ${f.year}${opts.userName ? ' — ' + opts.userName : ''}`, `Base: ${basis} · ${opts.filterText} · gerado em ${new Date().toLocaleDateString('pt-BR')}`, W);

  ws.getColumn(1).width = 34;
  months.forEach((_, i) => (ws.getColumn(i + 2).width = 13));
  ws.getColumn(W - 1).width = 15;
  ws.getColumn(W).width = 11;

  const hr = ws.getRow(4);
  hr.values = ['', ...months.map((m) => MONTHS[m]), 'Total', '% receitas'];
  hr.getCell(1).value = 'Demonstrativo de resultado';
  header(hr);

  const TOT = col(W - 2), firstM = col(1), lastM = col(W - 3);
  let r = 5;
  const rowsOf: Record<string, number> = {};

  const section = (name: string, rows: { category: string; months: number[] }[], key: 'inc' | 'exp') => {
    const sr = ws.getRow(r++);
    sr.getCell(1).value = name;
    for (let c = 1; c <= W; c++) sr.getCell(c);
    band(sr, GRAY, true, MUTED);
    const start = r;
    for (const row of rows) {
      const x = ws.getRow(r);
      x.getCell(1).value = row.category;
      x.getCell(1).alignment = { indent: 1 };
      months.forEach((m, i) => { const c = x.getCell(i + 2); c.value = row.months[m] || 0; c.numFmt = MONEY; });
      x.getCell(W - 1).value = { formula: `SUM(${firstM}${r}:${lastM}${r})`, result: months.reduce((s, m) => s + (row.months[m] || 0), 0) };
      x.getCell(W - 1).numFmt = MONEY;
      x.getCell(W - 1).font = { bold: true };
      lineBelow(x);
      r++;
    }
    const end = r - 1;
    const t = ws.getRow(r);
    t.getCell(1).value = key === 'inc' ? 'Total de receitas' : 'Total de despesas';
    months.forEach((m, i) => {
      const L = col(i + 1);
      const res = (key === 'inc' ? dre.totalIncome : dre.totalExpense)[m];
      t.getCell(i + 2).value = rows.length ? { formula: `SUM(${L}${start}:${L}${end})`, result: res } : 0;
      t.getCell(i + 2).numFmt = MONEY;
    });
    t.getCell(W - 1).value = { formula: `SUM(${firstM}${r}:${lastM}${r})`, result: key === 'inc' ? dre.sum.income : dre.sum.expense };
    t.getCell(W - 1).numFmt = MONEY;
    for (let c = 1; c <= W; c++) t.getCell(c);
    band(t, TEAL_SOFT);
    rowsOf[key] = r;
      r += 2;
    return { start, end: r - 2 };
  };

  const inc = section('RECEITAS', dre.income, 'inc');
  const exp = section('DESPESAS', dre.expense, 'exp');
  const incRow = rowsOf.inc, expRow = rowsOf.exp;

  // % das receitas (coluna final) para despesas e totais
  for (let k = inc.start; k <= exp.end; k++) {
    const c = ws.getRow(k).getCell(W);
    if (!ws.getRow(k).getCell(1).value || ['RECEITAS', 'DESPESAS'].includes(String(ws.getRow(k).getCell(1).value))) continue;
    c.value = { formula: `IF($${TOT}$${incRow}=0,0,${TOT}${k}/$${TOT}$${incRow})` };
    c.numFmt = PCT;
    c.font = { color: { argb: MUTED } };
  }

  const res = ws.getRow(r);
  res.getCell(1).value = 'Resultado do mês (sobra/falta)';
  const ON_TEAL = '"R$" #,##0.00;-"R$" #,##0.00;"–"'; // vermelho some no fundo verde
  months.forEach((m, i) => { const L = col(i + 1); res.getCell(i + 2).value = { formula: `${L}${incRow}-${L}${expRow}`, result: dre.result[m] }; res.getCell(i + 2).numFmt = ON_TEAL; });
  res.getCell(W - 1).value = { formula: `${TOT}${incRow}-${TOT}${expRow}`, result: dre.sum.result };
  res.getCell(W - 1).numFmt = ON_TEAL;
  res.getCell(W).value = { formula: `IF(${TOT}${incRow}=0,0,${TOT}${r}/${TOT}${incRow})` };
  res.getCell(W).numFmt = PCT;
  for (let c = 1; c <= W; c++) res.getCell(c);
  band(res, TEAL, true, 'FFFFFFFF');
  res.height = 20;
  const resRow = r++;

  const acc = ws.getRow(r);
  acc.getCell(1).value = 'Resultado acumulado no período';
  months.forEach((m, i) => {
    const L = col(i + 1);
    acc.getCell(i + 2).value = { formula: i === 0 ? `${L}${resRow}` : `${col(i)}${r}+${L}${resRow}`, result: dre.accumulated[m] };
    acc.getCell(i + 2).numFmt = MONEY;
  });
  acc.font = { italic: true };
  lineBelow(acc);
  r++;

  const sav = ws.getRow(r);
  sav.getCell(1).value = 'Taxa de poupança (resultado ÷ receitas)';
  months.forEach((m, i) => { const L = col(i + 1); sav.getCell(i + 2).value = { formula: `IF(${L}${incRow}=0,0,${L}${resRow}/${L}${incRow})` }; sav.getCell(i + 2).numFmt = PCT; });
  sav.font = { italic: true, color: { argb: MUTED } };
  r += 2;

  const note = ws.getRow(r);
  ws.mergeCells(r, 1, r, W);
  note.getCell(1).value = f.basis === 'CAIXA'
    ? 'Base caixa: compras no cartão não aparecem uma a uma; o pagamento da fatura entra como despesa no mês em que foi pago.'
    : 'Base competência: compras no cartão entram no mês da fatura, cada uma na sua categoria. Pagamento de fatura não é somado de novo.';
  note.getCell(1).font = { size: 9, italic: true, color: { argb: MUTED } };
  note.getCell(1).alignment = { wrapText: true };
  note.height = 28;
  setup(ws);
}

// ─── Lançamentos ─────────────────────────────────────────────────────────────
function lancamentos(wb: any, entries: Entry[], f: ReportFilters) {
  const ws = wb.addWorksheet('Lançamentos', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = [
    { header: 'Data', key: 'date', width: 11 },
    { header: f.basis === 'CAIXA' ? 'Mês' : 'Mês de competência', key: 'month', width: 12 },
    { header: 'Tipo', key: 'type', width: 9 },
    { header: 'Categoria', key: 'cat', width: 20 },
    { header: 'Descrição', key: 'desc', width: 38 },
    { header: 'Origem', key: 'src', width: 16 },
    { header: 'Valor', key: 'value', width: 14 },
    { header: 'Classificação IR', key: 'ir', width: 30 },
    { header: 'CPF/CNPJ', key: 'doc', width: 20 },
    { header: 'Prestador / fonte', key: 'prov', width: 24 },
    { header: 'Beneficiário', key: 'who', width: 16 },
  ];
  header(ws.getRow(1));
  const sorted = [...entries].sort((a, b) => (a.t.date < b.t.date ? -1 : 1));
  for (const e of sorted) {
    const [y, m, d] = String(e.t.date).slice(0, 10).split('-').map(Number);
    const row = ws.addRow({
      date: new Date(Date.UTC(y, m - 1, d)),
      month: `${MONTHS[e.month]}/${f.year}`,
      type: e.type === 'INCOME' ? 'Receita' : 'Despesa',
      cat: e.category,
      desc: e.t.description,
      src: e.source,
      value: e.type === 'INCOME' ? e.value : -e.value,
      ir: e.ir.kind === 'NONE' ? '' : irLabel(e.ir.kind, e.type) + (e.ir.suggested ? ' (sugerido)' : ''),
      doc: e.ir.doc ? formatDoc(e.ir.doc) : '',
      prov: e.ir.provider || '',
      who: e.ir.kind !== 'NONE' && e.type === 'EXPENSE' ? (e.ir.who || 'Titular') : '',
    });
    row.getCell('date').numFmt = 'dd/mm/yyyy';
    row.getCell('value').numFmt = MONEY;
    row.getCell('type').font = { color: { argb: e.type === 'INCOME' ? TEAL : 'FFC2410C' } };
    lineBelow(row);
  }
  const n = sorted.length + 1;
  const tot = ws.addRow({ desc: 'Saldo dos lançamentos filtrados', value: { formula: `SUBTOTAL(109,G2:G${n})`, result: sorted.reduce((s, e) => s + (e.type === 'INCOME' ? e.value : -e.value), 0) } });
  tot.getCell('value').numFmt = MONEY;
  band(tot, TEAL_SOFT);
  ws.autoFilter = { from: 'A1', to: `K${n}` };
  setup(ws);
}

// ─── Imposto de Renda ────────────────────────────────────────────────────────
function impostoDeRenda(wb: any, ir: IRSummary, year: number) {
  const ws = wb.addWorksheet('Imposto de Renda', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 40 }, ...Array(12).fill({ width: 12 }), { width: 15 }];
  title(ws, `Imposto de Renda — ano-calendário ${year} (declaração ${year + 1})`,
    'Organiza o que você lançou no Lyvo para facilitar a declaração. Confira com seus comprovantes e informes de rendimentos; não substitui um contador.', 14);
  let r = 4;

  const sectionTitle = (t: string) => {
    ws.mergeCells(r, 1, r, 14);
    const c = ws.getCell(r, 1);
    c.value = t;
    c.font = { bold: true, size: 12, color: { argb: TEAL } };
    r++;
  };

  // Rendimentos por tipo e mês
  sectionTitle('1. Rendimentos recebidos');
  const h = ws.getRow(r++);
  h.values = ['Tipo de rendimento', ...MONTHS, 'Total no ano'];
  header(h);
  if (!ir.income.length) { ws.getCell(r++, 1).value = 'Nenhum rendimento lançado no ano.'; }
  for (const g of ir.income) {
    const row = ws.getRow(r);
    row.getCell(1).value = irLabel(g.kind, 'INCOME');
    g.months.forEach((v, i) => { row.getCell(i + 2).value = v; row.getCell(i + 2).numFmt = MONEY; });
    row.getCell(14).value = { formula: `SUM(B${r}:M${r})`, result: g.total };
    row.getCell(14).numFmt = MONEY;
    row.getCell(14).font = { bold: true };
    lineBelow(row);
    r++;
  }
  if (ir.income.some((g) => g.kind === 'TRIB_PF')) {
    ws.mergeCells(r, 1, r, 14);
    ws.getCell(r, 1).value = 'Rendimento de pessoa física ou do exterior exige carnê-leão: apuração e pagamento mês a mês, até o último dia útil do mês seguinte.';
    ws.getCell(r, 1).font = { size: 9, italic: true, color: { argb: 'FFC2410C' } };
    r++;
  }
  r++;

  // Pagamentos dedutíveis, agrupados como a ficha "Pagamentos Efetuados" pede
  sectionTitle('2. Pagamentos dedutíveis (ficha "Pagamentos Efetuados")');
  const ph = ws.getRow(r++);
  ph.values = ['Prestador / descrição', 'Tipo', '', 'CPF/CNPJ', '', '', 'Beneficiário', '', 'Lançamentos', '', '', '', '', 'Valor pago'];
  header(ph);
  ws.mergeCells(r - 1, 2, r - 1, 3); ws.mergeCells(r - 1, 4, r - 1, 6); ws.mergeCells(r - 1, 7, r - 1, 8); ws.mergeCells(r - 1, 9, r - 1, 13);
  if (!ir.deductions.length) { ws.getCell(r++, 1).value = 'Nenhum pagamento dedutível classificado no ano.'; }
  for (const d of ir.deductions) {
    for (const g of d.groups) {
      const row = ws.getRow(r);
      row.getCell(1).value = g.provider;
      row.getCell(2).value = irLabel(d.kind, 'EXPENSE');
      row.getCell(4).value = g.doc ? formatDoc(g.doc) : 'FALTA INFORMAR';
      if (!isValidDoc(g.doc) && d.kind !== 'PREVIDENCIA') row.getCell(4).font = { bold: true, color: { argb: 'FFDC2626' } };
      row.getCell(7).value = g.who;
      row.getCell(9).value = g.entries.length;
      row.getCell(9).alignment = { horizontal: 'left' };
      row.getCell(14).value = g.total;
      row.getCell(14).numFmt = MONEY;
      ws.mergeCells(r, 2, r, 3); ws.mergeCells(r, 4, r, 6); ws.mergeCells(r, 7, r, 8); ws.mergeCells(r, 9, r, 13);
      lineBelow(row);
      r++;
    }
    const t = ws.getRow(r);
    t.getCell(1).value = `Total ${irLabel(d.kind, 'EXPENSE')}`;
    t.getCell(14).value = d.total;
    t.getCell(14).numFmt = MONEY;
    for (let c = 1; c <= 14; c++) t.getCell(c);
    band(t, TEAL_SOFT);
    r++;
  }
  r++;

  // Limites
  sectionTitle('3. Limites');
  if (ir.education.length) {
    for (const e of ir.education) {
      const row = ws.getRow(r++);
      row.getCell(1).value = `Educação — ${e.who}`;
      row.getCell(2).value = `pago ${e.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} · dedutível até ${EDUCATION_LIMIT.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por pessoa`;
      row.getCell(14).value = e.deductible;
      row.getCell(14).numFmt = MONEY;
    }
  }
  const p = ws.getRow(r++);
  p.getCell(1).value = 'Previdência privada (PGBL) — teto de 12% dos tributáveis';
  p.getCell(14).value = ir.pgblCap;
  p.getCell(14).numFmt = MONEY;
  const s = ws.getRow(r++);
  s.getCell(1).value = 'Saúde não tem limite. Farmácia, estética e academia não entram.';
  s.getCell(1).font = { size: 9, italic: true, color: { argb: MUTED } };
  r++;

  // Pendências
  sectionTitle('4. Pendências antes de declarar');
  if (!ir.missingDoc.length && !ir.suggested.length) ws.getCell(r++, 1).value = 'Nenhuma pendência. ✓';
  for (const e of ir.missingDoc) {
    const row = ws.getRow(r++);
    row.getCell(1).value = `${e.t.description} (${String(e.t.date).slice(8, 10)}/${String(e.t.date).slice(5, 7)})`;
    row.getCell(2).value = 'Falta CPF/CNPJ do prestador';
    row.getCell(2).font = { color: { argb: 'FFDC2626' } };
    row.getCell(14).value = e.value;
    row.getCell(14).numFmt = MONEY;
  }
  const sug = ir.suggested.filter((e) => !ir.missingDoc.includes(e));
  for (const e of sug) {
    const row = ws.getRow(r++);
    row.getCell(1).value = `${e.t.description} (${String(e.t.date).slice(8, 10)}/${String(e.t.date).slice(5, 7)})`;
    row.getCell(2).value = `Classificado automaticamente como ${irLabel(e.ir.kind, e.type)} — confirme`;
    row.getCell(2).font = { color: { argb: 'FFC2410C' } };
    row.getCell(14).value = e.value;
    row.getCell(14).numFmt = MONEY;
  }
  setup(ws);
}

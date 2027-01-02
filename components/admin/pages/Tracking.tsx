// Rastreio Meta: funil por utm_content, compras e status do Purchase (API de Conversões), configuração e teste.
import { Fragment, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { AlertTriangle, RefreshCw, Send, FlaskConical } from 'lucide-react';
import { Button, Card, cx, dateBR, ErrorBox, Field, inputCls, Kpi, Loading, PageHeader, Pill, PROVIDER_LABEL, Toggle, brl, num, pct, useAsync, useToast } from '../ui';

const call = async <T,>(action: string, data: Record<string, any> = {}): Promise<T> =>
  (await httpsCallable(getFunctions(), 'adminTracking', { timeout: 60000 })({ ...data, action })).data as T;

type Row = { utmContent: string; visits: number; ctaClicks?: number; signupOpens?: number; signupStarts?: number; planViews?: number; signups: number; checkouts: number; purchases: number; sent: number; noConsent: number; unmatched: number; otherPending: number; revenue: number };
type Summary = { from: string; to: string; total: Omit<Row, 'utmContent'>; positions?: Record<string, number>; byContent: Row[];
  sends?: { signupSubmits: number; signupInvalid: number; signupErrors: number; signupOk: number };
  invalidByField?: Record<string, number>; errorsByCode?: Record<string, number> };
const FIELD_LABEL: Record<string, string> = { name: 'Nome', phone: 'WhatsApp', email: 'E-mail', password: 'Senha' };
const ERR_LABEL: Record<string, string> = {
  'email-already-in-use': 'E-mail já cadastrado', 'invalid-email': 'E-mail inválido', 'weak-password': 'Senha fraca',
  'network-request-failed': 'Sem conexão', 'too-many-requests': 'Muitas tentativas', 'permission-denied': 'Banco recusou o perfil',
};
const listOf = (m: Record<string, number> | undefined, label: Record<string, string>) =>
  (Object.entries(m || {}) as [string, number][]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${label[k] || k} ${v}`).join(' · ');
const POS_LABEL: Record<string, string> = { nav: 'Menu (topo)', menu: 'Menu (celular)', hero: 'Topo', match: 'Bloco “se reconhece”', plans_annual: 'Card anual', plans_monthly: 'Card mensal', final: 'CTA final', sticky: 'Botão fixo (celular)', faq: 'Dúvidas' };
type Purchase = { id: string; eventId: string; provider: string; planId: string | null; value: number; eventTime: number; createdAt: number; sentAt: number | null;
  status: string; attempts: number; note: string | null; response: any; payloadPreview: any; utm: Record<string, string>; alert: boolean; linked?: boolean };
type Cfg = { enabled: boolean; testMode: boolean; testEventCode: string; pixelId: string; graphVersion: string };

const STATUS: Record<string, { label: string; tone: 'green' | 'red' | 'amber' | 'slate' | 'blue' }> = {
  sent: { label: 'Enviado', tone: 'green' }, test_sent: { label: 'Enviado (teste)', tone: 'blue' }, failed: { label: 'Falhou', tone: 'red' },
  pending: { label: 'Pendente', tone: 'amber' }, skipped: { label: 'Sem consentimento', tone: 'slate' }, unmatched: { label: 'Não associada', tone: 'red' }, expired: { label: 'Expirado (7 dias)', tone: 'red' },
};
const day = (offset = 0) => new Date(Date.now() - 3 * 3600e3 - offset * 864e5).toISOString().slice(0, 10);

export default function TrackingPage() {
  const toast = useToast();
  const [range, setRange] = useState({ from: day(29), to: day(0) });
  const [n, setN] = useState(0);
  const cfgQ = useAsync(() => call<Cfg>('getConfig'), [n]);
  const sumQ = useAsync(() => call<Summary>('summary', range), [range.from, range.to, n]);
  const buyQ = useAsync(() => call<Purchase[]>('purchases', { limit: 300 }), [n]);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const c = cfg || cfgQ.data;
  const [busy, setBusy] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<any>(null);
  const [open, setOpen] = useState<string | null>(null);

  const alerts = (buyQ.data || []).filter((p) => p.alert);
  const t = sumQ.data?.total;

  const save = async (patch: Partial<Cfg>) => {
    if (!c) return;
    const next = { ...c, ...patch };
    setCfg(next); setBusy('cfg');
    try { await call('saveConfig', next); toast('Configuração salva'); } catch (e: any) { toast(e.message, 'err'); setCfg(null); } finally { setBusy(null); }
  };
  const resend = async (id: string, force = false) => {
    setBusy(id);
    try { const r: any = await call('resend', { id, force }); toast(r.status === 'sent' ? 'Aceito pela Meta' : `Status: ${STATUS[r.status]?.label || r.status}${r.note ? ` — ${r.note}` : ''}`, r.status === 'failed' ? 'err' : 'ok'); setN((x) => x + 1); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(null); }
  };
  const sendTest = async () => {
    setBusy('test'); setTestResult(null);
    try {
      const fbp = (document.cookie.match(/(?:^|; )_fbp=([^;]*)/) || [])[1];
      const r = await call('sendTest', { fbp: fbp ? decodeURIComponent(fbp) : '' }); setTestResult(r);
    } catch (e: any) { setTestResult({ ok: false, response: { error: { message: e.message } } }); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Rastreio Meta" desc="Funil por anúncio (utm_content) e o envio do Purchase pela API de Conversões. Purchase só sai quando o gateway confirma o pagamento."
        actions={<Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => { setCfg(null); setN((x) => x + 1); }}>Atualizar</Button>} />

      {alerts.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl bg-red-50 p-4 ring-1 ring-red-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="space-y-1 text-sm text-red-800">
            {alerts.some((p) => p.status === 'unmatched') && <p><b>{alerts.filter((p) => p.status === 'unmatched').length} compra(s) não associada(s):</b> pagaram com um e-mail que não tem conta no Lyvo. Quando a pessoa criar a conta com esse e-mail, o vínculo é feito sozinho.</p>}
            {alerts.some((p) => p.status !== 'unmatched') && <p><b>{alerts.filter((p) => p.status !== 'unmatched').length} venda(s) paga(s) sem Purchase aceito há mais de 1 hora.</b> Veja a resposta da Meta na lista e use “Reenviar”.</p>}
          </div>
        </div>
      )}

      <Card title="Configuração">
        {cfgQ.error ? <ErrorBox error={cfgQ.error} /> : !c ? <Loading /> : (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-3">
              <Toggle checked={c.enabled} onChange={(v) => save({ enabled: v })} label="Rastreio ligado" />
              <Toggle checked={c.testMode} onChange={(v) => save({ testMode: v })} label="Modo de teste (compras reais aguardam)" />
              <p className="text-xs text-slate-500">Pixel {c.pixelId} · Graph API {c.graphVersion}</p>
            </div>
            <Field label="test_event_code" hint="Gerenciador de Eventos → Eventos de teste → código do servidor">
              <input className={inputCls} defaultValue={c.testEventCode} onBlur={(e) => e.target.value.trim() !== c.testEventCode && save({ testEventCode: e.target.value.trim() })} placeholder="TEST12345" />
            </Field>
            <div className="space-y-2">
              <Button variant="primary" icon={<FlaskConical className="h-4 w-4" />} loading={busy === 'test'} disabled={!c.testEventCode} onClick={sendTest}>Enviar Purchase de teste</Button>
              {testResult && (
                <div className={cx('rounded-lg p-2 text-xs ring-1', testResult.ok ? 'bg-emerald-50 ring-emerald-200 text-emerald-900' : 'bg-red-50 ring-red-200 text-red-900')}>
                  <b>{testResult.ok ? 'Aceito pela Meta' : 'Recusado'}</b>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(testResult.response, null, 1)}</pre>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      <Card title="Funil" action={
        <div className="flex items-center gap-2 text-sm">
          <input type="date" className={cx(inputCls, '!w-auto')} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <span className="text-slate-400">até</span>
          <input type="date" className={cx(inputCls, '!w-auto')} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </div>}>
        {sumQ.error ? <ErrorBox error={sumQ.error} /> : !t ? <Loading /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Visitas" value={num(t.visits)} />
              <Kpi label="Clicaram em começar" value={num(t.ctaClicks || 0)} sub={t.visits ? pct((t.ctaClicks || 0) / t.visits) : undefined} />
              <Kpi label="Abriram o cadastro" value={num(t.signupOpens || 0)} />
              <Kpi label="Começaram a preencher" value={num(t.signupStarts || 0)} sub={t.signupOpens ? pct((t.signupStarts || 0) / t.signupOpens) : undefined} />
              <Kpi label="Cadastros" value={num(t.signups)} sub={t.visits ? pct(t.signups / t.visits) : undefined} />
              <Kpi label="Checkouts" value={num(t.checkouts)} sub={t.signups ? pct(t.checkouts / t.signups) : undefined} />
              <Kpi label="Compras" value={num(t.purchases)} sub={`${num(t.sent)} enviadas à Meta · ${num(t.noConsent)} sem consentimento${t.unmatched ? ` · ${num(t.unmatched)} não associadas` : ''}${t.otherPending ? ` · ${num(t.otherPending)} aguardando` : ''}`} />
              <Kpi label="Receita" value={brl(t.revenue)} />
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">utm_content</th><th className="px-3 text-right">Visitas</th><th className="px-3 text-right">Cliques</th><th className="px-3 text-right">Abriu cad.</th><th className="px-3 text-right">Preencheu</th><th className="px-3 text-right">Cadastros</th><th className="px-3 text-right">Checkouts</th><th className="px-3 text-right">Compras</th><th className="px-3 text-right">Enviadas</th><th className="px-3 text-right">Sem consent.</th><th className="pl-3 text-right">Receita</th>
                </tr></thead>
                <tbody>{sumQ.data!.byContent.map((r) => (
                  <tr key={r.utmContent} className="border-t border-slate-100">
                    <td className="max-w-[260px] truncate py-2 pr-3 font-medium text-slate-800">{r.utmContent}</td>
                    <td className="px-3 text-right">{num(r.visits)}</td><td className="px-3 text-right">{num(r.ctaClicks || 0)}</td><td className="px-3 text-right">{num(r.signupOpens || 0)}</td><td className="px-3 text-right">{num(r.signupStarts || 0)}</td><td className="px-3 text-right">{num(r.signups)}</td>
                    <td className="px-3 text-right">{num(r.checkouts)}</td><td className="px-3 text-right font-semibold">{num(r.purchases)}</td>
                    <td className="px-3 text-right text-emerald-700">{num(r.sent)}</td><td className="px-3 text-right text-slate-500">{num(r.noConsent)}</td>
                    <td className="pl-3 text-right">{brl(r.revenue)}</td>
                  </tr>))}
                  {!sumQ.data!.byContent.length && <tr><td colSpan={11} className="py-6 text-center text-slate-400">Sem dados no período.</td></tr>}
                </tbody>
              </table>
            </div>
            {sumQ.data!.sends && sumQ.data!.sends.signupSubmits > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">Envios do cadastro</p>
                <p className="mt-1">
                  {num(sumQ.data!.sends.signupSubmits)} cliques em “Continuar” · {num(sumQ.data!.sends.signupInvalid)} barrados no formulário · {num(sumQ.data!.sends.signupErrors)} recusados pelo servidor · <b>{num(sumQ.data!.sends.signupOk)} contas criadas</b>
                </p>
                {listOf(sumQ.data!.invalidByField, FIELD_LABEL) && <p className="mt-1 text-slate-600"><b>Campo que barrou:</b> {listOf(sumQ.data!.invalidByField, FIELD_LABEL)}</p>}
                {listOf(sumQ.data!.errorsByCode, ERR_LABEL) && <p className="mt-1 text-slate-600"><b>Erro do servidor:</b> {listOf(sumQ.data!.errorsByCode, ERR_LABEL)}</p>}
              </div>
            )}
            {sumQ.data!.positions && Object.keys(sumQ.data!.positions).length > 0 && (
              <p className="text-sm text-slate-600"><b>Onde clicam:</b> {(Object.entries(sumQ.data!.positions) as [string, number][]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${POS_LABEL[k] || k} ${num(v)}`).join(' · ')}</p>
            )}
            <p className="text-xs text-slate-500">Visitas: 1 por navegador por dia. Cliques, aberturas e preenchimento: 1 por sessão (contagem a partir de 31/12/2026). Cadastros e checkouts vêm do próprio Lyvo (não dependem do Pixel). Compras = todas as vendas confirmadas pelo gateway; “Enviadas” = aceitas pela Meta.</p>
          </div>
        )}
      </Card>

      <Card title="Compras e envio à Meta" pad={false}>
        {buyQ.error ? <div className="p-4"><ErrorBox error={buyQ.error} /></div> : !buyQ.data ? <div className="p-4"><Loading /></div> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-4 py-2">Data</th><th className="px-3">Plano</th><th className="px-3 text-right">Valor</th><th className="px-3">Gateway</th><th className="px-3">UTMs</th><th className="px-3">Meta</th><th className="px-4"></th>
              </tr></thead>
              <tbody>{buyQ.data.map((p) => (
                <Fragment key={p.id}>
                  <tr className={cx('border-t border-slate-100', p.alert && 'bg-red-50/60')}>
                    <td className="whitespace-nowrap px-4 py-2">{dateBR(p.eventTime, true)}</td>
                    <td className="px-3">{p.planId || '—'}</td>
                    <td className="px-3 text-right font-semibold">{brl(p.value)}</td>
                    <td className="px-3">{PROVIDER_LABEL[p.provider] || p.provider}</td>
                    <td className="max-w-[220px] truncate px-3 text-xs text-slate-600" title={JSON.stringify(p.utm)}>{p.utm.utm_content || p.utm.utm_campaign || p.utm.utm_source || '—'}</td>
                    <td className="px-3"><Pill tone={STATUS[p.status]?.tone || 'slate'}>{STATUS[p.status]?.label || p.status}</Pill>{p.linked === false && <span className="ml-1"><Pill tone="amber">Não associada</Pill></span>}{p.attempts > 1 && <span className="ml-1 text-xs text-slate-400">{p.attempts}x</span>}</td>
                    <td className="whitespace-nowrap px-4 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>Detalhes</Button>
                      {!['sent', 'expired'].includes(p.status) && <Button size="sm" icon={<Send className="h-3.5 w-3.5" />} loading={busy === p.id} onClick={() => resend(p.id, p.status === 'skipped' || p.status === 'unmatched')}>Reenviar</Button>}
                    </td>
                  </tr>
                  {open === p.id && (
                    <tr className="bg-slate-50"><td colSpan={7} className="px-4 py-3 text-xs">
                      <p><b>event_id:</b> {p.eventId}</p>
                      {p.note && <p className="mt-1"><b>Observação:</b> {p.note}</p>}
                      {(p.status === 'skipped' || p.status === 'unmatched') && <p className="mt-1 text-amber-700">Reenviar aqui ignora a falta de consentimento. Use só se tiver base legal para isso.</p>}
                      <p className="mt-2 font-semibold">Resposta da Meta</p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{p.response ? JSON.stringify(p.response, null, 1) : '—'}</pre>
                      <p className="mt-2 font-semibold">Evento enviado (dados mascarados)</p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{p.payloadPreview ? JSON.stringify(p.payloadPreview, null, 1) : '—'}</pre>
                    </td></tr>
                  )}
                </Fragment>
              ))}
                {!buyQ.data.length && <tr><td colSpan={7} className="py-6 text-center text-slate-400">Nenhuma compra registrada ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

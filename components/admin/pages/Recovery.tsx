// Recuperação de checkout: quem abriu o pagamento e não comprou, link pessoal de teste de 48 h e a conversão.
import { useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Bell, Copy, Gift, MessageCircle, RefreshCw } from 'lucide-react';
import { Button, Card, cx, dateBR, ErrorBox, Kpi, Loading, PageHeader, Pill, brl, num, pct, useAsync, useToast } from '../ui';

const call = async <T,>(action: string, data: Record<string, any> = {}): Promise<T> =>
  (await httpsCallable(getFunctions(), 'adminRecovery', { timeout: 60000 })({ ...data, action })).data as T;

type Abandoned = { uid: string; name: string; email: string; phone: string; plan: string | null; provider: string | null; checkoutAt: number | null; utmContent: string | null; inTrial: boolean;
  invite: { state: string; createdAt: number; redeemedAt: number | null; link: string } | null };
type Invite = { token: string; uid: string; name: string; email: string; state: string; createdAt: number; redeemedAt: number | null; trialEndsAt: number | null; convertedAt: number | null; planId: string | null; value: number | null; link: string };
type Invites = { rows: Invite[]; metrics: { sent: number; activated: number; converted: number; revenue: number; activationRate: number; conversionRate: number } };

const STATE: Record<string, { label: string; tone: 'green' | 'red' | 'amber' | 'slate' | 'blue' }> = {
  sent: { label: 'Link enviado', tone: 'slate' }, in_trial: { label: 'Em teste', tone: 'blue' }, trial_ended: { label: 'Teste acabou, não comprou', tone: 'amber' },
  converted: { label: 'Comprou', tone: 'green' }, expired: { label: 'Link expirou', tone: 'red' },
};
const waLink = (phone: string, text: string) => {
  let d = (phone || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
};

export default function RecoveryPage() {
  const toast = useToast();
  const [n, setN] = useState(0);
  const abQ = useAsync(() => call<Abandoned[]>('abandoned'), [n]);
  const invQ = useAsync(() => call<Invites>('invites'), [n]);
  const notQ = useAsync(() => call<any[]>('notifications'), [n]);
  const [busy, setBusy] = useState<string | null>(null);
  const [out, setOut] = useState<{ name: string; link: string; message: string; phone: string } | null>(null);

  const create = async (r: Abandoned) => {
    setBusy(r.uid);
    try {
      const res = await call<{ link: string; message: string; phone: string; reused: boolean }>('create', { uid: r.uid });
      setOut({ name: r.name || r.email, ...res });
      if (res.reused) toast('Já existia um link válido para essa pessoa: é o mesmo.');
      setN((x) => x + 1);
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(null); }
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('Não consegui copiar: selecione o texto e copie', 'err'); } };
  const m = invQ.data?.metrics;

  return (
    <div className="space-y-4">
      <PageHeader title="Recuperação de checkout" desc="Teste de 48 h por link pessoal, para quem abriu o pagamento e não comprou. Use depois do follow-up, como última opção. O link não é divulgado e vale uma vez por conta."
        actions={<Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => setN((x) => x + 1)}>Atualizar</Button>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Links enviados" value={m ? num(m.sent) : '—'} />
        <Kpi label="Ativaram o teste" value={m ? num(m.activated) : '—'} sub={m ? pct(m.activationRate) + ' dos links' : undefined} />
        <Kpi label="Compraram depois" value={m ? num(m.converted) : '—'} sub={m ? pct(m.conversionRate) + ' de quem testou' : undefined} />
        <Kpi label="Receita do teste" value={m ? brl(m.revenue) : '—'} />
        <Kpi label="Checkout sem compra" value={abQ.data ? num(abQ.data.length) : '—'} />
      </div>

      {(notQ.data || []).length > 0 && (
        <Card title="Avisos recentes">
          <ul className="space-y-1.5 text-sm">
            {notQ.data!.slice(0, 6).map((x) => (
              <li key={x.id} className="flex items-start gap-2"><Bell className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /><span><b>{x.title}</b> · {x.body} <span className="text-xs text-slate-400">{dateBR(x.createdAt, true)}</span></span></li>
            ))}
          </ul>
        </Card>
      )}

      {out && (
        <Card title={`Link de teste para ${out.name}`}>
          <textarea readOnly value={out.message} rows={5} className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" onFocus={(e) => e.target.select()} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button icon={<Copy className="h-4 w-4" />} onClick={() => copy(out.message)}>Copiar mensagem</Button>
            <Button icon={<Copy className="h-4 w-4" />} variant="ghost" onClick={() => copy(out.link)}>Copiar só o link</Button>
            {out.phone && <a href={waLink(out.phone, out.message)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white"><MessageCircle className="h-4 w-4" /> Abrir no WhatsApp</a>}
          </div>
          <p className="mt-2 text-xs text-slate-500">O link vale 7 dias para ser usado e ativa 48 h só na conta dessa pessoa. Você é avisado aqui (e no celular, se as notificações do app estiverem ligadas na sua conta) quando ela ativar e quando comprar.</p>
        </Card>
      )}

      <Card title="Abriram o pagamento e não compraram" pad={false}>
        {abQ.error ? <div className="p-4"><ErrorBox error={abQ.error} /></div> : !abQ.data ? <div className="p-4"><Loading /></div> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-4 py-2">Pessoa</th><th className="px-3">WhatsApp</th><th className="px-3">Checkout</th><th className="px-3">Plano</th><th className="px-3">Anúncio</th><th className="px-3">Teste</th><th className="px-4"></th>
              </tr></thead>
              <tbody>{abQ.data.map((r) => (
                <tr key={r.uid} className="border-t border-slate-100">
                  <td className="px-4 py-2"><p className="font-medium text-slate-900">{r.name || '—'}</p><p className="text-xs text-slate-500">{r.email}</p></td>
                  <td className="whitespace-nowrap px-3">{r.phone || '—'}</td>
                  <td className="whitespace-nowrap px-3">{r.checkoutAt ? dateBR(r.checkoutAt, true) : '—'}</td>
                  <td className="px-3">{r.plan || '—'}</td>
                  <td className="max-w-[160px] truncate px-3 text-xs text-slate-600">{r.utmContent || '—'}</td>
                  <td className="px-3">{r.invite ? <Pill tone={STATE[r.invite.state]?.tone || 'slate'}>{STATE[r.invite.state]?.label || r.invite.state}</Pill> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td className="whitespace-nowrap px-4 text-right">
                    {(!r.invite || r.invite.state === 'sent' || r.invite.state === 'expired') && (
                      <Button size="sm" icon={<Gift className="h-3.5 w-3.5" />} loading={busy === r.uid} onClick={() => create(r)}>{r.invite?.state === 'sent' ? 'Ver link' : 'Gerar link de teste'}</Button>
                    )}
                  </td>
                </tr>))}
                {!abQ.data.length && <tr><td colSpan={7} className="py-6 text-center text-slate-400">Ninguém por aqui. Os registros de checkout começaram em 23/12/2026.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Testes enviados" pad={false}>
        {invQ.error ? <div className="p-4"><ErrorBox error={invQ.error} /></div> : !invQ.data ? <div className="p-4"><Loading /></div> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-4 py-2">Pessoa</th><th className="px-3">Enviado</th><th className="px-3">Ativou</th><th className="px-3">Comprou</th><th className="px-3">Plano / valor</th><th className="px-4">Status</th>
              </tr></thead>
              <tbody>{invQ.data.rows.map((r) => (
                <tr key={r.token} className={cx('border-t border-slate-100', r.state === 'converted' && 'bg-emerald-50/50')}>
                  <td className="px-4 py-2"><p className="font-medium text-slate-900">{r.name || '—'}</p><p className="text-xs text-slate-500">{r.email}</p></td>
                  <td className="whitespace-nowrap px-3">{dateBR(r.createdAt, true)}</td>
                  <td className="whitespace-nowrap px-3">{r.redeemedAt ? dateBR(r.redeemedAt, true) : '—'}</td>
                  <td className="whitespace-nowrap px-3">{r.convertedAt ? dateBR(r.convertedAt, true) : '—'}</td>
                  <td className="px-3">{r.convertedAt ? `${r.planId || '—'} · ${brl(r.value || 0)}` : '—'}</td>
                  <td className="px-4"><Pill tone={STATE[r.state]?.tone || 'slate'}>{STATE[r.state]?.label || r.state}</Pill></td>
                </tr>))}
                {!invQ.data.rows.length && <tr><td colSpan={6} className="py-6 text-center text-slate-400">Nenhum link enviado ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

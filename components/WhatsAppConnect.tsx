// Conectar o WhatsApp à conta: gera um código e abre o WhatsApp com a mensagem pronta ("Vincular LYVO-123456").
// A pessoa só toca em enviar; o servidor reconhece o número e liga à conta.
import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Loader2, Check, ExternalLink } from 'lucide-react';
import { auth, db } from '../services/firebase';

export const LYVO_WA = '5531993472729';
/** Liga para todos quando a configuração na Meta estiver pronta. Até lá, só administradores veem (para testar). */
export const WHATSAPP_LIVE = false;
const fmtPhone = (d: string) => { const s = d.replace(/^55/, ''); return s.length >= 10 ? `(${s.slice(0, 2)}) ${s.slice(2, s.length - 4)}-${s.slice(-4)}` : d; };

export function WhatsAppIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.05-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.6-.92-2.2-.24-.58-.48-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.04 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.23-9.43 9.44-9.43a9.4 9.4 0 0 1 9.43 9.44c0 5.2-4.24 9.43-9.44 9.43m8.03-17.46A11.27 11.27 0 0 0 12.04.72C5.78.72.68 5.81.68 12.07c0 2 .52 3.96 1.52 5.68L.58 23.62l6.02-1.58a11.3 11.3 0 0 0 5.43 1.38h.01c6.26 0 11.36-5.1 11.36-11.36 0-3.03-1.18-5.89-3.33-8.03" />
    </svg>
  );
}

/** Estado do vínculo (campo whatsapp no documento do usuário, gravado pelo servidor). */
export function useWhatsAppLink() {
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  const [allowed, setAllowed] = useState(WHATSAPP_LIVE);
  useEffect(() => {
    const u = auth.currentUser;
    if (!u) { setPhone(null); return; }
    if (!WHATSAPP_LIVE) u.getIdTokenResult().then((t) => setAllowed(t.claims.admin === true)).catch(() => undefined);
    return onSnapshot(doc(db, 'users', u.uid), (s) => setPhone((s.data() as any)?.whatsapp?.phone || null), () => setPhone(null));
  }, []);
  return allowed ? phone : undefined;
}

export default function WhatsAppConnect({ compact, banner, section }: { compact?: boolean; banner?: boolean; section?: boolean }) {
  const phone = useWhatsAppLink();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ text: string; url: string } | null>(null);
  const [err, setErr] = useState('');
  const HIDE_KEY = 'lyvo_wa_banner_hidden_until';
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now(); } catch { return false; } });
  const hide = () => { try { localStorage.setItem(HIDE_KEY, String(Date.now() + 14 * 864e5)); } catch { /* */ } setHidden(true); };

  const connect = async () => {
    setBusy(true); setErr('');
    // abre a aba já no clique (o navegador do celular bloqueia janela aberta depois de esperar a resposta)
    const win = window.open('', '_blank');
    try {
      const r: any = (await httpsCallable(getFunctions(), 'waLinkStart')({})).data;
      setCode({ text: r.text, url: r.url });
      if (win) win.location.href = r.url; else window.location.href = r.url;
    } catch (e) {
      win?.close();
      console.error(e);
      setErr('Não consegui gerar o código agora. Tente de novo.');
    } finally { setBusy(false); }
  };

  const unlink = async () => {
    setBusy(true);
    try { await httpsCallable(getFunctions(), 'waUnlink')({}); setCode(null); } finally { setBusy(false); }
  };

  if (phone === undefined) return null;

  // faixa fina no chat: só aparece para quem ainda não conectou; o X esconde por 14 dias
  if (banner) {
    if (phone || hidden) return null;
    return (
      <div className="flex items-center gap-2 bg-emerald-50 px-4 py-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white"><WhatsAppIcon className="h-3.5 w-3.5" /></span>
        <p className="min-w-0 flex-1 truncate text-xs text-emerald-900">{code ? <>Toque em enviar no WhatsApp (<b>{code.text}</b>)</> : <><b>Novo:</b> lance pelo WhatsApp</>}</p>
        <button onClick={connect} disabled={busy} className="shrink-0 rounded-full bg-[#25D366] px-3 py-1 text-xs font-bold text-white disabled:opacity-60">{busy ? '…' : 'Conectar'}</button>
        <button onClick={hide} aria-label="Agora não" className="shrink-0 px-1 text-lg leading-none text-emerald-700/60">×</button>
      </div>
    );
  }

  const wrap = (el: React.ReactElement) => (section ? <section className="space-y-2"><h4 className="text-sm font-bold text-gray-800">WhatsApp</h4>{el}</section> : el);

  if (phone) {
    return wrap(
      <div className="rounded-xl bg-emerald-50 p-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white"><WhatsAppIcon /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm font-bold text-emerald-900"><Check className="h-4 w-4" />WhatsApp conectado</p>
            <p className="text-xs text-emerald-800">{fmtPhone(phone)}</p>
          </div>
          <a href={`https://wa.me/${LYVO_WA}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 shadow-sm">Abrir<ExternalLink className="h-3 w-3" /></a>
        </div>
        {!compact && <button onClick={unlink} disabled={busy} className="mt-2 text-xs font-semibold text-gray-500 underline disabled:opacity-50">Desconectar este número</button>}
      </div>
    );
  }

  return wrap(
    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white"><WhatsAppIcon /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-gray-900">Lance pelo WhatsApp</p>
          <p className="text-xs text-gray-600">Mande gastos, áudios, fotos de comprovante e perguntas direto no WhatsApp, sem abrir o app.</p>
        </div>
      </div>
      <button onClick={connect} disabled={busy} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-2.5 text-sm font-bold text-white hover:bg-[#1fb857] disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppIcon className="h-4 w-4" />}
        Conectar WhatsApp
      </button>
      {code && (
        <p className="mt-2 text-[11px] leading-relaxed text-gray-600">
          Abriu o WhatsApp? É só tocar em enviar. Se não abriu, mande <b className="select-all">{code.text}</b> para <b className="select-all">+55 31 99347-2729</b>. O código vale 15 minutos.
        </p>
      )}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  );
}

// Aviso de cookies de anúncio (LGPD). O Pixel da Meta só carrega depois do "Aceitar".
// "Recusar" vale igual: o site funciona normalmente e nada é enviado à Meta.
import React, { useEffect, useState } from 'react';
import { getConsent, setConsent } from '../services/metaPixel';

export default function ConsentBanner({ onAccept }: { onAccept?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(getConsent() === null); }, []);
  if (!open) return null;
  const choose = (v: 'granted' | 'denied') => { setConsent(v); setOpen(false); if (v === 'granted') onAccept?.(); };
  return (
    <div role="dialog" aria-label="Cookies" style={{
      position: 'fixed', left: 12, right: 12, bottom: 'calc(12px + env(safe-area-inset-bottom))', zIndex: 900, // acima do modal de cadastro (500): o aviso aparece mesmo com o cadastro aberto
      maxWidth: 560, margin: '0 auto', background: '#0B1426', color: '#fff', borderRadius: 18, padding: '14px 16px',
      boxShadow: '0 18px 40px -12px rgba(0,0,0,.45)', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 13, lineHeight: 1.45,
    }}>
      <p style={{ margin: 0 }}>
        Usamos cookies de anúncio (Meta) para saber quais anúncios trazem pessoas ao Lyvo. Seus lançamentos e dados financeiros nunca são compartilhados.{' '}
        <a href="/privacidade" style={{ color: '#5EEAD4', textDecoration: 'underline' }}>Saiba mais</a>
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
        <button type="button" onClick={() => choose('denied')} style={{ background: 'rgba(255,255,255,.1)', color: '#fff', border: 0, borderRadius: 12, padding: '9px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Recusar</button>
        <button type="button" onClick={() => choose('granted')} style={{ background: '#0D9488', color: '#fff', border: 0, borderRadius: 12, padding: '9px 18px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Aceitar</button>
      </div>
    </div>
  );
}

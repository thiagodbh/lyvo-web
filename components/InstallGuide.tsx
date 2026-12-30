// "Colocar o Lyvo na tela inicial": passo a passo certo para cada aparelho e, no Android, o botão Instalar nativo.
// Abre por ?instalar=1 (link das mensagens), pela faixa do app ou pelo Perfil.
import React, { useEffect, useState } from 'react';
import { X, Check, Copy, Share, MoreVertical, Menu, PlusSquare, Smartphone } from 'lucide-react';
import { canPromptInstall, detectDevice, onInstallAvailability, promptInstall } from '../services/device';

const SITE = 'https://meulyvo.com';
const OPEN_EVENT = 'lyvo-install-open';
const HIDE_KEY = 'lyvo_install_banner_hidden_until';

/** ?instalar=1: abre o guia e limpa a URL. Chamado uma vez ao carregar. */
export function captureInstallParam(): boolean {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('instalar') !== '1') return false;
    q.delete('instalar');
    window.history.replaceState(null, '', window.location.pathname + (q.toString() ? `?${q}` : '') + window.location.hash);
    sessionStorage.setItem('lyvo_install_open', '1');
    return true;
  } catch { return false; }
}
export const openInstallGuide = () => window.dispatchEvent(new CustomEvent(OPEN_EVENT));

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">{n}</span>
      <span className="pt-0.5 text-sm leading-relaxed text-gray-700">{children}</span>
    </li>
  );
}

function CopyLink() {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(SITE); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* */ } }}
      className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-800">
      {ok ? <Check className="h-4 w-4 text-teal-600" /> : <Copy className="h-4 w-4" />}{ok ? 'Copiado' : 'Copiar meulyvo.com'}
    </button>
  );
}

export function InstallGuide() {
  const [open, setOpen] = useState(() => { try { return sessionStorage.getItem('lyvo_install_open') === '1'; } catch { return false; } });
  const [canInstall, setCanInstall] = useState(canPromptInstall());
  const [done, setDone] = useState(false);
  const d = detectDevice();

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    const off = onInstallAvailability(() => setCanInstall(canPromptInstall()));
    return () => { window.removeEventListener(OPEN_EVENT, show); off(); };
  }, []);
  const close = () => { setOpen(false); try { sessionStorage.removeItem('lyvo_install_open'); } catch { /* */ } };
  if (!open) return null;

  let body: React.ReactNode;
  if (d.standalone || done) {
    body = <p className="text-sm text-gray-700">✅ Pronto! Você já está usando o Lyvo pelo ícone da tela inicial. É só tocar nele sempre que gastar algo.</p>;
  } else if (d.os === 'android' && canInstall) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">É um toque. O Lyvo vira um ícone na sua tela, abre direto no chat e continua com você logado.</p>
        <button type="button" onClick={async () => { const r = await promptInstall(); if (r === 'accepted') setDone(true); else setCanInstall(canPromptInstall()); }}
          className="w-full rounded-xl bg-teal-600 py-3.5 font-bold text-white hover:bg-teal-700">Instalar o Lyvo</button>
      </div>
    );
  } else if (d.os === 'android') {
    const samsung = d.browser === 'samsung';
    const chrome = d.browser === 'chrome' || d.browser === 'edge';
    body = !samsung && !chrome ? (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Este navegador não deixa instalar. Abra o Lyvo no <strong>Chrome</strong>:</p>
        <ol className="space-y-2.5">
          <Step n={1}>Copie o endereço: <CopyLink /></Step>
          <Step n={2}>Abra o <strong>Chrome</strong>, cole na barra de endereço e entre na sua conta.</Step>
          <Step n={3}>Toque em <MoreVertical className="inline h-4 w-4" /> (três pontinhos) → <strong>Adicionar à tela inicial</strong> → <strong>Instalar</strong>.</Step>
        </ol>
      </div>
    ) : samsung ? (
      <ol className="space-y-2.5">
        <Step n={1}>Toque em <Menu className="inline h-4 w-4" /> (três linhas, embaixo à direita).</Step>
        <Step n={2}>Toque em <strong>Adicionar página a</strong>.</Step>
        <Step n={3}>Escolha <strong>Tela inicial</strong> e toque em <strong>Adicionar</strong>.</Step>
      </ol>
    ) : (
      <ol className="space-y-2.5">
        <Step n={1}>Toque em <MoreVertical className="inline h-4 w-4" /> (três pontinhos, em cima à direita).</Step>
        <Step n={2}>Toque em <strong>Adicionar à tela inicial</strong> (em alguns celulares aparece <strong>Instalar app</strong>).</Step>
        <Step n={3}>Confirme em <strong>Instalar</strong>. O ícone do Lyvo aparece na sua tela.</Step>
      </ol>
    );
  } else if (d.os === 'ios') {
    body = d.browser === 'safari' ? (
      <ol className="space-y-2.5">
        <Step n={1}>Toque em <strong>Compartilhar</strong> <Share className="inline h-4 w-4" /> (o quadrado com a seta). Se não aparecer, toque antes nos <strong>•••</strong>.</Step>
        <Step n={2}>Toque em <strong>Adicionar à Tela de Início</strong> <PlusSquare className="inline h-4 w-4" />.</Step>
        <Step n={3}>Deixe <strong>Abrir como app web</strong> ligado e toque em <strong>Adicionar</strong>.</Step>
        <Step n={4}>Abra pelo ícone novo e entre <strong>uma vez</strong> com seu e-mail e senha. Depois ele fica logado.</Step>
      </ol>
    ) : (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">No iPhone, a instalação é pelo <strong>Safari</strong>:</p>
        <ol className="space-y-2.5">
          <Step n={1}>Copie o endereço: <CopyLink /></Step>
          <Step n={2}>Abra o <strong>Safari</strong>, cole na barra e toque em <strong>Compartilhar</strong> <Share className="inline h-4 w-4" /> (se não aparecer, toque nos <strong>•••</strong>).</Step>
          <Step n={3}><strong>Adicionar à Tela de Início</strong> → deixe <strong>Abrir como app web</strong> ligado → <strong>Adicionar</strong>.</Step>
          <Step n={4}>Abra pelo ícone e entre <strong>uma vez</strong> com seu e-mail e senha.</Step>
        </ol>
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">O Lyvo foi feito para o celular: abra <strong>meulyvo.com</strong> nele e coloque o ícone na tela inicial. Leva 10 segundos.</p>
        <p className="text-sm text-gray-500">No computador, o Chrome e o Edge também instalam: clique no ícone de instalar no fim da barra de endereço.</p>
        <CopyLink />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={close}>
      <div className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Colocar o Lyvo na tela inicial">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/brand/lyvo-icon-128.png" alt="" className="h-10 w-10 object-contain" />
            <div>
              <h2 className="text-lg font-bold text-gray-900">Lyvo na tela inicial</h2>
              <p className="text-xs text-gray-500">Abre como app, direto no chat. Sem loja, sem download.</p>
            </div>
          </div>
          <button onClick={close} aria-label="Fechar" className="rounded-full p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        {body}
        <button onClick={close} className="w-full text-sm text-gray-400 hover:text-gray-600">Fechar</button>
      </div>
    </div>
  );
}

/** Faixa discreta para quem usa pelo navegador do celular. O X esconde por 14 dias. */
export function InstallBanner() {
  const d = detectDevice();
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now(); } catch { return false; } });
  if (!d.mobile || d.standalone || hidden) return null;
  const hide = () => { try { localStorage.setItem(HIDE_KEY, String(Date.now() + 14 * 864e5)); } catch { /* */ } setHidden(true); };
  return (
    <div className="flex items-center gap-2 bg-teal-50 px-4 py-2">
      <Smartphone className="h-4 w-4 shrink-0 text-teal-700" />
      <p className="min-w-0 flex-1 truncate text-xs text-teal-900"><b>Lyvo na tela inicial:</b> abre em 1 toque, como app</p>
      <button onClick={openInstallGuide} className="shrink-0 rounded-full bg-teal-600 px-3 py-1 text-xs font-bold text-white">Colocar</button>
      <button onClick={hide} aria-label="Agora não" className="shrink-0 px-1 text-lg leading-none text-teal-700/60">×</button>
    </div>
  );
}

// Link pessoal de teste (meulyvo.com/?teste=TOKEN): guarda o token, mostra "Olá, <nome>" e ativa as 48 h após o login.
import { getFunctions, httpsCallable } from 'firebase/functions';
import './firebase';

const KEY = 'lyvo_trial_invite_v1';

/** Lê ?teste= da URL uma vez, guarda na sessão e limpa a URL (o token não fica no histórico nem é compartilhado sem querer). */
export function captureInviteToken(): string | null {
  try {
    const url = new URL(window.location.href);
    const t = url.searchParams.get('teste');
    if (t && /^[A-Za-z0-9_-]{16,40}$/.test(t)) {
      sessionStorage.setItem(KEY, t);
      url.searchParams.delete('teste');
      window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
    }
    return sessionStorage.getItem(KEY);
  } catch { return null; }
}
export const getInviteToken = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
export const clearInviteToken = () => { try { sessionStorage.removeItem(KEY); } catch { /* */ } };

export type InvitePeek = { state: 'sent' | 'in_trial' | 'trial_ended' | 'converted' | 'expired' | 'invalid'; firstName?: string; email?: string; hours?: number };
export async function peekInvite(token: string): Promise<InvitePeek> {
  try { return (await httpsCallable(getFunctions(), 'trialInvitePeek')({ token })).data as InvitePeek; }
  catch { return { state: 'invalid' }; }
}

export type RedeemResult = { ok: boolean; already?: boolean; paying?: boolean; trialEndsAt?: number; reason?: string; message?: string };
export async function redeemInvite(token: string): Promise<RedeemResult> {
  try { return (await httpsCallable(getFunctions(), 'trialInviteRedeem')({ token })).data as RedeemResult; }
  catch (e: any) { return { ok: false, reason: 'error', message: 'Não consegui ativar o teste agora. Tente de novo em instantes.' }; }
}

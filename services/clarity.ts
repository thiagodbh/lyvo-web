// Microsoft Clarity (gravação de sessão e mapa de calor) — SÓ na landing, para ver onde as pessoas travam.
// Projeto "Lyvo" na conta thiagodbh@gmail.com. Máscara "Equilibrado" no painel (campos digitados não são gravados).
// Dentro do app logado nada é gravado: ao entrar, a página inteira é mascarada e a gravação é parada.
const CLARITY_ID = '102i1jbgqp6';
let started = false;
let stopped = false;

type Clarity = ((...args: unknown[]) => void) & { q?: unknown[] };
const w = () => window as unknown as { clarity?: Clarity };

export function startClarity() {
  if (started || stopped || typeof window === 'undefined') return;
  if (/[?&]view=admin/.test(location.search)) return;
  started = true;
  const win = w();
  win.clarity = win.clarity || (function (...args: unknown[]) { (win.clarity!.q = win.clarity!.q || []).push(args); } as Clarity);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.clarity.ms/tag/${CLARITY_ID}`;
  document.head.appendChild(s);
}

/** Filtros no painel do Clarity (ex.: gravações de quem veio do anúncio AD05_SOFA). */
export function clarityTag(key: string, value: string) {
  if (!started || !value) return;
  try { w().clarity?.('set', key, value); } catch { /* */ }
}

/** Marca um momento na gravação (ex.: "cadastro_erro"), para achar a sessão e pular até ele. */
export function clarityEvent(name: string) {
  if (!started) return;
  try { w().clarity?.('event', name); } catch { /* */ }
}

/** Entrou no app: mascara tudo e para de gravar. */
export function stopClarity() {
  stopped = true;
  try { document.body.setAttribute('data-clarity-mask', 'true'); } catch { /* */ }
  if (!started) return;
  try { w().clarity?.('stop'); } catch { /* */ }
}

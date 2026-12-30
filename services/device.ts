// Aparelho e navegador de quem usa o Lyvo. Serve para duas coisas:
// 1) o admin saber o aparelho de cada cliente (filtro nas métricas e mensagem de instalação certa para cada um);
// 2) o app mostrar o passo a passo certo para colocar o Lyvo na tela inicial (ou o botão Instalar, no Android).

export type DeviceOS = "ios" | "android" | "windows" | "mac" | "linux" | "other";
export type DeviceBrowser = "safari" | "chrome" | "samsung" | "edge" | "firefox" | "opera" | "instagram" | "facebook" | "whatsapp" | "other";

export interface DeviceInfo {
  os: DeviceOS;
  osVersion: string | null;
  browser: DeviceBrowser;
  /** modelo do Android, quando o navegador informa (iPhone não informa o modelo) */
  model: string | null;
  mobile: boolean;
  /** aberto pelo ícone da tela inicial (app instalado) */
  standalone: boolean;
  /** navegador interno de rede social (não deixa instalar) */
  inApp: boolean;
}

export function detectDevice(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): DeviceInfo {
  const has = (re: RegExp) => re.test(ua);
  let os: DeviceOS = "other";
  let osVersion: string | null = null;
  // iPadOS 13+ se apresenta como Mac; o toque denuncia
  const touchMac = typeof navigator !== "undefined" && /Macintosh/.test(ua) && (navigator as any).maxTouchPoints > 1;
  if (has(/iPhone|iPad|iPod/) || touchMac) {
    os = "ios";
    const m = ua.match(/OS (\d+)[._](\d+)/);
    osVersion = m ? `${m[1]}.${m[2]}` : null;
  } else if (has(/Android/)) {
    os = "android";
    const m = ua.match(/Android (\d+(?:\.\d+)?)/);
    osVersion = m ? m[1] : null;
  } else if (has(/Windows/)) os = "windows";
  else if (has(/Macintosh|Mac OS X/)) os = "mac";
  else if (has(/Linux/)) os = "linux";

  let browser: DeviceBrowser = "other";
  if (has(/Instagram/)) browser = "instagram";
  else if (has(/FBAN|FBAV|FB_IAB|FBIOS/)) browser = "facebook";
  else if (has(/WhatsApp/)) browser = "whatsapp";
  else if (has(/SamsungBrowser/)) browser = "samsung";
  else if (has(/EdgiOS|EdgA|Edg\//)) browser = "edge";
  else if (has(/OPR\/|OPiOS|Opera/)) browser = "opera";
  else if (has(/FxiOS|Firefox/)) browser = "firefox";
  else if (has(/CriOS|Chrome\//)) browser = "chrome";
  else if (has(/Safari/)) browser = "safari";

  // Android: modelo aparece no UA antigo ("; SM-A146M Build/"); no UA reduzido do Chrome vem "K" (sem modelo)
  let model: string | null = null;
  if (os === "android") {
    const m = ua.match(/Android [^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/);
    if (m && m[1] && m[1].trim() !== "K") model = m[1].trim().slice(0, 40);
  }

  let standalone = false;
  try {
    standalone = (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches) || (navigator as any)?.standalone === true;
  } catch { /* */ }

  return {
    os, osVersion, browser, model,
    mobile: os === "ios" || os === "android" || has(/Mobile/),
    standalone,
    inApp: browser === "instagram" || browser === "facebook" || browser === "whatsapp",
  };
}

/** Modelo do Android pelo Client Hints (Chrome/Edge/Samsung novos não põem o modelo no UA). */
export async function detectDeviceAsync(): Promise<DeviceInfo> {
  const d = detectDevice();
  try {
    const uad = (navigator as any).userAgentData;
    if (d.os === "android" && uad?.getHighEntropyValues) {
      const h = await uad.getHighEntropyValues(["model", "platformVersion"]);
      if (h?.model) d.model = String(h.model).slice(0, 40);
      if (h?.platformVersion) d.osVersion = String(h.platformVersion).split(".")[0] || d.osVersion;
    }
  } catch { /* */ }
  return d;
}

/** Nome amigável, para o admin e para as mensagens. */
export function deviceLabel(d?: Partial<DeviceInfo> | null): string {
  if (!d?.os) return "Desconhecido";
  const os = d.os === "ios" ? "iPhone" : d.os === "android" ? (d.model ? `Android · ${d.model}` : "Android")
    : d.os === "windows" ? "Computador Windows" : d.os === "mac" ? "Mac" : d.os === "linux" ? "Computador Linux" : "Outro";
  const br: Record<string, string> = { safari: "Safari", chrome: "Chrome", samsung: "Samsung Internet", edge: "Edge", firefox: "Firefox", opera: "Opera", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", other: "" };
  const b = d.browser ? br[d.browser] : "";
  return b ? `${os} · ${b}` : os;
}

// ─── Instalação (Android): o Chrome entrega o pedido de instalação; guardamos para o botão "Instalar" ──────
let deferred: any = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e: any) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { deferred = null; listeners.forEach((f) => f()); });
}
export const canPromptInstall = () => !!deferred;
export function onInstallAvailability(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
/** Abre o "Instalar app" nativo do Android. Precisa vir de um toque. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  const e = deferred;
  deferred = null;
  try {
    await e.prompt();
    const r = await e.userChoice;
    return r?.outcome === "accepted" ? "accepted" : "dismissed";
  } catch { return "unavailable"; }
}

import React, { useState, useEffect, useRef } from 'react';
import { setPlanIntent, useBillingConfig } from './Checkout';
import { countVisit, currentUtmContent, trackCadastroOpen, trackCadastroStart, trackCTAClick, trackPageView, trackPlanSelect, trackSignupAttempt, trackViewContent, type CtaPosition } from '../services/metaPixel';
import { authErrorToField, maskBRMobile, normalizeBRMobile, validateBRMobile, validateEmail, validateName, validatePassword, PASSWORD_MIN } from '../services/validation';
import { heroSubFor } from '../services/heroCopy';
import { SUPPORT_EMAIL, SUPPORT_WA_LABEL, supportWaLink } from '../services/support';
import { clarityTag, startClarity } from '../services/clarity';
import { ANNUAL_PROMO, annualPromo } from '../services/promo';

const GUARANTEE_DAYS = 7;
// os dois planos têm exatamente os mesmos recursos; muda só a forma de pagar
const PLAN_FEATURES = ['Lançamento por texto, áudio e foto', 'Projeção de fim de mês', 'Controle de fatura de cartão', 'Agenda integrada ao Google Calendar', 'Sem conectar seu banco'];

const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />;
const Row = ({ l, v, c }: { l: string; v: string; c?: string }) => <div className="r"><span>{l}</span><b style={c ? { color: c } : undefined}>{v}</b></div>;
const SITUATIONS = [
  { tag: 'Pix', t: 'Pix pra cá, Pix pra lá', tint: 'rgba(45,212,191,.18)', tint2: '#CCF5EE', tc: '#0F766E',
    icon: <Ico d='<path d="M12 3l9 9-9 9-9-9z"/><path d="M8.5 12h7"/>' />,
    u: 'paguei 38 no almoço no pix', a: '✅ R$ 38 · Alimentação · Pix',
    res: <><Row l="Pix em dezembro" v="R$ 612" /><div className="lp-mini-bar"><i style={{ width: '64%', background: '#14B8A6' }} /></div><Row l="Maior gasto" v="Alimentação" /></>,
    r: 'No fim do mês você sabe para onde foi cada Pix.' },
  { tag: 'Cartão', t: 'A fatura que sempre assusta', tint: 'rgba(139,92,246,.16)', tint2: '#E9E2FD', tc: '#6D28D9',
    icon: <Ico d='<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/><path d="M6 15h4"/>' />,
    u: 'comprei 600 de mercado em 2x no nubank', a: '💳 2x de R$ 300 · 1ª na fatura de jan',
    res: <><Row l="Fatura Nubank · jan" v="R$ 1.540" /><div className="lp-mini-bar"><i style={{ width: '48%', background: '#8B5CF6' }} /></div><Row l="Fecha dia 5" v="vence dia 12" /></>,
    r: 'Você vê a fatura se formando antes dela chegar.' },
  { tag: 'Casa', t: 'As contas da casa em dia', tint: 'rgba(245,158,11,.18)', tint2: '#FDEBC8', tc: '#B45309',
    icon: <Ico d='<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>' />,
    u: 'paguei a luz', a: '📌 Luz paga. Falta só a internet',
    res: <><div className="r"><span>🏠 Aluguel</span><i className="lp-mini-tg on" /></div><div className="r"><span>💡 Luz</span><i className="lp-mini-tg on" /></div><div className="r"><span>📶 Internet · dia 20</span><i className="lp-mini-tg" /></div></>,
    r: 'Nenhuma conta esquecida, nenhum juro por atraso.' },
  { tag: 'Metas', t: 'Juntando para a viagem', tint: 'rgba(242,96,63,.16)', tint2: '#FDDDD4', tc: '#C2410C',
    icon: <Ico d='<path d="M2 16l20-8-6 13-3-6-6-2z"/>' />,
    u: 'guardei 400 na viagem', a: '🐷 Guardado! Viagem: 62%',
    res: <><Row l="✈️ Viagem de julho" v="62%" /><div className="lp-mini-bar"><i style={{ width: '62%', background: '#F2603F' }} /></div><Row l="Guarde por mês" v="R$ 380" /></>,
    r: 'Seu objetivo vira um número por mês.' },
];

const LP_CSS = `
.lp{
  --ink:#0A1222; --ink2:#0F1B30; --teal:#0D9488; --teal2:#14B8A6; --tealx:#2DD4BF; --teal-text:#0F766E; --mint:#E7F8F5;
  --coral:#F2603F; --cream:#F7F5F0; --cream2:#EFECE4; --text:#0B1426; --text2:#3F4A60; --text3:#6B7487; --border:rgba(11,20,38,.08);
  --display:'Poppins',system-ui,sans-serif; --body:'Inter',-apple-system,system-ui,sans-serif; --pill:999px; --ease:cubic-bezier(.22,1,.36,1);
  font-family:var(--body);color:var(--text);background:#fff;overflow-x:clip;-webkit-font-smoothing:antialiased;line-height:1.55;
}
.lp *{box-sizing:border-box}
.lp a{color:inherit}
.lp h1,.lp h2,.lp h3{font-family:var(--display);letter-spacing:-.03em;line-height:1.08;margin:0;text-wrap:balance}
.lp p{margin:0}
.lp-wrap{max-width:1160px;margin:0 auto;padding-left:max(20px,env(safe-area-inset-left));padding-right:max(20px,env(safe-area-inset-right))}
.lp-eyebrow{display:inline-flex;align-items:center;gap:8px;font:700 12px var(--display);letter-spacing:.12em;text-transform:uppercase;color:var(--teal-text)}
.lp-eyebrow:before{content:"";width:18px;height:2px;border-radius:2px;background:currentColor}
.lp-h2{font-size:clamp(28px,3.8vw,46px);font-weight:700}
.lp-lead{font-size:clamp(16px,1.4vw,18px);color:var(--text2);max-width:620px}
.lp-hl-coral{color:var(--coral)} .lp-hl-teal{color:var(--teal)}

/* botões */
.lp-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;border:0;cursor:pointer;font:600 16px var(--display);border-radius:14px;padding:16px 26px;text-decoration:none;transition:transform .2s var(--ease),box-shadow .2s var(--ease),background .2s}
.lp-btn svg{width:18px;height:18px;transition:transform .2s var(--ease)}
.lp-btn:hover svg{transform:translateX(3px)}
.lp-btn-main{background:var(--teal);color:#fff;box-shadow:0 10px 24px -10px rgba(13,148,136,.7)}
.lp-btn-main:hover{background:#0B8378;transform:translateY(-1px);box-shadow:0 14px 30px -10px rgba(13,148,136,.75)}
.lp-btn-ink{background:var(--ink);color:#fff}
.lp-btn-ink:hover{transform:translateY(-1px)}
.lp-btn-line{background:#fff;color:var(--text);border:1px solid var(--border)}
.lp-btn-line:hover{border-color:rgba(11,20,38,.2)}
.lp-link{background:none;border:0;cursor:pointer;font:600 15px var(--body);color:var(--text2);text-decoration:underline;text-underline-offset:4px;text-decoration-color:rgba(11,20,38,.25)}

/* nav */
.lp-nav{position:fixed;top:0;left:0;right:0;z-index:100;padding-top:env(safe-area-inset-top);transition:background .25s,box-shadow .25s}
.lp-nav.solid{background:rgba(255,255,255,.96);box-shadow:0 1px 0 var(--border),0 8px 24px -18px rgba(11,20,38,.4)}
.lp-nav-in{height:66px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.lp .lp-logo{display:flex;align-items:center;gap:9px;text-decoration:none;color:var(--text);font:700 20px var(--display);letter-spacing:-.02em}
.lp .lp-logo img{width:32px;height:32px}
.lp-links{display:flex;gap:28px;list-style:none;margin:0;padding:0}
.lp-links a{color:var(--text2);text-decoration:none;font-size:15px;font-weight:500}
.lp-links a:hover{color:var(--text)}
.lp-nav-r{display:flex;align-items:center;gap:6px}
.lp-enter{background:none;border:0;color:var(--text);font:600 15px var(--body);cursor:pointer;padding:10px 12px}
.lp-nav .lp-btn{padding:11px 18px;font-size:14px;border-radius:12px}
.lp-burger{display:none;background:none;border:0;padding:8px;cursor:pointer}
.lp-burger span{display:block;width:22px;height:2px;background:var(--text);margin:5px 0;border-radius:2px}
.lp-mmenu{position:fixed;inset:0;z-index:150;background:#fff;padding:calc(18px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom));display:flex;flex-direction:column;clip-path:circle(0 at calc(100% - 40px) 40px);transition:clip-path .55s var(--ease);visibility:hidden}
.lp-mmenu.open{clip-path:circle(150% at calc(100% - 40px) 40px);visibility:visible}
.lp-mmenu a{color:var(--text);font:600 26px var(--display);letter-spacing:-.02em;text-decoration:none;padding:14px 0;border-bottom:1px solid var(--border)}
@media (max-width:900px){.lp-links,.lp-enter{display:none}.lp-burger{display:block}}
@media (max-width:420px){.lp-nav .lp-btn{display:none}}

/* hero */
.lp-hero{position:relative;padding:calc(118px + env(safe-area-inset-top)) 0 72px;background:
  radial-gradient(60% 55% at 85% 20%,rgba(45,212,191,.20),transparent 70%),
  radial-gradient(40% 40% at 0% 100%,rgba(242,96,63,.08),transparent 70%),
  linear-gradient(180deg,#F3FBF9 0%,#fff 100%);overflow:hidden;isolation:isolate}
.lp-hero:before{content:"";position:absolute;inset:0;z-index:-1;background-image:radial-gradient(rgba(11,20,38,.07) 1px,transparent 1px);background-size:22px 22px;mask-image:linear-gradient(180deg,#000,transparent 85%);-webkit-mask-image:linear-gradient(180deg,#000,transparent 85%)}
.lp-hero-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:48px;align-items:center}
.lp-tag{display:inline-flex;align-items:center;gap:8px;padding:6px 14px 6px 6px;border-radius:var(--pill);background:#fff;border:1px solid var(--border);box-shadow:0 4px 14px -8px rgba(11,20,38,.2);font-size:13.5px;color:var(--text2);margin-bottom:22px}
.lp-tag b{background:var(--mint);color:var(--teal-text);font:700 11px var(--display);padding:4px 9px;border-radius:var(--pill);letter-spacing:.03em}
.lp-hero h1{font-size:clamp(38px,5.3vw,66px);font-weight:800}
.lp .lp-hero-sub{font-size:clamp(17px,1.5vw,19px);color:var(--text2);max-width:560px;margin:22px 0 30px}
.lp-hero-sub b{color:var(--text);font-weight:600}
.lp-hero-ctas{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center}
.lp-guar-line{display:flex;align-items:center;gap:10px;margin-top:22px;font-size:14.5px;color:var(--text2)}
.lp-guar-line svg{flex:none;width:22px;height:22px;color:var(--teal)}
.lp-guar-line b{color:var(--text)}

/* celular (proporção real) */
.lp-phone-wrap{position:relative;display:flex;justify-content:center}
.lp-phone{position:relative;width:clamp(250px,25vw,300px);aspect-ratio:9/19;border-radius:44px;background:#0B1222;padding:9px;box-shadow:0 50px 90px -40px rgba(11,20,38,.55),0 0 0 1px rgba(255,255,255,.08) inset;container-type:inline-size}
.lp-phone:before{content:"";position:absolute;top:16px;left:50%;width:30%;height:22px;translate:-50% 0;border-radius:20px;background:#0B1222;z-index:3}
.lp-screen{height:100%;border-radius:36px;overflow:hidden;background:#EAE5DE;display:flex;flex-direction:column}
.lp-sbar{display:flex;justify-content:space-between;padding:4.5cqw 8cqw 1.5cqw;font:600 4.2cqw var(--body);background:#fff}
.lp-shead{display:flex;align-items:center;gap:3cqw;padding:2cqw 5cqw 3.4cqw;background:#fff;border-bottom:1px solid #eee;font:600 4.6cqw var(--display)}
.lp-shead img{width:8cqw;height:8cqw}
.lp-shead small{display:block;font:500 3.4cqw var(--body);color:#10B981}
.lp-msgs{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:2.4cqw;padding:4cqw;overflow:hidden}
.lp-m{max-width:82%;padding:2.6cqw 3.6cqw;border-radius:4.5cqw;font-size:4.1cqw;line-height:1.35;opacity:0;transform:translateY(8px) scale(.98);transition:opacity .4s var(--ease),transform .4s var(--ease);display:none}
.lp-m.show{display:block;opacity:1;transform:none}
.lp-m.u{align-self:flex-end;background:#3A86FF;color:#fff;border-bottom-right-radius:1.5cqw}
.lp-m.a{align-self:flex-start;background:#fff;color:#1F2937;border-bottom-left-radius:1.5cqw;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.lp-m.a b{display:block}
.lp-m.dots{padding:3cqw 4cqw;letter-spacing:1cqw;color:#9CA3AF}
.lp-sinput{display:flex;align-items:center;gap:2.5cqw;padding:3cqw 4cqw 5cqw;background:#fff}
.lp-sinput span{flex:1;background:#F1F3F5;border-radius:6cqw;padding:2.8cqw 4cqw;font-size:3.9cqw;color:#9CA3AF}
.lp-sinput i{width:9cqw;height:9cqw;border-radius:50%;background:#3A86FF;display:block}
.lp-card{position:absolute;z-index:4;background:#fff;border-radius:16px;padding:12px 14px;box-shadow:0 20px 44px -18px rgba(11,20,38,.45),0 0 0 1px var(--border);font-size:12.5px;line-height:1.3;white-space:nowrap}
.lp-card small{display:block;font-size:10.5px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text3);margin-bottom:3px}
.lp-card b{font:700 18px var(--display);letter-spacing:-.02em}
.lp-card .g{color:#059669}
.lp-card.c1{top:13%;left:max(-60px,-14%)}
.lp-card.c2{bottom:16%;right:max(-56px,-14%)}
@media (max-width:960px){
  .lp-hero{padding-top:calc(100px + env(safe-area-inset-top));padding-bottom:56px}
  .lp-hero-grid{grid-template-columns:1fr;gap:44px}
  .lp-card.c1{left:0}.lp-card.c2{right:0}
}

/* faixa de números */
.lp-strip{background:var(--ink);color:#fff}
.lp-strip-in{display:grid;grid-template-columns:repeat(4,1fr)}
.lp-strip-in>div{padding:26px 22px;border-left:1px solid rgba(255,255,255,.08)}
.lp-strip-in>div:first-child{border-left:0}
.lp-strip b{display:block;font:700 24px var(--display);letter-spacing:-.02em;color:var(--tealx)}
.lp-strip span{font-size:14px;color:rgba(255,255,255,.66)}
@media (max-width:760px){.lp-strip-in{grid-template-columns:1fr 1fr}.lp-strip-in>div:nth-child(3){border-left:0}.lp-strip-in>div{border-top:1px solid rgba(255,255,255,.08);padding:20px 14px}.lp-strip b{font-size:20px}}

/* seções */
.lp-sec{position:relative;padding:88px 0}
.lp-sec.cream{background:var(--cream)}
.lp-sec.mesh{background:radial-gradient(50% 60% at 100% 0%,rgba(45,212,191,.12),transparent 70%),radial-gradient(40% 50% at 0% 100%,rgba(242,96,63,.06),transparent 70%),var(--cream)}
.lp-sec.dark{background:radial-gradient(60% 70% at 80% 0%,rgba(45,212,191,.18),transparent 70%),var(--ink);color:#fff}
.lp-sec.dark .lp-lead{color:rgba(255,255,255,.7)} .lp-sec.dark .lp-eyebrow{color:var(--tealx)}
.lp-head{display:flex;flex-direction:column;gap:14px;margin-bottom:44px}
.lp-head.c{align-items:center;text-align:center}
@media (max-width:700px){.lp-sec{padding:64px 0}.lp-head{margin-bottom:32px}}

/* transições ao rolar */
.lp-rv{opacity:0;transform:translateY(24px);filter:blur(6px);transition:opacity .8s var(--ease),transform .8s var(--ease),filter .8s var(--ease)}
.lp-rv.in{opacity:1;transform:none;filter:none}
.lp-rv.d1{transition-delay:.08s}.lp-rv.d2{transition-delay:.16s}.lp-rv.d3{transition-delay:.24s}
.lp-reveal-up{clip-path:inset(12% 6% 0 6% round 28px);transition:clip-path 1s var(--ease)}
.lp-reveal-up.in{clip-path:inset(0 0 0 0 round 0)}

/* dor x alívio */
.lp-vs{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.lp-vs>div{border-radius:24px;padding:30px}
.lp-vs .bad{background:#fff;border:1px solid var(--border)}
.lp-vs .good{background:var(--ink);color:#fff;box-shadow:0 30px 60px -30px rgba(11,20,38,.6)}
.lp-vs h3{font-size:20px;font-weight:700;margin-bottom:18px;display:flex;align-items:center;gap:10px}
.lp-vs ul{list-style:none;margin:0;padding:0;display:grid;gap:13px}
.lp-vs li{display:flex;gap:12px;font-size:15.5px;line-height:1.45}
.lp-vs .bad li{color:var(--text2)}
.lp-vs .bad li:before{content:"✕";flex:none;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:11px;font-weight:800;background:#FDECE8;color:var(--coral)}
.lp-vs .good li:before{content:"✓";flex:none;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:12px;font-weight:800;background:rgba(45,212,191,.16);color:var(--tealx)}
@media (max-width:760px){.lp-vs{grid-template-columns:1fr}.lp-vs>div{padding:24px}}

/* passos */
.lp-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;counter-reset:s}
.lp-step{background:#fff;border:1px solid var(--border);border-radius:24px;padding:26px;display:flex;flex-direction:column;transition:transform .35s var(--ease),box-shadow .35s var(--ease)}
.lp-step:hover{transform:translateY(-3px);box-shadow:0 24px 50px -28px rgba(11,20,38,.35)}
.lp-step-n{font:700 13px var(--display);color:var(--teal-text);letter-spacing:.06em}
.lp-step h3{font-size:21px;font-weight:700;margin:8px 0 8px}
.lp-step>p{font-size:15px;color:var(--text3)}
.lp-mock{margin-top:22px;background:var(--cream);border-radius:16px;padding:14px;display:grid;gap:8px;font-size:13px}
.lp-bub{padding:9px 12px;border-radius:14px;max-width:88%;line-height:1.35}
.lp-bub.u{background:#3A86FF;color:#fff;justify-self:end;border-bottom-right-radius:4px}
.lp-bub.a{background:#fff;color:var(--text);border-bottom-left-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.05)}
.lp-row{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#fff;border-radius:11px;padding:9px 11px}
.lp-row em{font-style:normal;color:var(--text3);font-size:11.5px;display:block}
.lp-row b{font-weight:700;white-space:nowrap}
.lp-total{background:var(--teal);color:#fff;border-radius:12px;padding:11px 12px;display:flex;justify-content:space-between;font-weight:600}
@media (max-width:900px){.lp-steps{grid-template-columns:1fr}}

/* recursos */
.lp-bento{display:grid;grid-template-columns:repeat(6,1fr);gap:16px}
.lp-tile{position:relative;background:#fff;border:1px solid var(--border);border-radius:24px;padding:26px;overflow:hidden;display:flex;flex-direction:column;transition:transform .35s var(--ease),box-shadow .35s var(--ease)}
.lp-tile:hover{transform:translateY(-3px);box-shadow:0 24px 50px -28px rgba(11,20,38,.3)}
.lp-tile>h3{font-size:20px;font-weight:700;margin-bottom:6px}
.lp-tile>p{font-size:14.5px;color:var(--text3)}
.lp-tile .vis{margin-top:auto;padding-top:20px}
.lp-tile.w3{grid-column:span 3}.lp-tile.w2{grid-column:span 2}.lp-tile.w4{grid-column:span 4}
.lp-tile.ink{background:var(--ink);color:#fff;border-color:transparent}.lp-tile.ink>p{color:rgba(255,255,255,.62)}
@media (max-width:900px){.lp-bento{grid-template-columns:1fr 1fr}.lp-tile.w3,.lp-tile.w2,.lp-tile.w4{grid-column:span 2}}
.lp-days{display:flex;gap:4px}
.lp-days span{flex:1;height:30px;border-radius:8px;display:grid;place-items:center;font:600 12px var(--body);background:rgba(255,255,255,.07);color:rgba(255,255,255,.55)}
.lp-days span.best{background:var(--tealx);color:var(--ink)}
.lp-days-cap{display:flex;justify-content:space-between;font-size:12px;margin-top:8px;color:rgba(255,255,255,.6)}
.lp-days-cap b{color:#fff}
.lp-bar{height:8px;border-radius:8px;background:var(--cream2);overflow:hidden;margin-top:6px}
.lp-bar i{display:block;height:100%;border-radius:8px;background:var(--teal);transform-origin:left;transform:scaleX(0);transition:transform 1.2s var(--ease) .2s}
.lp-rv.in .lp-bar i{transform:scaleX(1)}
.lp-lim{display:grid;gap:12px;font-size:13px}
.lp-lim div>div:first-child{display:flex;justify-content:space-between}
.lp-pdf{display:flex;align-items:center;gap:12px}
.lp-pdf .doc{flex:none;width:46px;height:58px;border-radius:8px;background:#fff;border:1px solid var(--border);position:relative;box-shadow:0 8px 18px -8px rgba(0,0,0,.25)}
.lp-pdf .doc:after{content:"PDF";position:absolute;bottom:7px;left:7px;font:700 9px var(--display);color:#fff;background:#E5484D;padding:2px 5px;border-radius:4px}
.lp-pdf .arr{flex:1;height:2px;background:repeating-linear-gradient(90deg,var(--teal) 0 6px,transparent 6px 12px)}
.lp-pdf .rows{display:grid;gap:6px;width:46%}
.lp-pdf .rows span{height:11px;border-radius:5px;background:var(--mint)}
.lp-chips{display:flex;gap:8px;flex-wrap:wrap}
.lp-chips span{font-size:12.5px;font-weight:600;padding:7px 11px;border-radius:10px}
.lp-toggle{display:flex;align-items:center;justify-content:space-between;background:var(--cream);border-radius:12px;padding:10px 12px;font-size:13px;margin-top:8px}
.lp-toggle i{width:34px;height:20px;border-radius:20px;background:var(--teal);position:relative}
.lp-toggle i:after{content:"";position:absolute;right:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff}
.lp-toggle.off i{background:#D5D9E0}.lp-toggle.off i:after{right:auto;left:2px}

/* situações */
.lp-sits{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.lp-sit{position:relative;background:#fff;border:1px solid var(--border);border-radius:24px;padding:22px;display:flex;flex-direction:column;overflow:hidden;transition:transform .35s var(--ease),box-shadow .35s var(--ease)}
.lp-sit:before{content:"";position:absolute;inset:0 0 auto;height:120px;background:radial-gradient(80% 100% at 0% 0%,var(--tint),transparent 70%);opacity:.9;pointer-events:none}
.lp-sit:hover{transform:translateY(-4px);box-shadow:0 26px 50px -28px rgba(11,20,38,.35)}
.lp-sit-ic{position:relative;width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:var(--tint2);color:var(--ink2)}
.lp-sit-ic svg{width:22px;height:22px}
.lp-sit-tag{position:relative;margin-top:16px;font:700 11px var(--display);letter-spacing:.1em;text-transform:uppercase;color:var(--tc)}
.lp-sit h3{position:relative;font-size:19px;font-weight:700;margin:4px 0 14px}
.lp-sit-chat{background:var(--cream);border-radius:16px;padding:12px;display:grid;gap:7px;font-size:12.5px}
.lp-sit-chat .lp-bub{max-width:92%}
.lp-sit-res{margin-top:10px;background:#fff;border:1px solid var(--border);border-radius:14px;padding:12px;font-size:12.5px;display:grid;gap:8px}
.lp-sit-res .r{display:flex;justify-content:space-between;align-items:center;gap:8px}
.lp-sit-res .r span{color:var(--text3)}
.lp-sit-res .r b{font-weight:700}
.lp-sit>p{font-size:14px;color:var(--text2);margin-top:14px}
.lp-mini-bar{height:7px;border-radius:7px;background:var(--cream2);overflow:hidden}
.lp-mini-bar i{display:block;height:100%;border-radius:7px;transform-origin:left;transform:scaleX(0);transition:transform 1.2s var(--ease) .3s}
.lp-rv.in .lp-mini-bar i{transform:scaleX(1)}
.lp-mini-tg{width:30px;height:17px;border-radius:17px;position:relative;background:#D5D9E0;flex:none}
.lp-mini-tg:after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#fff;transition:left .4s var(--ease) .6s}
.lp-mini-tg.on{background:#10B981}.lp-rv.in .lp-mini-tg.on:after{left:15px}
@media (max-width:1060px){.lp-sits{grid-template-columns:repeat(2,1fr)}}
@media (max-width:620px){.lp-sits{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:84%;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -20px;padding:4px 20px 8px;scrollbar-width:none}.lp-sit{scroll-snap-align:center}}

/* comparativo */
.lp-cmp{max-width:880px;margin:0 auto;border-radius:22px;overflow:hidden;border:1px solid var(--border);background:#fff}
.lp-cmp-row{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;align-items:center;border-top:1px solid var(--border)}
.lp-cmp-row:first-child{border-top:0}
.lp-cmp-row>div{padding:15px 16px;font-size:15px}
.lp-cmp-row>div:not(:first-child){text-align:center}
.lp-cmp-row.h>div{font:600 12px var(--display);letter-spacing:.05em;color:var(--text3);text-transform:uppercase}
.lp-cmp-row .ly{background:var(--mint);font-weight:700;color:var(--teal-text)}
.lp-cmp-row.h .ly{background:var(--teal);color:#fff}
.lp-x{color:#C5CBD6;font-weight:700}.lp-ok{color:var(--teal);font-weight:800;font-size:18px}
@media (max-width:620px){.lp-cmp-row{grid-template-columns:1.5fr .8fr .8fr .9fr}.lp-cmp-row>div{padding:12px 8px;font-size:13px}.lp-cmp-row.h>div{font-size:10px}}

/* planos */
.lp-prices{display:grid;grid-template-columns:1fr 1fr;gap:18px;max-width:880px;margin:0 auto}
.lp-plan{position:relative;background:#fff;border:1px solid var(--border);border-radius:26px;padding:32px 28px;display:flex;flex-direction:column}
.lp-plan.best{background:var(--ink);color:#fff;border-color:transparent;box-shadow:0 40px 80px -36px rgba(11,20,38,.7)}
.lp-plan-tag{position:absolute;top:-12px;left:28px;background:var(--tealx);color:var(--ink);font:700 11px var(--display);letter-spacing:.06em;text-transform:uppercase;padding:6px 12px;border-radius:var(--pill)}
.lp-plan-name{font:600 18px var(--display)}
.lp-price{display:flex;align-items:flex-start;gap:4px;margin:16px 0 4px;font-family:var(--display)}
.lp-price small{font-size:17px;font-weight:600;margin-top:10px}
.lp-price b{font-size:58px;font-weight:800;letter-spacing:-.04em;line-height:1}
.lp-price i{font-style:normal;font-size:20px;font-weight:700;margin-top:8px}
.lp-plan-per{font-size:14px;opacity:.65}
.lp-plan-eco{display:inline-block;margin-top:12px;font-size:12.5px;font-weight:700;color:var(--tealx);background:rgba(45,212,191,.14);padding:5px 11px;border-radius:var(--pill)}
.lp-plan ul{list-style:none;padding:0;margin:22px 0 26px;display:grid;gap:11px;font-size:15px}
.lp-plan li{display:flex;gap:10px}
.lp-plan li:before{content:"✓";font-weight:800;color:var(--teal)}
.lp-plan.best li:before{color:var(--tealx)}
.lp-plan .lp-btn{margin-top:auto;width:100%}
.lp-plan.best .lp-btn-main{background:var(--tealx);color:var(--ink)}
.lp-plan-note{font-size:12.5px;opacity:.6;text-align:center;margin-top:6px}
.lp-plan-bill{font-size:13px;font-weight:600;margin-top:10px;opacity:.85}
.lp-plan-guar{font-size:13px;font-weight:700;text-align:center;margin-top:12px;color:var(--teal-text)}
.lp-plan.best .lp-plan-guar{color:var(--tealx)}
@media (max-width:760px){.lp-prices{grid-template-columns:1fr}}

/* garantia */
.lp-guar{display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center;max-width:880px;margin:22px auto 0;padding:28px 30px;border-radius:26px;background:linear-gradient(135deg,var(--mint),#fff 70%);border:1px solid rgba(13,148,136,.25)}
.lp-seal{width:104px;height:104px;border-radius:50%;display:grid;place-items:center;text-align:center;background:var(--teal);color:#fff;font:700 11px/1.15 var(--display);letter-spacing:.08em;text-transform:uppercase;box-shadow:0 0 0 7px #fff,0 0 0 8px rgba(13,148,136,.35),0 18px 30px -12px rgba(13,148,136,.6)}
.lp-seal b{display:block;font-size:40px;letter-spacing:-.04em;line-height:1}
.lp-guar h3{font-size:22px;font-weight:700;margin-bottom:8px}
.lp-guar p{font-size:15.5px;color:var(--text2)}
.lp-guar p+p{margin-top:6px;font-size:14px;color:var(--text3)}
@media (max-width:700px){.lp-guar{grid-template-columns:1fr;justify-items:center;text-align:center;padding:26px 20px}}

/* faq */
.lp-faq{max-width:780px;margin:0 auto}
.lp-faq details{border-bottom:1px solid var(--border)}
.lp-faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:20px;align-items:center;padding:20px 0;font:600 17px var(--display);letter-spacing:-.01em}
.lp-faq summary::-webkit-details-marker{display:none}
.lp-faq summary:after{content:"+";flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--cream2);font-size:19px;transition:transform .3s var(--ease),background .3s}
.lp-faq details[open] summary:after{transform:rotate(45deg);background:var(--teal);color:#fff}
.lp-faq details p{padding:0 46px 20px 0;font-size:15.5px;color:var(--text2)}

/* cta final */
.lp-final{text-align:center}
.lp-final h2{font-size:clamp(30px,4.6vw,54px);font-weight:800;max-width:820px;margin:16px auto 18px}
.lp-final .lp-lead{margin:0 auto 30px}
.lp-final .lp-guar-line{justify-content:center;color:rgba(255,255,255,.7)}
.lp-final .lp-guar-line b{color:#fff}
.lp-final .lp-guar-line svg{color:var(--tealx)}
.lp-final .lp-btn-main{background:var(--tealx);color:var(--ink);font-size:17px;padding:18px 30px}

/* rodapé */
.lp-foot{background:#060C18;color:rgba(255,255,255,.55);padding:52px 0 calc(28px + env(safe-area-inset-bottom));font-size:14px}
.lp-foot .lp-logo{color:#fff!important;margin-bottom:12px}
.lp-foot-grid{display:flex;flex-wrap:wrap;justify-content:space-between;gap:28px}
.lp-foot a{color:rgba(255,255,255,.72);text-decoration:none;display:block;margin:6px 0}
.lp-foot a:hover{color:#fff}
.lp-foot h5{font:600 12px var(--display);letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.4);margin:0 0 8px}
.lp-foot-bottom{margin-top:34px;padding-top:20px;border-top:1px solid rgba(255,255,255,.07);font-size:13px;color:rgba(255,255,255,.35)}

/* CTA fixo no celular */
.lp-sticky{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:90;transform:translateY(150%);transition:transform .45s var(--ease)}
.lp-sticky.show{transform:none}
.lp-sticky .lp-btn{width:100%;box-shadow:0 18px 36px -12px rgba(11,20,38,.5)}
@media (min-width:901px){.lp-sticky{display:none}}

/* topo: eyebrow, preço e links */
.lp-hero .lp-eyebrow{margin-bottom:18px}
.lp-micro{margin-top:14px;font-size:14.5px;color:var(--text2)}
.lp-micro b{color:var(--text)}
.lp-sublinks{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:14px}
.lp-sublinks .lp-link{font-size:14px}
@media (max-width:520px){.lp-hero-ctas .lp-btn-main{width:100%}.lp-btn{padding-left:14px;padding-right:14px}.lp-btn-main svg{display:none}}
@media (max-width:420px){.lp-btn-main{font-size:15px;padding-left:10px;padding-right:10px;letter-spacing:-.01em}}

/* promoção de Ano Novo */
.lp-promo+.lp-micro{margin-top:8px}
.lp-promo{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px 6px;margin:12px 0 0;padding:6px 12px;border-radius:999px;background:#FFF1EC;border:1px solid rgba(242,96,63,.35);color:#9A3412;font-size:14px;font-weight:600}
.lp-promo s{color:#B45309;opacity:.75;font-weight:500}
.lp-promo b{color:#0B1426}
.lp-plan-was{font-size:15px;opacity:.7;margin-bottom:-4px}
.lp-plan-was s{text-decoration-thickness:2px}
.lp-plan-promo{display:inline-block;margin-bottom:8px;padding:3px 10px;border-radius:999px;background:#F2603F;color:#fff;font-size:11.5px;font-weight:700;letter-spacing:.02em}

/* "se você se reconhece aqui" */
.lp-match{display:grid;grid-template-columns:1fr 1fr;gap:18px;max-width:960px;margin:0 auto}
.lp-match article{background:#fff;border:1px solid var(--border);border-radius:24px;padding:28px}
.lp-match h3{font-size:21px;font-weight:700;margin-bottom:10px}
.lp-match p{font-size:15.5px;color:var(--text2)}
.lp-match-cta{display:flex;flex-direction:column;align-items:center;gap:12px;margin-top:30px;text-align:center}
@media (max-width:760px){.lp-match{grid-template-columns:1fr}.lp-match article{padding:22px}}

/* modal: cabe na tela visível (dvh: desconta as barras do Instagram/Safari) e o botão fica sempre à vista */
.lp-modal-card{max-height:92vh;max-height:92dvh;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.lp-modal-submit{position:sticky;bottom:calc(-1 * clamp(24px,6vw,36px));margin:0 calc(-1 * clamp(18px,5vw,32px));padding:12px clamp(18px,5vw,32px) clamp(14px,4vw,24px);background:linear-gradient(180deg,rgba(255,255,255,0),#fff 14px);z-index:2}

/* modal: resumo do plano */
.lp-sum{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;background:var(--mint);border:1px solid rgba(13,148,136,.3);border-radius:14px;padding:12px 14px;margin-bottom:18px;font-size:14px;color:var(--text)}
.lp-sum b{font-weight:700}
.lp-sum button{background:none;border:0;padding:0;cursor:pointer;font:700 13px var(--body);color:var(--teal-text);text-decoration:underline;text-underline-offset:3px}

@media (prefers-reduced-motion:reduce){.lp *{transition:none!important;animation:none!important}.lp-rv{opacity:1;transform:none;filter:none}.lp-reveal-up{clip-path:none}}
`;

const Arrow = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
const Shield = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>;

// Conversa do celular do topo: uma mensagem por passo, em loop.
const CHAT: { c: 'u' | 'a' | 'dots'; t: string; s?: string }[] = [
  { c: 'u', t: 'gastei 42 no mercado' },
  { c: 'dots', t: '•••' },
  { c: 'a', t: '✅ Despesa lançada', s: 'R$ 42,00 · Mercado' },
  { c: 'u', t: 'comprei um tênis de 300 em 3x no nubank' },
  { c: 'dots', t: '•••' },
  { c: 'a', t: '💳 3x de R$ 100,00', s: '1ª parcela na fatura de janeiro' },
  { c: 'u', t: 'como vou fechar o mês?' },
  { c: 'dots', t: '•••' },
  { c: 'a', t: '📊 Vai sobrar + R$ 504', s: 'já contando aluguel, fatura e contas' },
];

function HeroChat() {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    if (ref.current) io.observe(ref.current);
    const t = setInterval(() => { if (visible && document.visibilityState === 'visible') setStep((s) => (s + 1) % (CHAT.length + 3)); }, 1100);
    return () => { clearInterval(t); io.disconnect(); };
  }, []);
  // a "digitação" (•••) some quando a resposta chega
  const shown = CHAT.map((m, i) => (m.c === 'dots' ? step === i : step >= i));
  return (
    <div className="lp-phone" ref={ref} aria-label="Conversa de exemplo no Lyvo">
      <div className="lp-screen">
        <div className="lp-sbar"><span>9:41</span><span>100%</span></div>
        <div className="lp-shead"><img src="/brand/lyvo-icon-128.png" alt="" /><div>Lyvo<small>online</small></div></div>
        <div className="lp-msgs">
          {CHAT.map((m, i) => (
            <div key={i} className={`lp-m ${m.c === 'dots' ? 'a dots' : m.c}${shown[i] ? ' show' : ''}`}>
              {m.c === 'a' ? <><b>{m.t}</b>{m.s}</> : m.t}
            </div>
          ))}
        </div>
        <div className="lp-sinput"><span>Escreva um gasto…</span><i /></div>
      </div>
    </div>
  );
}

const fieldStyle = (bad: boolean): React.CSSProperties => ({
  width: '100%', padding: '12px 14px', background: 'var(--cream)', border: `1px solid ${bad ? '#F87171' : 'var(--border)'}`,
  borderRadius: 12, fontSize: 16, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)', boxShadow: bad ? '0 0 0 3px rgba(248,113,113,.15)' : 'none',
});

const FormField: React.FC<{ label: string; error?: string | null; hint?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({ label, error, hint, style, children }) => (
  <div style={{ minWidth: 0, ...style }}>
    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 5 }}>{label}</label>
    {children}
    {error ? <div role="alert" style={{ fontSize: 12.5, color: '#B91C1C', marginTop: 5, fontWeight: 600 }}>{error}</div>
      : hint ? <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 5 }}>{hint}</div> : null}
  </div>
);

interface LandingPageProps {
  onLogin: (email: string, password: string) => Promise<void> | void;
  onSignUp: (data: any) => Promise<void> | void;
  onResetPassword?: (email: string) => Promise<void>;
  /** Link pessoal de teste (?teste=): abre o login já com o e-mail e cumprimenta pelo nome. */
  invite?: { firstName?: string; email?: string; hours?: number } | null;
  /** Voltou do pagamento (?checkout=retorno) sem estar logado: pede login com o e-mail do cadastro. */
  checkoutReturn?: boolean;
}

const LandingPage: React.FC<LandingPageProps> = ({ onLogin, onSignUp, onResetPassword, invite, checkoutReturn }) => {
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  const [sticky, setSticky] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const heroCtaRef = useRef<HTMLDivElement>(null);

  /* ── Modal ── */
  const [showModal, setShowModal] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formInfo, setFormInfo] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [submitting, setSubmitting] = useState(false);

  const openLoginModal = () => { setIsSignUp(false); setFormError(null); setShowModal(true); setMenu(false); };
  const openSignUpModal = (position?: string) => { setIsSignUp(true); setFormError(null); setErrors({}); setShowModal(true); setMenu(false); trackCadastroOpen(position); };
  /** 1º toque num campo do cadastro: CadastroStart (uma vez por sessão). */
  const started = useRef(false);
  const onStart = () => { if (isSignUp && !started.current) { started.current = true; trackCadastroStart(); } };
  const { cfg: billing } = useBillingConfig();
  const annual = billing.plans.find((p) => p.interval === 'year' && p.active);
  const monthly = billing.plans.find((p) => p.interval === 'month' && p.active);
  const annualPrice = annual?.price ?? 149.9;
  const promo = annualPromo(annualPrice);
  const annualMonth = Math.floor((annualPrice / 12) * 100) / 100;
  const money = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [aInt, aDec] = money(annualMonth).split(',');
  const wasTxt = money(promo.wasMonth);
  const [mInt, mDec] = money(monthly?.price ?? 24.9).split(',');
  const economy = annual && monthly ? Math.round((1 - annual.price / (monthly.price * 12)) * 100) : 34;
  const perDay = money(Math.ceil((annualPrice / 365) * 100) / 100);
  const [chosenPlan, setChosenPlan] = useState<{ id: string; name: string; price: number; interval: string } | null>(null);
  const annualId = annual?.id || 'annual';
  const monthlyId = monthly?.id || 'monthly';
  const pickPlan = (planId: string, source?: string) => {
    setPlanIntent(planId);
    if (source) trackPlanSelect(planId, planId === monthlyId ? (monthly?.price ?? 24.9) : annualPrice, source);
    const p = billing.plans.find((x) => x.id === planId);
    setChosenPlan(p ? { id: p.id, name: p.name, price: p.price, interval: p.interval } : { id: planId, name: planId === monthlyId ? 'Plano Mensal' : 'Plano Anual', price: planId === monthlyId ? (monthly?.price ?? 24.9) : annualPrice, interval: planId === monthlyId ? 'month' : 'year' });
  };
  const buyPlan = (planId: string, position: CtaPosition) => (e?: React.MouseEvent) => {
    e?.preventDefault(); trackCTAClick(position);
    pickPlan(planId, position.startsWith('plans') ? 'plans' : undefined); openSignUpModal(position);
  };
  /** CTAs principais: cadastro direto, com o anual (o plano da campanha) já escolhido. */
  const startSignup = (position: CtaPosition) => buyPlan(annualId, position);
  const isMonthly = chosenPlan?.id === monthlyId;
  // decisão do Thiago (31/12): o anual aparece sempre pelo valor do mês (ou por dia), nunca pelo total do ano
  const annualTxt = `R$ ${aInt},${aDec}/mês no anual`;
  const monthlyTxt = `R$ ${mInt},${mDec}`;
  const heroSub = heroSubFor(currentUtmContent());
  // modal aberto: a página de trás não rola (no celular o dedo rolava a página e não o formulário)
  useEffect(() => {
    if (!showModal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [showModal]);
  // toque no botão do topo estático (antes do JS carregar): abre o cadastro assim que a página fica pronta
  useEffect(() => {
    const w = window as unknown as { __lyvoWantSignup?: boolean };
    if (w.__lyvoWantSignup) { w.__lyvoWantSignup = false; startSignup('hero')(); }
  }, []);
  const closeModal = () => { setShowModal(false); setPassword(''); setFormError(null); setErrors({}); };

  const validators: Record<string, () => string | null> = {
    name: () => validateName(name),
    phone: () => validateBRMobile(phone),
    email: () => validateEmail(email),
    password: () => (isSignUp ? validatePassword(password) : (password ? null : 'Digite sua senha.')),
  };
  const check = (field: string) => setErrors((e) => ({ ...e, [field]: validators[field]?.() ?? null }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const fields = isSignUp ? ['name', 'phone', 'email', 'password'] : ['email', 'password'];
    const next: Record<string, string | null> = {};
    fields.forEach((f) => { next[f] = validators[f](); });
    setErrors(next);
    if (isSignUp) trackSignupAttempt('submit');
    if (fields.some((f) => next[f])) { // nada é apagado: só aponta o campo
      if (isSignUp) trackSignupAttempt('invalid', fields.filter((f) => next[f]).join(','));
      return;
    }
    setSubmitting(true);
    try {
      if (isSignUp) await onSignUp({ name: name.trim(), email: email.trim(), password, phone: normalizeBRMobile(phone), whatsappOptIn });
      else await onLogin(email, password);
      if (isSignUp) trackSignupAttempt('ok');
      closeModal();
    } catch (err: any) {
      if (isSignUp) trackSignupAttempt('error', String(err?.code || err?.name || 'desconhecido'));
      const m = authErrorToField(err);
      if (m.field === 'form') setFormError(m.message); else setErrors((x) => ({ ...x, [m.field]: m.message }));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        setSolid(y > 20);
        const nearEnd = window.innerHeight + y > document.body.scrollHeight - 700;
        // aparece quando o botão do topo sai da tela (no celular o topo inclui o celular de exemplo, bem alto)
        const ctaGone = heroCtaRef.current ? heroCtaRef.current.getBoundingClientRect().bottom < 0 : y > 640;
        setSticky(ctaGone && !nearEnd);
      });
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.lp-rv,.lp-reveal-up').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // rastreio: visita (contador próprio), PageView e ViewContent
  // Clarity: só depois que a página terminou de carregar (não disputa banda com o topo)
  useEffect(() => {
    const rec = () => setTimeout(() => {
      startClarity();
      clarityTag('utm_content', currentUtmContent());
      clarityTag('utm_campaign', new URLSearchParams(location.search).get('utm_campaign') || '');
    }, 1500);
    if (document.readyState === 'complete') rec(); else window.addEventListener('load', rec, { once: true });
    return () => window.removeEventListener('load', rec);
  }, []);

  useEffect(() => {
    countVisit();
    trackPageView();
    const el = document.getElementById('planos');
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { trackViewContent(); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // convite de teste: login aberto, e-mail preenchido, só falta a senha
  useEffect(() => {
    if (!invite) return;
    setIsSignUp(false); setFormError(null); setErrors({});
    if (invite.email) setEmail(invite.email);
    setShowModal(true);
  }, [invite?.email]);

  // voltou do pagamento sem sessão (outro navegador, ex.: link do e-mail ou o navegador do Instagram): login direto
  useEffect(() => {
    if (!checkoutReturn || invite) return;
    setIsSignUp(false); setFormError(null); setErrors({});
    setShowModal(true);
  }, [checkoutReturn]);

  const goTo = (id: string) => (e?: React.MouseEvent) => {
    e?.preventDefault(); setMenu(false);
    const el = document.getElementById(id); if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
  };

  const faq: { q: string; a: React.ReactNode }[] = [
    { q: 'O Lyvo conecta no meu banco ou mexe no meu dinheiro?', a: 'Não. O Lyvo não pede senha de banco, não se conecta à sua conta e não movimenta dinheiro. Você conta o que gastou por texto, áudio ou foto, ou importa o PDF da fatura.' },
    { q: 'Preciso baixar aplicativo?', a: 'Não. O Lyvo funciona no navegador do celular e do computador, em meulyvo.com. Se quiser, dá para colocar um atalho na tela inicial.' },
    { q: `Como funciona a garantia de ${GUARANTEE_DAYS} dias?`, a: <>Em até {GUARANTEE_DAYS} dias da compra, se o Lyvo não servir pra você, peça o reembolso pelo WhatsApp de suporte <b>{SUPPORT_WA_LABEL}</b> ou pelo e-mail <b>{SUPPORT_EMAIL}</b> e devolvemos o valor pago. Vale para o anual e para o mensal.</> },
    { q: 'O anual tem algo a mais que o mensal?', a: 'Não. É o mesmo Lyvo completo nos dois: texto, áudio e foto, projeção do mês, fatura do cartão e agenda. Muda só a forma de pagar: uma vez por ano (sai mais barato) ou todo mês.' },
    { q: 'Como eu cancelo?', a: <>Peça o cancelamento pelo WhatsApp de suporte <b>{SUPPORT_WA_LABEL}</b> ou pelo e-mail <b>{SUPPORT_EMAIL}</b>. Você continua usando até o fim do período já pago, sem multa. Nos primeiros {GUARANTEE_DAYS} dias, nos dois planos, devolvemos o valor pago.</> },
    { q: 'Como o Lyvo sabe em qual fatura entra a compra?', a: 'Ao cadastrar o cartão, você informa o melhor dia de compra e o vencimento. Com isso, cada compra e cada parcela vão para a fatura certa.' },
    { q: 'Posso importar a fatura do banco?', a: 'Pode. Mande o PDF ou o print da fatura ou do extrato. O Lyvo lê, mostra o que encontrou para você revisar e não duplica o que já estava lançado.' },
  ];

  const navLinks = [['como-funciona', 'Como funciona'], ['recursos', 'Recursos'], ['planos', 'Planos'], ['duvidas', 'Dúvidas']];

  return (
    <div className="lp">
      {/* estilo junto com o HTML (antes entrava num efeito, depois da 1ª pintura: a página piscava sem estilo) */}
      <style dangerouslySetInnerHTML={{ __html: LP_CSS }} />
      {/* ── NAV ── */}
      <header className={`lp-nav${solid ? ' solid' : ''}`}>
        <div className="lp-wrap lp-nav-in">
          <a href="#" className="lp-logo" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><img src="/brand/lyvo-icon-128.png" alt="" />Lyvo</a>
          <ul className="lp-links">{navLinks.map(([id, t]) => <li key={id}><a href={`#${id}`} onClick={goTo(id)}>{t}</a></li>)}</ul>
          <div className="lp-nav-r">
            <button className="lp-enter" onClick={openLoginModal}>Entrar</button>
            <button className="lp-btn lp-btn-main" onClick={startSignup('nav')}>Começar agora</button>
            <button className="lp-burger" aria-label="Abrir menu" onClick={() => setMenu(true)}><span /><span /><span /></button>
          </div>
        </div>
      </header>

      <div className={`lp-mmenu${menu ? ' open' : ''}`} aria-hidden={!menu}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <span className="lp-logo"><img src="/brand/lyvo-icon-128.png" alt="" />Lyvo</span>
          <button onClick={() => setMenu(false)} aria-label="Fechar menu" style={{ background: 'var(--cream2)', border: 0, width: 42, height: 42, borderRadius: 21, fontSize: 17, cursor: 'pointer' }}>✕</button>
        </div>
        {navLinks.map(([id, t]) => <a key={id} href={`#${id}`} onClick={goTo(id)}>{t}</a>)}
        <div style={{ marginTop: 'auto', display: 'grid', gap: 10 }}>
          <button className="lp-btn lp-btn-main" onClick={startSignup('menu')}>Começar agora — {annualTxt} <Arrow /></button>
          <button className="lp-btn lp-btn-line" onClick={openLoginModal}>Entrar na minha conta</button>
        </div>
      </div>

      {/* ── HERO ── */}
      <section className="lp-hero" ref={heroRef}>
        <div className="lp-wrap lp-hero-grid">
          {/* sem animação de entrada: é o que aparece primeiro (e já veio pronto no HTML) */}
          <div>
            <span className="lp-eyebrow">Controle de gastos + agenda, por conversa</span>
            <h1>Você não é <span className="lp-hl-coral">ruim com dinheiro.</span> Só nunca viu o mês inteiro <span className="lp-hl-teal">antes dele acabar.</span></h1>
            <p className="lp-hero-sub" style={{ margin: '20px 0 26px' }}>{heroSub}</p>
            <div className="lp-hero-ctas" ref={heroCtaRef}>
              <button className="lp-btn lp-btn-main" onClick={startSignup('hero')}>Começar agora — {annualTxt} <Arrow /></button>
            </div>
            {promo.active && <div className="lp-promo">🎉 Ano Novo: de <s>R$ {wasTxt}</s> por <b>R$ {aInt},{aDec}/mês</b> no anual · {ANNUAL_PROMO.untilLabel}</div>}
            <p className="lp-micro">Menos de <b>R$ {perDay} por dia</b> · <b>{GUARANTEE_DAYS} dias de garantia</b> · Pix ou cartão</p>
            <div className="lp-sublinks">
              <button className="lp-link" onClick={goTo('planos')}>Ver planos mensal e anual</button>
              <button className="lp-link" onClick={goTo('como-funciona')}>Ver como funciona</button>
            </div>
          </div>
          <div className="lp-phone-wrap lp-rv d2">
            <HeroChat />
            <div className="lp-card c1"><small>Fatura Nubank · jan</small><b>R$ 1.240</b></div>
            <div className="lp-card c2"><small>Dezembro fecha com</small><b className="g">+ R$ 504</b></div>
          </div>
        </div>
      </section>

      {/* ── SE VOCÊ SE RECONHECE ── */}
      <section className="lp-sec cream" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="lp-wrap">
          <div className="lp-head c lp-rv"><h2 className="lp-h2">Se você se reconhece aqui, o Lyvo foi feito pra você</h2></div>
          <div className="lp-match">
            <article className="lp-rv"><h3>Chega o dia 20 e o dinheiro some</h3><p>Você não gastou com nada “grande”. Foram dezenas de gastos pequenos que ninguém somou. O Lyvo soma por você, todo dia, e avisa antes do buraco.</p></article>
            <article className="lp-rv d1"><h3>A planilha que você abandonou em fevereiro</h3><p>Planilha exige disciplina todo dia. O Lyvo pede uma mensagem: “paguei 180 de luz”. Ele lança, categoriza e atualiza a projeção na hora.</p></article>
          </div>
          <div className="lp-match-cta lp-rv">
            <button className="lp-btn lp-btn-main" onClick={startSignup('match')}>Começar agora — {annualTxt} <Arrow /></button>
            <p className="lp-micro" style={{ marginTop: 0 }}>Menos de <b>R$ {perDay} por dia</b> · <b>{GUARANTEE_DAYS} dias de garantia</b> · Pix ou cartão</p>
          </div>
        </div>
      </section>

      {/* ── FAIXA ── */}
      <div className="lp-strip">
        <div className="lp-wrap lp-strip-in">
          {[['5 segundos', 'para lançar um gasto'], ['Fatura certa', 'parcelas no mês certo'], ['Fim do mês', 'previsto desde o dia 1'], ['Agenda junto', 'sincronizada com Google']].map(([b, s]) => <div key={b}><b>{b}</b><span>{s}</span></div>)}
        </div>
      </div>

      {/* ── DOR × ALÍVIO ── */}
      <section className="lp-sec mesh">
        <div className="lp-wrap">
          <div className="lp-head c lp-rv">
            <span className="lp-eyebrow">A culpa nunca foi sua</span>
            <h2 className="lp-h2">Se você já desistiu de outro app,<br />faz sentido.</h2>
          </div>
          <div className="lp-vs">
            <div className="bad lp-rv">
              <h3>😮‍💨 Antes</h3>
              <ul>{['Abria o app, via 20 campos para preencher e fechava', 'A fatura do cartão sempre chegava como surpresa', 'Ficava no negativo sem entender para onde foi o dinheiro', 'Largava o app em duas semanas e se sentia culpado', 'Tinha medo de olhar o extrato'].map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div className="good lp-rv d1">
              <h3>😌 Com o Lyvo</h3>
              <ul>{['Manda uma mensagem e pronto, em 5 segundos', 'Vê a próxima fatura se formando antes de fechar', 'Sabe hoje quanto vai sobrar no fim do mês', 'Mantém o hábito porque é só conversar', 'Olha os números com tranquilidade'].map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── COMO FUNCIONA ── */}
      <section className="lp-sec" id="como-funciona">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow">Como funciona</span>
            <h2 className="lp-h2">Três passos. Nenhum formulário.</h2>
          </div>
          <div className="lp-steps">
            <div className="lp-step lp-rv">
              <span className="lp-step-n">01</span><h3>Fale do seu jeito</h3>
              <p>Texto, áudio ou foto do comprovante. Pix, cartão, parcelado ou compromisso na agenda.</p>
              <div className="lp-mock"><div className="lp-bub u">almoço 38 no pix</div><div className="lp-bub u">🎙️ áudio · 0:04</div><div className="lp-bub u">dentista sexta 14h</div></div>
            </div>
            <div className="lp-step lp-rv d1">
              <span className="lp-step-n">02</span><h3>O Lyvo organiza</h3>
              <p>Categoria, forma de pagamento e fatura certa, tudo escolhido sozinho.</p>
              <div className="lp-mock">
                <div className="lp-row"><span>🍽️ Almoço<em>Alimentação · Pix</em></span><b>R$ 38</b></div>
                <div className="lp-row"><span>👟 Tênis 1/3<em>Nubank · fatura jan</em></span><b>R$ 100</b></div>
                <div className="lp-row"><span>📅 Dentista<em>sexta · 14:00</em></span><b>Agenda</b></div>
              </div>
            </div>
            <div className="lp-step lp-rv d2">
              <span className="lp-step-n">03</span><h3>Você enxerga o mês</h3>
              <p>Contas, fatura e assinaturas descontadas: você sabe hoje como o mês termina.</p>
              <div className="lp-mock">
                <div className="lp-row"><span>Salário</span><b style={{ color: '#059669' }}>+ R$ 4.000</b></div>
                <div className="lp-row"><span>Contas, fatura e assinaturas</span><b style={{ color: '#EA580C' }}>− R$ 3.496</b></div>
                <div className="lp-total"><span>Vai sobrar</span><span>+ R$ 504</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── RECURSOS ── */}
      <section className="lp-sec cream" id="recursos">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow">Recursos</span>
            <h2 className="lp-h2">Tudo o que um assessor faria por você.</h2>
          </div>
          <div className="lp-bento">
            <div className="lp-tile w3 ink lp-rv">
              <h3>Cartões e o melhor dia de compra</h3>
              <p>O Lyvo conhece o ciclo de cada cartão. Comprando a partir do melhor dia, você ganha quase 40 dias para pagar.</p>
              <div className="vis"><div className="lp-days">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => <span key={d} className={d === 5 ? 'best' : ''}>{d}</span>)}</div><div className="lp-days-cap"><span>até dia 4: fatura de dez</span><b>dia 5 em diante: jan</b></div></div>
            </div>
            <div className="lp-tile w3 lp-rv d1">
              <h3>Importe a fatura em PDF</h3>
              <p>Mande o PDF ou o print da fatura. O Lyvo lê tudo, você revisa e confirma. Mandou duas vezes? Ele não duplica.</p>
              <div className="vis lp-pdf"><div className="doc" /><div className="arr" /><div className="rows"><span /><span style={{ width: '80%' }} /><span style={{ width: '92%' }} /><span style={{ width: '64%' }} /></div></div>
            </div>
            <div className="lp-tile w2 lp-rv">
              <h3>Contas fixas</h3>
              <p>Um toque marca como paga. Lembrete antes de vencer.</p>
              <div className="vis"><div className="lp-toggle"><span>🏠 Aluguel</span><i /></div><div className="lp-toggle off"><span>💡 Luz · vence dia 15</span><i /></div></div>
            </div>
            <div className="lp-tile w2 lp-rv d1">
              <h3>Limites e metas</h3>
              <p>Aviso aos 80% do limite. Metas com valor mensal.</p>
              <div className="vis lp-lim">
                <div><div><span>🍽️ Alimentação</span><b style={{ color: '#EA580C' }}>85%</b></div><div className="lp-bar"><i style={{ width: '85%', background: '#F59E0B' }} /></div></div>
                <div><div><span>✈️ Viagem</span><b>62%</b></div><div className="lp-bar"><i style={{ width: '62%' }} /></div></div>
              </div>
            </div>
            <div className="lp-tile w2 lp-rv d2">
              <h3>Agenda com Google</h3>
              <p>Compromissos e vencimentos no mesmo lugar.</p>
              <div className="vis lp-chips"><span style={{ background: '#DBEAFE', color: '#1E40AF' }}>09:00 Reunião</span><span style={{ background: '#D1FAE5', color: '#065F46' }}>18:30 Pilates</span><span style={{ background: '#FFEDD5', color: '#9A3412' }}>Vence: Aluguel</span></div>
            </div>
          </div>
        </div>
      </section>

      {/* ── SITUAÇÕES ── */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow">Do jeito que você já fala</span>
            <h2 className="lp-h2">Situações do dia a dia. O Lyvo resolve cada uma.</h2>
          </div>
          <div className="lp-sits">
            {SITUATIONS.map((s, i) => (
              <article className={`lp-sit lp-rv d${i}`} key={s.t} style={{ ['--tint' as any]: s.tint, ['--tint2' as any]: s.tint2, ['--tc' as any]: s.tc }}>
                <div className="lp-sit-ic">{s.icon}</div>
                <div className="lp-sit-tag">{s.tag}</div>
                <h3>{s.t}</h3>
                <div className="lp-sit-chat"><div className="lp-bub u">{s.u}</div><div className="lp-bub a">{s.a}</div></div>
                <div className="lp-sit-res">{s.res}</div>
                <p>{s.r}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── COMPARATIVO ── */}
      <section className="lp-sec cream">
        <div className="lp-wrap">
          <div className="lp-head c lp-rv">
            <span className="lp-eyebrow">Comparativo</span>
            <h2 className="lp-h2">Por que agora vai dar certo.</h2>
          </div>
          <div className="lp-cmp lp-rv">
            <div className="lp-cmp-row h"><div /><div>Planilha</div><div>App comum</div><div className="ly">Lyvo</div></div>
            {[
              ['Tempo para lançar um gasto', '1 a 2 min', '30 a 60 s', '5 s'],
              ['Por mensagem, áudio ou foto', false, false, true],
              ['Parcelas na fatura certa', false, 'às vezes', true],
              ['Previsão de como o mês fecha', 'manual', 'às vezes', true],
              ['Lembrete das contas', false, true, true],
              ['Agenda junto com as finanças', false, false, true],
            ].map(([f, a, b, c]) => (
              <div className="lp-cmp-row" key={f as string}>
                <div>{f}</div>
                {[a, b, c].map((v, k) => <div key={k} className={k === 2 ? 'ly' : ''}>{v === true ? <span className="lp-ok">✓</span> : v === false ? <span className="lp-x">✕</span> : v}</div>)}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PLANOS ── */}
      <section className="lp-sec" id="planos">
        <div className="lp-wrap">
          <div className="lp-head c lp-rv">
            <span className="lp-eyebrow">Planos</span>
            <h2 className="lp-h2">Mesmo Lyvo completo. Você escolhe como pagar.</h2>
            <p className="lp-lead">Os dois planos têm exatamente os mesmos recursos. Os dois têm {GUARANTEE_DAYS} dias de garantia.</p>
          </div>
          <div className="lp-prices">
            <div className="lp-plan best lp-rv">
              <div className="lp-plan-tag">Mais escolhido</div>
              <div className="lp-plan-name">Anual</div>
              {promo.active && <div><span className="lp-plan-promo">{ANNUAL_PROMO.name} · {ANNUAL_PROMO.untilLabel}</span></div>}
              {promo.active && <div className="lp-plan-was">de <s>R$ {wasTxt}</s> por</div>}
              <div className="lp-price"><small>R$</small><b>{aInt}</b><i>,{aDec}</i></div>
              <div className="lp-plan-per">por mês no plano anual</div>
              <div className="lp-plan-bill">Menos de R$ {perDay} por dia</div>
              <div><span className="lp-plan-eco">Economize {economy}% vs. pagar mês a mês</span></div>
              <ul>{PLAN_FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
              <button className="lp-btn lp-btn-main" onClick={buyPlan(annualId, 'plans_annual')}>Começar no anual <Arrow /></button>
              <div className="lp-plan-guar">✓ {GUARANTEE_DAYS} dias de garantia</div>
              <div className="lp-plan-note">Pix ou cartão · mesmo serviço completo nos dois planos</div>
            </div>
            <div className="lp-plan lp-rv d1">
              <div className="lp-plan-name">Mensal</div>
              <div className="lp-price"><small>R$</small><b>{mInt}</b><i>,{mDec}</i></div>
              <div className="lp-plan-per">por mês</div>
              <div className="lp-plan-bill">Cobrado todo mês. Cancele quando quiser.</div>
              <ul>{PLAN_FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
              <button className="lp-btn lp-btn-ink" onClick={buyPlan(monthlyId, 'plans_monthly')}>Começar no mensal <Arrow /></button>
              <div className="lp-plan-guar">✓ {GUARANTEE_DAYS} dias de garantia</div>
              <div className="lp-plan-note">Pix ou cartão · mesmo serviço completo nos dois planos</div>
            </div>
          </div>
          <div className="lp-guar lp-rv">
            <div className="lp-seal"><div><b>{GUARANTEE_DAYS}</b>dias de<br />garantia</div></div>
            <div>
              <h3>{GUARANTEE_DAYS} dias de garantia, nos dois planos</h3>
              <p>Em até {GUARANTEE_DAYS} dias, se o Lyvo não servir pra você, peça reembolso pelo WhatsApp de suporte e devolvemos o valor pago.</p>
              <p>Suporte: <a href={supportWaLink('Olá! Quero falar sobre a garantia do Lyvo.')} target="_blank" rel="noopener noreferrer"><b>WhatsApp {SUPPORT_WA_LABEL}</b></a> ou <b>{SUPPORT_EMAIL}</b>. Sem formulário, sem justificativa.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── DÚVIDAS ── */}
      <section className="lp-sec cream" id="duvidas">
        <div className="lp-wrap">
          <div className="lp-head c lp-rv">
            <span className="lp-eyebrow">Dúvidas</span>
            <h2 className="lp-h2">Perguntas frequentes</h2>
          </div>
          <div className="lp-faq lp-rv">{faq.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
        </div>
      </section>

      {/* ── CTA FINAL ── */}
      <section className="lp-sec dark lp-final">
        <div className="lp-wrap">
          <span className="lp-eyebrow lp-rv">Comece hoje</span>
          <h2 className="lp-rv d1">Daqui a 30 dias, você vai saber exatamente para onde foi o seu dinheiro.</h2>
          <p className="lp-lead lp-rv d2">Crie sua conta em menos de 1 minuto e faça seu primeiro lançamento hoje.</p>
          <button className="lp-btn lp-btn-main lp-rv d3" onClick={startSignup('final')}>Começar agora — {annualTxt} <Arrow /></button>
          <div className="lp-guar-line lp-rv d3"><Shield /><span><b>{GUARANTEE_DAYS} dias de garantia.</b> Menos de R$ {perDay} por dia · Pix ou cartão.</span></div>
        </div>
      </section>

      {/* ── RODAPÉ ── */}
      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-grid">
            <div style={{ maxWidth: 320 }}>
              <span className="lp-logo"><img src="/brand/lyvo-icon-128.png" alt="" />Lyvo</span>
              <p>Seu assessor financeiro e agenda num chat. Feito no Brasil.</p>
            </div>
            <div><h5>Produto</h5>{navLinks.map(([id, t]) => <a key={id} href={`#${id}`} onClick={goTo(id)}>{t}</a>)}</div>
            <div><h5>Legal</h5><a href="/privacidade">Privacidade</a><a href="/termos">Termos de uso</a></div>
            <div><h5>Suporte</h5><a href={supportWaLink()} target="_blank" rel="noopener noreferrer">WhatsApp {SUPPORT_WA_LABEL}</a><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a><a href="https://www.instagram.com/meulyvo" target="_blank" rel="noopener noreferrer">Instagram @meulyvo</a></div>
          </div>
          <div className="lp-foot-bottom">© {new Date().getFullYear()} Lyvo · CNPJ 36.989.165/0001-85</div>
        </div>
      </footer>

      <div className={`lp-sticky${sticky ? ' show' : ''}`}>
        <button className="lp-btn lp-btn-main" onClick={startSignup('sticky')}>Começar — {annualTxt}</button>
      </div>

      {/* ── MODAL LOGIN / CADASTRO ── */}
      {showModal && (
        // toque fora NÃO fecha (no Instagram o toque perto da borda fechava o cadastro sem querer); fecha só no ✕
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(11,20,38,.7)', backdropFilter: 'blur(4px)', padding: '16px' }}>
          <div className="lp-modal-card" style={{ background: '#fff', width: '100%', maxWidth: 560, borderRadius: 28, padding: 'clamp(24px, 6vw, 36px) clamp(18px, 5vw, 32px)', boxShadow: '0 32px 80px rgba(0,0,0,.3)', position: 'relative', overflowY: 'auto' }}>

            {/* Close */}
            <button onClick={closeModal} aria-label="Fechar" style={{ position: 'absolute', top: 20, right: 20, background: 'var(--cream2)', border: 'none', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text2)' }}>✕</button>

            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              {!isSignUp && <img src="/brand/lyvo-icon-128.png" alt="Lyvo" width={52} height={52} style={{ display: 'block', margin: '0 auto 12px', width: 52, height: 52, objectFit: 'contain' }} />}
              <div style={{ fontFamily: 'var(--display)', fontSize: 22, fontWeight: 900, padding: '0 34px', textWrap: 'balance' as any, color: 'var(--ink)', letterSpacing: '-0.03em', marginBottom: 4 }}>
                {isSignUp ? `Crie sua conta e assine o plano ${isMonthly ? 'mensal' : 'anual'}` : invite ? `Olá, ${invite.firstName || 'tudo bem'}! 👋` : checkoutReturn ? 'Pagamento feito? Entre no Lyvo' : 'Acesse sua conta'}
              </div>
              <div style={{ fontSize: 14, color: 'var(--text3)' }}>
                {isSignUp ? 'Leva menos de 1 minuto' : invite ? `Seus ${Math.round((invite.hours || 48) / 24)} dias de teste estão liberados. Entre com sua senha para começar.` : checkoutReturn ? 'Use o e-mail e a senha do seu cadastro no Lyvo. Assim que o pagamento confirmar, seu acesso abre.' : 'Bem-vindo de volta ao Lyvo'}
              </div>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              {isSignUp && (
                <div className="lp-sum" aria-live="polite">
                  {isMonthly
                    ? <span><b>Mensal: {monthlyTxt}/mês</b> · {GUARANTEE_DAYS} dias de garantia</span>
                    : <span><b>Anual: {promo.active && <s style={{ fontWeight: 500, opacity: .6 }}>R$ {wasTxt}</s>} R$ {aInt},{aDec}/mês</b>{promo.active ? ` · ${ANNUAL_PROMO.name.toLowerCase()} ${ANNUAL_PROMO.untilLabel}` : ''} · {GUARANTEE_DAYS} dias de garantia</span>}
                  {/* troca de plano não mexe nos campos digitados (estado separado) */}
                  <button type="button" onClick={() => pickPlan(isMonthly ? annualId : monthlyId, 'modal')}>
                    {isMonthly ? `Trocar para anual (R$ ${aInt},${aDec}/mês)` : `Trocar para mensal (${monthlyTxt}/mês)`}
                  </button>
                </div>
              )}

              <div style={{ display: 'grid', gap: 12 }}>
                {isSignUp && (
                  <FormField label="Nome" error={errors.name}>
                    <input type="text" autoComplete="name" autoCapitalize="words" enterKeyHint="next" onFocus={onStart} value={name} onChange={e => { setName(e.target.value); setErrors((x) => ({ ...x, name: null })); }} onBlur={() => name && check('name')} placeholder="Como quer ser chamado?" aria-invalid={!!errors.name} style={fieldStyle(!!errors.name)} />
                  </FormField>
                )}
                {isSignUp && (
                  <FormField label="WhatsApp" error={errors.phone}>
                    <input type="tel" inputMode="numeric" autoComplete="tel-national" enterKeyHint="next" onFocus={onStart} value={phone} onChange={e => { setPhone(maskBRMobile(e.target.value)); setErrors((x) => ({ ...x, phone: null })); }} onBlur={() => phone && check('phone')} placeholder="(31) 99123-4567" aria-invalid={!!errors.phone} style={fieldStyle(!!errors.phone)} />
                  </FormField>
                )}
                <FormField label="E-mail" error={errors.email}>
                  <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" onFocus={onStart} value={email} onChange={e => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: null })); }} onBlur={() => email && check('email')} placeholder="seu@email.com" aria-invalid={!!errors.email} style={fieldStyle(!!errors.email)} />
                </FormField>
                <FormField label="Senha" error={errors.password} hint={isSignUp && !errors.password ? `Mínimo de ${PASSWORD_MIN} caracteres` : undefined}>
                  <input type="password" autoComplete={isSignUp ? 'new-password' : 'current-password'} enterKeyHint={isSignUp ? 'go' : 'done'} onFocus={onStart} value={password} onChange={e => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: null })); }} onBlur={() => isSignUp && password && check('password')} placeholder="••••••••" aria-invalid={!!errors.password} style={fieldStyle(!!errors.password)} />
                </FormField>
              </div>

              {isSignUp && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '14px 0 16px', fontSize: 13, color: 'var(--text2)', lineHeight: 1.45, cursor: 'pointer' }}>
                  <input type="checkbox" checked={whatsappOptIn} onChange={e => setWhatsappOptIn(e.target.checked)} style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--teal)' }} />
                  <span>Quero receber dicas, avisos da minha conta e novidades do Lyvo pelo WhatsApp. Posso cancelar quando quiser.</span>
                </label>
              )}

              {!isSignUp && (
                <div style={{ textAlign: 'right', margin: '10px 0 18px' }}>
                  <a href="#" onClick={async (e) => {
                      e.preventDefault();
                      setFormError(null); setFormInfo(null);
                      if (validateEmail(email)) { setErrors((x) => ({ ...x, email: 'Digite seu e-mail acima para receber o link de redefinição.' })); return; }
                      try { await onResetPassword?.(email); setFormInfo('Se existir uma conta com esse e-mail, enviamos um link para redefinir a senha.'); }
                      catch { setFormInfo('Se existir uma conta com esse e-mail, enviamos um link para redefinir a senha.'); }
                    }}
                    style={{ fontSize: 13, fontWeight: 600, color: 'var(--teal-text)', textDecoration: 'none' }}>Esqueci minha senha</a>
                </div>
              )}

              {formInfo && (
                <div style={{ background: '#ECFDF5', border: '1px solid #6EE7B7', borderRadius: 10, padding: '10px 14px', fontSize: 14, color: '#047857', marginBottom: 16 }}>{formInfo}</div>
              )}
              {formError && (
                <div role="alert" style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 10, padding: '10px 14px', fontSize: 14, color: '#B91C1C', marginBottom: 16 }}>{formError}</div>
              )}

              <div className="lp-modal-submit">
              <button type="submit" disabled={submitting}
                style={{ width: '100%', padding: '15px', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: 'var(--pill)', fontFamily: 'var(--display)', fontSize: 16, fontWeight: 800, cursor: 'pointer', opacity: submitting ? 0.6 : 1, transition: 'background .15s' }}>
                {submitting ? 'Aguarde…' : isSignUp ? 'Continuar para o pagamento' : invite ? 'Entrar e ativar meu teste' : checkoutReturn ? 'Entrar e acessar o Lyvo' : 'Entrar na minha conta'}
              </button>
              {isSignUp && <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text3)', margin: '8px 0 0' }}>Na próxima tela: Pix ou cartão, com seus dados já preenchidos.</p>}
              </div>
            </form>

            {/* Toggle login/signup */}
            <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border)', textAlign: 'center', fontSize: 14, color: 'var(--text3)' }}>
              {isSignUp ? 'Já tem conta?' : 'Ainda não tem conta?'}{' '}
              <button onClick={() => { if (!isSignUp && !chosenPlan) pickPlan(annualId); setIsSignUp(!isSignUp); setFormError(null); setErrors({}); }}
                style={{ background: 'none', border: 'none', fontFamily: 'var(--display)', fontWeight: 700, color: 'var(--teal-text)', cursor: 'pointer', fontSize: 14 }}>
                {isSignUp ? 'Entrar' : 'Criar conta'}
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default LandingPage;

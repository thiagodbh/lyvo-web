import React, { useState, useEffect, useRef } from 'react';
import { setPlanIntent, useBillingConfig } from './Checkout';
import { SceneChat, SceneCards, SceneForecast, SceneBills, SceneGoals, SceneAgenda, SceneLimits } from './AppTour';

// Fotos do Unsplash (licença livre).
const photo = (id: string, w = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;
const PH = {
  sofa: '1758272422081-20d29fb67365',
  bh: '1700569861349-266929be3d4c',
  homem: '1758598497476-c4a474397d9e',
  casal: '1758523417089-62796c788411',
  cafe: '1743184437508-f1b3b793922b',
};

const LP_CSS = `
@import url("https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700;800&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap");
.lp{
  --ink:#07101F; --ink2:#0B1426; --ink3:#132038;
  --teal:#00D9B8; --teal2:#0D9488; --teal-text:#0B7F72; --mint:#E6FAF6;
  --coral:#FF6247; --cream:#FAF8F3; --cream2:#F2EFE7; --white:#fff;
  --text:#0B1426; --text2:#3A4660; --text3:#6B7690; --border:rgba(11,20,38,.09);
  --display:'Sora',system-ui,sans-serif; --body:'DM Sans',-apple-system,system-ui,sans-serif;
  --pill:999px; --r:22px; --ease:cubic-bezier(.22,1,.36,1);
  font-family:var(--body);color:var(--text);background:var(--white);overflow-x:clip;-webkit-font-smoothing:antialiased;line-height:1.55;
}
.lp *{box-sizing:border-box}
.lp a{color:inherit}
.lp h1,.lp h2,.lp h3{font-family:var(--display);letter-spacing:-.035em;line-height:1.04;margin:0;text-wrap:balance}
.lp p{margin:0}
.lp-wrap{max-width:1180px;margin:0 auto;padding:0 max(20px,env(safe-area-inset-left))}
.lp-eyebrow{display:inline-flex;align-items:center;gap:8px;font-family:var(--display);font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--teal-text)}
.lp-eyebrow.on-dark{color:var(--teal)}
.lp-eyebrow i{width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 4px color-mix(in srgb,currentColor 20%,transparent)}
.lp-h2{font-size:clamp(32px,4.6vw,58px);font-weight:800}
.lp-lead{font-size:clamp(16px,1.6vw,19px);color:var(--text2);max-width:620px}

/* botões */
.lp-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;border:0;cursor:pointer;font-family:var(--display);font-weight:700;font-size:16px;border-radius:var(--pill);padding:17px 28px;text-decoration:none;transition:transform .25s var(--ease),box-shadow .25s var(--ease),background .2s}
.lp-btn svg{width:18px;height:18px;transition:transform .25s var(--ease)}
.lp-btn:hover svg{transform:translateX(3px)}
.lp-btn-main{background:var(--teal);color:var(--ink);box-shadow:0 10px 30px -8px rgba(0,217,184,.55),inset 0 -2px 0 rgba(0,0,0,.12)}
.lp-btn-main:hover{transform:translateY(-2px);box-shadow:0 16px 40px -10px rgba(0,217,184,.7),inset 0 -2px 0 rgba(0,0,0,.12)}
.lp-btn-ghost{background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(255,255,255,.16)}
.lp-btn-ghost:hover{background:rgba(255,255,255,.12)}
.lp-btn-dark{background:var(--ink2);color:#fff}
.lp-btn-dark:hover{transform:translateY(-2px)}

/* nav */
.lp-nav{position:fixed;top:0;left:0;right:0;z-index:100;padding-top:env(safe-area-inset-top);transition:background .3s,box-shadow .3s,backdrop-filter .3s}
.lp-nav.solid{background:rgba(7,16,31,.78);backdrop-filter:saturate(1.4) blur(16px);-webkit-backdrop-filter:saturate(1.4) blur(16px);box-shadow:0 1px 0 rgba(255,255,255,.06)}
.lp-nav-in{height:68px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.lp .lp-logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:#fff;font-family:var(--display);font-weight:800;font-size:20px;letter-spacing:-.02em}
.lp-logo img{width:34px;height:34px;border-radius:10px}
.lp-links{display:flex;gap:30px;list-style:none;margin:0;padding:0}
.lp-links a{color:rgba(255,255,255,.7);text-decoration:none;font-size:15px;font-weight:500;transition:color .2s}
.lp-links a:hover{color:#fff}
.lp-nav-r{display:flex;align-items:center;gap:10px}
.lp-enter{background:none;border:0;color:rgba(255,255,255,.85);font:600 15px var(--body);cursor:pointer;padding:10px 12px}
.lp-nav .lp-btn{padding:11px 20px;font-size:14px}
.lp-burger{display:none;background:none;border:0;padding:8px;cursor:pointer}
.lp-burger span{display:block;width:22px;height:2px;background:#fff;margin:5px 0;border-radius:2px}
.lp-mmenu{position:fixed;inset:0;z-index:150;background:var(--ink);padding:calc(24px + env(safe-area-inset-top)) 24px 32px;display:flex;flex-direction:column;transform:translateY(-100%);transition:transform .45s var(--ease)}
.lp-mmenu.open{transform:none}
.lp-mmenu a{color:#fff;font:700 30px var(--display);letter-spacing:-.03em;text-decoration:none;padding:12px 0;border-bottom:1px solid rgba(255,255,255,.08)}
@media (max-width:900px){.lp-links,.lp-enter{display:none}.lp-burger{display:block}.lp-nav .lp-btn{display:none}}

/* hero */
.lp-hero{position:relative;background:var(--ink);color:#fff;overflow:hidden;padding:calc(130px + env(safe-area-inset-top)) 0 90px;isolation:isolate}
.lp-hero:before{content:"";position:absolute;inset:-20% -10% auto;height:120%;z-index:-1;background:
  radial-gradient(40% 40% at 72% 38%,rgba(0,217,184,.28),transparent 70%),
  radial-gradient(30% 30% at 20% 10%,rgba(58,134,255,.18),transparent 70%),
  radial-gradient(35% 30% at 90% 90%,rgba(255,98,71,.14),transparent 70%)}
.lp-hero:after{content:"";position:absolute;inset:0;z-index:-1;opacity:.5;background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);background-size:56px 56px;mask-image:radial-gradient(70% 60% at 60% 40%,#000,transparent)}
.lp-hero-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:40px;align-items:center}
.lp-hero h1{font-size:clamp(40px,5.6vw,74px);font-weight:800}
.lp-hero h1 em{font-style:normal;background:linear-gradient(100deg,#00D9B8 10%,#7CF5E2 50%,#00D9B8 90%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:lpShine 6s linear infinite}
@keyframes lpShine{to{background-position:-200% 0}}
.lp .lp-hero-sub{font-size:clamp(17px,1.7vw,20px);color:rgba(255,255,255,.72);max-width:560px;margin:26px 0 34px}
.lp-hero-sub b{color:#fff;font-weight:600}
.lp-hero-ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.lp-trust{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:26px;font-size:14px;color:rgba(255,255,255,.6)}
.lp-trust span{display:inline-flex;align-items:center;gap:7px}
.lp-trust span:before{content:"";width:16px;height:16px;border-radius:50%;background:rgba(0,217,184,.16) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8.2l2.3 2.3 4.7-5' fill='none' stroke='%2300D9B8' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E") center/16px no-repeat}
.lp-pill{display:inline-flex;align-items:center;gap:10px;padding:7px 14px 7px 8px;border-radius:var(--pill);background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:13.5px;color:rgba(255,255,255,.85);margin-bottom:26px}
.lp-pill b{background:var(--teal);color:var(--ink);font:800 11px var(--display);padding:4px 9px;border-radius:var(--pill);letter-spacing:.04em}

/* palco 3D do celular */
.lp-stage{position:relative;height:600px;perspective:1400px;display:flex;align-items:center;justify-content:center}
.lp-stage-tilt{position:relative;transform-style:preserve-3d;transform:rotateY(calc(-16deg + var(--mx,0) * 10deg)) rotateX(calc(7deg - var(--my,0) * 8deg));transition:transform .8s var(--ease)}
.lp-device{width:290px;height:580px;transform:translateZ(40px)}
.lp-device-glow{position:absolute;inset:8% 4%;border-radius:50px;background:radial-gradient(closest-side,rgba(0,217,184,.55),transparent);filter:blur(40px);transform:translateZ(-80px)}
.lp-float{position:absolute;z-index:3;background:rgba(255,255,255,.94);color:var(--ink2);border-radius:18px;padding:12px 14px;box-shadow:0 24px 50px -18px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.6) inset;font-size:12.5px;line-height:1.35;backdrop-filter:blur(10px);animation:lpBob 6s ease-in-out infinite}
.lp-float small{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text3)}
.lp-float b{font:800 17px var(--display);letter-spacing:-.02em}
.lp-float .g{color:#059669}.lp-float .o{color:#EA580C}
.lp-f1{top:70px;left:-40px;transform:translateZ(110px);animation-delay:-1s}
.lp-f2{bottom:110px;right:-58px;transform:translateZ(140px);animation-delay:-3s}
.lp-f3{bottom:30px;left:-26px;transform:translateZ(90px);animation-delay:-4.5s}
@keyframes lpBob{0%,100%{translate:0 0}50%{translate:0 -10px}}
@media (max-width:960px){
  .lp-hero{padding-top:calc(110px + env(safe-area-inset-top));padding-bottom:40px}
  .lp-hero-grid{grid-template-columns:1fr;gap:10px}
  .lp-stage{height:560px;margin-top:10px}
  .lp-f1{left:-6px}.lp-f2{right:-8px}.lp-f3{left:4px}
}
@media (max-width:420px){.lp-device{width:262px;height:530px}.lp-stage{height:520px}.lp-float{font-size:11.5px;padding:10px 12px}.lp-float b{font-size:15px}}

/* marquee */
.lp-marq{background:var(--ink);padding:10px 0 70px;overflow:hidden}
.lp-marq-in{mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)}
.lp-marq-row{display:flex;gap:12px;width:max-content;animation:lpMarq 60s linear infinite;margin-bottom:12px}
.lp-marq-row.rev{animation-direction:reverse;animation-duration:70s}
.lp-chip{white-space:nowrap;padding:11px 18px;border-radius:18px;font-size:14.5px}
.lp-chip.u{background:#3A86FF;color:#fff;border-bottom-right-radius:6px}
.lp-chip.a{background:rgba(255,255,255,.07);color:rgba(255,255,255,.86);border:1px solid rgba(255,255,255,.08);border-bottom-left-radius:6px}
@keyframes lpMarq{to{transform:translateX(-50%)}}

/* seção genérica */
.lp-sec{padding:120px 0}
.lp-sec.cream{background:var(--cream)}
.lp-sec.dark{background:var(--ink);color:#fff}
.lp-sec.dark .lp-lead{color:rgba(255,255,255,.66)}
.lp-head{text-align:center;display:flex;flex-direction:column;align-items:center;gap:18px;margin-bottom:64px}
@media (max-width:700px){.lp-sec{padding:84px 0}.lp-head{margin-bottom:44px}}

/* revelação ao rolar */
.lp-rv{opacity:0;transform:translateY(28px);transition:opacity .9s var(--ease),transform .9s var(--ease)}
.lp-rv.in{opacity:1;transform:none}
.lp-rv.d1{transition-delay:.08s}.lp-rv.d2{transition-delay:.16s}.lp-rv.d3{transition-delay:.24s}

/* história com celular fixo */
.lp-story{display:grid;grid-template-columns:1fr 1fr;gap:60px;position:relative}
.lp-story-sticky{position:sticky;top:0;height:100vh;display:flex;align-items:center;justify-content:center}
.lp-story-phone{width:290px;height:580px;position:relative}
.lp-story-phone:before{content:"";position:absolute;inset:-60px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,217,184,.22),transparent);z-index:-1}
.lp-story-dots{position:absolute;right:-40px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px}
.lp-story-dots i{width:6px;height:6px;border-radius:9px;background:rgba(11,20,38,.15);transition:all .4s var(--ease)}
.lp-story-dots i.on{height:26px;background:var(--teal2)}
.lp-ch{min-height:100vh;display:flex;flex-direction:column;justify-content:center;padding:40px 0;opacity:.25;transition:opacity .6s var(--ease)}
.lp-ch.on{opacity:1}
.lp-ch-num{font:800 13px var(--display);color:var(--teal-text);letter-spacing:.12em;margin-bottom:16px}
.lp-ch>h3{font-size:clamp(30px,3.6vw,46px);font-weight:800;margin-bottom:18px}
.lp-ch>p{font-size:18px;color:var(--text2);max-width:480px}
.lp-ch>ul{list-style:none;padding:0;margin:26px 0 0;display:grid;gap:12px}
.lp-ch>ul>li{display:flex;gap:12px;align-items:flex-start;font-size:16px;color:var(--text)}
.lp-ch>ul>li:before{content:"";flex:none;margin-top:3px;width:20px;height:20px;border-radius:7px;background:var(--mint) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8.2l2.3 2.3 4.7-5' fill='none' stroke='%230D9488' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E") center/16px no-repeat}
.lp-ch-phone{display:none}
.lp-scene-in{height:100%;animation:lpSceneIn .7s var(--ease) both}
@keyframes lpSceneIn{from{opacity:0;transform:translateY(16px) scale(.97)}to{opacity:1;transform:none}}
@media (max-width:960px){
  .lp-story{grid-template-columns:1fr;gap:0}
  .lp-story-sticky{display:none}
  .lp-ch{min-height:0;opacity:1;padding:0 0 84px}
  .lp-ch-phone{display:block;width:262px;height:520px;margin:34px auto 0}
}

/* seção humana */
.lp-human{display:grid;grid-template-columns:1.1fr .9fr;gap:70px;align-items:center}
.lp-photo{position:relative;border-radius:32px;overflow:visible}
.lp-photo img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:32px;box-shadow:0 40px 80px -30px rgba(11,20,38,.45)}
.lp-photo .lp-float{animation-duration:7s}
.lp-photo .n1{top:9%;right:-28px}
.lp-photo .n2{top:44%;left:-34px;animation-delay:-2s}
.lp-photo .n3{bottom:8%;right:-18px;animation-delay:-4s}
.lp-human h2{margin:18px 0 22px}
.lp-quote{margin-top:34px;padding:22px 24px;border-radius:20px;background:#fff;border:1px solid var(--border);font-size:16px;color:var(--text2)}
.lp-quote b{color:var(--text)}
@media (max-width:960px){.lp-human{grid-template-columns:1fr;gap:40px}.lp-photo{max-width:460px;margin:0 auto}.lp-photo .n1{right:-6px}.lp-photo .n2{left:-6px}.lp-photo .n3{right:-4px}}

/* situações */
.lp-sits{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.lp-sit{position:relative;border-radius:26px;overflow:hidden;min-height:480px;display:flex;flex-direction:column;justify-content:flex-end;color:#fff;isolation:isolate;transition:transform .5s var(--ease)}
.lp-sit:hover{transform:translateY(-6px)}
.lp-sit img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2;transition:transform 1.2s var(--ease)}
.lp-sit:hover img{transform:scale(1.06)}
.lp-sit:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(7,16,31,.05) 20%,rgba(7,16,31,.9) 72%)}
.lp-sit-body{padding:22px}
.lp-sit-tag{font:700 11px var(--display);letter-spacing:.12em;text-transform:uppercase;color:var(--teal)}
.lp-sit h3{font-size:22px;margin:8px 0 14px;font-weight:700;letter-spacing:-.02em}
.lp-bub{font-size:13px;padding:9px 12px;border-radius:14px;margin-top:6px;max-width:94%}
.lp-bub.u{background:#3A86FF;margin-left:auto;border-bottom-right-radius:4px}
.lp-bub.a{background:rgba(255,255,255,.95);color:var(--ink2);border-bottom-left-radius:4px;font-weight:500}
.lp-sit-body>p{font-size:13.5px;color:rgba(255,255,255,.78);margin-top:14px}
@media (max-width:1060px){.lp-sits{grid-template-columns:repeat(2,1fr)}}
@media (max-width:620px){.lp-sits{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:84%;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:10px;margin:0 -20px;padding-left:20px;padding-right:20px;scrollbar-width:none}.lp-sit{scroll-snap-align:center;min-height:460px}}

/* bento */
.lp-bento{display:grid;grid-template-columns:repeat(6,1fr);gap:18px}
.lp-tile{position:relative;background:#fff;border:1px solid var(--border);border-radius:26px;padding:28px;overflow:hidden;min-height:250px;display:flex;flex-direction:column;transition:transform .5s var(--ease),box-shadow .5s var(--ease)}
.lp-tile:hover{transform:translateY(-4px);box-shadow:0 30px 60px -30px rgba(11,20,38,.25)}
.lp-tile>h3{font-size:22px;font-weight:700;letter-spacing:-.02em;margin-bottom:8px}
.lp-tile>p{font-size:15px;color:var(--text3)}
.lp-tile .vis{margin-top:auto;padding-top:22px}
.lp-tile.w3{grid-column:span 3}.lp-tile.w2{grid-column:span 2}.lp-tile.w4{grid-column:span 4}
.lp-tile.ink{background:var(--ink2);color:#fff;border-color:transparent}.lp-tile.ink p{color:rgba(255,255,255,.6)}
.lp-tile.teal{background:linear-gradient(140deg,#0D9488,#00B89C);color:#fff;border-color:transparent}.lp-tile.teal p{color:rgba(255,255,255,.8)}
@media (max-width:900px){.lp-bento{grid-template-columns:1fr 1fr}.lp-tile.w3,.lp-tile.w2,.lp-tile.w4{grid-column:span 2}}
.lp-pdf{display:flex;align-items:center;gap:12px}
.lp-pdf .doc{width:52px;height:64px;border-radius:8px;background:#fff;border:1px solid var(--border);position:relative;box-shadow:0 8px 20px -8px rgba(0,0,0,.2)}
.lp-pdf .doc:after{content:"PDF";position:absolute;bottom:8px;left:8px;font:800 10px var(--display);color:#fff;background:#E5484D;padding:2px 5px;border-radius:4px}
.lp-pdf .arrow{flex:1;height:2px;background:repeating-linear-gradient(90deg,var(--teal2) 0 6px,transparent 6px 12px);animation:lpDash 1s linear infinite;background-size:12px 2px}
@keyframes lpDash{to{background-position:12px 0}}
.lp-pdf .rows{display:grid;gap:5px;width:46%}
.lp-pdf .rows span{height:12px;border-radius:5px;background:var(--mint)}
.lp-gcal{display:flex;gap:8px;flex-wrap:wrap}
.lp-gcal span{font-size:12.5px;padding:7px 11px;border-radius:10px;font-weight:600}
.lp-eye{display:flex;gap:10px;align-items:center;font:800 26px var(--display);letter-spacing:-.02em}
.lp-eye i{font-style:normal;animation:lpBlur 4s ease-in-out infinite}
@keyframes lpBlur{0%,40%{filter:none}50%,90%{filter:blur(8px)}}
.lp-yr{display:flex;align-items:flex-end;gap:6px;height:90px}
.lp-yr span{flex:1;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#00D9B8,#0D9488);transform-origin:bottom;animation:lpGrow 1.2s var(--ease) both}
@keyframes lpGrow{from{transform:scaleY(0)}}

/* comparativo */
.lp-cmp{max-width:900px;margin:0 auto;border-radius:26px;overflow:hidden;border:1px solid var(--border);background:#fff}
.lp-cmp-row{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;align-items:center;border-top:1px solid var(--border)}
.lp-cmp-row:first-child{border-top:0}
.lp-cmp-row>div{padding:16px 18px;font-size:15px}
.lp-cmp-row>div:not(:first-child){text-align:center}
.lp-cmp-row.h>div{font:700 13px var(--display);letter-spacing:.04em;color:var(--text3);text-transform:uppercase}
.lp-cmp-row .ly{background:var(--mint);font-weight:700;color:var(--teal-text)}
.lp-cmp-row.h .ly{background:var(--teal2);color:#fff}
.lp-x{color:#C9CFDA;font-weight:700}.lp-ok{color:var(--teal2);font-weight:800;font-size:18px}
@media (max-width:620px){.lp-cmp-row{grid-template-columns:1.5fr .8fr .8fr .9fr}.lp-cmp-row>div{padding:13px 8px;font-size:13px}.lp-cmp-row.h>div{font-size:10px}}

/* preços */
.lp-prices{display:grid;grid-template-columns:1fr 1fr;gap:20px;max-width:900px;margin:0 auto}
.lp-plan{position:relative;background:#fff;border:1px solid var(--border);border-radius:30px;padding:36px 32px;display:flex;flex-direction:column}
.lp-plan.best{background:var(--ink2);color:#fff;border:0;box-shadow:0 40px 80px -30px rgba(11,20,38,.6)}
.lp-plan.best:before{content:"";position:absolute;inset:-1px;border-radius:31px;padding:1px;background:linear-gradient(140deg,#00D9B8,transparent 40%,transparent 60%,#00D9B8);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.lp-plan-tag{position:absolute;top:-13px;left:32px;background:var(--teal);color:var(--ink);font:800 11px var(--display);letter-spacing:.08em;text-transform:uppercase;padding:6px 12px;border-radius:var(--pill)}
.lp-plan-name{font:700 18px var(--display)}
.lp-price{display:flex;align-items:flex-start;gap:4px;margin:18px 0 4px;font-family:var(--display)}
.lp-price small{font-size:18px;font-weight:700;margin-top:10px}
.lp-price b{font-size:64px;font-weight:800;letter-spacing:-.05em;line-height:1}
.lp-price i{font-style:normal;font-size:22px;font-weight:700;margin-top:8px}
.lp-plan-per{font-size:14px;opacity:.65}
.lp-plan-eco{display:inline-block;margin-top:14px;font-size:13px;font-weight:700;color:var(--teal);background:rgba(0,217,184,.12);padding:6px 12px;border-radius:var(--pill)}
.lp-plan ul{list-style:none;padding:0;margin:26px 0 30px;display:grid;gap:12px;font-size:15px}
.lp-plan li{display:flex;gap:10px}
.lp-plan li:before{content:"✓";font-weight:800;color:var(--teal2)}
.lp-plan.best li:before{color:var(--teal)}
.lp-plan .lp-btn{margin-top:auto;width:100%}
.lp-plan-note{font-size:12.5px;opacity:.55;text-align:center;margin-top:12px}
.lp-guar{display:flex;align-items:center;gap:24px;max-width:900px;margin:28px auto 0;padding:26px 30px;border-radius:26px;background:var(--cream);border:1px dashed rgba(13,148,136,.4)}
.lp-seal{flex:none;width:92px;height:92px;border-radius:50%;display:grid;place-items:center;text-align:center;background:conic-gradient(from 0deg,#00D9B8,#0D9488,#00D9B8);color:#fff;font:800 12px/1.1 var(--display);letter-spacing:.04em;box-shadow:0 0 0 6px #fff,0 0 0 7px rgba(13,148,136,.3);animation:lpSpin 18s linear infinite}
.lp-seal span{animation:lpSpin 18s linear infinite reverse;display:block}
.lp-seal b{display:block;font-size:30px;letter-spacing:-.04em}
@keyframes lpSpin{to{transform:rotate(360deg)}}
.lp-guar h3{font-size:22px;margin-bottom:6px}
.lp-guar p{font-size:15px;color:var(--text2)}
@media (max-width:760px){.lp-prices{grid-template-columns:1fr}.lp-guar{flex-direction:column;text-align:center}}

/* faq */
.lp-faq{max-width:780px;margin:0 auto}
.lp-faq details{border-bottom:1px solid var(--border);padding:6px 0}
.lp-faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:20px;align-items:center;padding:20px 0;font:600 18px var(--display);letter-spacing:-.01em}
.lp-faq summary::-webkit-details-marker{display:none}
.lp-faq summary:after{content:"+";flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--cream2);font-size:20px;font-weight:500;transition:transform .35s var(--ease),background .3s}
.lp-faq details[open] summary:after{transform:rotate(45deg);background:var(--teal);color:var(--ink)}
.lp-faq details p{padding:0 50px 22px 0;font-size:16px;color:var(--text2)}

/* cta final */
.lp-final{position:relative;background:var(--ink);color:#fff;text-align:center;padding:130px 0 120px;overflow:hidden;isolation:isolate}
.lp-final:before{content:"";position:absolute;left:50%;top:60%;width:900px;height:900px;translate:-50% -50%;z-index:-1;background:radial-gradient(closest-side,rgba(0,217,184,.3),transparent);animation:lpPulse 7s ease-in-out infinite}
@keyframes lpPulse{50%{scale:1.12;opacity:.8}}
.lp-final h2{font-size:clamp(38px,6vw,76px);font-weight:800;margin:0 auto 22px;max-width:900px}
.lp-final p{font-size:19px;color:rgba(255,255,255,.66);max-width:560px;margin:0 auto 36px}

/* rodapé */
.lp-foot{background:#040A15;color:rgba(255,255,255,.55);padding:64px 0 calc(34px + env(safe-area-inset-bottom));font-size:14px}
.lp-foot-grid{display:flex;flex-wrap:wrap;justify-content:space-between;gap:30px}
.lp-foot a{color:rgba(255,255,255,.7);text-decoration:none;display:block;margin:6px 0}
.lp-foot a:hover{color:#fff}
.lp-foot h5{font:700 12px var(--display);letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.4);margin:0 0 10px}
.lp-foot-bottom{margin-top:40px;padding-top:24px;border-top:1px solid rgba(255,255,255,.07);font-size:13px;color:rgba(255,255,255,.35)}

/* barra fixa de CTA no celular */
.lp-sticky-cta{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:90;transform:translateY(140%);transition:transform .5s var(--ease)}
.lp-sticky-cta.show{transform:none}
.lp-sticky-cta .lp-btn{width:100%;box-shadow:0 20px 40px -12px rgba(0,0,0,.45)}
@media (min-width:901px){.lp-sticky-cta{display:none}}

@media (prefers-reduced-motion:reduce){.lp *{animation:none!important;transition:none!important}.lp-rv{opacity:1;transform:none}}
`;

const Arrow = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

/** Monta a cena só quando está perto da tela (economiza bateria) e recomeça a animação ao voltar. */
function LazyScene({ Scene, className }: { Scene: React.FC; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className}>{on && <div className="lp-scene-in"><Scene /></div>}</div>;
}

interface LandingPageProps {
  onLogin: (email: string, password: string) => Promise<void> | void;
  onSignUp: (data: any) => Promise<void> | void;
  onResetPassword?: (email: string) => Promise<void>;
}

const LandingPage: React.FC<LandingPageProps> = ({ onLogin, onSignUp, onResetPassword }) => {
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  const [stickyCta, setStickyCta] = useState(false);
  const [chapter, setChapter] = useState(0);
  const heroRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);

  /* ── Modal ── */
  const [showModal, setShowModal] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formInfo, setFormInfo] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [city, setCity] = useState('');
  const [userState, setUserState] = useState('');
  const [income, setIncome] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  const openLoginModal = () => { setIsSignUp(false); setFormError(null); setShowModal(true); setMenu(false); };
  const openSignUpModal = () => { setIsSignUp(true); setFormError(null); setShowModal(true); setMenu(false); };
  const { cfg: billing } = useBillingConfig();
  const td = Math.min(7, Math.max(1, billing.trialDays ?? 3));
  const annual = billing.plans.find((p) => p.interval === 'year' && p.active);
  const monthly = billing.plans.find((p) => p.interval === 'month' && p.active);
  const annualMonth = annual ? Math.floor((annual.price / 12) * 100) / 100 : 12.49;
  const money = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [aInt, aDec] = money(annualMonth).split(',');
  const [mInt, mDec] = money(monthly?.price ?? 24.9).split(',');
  const economy = annual && monthly ? Math.round((1 - annual.price / (monthly.price * 12)) * 100) : 50;
  const perDay = money(annualMonth / 30);
  const buyPlan = (planId: string) => (e: React.MouseEvent) => { e.preventDefault(); setPlanIntent(planId); openSignUpModal(); };
  const closeModal = () => { setShowModal(false); setEmail(''); setPassword(''); setFormError(null); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (isSignUp) await onSignUp({ name, email, password, phone, birthDate, city, state: userState, income, whatsappOptIn });
      else await onLogin(email, password);
      closeModal();
    } catch (err: any) {
      setFormError(err?.message || 'Erro ao realizar operação.');
    }
  };

  /* ── CSS ── */
  useEffect(() => {
    if (!document.getElementById('lyvo-lp2')) {
      const el = document.createElement('style'); el.id = 'lyvo-lp2'; el.innerHTML = LP_CSS; document.head.appendChild(el);
    }
    return () => { document.getElementById('lyvo-lp2')?.remove(); };
  }, []);

  /* ── Nav sólida, CTA fixo no celular ── */
  useEffect(() => {
    const on = () => {
      setSolid(window.scrollY > 30);
      const h = heroRef.current?.offsetHeight ?? 800;
      const nearEnd = window.innerHeight + window.scrollY > document.body.scrollHeight - 900;
      setStickyCta(window.scrollY > h * 0.8 && !nearEnd);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  /* ── Revelação ao rolar ── */
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    document.querySelectorAll('.lp-rv').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  /* ── Capítulo ativo da história ── */
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setChapter(Number((e.target as HTMLElement).dataset.i)); }), { rootMargin: '-48% 0px -48% 0px' });
    document.querySelectorAll('.lp-ch').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  /* ── Inclinação 3D do celular seguindo o mouse ── */
  const onHeroMove = (e: React.MouseEvent) => {
    const el = tiltRef.current; if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    el.style.setProperty('--mx', String(((e.clientX - r.left) / r.width - 0.5) * 2));
    el.style.setProperty('--my', String(((e.clientY - r.top) / r.height - 0.5) * 2));
  };

  const goTo = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault(); setMenu(false);
    const el = document.getElementById(id); if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 60, behavior: 'smooth' });
  };

  const chips1 = [['u', 'gastei 45 no ifood'], ['a', '✅ R$ 45 · Alimentação'], ['u', 'paguei a internet'], ['a', '📌 Internet paga. Falta só a luz'], ['u', 'comprei um tênis de 300 em 3x no nubank'], ['a', '💳 3x de R$ 100 · 1ª na fatura de jan'], ['u', 'recebi 4200 de salário'], ['a', '💰 Receita lançada'], ['u', 'dentista sexta 14h'], ['a', '📅 Marcado e no Google Agenda']];
  const chips2 = [['u', 'como vou fechar o mês?'], ['a', '📊 Vai sobrar + R$ 504'], ['u', 'quanto gastei com mercado?'], ['a', '🛒 R$ 860 em 12 compras'], ['u', 'guardei 400 na viagem'], ['a', '🐷 Viagem: 62%'], ['u', 'qual a fatura do inter?'], ['a', '💳 R$ 840 · vence dia 22'], ['u', '📷 foto do recibo'], ['a', '✅ Lido e lançado']];

  const chapters = [
    { tag: 'O chat', title: 'Escreveu, lançou.', text: 'Sem formulário, sem 10 campos. Você manda do seu jeito e o Lyvo entende: despesa ou receita, Pix ou cartão, parcelado ou à vista, e até compromisso na agenda.', items: ['Texto, áudio ou foto do comprovante', 'Categoria escolhida sozinha', 'Atualiza tudo no mesmo segundo'], Scene: SceneChat },
    { tag: 'Cartões', title: 'Compre no dia certo. Pague 40 dias depois.', text: 'O Lyvo conhece o ciclo de cada cartão. Ele mostra o melhor dia de compra e joga cada parcela na fatura certa, então você sabe o valor da próxima fatura antes dela fechar.', items: ['Melhor dia de compra de cada cartão', 'Parcelas distribuídas nas faturas certas', 'Importe a fatura em PDF e tudo entra de uma vez'], Scene: SceneCards },
    { tag: 'Previsibilidade', title: 'Saiba hoje como o mês vai fechar.', text: 'Cadastre uma vez o que se repete, como o salário. O Lyvo junta com aluguel, contas, fatura e assinaturas e mostra quanto vai sobrar, ou faltar, antes do dia 30.', items: ['Receitas e despesas recorrentes', 'Fatura e assinaturas já descontadas', 'Sem surpresa no fim do mês'], Scene: SceneForecast },
    { tag: 'Contas fixas', title: 'Nenhuma conta esquecida.', text: 'Aluguel, luz, internet, academia: cadastre uma vez. Todo mês, um toque marca como paga, e o Lyvo te lembra antes de vencer.', items: ['Lembrete antes do vencimento', 'Vê o que falta pagar no mês', 'Vencimentos aparecem na agenda'], Scene: SceneBills },
    { tag: 'Limites e metas', title: 'Gaste com intenção. Guarde com propósito.', text: 'Defina quanto quer gastar por categoria e o Lyvo avisa quando estiver chegando perto. Crie metas e veja quanto guardar por mês para chegar lá.', items: ['Aviso aos 80% do limite', 'Metas com valor mensal sugerido', 'Guarde pelo próprio chat'], Scene: SceneLimits, Scene2: SceneGoals },
    { tag: 'Agenda', title: 'Sua vida e seu dinheiro no mesmo lugar.', text: 'Marque compromissos pelo chat e veja tudo junto com os vencimentos das contas, sincronizado com o seu Google Agenda.', items: ['Sincroniza com o Google Agenda', 'Lembretes no celular', 'Vencimentos e compromissos juntos'], Scene: SceneAgenda },
  ];
  const ActiveScene = chapters[chapter]?.Scene ?? SceneChat;

  const faq = [
    { q: `Como funciona o teste de ${td} dias?`, a: `Você cria a conta e usa tudo por ${td} dias, sem cartão de crédito. No fim, escolhe um plano se quiser continuar.` },
    { q: 'Preciso baixar aplicativo?', a: 'Não. O Lyvo funciona no navegador do celular e do computador. Abra meulyvo.com e pronto. Dá para adicionar à tela inicial e usar como app.' },
    { q: 'Como o Lyvo sabe em qual fatura entra a compra?', a: 'Quando você cadastra o cartão, informa o melhor dia de compra e o vencimento. Com isso o Lyvo coloca cada compra, e cada parcela, na fatura certa.' },
    { q: 'Posso importar a fatura do banco?', a: 'Pode. Mande o PDF ou print da fatura ou do extrato. O Lyvo lê, mostra o que encontrou para você revisar e não duplica o que você já tinha lançado.' },
    { q: 'O Lyvo acessa minha conta do banco?', a: 'Não. O Lyvo não pede senha de banco e não movimenta dinheiro. Você conta o que gastou, por mensagem, foto ou importando a fatura.' },
    { q: 'Como funciona com o Google Agenda?', a: 'Você conecta sua conta Google uma vez. Compromissos criados pelo chat vão para o seu Google Agenda, e os de lá aparecem no Lyvo.' },
    { q: 'Posso cancelar quando quiser?', a: 'Sim. No mensal você cancela quando quiser, sem multa. E em qualquer plano, se pedir em até 30 dias da compra, devolvemos 100% do valor.' },
  ];

  return (
    <div className="lp">
      {/* ── NAV ── */}
      <header className={`lp-nav${solid ? ' solid' : ''}`}>
        <div className="lp-wrap lp-nav-in">
          <a href="#" className="lp-logo" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <img src="/brand/lyvo-icon-128.png" alt="" />Lyvo
          </a>
          <ul className="lp-links">
            <li><a href="#como-funciona" onClick={goTo('como-funciona')}>Como funciona</a></li>
            <li><a href="#recursos" onClick={goTo('recursos')}>Recursos</a></li>
            <li><a href="#planos" onClick={goTo('planos')}>Planos</a></li>
            <li><a href="#duvidas" onClick={goTo('duvidas')}>Dúvidas</a></li>
          </ul>
          <div className="lp-nav-r">
            <button className="lp-enter" onClick={openLoginModal}>Entrar</button>
            <button className="lp-btn lp-btn-main" onClick={openSignUpModal}>Testar grátis</button>
            <button className="lp-burger" aria-label="Abrir menu" onClick={() => setMenu(true)}><span /><span /><span /></button>
          </div>
        </div>
      </header>

      <div className={`lp-mmenu${menu ? ' open' : ''}`} aria-hidden={!menu}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 }}>
          <span className="lp-logo"><img src="/brand/lyvo-icon-128.png" alt="" />Lyvo</span>
          <button onClick={() => setMenu(false)} aria-label="Fechar menu" style={{ background: 'rgba(255,255,255,.08)', border: 0, color: '#fff', width: 42, height: 42, borderRadius: 21, fontSize: 18, cursor: 'pointer' }}>✕</button>
        </div>
        <a href="#como-funciona" onClick={goTo('como-funciona')}>Como funciona</a>
        <a href="#recursos" onClick={goTo('recursos')}>Recursos</a>
        <a href="#planos" onClick={goTo('planos')}>Planos</a>
        <a href="#duvidas" onClick={goTo('duvidas')}>Dúvidas</a>
        <div style={{ marginTop: 'auto', display: 'grid', gap: 12 }}>
          <button className="lp-btn lp-btn-main" onClick={openSignUpModal}>Testar grátis por {td} dias <Arrow /></button>
          <button className="lp-btn lp-btn-ghost" onClick={openLoginModal}>Entrar na minha conta</button>
        </div>
      </div>

      {/* ── HERO ── */}
      <section className="lp-hero" ref={heroRef} onMouseMove={onHeroMove} onMouseLeave={() => { tiltRef.current?.style.setProperty('--mx', '0'); tiltRef.current?.style.setProperty('--my', '0'); }}>
        <div className="lp-wrap lp-hero-grid">
          <div>
            <div className="lp-pill lp-rv"><b>NOVO</b> Importe a fatura do cartão em PDF</div>
            <h1 className="lp-rv d1">Você não é ruim com dinheiro. <em>Só faltava um app que conversa.</em></h1>
            <p className="lp-hero-sub lp-rv d2">Escreva <b>"gastei 45 no mercado"</b> e pronto. O Lyvo lança, coloca na fatura certa, lembra das contas e mostra hoje como o seu mês vai fechar.</p>
            <div className="lp-hero-ctas lp-rv d3">
              <button className="lp-btn lp-btn-main" onClick={openSignUpModal}>Testar grátis por {td} dias <Arrow /></button>
              <a href="#como-funciona" className="lp-btn lp-btn-ghost" onClick={goTo('como-funciona')}>Ver como funciona</a>
            </div>
            <div className="lp-trust lp-rv d3"><span>Sem cartão de crédito</span><span>Sem baixar nada</span><span>30 dias de garantia</span></div>
          </div>
          <div className="lp-stage">
            <div className="lp-stage-tilt" ref={tiltRef}>
              <div className="lp-device-glow" />
              <div className="lp-device"><SceneChat /></div>
              <div className="lp-float lp-f1"><small>Fatura Nubank · jan</small><b>R$ 1.240</b><div style={{ color: '#6B7690' }}>melhor dia de compra: 5</div></div>
              <div className="lp-float lp-f2"><small>Dezembro vai fechar com</small><b className="g">+ R$ 504</b></div>
              <div className="lp-float lp-f3"><small>Alimentação</small><b className="o">85%</b> <span style={{ color: '#6B7690' }}>do limite</span></div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FRASES ── */}
      <div className="lp-marq" aria-hidden="true"><div className="lp-marq-in">
        {[chips1, chips2].map((row, k) => (
          <div className={`lp-marq-row${k ? ' rev' : ''}`} key={k}>
            {[...row, ...row].map(([c, t], i) => <span className={`lp-chip ${c}`} key={i}>{t}</span>)}
          </div>
        ))}
      </div></div>

      {/* ── COMO FUNCIONA (celular fixo) ── */}
      <section className="lp-sec" id="como-funciona" style={{ paddingBottom: 40 }}>
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Como funciona</span>
            <h2 className="lp-h2">Tudo o que um assessor faria.<br />Só que dentro de uma conversa.</h2>
          </div>
          <div className="lp-story">
            <div>
              {chapters.map((c, i) => (
                <div className={`lp-ch${chapter === i ? ' on' : ''}`} data-i={i} key={c.tag}>
                  <div className="lp-ch-num">0{i + 1} · {c.tag.toUpperCase()}</div>
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                  <ul>{c.items.map((t) => <li key={t}>{t}</li>)}</ul>
                  <LazyScene Scene={c.Scene} className="lp-ch-phone" />
                  {c.Scene2 && <LazyScene Scene={c.Scene2} className="lp-ch-phone" />}
                </div>
              ))}
            </div>
            <div className="lp-story-sticky">
              <div className="lp-story-phone">
                <div key={chapter} className="lp-scene-in"><ActiveScene /></div>
                <div className="lp-story-dots">{chapters.map((_, i) => <i key={i} className={chapter === i ? 'on' : ''} />)}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── VIDA REAL ── */}
      <section className="lp-sec cream">
        <div className="lp-wrap lp-human">
          <div className="lp-photo lp-rv">
            <img src={photo(PH.sofa, 1100)} alt="Mulher no sofá usando o celular" loading="lazy" style={{ objectPosition: '38% center' }} />
            <div className="lp-float n1"><small>Agora há pouco</small>✅ R$ 38 · Almoço · Pix</div>
            <div className="lp-float n2"><small>Lembrete</small>💡 Luz vence amanhã</div>
            <div className="lp-float n3"><small>Este mês</small><b className="g">+ R$ 504</b></div>
          </div>
          <div>
            <span className="lp-eyebrow lp-rv"><i />Feito para a vida real</span>
            <h2 className="lp-h2 lp-rv d1">Sua vida não tem tempo para planilha.</h2>
            <p className="lp-lead lp-rv d2">Entre o trabalho, o mercado e a conta de luz, ninguém para para preencher formulário. Por isso todo app de finanças acaba abandonado em duas semanas. O Lyvo foi feito ao contrário: você fala, ele organiza.</p>
            <div className="lp-quote lp-rv d3"><b>Leva 5 segundos.</b> É o tempo de mandar uma mensagem. É por isso que dá para manter o hábito, mês após mês.</div>
          </div>
        </div>
      </section>

      {/* ── SITUAÇÕES ── */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Do jeito que você já fala</span>
            <h2 className="lp-h2">Situações do dia a dia.<br />O Lyvo resolve cada uma.</h2>
          </div>
          <div className="lp-sits">
            {[
              { img: PH.bh, tag: 'Pix', t: 'Pix pra cá, Pix pra lá', u: 'paguei 38 no almoço no pix', a: '✅ R$ 38 · Alimentação · Pix', r: 'No fim do mês você sabe para onde foi cada Pix.' },
              { img: PH.homem, tag: 'Cartão', t: 'A fatura que sempre assusta', u: 'comprei 600 de mercado no nubank em 2x', a: '💳 2x de R$ 300 · 1ª na fatura de jan', r: 'Você vê a próxima fatura se formando antes dela chegar.' },
              { img: PH.casal, tag: 'Casa', t: 'As contas da casa no automático', u: 'paguei a luz', a: '📌 Luz paga. Falta só a internet (R$ 100)', r: 'Nenhuma conta esquecida, nenhum juro por atraso.' },
              { img: PH.cafe, tag: 'Metas', t: 'Juntando para a viagem', u: 'guardei 400 na viagem', a: '🐷 Viagem: 62%. Mais R$ 380/mês e você chega em julho', r: 'Seu objetivo vira um número por mês.' },
            ].map((s, i) => (
              <article className={`lp-sit lp-rv d${i % 4}`} key={s.t}>
                <img src={photo(s.img, 700)} alt="" loading="lazy" />
                <div className="lp-sit-body">
                  <div className="lp-sit-tag">{s.tag}</div>
                  <h3>{s.t}</h3>
                  <div className="lp-bub u">{s.u}</div>
                  <div className="lp-bub a">{s.a}</div>
                  <p>{s.r}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── RECURSOS (bento) ── */}
      <section className="lp-sec cream" id="recursos">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Recursos</span>
            <h2 className="lp-h2">Os detalhes que fazem você não largar.</h2>
          </div>
          <div className="lp-bento">
            <div className="lp-tile w4 ink lp-rv">
              <h3>Importe a fatura em PDF</h3>
              <p>Mande o PDF ou o print da fatura ou do extrato. O Lyvo lê tudo, você revisa e confirma. Mandou duas vezes? Ele não duplica.</p>
              <div className="vis lp-pdf"><div className="doc" /><div className="arrow" /><div className="rows"><span /><span style={{ width: '80%' }} /><span style={{ width: '90%' }} /><span style={{ width: '60%' }} /></div></div>
            </div>
            <div className="lp-tile w2 teal lp-rv d1">
              <h3>Áudio e foto</h3>
              <p>Sem tempo de digitar? Mande um áudio ou a foto do comprovante.</p>
              <div className="vis" style={{ fontSize: 44 }}>🎙️ 📷</div>
            </div>
            <div className="lp-tile w2 lp-rv">
              <h3>Modo discreto</h3>
              <p>Um toque no olhinho esconde os valores.</p>
              <div className="vis lp-eye">R$ <i>4.000</i></div>
            </div>
            <div className="lp-tile w2 lp-rv d1">
              <h3>Google Agenda</h3>
              <p>Compromissos e vencimentos sincronizados.</p>
              <div className="vis lp-gcal"><span style={{ background: '#DBEAFE', color: '#1E40AF' }}>09:00 Reunião</span><span style={{ background: '#D1FAE5', color: '#065F46' }}>18:30 Pilates</span><span style={{ background: '#FFEDD5', color: '#9A3412' }}>Vence: Aluguel</span></div>
            </div>
            <div className="lp-tile w2 lp-rv d2">
              <h3>Seu ano em uma tela</h3>
              <p>Quanto entrou e saiu em cada mês, e para onde foi. Baixe em planilha.</p>
              <div className="vis lp-yr">{[40, 62, 48, 70, 55, 80, 66, 90, 72, 60, 84, 76].map((h, i) => <span key={i} style={{ height: `${h}%`, animationDelay: `${i * 60}ms` }} />)}</div>
            </div>
            <div className="lp-tile w3 lp-rv">
              <h3>Assinaturas sem susto</h3>
              <p>Netflix, Spotify, academia: entram sozinhas todo mês, na fatura certa, e já contam na previsão.</p>
              <div className="vis" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{['🎬 Netflix', '🎧 Spotify', '🏋️ Academia', '☁️ iCloud'].map((t) => <span key={t} style={{ fontSize: 13, fontWeight: 600, padding: '8px 12px', borderRadius: 12, background: 'var(--cream2)' }}>{t}</span>)}</div>
            </div>
            <div className="lp-tile w3 lp-rv d1">
              <h3>Seus dados, só seus</h3>
              <p>O Lyvo não pede senha de banco e não movimenta dinheiro. Seus lançamentos ficam protegidos na sua conta.</p>
              <div className="vis" style={{ fontSize: 40 }}>🔒</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── COMPARATIVO ── */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Comparativo</span>
            <h2 className="lp-h2">Por que agora vai dar certo.</h2>
          </div>
          <div className="lp-cmp lp-rv">
            <div className="lp-cmp-row h"><div /><div>Planilha</div><div>App comum</div><div className="ly">Lyvo</div></div>
            {[
              ['Lançar um gasto', '1 a 2 min', '30 a 60 s', '5 s'],
              ['Por mensagem, áudio ou foto', false, false, true],
              ['Parcelas na fatura certa', false, 'às vezes', true],
              ['Previsão de como o mês fecha', 'manual', 'às vezes', true],
              ['Lembrete das contas', false, true, true],
              ['Agenda junto com as finanças', false, false, true],
              ['Importar fatura em PDF', false, 'às vezes', true],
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
      <section className="lp-sec cream" id="planos">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Planos</span>
            <h2 className="lp-h2">Menos de R$ {perDay} por dia.</h2>
            <p className="lp-lead">Comece com {td} dias grátis. Sem cartão de crédito.</p>
          </div>
          <div className="lp-prices">
            <div className="lp-plan best lp-rv">
              <div className="lp-plan-tag">Mais escolhido</div>
              <div className="lp-plan-name">Anual</div>
              <div className="lp-price"><small>R$</small><b>{aInt}</b><i>,{aDec}</i></div>
              <div className="lp-plan-per">por mês · R$ {money(annual?.price ?? 149.9)} cobrado uma vez por ano</div>
              <div><span className="lp-plan-eco">Economize {economy}%</span></div>
              <ul>{['Chat completo: texto, áudio e foto', 'Cartões e contas ilimitados', 'Importação de fatura em PDF', 'Previsão do mês, limites e metas', 'Agenda com Google', 'Suporte prioritário'].map((f) => <li key={f}>{f}</li>)}</ul>
              <button className="lp-btn lp-btn-main" onClick={buyPlan(annual?.id || 'annual')}>Quero o anual <Arrow /></button>
              <div className="lp-plan-note">Pix ou cartão · 30 dias de garantia</div>
            </div>
            <div className="lp-plan lp-rv d1">
              <div className="lp-plan-name">Mensal</div>
              <div className="lp-price"><small>R$</small><b>{mInt}</b><i>,{mDec}</i></div>
              <div className="lp-plan-per">por mês · sem fidelidade</div>
              <ul>{['Chat por texto', 'Controle financeiro completo', 'Previsão do mês', 'Agenda integrada', 'Cancele quando quiser'].map((f) => <li key={f}>{f}</li>)}</ul>
              <button className="lp-btn lp-btn-dark" onClick={buyPlan(monthly?.id || 'monthly')}>Assinar mensal <Arrow /></button>
              <div className="lp-plan-note">Pix ou cartão · 30 dias de garantia</div>
            </div>
          </div>
          <div className="lp-guar lp-rv">
            <div className="lp-seal"><span><b>30</b>DIAS</span></div>
            <div>
              <h3>Garantia de 30 dias, sem letra miúda.</h3>
              <p>Se o Lyvo não mudar sua relação com o dinheiro, mande uma mensagem em até 30 dias e devolvemos 100% do valor. Sem perguntas.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── DÚVIDAS ── */}
      <section className="lp-sec" id="duvidas">
        <div className="lp-wrap">
          <div className="lp-head lp-rv">
            <span className="lp-eyebrow"><i />Dúvidas</span>
            <h2 className="lp-h2">Perguntas frequentes</h2>
          </div>
          <div className="lp-faq lp-rv">
            {faq.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
          </div>
        </div>
      </section>

      {/* ── CTA FINAL ── */}
      <section className="lp-final">
        <div className="lp-wrap">
          <span className="lp-eyebrow on-dark lp-rv"><i />Comece hoje</span>
          <h2 className="lp-rv d1" style={{ marginTop: 18 }}>O próximo mês pode ser o primeiro que você fecha no azul.</h2>
          <p className="lp-rv d2">Crie sua conta em 30 segundos e faça seu primeiro lançamento agora.</p>
          <button className="lp-btn lp-btn-main lp-rv d3" onClick={openSignUpModal} style={{ fontSize: 18, padding: '20px 34px' }}>Testar grátis por {td} dias <Arrow /></button>
          <div className="lp-trust lp-rv d3" style={{ justifyContent: 'center' }}><span>Sem cartão de crédito</span><span>Cancele quando quiser</span><span>30 dias de garantia</span></div>
        </div>
      </section>

      {/* ── RODAPÉ ── */}
      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot-grid">
            <div style={{ maxWidth: 320 }}>
              <span className="lp-logo" style={{ marginBottom: 14 }}><img src="/brand/lyvo-icon-128.png" alt="" />Lyvo</span>
              <p>Seu assessor financeiro e agenda num chat. Feito no Brasil.</p>
            </div>
            <div>
              <h5>Produto</h5>
              <a href="#como-funciona" onClick={goTo('como-funciona')}>Como funciona</a>
              <a href="#planos" onClick={goTo('planos')}>Planos</a>
              <a href="#duvidas" onClick={goTo('duvidas')}>Dúvidas</a>
            </div>
            <div>
              <h5>Contato</h5>
              <a href="mailto:contato@lyvo.com.br">contato@lyvo.com.br</a>
              <a href="https://www.instagram.com/lyvo_assistente" target="_blank" rel="noopener noreferrer">Instagram @lyvo_assistente</a>
            </div>
          </div>
          <div className="lp-foot-bottom">© {new Date().getFullYear()} Lyvo · CNPJ 36.989.165/0001-85</div>
        </div>
      </footer>

      <div className={`lp-sticky-cta${stickyCta ? ' show' : ''}`}>
        <button className="lp-btn lp-btn-main" onClick={openSignUpModal}>Testar grátis por {td} dias <Arrow /></button>
      </div>

      {/* ── MODAL LOGIN / CADASTRO ── */}
      {showModal && (
        <div onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
          style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(11,20,38,.7)', backdropFilter: 'blur(4px)', padding: '16px' }}>
          <div style={{ background: '#fff', width: '100%', maxWidth: 560, borderRadius: 28, padding: '36px 32px', boxShadow: '0 32px 80px rgba(0,0,0,.3)', position: 'relative', maxHeight: '92vh', overflowY: 'auto' }}>

            {/* Close */}
            <button onClick={closeModal} style={{ position: 'absolute', top: 20, right: 20, background: 'var(--cream2)', border: 'none', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text2)' }}>✕</button>

            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <img src="/brand/lyvo-icon-128.png" alt="Lyvo" width={60} height={60} style={{ display: 'block', margin: '0 auto 14px', width: 60, height: 60, objectFit: 'contain' }} />
              <div style={{ fontFamily: 'var(--display)', fontSize: 24, fontWeight: 900, color: 'var(--ink)', letterSpacing: '-0.03em', marginBottom: 6 }}>
                {isSignUp ? 'Crie sua conta grátis' : 'Acesse sua conta'}
              </div>
              <div style={{ fontSize: 15, color: 'var(--text3)' }}>
                {isSignUp ? `${td} dias grátis — sem cartão de crédito` : 'Bem-vindo de volta ao Lyvo'}
              </div>
            </div>

            <form onSubmit={handleSubmit}>
              {/* Signup fields */}
              {isSignUp && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Nome Completo</label>
                    <input type="text" required value={name} onChange={e => setName(e.target.value)} placeholder="Como quer ser chamado?"
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>WhatsApp</label>
                    <input type="tel" required value={phone} onChange={e => setPhone(e.target.value)} placeholder="(00) 00000-0000"
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Data de Nascimento</label>
                    <input type="date" required value={birthDate} onChange={e => setBirthDate(e.target.value)}
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Cidade</label>
                    <input type="text" required value={city} onChange={e => setCity(e.target.value)} placeholder="Sua cidade"
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>UF</label>
                    <input type="text" maxLength={2} required value={userState} onChange={e => setUserState(e.target.value)} placeholder="MG"
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)', textAlign: 'center' }} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Renda Mensal Média</label>
                    <select required value={income} onChange={e => setIncome(e.target.value)}
                      style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: income ? 'var(--text)' : 'var(--text3)', appearance: 'none' }}>
                      <option value="">Selecione a faixa...</option>
                      <option value="Até 3k">Até R$ 3.000</option>
                      <option value="3k-7k">R$ 3.001 a R$ 7.000</option>
                      <option value="7k-15k">R$ 7.001 a R$ 15.000</option>
                      <option value="15k-30k">R$ 15.001 a R$ 30.000</option>
                      <option value="Acima 30k">Acima de R$ 30.000</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Email + Senha (ambos login e cadastro) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>E-mail</label>
                  <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com"
                    style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Senha</label>
                  <input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
                    style={{ width: '100%', padding: '12px 16px', background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 15, outline: 'none', fontFamily: 'var(--body)', color: 'var(--text)' }} />
                </div>
              </div>

              {isSignUp && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '14px 0 18px', fontSize: 13, color: 'var(--text2)', lineHeight: 1.45, cursor: 'pointer' }}>
                  <input type="checkbox" checked={whatsappOptIn} onChange={e => setWhatsappOptIn(e.target.checked)} style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--teal)' }} />
                  <span>Quero receber dicas, avisos da minha conta e novidades do Lyvo pelo WhatsApp. Posso cancelar quando quiser.</span>
                </label>
              )}

              {!isSignUp && (
                <div style={{ textAlign: 'right', marginBottom: 20 }}>
                  <a href="#" onClick={async (e) => {
                      e.preventDefault();
                      setFormError(null); setFormInfo(null);
                      if (!email.includes('@')) { setFormError('Digite seu e-mail acima para receber o link de redefinição.'); return; }
                      try { await onResetPassword?.(email); setFormInfo('Se existir uma conta com esse e-mail, enviamos um link para redefinir a senha.'); }
                      catch { setFormInfo('Se existir uma conta com esse e-mail, enviamos um link para redefinir a senha.'); }
                    }}
                    style={{ fontSize: 13, fontWeight: 600, color: 'var(--teal-text)', textDecoration: 'none' }}>Esqueci minha senha</a>
                </div>
              )}

              {formInfo && (
                <div style={{ background: '#ECFDF5', border: '1px solid #6EE7B7', borderRadius: 10, padding: '10px 14px', fontSize: 14, color: '#047857', marginBottom: 16 }}>{formInfo}</div>
              )}
              {/* Error */}
              {formError && (
                <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 10, padding: '10px 14px', fontSize: 14, color: '#B91C1C', marginBottom: 16 }}>{formError}</div>
              )}

              {/* Submit */}
              <button type="submit"
                style={{ width: '100%', padding: '15px', background: 'var(--teal)', color: 'var(--ink)', border: 'none', borderRadius: 'var(--pill)', fontFamily: 'var(--display)', fontSize: 16, fontWeight: 800, cursor: 'pointer', marginTop: isSignUp ? 4 : 0, transition: 'background .15s' }}>
                {isSignUp ? `Criar minha conta — ${td} dias grátis` : 'Entrar na minha conta'}
              </button>
            </form>

            {/* Toggle login/signup */}
            <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border)', textAlign: 'center', fontSize: 14, color: 'var(--text3)' }}>
              {isSignUp ? 'Já tem conta?' : 'Ainda não tem conta?'}{' '}
              <button onClick={() => { setIsSignUp(!isSignUp); setFormError(null); }}
                style={{ background: 'none', border: 'none', fontFamily: 'var(--display)', fontWeight: 700, color: 'var(--teal-text)', cursor: 'pointer', fontSize: 14 }}>
                {isSignUp ? 'Entrar' : 'Criar conta grátis'}
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default LandingPage;

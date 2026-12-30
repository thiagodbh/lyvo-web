// Central de mensagens: réguas por momento do cliente (carrinho, teste, boas-vindas, hábito, sumidos, vencimento…).
// Cada régua tem etapas com dia certo, e cada pessoa aparece na fila só na próxima etapa da régua mais importante
// em que ela está. Tudo é calculado com os dados do painel, então a fila bate com o que o sistema sabe de cada um.
//
// Voz das mensagens: pessoa falando com pessoa (assina quem envia), frases curtas, exemplos reais de uso,
// um único próximo passo, sem culpa e sem urgência falsa. O que é dito sobre segurança é só o que a política
// de privacidade garante: dados na conta do cliente, conexão criptografada, nada vendido nem usado em anúncio.

import type { BillingConfig, BillingEvent, Subscription, UserRow } from '../types';
import { INSTALL_VARIANT_LABEL, InstallVariant, installVariant } from '../deviceUtil';

export type Phase = 'Conversão' | 'Ativação' | 'Hábito' | 'Retenção' | 'Recuperação' | 'Acolhimento';
export type JourneyId = 'renovacao' | 'vencido' | 'cancelou' | 'boas_vindas' | 'carrinho' | 'teste' | 'sumido' | 'habito' | 'acolhimento' | 'indicacao';
/** compatibilidade: o histórico antigo guarda a etapa; hoje a "etapa" é o id do passo da régua */
export type StageId = string;

export interface Stage {
  id: string;
  label: string;
  phase: Phase;
  goal: string;
  rule: string;
  /** sobre a conta/pagamento do cliente (pode ir sem opt-in de marketing) */
  transactional: boolean;
}
export type Journey = Stage & { id: JourneyId };

export interface Step {
  id: string;
  journey: JourneyId;
  label: string;
  /** quando sai, em português (mostrado no painel) */
  when: string;
  /** horas depois do início da régua */
  offsetH: number;
  /** horas mínimas depois da mensagem anterior da mesma régua */
  gapH?: number;
  goal: string;
  /** só entra se a condição valer agora */
  cond?: (u: UserRow, c: Ctx) => boolean;
  /** tem uma versão por aparelho */
  variants?: InstallVariant[];
  /** precisa do link de teste de 48 h */
  needsInvite?: boolean;
}

export const PHASE_STYLE: Record<Phase, { chip: string; dot: string }> = {
  'Conversão': { chip: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },
  'Ativação': { chip: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  'Hábito': { chip: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20', dot: 'bg-indigo-500' },
  'Retenção': { chip: 'bg-violet-50 text-violet-700 ring-violet-600/20', dot: 'bg-violet-500' },
  'Recuperação': { chip: 'bg-amber-50 text-amber-800 ring-amber-600/25', dot: 'bg-amber-500' },
  'Acolhimento': { chip: 'bg-teal-50 text-teal-700 ring-teal-600/20', dot: 'bg-teal-500' },
};

const H = 3600e3;
const DAY = 24 * H;

// ─── réguas (ordem = prioridade: cada pessoa aparece só na primeira que tiver algo pendente) ─────────────
export const JOURNEYS: Journey[] = [
  { id: 'renovacao', label: 'Renovação e pagamento', phase: 'Recuperação', transactional: true,
    goal: 'Avisar antes de renovar e resolver pagamento que não passou, sem perder o cliente',
    rule: 'Assinante a 3 dias da renovação (anual: 7), ou renovação não confirmada dentro da carência' },
  { id: 'vencido', label: 'Plano vencido', phase: 'Recuperação', transactional: true,
    goal: 'Trazer de volta quem deixou vencer, principalmente no mensal',
    rule: 'Já pagou, o acesso venceu há até 45 dias' },
  { id: 'cancelou', label: 'Cancelou', phase: 'Retenção', transactional: true,
    goal: 'Entender o motivo e manter a porta aberta',
    rule: 'Cancelou a renovação, mas ainda está no período pago' },
  { id: 'boas_vindas', label: 'Boas-vindas', phase: 'Ativação', transactional: true,
    goal: 'Receber bem, colocar o Lyvo na tela inicial e fazer o primeiro registro acontecer',
    rule: 'Primeiro pagamento confirmado há até 4 dias' },
  { id: 'carrinho', label: 'Carrinho abandonado', phase: 'Conversão', transactional: false,
    goal: 'Recuperar a venda em até 15 dias; o teste de 48 h entra no fim, como penúltima cartada',
    rule: 'Criou a conta ou abriu o pagamento e não comprou (conta a partir da última vez que abriu o pagamento)' },
  { id: 'teste', label: 'Teste de 48 h', phase: 'Conversão', transactional: false,
    goal: 'Fazer o teste ser usado de verdade e converter no fim dele',
    rule: 'Ativou o link de teste (ou está em período de teste) e ainda não pagou' },
  { id: 'sumido', label: 'Sumidos', phase: 'Retenção', transactional: false,
    goal: 'Lembrar como é simples ter o controle e trazer de volta antes de virar cancelamento',
    rule: 'Assinante ou cortesia sem abrir o app há 5 dias ou mais (ajustável em Configurar)' },
  { id: 'habito', label: 'Hábito 21 dias', phase: 'Hábito', transactional: false,
    goal: 'Uma dica por vez até registrar virar rotina',
    rule: 'Assinante novo, do 2º ao 21º dia depois do primeiro pagamento' },
  { id: 'acolhimento', label: 'Acolhimento', phase: 'Acolhimento', transactional: false,
    goal: 'Celebrar conquistas e ouvir o cliente',
    rule: 'Assinante que bateu um marco (50 registros, 1 mês de Lyvo)' },
  { id: 'indicacao', label: 'Indicação', phase: 'Acolhimento', transactional: false,
    goal: 'Transformar fãs em canal de aquisição',
    rule: 'Pagante há mais de 20 dias com 30+ registros (no máximo a cada 90 dias)' },
];
export const JOURNEY_BY_ID = Object.fromEntries(JOURNEYS.map((j) => [j.id, j])) as Record<JourneyId, Journey>;

const regsOf = (u: UserRow) => u.usage.transactions + u.usage.events;
const isPaying = (u: UserRow) => u.hasAccess && ['active', 'past_due', 'canceled'].includes(u.status);
const INSTALL_VARIANTS: InstallVariant[] = ['ios', 'android_chrome', 'android_samsung', 'android_other', 'desktop', 'unknown'];

export const STEPS: Step[] = [
  // Renovação e pagamento
  { id: 'ren_aviso', journey: 'renovacao', label: 'Aviso de renovação', when: '3 dias antes (anual: 7)', offsetH: 0,
    goal: 'Transparência que evita estorno e reclamação', cond: (u) => u.status === 'active' },
  { id: 'ren_falhou', journey: 'renovacao', label: 'Pagamento não passou', when: 'no dia em que a renovação falha', offsetH: 0,
    goal: 'Resolver rápido, sem constranger', cond: (u) => u.status === 'past_due' },
  { id: 'ren_falhou_2', journey: 'renovacao', label: 'Lembrete do pagamento', when: '2 dias depois', offsetH: 48,
    goal: 'Segunda chance, com calma', cond: (u) => u.status === 'past_due' },
  { id: 'ren_ultimo', journey: 'renovacao', label: 'Último dia de acesso', when: 'quando falta menos de 1 dia de carência', offsetH: 0,
    goal: 'Evitar a pausa do acesso', cond: (u, c) => u.status === 'past_due' && !!u.graceUntil && u.graceUntil - c.now < DAY },

  // Plano vencido
  { id: 'venc_pausou', journey: 'vencido', label: 'Acesso pausado', when: '2 h depois de vencer', offsetH: 2,
    goal: 'Avisar sem drama: os dados estão guardados e voltar leva 1 minuto' },
  { id: 'venc_3d', journey: 'vencido', label: 'O que está ficando de fora', when: '3 dias depois', offsetH: 72,
    goal: 'Lembrar o valor do controle diário' },
  { id: 'venc_7d', journey: 'vencido', label: 'Por que não renovou?', when: '7 dias depois', offsetH: 168,
    goal: 'Ouvir a objeção e resolver na conversa' },
  { id: 'venc_14d', journey: 'vencido', label: 'Anual sem preocupação', when: '14 dias depois', offsetH: 336,
    goal: 'Oferecer o anual: mais barato por mês e sem renovação mensal' },
  { id: 'venc_30d', journey: 'vencido', label: 'Porta aberta', when: '30 dias depois', offsetH: 720,
    goal: 'Última mensagem, sem pressão' },

  // Cancelou
  { id: 'canc_motivo', journey: 'cancelou', label: 'Entender o motivo', when: 'logo após cancelar', offsetH: 0,
    goal: 'Descobrir o que pesou e reverter quando der' },
  { id: 'canc_fim', journey: 'cancelou', label: 'Acesso terminando', when: '3 dias antes do fim do período pago', offsetH: 0,
    goal: 'Lembrar que os dados ficam e que dá para continuar', cond: (u, c) => !!u.periodEnd && u.periodEnd - c.now < 3 * DAY },

  // Boas-vindas
  { id: 'bv_boas_vindas', journey: 'boas_vindas', label: 'Boas-vindas', when: 'logo após o pagamento', offsetH: 0,
    goal: 'Receber bem, mostrar o jeito de usar e passar segurança' },
  { id: 'bv_instalar', journey: 'boas_vindas', label: 'Colocar na tela inicial', when: '2 h depois (só para quem ainda não instalou)', offsetH: 2,
    goal: 'Ícone na tela = abre em 1 toque, já logado', cond: (u) => !u.installed, variants: INSTALL_VARIANTS, gapH: 1 },
  { id: 'bv_primeiro', journey: 'boas_vindas', label: 'Primeiro registro', when: 'dia 1 (só para quem não registrou nada)', offsetH: 24,
    goal: 'Fazer o primeiro registro acontecer', cond: (u) => regsOf(u) === 0 },
  { id: 'bv_instalou', journey: 'boas_vindas', label: 'Conseguiu instalar?', when: 'dia 2 (só se ainda não instalou)', offsetH: 48,
    goal: 'Ajudar quem travou na instalação', cond: (u) => !u.installed },

  // Carrinho abandonado (15 dias)
  { id: 'car_1h', journey: 'carrinho', label: 'Travou em algo?', when: '1 h depois', offsetH: 1, gapH: 0,
    goal: 'Pegar a intenção quente e destravar o pagamento' },
  { id: 'car_d1', journey: 'carrinho', label: 'A dor e o jeito simples', when: 'dia 1', offsetH: 22,
    goal: 'Lembrar o problema e mostrar como o Lyvo resolve em 5 segundos' },
  { id: 'car_d3', journey: 'carrinho', label: 'Preço por dia + garantia', when: 'dia 3', offsetH: 72,
    goal: 'Quebrar a objeção de preço' },
  { id: 'car_d5', journey: 'carrinho', label: 'É seguro?', when: 'dia 5', offsetH: 120,
    goal: 'Quebrar a objeção de segurança dos dados' },
  { id: 'car_d7', journey: 'carrinho', label: 'Pergunta: o que mais pesa?', when: 'dia 7', offsetH: 168,
    goal: 'Puxar conversa: quem responde vira cliente quente' },
  { id: 'car_d10_teste', journey: 'carrinho', label: 'Link de teste de 48 h', when: 'dia 10', offsetH: 240,
    goal: 'Última cartada: testar sem pagar', needsInvite: true },
  { id: 'car_d12', journey: 'carrinho', label: 'Teste ainda esperando', when: 'dia 12 (só se não ativou o teste)', offsetH: 288,
    goal: 'Lembrar do acesso pessoal antes de expirar', cond: (u, c) => !!u.invite && !u.invite.redeemedAt && (u.invite.expiresAt || 0) > c.now },
  { id: 'car_d15', journey: 'carrinho', label: 'Despedida', when: 'dia 15', offsetH: 360,
    goal: 'Encerrar com elegância e descobrir o motivo' },

  // Teste de 48 h
  { id: 'tst_inicio', journey: 'teste', label: 'Começo do teste', when: '3 h depois de ativar', offsetH: 3,
    goal: 'Primeiro registro e ícone na tela no mesmo dia', cond: (u) => u.status === 'trial' },
  { id: 'tst_fim', journey: 'teste', label: 'Teste termina hoje', when: 'quando faltam menos de 14 h', offsetH: 0,
    goal: 'Converter no momento de maior intenção', cond: (u, c) => u.status === 'trial' && !!u.trialEndsAt && u.trialEndsAt - c.now < 14 * H },
  { id: 'tst_acabou', journey: 'teste', label: 'Teste acabou', when: 'até 5 dias depois do fim', offsetH: 0,
    goal: 'Mostrar que tudo ficou guardado', cond: (u, c) => u.status === 'trial_expired' && !!u.trialEndsAt && c.now - u.trialEndsAt < 5 * DAY },
  { id: 'tst_ultima', journey: 'teste', label: 'Último lembrete', when: '3 a 10 dias depois do fim', offsetH: 0, gapH: 48,
    goal: 'Preço por dia + garantia', cond: (u, c) => u.status === 'trial_expired' && !!u.trialEndsAt && c.now - u.trialEndsAt >= 3 * DAY },

  // Sumidos (o início é o último uso; volta a contar quando a pessoa usa de novo)
  { id: 'sum_1', journey: 'sumido', label: 'Tudo bem por aí?', when: 'X dias sem abrir (padrão 5)', offsetH: 0,
    goal: 'Voltar sem esforço: um áudio resolve' },
  { id: 'sum_2', journey: 'sumido', label: 'Recomeçar com um só', when: '+5 dias', offsetH: 5 * 24,
    goal: 'Tirar a pressão de ser perfeito' },
  { id: 'sum_3', journey: 'sumido', label: 'Tudo guardado', when: '+15 dias', offsetH: 15 * 24,
    goal: 'Lembrar que o controle está a um toque' },
  { id: 'sum_4', journey: 'sumido', label: 'O que faltou?', when: '+30 dias', offsetH: 30 * 24,
    goal: 'Entender e resolver antes do cancelamento' },

  // Hábito 21 dias (contado do primeiro pagamento)
  { id: 'hab_d2', journey: 'habito', label: 'Registre na hora', when: 'dia 2', offsetH: 2 * 24, goal: 'O segredo do Lyvo em uma frase' },
  { id: 'hab_d4', journey: 'habito', label: 'Contas fixas', when: 'dia 4', offsetH: 4 * 24, goal: 'Ver quanto do mês já está comprometido' },
  { id: 'hab_d6', journey: 'habito', label: 'Áudio, foto e fatura', when: 'dia 6', offsetH: 6 * 24, goal: 'Registrar sem digitar' },
  { id: 'hab_d8', journey: 'habito', label: 'Previsão do mês', when: 'dia 8', offsetH: 8 * 24, goal: 'Enxergar quanto vai sobrar' },
  { id: 'hab_d11', journey: 'habito', label: 'Cartão e parcelas', when: 'dia 11', offsetH: 11 * 24, goal: 'Fatura sem susto' },
  { id: 'hab_d14', journey: 'habito', label: 'Agenda', when: 'dia 14', offsetH: 14 * 24, goal: 'Dinheiro e compromissos no mesmo lugar' },
  { id: 'hab_d17', journey: 'habito', label: 'Pergunte ao Lyvo', when: 'dia 17', offsetH: 17 * 24, goal: 'Usar o Lyvo para tirar dúvidas do próprio dinheiro' },
  { id: 'hab_d21', journey: 'habito', label: '3 semanas', when: 'dia 21', offsetH: 21 * 24, goal: 'Celebrar e ouvir (nota de 0 a 10)' },

  // Acolhimento
  { id: 'aco_50', journey: 'acolhimento', label: '50 registros', when: 'ao passar de 50 registros', offsetH: 0,
    goal: 'Celebrar a constância', cond: (u) => regsOf(u) >= 50 },
  { id: 'aco_1mes', journey: 'acolhimento', label: '1 mês de Lyvo', when: '30 dias depois do primeiro pagamento', offsetH: 0,
    goal: 'Agradecer e ouvir', cond: (u, c) => !!c.firstPaidAt && c.now - c.firstPaidAt >= 30 * DAY && c.now - c.firstPaidAt < 60 * DAY },

  // Indicação
  { id: 'ind_pedido', journey: 'indicacao', label: 'Pedido de indicação', when: 'pagante 20+ dias com 30+ registros', offsetH: 0,
    goal: 'Indicação de quem já ama o Lyvo' },
];
export const STEP_BY_ID = Object.fromEntries(STEPS.map((s) => [s.id, s])) as Record<string, Step>;

/** Etapas antigas (antes das réguas), só para o histórico mostrar o nome certo. */
const LEGACY: Record<string, { label: string; journey: JourneyId }> = {
  checkout_abandoned: { label: 'Checkout abandonado', journey: 'carrinho' }, past_due: { label: 'Pagamento em atraso', journey: 'renovacao' },
  payment_confirmed: { label: 'Pagamento confirmado', journey: 'boas_vindas' }, renewal_soon: { label: 'Renovação chegando', journey: 'renovacao' },
  canceled: { label: 'Cancelou', journey: 'cancelou' }, trial_ending: { label: 'Teste acabando', journey: 'teste' },
  activation: { label: 'Não ativou', journey: 'boas_vindas' }, welcome: { label: 'Boas-vindas (teste)', journey: 'boas_vindas' },
  inactive_trial: { label: 'Sumiu no teste', journey: 'teste' }, trial_expired: { label: 'Teste expirou', journey: 'teste' },
  inactive_paying: { label: 'Assinante sumido', journey: 'sumido' }, winback: { label: 'Reconquista', journey: 'vencido' },
  referral: { label: 'Pedir indicação', journey: 'indicacao' },
};

/** Chip para qualquer etapa (nova ou antiga) ou régua. */
export function stageOf(id: string): Stage | null {
  const base = id.split(':')[0];
  const step = STEP_BY_ID[base];
  if (step) { const j = JOURNEY_BY_ID[step.journey]; return { ...j, id: base, label: `${j.label} · ${step.label}` }; }
  if (LEGACY[base]) { const j = JOURNEY_BY_ID[LEGACY[base].journey]; return { ...j, id: base, label: LEGACY[base].label }; }
  return (JOURNEY_BY_ID as any)[base] || null;
}
/** compat: mapa usado por telas antigas */
export const STAGE_BY_ID: Record<string, Stage> = new Proxy({} as Record<string, Stage>, { get: (_t, k: string) => stageOf(k) || undefined });
export const STAGES: Stage[] = JOURNEYS;

// ─── modelos ────────────────────────────────────────────────────────────────
/** `stage` é o id da etapa; nas etapas com versão por aparelho, `etapa:aparelho`. */
export interface Template { id: string; stage: string; name: string; body: string; active: boolean }

export interface MessagingConfig {
  senderNumber: string;
  senderName: string;
  dedupDays: number;
  /** dias sem abrir o app para o assinante entrar em "Sumidos" */
  inactiveDays: number;
  requireOptIn: boolean;
  templates: Template[];
}

export interface MessageLogEntry {
  id: string; uid: string; email: string | null; name: string | null; stage: StageId | string; templateId: string;
  channel: string; preview?: string; by: string; at: number | null;
}

const T = (stage: string, name: string, body: string): Template => ({ id: stage.replace(':', '__'), stage, name, body: body.trim(), active: true });

// Assinatura e voz: o primeiro contato de cada régua se apresenta ("Aqui é o {atendente}, do Lyvo").
const INSTALL_INTRO = `{primeiro_nome}, uma dica que muda tudo: coloca o Lyvo na tela inicial do seu {aparelho}. Ele vira um ícone, abre direto no chat e você registra um gasto em segundos.`;

export const DEFAULT_TEMPLATES: Template[] = [
  // ── Carrinho abandonado ──────────────────────────────────────────────────
  T('car_1h', 'Travou em algo?', `
Oi, {primeiro_nome}! Aqui é o {atendente}, do Lyvo 👋

Vi que você começou a ativar o Lyvo e não terminou. Travou em alguma coisa? Pix, cartão, alguma dúvida?

Se quiser concluir agora, leva 1 minuto:
{link_assinar}

Qualquer coisa, me responde aqui que eu te ajudo.`),

  T('car_d1', 'A dor e o jeito simples', `
{primeiro_nome}, sabe aquela sensação de chegar no fim do mês sem saber pra onde foi o dinheiro?

O Lyvo resolve isso do jeito mais simples que existe: você manda uma mensagem, como se fosse pra um amigo.

👉 *mercado 87*
👉 *uber 18*
👉 *dentista quinta às 15h*

Ele anota, separa por categoria, mostra quanto ainda sobra no mês e guarda seus compromissos. Sem planilha, sem preencher formulário.

Tá tudo pronto pra você: {link_assinar}`),

  T('car_d3', 'Preço por dia + garantia', `
{primeiro_nome}, vou ser direto: no plano anual, o Lyvo sai *{preco_anual_mes} por mês*. É *menos de {preco_dia} por dia*.

Menos que um cafezinho para saber, todo dia, quanto entrou, quanto saiu e quanto ainda sobra.

E você tem *7 dias de garantia*: não gostou, devolvemos 100%. Sem perguntas.

{link_assinar}`),

  T('car_d5', 'É seguro?', `
{primeiro_nome}, uma dúvida que muita gente tem antes de começar: "é seguro colocar minhas finanças num app?"

No Lyvo:
🔒 Seus dados ficam na sua conta, protegidos pela sua senha
🔒 A conexão é criptografada, do celular até o servidor
🔒 A gente não vende seus dados nem usa suas informações em anúncios
🔒 Você não conecta banco nem passa senha de banco: registra só o que quiser

Você no controle, do começo ao fim.

Se era isso que te segurava, pode começar sem medo: {link_assinar}`),

  T('car_d7', 'Pergunta: o que mais pesa?', `
{primeiro_nome}, posso te fazer uma pergunta rápida?

Hoje, o que mais pesa pra você?
1️⃣ Não saber pra onde o dinheiro vai
2️⃣ Esquecer conta e pagar juros
3️⃣ Fatura do cartão que sempre assusta
4️⃣ Compromissos que escapam

Me responde só com o número. Eu te mostro como o Lyvo resolve exatamente isso.`),

  T('car_d10_teste', 'Link de teste de 48 h', `
{primeiro_nome}, quero te fazer uma proposta diferente.

Separei um acesso de *2 dias grátis*, só pra você. Testa o Lyvo na sua rotina e decide depois, sem pagar nada agora.

É só tocar e entrar com seu e-mail e senha:
{link_teste}

O link é pessoal e vale até *{validade_teste}*. Começa com algo de hoje, tipo *almoço 32*. Leva 5 segundos.`),

  T('car_d12', 'Teste ainda esperando', `
Oi, {primeiro_nome}! Seu acesso de 2 dias ao Lyvo continua esperando por você 🙂

{link_teste}

Ele vale até *{validade_teste}*. Depois disso o link expira.`),

  T('car_d15', 'Despedida', `
{primeiro_nome}, essa é minha última mensagem sobre isso, prometo 🙂

Não quero lotar seu WhatsApp. Só deixo a porta aberta: quando quiser ter seu dinheiro e sua agenda na palma da mão, com mensagens de 5 segundos, o Lyvo vai estar aqui.

{link_assinar}

Se puder, me conta numa palavra o que te fez não seguir? Isso me ajuda demais a melhorar.`),

  // ── Teste de 48 h ────────────────────────────────────────────────────────
  T('tst_inicio', 'Começo do teste', `
{primeiro_nome}, seu teste do Lyvo está ativo! 🎉

Pra sentir a diferença ainda hoje, faz só isso: abre o Lyvo e manda o último gasto que você lembrar.
👉 *gasolina 120*
👉 *ifood 45*

{link_app}

E coloca o Lyvo na tela inicial: vira um ícone e abre direto no chat.
{link_instalar}`),

  T('tst_fim', 'Teste termina hoje', `
{primeiro_nome}, seu teste do Lyvo termina {fim_trial}.

Até aqui você fez {lancamentos} registros. Pra continuar sem perder nada do que organizou:
• *Anual*: {preco_anual} (sai {preco_anual_mes}/mês)
• *Mensal*: {preco_mensal}/mês

{link_assinar}

7 dias de garantia: não gostou, devolvemos 100%.`),

  T('tst_acabou', 'Teste acabou', `
{primeiro_nome}, seu teste acabou, mas calma: tudo o que você registrou continua guardado do jeito que você deixou.

Assinando, você segue exatamente de onde parou:
{link_assinar}

Ficou alguma dúvida que te segurou? Me fala aqui.`),

  T('tst_ultima', 'Último lembrete', `
Oi, {primeiro_nome}! Passando só pra lembrar: tudo o que você registrou no teste continua salvo.

Se o que pesou foi o preço, o anual sai *menos de {preco_dia} por dia*, com 7 dias de garantia.

{link_assinar}`),

  // ── Boas-vindas ──────────────────────────────────────────────────────────
  T('bv_boas_vindas', 'Boas-vindas', `
{primeiro_nome}, pagamento confirmado ✅ Que bom ter você no Lyvo!

Aqui é o {atendente}. A partir de agora, cuidar do seu dinheiro e da sua agenda é mandar uma mensagem:
👉 *mercado 87*
👉 *recebi 2500 de salário*
👉 *reunião amanhã às 10h*

Seus dados ficam na sua conta, protegidos pela sua senha e com conexão criptografada. A gente não vende nem usa suas informações em anúncios.

Salva este número: é o seu canal direto comigo. Qualquer dúvida, é só chamar.`),

  T('bv_instalar:ios', 'Tela inicial · iPhone', `
${INSTALL_INTRO}

Leva 20 segundos:
1. Abra o *Safari* e entre em *meulyvo.com*
2. Toque em *Compartilhar* (o quadrado com a setinha ↑). Se não aparecer, toque antes nos *•••*
3. Toque em *Adicionar à Tela de Início*
4. Deixe *Abrir como app web* ligado e toque em *Adicionar*
5. Abra pelo ícone novo e entre *uma vez* com seu e-mail e senha. Depois ele fica logado ✅

No iPhone, os lembretes da agenda só chegam com o Lyvo na tela inicial. Travou em algum passo? Me manda um print.`),

  T('bv_instalar:android_chrome', 'Tela inicial · Android (Chrome)', `
${INSTALL_INTRO}

É 1 toque: abre este link e toca em *Instalar o Lyvo*
{link_instalar}

Se o botão não aparecer:
1. No Chrome, toque nos *três pontinhos ⋮* (em cima, à direita)
2. Toque em *Adicionar à tela inicial* (ou *Instalar app*)
3. Confirme em *Instalar* ✅

Travou? Me manda um print que eu te ajudo.`),

  T('bv_instalar:android_samsung', 'Tela inicial · Android (Samsung Internet)', `
${INSTALL_INTRO}

Leva 20 segundos:
1. Abra *meulyvo.com* no *Samsung Internet*
2. Toque no menu *≡* (três linhas, embaixo à direita)
3. Toque em *Adicionar página a* → *Tela inicial*
4. Toque em *Adicionar* ✅

Travou? Me manda um print que eu te ajudo.`),

  T('bv_instalar:android_other', 'Tela inicial · Android (outro navegador)', `
${INSTALL_INTRO}

Pra instalar, use o *Chrome* (é ele que cria o ícone certinho):
1. Abra o *Chrome* e entre em *meulyvo.com*
2. Toque nos *três pontinhos ⋮* → *Adicionar à tela inicial*
3. Confirme em *Instalar* ✅

Travou? Me manda um print que eu te ajudo.`),

  T('bv_instalar:desktop', 'Tela inicial · usou pelo computador', `
{primeiro_nome}, vi que você entrou no Lyvo pelo computador. No celular ele fica ainda melhor: você registra o gasto na hora, onde estiver.

No celular, abre este link, entra com seu e-mail e senha e segue o passo a passo que aparece (é o certo pro seu aparelho):
{link_instalar}

Leva 20 segundos e o Lyvo vira um ícone na sua tela.`),

  T('bv_instalar:unknown', 'Tela inicial · aparelho desconhecido', `
${INSTALL_INTRO}

📱 *iPhone*: no Safari, toque em *Compartilhar* (↑) → *Adicionar à Tela de Início* → *Adicionar*. Depois abra pelo ícone e entre uma vez.
📱 *Android*: no Chrome, toque nos *três pontinhos ⋮* → *Adicionar à tela inicial* → *Instalar*.

Ou abre este link, que ele te mostra o passo a passo do seu celular:
{link_instalar}`),

  T('bv_primeiro', 'Primeiro registro', `
{primeiro_nome}, passando pra te ajudar no primeiro passo, que é o mais importante.

Abre o Lyvo e manda o último gasto que você lembrar, do jeito que você fala:
👉 *almoço 32*
👉 *pix 50 pro João*

Pronto. Em 5 segundos ele registra, categoriza e atualiza o seu mês.

{link_app}`),

  T('bv_instalou', 'Conseguiu instalar?', `
{primeiro_nome}, conseguiu colocar o Lyvo na tela inicial? 📲

Pelo ícone ele abre em 1 toque, direto no chat. É isso que faz o registro virar hábito.

Se travou em algum passo, me manda um print. Ou abre este link, que ele mostra o caminho certo do seu celular:
{link_instalar}`),

  // ── Hábito 21 dias ───────────────────────────────────────────────────────
  T('hab_d2', 'Registre na hora', `
{primeiro_nome}, o segredo do Lyvo em uma frase: *registra na hora*.

Pagou? Manda ainda na fila do caixa. 5 segundos:
👉 *padaria 14*

No fim do mês você não precisa lembrar de nada. Tá tudo lá.`),

  T('hab_d4', 'Contas fixas', `
{primeiro_nome}, dica de hoje: cadastra suas *contas fixas* (aluguel, luz, internet, escola).

No Lyvo, vai em *Finanças* → *Contas Fixas* → valor e dia do vencimento. Leva 1 minuto por conta.

A partir daí você vê o que vence no mês e quanto do seu dinheiro já está comprometido antes de gastar.

{link_app}`),

  T('hab_d6', 'Áudio, foto e fatura', `
{primeiro_nome}, sem tempo pra digitar? Manda áudio 🎙️

No fim do dia: *"hoje gastei 40 no mercado, 15 de café e 30 de uber"*. O Lyvo separa tudo sozinho.

Também dá pra mandar *foto do cupom* ou o *PDF da fatura* do cartão. Ele lê e lança pra você.`),

  T('hab_d8', 'Previsão do mês', `
{primeiro_nome}, 1 semana de Lyvo! 👏 Até aqui você fez {lancamentos} registros.

Agora vem a parte boa: abre *Finanças* e olha a *Previsibilidade*. Ela mostra quanto deve sobrar (ou faltar) no fim do mês, já contando o que ainda vai entrar e sair.

É o que evita aquele susto do fim do mês.
{link_app}`),

  T('hab_d11', 'Cartão e parcelas', `
{primeiro_nome}, a fatura do cartão costuma ser o maior susto do mês, né?

Cadastra seus cartões em *Finanças* → *Meus Cartões* e, na hora da compra, fala qual foi:
👉 *tênis 300 no nubank em 3x*

O Lyvo calcula a fatura, mostra o limite disponível e já joga as parcelas nos próximos meses. Sem surpresa no vencimento.`),

  T('hab_d14', 'Agenda', `
{primeiro_nome}, sabia que o Lyvo também cuida da sua agenda? 📅

Manda:
👉 *dentista quinta às 15h*
👉 *aniversário da Ana dia 20*

Ele guarda e te lembra na hora certa. Dinheiro e compromissos no mesmo lugar.`),

  T('hab_d17', 'Pergunte ao Lyvo', `
{primeiro_nome}, o Lyvo também responde. Pergunta pra ele no chat:
👉 *quanto gastei com restaurante esse mês?*
👉 *quanto vem na fatura do cartão?*
👉 *o que tenho amanhã?*

Resposta na hora, sem abrir planilha nem procurar extrato.

{link_app}`),

  T('hab_d21', '3 semanas', `
{primeiro_nome}, 3 semanas de Lyvo! 🎉 {lancamentos} registros até aqui. Isso já é hábito.

Me conta com sinceridade: de 0 a 10, quanto o Lyvo está te ajudando? E o que faria ele virar 10?

Eu leio tudo pessoalmente.`),

  // ── Sumidos ──────────────────────────────────────────────────────────────
  T('sum_1', 'Tudo bem por aí?', `
{primeiro_nome}, tudo bem por aí? Faz {dias_sem_uso} dias que você não aparece no Lyvo.

Correria acontece. Pra voltar sem esforço, você não precisa lembrar de tudo: manda um áudio com o que lembrar da semana e o Lyvo organiza.

{link_app}`),

  T('sum_2', 'Recomeçar com um só', `
{primeiro_nome}, lembrei de você 🙂

Controle financeiro não precisa ser perfeito. Precisa ser simples. E no Lyvo é: uma mensagem de 5 segundos por gasto.

Que tal recomeçar hoje com um só?
👉 *almoço 30*

{link_app}`),

  T('sum_3', 'Tudo guardado', `
{primeiro_nome}, seu Lyvo continua aqui, com tudo o que você registrou guardado e protegido na sua conta.

Às vezes é nesses dias sem olhar que o dinheiro escapa sem a gente perceber. 2 minutos hoje e você volta a enxergar o mês inteiro.

Quer ajuda pra reorganizar? Me responde aqui.`),

  T('sum_4', 'O que faltou?', `
{primeiro_nome}, posso te perguntar uma coisa? O que fez você parar de usar o Lyvo?

Faltou tempo, alguma função ou ficou complicado em algum ponto? Se for algo que eu consiga resolver, eu resolvo. Seu histórico continua salvo.`),

  // ── Renovação e pagamento ────────────────────────────────────────────────
  T('ren_aviso', 'Aviso de renovação', `
Oi, {primeiro_nome}! Só pra te avisar com antecedência: seu *{plano}* do Lyvo renova em *{vencimento}*, no valor de {preco_plano}.

No cartão, a renovação é automática e você não precisa fazer nada. Qualquer dúvida sobre seu plano, me chama aqui.`),

  T('ren_falhou', 'Pagamento não passou', `
{primeiro_nome}, a renovação do seu *{plano}* do Lyvo não foi confirmada. Normalmente é limite ou cartão vencido, acontece com todo mundo.

Seu acesso continua liberado até *{fim_carencia}*. Pra ver sua assinatura, entra em {link_gerenciar} com o e-mail da compra (área *Minhas compras*).

Se preferir, me chama aqui que eu resolvo com você.`),

  T('ren_falhou_2', 'Lembrete do pagamento', `
{primeiro_nome}, passando de novo porque não quero que você perca o acesso: o pagamento do Lyvo ainda está pendente e o acesso vai até *{fim_carencia}*.

Seus dados continuam guardados de qualquer jeito. Precisa de ajuda pra resolver? Me fala aqui.`),

  T('ren_ultimo', 'Último dia de acesso', `
{primeiro_nome}, aviso importante: seu acesso ao Lyvo pausa em *{fim_carencia}* se o pagamento não for confirmado.

Pra resolver: {link_gerenciar} (área *Minhas compras*), ou me chama aqui que eu te ajudo agora.`),

  // ── Plano vencido ────────────────────────────────────────────────────────
  T('venc_pausou', 'Acesso pausado', `
{primeiro_nome}, seu plano do Lyvo venceu e o acesso ficou pausado.

Pode ficar em paz: tudo o que você organizou continua guardado e protegido na sua conta.

Pra voltar de onde parou, leva 1 minuto:
{link_assinar}`),

  T('venc_3d', 'O que está ficando de fora', `
{primeiro_nome}, nesses dias sem o Lyvo, quanto saiu da conta sem você ver? 🤔

Com ele era só mandar *mercado 87* e pronto: tudo no lugar e a previsão do mês na mão.

Volta hoje e continua de onde parou: {link_assinar}`),

  T('venc_7d', 'Por que não renovou?', `
{primeiro_nome}, posso te perguntar uma coisa? O que fez você não renovar o Lyvo?

Foi preço, falta de tempo pra usar ou alguma coisa que faltou? Sua resposta me ajuda muito, e se for algo que eu consiga resolver, eu resolvo.`),

  T('venc_14d', 'Anual sem preocupação', `
{primeiro_nome}, uma ideia pra ter o controle sem pensar em renovação todo mês: o *plano anual*.

Sai *{preco_anual_mes}/mês*, menos de {preco_dia} por dia, e você esquece a renovação por um ano. Tudo o que você registrou continua lá.

{link_assinar}

7 dias de garantia: não gostou, devolvemos 100%.`),

  T('venc_30d', 'Porta aberta', `
{primeiro_nome}, última mensagem sobre isso, prometo.

Seu histórico no Lyvo continua guardado. Quando quiser voltar a ter dinheiro e agenda na palma da mão, é só entrar: {link_assinar}

Foi muito bom ter você aqui. 💚`),

  // ── Cancelou ─────────────────────────────────────────────────────────────
  T('canc_motivo', 'Entender o motivo', `
{primeiro_nome}, vi que você cancelou a renovação do Lyvo. Respeito totalmente, e seu acesso continua até *{vencimento}*.

Posso te perguntar o que pesou? Preço, falta de tempo ou alguma função que faltou?

Se for algo que eu consiga resolver, eu resolvo. E sua resposta me ajuda muito a melhorar.`),

  T('canc_fim', 'Acesso terminando', `
{primeiro_nome}, seu acesso ao Lyvo vai até *{vencimento}*. Depois disso, seus registros continuam guardados na sua conta.

Se mudar de ideia e quiser continuar sem interrupção, me chama aqui que eu te ajudo.`),

  // ── Acolhimento ──────────────────────────────────────────────────────────
  T('aco_50', '50 registros', `
{primeiro_nome}, você passou de *{lancamentos} registros* no Lyvo! 🎉

Isso é controle de verdade: você sabe pra onde vai cada real.

Obrigado por confiar no Lyvo. Tem ideia de melhoria? Me manda aqui, eu leio tudo.`),

  T('aco_1mes', '1 mês de Lyvo', `
{primeiro_nome}, 1 mês de Lyvo! 💚

Queria te agradecer e te ouvir: o que você mais gosta nele? E o que está faltando?

Sua resposta vem direto pra mim e ajuda a decidir as próximas melhorias.`),

  T('ind_pedido', 'Pedido de indicação', `
{primeiro_nome}, você é uma das pessoas que mais usam o Lyvo: *{lancamentos} registros*! Obrigado de verdade.

Conhece alguém que vive dizendo que o dinheiro some no fim do mês? Manda o seu link:
{link_indicacao}

Isso ajuda muito um app pequeno como o nosso a crescer.`),
];

export const DEFAULT_MESSAGING: MessagingConfig = {
  senderNumber: '',
  senderName: 'Thiago',
  dedupDays: 5,
  inactiveDays: 5,
  requireOptIn: false,
  templates: DEFAULT_TEMPLATES,
};

/** Junta a config salva com os padrões. Modelos das etapas antigas (antes das réguas) saem; etapas novas ganham o padrão. */
export function mergeMessaging(saved: Partial<MessagingConfig> | null | undefined): MessagingConfig {
  const base = { ...DEFAULT_MESSAGING, ...(saved || {}) } as MessagingConfig;
  const known = new Set(DEFAULT_TEMPLATES.map((t) => t.stage));
  const list = (Array.isArray(saved?.templates) ? saved!.templates! : []).filter((t) => known.has(t.stage));
  const missing = DEFAULT_TEMPLATES.filter((d) => !list.some((t) => t.stage === d.stage));
  const order = new Map(DEFAULT_TEMPLATES.map((t, i) => [t.stage, i]));
  return { ...base, inactiveDays: base.inactiveDays || 5, templates: [...list, ...missing].sort((a, b) => order.get(a.stage)! - order.get(b.stage)!) };
}

// ─── variáveis ──────────────────────────────────────────────────────────────
export const VARIABLES: { key: string; label: string }[] = [
  { key: 'primeiro_nome', label: 'Primeiro nome' },
  { key: 'nome', label: 'Nome completo' },
  { key: 'atendente', label: 'Seu nome (quem envia)' },
  { key: 'aparelho', label: 'iPhone / celular' },
  { key: 'plano', label: 'Plano do cliente' },
  { key: 'preco_plano', label: 'Preço do plano do cliente' },
  { key: 'preco_mensal', label: 'Preço do mensal' },
  { key: 'preco_anual', label: 'Preço do anual' },
  { key: 'preco_anual_mes', label: 'Anual dividido por 12' },
  { key: 'preco_dia', label: 'Anual por dia (arredondado para cima)' },
  { key: 'fim_trial', label: 'Fim do teste (relativo)' },
  { key: 'vencimento', label: 'Data de vencimento/renovação' },
  { key: 'fim_carencia', label: 'Fim da carência' },
  { key: 'lancamentos', label: 'Nº de registros' },
  { key: 'seus_registros', label: '“seus 23 registros”' },
  { key: 'seus_registros_cap', label: '“Seus 23 registros” (início de frase)' },
  { key: 'dias_sem_uso', label: 'Dias sem usar' },
  { key: 'link_app', label: 'Link do app (abre no chat)' },
  { key: 'link_instalar', label: 'Link que abre o passo a passo de instalar' },
  { key: 'link_assinar', label: 'Link que abre a escolha de plano' },
  { key: 'link_teste', label: 'Link pessoal de teste de 48 h' },
  { key: 'validade_teste', label: 'Validade do link de teste' },
  { key: 'link_gerenciar', label: 'Área do comprador (Lastlink)' },
  { key: 'link_pagamento', label: 'Link de pagamento pendente (Olimpo)' },
  { key: 'link_indicacao', label: 'Link de indicação' },
];

const APP_URL = 'https://meulyvo.com';
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateBR = (t: number | null | undefined) => (t ? new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');
function relDay(t: number | null | undefined, now: number): string {
  if (!t) return '';
  const startOf = (x: number) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const diff = Math.round((startOf(t) - startOf(now)) / DAY);
  const hh = new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `hoje às ${hh}`;
  if (diff === 1) return `amanhã às ${hh}`;
  if (diff === -1) return 'ontem';
  return `em ${dateBR(t)}`;
}

export interface Ctx {
  now: number;
  cfg: BillingConfig | null;
  messaging: MessagingConfig;
  /** assinatura Olimpo aguardando pagamento deste usuário, se houver */
  waitingSub?: Subscription | null;
  /** primeiro pagamento confirmado (ms) */
  firstPaidAt?: number | null;
  /** link de teste recém-gerado na fila (antes de o painel recarregar) */
  inviteLink?: string | null;
  inviteExpiresAt?: number | null;
}

export function buildVars(u: UserRow, ctx: Ctx): Record<string, string> {
  const plans = ctx.cfg?.plans || [];
  const monthly = plans.find((p) => p.interval === 'month');
  const annual = plans.find((p) => p.interval === 'year');
  const userPlan = plans.find((p) => p.id === (ctx.waitingSub?.planId || u.planId));
  const first = (u.name || '').trim().split(/\s+/)[0] || '';
  const regs = regsOf(u);
  const seus = regs > 0 ? `seus ${regs} registro${regs === 1 ? '' : 's'}` : 'sua conta';
  const inviteOk = u.invite && !u.invite.redeemedAt && (u.invite.expiresAt || 0) > ctx.now;
  const os = (u.mobileDevice || u.device)?.os;
  return {
    primeiro_nome: first ? first[0].toUpperCase() + first.slice(1).toLowerCase() : 'tudo bem',
    nome: u.name || '',
    atendente: ctx.messaging.senderName || 'a equipe',
    aparelho: os === 'ios' ? 'iPhone' : 'celular',
    plano: userPlan?.name || (u.planId === 'annual' ? 'Plano Anual' : u.planId === 'monthly' ? 'Plano Mensal' : 'Lyvo'),
    preco_plano: userPlan ? brl(userPlan.price) : '',
    preco_mensal: monthly ? brl(monthly.price) : '',
    preco_anual: annual ? brl(annual.price) : '',
    preco_anual_mes: annual ? brl(Math.floor((annual.price / 12) * 100) / 100) : '',
    preco_dia: annual ? brl(Math.ceil((annual.price / 365) * 100) / 100) : '',
    fim_trial: relDay(u.trialEndsAt, ctx.now),
    vencimento: dateBR(u.periodEnd),
    fim_carencia: dateBR(u.graceUntil || u.periodEnd),
    lancamentos: String(regs),
    seus_registros: seus,
    seus_registros_cap: seus[0].toUpperCase() + seus.slice(1),
    dias_sem_uso: u.lastActiveAt ? String(Math.max(1, Math.floor((ctx.now - u.lastActiveAt) / DAY))) : 'alguns',
    link_app: APP_URL,
    link_instalar: `${APP_URL}/?instalar=1`,
    link_assinar: `${APP_URL}/?assinar=1`,
    link_teste: ctx.inviteLink || (inviteOk ? u.invite!.link : ''),
    validade_teste: dateBR(ctx.inviteExpiresAt || (inviteOk ? u.invite!.expiresAt : null)),
    link_gerenciar: u.provider === 'lastlink' || !u.provider ? 'https://lastlink.com/app' : APP_URL,
    link_pagamento: ctx.waitingSub?.paymentLink || `${APP_URL}/?assinar=1`,
    link_indicacao: `${APP_URL}/?ref=${u.uid}`,
  };
}

export function render(body: string, vars: Record<string, string>): string {
  return body.replace(/\{([a-z_]+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/\n{3,}/g, '\n\n').trim();
}

/** Variáveis usadas no texto que ficaram vazias para este cliente (ex.: sem plano) */
export function missingVars(body: string, vars: Record<string, string>): string[] {
  const used = Array.from(new Set(Array.from(body.matchAll(/\{([a-z_]+)\}/g)).map((m) => m[1])));
  return used.filter((k) => !(k in vars) || !vars[k]);
}

export function phoneDigits(phone: string): string | null {
  let d = (phone || '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length < 10 || d.length > 11) return null;
  return '55' + d;
}

export const waLink = (phone: string, text: string) => {
  const p = phoneDigits(phone);
  return p ? `https://wa.me/${p}?text=${encodeURIComponent(text)}` : null;
};

// ─── quem está em qual régua ────────────────────────────────────────────────
interface Match { anchor: number; cycleStart: number; reason: string }
const fmtAgo = (t: number, now: number) => { const h = Math.max(1, Math.round((now - t) / H)); return h < 48 ? `${h} h` : `${Math.round(h / 24)} dias`; };

function matchJourney(j: JourneyId, u: UserRow, c: Ctx): Match | null {
  const now = c.now;
  const regs = regsOf(u);
  switch (j) {
    case 'renovacao': {
      if (u.status === 'past_due' && u.periodEnd) {
        return { anchor: u.periodEnd, cycleStart: u.periodEnd - 2 * DAY, reason: `Renovação não confirmada · acesso até ${dateBR(u.graceUntil || u.periodEnd)}` };
      }
      if (u.status === 'active' && u.periodEnd && u.periodEnd > now) {
        const win = (u.planId === 'annual' ? 7 : 3) * DAY;
        if (u.periodEnd - now < win) return { anchor: u.periodEnd - win, cycleStart: u.periodEnd - win - DAY, reason: `Renova em ${dateBR(u.periodEnd)} · ${u.planId === 'annual' ? 'anual' : 'mensal'}` };
      }
      return null;
    }
    case 'vencido': {
      if (u.status !== 'expired' || !u.everPaid) return null;
      const end = u.graceUntil || u.periodEnd;
      if (!end || now - end > 45 * DAY) return null;
      return { anchor: end, cycleStart: end - DAY, reason: `Venceu há ${fmtAgo(end, now)} · ${u.planId === 'annual' ? 'era anual' : u.planId === 'monthly' ? 'era mensal' : 'plano'}` };
    }
    case 'cancelou': {
      if (u.status !== 'canceled' || !u.periodEnd) return null;
      return { anchor: now - 1, cycleStart: u.periodEnd - 400 * DAY, reason: `Cancelou · acesso até ${dateBR(u.periodEnd)}` };
    }
    case 'boas_vindas': {
      if (!isPaying(u) || !c.firstPaidAt || now - c.firstPaidAt > 4 * DAY) return null;
      return { anchor: c.firstPaidAt, cycleStart: c.firstPaidAt - H, reason: `Assinou há ${fmtAgo(c.firstPaidAt, now)} · ${regs} registros · ${u.installed ? 'app instalado' : 'ainda pelo navegador'}` };
    }
    case 'carrinho': {
      if (u.everPaid || u.hasAccess || ['blocked', 'refunded'].includes(u.status) || u.invite?.redeemedAt) return null;
      const anchor = u.checkoutAt || u.createdAt;
      if (!anchor || now - anchor > 16 * DAY) return null;
      const what = u.checkoutAt ? `Abriu o pagamento${u.checkoutPlan ? ` (${u.checkoutPlan === 'annual' ? 'anual' : u.checkoutPlan === 'monthly' ? 'mensal' : u.checkoutPlan})` : ''}` : 'Criou a conta';
      return { anchor, cycleStart: anchor - H, reason: `${what} há ${fmtAgo(anchor, now)} e não comprou` };
    }
    case 'teste': {
      if (u.everPaid) return null;
      const redeemed = u.invite?.redeemedAt || null;
      if (u.status === 'trial') {
        const start = redeemed || u.createdAt || now;
        return { anchor: start, cycleStart: start - H, reason: `Em teste · termina ${relDay(u.trialEndsAt, now)} · ${regs} registros` };
      }
      if (u.status === 'trial_expired' && redeemed && u.trialEndsAt && now - u.trialEndsAt < 10 * DAY) {
        return { anchor: u.trialEndsAt, cycleStart: redeemed - H, reason: `Teste terminou ${dateBR(u.trialEndsAt)} · ${regs} registros` };
      }
      return null;
    }
    case 'sumido': {
      if (!(isPaying(u) || u.status === 'courtesy') || !u.lastActiveAt) return null;
      const idle = now - u.lastActiveAt;
      const startDays = c.messaging.inactiveDays || 5;
      if (idle < startDays * DAY) return null;
      return { anchor: u.lastActiveAt + startDays * DAY, cycleStart: u.lastActiveAt, reason: `Sem abrir o app há ${Math.floor(idle / DAY)} dias · ${regs} registros` };
    }
    case 'habito': {
      if (!isPaying(u) || !c.firstPaidAt || now - c.firstPaidAt > 23 * DAY) return null;
      return { anchor: c.firstPaidAt, cycleStart: c.firstPaidAt - H, reason: `Dia ${Math.floor((now - c.firstPaidAt) / DAY)} de assinatura · ${regs} registros` };
    }
    case 'acolhimento': {
      if (!(isPaying(u) || u.status === 'courtesy')) return null;
      return { anchor: 0, cycleStart: 0, reason: `${regs} registros${c.firstPaidAt ? ` · assinante há ${Math.floor((now - c.firstPaidAt) / DAY)} dias` : ''}` };
    }
    case 'indicacao': {
      if (u.status !== 'active' || regs < 30 || !u.createdAt || now - u.createdAt < 20 * DAY) return null;
      return { anchor: 0, cycleStart: now - 90 * DAY, reason: `${regs} registros · cliente engajado` };
    }
  }
  return null;
}

/** Chave do modelo a usar para esta pessoa nesta etapa (com a versão do aparelho, se houver). */
export function templateKey(step: Step, u: UserRow): string {
  return step.variants ? `${step.id}:${installVariant(u)}` : step.id;
}
export function variantLabel(key: string): string | null {
  const v = key.split(':')[1] as InstallVariant | undefined;
  return v ? INSTALL_VARIANT_LABEL[v] || v : null;
}

export interface Plan {
  journey: Journey;
  step: Step;
  key: string;
  reason: string;
  /** já pode enviar (senão, quando) */
  dueAt: number;
  due: boolean;
  /** posição na régua, para mostrar "3 de 8" */
  index: number;
  total: number;
  lastSentAt: number | null;
  skipped: number;
}

/** Próxima mensagem desta pessoa: a primeira régua (por prioridade) que ainda tem etapa pendente. */
export function planFor(u: UserRow, c: Ctx, log: MessageLogEntry[]): Plan | null {
  const mine = log.filter((l) => l.uid === u.uid);
  for (const j of JOURNEYS) {
    const m = matchJourney(j.id, u, c);
    if (!m) continue;
    const steps = STEPS.filter((s) => s.journey === j.id);
    const sentAt = (s: Step) => {
      const hits = mine.filter((l) => String(l.stage).split(':')[0] === s.id && (l.at || 0) >= m.cycleStart);
      return hits.length ? Math.max(...hits.map((l) => l.at || 0)) : null;
    };
    const sentTimes = steps.map(sentAt).filter((x): x is number => x != null);
    const lastSent = sentTimes.length ? Math.max(...sentTimes) : null;
    // pendentes: não enviadas neste ciclo e cuja condição vale agora
    const pending = steps.filter((s) => sentAt(s) == null && (!s.cond || s.cond(u, c)));
    if (!pending.length) continue;
    // quem atrasou não recebe tudo de uma vez: vai a etapa vencida mais recente; as anteriores ficam puladas
    const dueNow = pending.filter((s) => m.anchor + s.offsetH * H <= c.now);
    // acolhimento: marcos independentes, vai um de cada vez na ordem (nenhum é pulado)
    const step = !dueNow.length ? pending[0] : j.id === 'acolhimento' ? dueNow[0] : dueNow[dueNow.length - 1];
    const gap = (step.gapH ?? 18) * H;
    const dueAt = Math.max(m.anchor + step.offsetH * H, lastSent ? lastSent + gap : 0);
    const visible = steps.filter((s) => !s.cond || s.cond(u, c) || sentAt(s) != null);
    return {
      journey: j, step, key: templateKey(step, u), reason: m.reason, dueAt, due: dueAt <= c.now,
      index: Math.max(1, visible.indexOf(step) + 1), total: visible.length, lastSentAt: lastSent,
      skipped: dueNow.length && j.id !== 'acolhimento' ? dueNow.length - 1 : 0,
    };
  }
  return null;
}

/** compat com a ficha do cliente: etapa sugerida para esta pessoa (chave do modelo). */
export function matchStage(u: UserRow, ctx: Ctx, log: MessageLogEntry[] = []): { stage: string; reason: string } | null {
  const p = planFor(u, ctx, log);
  return p ? { stage: p.key, reason: p.reason } : null;
}

export interface QueueItem {
  user: UserRow;
  plan: Plan;
  /** chip da régua/etapa */
  stage: Stage;
  reason: string;
  template: Template | null;
  text: string;
  link: string | null;
  missing: string[];
  blockedBy: 'no_phone' | 'opt_out' | 'no_opt_in' | null;
  ctx: Ctx;
}

export function buildQueue(
  users: UserRow[], subs: Subscription[], events: BillingEvent[], log: MessageLogEntry[], ctx: Omit<Ctx, 'waitingSub' | 'firstPaidAt'>,
): { due: QueueItem[]; upcoming: QueueItem[] } {
  const now = ctx.now;
  const waitingByUid = new Map<string, Subscription>();
  subs.filter((s) => s.provider === 'olimpopay' && s.status === 'waiting' && s.uid && s.paymentLink).forEach((s) => {
    const created = (s as any).createdAt ?? s.startedAt ?? now;
    if (now - created < 3 * DAY) waitingByUid.set(s.uid!, s);
  });
  const firstPaid = new Map<string, number>();
  events.filter((e) => e.uid && e.revenue > 0 && !e.isTest).forEach((e) => {
    const t = e.occurredAt || 0;
    if (!firstPaid.has(e.uid!) || t < firstPaid.get(e.uid!)!) firstPaid.set(e.uid!, t);
  });

  const due: QueueItem[] = [];
  const upcoming: QueueItem[] = [];
  for (const u of users) {
    if (u.blocked || u.isAdmin) continue;
    const c: Ctx = { ...ctx, waitingSub: waitingByUid.get(u.uid) || null, firstPaidAt: firstPaid.get(u.uid) || null };
    const p = planFor(u, c, log);
    if (!p) continue;
    const tpl = ctx.messaging.templates.find((t) => t.stage === p.key && t.active) || null;
    const vars = buildVars(u, c);
    const text = tpl ? render(tpl.body, vars) : '';
    const blockedBy: QueueItem['blockedBy'] = !phoneDigits(u.phone) ? 'no_phone'
      : u.whatsappOptOut ? 'opt_out'
      : (!p.journey.transactional && ctx.messaging.requireOptIn && !u.whatsappOptIn) ? 'no_opt_in' : null;
    const item: QueueItem = {
      user: u, plan: p, stage: stageOf(p.key)!, reason: p.reason, template: tpl, text,
      link: tpl && !p.step.needsInvite ? waLink(u.phone, text) : null,
      missing: tpl ? missingVars(tpl.body, vars).filter((k) => !(p.step.needsInvite && (k === 'link_teste' || k === 'validade_teste'))) : [],
      blockedBy, ctx: c,
    };
    (p.due ? due : upcoming).push(item);
  }
  const order = new Map(JOURNEYS.map((j, i) => [j.id, i]));
  due.sort((a, b) => (order.get(a.plan.journey.id)! - order.get(b.plan.journey.id)!) || (a.plan.dueAt - b.plan.dueAt));
  upcoming.sort((a, b) => a.plan.dueAt - b.plan.dueAt);
  return { due, upcoming };
}

/** Conversão por régua: quem recebeu mensagem e pagou nos 7 dias seguintes. */
export function stageConversion(log: MessageLogEntry[], events: BillingEvent[]) {
  const pays = events.filter((e) => e.uid && e.revenue > 0 && !e.isTest);
  const out: Record<string, { sent: number; converted: number }> = {};
  for (const l of log) {
    const base = String(l.stage).split(':')[0];
    const k = STEP_BY_ID[base]?.journey || LEGACY[base]?.journey || base;
    out[k] = out[k] || { sent: 0, converted: 0 };
    out[k].sent++;
    if (pays.some((p) => p.uid === l.uid && (p.occurredAt || 0) > (l.at || 0) && (p.occurredAt || 0) - (l.at || 0) < 7 * DAY)) out[k].converted++;
  }
  return out;
}

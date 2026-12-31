// Canais de SUPORTE (reembolso, cancelamento, dúvidas). Não é canal do produto.
// ATENÇÃO: confirmar o número de suporte antes de publicar (hoje usa o número público do Lyvo).
export const SUPPORT_EMAIL = 'lyvo-suporte@googlegroups.com';
export const SUPPORT_WA = '5531993472729';
export const SUPPORT_WA_LABEL = '(31) 99347-2729';
export const supportWaLink = (text = 'Olá! Preciso de ajuda com minha assinatura do Lyvo.') =>
  `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(text)}`;

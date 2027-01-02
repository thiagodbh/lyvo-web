// Promoção de Ano Novo do plano anual (decisão do Thiago, 02/01/2027):
// de R$ 197,90 por R$ 149,90 até 31/01/2027. Na página, sempre pelo valor do mês (de R$ 16,49 por R$ 12,49/mês).
// Quem comprar na promoção renova por R$ 149,90 quando o anual virar renovação automática.
// Depois de 31/01 o "de/por" some sozinho, mas o PREÇO só volta se mudar na Lastlink (oferta CA05DE2CE),
// no admin → Planos e no FALLBACK_BILLING (components/Checkout.tsx) e no index.html.
export const ANNUAL_PROMO = {
  was: 197.9,
  until: new Date('2027-02-01T03:00:00Z'), // 31/01/2027 23:59 em Brasília
  untilLabel: 'até 31/01',
  name: 'Preço de Ano Novo',
};
export const monthOf = (annual: number) => Math.floor((annual / 12) * 100) / 100;
export function annualPromo(price: number) {
  const active = price < ANNUAL_PROMO.was - 0.01 && Date.now() < ANNUAL_PROMO.until.getTime();
  return { active, wasMonth: monthOf(ANNUAL_PROMO.was) };
}

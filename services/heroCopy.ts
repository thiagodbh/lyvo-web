// Subtítulo do topo da landing conforme o anúncio (utm_content), para a página continuar a conversa do anúncio.
// Textos tirados dos anúncios ativos na Meta em 31/12/2026. O index.html tem uma cópia (o topo aparece antes do JS):
// ao mudar aqui, mude lá também.
export const HERO_SUB_DEFAULT = 'Mande “gastei 42 no mercado” por texto, áudio ou foto. O Lyvo registra, organiza e mostra quanto ainda dá pra gastar até o fim do mês — junto com a sua agenda, sem conectar seu banco e sem baixar app.';

export const HERO_SUBS: [string, string][] = [
  ['sofa', 'Mande “paguei 80 na farmácia” num áudio, sem levantar do sofá. O Lyvo registra, organiza e mostra quanto ainda dá pra gastar até o fim do mês — junto com a sua agenda, sem conectar seu banco e sem baixar app.'],
  ['planilha', 'Nada de planilha pra preencher toda noite: mande “gastei 42 no mercado” por texto, áudio ou foto. O Lyvo registra, põe cada parcela na fatura certa e mostra quanto ainda dá pra gastar até o fim do mês — sem conectar seu banco e sem baixar app.'],
  ['caixa', 'Mande “gastei 342 no mercado” antes de a sacola chegar no carro, por texto, áudio ou foto. O Lyvo registra, organiza e mostra quanto ainda dá pra gastar até o fim do mês — sem conectar seu banco e sem baixar app.'],
  ['caderno', 'A meta de 2027 que leva 5 segundos: mande um áudio na hora do gasto. O Lyvo registra, organiza e mostra quanto ainda dá pra gastar até o fim do mês — sem fórmula, sem conectar seu banco e sem baixar app.'],
  ['meta2027', 'O dia 20 não precisa ser um susto: conte os gastos por texto, áudio ou foto e veja quanto ainda dá pra gastar antes de comprar, não depois — junto com a sua agenda, sem conectar seu banco e sem baixar app.'],
];

export function heroSubFor(utmContent: string | undefined | null): string {
  const c = (utmContent || '').toLowerCase();
  return HERO_SUBS.find(([k]) => c.includes(k))?.[1] || HERO_SUB_DEFAULT;
}

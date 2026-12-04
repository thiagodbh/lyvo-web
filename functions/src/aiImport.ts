// Importação de fatura de cartão / extrato bancário: a IA lê o PDF ou os prints e devolve os lançamentos.
// Quem decide o que entra é o app (revisão + anti-duplicidade); aqui só extraímos.
import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { GoogleGenAI, Type } from "@google/genai";
import { GEMINI_API_KEY, AI_MODEL, AI_PRICE, brParts } from "./ai";
import { hasAccess } from "./billing/engine";

const DAILY_IMPORTS = 15;
const MAX_FILES = 6;
const MAX_B64 = 14_000_000; // ~10 MB de arquivo
const MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

const db = () => admin.firestore();
const FV = admin.firestore.FieldValue;

const schema = {
  type: Type.OBJECT,
  properties: {
    docType: { type: Type.STRING, enum: ["CARD_INVOICE", "BANK_STATEMENT", "OTHER"] },
    issuer: { type: Type.STRING, description: "Banco ou emissor, ex.: Nubank, Itaú" },
    cardLast4: { type: Type.STRING, description: "Final do cartão, se aparecer" },
    dueDate: { type: Type.STRING, description: "Vencimento da fatura YYYY-MM-DD, ou vazio" },
    closingDate: { type: Type.STRING, description: "Fechamento da fatura YYYY-MM-DD, ou vazio" },
    total: { type: Type.NUMBER, description: "Total da fatura ou saldo final do extrato; 0 se não houver" },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          date: { type: Type.STRING, description: "YYYY-MM-DD" },
          description: { type: Type.STRING },
          amount: { type: Type.NUMBER, description: "Valor em reais, sempre positivo" },
          direction: { type: Type.STRING, enum: ["DEBIT", "CREDIT"] },
          kind: { type: Type.STRING, enum: ["PURCHASE", "INSTALLMENT", "FEE", "REFUND", "PAYMENT", "TRANSFER", "INCOME", "OTHER"] },
          installmentNumber: { type: Type.INTEGER, description: "Parcela atual (3 em 03/10); 0 se não for parcelado" },
          installmentTotal: { type: Type.INTEGER, description: "Total de parcelas (10 em 03/10); 0 se não for parcelado" },
          category: { type: Type.STRING },
        },
        required: ["date", "description", "amount", "direction", "kind", "installmentNumber", "installmentTotal", "category"],
      },
    },
  },
  required: ["docType", "issuer", "cardLast4", "dueDate", "closingDate", "total", "items"],
};

function prompt(kind: string, today: string, expense: string[], income: string[]) {
  return `Você extrai lançamentos de ${kind === "CARD" ? "faturas de cartão de crédito" : "extratos bancários"} brasileiros.
Hoje é ${today}. Leia TODAS as páginas/imagens e devolva cada lançamento uma única vez.

Regras:
- Copie a descrição como está no documento (sem a cidade no final, se houver). Não invente lançamentos.
- amount sempre positivo, em reais. Compra internacional: use o valor convertido em R$.
- Datas sem ano: deduza pelo período do documento (fatura que vence em janeiro tem compras de dezembro do ano anterior).
- Parcelado ("LOJA 03/10", "Parcela 3 de 10"): kind=INSTALLMENT, installmentNumber=3, installmentTotal=10; amount = valor da parcela.
- Fatura: compras = PURCHASE/DEBIT; IOF, anuidade, juros, multa, encargos = FEE/DEBIT; estorno/crédito de compra = REFUND/CREDIT;
  "pagamento recebido", "pagamento efetuado", "obrigado pelo pagamento" = PAYMENT/CREDIT.
- Extrato: entradas = CREDIT (salário, Pix recebido, TED recebida: INCOME ou TRANSFER), saídas = DEBIT.
  Pagamento de fatura de cartão no extrato = PAYMENT/DEBIT.
- Ignore linhas que não são lançamentos: saldo anterior, saldo do dia, subtotal, total, limite disponível, resumo, encargos previstos.
- Se o mesmo lançamento aparece em um resumo e no detalhe, conte só o detalhe.
- category: escolha a mais adequada desta lista de despesas: ${expense.join(", ") || "Outros"}; para entradas use: ${income.join(", ") || "Outros"}. Na dúvida, "Outros".
- docType=OTHER se não for fatura nem extrato.`;
}

export const aiImportStatement = onCall({ secrets: [GEMINI_API_KEY], timeoutSeconds: 180, memory: "1GiB" }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Faça login para importar.");
  const uid = req.auth.uid;
  const files = Array.isArray(req.data?.files) ? req.data.files : [];
  if (!files.length) throw new HttpsError("invalid-argument", "Envie o PDF ou as imagens da fatura.");
  if (files.length > MAX_FILES) throw new HttpsError("invalid-argument", `Envie no máximo ${MAX_FILES} arquivos por vez.`);
  let size = 0;
  for (const f of files) {
    if (!MIMES.includes(String(f?.mime))) throw new HttpsError("invalid-argument", "Formato não aceito. Use PDF, JPG ou PNG.");
    size += String(f?.data || "").length;
  }
  if (size > MAX_B64) throw new HttpsError("invalid-argument", "Arquivo grande demais. Envie até 10 MB.");

  const user = (await db().collection("users").doc(uid).get()).data();
  const isAdmin = req.auth.token?.admin === true;
  if (!isAdmin && !hasAccess(user)) throw new HttpsError("permission-denied", "Seu acesso expirou. Assine para importar faturas.");

  const { month, day } = brParts();
  const userUsageRef = db().doc(`aiUsage/${month}/users/${uid}`);
  const today = (await userUsageRef.get()).get(`imports.${day}`) || 0;
  if (!isAdmin && today >= DAILY_IMPORTS) throw new HttpsError("resource-exhausted", "Limite de importações de hoje atingido. Tente amanhã.");

  const kind = req.data?.kind === "ACCOUNT" ? "ACCOUNT" : "CARD";
  const list = (v: any) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 40)).slice(0, 40) : []);
  const parts: any[] = [{ text: prompt(kind, String(req.data?.today || "").slice(0, 10) || new Date().toISOString().slice(0, 10), list(req.data?.expenseCategories), list(req.data?.incomeCategories)) }];
  for (const f of files) parts.push({ inlineData: { mimeType: f.mime, data: String(f.data) } });

  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
  let response: any;
  try {
    response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, maxOutputTokens: 32768, thinkingConfig: { thinkingBudget: 0 } },
    });
  } catch (e: any) {
    console.error("aiImportStatement", e?.message || e);
    await db().doc(`aiUsage/${month}`).set({ errors: FV.increment(1) }, { merge: true }).catch(() => undefined);
    throw new HttpsError("unavailable", "Não consegui ler o arquivo agora. Tente de novo em instantes.");
  }

  // custo real pelos tokens cobrados (PDF e imagem contam como entrada)
  const um = response.usageMetadata || {};
  const inTok = Number(um.promptTokenCount || 0);
  const outTok = Number(um.candidatesTokenCount || 0) + Number(um.thoughtsTokenCount || 0);
  const costUsd = (inTok * AI_PRICE.inText + outTok * AI_PRICE.out) / 1e6;
  const inc = { calls: FV.increment(1), inTok: FV.increment(inTok), outTok: FV.increment(outTok), costUsd: FV.increment(costUsd), imports: FV.increment(1) };
  await Promise.all([
    db().doc(`aiUsage/${month}`).set({ ...inc, model: AI_MODEL, updatedAt: FV.serverTimestamp() }, { merge: true }),
    userUsageRef.set({ ...inc, uid, imports: { [day]: FV.increment(1) }, lastAt: FV.serverTimestamp() }, { merge: true }),
  ]).catch((e) => console.error("aiUsage", e));

  let parsed: any;
  try { parsed = JSON.parse(response.text ?? ""); } catch {
    throw new HttpsError("internal", "A leitura saiu incompleta. Se a fatura for muito longa, envie em partes (ex.: uma página por vez).");
  }
  const items = (Array.isArray(parsed.items) ? parsed.items : [])
    .filter((i: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(i?.date)) && Number(i?.amount) > 0)
    .slice(0, 600)
    .map((i: any) => ({
      date: String(i.date), description: String(i.description || "").trim().slice(0, 120), amount: Math.round(Number(i.amount) * 100) / 100,
      direction: i.direction === "CREDIT" ? "CREDIT" : "DEBIT", kind: String(i.kind || "OTHER"),
      installmentNumber: Number(i.installmentNumber) || 0, installmentTotal: Number(i.installmentTotal) || 0, category: String(i.category || "Outros").slice(0, 40),
    }));
  return {
    docType: parsed.docType || "OTHER", issuer: String(parsed.issuer || ""), cardLast4: String(parsed.cardLast4 || ""),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.dueDate)) ? parsed.dueDate : "",
    closingDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.closingDate)) ? parsed.closingDate : "",
    total: Number(parsed.total) || 0, items,
  };
});

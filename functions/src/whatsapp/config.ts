// WhatsApp Cloud API (oficial da Meta): segredos e constantes.
import { defineSecret } from "firebase-functions/params";

/** Token permanente do usuário de sistema (Business Manager → Usuários do sistema). */
export const WA_TOKEN = defineSecret("WA_TOKEN");
/** Chave secreta do app da Meta: confere que o webhook veio mesmo da Meta. */
export const WA_APP_SECRET = defineSecret("WA_APP_SECRET");
/** Senha que nós inventamos e colamos na Meta ao cadastrar o webhook. */
export const WA_VERIFY_TOKEN = defineSecret("WA_VERIFY_TOKEN");
/** ID do número no WhatsApp Manager (não é o telefone). */
export const WA_PHONE_ID = defineSecret("WA_PHONE_ID");

export const GRAPH = "https://graph.facebook.com/v23.0";
/** Número público do Lyvo no WhatsApp (só dígitos), usado no link wa.me do app. */
export const LYVO_WA_NUMBER = "5531993472729";
/** Limite de mensagens por usuário por dia (anti-abuso e anti-loop). */
export const WA_DAILY_LIMIT = 150;

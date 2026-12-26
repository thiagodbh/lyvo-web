// Validações do cadastro (as mesmas regras são repetidas nas regras do Firestore: firestore.rules → users create).

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

// DDDs em uso no Brasil (Anatel)
const DDDS = new Set([11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99]);

export const digits = (v: string) => (v || '').replace(/\D/g, '');

/** Celular brasileiro só com DDD + 9 dígitos (tira 55 e zeros à esquerda). */
export function normalizeBRMobile(v: string): string {
  let d = digits(v).replace(/^0+/, '');
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
  return d;
}

export function maskBRMobile(v: string): string {
  const d = normalizeBRMobile(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** null = válido; senão, a mensagem do erro. */
export function validateBRMobile(v: string): string | null {
  const d = normalizeBRMobile(v);
  if (!d) return 'Informe seu WhatsApp com DDD.';
  if (d.length !== 11) return 'Use DDD + 9 dígitos, por exemplo (31) 99123-4567.';
  if (!DDDS.has(Number(d.slice(0, 2)))) return 'Esse DDD não existe. Confira os dois primeiros números.';
  if (d[2] !== '9') return 'Celular precisa começar com 9 depois do DDD.';
  const n = d.slice(3);
  if (/^(\d)\1+$/.test(n) || '0123456789012345'.includes(n) || '9876543210987654'.includes(n)) return 'Esse número parece inválido. Confira seu WhatsApp.';
  return null;
}

export function validateName(v: string): string | null {
  const s = (v || '').trim();
  if (s.length < 2) return 'Informe seu nome.';
  if (!/[A-Za-zÀ-ÿ]/.test(s)) return 'Use letras no nome.';
  return null;
}

export function validateEmail(v: string): string | null {
  const s = (v || '').trim();
  if (!s) return 'Informe seu e-mail.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return 'Esse e-mail não parece válido.';
  return null;
}

export const PASSWORD_MIN = 6;
export function validatePassword(v: string): string | null {
  if (!v) return 'Crie uma senha.';
  if (v.length < PASSWORD_MIN) return `A senha precisa de pelo menos ${PASSWORD_MIN} caracteres.`;
  return null;
}

/** Erros do Firebase Auth em português, apontando o campo. */
export function authErrorToField(err: any): { field: 'email' | 'password' | 'form'; message: string } {
  const code = String(err?.code || '');
  if (code.includes('email-already-in-use')) return { field: 'email', message: 'Já existe uma conta com esse e-mail. Clique em "Entrar" abaixo.' };
  if (code.includes('invalid-email')) return { field: 'email', message: 'Esse e-mail não parece válido.' };
  if (code.includes('weak-password')) return { field: 'password', message: `A senha precisa de pelo menos ${PASSWORD_MIN} caracteres.` };
  if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('user-not-found')) return { field: 'form', message: 'E-mail ou senha incorretos.' };
  if (code.includes('too-many-requests')) return { field: 'form', message: 'Muitas tentativas. Espere um pouco e tente de novo.' };
  if (code.includes('network')) return { field: 'form', message: 'Sem conexão. Confira sua internet e tente de novo.' };
  if (code.includes('permission-denied')) return { field: 'form', message: 'Algum dado não passou na validação. Confira os campos e tente de novo.' };
  return { field: 'form', message: err?.message || 'Não deu certo. Tente de novo.' };
}

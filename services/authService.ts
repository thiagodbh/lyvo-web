// services/authService.ts
import type { User as FirebaseUser } from "firebase/auth";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, Timestamp } from "firebase/firestore";
import { attributionSnapshot } from "./metaPixel";

import { auth, db } from "./firebase";
import { getAcquisition } from "./acquisition";

export type User = { uid: string; email: string } | null;

export type SignUpProfile = {
  name?: string;
  phone?: string;
  birthDate?: string;
  city?: string;
  state?: string;
  gender?: string;
  profession?: string;
  income?: string;
  whatsappOptIn?: boolean;
};

const DEFAULT_TRIAL_DAYS = 3;

/** Dias de teste definidos no admin (Planos). 0 = sem teste (paga para entrar); teto 7, o mesmo das regras do Firestore. */
export async function getTrialDays(): Promise<number> {
  try {
    const s = await getDoc(doc(db, "config", "billing"));
    const n = Number(s.data()?.trialDays);
    if (Number.isFinite(n) && n >= 0) return Math.min(7, Math.round(n)); // 0 = sem teste grátis
  } catch { /* usa o padrão */ }
  return DEFAULT_TRIAL_DAYS;
}

function toUser(u: FirebaseUser | null): User {
  if (!u) return null;
  return { uid: u.uid, email: u.email ?? "" };
}

const clean = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Cria users/{uid} UMA vez, já com perfil + origem do cadastro.
 * Antes o doc era criado só com e-mail e o perfil nunca era gravado (bug que zerava o admin).
 */
async function ensureUserDoc(uid: string, email: string, profile?: SignUpProfile) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    // conta antiga sem perfil: completa só o que estiver vazio
    if (profile) {
      const cur = snap.data();
      const patch: Record<string, string> = {};
      (Object.keys(profile) as (keyof SignUpProfile)[]).forEach((k) => {
        if (typeof profile[k] !== 'string') return;
        const v = clean(profile[k]);
        if (v && !cur[k]) patch[k] = v;
      });
      if (Object.keys(patch).length) await setDoc(ref, patch, { merge: true });
    }
    return;
  }

  const trialDays = await getTrialDays();
  try {
  await setDoc(ref, {
    email: email.toLowerCase(),
    name: clean(profile?.name),
    phone: clean(profile?.phone, 30),
    birthDate: clean(profile?.birthDate, 10),
    city: clean(profile?.city),
    state: clean(profile?.state, 2).toUpperCase(),
    gender: clean(profile?.gender, 30),
    profession: clean(profile?.profession),
    income: clean(profile?.income, 30),
    acquisition: getAcquisition(),
    // _fbp, _fbc/fbclid, UTMs, URL de entrada e user agent (o IP fica só no servidor, em trackingProfiles)
    attribution: attributionSnapshot(),
    whatsappOptIn: profile?.whatsappOptIn === true,
    ...(profile?.whatsappOptIn === true ? { whatsappOptInAt: serverTimestamp() } : {}),
    active: false,
    plan: "trial",
    createdAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
    trialEndsAt: Timestamp.fromDate(new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000)),
  });
  } catch (e) {
    // O doc nasceu entre o getDoc e o setDoc (outra aba ou o checkUserAccess): grava só o perfil, sem mexer no teste.
    if (!(await getDoc(ref)).exists()) throw e;
    const p = profile || {};
    await setDoc(ref, {
      email: email.toLowerCase(),
      name: clean(p.name), phone: clean(p.phone, 30), city: clean(p.city), state: clean(p.state, 2).toUpperCase(),
      acquisition: getAcquisition(), attribution: attributionSnapshot(),
      whatsappOptIn: p.whatsappOptIn === true,
      ...(p.whatsappOptIn === true ? { whatsappOptInAt: serverTimestamp() } : {}),
    }, { merge: true });
  }
}

// Cadastro em andamento. O createUserWithEmailAndPassword avisa o onAuthStateChanged ANTES de o perfil ser gravado;
// quem reage ao login (App.tsx) espera esta promise para não criar o doc ao mesmo tempo (corrida que derrubava o cadastro).
let signUpInFlight: Promise<unknown> | null = null;
/** Resolve quando não há cadastro em andamento. Nunca rejeita: se o cadastro falhar, a tela segue. */
export function waitForSignUp(): Promise<void> {
  const p = signUpInFlight;
  return p ? p.then(() => undefined, () => undefined) : Promise.resolve();
}

class FirebaseAuthService {
  onChange(callback: (u: User) => void) {
    return onAuthStateChanged(auth, (fbUser) => callback(toUser(fbUser)));
  }

  getCurrentUser(): User {
    return toUser(auth.currentUser);
  }

  async signUp(email: string, password: string, profile?: SignUpProfile): Promise<User> {
    const run = (async () => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await ensureUserDoc(cred.user.uid, cred.user.email ?? email, profile);
      return toUser(cred.user);
    })();
    signUpInFlight = run; // atribuído antes de qualquer aviso do Auth (que só chega depois do primeiro await)
    try { return await run; } finally { if (signUpInFlight === run) signUpInFlight = null; }
  }

  async signIn(email: string, password: string): Promise<User> {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await ensureUserDoc(cred.user.uid, cred.user.email ?? email);
    return toUser(cred.user);
  }

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email.trim());
  }

  async signOut(): Promise<void> {
    await firebaseSignOut(auth);
  }
}

export const authService = new FirebaseAuthService();

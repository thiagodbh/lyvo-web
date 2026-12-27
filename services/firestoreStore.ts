// services/firestoreStore.ts
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  Timestamp,
  deleteDoc,
  doc,
  updateDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { dueCardCharges, isSubscription, activeIn, chargeId } from "./subscriptions";
import { Goal, applyEntry, emojiFor } from "./goals";

/** Como o saldo do topo de Finanças é calculado. */
export type BalancePrefs = {
  /** accumulated: soma os meses; monthly: cada mês começa do zero (resultado do mês) */
  mode: "accumulated" | "monthly";
  /** "YYYY-MM": o acumulado só conta a partir deste mês (recomeçar do zero) */
  startMonth?: string | null;
};

import {
  Transaction,
  FixedBill,
  CreditCard,
  Forecast,
  BudgetLimit,
  CalendarEvent,
  CalendarConnection,
  CalendarCategory,
} from "../types";

import { db, auth } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";

// Parses a date string (YYYY-MM-DD or ISO) as local time to avoid UTC midnight timezone shift
function parseDate(dateStr: string): Date {
  const d = dateStr.split('T')[0]; // strip time if present → YYYY-MM-DD
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day, 12, 0, 0); // local noon, avoids DST edge cases
}

const DEFAULT_CREDIT_CARDS: Omit<CreditCard, "id">[] = [
  {
    name: "Nubank",
    limit: 5000,
    dueDay: 10,
    bestPurchaseDay: 3,
    color: "bg-purple-600",
    brand: "mastercard",
    paidInvoices: [],
  },
  {
    name: "Inter",
    limit: 3000,
    dueDay: 15,
    bestPurchaseDay: 8,
    color: "bg-orange-500",
    brand: "mastercard",
    paidInvoices: [],
  },
];

const DEFAULT_BUDGET_LIMITS: Omit<BudgetLimit, "id">[] = [
  { category: "Alimentação", monthlyLimit: 800.0, spent: 0 },
  { category: "Moradia", monthlyLimit: 2000.0, spent: 0 },
  { category: "Transporte", monthlyLimit: 300.0, spent: 0 },
  { category: "Lazer", monthlyLimit: 400.0, spent: 0 },
  { category: "Saúde", monthlyLimit: 500.0, spent: 0 },
  { category: "Outros", monthlyLimit: 200.0, spent: 0 },
];

type Unsub = () => void;

class FirestoreStore {
  transactions: Transaction[] = [];
  fixedBills: FixedBill[] = [];
  creditCards: CreditCard[] = [];
  forecasts: Forecast[] = [];
  budgetLimits: BudgetLimit[] = [];
  events: CalendarEvent[] = [];
  calendarConnections: CalendarConnection[] = [];
  categories: CalendarCategory[] = [];
  goals: Goal[] = [];

  private uid: string | null = null;
  private unsubs: Unsub[] = [];
  private seeded = false;

  setUser(uid: string | null) {
  if (!uid) {
    this.clearUser();
    return;
  }

  if (this.uid === uid) return;

  this.clearUser(); // limpa arrays + subscriptions
  this.uid = uid;
  this.startSubscriptions();
  this.seedDefaultsOnce().catch(() => {});
}


  clearUser() {
    this.uid = null;
    this.clearSubscriptions();
    this.transactions = [];
    this.fixedBills = [];
    this.creditCards = [];
    this.forecasts = [];
    this.budgetLimits = [];
    this.events = [];
    this.calendarConnections = [];
    this.categories = [];
    this.goals = [];
    this.seeded = false;
  }

  private clearSubscriptions() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
  }

  private col(name: string) {
    return collection(db, name);
  }

  private qByUid(name: string) {
    if (!this.uid) return null;
    return query(this.col(name), where("uid", "==", this.uid));
  }

  balancePrefs: BalancePrefs = { mode: "accumulated", startMonth: null };

  async setBalancePrefs(p: BalancePrefs) {
    if (!this.uid) return;
    this.balancePrefs = p;
    window.dispatchEvent(new Event("lyvo:data-changed"));
    await setDoc(doc(db, "users", this.uid), { balancePrefs: { mode: p.mode, startMonth: p.startMonth || null } }, { merge: true });
  }

  private startSubscriptions() {
    if (!this.uid) return;

    // preferências do saldo ficam no documento do usuário (valem em qualquer aparelho)
    this.unsubs.push(onSnapshot(doc(db, "users", this.uid), (snap) => {
      const p = (snap.data() as any)?.balancePrefs;
      this.balancePrefs = { mode: p?.mode === "monthly" ? "monthly" : "accumulated", startMonth: p?.startMonth || null };
      window.dispatchEvent(new Event("lyvo:data-changed"));
    }, () => {}));

    const bind = <T>(colName: string, assign: (items: T[]) => void) => {
      const q = this.qByUid(colName);
      if (!q) return;
      const unsub = onSnapshot(q, (snap) => {
  const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as T[];
  assign(items);

  // força o React a atualizar quando o Firestore atualizar
  window.dispatchEvent(new Event("lyvo:data-changed"));
});
      this.unsubs.push(unsub);
    };

    bind<Transaction>("transactions", (items) => {
      this.transactions = items.sort(
        (a: any, b: any) => parseDate(b.date).getTime() - parseDate(a.date).getTime()
      );
      this.markLoaded("transactions");
    });

    bind<FixedBill>("fixedBills", (items) => { this.fixedBills = items; this.markLoaded("fixedBills"); });
    bind<CreditCard>("creditCards", (items) => { this.creditCards = items; this.markLoaded("creditCards"); });
    bind<Forecast>("forecasts", (items) => (this.forecasts = items));
    bind<BudgetLimit>("budgetLimits", (items) => (this.budgetLimits = items));
    bind<CalendarEvent>("events", (items) => (this.events = items));
    bind<CalendarConnection>("calendarConnections", (items) => (this.calendarConnections = items));
    bind<CalendarCategory>("calendarCategories", (items) => (this.categories = items));
    bind<Goal>("goals", (items) => (this.goals = items.map((g: any) => ({ ...g, entries: g.entries || [], saved: Number(g.saved) || 0, target: Number(g.target) || 0 }))));
  }

  private async seedDefaultsOnce() {
    if (!this.uid || this.seeded) return;
    this.seeded = true;

    // seed credit cards if empty
    const ccSnap = await getDocs(this.qByUid("creditCards")!);
    if (ccSnap.empty) {
      for (const card of DEFAULT_CREDIT_CARDS) {
        await addDoc(this.col("creditCards"), { ...card, uid: this.uid, createdAt: Timestamp.now() });
      }
    }

    // seed budget limits if empty
    const blSnap = await getDocs(this.qByUid("budgetLimits")!);
    if (blSnap.empty) {
      for (const lim of DEFAULT_BUDGET_LIMITS) {
        await addDoc(this.col("budgetLimits"), { ...lim, uid: this.uid, createdAt: Timestamp.now() });
      }
    }
  }

  // ---------------- TRANSAÇÕES ----------------

  getTransactionsByMonth(month: number, year: number) {
    return this.transactions
      .filter((t) => {
        const d = parseDate(t.date);
        return d.getMonth() === month && d.getFullYear() === year && !(t as any).relatedCardId;
      })
      .sort((a, b) => parseDate(b.date).getTime() - parseDate(a.date).getTime());
  }

  calculateBalances(month: number, year: number) {
    const safeVal = (v: any) => (isNaN(Number(v)) ? 0 : Number(v) || 0);
    const monthTransactions = this.getTransactionsByMonth(month, year);
    const income = monthTransactions
      .filter((t) => t.type === "INCOME")
      .reduce((sum, t) => sum + safeVal(t.value), 0);
    const expense = monthTransactions
      .filter((t) => t.type === "EXPENSE")
      .reduce((sum, t) => sum + safeVal(t.value), 0);

    const prefs = this.balancePrefs;
    if (prefs.mode === "monthly") return { income, expense, balance: income - expense };

    // acumulado ATÉ o fim do mês escolhido. Mês futuro: mostra o saldo de hoje (o futuro ainda não aconteceu).
    const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;
    const now = new Date();
    const selected = key(year, month), current = key(now.getFullYear(), now.getMonth());
    const cutoff = selected < current ? selected : current;
    // recomeço só vale do mês de recomeço em diante; meses anteriores mantêm o histórico
    const start = prefs.startMonth && selected >= prefs.startMonth ? prefs.startMonth : "";
    const monthOf = (t: Transaction) => {
      const d = parseDate(t.date);
      return key(d.getFullYear(), d.getMonth());
    };
    const inRange = this.transactions.filter((t: any) => {
      if (t.relatedCardId) return false;
      const k = monthOf(t);
      return k <= cutoff && (!start || k >= start);
    });
    const totalIncome = inRange.filter((t) => t.type === "INCOME").reduce((sum, t) => sum + safeVal(t.value), 0);
    const totalExpense = inRange.filter((t) => t.type === "EXPENSE").reduce((sum, t) => sum + safeVal(t.value), 0);

    return { income, expense, balance: totalIncome - totalExpense };
  }

  private calculateBillingMonth(dateStr: string, cardId: string): string {
    const card = this.creditCards.find((c) => c.id === cardId);
    if (!card) return "";
    const d = parseDate(dateStr);
    const day = d.getDate();
    const billingDate = new Date(d.getFullYear(), d.getMonth(), 1);

    if (day >= card.bestPurchaseDay) billingDate.setMonth(billingDate.getMonth() + 1);

    return `${billingDate.getFullYear()}-${String(billingDate.getMonth() + 1).padStart(2, "0")}`;
  }

  async addTransaction(t: Omit<Transaction, "id">, installments: number = 1) {
    if (!this.uid) return null;

    // cartão (parcelado)
    if ((t as any).relatedCardId) {
      const baseDate = parseDate(t.date);
      const valPerInstallment = t.value / installments;

      for (let i = 0; i < installments; i++) {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + i, baseDate.getDate(), 12, 0, 0);
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const billingMonth = this.calculateBillingMonth(dateStr, (t as any).relatedCardId);

        await addDoc(this.col("transactions"), {
          ...t,
          uid: this.uid,
          value: valPerInstallment,
          description: installments > 1 ? `${t.description} (${i + 1}/${installments})` : t.description,
          date: dateStr,
          billingMonth,
          createdAt: Timestamp.now(),
        });
      }
      return null;
    }

    const ref = await addDoc(this.col("transactions"), {
      ...t,
      uid: this.uid,
      createdAt: Timestamp.now(),
    });

    // atualizar spent (opcional, igual ao mock)
    if (t.type === "EXPENSE") {
      const budget = this.budgetLimits.find((b) => b.category === t.category);
      if (budget) {
        await updateDoc(doc(db, "budgetLimits", budget.id), {
          spent: (budget.spent || 0) + t.value,
        });
      }
    }

    return { ...(t as any), id: ref.id } as Transaction;
  }

  // --- METAS (caixinhas) ---
  async addGoal(g: { name: string; target: number; deadline?: string | null; emoji?: string; initial?: number }) {
    if (!this.uid) return null;
    const base: Goal = { id: '', name: g.name.trim(), emoji: g.emoji || emojiFor(g.name), target: g.target, saved: 0, deadline: g.deadline || null, entries: [], completedAt: null };
    const withInitial = g.initial && g.initial > 0 ? applyEntry(base, g.initial, 'Já guardado') : base;
    const { id, ...data } = withInitial;
    const ref = await addDoc(this.col("goals"), { ...data, uid: this.uid, createdAt: new Date().toISOString() });
    return ref.id;
  }

  async updateGoal(id: string, patch: Partial<Pick<Goal, "name" | "emoji" | "target" | "deadline">>) {
    const cur = this.goals.find((g) => g.id === id);
    const next: any = { ...patch };
    // mudar o alvo pode bater (ou desfazer) a meta
    if (cur && patch.target !== undefined) next.completedAt = cur.saved >= patch.target && patch.target > 0 ? (cur.completedAt || new Date().toISOString()) : null;
    await updateDoc(doc(db, "goals", id), next);
  }

  /** Guardar (amount > 0) ou retirar (amount < 0). Devolve a meta como ficou. */
  async moveGoal(id: string, amount: number, note = "") {
    const cur = this.goals.find((g) => g.id === id);
    if (!cur) return null;
    const next = applyEntry(cur, amount, note);
    await updateDoc(doc(db, "goals", id), { saved: next.saved, entries: next.entries, completedAt: next.completedAt ?? null });
    return next;
  }

  async deleteGoal(id: string) {
    await deleteDoc(doc(db, "goals", id));
  }

  /** Executa um plano de "zerar dados" (services/resetData). Lotes de 400 operações. */
  async applyResetPlan(plan: { delete: { col: string; id: string }[]; update: { col: string; id: string; data: Record<string, any> }[] }) {
    if (!this.uid) return;
    const ops = [...plan.update.map((u) => ({ kind: 'u' as const, ...u })), ...plan.delete.map((d) => ({ kind: 'd' as const, ...d, data: {} }))];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((o) => (o.kind === 'd' ? batch.delete(doc(db, o.col, o.id)) : batch.update(doc(db, o.col, o.id), o.data)));
      await batch.commit();
    }
  }

  /** Grava os lançamentos de uma importação de fatura/extrato de uma vez (lotes de 400). Devolve os ids, para desfazer. */
  async importTransactions(items: Record<string, any>[]): Promise<string[]> {
    if (!this.uid || !items.length) return [];
    const ids: string[] = [];
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const t of items.slice(i, i + 400)) {
        const ref = doc(this.col("transactions"));
        batch.set(ref, { ...t, uid: this.uid, createdAt: Timestamp.now() });
        ids.push(ref.id);
      }
      await batch.commit();
    }
    return ids;
  }

  /** Desfaz uma importação recém-feita. */
  async undoImport(ids: string[]) {
    for (let i = 0; i < ids.length; i += 400) {
      const batch = writeBatch(db);
      ids.slice(i, i + 400).forEach((id) => batch.delete(doc(db, "transactions", id)));
      await batch.commit();
    }
  }

  async deleteTransaction(id: string) {
    const t: any = this.transactions.find((x) => x.id === id);
    // cobrança de assinatura apagada à mão: marca o mês como pulado para não ser recriada
    if (t?.subscriptionId && t?.subscriptionMonth) {
      const b = this.fixedBills.find((x) => x.id === t.subscriptionId);
      if (b && !(b.skippedMonths || []).includes(t.subscriptionMonth)) {
        await updateDoc(doc(db, "fixedBills", b.id), { skippedMonths: [...(b.skippedMonths || []), t.subscriptionMonth] });
      }
    }
    await deleteDoc(doc(db, "transactions", id));
  }

  async updateTransaction(id: string, data: Partial<Transaction>) {
    // recalcula billingMonth se mexer em date e for transação de cartão
    const current = this.transactions.find((t) => t.id === id);
    const patch: any = { ...data };

    if (current && (current as any).relatedCardId && data.date) {
      patch.billingMonth = this.calculateBillingMonth(data.date, (current as any).relatedCardId);
    }

    await updateDoc(doc(db, "transactions", id), patch);
    return { ...(current as any), ...patch } as Transaction;
  }

  // ---------------- FIXED BILLS ----------------

  // ─── assinaturas ───────────────────────────────────────────────────────────
  private loadedCols = new Set<string>();
  private chargeTimer: any = null;
  private creatingCharges = new Set<string>();

  private markLoaded(col: string) {
    this.loadedCols.add(col);
    // só gera cobranças com os três conjuntos carregados (senão acharia que nada existe e duplicaria)
    if (["transactions", "fixedBills", "creditCards"].every((c) => this.loadedCols.has(c))) {
      clearTimeout(this.chargeTimer);
      this.chargeTimer = setTimeout(() => this.ensureSubscriptionCharges().catch((e) => console.error("assinaturas", e)), 1500);
    }
  }

  /** Lança na fatura as cobranças de assinatura no cartão que já venceram e ainda não existem. Id fixo = nunca duplica. */
  async ensureSubscriptionCharges() {
    if (!this.uid) return;
    const pending = dueCardCharges(this.fixedBills, this.creditCards, this.transactions, new Date())
      .filter((p) => !this.creatingCharges.has(p.id));
    for (const p of pending) {
      this.creatingCharges.add(p.id);
      try {
        await setDoc(doc(db, "transactions", p.id), { ...p.data, uid: this.uid, createdAt: Timestamp.now() });
      } finally {
        this.creatingCharges.delete(p.id);
      }
    }
  }

  /** Assinaturas ativas no mês (para o painel). */
  getSubscriptionsByMonth(month: number, year: number) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    return this.fixedBills.filter((b) => isSubscription(b) && activeIn(b, key)).map((b) => this.billForMonth(b, key));
  }

  /** Lançamento que a assinatura de cartão gerou naquele mês, se já foi cobrada. */
  getSubscriptionCharge(billId: string, monthKey: string) {
    return this.transactions.find((t) => t.id === chargeId(billId, monthKey));
  }

  async addSubscription(data: { name: string; baseValue: number; category: string; dueDay: number; startMonth: string; paymentMethod: "PIX" | "CARD"; cardId?: string | null; frequency: "MONTHLY" | "YEARLY" }) {
    if (!this.uid) return null;
    const ref = await addDoc(this.col("fixedBills"), {
      ...data, kind: "SUBSCRIPTION", isRecurring: true, cardId: data.paymentMethod === "CARD" ? data.cardId || null : null,
      paidMonths: [], skippedMonths: [], uid: this.uid, createdAt: Timestamp.now(),
    });
    this.ensureSubscriptionCharges().catch(() => {});
    return ref.id;
  }

  async updateSubscription(id: string, data: Partial<FixedBill>) {
    const patch: any = { ...data };
    if (patch.paymentMethod === "PIX") patch.cardId = null;
    await updateDoc(doc(db, "fixedBills", id), patch);
    this.ensureSubscriptionCharges().catch(() => {});
  }

  /** Cancela: para de cobrar a partir do próximo mês (o deste mês, se já foi cobrado, fica). */
  async cancelSubscription(id: string) {
    const b = this.fixedBills.find((x) => x.id === id);
    if (!b) return;
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const chargedThisMonth = !!this.getSubscriptionCharge(id, key) || (b.paidMonths || []).includes(key);
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    const endedAt = chargedThisMonth ? key : prevKey;
    await updateDoc(doc(db, "fixedBills", id), { endedAt: endedAt < b.startMonth ? b.startMonth : endedAt, ...(endedAt < b.startMonth ? { skippedMonths: [...(b.skippedMonths || []), b.startMonth] } : {}) });
  }

  getFixedBillsByMonth(month: number, year: number) {
    const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    return this.fixedBills.filter((bill) => !isSubscription(bill)).filter((bill) => {
      if (currentMonthStr < bill.startMonth) return false;
      if ((bill as any).endedAt && currentMonthStr > (bill as any).endedAt) return false;
      if (bill.skippedMonths.includes(currentMonthStr)) return false;
      return true;
    }).map((bill) => this.billForMonth(bill, currentMonthStr));
  }

  /** A conta como ela é naquele mês: valores base + ajuste feito só para o mês, se houver. */
  billForMonth(bill: FixedBill, monthKey: string): FixedBill {
    const o = bill.overrides?.[monthKey];
    return o ? { ...bill, ...o } : bill;
  }

  async addFixedBill(
    bill: Omit<FixedBill, "id" | "paidMonths" | "skippedMonths" | "startMonth">,
    month: number,
    year: number
  ) {
    if (!this.uid) return null;
    const startMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;

    const newBill: Omit<FixedBill, "id"> = {
      ...(bill as any),
      startMonth: startMonthStr,
      paidMonths: [],
      skippedMonths: [],
    };

    const ref = await addDoc(this.col("fixedBills"), {
      ...newBill,
      uid: this.uid,
      createdAt: Timestamp.now(),
    });
// update otimista (evita “só aparece na segunda”)


    return { ...(newBill as any), id: ref.id } as FixedBill;
  }

  async toggleFixedBillStatus(id: string, month: number, year: number) {
    const raw = this.fixedBills.find((b) => b.id === id);
    if (!raw) return;

    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    const bill = this.billForMonth(raw, key);
    const isPaid = bill.paidMonths.includes(key);

    if (!isPaid) {
      await updateDoc(doc(db, "fixedBills", id), { paidMonths: [...bill.paidMonths, key] });

      await this.addTransaction({
        type: "EXPENSE",
        value: bill.baseValue,
        description: `Pagamento: ${bill.name}`,
        category: bill.category,
        date: new Date(year, month, bill.dueDay).toISOString(),
      } as any);
    } else {
      await updateDoc(doc(db, "fixedBills", id), { paidMonths: bill.paidMonths.filter((m) => m !== key) });

      const descs = [`Pagamento: ${bill.name}`, `Pagamento: ${raw.name}`];
      const trans = this.transactions.find(
        (t) => descs.includes(t.description) && parseDate(t.date).getMonth() === month && parseDate(t.date).getFullYear() === year
      );
      if (trans) await this.deleteTransaction(trans.id);
    }
  }

  async deleteFixedBill(
  id: string,
  mode: "ONLY_THIS" | "ALL_FUTURE",
  month: number,
  year: number
) {
  const bill = this.fixedBills.find((b) => b.id === id);
  if (!bill) return;

  const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;

  if (mode === "ALL_FUTURE") {
    // encerra a recorrência no mês ANTERIOR ao atual
    const [yy, mm] = currentMonthStr.split("-").map(Number);
    const prev = new Date(yy, mm - 2, 1);
    const endMonth = `${prev.getFullYear()}-${String(
      prev.getMonth() + 1
    ).padStart(2, "0")}`;

    await updateDoc(doc(db, "fixedBills", id), {
      endedAt: endMonth,
    });
  } else {
    const skipped = bill.skippedMonths.includes(currentMonthStr)
      ? bill.skippedMonths
      : [...bill.skippedMonths, currentMonthStr];

    await updateDoc(doc(db, "fixedBills", id), {
      skippedMonths: skipped,
    });
  }
}


  // ---------------- FORECASTS ----------------

  getForecastsByMonth(month: number, year: number) {
    const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    return this.forecasts.filter((f) => {
      if (currentMonthStr < f.startMonth) return false;
      if (!f.isRecurring && currentMonthStr !== f.startMonth) return false;
      if (f.skippedMonths.includes(currentMonthStr)) return false;
      if ((f as any).endedAt && currentMonthStr >= (f as any).endedAt) return false;
      return true;
    });
  }

  async addForecast(
    f: Omit<Forecast, "id" | "status" | "startMonth" | "skippedMonths">,
    month: number,
    year: number
  ) {
    if (!this.uid) return null;
    const startMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;

    const newF: Omit<Forecast, "id"> = {
      ...(f as any),
      status: "PENDING",
      startMonth: startMonthStr,
      skippedMonths: [],
    };

    const ref = await addDoc(this.col("forecasts"), {
      ...newF,
      uid: this.uid,
      createdAt: Timestamp.now(),
    });

    return { ...(newF as any), id: ref.id } as Forecast;
  }

  async updateForecast(id: string, data: Partial<Omit<Forecast, "id">>) {
    await updateDoc(doc(db, "forecasts", id), data as any);
  }

  async deleteForecast(id: string, mode: "ONLY_THIS" | "ALL_FUTURE", month: number, year: number) {
    const f = this.forecasts.find((x) => x.id === id);
    if (!f) return;

    const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;

    if (mode === "ALL_FUTURE") {
      await updateDoc(doc(db, "forecasts", id), { endedAt: currentMonthStr } as any);
    } else {
      const skipped = f.skippedMonths.includes(currentMonthStr) ? f.skippedMonths : [...f.skippedMonths, currentMonthStr];
      await updateDoc(doc(db, "forecasts", id), { skippedMonths: skipped } as any);
    }
  }

  async confirmForecast(id: string, month: number, year: number) {
    const f = this.forecasts.find((x) => x.id === id);
    if (!f) return;

    const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    if (!f.skippedMonths.includes(currentMonthStr)) {
      await updateDoc(doc(db, "forecasts", id), { skippedMonths: [...f.skippedMonths, currentMonthStr] } as any);
    }

    await this.addTransaction({
      type: f.type === "EXPECTED_INCOME" ? "INCOME" : "EXPENSE",
      value: f.value,
      description: f.description,
      category: (f as any).category || "Outros",
      date: new Date(year, month, new Date().getDate()).toISOString(),
    } as any);
  }

  // ---------------- BUDGET LIMITS ----------------
// ---------------- BUDGET LIMITS ----------------

  /**
   * Calcula o gasto total de uma categoria somando:
   * 1. Transações de despesa (EXPENSE) que não são de cartão.
   * 2. Transações vinculadas a cartões de crédito.
   * Nota: Contas fixas pagas geram uma transação de despesa automaticamente, 
   * então já estão incluídas no item 1.
   */
  calculateTotalSpentByCategory(category: string, month: number, year: number) {
    const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;

    return this.transactions
      .filter((t) => {
        const d = parseDate(t.date);

        // Critério 1: Mesma categoria
        const isSameCategory = t.category === category;

        // Critério 2: É uma despesa
        const isExpense = t.type === "EXPENSE";

        // Critério 3: Pertence ao mês selecionado
        // Para transações de cartão, usamos o billingMonth (fatura)
        // Para transações normais, usamos a data real
        const isInMonth = (t as any).relatedCardId 
          ? (t as any).billingMonth === monthStr
          : d.getMonth() === month && d.getFullYear() === year;

        return isSameCategory && isExpense && isInMonth;
      })
      .reduce((acc, t) => acc + (Number(t.value) || 0), 0);
  }
  async addBudgetLimit(category: string, monthlyLimit: number) {
    if (!this.uid) return null;
    const newLimit: Omit<BudgetLimit, "id"> = { category, monthlyLimit, spent: 0 };
    const ref = await addDoc(this.col("budgetLimits"), { ...newLimit, uid: this.uid, createdAt: Timestamp.now() });
    return { ...(newLimit as any), id: ref.id } as BudgetLimit;
  }

  async updateBudgetLimit(id: string, category: string, monthlyLimit: number) {
    await updateDoc(doc(db, "budgetLimits", id), { category, monthlyLimit } as any);
  }
  // Método para excluir categoria (necessário para o novo botão da lixeira)
  async deleteBudgetLimit(id: string) {
    if (!this.uid) return;
    await deleteDoc(doc(db, "budgetLimits", id));
  }

  // Método para edição cirúrgica de Contas Fixas
  async updateFixedBill(id: string, data: any, mode: 'ONLY_THIS' | 'ALL_FUTURE', month: number, year: number) {
    if (!this.uid) return;
    const bill = this.fixedBills.find(b => b.id === id);
    if (!bill) return;

    if (mode === 'ONLY_THIS') {
      // Guarda um ajuste só para este mês: a conta continua na lista (paga ou a pagar) e os outros meses não mudam.
      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      const before = this.billForMonth(bill, key);
      const patch = { name: data.name, baseValue: Number(data.baseValue), dueDay: Number(data.dueDay), category: data.category };
      await updateDoc(doc(db, "fixedBills", id), { [`overrides.${key}`]: patch } as any);

      // se já estava paga neste mês, corrige também o lançamento do pagamento
      if (bill.paidMonths.includes(key)) {
        const descs = [`Pagamento: ${before.name}`, `Pagamento: ${bill.name}`];
        const trans = this.transactions.find(
          (t) => descs.includes(t.description) && parseDate(t.date).getMonth() === month && parseDate(t.date).getFullYear() === year
        );
        if (trans) {
          await updateDoc(doc(db, "transactions", trans.id), {
            value: patch.baseValue, description: `Pagamento: ${patch.name}`, category: patch.category,
            date: new Date(year, month, patch.dueDay).toISOString(),
          } as any);
        }
      }
    } else {
      // Atualiza o valor base; ajustes "só deste mês" daqui pra frente deixam de valer
      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      const kept = Object.fromEntries(Object.entries(bill.overrides || {}).filter(([k]) => k < key));
      await updateDoc(doc(db, "fixedBills", id), { ...data, overrides: kept });
    }
  }

  // ---------------- CREDIT CARDS ----------------

  async addCreditCard(card: Omit<CreditCard, "id" | "paidInvoices">) {
    if (!this.uid) return null;
    const newCard: Omit<CreditCard, "id"> = { ...(card as any), paidInvoices: [] };
    const ref = await addDoc(this.col("creditCards"), { ...newCard, uid: this.uid, createdAt: Timestamp.now() });
    return { ...(newCard as any), id: ref.id } as CreditCard;
  }

  async updateCreditCard(id: string, data: Partial<Omit<CreditCard, "id">>) {
    await updateDoc(doc(db, "creditCards", id), data as any);
  }

  async deleteCreditCard(id: string) {
    await deleteDoc(doc(db, "creditCards", id));
    // remove transactions linked to this card (best-effort)
    const linked = this.transactions.filter((t: any) => t.relatedCardId === id);
    for (const t of linked) {
      await this.deleteTransaction(t.id);
    }
  }

  // valores em centavos: soma de decimais em ponto flutuante (ex.: 0,1 + 0,2) deixava a fatura
  // "R$ 0,00000001" acima do pago e ela nunca era marcada como paga
  calculateCardInvoice(cardId: string, month: number, year: number) {
    const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    const cents = this.transactions
      .filter((t: any) => t.relatedCardId === cardId && t.billingMonth === monthStr)
      .reduce((acc, t) => acc + Math.round((Number(t.value) || 0) * 100), 0);
    return cents / 100;
  }

  calculateTotalPaidOnInvoice(cardId: string, month: number, year: number) {
    const key = `PGTO_${cardId}_${year}-${String(month + 1).padStart(2, "0")}`;
    const cents = this.transactions.filter((t) => (t.description || "").includes(key)).reduce((acc, t) => acc + Math.round((Number(t.value) || 0) * 100), 0);
    return cents / 100;
  }

  getCardTransactions(cardId: string, month: number, year: number) {
    const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    return this.transactions.filter((t: any) => t.relatedCardId === cardId && t.billingMonth === monthStr);
  }

  async payCardInvoice(cardId: string, amountPaid: number, month: number, year: number) {
    const card = this.creditCards.find((c) => c.id === cardId);
    if (!card) return;

    const currentMonthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
    const totalInvoice = this.calculateCardInvoice(cardId, month, year);
    const previouslyPaid = this.calculateTotalPaidOnInvoice(cardId, month, year);
    amountPaid = Math.round((Number(amountPaid) || 0) * 100) / 100;
    const invoiceCents = Math.round(totalInvoice * 100);
    const paidCents = Math.round(previouslyPaid * 100) + Math.round(amountPaid * 100);

    await this.addTransaction({
      type: "EXPENSE",
      value: amountPaid,
      description: `Pagamento Fatura: ${card.name} (Ref: PGTO_${cardId}_${currentMonthStr})`,
      category: "Cartão de Crédito",
      date: new Date().toISOString(),
    } as any);

    const nextMonthDate = new Date(year, month + 1, 1);
    const nextMonthStr = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, "0")}`;
    const residualDesc = `Resíduo Fatura Anterior: ${card.name}`;

    // remove residual duplicates
    const residuals = this.transactions.filter(
      (t: any) => t.description === residualDesc && t.billingMonth === nextMonthStr
    );
    for (const r of residuals) {
      await this.deleteTransaction(r.id);
    }

    if (paidCents < invoiceCents) {
      const residual = (invoiceCents - paidCents) / 100;
      await this.addTransaction(
        {
          type: "EXPENSE",
          value: residual,
          description: residualDesc,
          date: nextMonthDate.toISOString(),
          category: "Cartão de Crédito",
          relatedCardId: card.id,
          billingMonth: nextMonthStr,
        } as any,
        1
      );
    } else {
      const prev = card.paidInvoices || [];
      const paidInvoices = prev.includes(currentMonthStr) ? prev : [...prev, currentMonthStr];
      await updateDoc(doc(db, "creditCards", card.id), { paidInvoices } as any);
    }
  }

  isInvoicePaid(cardId: string, month: number, year: number) {
    const card = this.creditCards.find((c) => c.id === cardId);
    if (!card) return false;
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    if ((card.paidInvoices || []).includes(key)) return true;
    // pagamentos que cobrem a fatura inteira contam como pagos mesmo sem a marca
    // (corrige faturas pagas antes da correção dos centavos)
    const invoice = Math.round(this.calculateCardInvoice(cardId, month, year) * 100);
    const paid = Math.round(this.calculateTotalPaidOnInvoice(cardId, month, year) * 100);
    return invoice > 0 && paid >= invoice;
  }

  addCreditCardTransaction(details: any) {
    const card =
      this.creditCards.find((c) => c.name.toLowerCase().includes(details.cardName.toLowerCase())) || this.creditCards[0];
    if (!card) return null;

    this.addTransaction(
      {
        type: "EXPENSE",
        value: details.value,
        description: details.description,
        date: details.purchaseDate?.toISOString?.() || new Date().toISOString(),
        category: details.category,
        relatedCardId: card.id,
      } as any,
      details.installments || 1
    );
    return card.name;
  }

  // ---------------- AGENDA ----------------

    // Conecta Google Agenda (recebe "code" do flow auth-code)
  async connectGoogleCalendar(code: string) {
    if (!this.uid) throw new Error("Usuário não autenticado");

    // 1) chama Cloud Function que troca o code por tokens e salva refresh_token
    const fn = httpsCallable(getFunctions(), "googleConnect");
    await fn({ code });

    // 2) cria/atualiza a conexão no Firestore (pra UI saber que está conectado)
    const q = query(
      this.col("calendarConnections"),
      where("uid", "==", this.uid),
      where("source", "==", "GOOGLE")
    );

    const snap = await getDocs(q);

    const payload = {
      uid: this.uid,
      source: "GOOGLE",
      type: "CALENDAR",
      accountName: "Google Agenda",
      connectionStatus: "CONNECTED",
      lastSyncDate: new Date().toISOString(),
      updatedAt: Timestamp.now(),
    };

    if (snap.empty) {
      await addDoc(this.col("calendarConnections"), {
        ...payload,
        createdAt: Timestamp.now(),
      } as any);
    } else {
      await updateDoc(doc(db, "calendarConnections", snap.docs[0].id), payload as any);
    }
  }

  // Sincroniza (Google <-> Lyvo) via backend
  async syncCalendar() {
    if (!this.uid) throw new Error("Usuário não autenticado");

    const fn = httpsCallable(getFunctions(), "googleSync");
    await fn({}); // backend fará o sync real

    // Atualiza o lastSyncDate na conexão (pra UI mostrar horário atualizado)
    const q = query(
      this.col("calendarConnections"),
      where("uid", "==", this.uid),
      where("source", "==", "GOOGLE")
    );

    const snap = await getDocs(q);
    if (!snap.empty) {
      await updateDoc(doc(db, "calendarConnections", snap.docs[0].id), {
        lastSyncDate: new Date().toISOString(),
        connectionStatus: "CONNECTED",
        updatedAt: Timestamp.now(),
      } as any);
    }
  }
  async addEvent(e: Omit<CalendarEvent, "id" | "source">) {
    if (!this.uid) return null;
    const payload: Omit<CalendarEvent, "id"> = { ...(e as any), source: "INTERNAL" };
    const ref = await addDoc(this.col("events"), { ...payload, uid: this.uid, createdAt: Timestamp.now() });
    const newEvent = { ...(payload as any), id: ref.id } as CalendarEvent;

    const isGoogleConnected = this.calendarConnections.some(
      c => c.source === "GOOGLE" && c.connectionStatus === "CONNECTED"
    );
    if (isGoogleConnected) {
      const fn = httpsCallable(getFunctions(), "googlePushEvent");
      fn({ event: newEvent }).catch(() => {});
    }

    return newEvent;
  }

  toggleConnection(id: string) {
    const conn = this.calendarConnections.find((c) => c.id === id);
    if (!conn) return;
    const next = conn.connectionStatus === "CONNECTED" ? "DISCONNECTED" : "CONNECTED";
    return updateDoc(doc(db, "calendarConnections", conn.id), { connectionStatus: next } as any);
  }

  getConsolidatedEvents(): CalendarEvent[] {
    return [...this.events].sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime());
  }
  // --- NOVAS FUNÇÕES DE AGENDA ---

  async updateEvent(event: CalendarEvent) {
    if (!this.uid || !event.id) return;
    const docRef = doc(db, "events", event.id);
    const { id, ...data } = event;
    await updateDoc(docRef, data as any);

    const isGoogleConnected = this.calendarConnections.some(
      c => c.source === "GOOGLE" && c.connectionStatus === "CONNECTED"
    );
    if (isGoogleConnected) {
      const fn = httpsCallable(getFunctions(), "googlePushEvent");
      fn({ event }).catch(() => {});
    }
  }

  async saveFcmToken(token: string) {
    if (!this.uid) return;
    await updateDoc(doc(db, "users", this.uid), { fcmToken: token, fcmUpdatedAt: Timestamp.now() } as any).catch(async () => {
      // Se o doc não existir, cria
      const { setDoc } = await import("firebase/firestore");
      await setDoc(doc(db, "users", this.uid!), { fcmToken: token, fcmUpdatedAt: Timestamp.now() }, { merge: true });
    });
  }

  async deleteEvent(id: string, googleEventId?: string) {
    if (!this.uid) return;
    await deleteDoc(doc(db, "events", id));

    if (googleEventId) {
      const isGoogleConnected = this.calendarConnections.some(
        c => c.source === "GOOGLE" && c.connectionStatus === "CONNECTED"
      );
      if (isGoogleConnected) {
        const fn = httpsCallable(getFunctions(), "googleDeleteEvent");
        fn({ googleEventId }).catch(() => {});
      }
    }
  }

  // ---------------- INDICAÇÕES ─────────────────────────────────────────────────

  async saveReferral(referredBy: string, referredUserId: string) {
    if (!referredBy || !referredUserId || referredBy === referredUserId) return;
    const existing = await getDocs(
      query(this.col("referrals"), where("referredUserId", "==", referredUserId))
    );
    if (!existing.empty) return;
    await addDoc(this.col("referrals"), {
      referredBy,
      referredUserId,
      createdAt: Timestamp.now(),
    });
  }

  async getReferralCount(uid: string): Promise<number> {
    const snap = await getDocs(query(this.col("referrals"), where("referredBy", "==", uid)));
    return snap.size;
  }

  // ---------------- CATEGORIAS DE AGENDA ----------------

  async addCategory(name: string, color: string): Promise<CalendarCategory | null> {
    if (!this.uid) return null;
    const ref = await addDoc(this.col("calendarCategories"), {
      name, color, uid: this.uid, createdAt: Timestamp.now(),
    });
    return { id: ref.id, name, color };
  }

  async updateCategory(id: string, name: string, color: string) {
    await updateDoc(doc(db, "calendarCategories", id), { name, color } as any);
  }

  async deleteCategory(id: string) {
    await deleteDoc(doc(db, "calendarCategories", id));
  }
}


export const store = new FirestoreStore();
onAuthStateChanged(auth, (user) => {
  store.setUser(user ? user.uid : null);
});


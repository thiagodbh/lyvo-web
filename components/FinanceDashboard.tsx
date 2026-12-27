import React, { useState, useEffect } from 'react';
import { 
    ChevronDown, 
    ArrowUpCircle, 
    ArrowDownCircle, 
    CreditCard as CreditCardIcon, 
    Plus, 
    X,
    Edit2,
    Trash2,
    TrendingUp,
    TrendingDown,
    Target,
    AlertCircle,
    Check,
    FileText,
    Download,
    CalendarDays,
    BarChart2,
    Eye,
    EyeOff,
    Upload
} from 'lucide-react';
import { 
    BarChart, 
    Bar, 
    XAxis, 
    YAxis, 
    CartesianGrid, 
    Tooltip, 
    ResponsiveContainer, 
    Legend, 
    Cell,
    PieChart,
    Pie,
    AreaChart,
    Area
} from 'recharts';
import { store } from "../services/firestoreStore";
import { useHideValues, brl } from '../services/privacy';
import { SpendingBreakdown, IncomeExpenseChart } from './FinanceCharts';
import SubscriptionsPanel from './SubscriptionsPanel';
import AnnualReport from './AnnualReport';
import StatementImport from './StatementImport';
import { GoalsCard } from './Goals';
import Sheet, { SheetActions, SheetChoice, Field, sheetField, sheetChip } from './ui/Sheet';
import { chargesIn, upcomingCardCharges } from '../services/subscriptions';
import { Transaction, FixedBill, BudgetLimit, Forecast, CreditCard } from '../types';

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#F43F5E', '#0EA5E9', '#64748B'];

// Formats a date string (YYYY-MM-DD or ISO) in pt-BR without timezone shift
const formatDate = (dateStr: string): string => {
  const d = dateStr.split('T')[0];
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
};

const FinanceDashboard: React.FC = () => {
    const [hideValues, toggleHide] = useHideValues();
    const today = new Date();
    const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [showAnnual, setShowAnnual] = useState(false);
    const [showImport, setShowImport] = useState(false);

    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [fixedBills, setFixedBills] = useState<FixedBill[]>([]);
    const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
    const [forecasts, setForecasts] = useState<Forecast[]>([]);
    const [limits, setLimits] = useState<BudgetLimit[]>([]);
    const [balanceData, setBalanceData] = useState({ income: 0, expense: 0, balance: 0 });

    const [showAddBillModal, setShowAddBillModal] = useState(false);
    const [showAddCardModal, setShowAddCardModal] = useState(false);
    const [showAddForecastModal, setShowAddForecastModal] = useState(false);
    const [showCategoryModal, setShowCategoryModal] = useState(false);
    const [selectedCardForDetails, setSelectedCardForDetails] = useState<CreditCard | null>(null);
    const [payInvoiceModal, setPayInvoiceModal] = useState<{cardId: string, fullValue: number} | null>(null);
    
    const [editingForecast, setEditingForecast] = useState<Forecast | null>(null);
    const [editingCategory, setEditingCategory] = useState<BudgetLimit | null>(null);
    const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
    const [editingGeneralTransaction, setEditingGeneralTransaction] = useState<Transaction | null>(null);
    const [itemToDelete, setItemToDelete] = useState<{type: 'CARD' | 'TRANSACTION' | 'FORECAST', id: string} | null>(null);
    const [billToDelete, setBillToDelete] = useState<FixedBill | null>(null);
    const [editingBill, setEditingBill] = useState<FixedBill | null>(null);
    const [showEditBillModal, setShowEditBillModal] = useState(false);

    
    const [expandBills, setExpandBills] = useState(false);
    const [expandTransactions, setExpandTransactions] = useState(false);
    const [expandForecasts, setExpandForecasts] = useState(false);
    const [expandCategories, setExpandCategories] = useState(false);

    const selectedMonth = viewDate.getMonth();
    const selectedYear = viewDate.getFullYear();

    const refreshData = () => {
        try {
            setTransactions(store.getTransactionsByMonth(selectedMonth, selectedYear));
            setFixedBills(store.getFixedBillsByMonth(selectedMonth, selectedYear)); 
            setForecasts(store.getForecastsByMonth(selectedMonth, selectedYear));
            setCreditCards([...store.creditCards]);
            
            const updatedLimits = store.budgetLimits.map(limit => {
                const spentInMonth = store.calculateTotalSpentByCategory(limit.category, selectedMonth, selectedYear);
                return { ...limit, spent: spentInMonth };
            });
            
            setLimits(updatedLimits);
            const currentBal = store.calculateBalances(selectedMonth, selectedYear);
            setBalanceData(currentBal);
        } catch (error) {
            console.error("Error refreshing data:", error);
        }
    };

    const triggerUpdate = () => setRefreshTrigger(prev => prev + 1);

    useEffect(() => {
        refreshData();
    }, [viewDate, refreshTrigger]);

    useEffect(() => {
        const handler = () => triggerUpdate();
        window.addEventListener("lyvo:data-changed", handler);
        return () => window.removeEventListener("lyvo:data-changed", handler);
    }, []);

    const formatCurrency = (val: number) => brl(val, hideValues);

    const handleToggleBill = (id: string) => {
        store.toggleFixedBillStatus(id, selectedMonth, selectedYear);
        triggerUpdate();
    };

    const handleConfirmForecast = (id: string) => {
        store.confirmForecast(id, selectedMonth, selectedYear);
        triggerUpdate();
    };

    const handlePrevMonth = () => {
        setViewDate(prev => {
            const next = new Date(prev);
            next.setMonth(next.getMonth() - 1);
            return next;
        });
    };

    const handleNextMonth = () => {
        setViewDate(prev => {
            const next = new Date(prev);
            next.setMonth(next.getMonth() + 1);
            return next;
        });
    };

    const handleDelete = async () => {
        if (!itemToDelete) return;
        if (itemToDelete.type === 'CARD') {
            await store.deleteCreditCard(itemToDelete.id);
            setSelectedCardForDetails(null);
        } else if (itemToDelete.type === 'TRANSACTION') {
            await store.deleteTransaction(itemToDelete.id);
        } else if (itemToDelete.type === 'FORECAST') {
            await store.deleteForecast(itemToDelete.id, 'FROM_THIS_MONTH', selectedMonth, selectedYear);
        }
        triggerUpdate();
        setItemToDelete(null);
    };

    const confirmPayment = (amount: number) => {
        if (payInvoiceModal) {
            store.payCardInvoice(payInvoiceModal.cardId, amount, selectedMonth, selectedYear);
            setPayInvoiceModal(null);
            setSelectedCardForDetails(null); 
            triggerUpdate();
        }
    };


    const monthKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

    /** O que ainda falta entrar e sair num mês (contas não pagas, fatura em aberto, receitas/saídas previstas pendentes). */
    const monthExpectations = (m: number, y: number) => {
        const key = `${y}-${String(m + 1).padStart(2, '0')}`;
        const bills = store.getFixedBillsByMonth(m, y);
        const fcs = store.getForecastsByMonth(m, y);
        // assinaturas no Pix entram em "a pagar" como conta fixa; as de cartão já estão na fatura
        const unpaid = [
            ...bills,
            ...store.getSubscriptionsByMonth(m, y).filter(b => b.paymentMethod !== 'CARD' && chargesIn(b, key)),
        ].filter(b => !b.paidMonths.includes(key));
        // assinaturas no cartão que ainda vão cair na fatura: já contam na previsão
        const upcoming = upcomingCardCharges(store.fixedBills, store.creditCards, store.transactions, key);
        // fatura conta pelo que FALTA pagar (pagamento parcial já saiu do saldo)
        const invoices = store.creditCards.map(c => {
            const total = store.calculateCardInvoice(c.id, m, y) + upcoming.filter(u => u.cardId === c.id).reduce((s, u) => s + u.value, 0);
            const paid = store.calculateTotalPaidOnInvoice(c.id, m, y);
            const isPaid = store.isInvoicePaid(c.id, m, y);
            const val = Math.max(0, Math.round((total - paid) * 100) / 100);
            return { card: c, val, isPaid };
        }).filter(i => !i.isPaid && i.val > 0);
        const income = fcs.filter(f => f.type === 'EXPECTED_INCOME' && f.status === 'PENDING').reduce((a, f) => a + f.value, 0);
        const expense = unpaid.reduce((a, b) => a + b.baseValue, 0)
            + invoices.reduce((a, i) => a + i.val, 0)
            + fcs.filter(f => f.type === 'EXPECTED_EXPENSE' && f.status === 'PENDING').reduce((a, f) => a + f.value, 0);
        return { unpaid, invoices, income, expense };
    };

    const sel = monthExpectations(selectedMonth, selectedYear);
    const upcomingSelected = upcomingCardCharges(store.fixedBills, creditCards, store.transactions, monthKey);
    const upcomingByCard = (cardId: string) => upcomingSelected.filter(u => u.cardId === cardId).reduce((s, u) => s + u.value, 0);
    const unpaidFixedBills = sel.unpaid;
    const pendingCardInvoices = sel.invoices;
    const totalExpectedIncome = sel.income;
    const totalExpectedExpense = sel.expense;

    // Mês futuro (saldo acumulado): abre com o fechamento PREVISTO do mês anterior, encadeado desde o mês atual.
    // Mês atual/passado ou modo "saldo do mês": como antes.
    const monthsAhead = (selectedYear - today.getFullYear()) * 12 + (selectedMonth - today.getMonth());
    let openingBalance = balanceData.balance;
    let chainedFrom: string | null = null;
    if (monthsAhead > 0 && store.balancePrefs.mode !== 'monthly') {
        const cur = store.calculateBalances(today.getMonth(), today.getFullYear());
        openingBalance = cur.balance;
        for (let i = 0; i < monthsAhead; i++) {
            const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
            const e = monthExpectations(d.getMonth(), d.getFullYear());
            openingBalance += e.income - e.expense;
        }
        const prev = new Date(selectedYear, selectedMonth - 1, 1);
        chainedFrom = prev.toLocaleDateString('pt-BR', { month: 'long' });
    }
    const projectedBalance = openingBalance + totalExpectedIncome - totalExpectedExpense;

    const sortedBills = [...fixedBills].sort((a, b) => a.dueDay - b.dueDay);
    const billsToShow = expandBills ? sortedBills : sortedBills.slice(0, 4);

    const incomeForecasts = forecasts.filter(f => f.type === 'EXPECTED_INCOME' && f.status === 'PENDING');
    const sortedIncomeForecasts = [...incomeForecasts].sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));
    const forecastsToShow = expandForecasts ? sortedIncomeForecasts : sortedIncomeForecasts.slice(0, 4);
    
    const sortedTransactions = [...transactions].sort(
        (a, b) => b.date.localeCompare(a.date)
    );
    const transactionsToShow = expandTransactions ? sortedTransactions : sortedTransactions.slice(0, 4);

    const pieData = limits.map((l) => ({ name: l.category, value: Number(l.spent) || 0 })).filter(d => d.value > 0);

    const getEvolutionData = () => {
        const data = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(selectedYear, selectedMonth - i, 1);
            const m = d.getMonth();
            const y = d.getFullYear();
            const bal = store.calculateBalances(m, y);
            data.push({
                month: d.toLocaleDateString('pt-BR', { month: 'short' }),
                income: bal.income,
                expense: bal.expense
            });
        }
        return data;
    };
    const evolutionData = getEvolutionData();

    return (
        <div className="flex flex-col h-full bg-lyvo-bg overflow-y-auto overscroll-none" style={{ paddingBottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }}>
            
            <div className="bg-white p-6 pb-2 sticky top-0 z-20 shadow-sm">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-start sm:items-center">
                    <div>
                        <h1 className="text-2xl font-bold text-lyvo-text">Financeiro</h1>
                        <p className="text-lyvo-subtext text-sm">Controle sua saúde financeira</p>
                    </div>
                    <div className="flex items-center gap-2 mt-3 sm:mt-0">
                    <button onClick={toggleHide} aria-label={hideValues ? 'Mostrar valores' : 'Ocultar valores'} title={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
                        className="p-2 rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors">
                        {hideValues ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <div className="flex items-center space-x-2 bg-gray-100 px-3 py-1 rounded-full text-sm font-bold text-blue-700">
                        <button onClick={handlePrevMonth} className="p-1 hover:bg-gray-200 rounded-full transition-colors">
                            <ChevronDown className="w-4 h-4 rotate-90" />
                        </button>
                        <span className="capitalize min-w-[120px] text-center">
                            {viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                        </span>
                        <button onClick={handleNextMonth} className="p-1 hover:bg-gray-200 rounded-full transition-colors">
                            <ChevronDown className="w-4 h-4 -rotate-90" />
                        </button>
                    </div>
                    </div>
                </div>
            </div>

            <div className="p-4 space-y-6 max-w-7xl mx-auto w-full">
                <div data-tour="fin-summary" className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white p-4 rounded-2xl shadow-sm border-l-4 border-lyvo-secondary flex justify-between items-center">
                        <div>
                            <p className="text-xs text-gray-500 font-medium uppercase">Receitas (mês)</p>
                            <p className="text-xl font-bold text-lyvo-secondary mt-1">{formatCurrency(balanceData.income)}</p>
                        </div>
                        <ArrowUpCircle className="w-8 h-8 text-lyvo-secondary opacity-20" />
                    </div>
                    <div className="bg-white p-4 rounded-2xl shadow-sm border-l-4 border-red-500 flex justify-between items-center">
                        <div>
                            <p className="text-xs text-gray-500 font-medium uppercase">Despesas (mês)</p>
                            <p className="text-xl font-bold text-red-500 mt-1">{formatCurrency(balanceData.expense)}</p>
                        </div>
                        <ArrowDownCircle className="w-8 h-8 text-red-500 opacity-20" />
                    </div>
                    <BalanceCard balance={balanceData.balance} month={selectedMonth} year={selectedYear} />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* No celular as colunas viram uma lista só (display: contents) e a ordem vem de order-*:
                        contas fixas → cartões → categorias → metas → assinaturas → receitas previstas → transações */}
                    <div className="contents lg:col-span-8 lg:block lg:space-y-6">
                        <div data-tour="fin-bills" className="order-1 bg-white p-5 rounded-3xl shadow-sm">
                            <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center space-x-2">
                                    <CreditCardIcon className="w-5 h-5 text-lyvo-primary" />
                                    <h2 className="text-lg font-bold text-lyvo-text">Contas Fixas</h2>
                                </div>
                                <button onClick={() => setShowAddBillModal(true)} className="text-lyvo-primary text-sm font-bold flex items-center bg-teal-50 px-3 py-1.5 rounded-xl transition-colors">
                                    <Plus className="w-4 h-4 mr-1" /> Adicionar
                                </button>
                            </div>
                            
                            <div className="space-y-4">
                                {billsToShow.map(bill => {
                                    const isPaid = bill.paidMonths.includes(monthKey);
                                    return (
                                        <div key={bill.id} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0 group">
                                            <div className="flex items-center gap-3">
                                                <button onClick={() => setBillToDelete(bill)} className="p-1 text-gray-300 hover:text-red-500 transition-colors">
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                                <button 
    onClick={() => { setEditingBill(bill); setShowEditBillModal(true); }} 
    className="p-1 text-gray-300 hover:text-[#3A86FF] transition-colors"
>
    <Edit2 className="w-4 h-4" />
</button>
                                                <div>
                                                    <p className="font-bold text-gray-900 text-sm">{bill.name}</p>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">
                                                        Vence dia {bill.dueDay} • {formatCurrency(bill.baseValue)}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-3">
                                                <span className={`text-[10px] font-black uppercase ${isPaid ? 'text-green-500' : 'text-orange-500'}`}>
                                                    {isPaid ? 'Pago' : 'Aberto'}
                                                </span>
                                                <button 
                                                    onClick={() => handleToggleBill(bill.id)}
                                                    className={`w-10 h-6 rounded-full p-1 cursor-pointer transition-colors ${isPaid ? 'bg-lyvo-primary' : 'bg-gray-200'}`}
                                                >
                                                    <div className={`w-4 h-4 bg-white rounded-full shadow transform transition-transform ${isPaid ? 'translate-x-4' : 'translate-x-0'}`}></div>
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                                {sortedBills.length > 4 && (
                                    <button 
                                        onClick={() => setExpandBills(!expandBills)} 
                                        className="w-full py-2 text-lyvo-primary text-xs font-black uppercase tracking-widest hover:bg-gray-50 rounded-xl transition-all"
                                    >
                                        {expandBills ? 'Ver Menos' : 'Ver Mais'}
                                    </button>
                                )}
                            </div>
                        </div>

                        <div data-tour="fin-subs" className="order-5"><SubscriptionsPanel month={selectedMonth} year={selectedYear} fmt={formatCurrency} onChanged={triggerUpdate} /></div>

                        <div data-tour="fin-cards" className="order-2 bg-white p-5 rounded-3xl shadow-sm">
                            <div className="flex justify-between items-center mb-4">
                                <h2 className="text-lg font-bold text-lyvo-text flex items-center gap-2">
                                    <CreditCardIcon className="w-5 h-5 text-lyvo-primary" />
                                    Meus Cartões
                                </h2>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => setShowImport(true)} className="text-white text-sm font-bold flex items-center bg-lyvo-primary hover:bg-lyvo-dark px-3 py-1.5 rounded-xl transition-colors">
                                        <Upload className="w-4 h-4 mr-1" /> Importar fatura
                                    </button>
                                    <button onClick={() => { setEditingCard(null); setShowAddCardModal(true); }} className="text-lyvo-primary text-sm font-bold flex items-center bg-teal-50 px-3 py-1.5 rounded-xl transition-colors">
                                        <Plus className="w-4 h-4 mr-1" /> Novo
                                    </button>
                                </div>
                            </div>
                            
                            <div className="flex space-x-4 overflow-x-auto no-scrollbar pb-2">
                                {creditCards.map(card => {
                                    const currentInvoice = store.calculateCardInvoice(card.id, selectedMonth, selectedYear);
                                    const invoicePaid = store.isInvoicePaid(card.id, selectedMonth, selectedYear);
                                    // limite comprometido = faturas ainda não pagas, deste mês em diante (inclui parcelas futuras)
                                    const fromKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
                                    const committed = store.transactions
                                        .filter((t: any) => t.relatedCardId === card.id && t.billingMonth >= fromKey && !store.isInvoicePaid(card.id, Number(t.billingMonth.slice(5)) - 1, Number(t.billingMonth.slice(0, 4))))
                                        .reduce((acc, t) => acc + (Number(t.value) || 0), 0);
                                    const available = card.limit - committed;
                                    const percent = card.limit ? Math.min((committed / card.limit) * 100, 100) : 0;
                                    
                                    return (
                                        <div 
                                            key={card.id} 
                                            className="min-w-[280px] w-[300px] border border-gray-100 rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden bg-white active:scale-[0.98] transition-all"
                                        >
                                            <div className={`absolute top-0 left-0 bottom-0 w-2 ${card.color}`}></div>
                                            <div className="pl-4">
                                                <div className="flex justify-between items-start mb-2">
                                                    <div onClick={() => setSelectedCardForDetails(card)} className="cursor-pointer">
                                                        <h3 className="font-bold text-gray-900">{card.name}</h3>
                                                        <p className="text-[10px] text-gray-400 uppercase font-black tracking-tighter">Melhor Compra: Dia {card.bestPurchaseDay}</p>
                                                    </div>
                                                    <div className="flex space-x-1">
                                                        <button onClick={() => { setEditingCard(card); setShowAddCardModal(true); }} className="p-1 text-gray-300 hover:text-blue-500 transition-colors"><Edit2 className="w-4 h-4" /></button>
                                                        <button onClick={() => setItemToDelete({type: 'CARD', id: card.id})} className="p-1 text-gray-300 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                                                    </div>
                                                </div>
                                                
                                                <div className="mb-4">
                                                    <div className="flex items-center gap-2">
                                                        <p className="text-[10px] text-gray-400 font-black uppercase">Fatura Atual</p>
                                                        {invoicePaid && (
                                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-700 ring-1 ring-emerald-200">
                                                                <Check className="w-3 h-3" /> Paga
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className={`text-xl font-bold ${invoicePaid ? 'text-gray-400 line-through decoration-1' : 'text-gray-900'}`}>{formatCurrency(currentInvoice)}</p>
                                                    {!invoicePaid && upcomingByCard(card.id) > 0 && (
                                                        <p className="text-[10px] text-gray-400 mt-0.5">+ {formatCurrency(upcomingByCard(card.id))} de assinaturas a lançar</p>
                                                    )}
                                                </div>

                                                <div>
                                                    <div className="flex justify-between text-[10px] text-gray-400 font-bold mb-1">
                                                        <span>Limite</span>
                                                        <span>{formatCurrency(available)} livres</span>
                                                    </div>
                                                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                                        <div style={{ width: `${percent}%` }} className={`h-full ${card.color}`}></div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                         <div data-tour="fin-transactions" className="order-7 bg-white p-5 rounded-3xl shadow-sm lg:mb-8">
                            <h2 className="text-lg font-bold text-lyvo-text">Transações Gerais</h2>
                            <div className="space-y-4 mt-4">
                                {transactionsToShow.map(t => (
                                    <div key={t.id} className="flex items-center justify-between border-b border-gray-50 pb-3 last:border-0 last:pb-0 group">
                                        <div className="flex min-w-0 flex-1 items-center space-x-3">
                                            <div className={`shrink-0 p-2 rounded-full ${t.type === 'INCOME' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-500'}`}>
                                                {t.type === 'INCOME' ? <ArrowUpCircle className="w-5 h-5" /> : <ArrowDownCircle className="w-5 h-5" />}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="font-semibold text-gray-900 text-sm truncate">{(t.description || t.category).replace(/\s*\(Ref: PGTO_[^)]*\)/, '')}</p>
                                                <p className="text-[10px] text-gray-400">{formatDate(t.date)} • {t.category}</p>
                                            </div>
                                            <p className={`shrink-0 text-sm font-bold tabular-nums ${t.type === 'INCOME' ? 'text-emerald-600' : 'text-gray-900'}`}>
                                                {t.type === 'INCOME' ? '+' : '−'} {formatCurrency(Number(t.value) || 0)}
                                            </p>
                                        </div>
                                        <div className="ml-2 flex shrink-0 items-center space-x-1 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                                          <button
                                            onClick={() => setEditingGeneralTransaction(t)}
                                            className="p-1.5 text-gray-400 hover:text-blue-500 active:text-blue-600"
                                            aria-label="Editar transação"
                                          >
                                            <Edit2 className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            onClick={() => setItemToDelete({ type: 'TRANSACTION', id: t.id })}
                                            className="p-1.5 text-gray-400 hover:text-red-500 active:text-red-600"
                                            aria-label="Excluir transação"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                    </div>
                                ))}
                                
                                {transactions.length > 4 && (
                                    <button 
                                        onClick={() => setExpandTransactions(!expandTransactions)} 
                                        className="w-full py-2 text-lyvo-primary text-xs font-black uppercase tracking-widest hover:bg-gray-50 rounded-xl transition-all mt-2"
                                    >
                                        {expandTransactions ? 'Ver Menos' : 'Ver Mais'}
                                    </button>
                                )}

                                {transactions.length === 0 && <p className="text-center text-gray-400 text-xs py-4">Sem lançamentos avulsos.</p>}
                            </div>
                        </div>
                    </div>

                    <div className="contents lg:col-span-4 lg:block lg:space-y-6">
                        <div data-tour="fin-forecast" className="order-6 bg-white p-5 rounded-3xl shadow-sm">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-lg font-bold text-lyvo-text flex items-center gap-2">
                                    <TrendingUp className="w-5 h-5 text-lyvo-primary" />
                                    Previsibilidade
                                </h2>
                                <button onClick={() => { setEditingForecast(null); setShowAddForecastModal(true); }} className="text-lyvo-primary text-sm font-bold flex items-center bg-teal-50 px-3 py-1.5 rounded-xl transition-colors">
                                    <Plus className="w-4 h-4 mr-1" /> Receita
                                </button>
                            </div>
                            
                            <div className="space-y-4">
                                <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                                    <div className="flex justify-between items-center text-xs text-gray-400 uppercase font-black tracking-widest mb-1">
                                        <span>Projeção de Saldo</span>
                                        <span className={projectedBalance >= 0 ? 'text-green-500' : 'text-red-500'}>{projectedBalance >= 0 ? 'Positivo' : 'Crítico'}</span>
                                    </div>
                                    <p className="text-2xl font-black text-gray-900">{formatCurrency(projectedBalance)}</p>
                                    {chainedFrom && <p className="mt-1 text-[11px] text-gray-500">Começa com o fechamento previsto de {chainedFrom}: {formatCurrency(openingBalance)}</p>}
                                </div>
                                <div className="grid grid-cols-2 gap-3 mb-6">
                                    <div className="p-3 bg-green-50 rounded-xl border border-green-100/50">
                                        <span className="text-[9px] font-black uppercase text-green-600">Prev. Receita</span>
                                        <p className="text-sm font-bold text-gray-900">+{formatCurrency(totalExpectedIncome)}</p>
                                    </div>
                                    <div className="p-3 bg-red-50 rounded-xl border border-red-100/50">
                                        <span className="text-[9px] font-black uppercase text-red-600">Prev. Saída</span>
                                        <p className="text-sm font-bold text-gray-900">-{formatCurrency(totalExpectedExpense)}</p>
                                    </div>
                                </div>

                                <div className="space-y-3 pt-2 border-t border-gray-50">
                                    <h3 className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Receitas Previsíveis</h3>
                                    {forecastsToShow.map(f => (
                                        <div key={f.id} className="flex items-center justify-between p-3 bg-gray-50/50 rounded-2xl border border-gray-100 group relative">
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between mb-0.5">
                                                    <p className="text-xs font-bold text-gray-900">{f.description}</p>
                                                    <p className="text-[10px] font-black text-green-600">{formatCurrency(f.value)}</p>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <p className="text-[9px] text-gray-400 font-bold uppercase">{formatDate(f.expectedDate)} • {f.category || 'Salário'}{f.isRecurring && ' • Mensal'}</p>
                                                    <div className="flex items-center space-x-2">
                                                        <button onClick={() => { setEditingForecast(f); setShowAddForecastModal(true); }} className="p-1 text-gray-400 hover:text-blue-500 transition-colors">
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button onClick={() => setItemToDelete({type: 'FORECAST', id: f.id})} className="p-1 text-gray-400 hover:text-red-500 transition-colors">
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                            <button 
                                                onClick={() => handleConfirmForecast(f.id)}
                                                className="ml-4 p-2.5 bg-green-500 text-white rounded-xl shadow-md hover:bg-green-600 transition-all active:scale-90 flex items-center justify-center"
                                                title="Concluir Recebimento"
                                            >
                                                <Check className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                    {incomeForecasts.length > 4 && (
                                        <button 
                                            onClick={() => setExpandForecasts(!expandForecasts)} 
                                            className="w-full py-2 text-lyvo-primary text-[10px] font-black uppercase tracking-widest hover:bg-gray-100 rounded-xl transition-all mt-2"
                                        >
                                            {expandForecasts ? 'Ver Menos' : 'Ver Mais'}
                                        </button>
                                    )}
                                    {incomeForecasts.length === 0 && <p className="text-[10px] text-gray-400 text-center py-4">Nenhuma receita prevista para este período.</p>}
                                </div>
                            </div>
                        </div>

                        <div data-tour="fin-limits" className="order-3 bg-white p-5 rounded-3xl shadow-sm">
                            {(() => {
                                // ordem: estouradas primeiro, depois as mais perto do limite; sem limite no fim
                                const rows = limits.map((l) => {
                                    const spent = Number(l.spent) || 0;
                                    const lim = Number(l.monthlyLimit) || 0;
                                    const ratio = lim > 0 ? spent / lim : -1;
                                    return { l, spent, lim, ratio };
                                }).sort((a, b) => b.ratio - a.ratio || b.spent - a.spent);
                                const over = rows.filter((r) => r.ratio >= 1).length;
                                const near = rows.filter((r) => r.ratio >= 0.8 && r.ratio < 1).length;
                                const shown = expandCategories ? rows : rows.slice(0, 4);
                                return (<>
                            <div className="flex items-start justify-between mb-1">
                                <div>
                                    <h2 className="text-lg font-bold text-lyvo-text">Limites por categoria</h2>
                                    <p className="text-xs text-gray-400">
                                        {rows.length === 0 ? 'Defina quanto quer gastar em cada categoria.'
                                            : over ? `${over} acima do limite${near ? ` · ${near} perto` : ''}`
                                            : near ? `${near} perto do limite` : 'Tudo dentro do planejado'}
                                    </p>
                                </div>
                                <button onClick={() => { setEditingCategory(null); setShowCategoryModal(true); }} className="text-lyvo-primary text-sm font-bold flex items-center bg-teal-50 px-3 py-1.5 rounded-xl transition-colors" aria-label="Nova categoria">
                                    <Plus className="w-4 h-4" />
                                </button>
                            </div>

                            <ul className="mt-4 space-y-4">
                                {shown.map(({ l, spent, lim, ratio }) => {
                                    const pct = lim > 0 ? Math.min(ratio * 100, 100) : 0;
                                    // status: cor + texto (nunca só cor)
                                    const st = lim <= 0 ? { bar: 'bg-gray-300', text: 'text-gray-400', label: 'sem limite definido' }
                                        : ratio >= 1 ? { bar: 'bg-red-500', text: 'text-red-600', label: `passou ${formatCurrency(spent - lim)}` }
                                        : ratio >= 0.8 ? { bar: 'bg-amber-500', text: 'text-amber-600', label: `restam ${formatCurrency(lim - spent)}` }
                                        : { bar: 'bg-lyvo-primary', text: 'text-gray-400', label: `restam ${formatCurrency(lim - spent)}` };
                                    return (
                                        <li key={l.id} className="group">
                                            <div className="flex items-baseline justify-between gap-2 text-sm">
                                                <span className="flex min-w-0 items-center gap-1.5">
                                                    <span className="truncate font-semibold text-gray-800">{l.category.trim()}</span>
                                                    <span className="flex items-center md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                                                        <button onClick={() => { setEditingCategory(l); setShowCategoryModal(true); }} className="p-1 text-gray-300 hover:text-blue-500" aria-label={`Editar ${l.category}`}>
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button onClick={async () => { if (window.confirm(`Deseja excluir a categoria ${l.category}?`)) { await store.deleteBudgetLimit(l.id); triggerUpdate(); } }}
                                                            className="p-1 text-gray-300 hover:text-red-500" aria-label={`Excluir ${l.category}`}>
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </span>
                                                </span>
                                                <span className="shrink-0 tabular-nums text-xs text-gray-500">
                                                    <span className="font-bold text-gray-900">{formatCurrency(spent)}</span>{lim > 0 && <> de {formatCurrency(lim)}</>}
                                                </span>
                                            </div>
                                            <div className="mt-1.5 h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                                                <div style={{ width: `${Math.max(pct, spent > 0 ? 2 : 0)}%` }} className={`h-full rounded-full transition-all duration-500 ${st.bar}`} />
                                            </div>
                                            <p className={`mt-1 text-[11px] font-medium ${st.text}`}>
                                                {ratio >= 1 ? '⚠ ' : ''}{lim > 0 ? `${Math.round(ratio * 100)}% · ` : ''}{st.label}
                                            </p>
                                        </li>
                                    );
                                })}
                            </ul>

                            {rows.length > 4 && (
                                <button onClick={() => setExpandCategories(!expandCategories)}
                                    className="w-full py-2 text-lyvo-primary text-xs font-black uppercase tracking-widest hover:bg-gray-50 rounded-xl transition-all mt-3">
                                    {expandCategories ? 'Ver menos' : `Ver mais (${rows.length - 4})`}
                                </button>
                            )}
                            {rows.length === 0 && (
                                <button onClick={() => { setEditingCategory(null); setShowCategoryModal(true); }} className="mt-4 w-full rounded-xl border border-dashed border-gray-200 py-4 text-sm font-semibold text-gray-500 hover:bg-gray-50">
                                    + Criar primeira categoria
                                </button>
                            )}
                                </>);
                            })()}
                        </div>

                        <div data-tour="fin-goals" className="order-4"><GoalsCard /></div>
                    </div>
                </div>

                <div className="space-y-6 mt-6 pb-12">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-lyvo-text font-poppins flex items-center gap-2">
                            <BarChart2 className="w-6 h-6 text-lyvo-primary" />
                            Inteligência Financeira
                        </h2>
                        <button
                            onClick={() => setShowAnnual(true)}
                            className="bg-lyvo-primary/10 text-lyvo-primary px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-lyvo-primary/20 transition-colors"
                        >
                            <FileText className="w-4 h-4" />
                            Relatório anual
                        </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col">
                            <h3 className="text-base font-bold text-gray-900 mb-1">Para onde foi seu dinheiro</h3>
                            <p className="text-xs text-gray-400 mb-4">{(() => { const t = viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); })()}</p>
                            <SpendingBreakdown items={pieData} fmt={formatCurrency} hidden={hideValues} />
                        </div>

                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col min-h-[380px]">
                            <h3 className="text-base font-bold text-gray-900 mb-1">Entradas x saídas</h3>
                            <p className="text-xs text-gray-400 mb-4">Últimos 6 meses</p>
                            <IncomeExpenseChart data={evolutionData} fmt={formatCurrency} hidden={hideValues} />
                        </div>
                    </div>
                </div>
            </div>

            {showImport && <StatementImport onClose={() => { setShowImport(false); triggerUpdate(); }} />}
            {showAnnual && <AnnualReport onClose={() => setShowAnnual(false)} initialYear={selectedYear} />}

            {selectedCardForDetails && (
              <CardDetailModal 
                card={selectedCardForDetails} 
                month={selectedMonth} 
                year={selectedYear} 
                onClose={() => setSelectedCardForDetails(null)} 
                onRefresh={triggerUpdate}
                onPay={() => setPayInvoiceModal({ 
                  cardId: selectedCardForDetails.id, 
                  fullValue: store.calculateCardInvoice(selectedCardForDetails.id, selectedMonth, selectedYear) 
                })}
              />
            )}

            {payInvoiceModal && (
              <PayInvoiceValueModal 
                fullValue={payInvoiceModal.fullValue}
                alreadyPaid={store.calculateTotalPaidOnInvoice(payInvoiceModal.cardId, selectedMonth, selectedYear)}
                onConfirm={confirmPayment}
                onCancel={() => setPayInvoiceModal(null)}
              />
            )}

            {showAddBillModal && <AddFixedBillModal selectedMonth={selectedMonth} selectedYear={selectedYear} onClose={() => setShowAddBillModal(false)} onSave={() => { triggerUpdate(); setShowAddBillModal(false); }} />}
            {showAddCardModal && <AddCreditCardModal initialData={editingCard} onClose={() => { setShowAddCardModal(false); setEditingCard(null); }} onSave={() => { triggerUpdate(); setShowAddCardModal(false); setEditingCard(null); }} />}
            {showAddForecastModal && <AddForecastModal selectedMonth={selectedMonth} selectedYear={selectedYear} initialData={editingForecast} onClose={() => { setShowAddForecastModal(false); setEditingForecast(null); }} onSave={() => { triggerUpdate(); setShowAddForecastModal(false); setEditingForecast(null); }} />}
            {showCategoryModal && <CategoryModal initialData={editingCategory} onClose={() => { setShowCategoryModal(false); setEditingCategory(null); }} onSave={() => { triggerUpdate(); setShowCategoryModal(false); setEditingCategory(null); }} />}
            {/* MODAL DE EDIÇÃO */}
{showEditBillModal && editingBill && (
    <EditFixedBillModal 
        bill={editingBill} 
        selectedMonth={selectedMonth} 
        selectedYear={selectedYear} 
        onClose={() => { setShowEditBillModal(false); setEditingBill(null); }} 
        onSave={() => { triggerUpdate(); setShowEditBillModal(false); setEditingBill(null); }} 
    />
)}
            {editingGeneralTransaction && (
              <EditTransactionModal
                transaction={editingGeneralTransaction}
                onSave={(id, date, value) => {
                  store.updateTransaction(id, { date, value });
                  setEditingGeneralTransaction(null);
                  triggerUpdate();
                }}
                onCancel={() => setEditingGeneralTransaction(null)}
              />
            )}

            {itemToDelete && itemToDelete.type !== 'FORECAST' && (
              <ConfirmationModal 
                message={itemToDelete.type === 'CARD'
                  ? "Excluir cartão e todos os seus lançamentos?"
                  : itemToDelete.type === 'TRANSACTION'
                  ? "Excluir este lançamento?"
                  : "Remover item?"
                }
                onConfirm={handleDelete}
                onCancel={() => setItemToDelete(null)}
              />
            )}

            {itemToDelete && itemToDelete.type === 'FORECAST' && (
              <Sheet title="Excluir receita prevista" subtitle="Excluir só deste mês ou também dos próximos?" onClose={() => setItemToDelete(null)} z={1020}
                footer={<div className="space-y-2">
                    <SheetChoice tone="dark" onClick={async () => { await store.deleteForecast(itemToDelete.id, 'ONLY_THIS', selectedMonth, selectedYear); setItemToDelete(null); triggerUpdate(); }}>Excluir só este mês</SheetChoice>
                    <SheetChoice tone="danger" onClick={async () => { await store.deleteForecast(itemToDelete.id, 'ALL_FUTURE', selectedMonth, selectedYear); setItemToDelete(null); triggerUpdate(); }}>Excluir este e os próximos</SheetChoice>
                    <SheetChoice tone="muted" onClick={() => setItemToDelete(null)}>Cancelar</SheetChoice>
                </div>}>
                <p className="text-sm text-gray-600">Os meses anteriores continuam como estão.</p>
              </Sheet>
            )}

            {billToDelete && (
              <Sheet title="Excluir conta fixa" subtitle="Excluir só deste mês ou também dos próximos?" onClose={() => setBillToDelete(null)} z={1020}
                footer={<div className="space-y-2">
                    <SheetChoice tone="dark" onClick={async () => { store.deleteFixedBill(billToDelete.id, 'ONLY_THIS', selectedMonth, selectedYear); setBillToDelete(null); triggerUpdate(); }}>Excluir só este mês</SheetChoice>
                    <SheetChoice tone="danger" onClick={async () => { store.deleteFixedBill(billToDelete.id, 'ALL_FUTURE', selectedMonth, selectedYear); setBillToDelete(null); triggerUpdate(); }}>Excluir este e os próximos</SheetChoice>
                    <SheetChoice tone="muted" onClick={() => setBillToDelete(null)}>Cancelar</SheetChoice>
                </div>}>
                <p className="text-sm text-gray-600">Os meses anteriores continuam como estão.</p>
              </Sheet>
            )}
        </div>
    );
};

const CardDetailModal: React.FC<{ card: CreditCard, month: number, year: number, onClose: () => void, onRefresh: () => void, onPay: () => void }> = ({ card, month, year, onClose, onRefresh, onPay }) => {
    const [hideValues] = useHideValues();
    const [, setLocalUpdate] = useState(0);
    const forceLocalUpdate = () => setLocalUpdate(prev => prev + 1);

    const currentInvoice = store.calculateCardInvoice(card.id, month, year);
    const paidValue = store.calculateTotalPaidOnInvoice(card.id, month, year);
    const transactions = store.getCardTransactions(card.id, month, year);
    const isPaid = store.isInvoicePaid(card.id, month, year);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

    let statusLabel = "Aberta";
    let statusColor = "text-orange-600 bg-orange-50";
    if (isPaid) { statusLabel = "Paga"; statusColor = "text-green-600 bg-green-50"; }
    else if (paidValue > 0) { statusLabel = "Parcial"; statusColor = "text-blue-600 bg-blue-50"; }

    const handleUpdateTransaction = (id: string, date: string, value: number) => {
        store.updateTransaction(id, { date, value });
        setEditingTransaction(null);
        forceLocalUpdate();
        onRefresh();
    };

    const handleDeleteTransaction = async (id: string) => {
        if (window.confirm("Deseja excluir este lançamento?")) {
            store.deleteTransaction(id);
            forceLocalUpdate();
            onRefresh();
        }
    };

    return (
        <>
            <Sheet title={card.name} subtitle="Fatura do mês" tall onClose={onClose}
                headerRight={<span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${statusColor}`}>{statusLabel}</span>}
                footer={currentInvoice > paidValue
                    ? <button type="button" onClick={onPay} className="w-full rounded-2xl bg-lyvo-primary py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-lyvo-dark active:scale-[.98]">Pagar fatura</button>
                    : <div className="w-full rounded-2xl bg-green-50 py-3.5 text-center text-sm font-bold text-green-700">Fatura quitada</div>}>
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-gray-50 p-4">
                    <div>
                        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Total da fatura</span>
                        <p className="text-lg font-black text-gray-900">{brl(currentInvoice, hideValues)}</p>
                    </div>
                    <div className="text-right">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Pago</span>
                        <p className="text-lg font-bold text-green-600">{brl(paidValue, hideValues)}</p>
                    </div>
                </div>

                <p className="pt-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Lançamentos do mês</p>
                {!transactions?.length && <p className="text-sm text-gray-500">Nenhum lançamento neste mês.</p>}
                <div className="space-y-2">
                    {transactions?.map(t => (
                        <div key={t.id} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-gray-900">{t.description}</p>
                                <p className="text-[11px] font-semibold text-gray-400">{formatDate(t.date)}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                <span className="mr-1 text-sm font-black text-gray-900">{brl(t.value, hideValues)}</span>
                                <button type="button" onClick={() => setEditingTransaction(t)} className="rounded-lg p-1.5 text-gray-400 hover:bg-blue-50 hover:text-blue-500" aria-label="Editar"><Edit2 className="h-4 w-4" /></button>
                                <button type="button" onClick={() => handleDeleteTransaction(t.id)} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500" aria-label="Excluir"><Trash2 className="h-4 w-4" /></button>
                            </div>
                        </div>
                    ))}
                </div>
            </Sheet>
            {editingTransaction && (
                <EditTransactionModal transaction={editingTransaction} onSave={handleUpdateTransaction} onCancel={() => setEditingTransaction(null)} />
            )}
        </>
    );
};

const EditTransactionModal: React.FC<{ transaction: Transaction, onSave: (id: string, date: string, val: number) => void, onCancel: () => void }> = ({ transaction, onSave, onCancel }) => {
    const [date, setDate] = useState(transaction.date.split('T')[0]);
    const [value, setValue] = useState(transaction.value.toString());
    const ok = parseFloat(value) > 0 && !!date;
    return (
        <Sheet title="Editar lançamento" subtitle={transaction.description} onClose={onCancel} z={1010}
            footer={<SheetActions onCancel={onCancel} disabled={!ok} onConfirm={() => onSave(transaction.id, new Date(date + 'T12:00:00').toISOString(), parseFloat(value))} />}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Valor (R$)"><input type="number" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} className={sheetField} /></Field>
                <Field label="Data"><input type="date" value={date} onChange={e => setDate(e.target.value)} className={sheetField} /></Field>
            </div>
        </Sheet>
    );
};

const PayInvoiceValueModal: React.FC<{ fullValue: number, alreadyPaid: number, onConfirm: (val: number) => void, onCancel: () => void }> = ({ fullValue, alreadyPaid, onConfirm, onCancel }) => {
    const remaining = Math.max(0, fullValue - alreadyPaid);
    const [amount, setAmount] = useState(remaining.toFixed(2));
    return (
        <Sheet title="Pagar fatura" subtitle={`Falta pagar ${remaining.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`} onClose={onCancel} z={1010}
            footer={<SheetActions onCancel={onCancel} confirmLabel="Confirmar pagamento" disabled={!(parseFloat(amount) > 0)} onConfirm={() => onConfirm(parseFloat(amount))} />}>
            <div className="flex items-baseline justify-center gap-1 rounded-2xl bg-gray-50 py-2">
                <span className="text-xl font-bold text-gray-400">R$</span>
                <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className="w-44 bg-transparent text-center text-3xl font-black text-gray-900 outline-none" />
            </div>
        </Sheet>
    );
};

const AddFixedBillModal: React.FC<{ selectedMonth: number, selectedYear: number, onClose: () => void, onSave: () => void }> = ({ selectedMonth, selectedYear, onClose, onSave }) => {
    const [name, setName] = useState('');
    const [value, setValue] = useState('');
    const [dueDay, setDueDay] = useState('5');
    const [isRecurring, setIsRecurring] = useState(true);
    const [durationMonths, setDurationMonths] = useState('1');
    const availableCategories = store.budgetLimits.map(l => l.category);
    const [category, setCategory] = useState(availableCategories[0] || 'Geral');
    const ok = !!name.trim() && parseFloat(value) > 0;

    const save = () => {
        if (!ok) return;
        store.addFixedBill({ name, baseValue: parseFloat(value), dueDay: parseInt(dueDay), category, isRecurring }, selectedMonth, selectedYear);
        onSave();
    };

    return (
        <Sheet title="Nova conta fixa" onClose={onClose} footer={<SheetActions onCancel={onClose} onConfirm={save} confirmLabel="Adicionar" disabled={!ok} />}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Descrição"><input type="text" placeholder="Ex.: Aluguel" value={name} onChange={e => setName(e.target.value)} className={sheetField} /></Field>
                <Field label="Valor (R$)"><input type="number" inputMode="decimal" placeholder="0,00" value={value} onChange={e => setValue(e.target.value)} className={sheetField} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Vence todo dia"><input type="number" inputMode="numeric" min={1} max={31} value={dueDay} onChange={e => setDueDay(e.target.value)} className={sheetField} /></Field>
                <Field label="Categoria">
                    <select value={category} onChange={e => setCategory(e.target.value)} className={sheetField}>
                        {availableCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                </Field>
            </div>
            <Field label="Repetição">
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button type="button" onClick={() => setIsRecurring(true)} className={`${sheetChip(isRecurring)} py-2.5`}>Todo mês</button>
                    <button type="button" onClick={() => setIsRecurring(false)} className={`${sheetChip(!isRecurring)} py-2.5`}>Por alguns meses</button>
                </div>
            </Field>
            {!isRecurring && (
                <Field label="Quantos meses?"><input type="number" inputMode="numeric" value={durationMonths} onChange={e => setDurationMonths(e.target.value)} className={sheetField} /></Field>
            )}
        </Sheet>
    );
};

const EditFixedBillModal: React.FC<{
    bill: FixedBill,
    selectedMonth: number,
    selectedYear: number,
    onClose: () => void,
    onSave: () => void
}> = ({ bill, selectedMonth, selectedYear, onClose, onSave }) => {
    const [name, setName] = useState(bill.name);
    const [value, setValue] = useState(bill.baseValue.toString());
    const [dueDay, setDueDay] = useState(bill.dueDay.toString());
    const [category, setCategory] = useState(bill.category);
    const availableCategories = store.budgetLimits.map(l => l.category);

    const handleUpdate = async (mode: 'ONLY_THIS' | 'ALL_FUTURE') => {
        if (name && value) {
            await store.updateFixedBill(bill.id, { name, baseValue: parseFloat(value), dueDay: parseInt(dueDay), category }, mode, selectedMonth, selectedYear);
            onSave();
        }
    };

    return (
        <Sheet title="Editar conta fixa" onClose={onClose}
            footer={<div className="space-y-2">
                <SheetChoice tone="dark" onClick={() => handleUpdate('ONLY_THIS')}>Alterar só este mês</SheetChoice>
                <SheetChoice onClick={() => handleUpdate('ALL_FUTURE')}>Alterar este e os próximos</SheetChoice>
            </div>}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Descrição"><input type="text" value={name} onChange={e => setName(e.target.value)} className={sheetField} /></Field>
                <Field label="Valor (R$)"><input type="number" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} className={sheetField} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Vence todo dia"><input type="number" inputMode="numeric" value={dueDay} onChange={e => setDueDay(e.target.value)} className={sheetField} /></Field>
                <Field label="Categoria">
                    <select value={category} onChange={e => setCategory(e.target.value)} className={sheetField}>
                        {availableCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                </Field>
            </div>
        </Sheet>
    );
};

const AddForecastModal: React.FC<{ selectedMonth: number, selectedYear: number, initialData?: Forecast | null, onClose: () => void, onSave: () => void }> = ({ selectedMonth, selectedYear, initialData, onClose, onSave }) => {
    const [description, setDescription] = useState(initialData?.description || '');
    const [value, setValue] = useState(initialData?.value?.toString() || '');
    const [category, setCategory] = useState(initialData?.category || 'Salário');
    const [expectedDate, setExpectedDate] = useState(initialData?.expectedDate?.split('T')[0] || new Date(selectedYear, selectedMonth, 15).toISOString().split('T')[0]);
    const [isRecurring, setIsRecurring] = useState(initialData?.isRecurring || false);
    const ok = !!description.trim() && parseFloat(value) > 0;

    const handleSave = () => {
        if (!ok) return;
        const payload = { description, value: parseFloat(value), category, expectedDate: new Date(expectedDate + 'T12:00:00').toISOString(), isRecurring };
        if (initialData) store.updateForecast(initialData.id, payload);
        else store.addForecast({ ...payload, type: 'EXPECTED_INCOME' }, selectedMonth, selectedYear);
        onSave();
    };

    return (
        <Sheet title={initialData ? 'Editar receita prevista' : 'Nova receita prevista'} dot="#10B981" onClose={onClose}
            footer={<SheetActions onCancel={onClose} onConfirm={handleSave} disabled={!ok} />}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Nome"><input type="text" placeholder="Ex.: Salário" value={description} onChange={e => setDescription(e.target.value)} className={sheetField} /></Field>
                <Field label="Valor (R$)"><input type="number" inputMode="decimal" placeholder="0,00" value={value} onChange={e => setValue(e.target.value)} className={sheetField} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Data esperada"><input type="date" value={expectedDate} onChange={e => setExpectedDate(e.target.value)} className={sheetField} /></Field>
                <Field label="Categoria">
                    <select value={category} onChange={e => setCategory(e.target.value)} className={sheetField}>
                        <option value="Salário">Salário</option>
                        <option value="Comissão">Comissão</option>
                        <option value="Freelancer">Freelancer</option>
                        <option value="Outras">Outras</option>
                    </select>
                </Field>
            </div>
            <button type="button" onClick={() => setIsRecurring(!isRecurring)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3 text-left">
                <div>
                    <p className="text-sm font-bold text-gray-900">Repetir todo mês</p>
                    <p className="text-xs text-gray-500">Ex.: salário que cai sempre no mesmo dia</p>
                </div>
                <span className={`flex h-6 w-10 shrink-0 items-center rounded-full p-1 transition-colors ${isRecurring ? 'bg-lyvo-primary' : 'bg-gray-300'}`}>
                    <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${isRecurring ? 'translate-x-4' : ''}`} />
                </span>
            </button>
        </Sheet>
    );
};

const AddCreditCardModal: React.FC<{ initialData?: CreditCard | null, onClose: () => void, onSave: () => void }> = ({ initialData, onClose, onSave }) => {
    const [name, setName] = useState(initialData?.name || '');
    const [limit, setLimit] = useState(initialData?.limit?.toString() || '');
    const [dueDay, setDueDay] = useState(initialData?.dueDay?.toString() || '10');
    const [bestDay, setBestDay] = useState(initialData?.bestPurchaseDay?.toString() || '3');
    const ok = !!name.trim() && parseFloat(limit) > 0;

    const handleSave = () => {
        if (!ok) return;
        if (initialData) store.updateCreditCard(initialData.id, { name, limit: parseFloat(limit), dueDay: parseInt(dueDay), bestPurchaseDay: parseInt(bestDay) });
        else store.addCreditCard({ name, limit: parseFloat(limit), dueDay: parseInt(dueDay), bestPurchaseDay: parseInt(bestDay), color: 'bg-lyvo-accent', brand: 'mastercard' });
        onSave();
    };

    return (
        <Sheet title={initialData ? 'Editar cartão' : 'Novo cartão'} onClose={onClose} footer={<SheetActions onCancel={onClose} onConfirm={handleSave} disabled={!ok} />}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Nome"><input type="text" placeholder="Ex.: Nubank" value={name} onChange={(e) => setName(e.target.value)} className={sheetField} /></Field>
                <Field label="Limite (R$)"><input type="number" inputMode="decimal" placeholder="0,00" value={limit} onChange={(e) => setLimit(e.target.value)} className={sheetField} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Vence dia"><input type="number" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} className={sheetField} /></Field>
                <Field label="Melhor dia de compra"><input type="number" inputMode="numeric" value={bestDay} onChange={(e) => setBestDay(e.target.value)} className={sheetField} /></Field>
            </div>
        </Sheet>
    );
};

const CategoryModal: React.FC<{ initialData?: BudgetLimit | null, onClose: () => void, onSave: () => void }> = ({ initialData, onClose, onSave }) => {
    const [name, setName] = useState(initialData?.category || '');
    const [limit, setLimit] = useState(initialData?.monthlyLimit?.toString() || '');
    const ok = !!name.trim() && parseFloat(limit) > 0;
    const save = () => {
        if (!ok) return;
        if (initialData) store.updateBudgetLimit(initialData.id, name, parseFloat(limit)); else store.addBudgetLimit(name, parseFloat(limit));
        onSave();
    };
    return (
        <Sheet title={initialData ? 'Editar categoria' : 'Nova categoria'} onClose={onClose} footer={<SheetActions onCancel={onClose} onConfirm={save} disabled={!ok} />}>
            <div className="grid grid-cols-2 gap-3">
                <Field label="Nome"><input type="text" placeholder="Ex.: Mercado" value={name} onChange={(e) => setName(e.target.value)} className={sheetField} /></Field>
                <Field label="Limite por mês (R$)"><input type="number" inputMode="decimal" placeholder="0,00" value={limit} onChange={(e) => setLimit(e.target.value)} className={sheetField} /></Field>
            </div>
        </Sheet>
    );
};

const ConfirmationModal: React.FC<{ message: string, onConfirm: () => void, onCancel: () => void }> = ({ message, onConfirm, onCancel }) => (
    <Sheet title="Confirmar exclusão" onClose={onCancel} z={1020}
        footer={<SheetActions onCancel={onCancel} cancelLabel="Não" onConfirm={onConfirm} confirmLabel="Sim, excluir" danger />}>
        <div className="flex items-start gap-3 rounded-2xl bg-red-50 p-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
            <p className="text-sm text-gray-700">{message}</p>
        </div>
    </Sheet>
);

export default FinanceDashboard;

// ─── card de saldo com escolha de cálculo ───────────────────────────────────
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthKeyOf = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;
const monthLabelOf = (k: string) => `${MONTH_NAMES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;

function BalanceCard({ balance, month, year }: { balance: number; month: number; year: number }) {
    const [hideValues] = useHideValues();
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const prefs = store.balancePrefs;
    const now = new Date();
    const selected = monthKeyOf(year, month);
    const current = monthKeyOf(now.getFullYear(), now.getMonth());
    const nextMonth = monthKeyOf(now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(), (now.getMonth() + 1) % 12);
    const restartActive = prefs.mode === 'accumulated' && prefs.startMonth && selected >= prefs.startMonth;

    const title = prefs.mode === 'monthly' ? 'Resultado do mês' : 'Saldo acumulado';
    const sub = prefs.mode === 'monthly'
        ? 'entradas − saídas deste mês'
        : selected > current
            ? 'saldo de hoje (mês ainda não começou)'
            : `${restartActive ? `desde ${monthLabelOf(prefs.startMonth!)}` : 'de todos os meses'} até ${selected === current ? 'hoje' : `o fim de ${MONTH_NAMES[month]}`}`;

    const save = async (p: { mode: 'accumulated' | 'monthly'; startMonth?: string | null }) => {
        setSaving(true);
        try { await store.setBalancePrefs({ startMonth: prefs.startMonth || null, ...p }); setOpen(false); }
        catch (e) { console.error(e); alert('Não consegui salvar agora. Tente de novo.'); }
        finally { setSaving(false); }
    };

    const Option = ({ active, title: t, desc, onClick }: { active: boolean; title: string; desc: string; onClick: () => void }) => (
        <button disabled={saving} onClick={onClick} className={`w-full rounded-xl p-3 text-left transition ${active ? 'bg-teal-50 ring-2 ring-lyvo-primary' : 'bg-gray-50 hover:bg-gray-100'}`}>
            <p className="text-sm font-bold text-gray-900">{t}</p>
            <p className="text-xs text-gray-500">{desc}</p>
        </button>
    );

    return (
        <div className="relative bg-gradient-to-br from-lyvo-primary to-lyvo-dark p-4 rounded-2xl shadow-md border-l-4 border-lyvo-light text-white flex justify-between items-center">
            <div className="min-w-0">
                <p className="text-xs text-white/80 font-medium uppercase">{title}</p>
                <p className="text-2xl font-bold mt-1 text-white">{brl(balance, hideValues)}</p>
                <p className="text-[10px] text-white/70 mt-0.5">{sub}</p>
            </div>
            <button onClick={() => setOpen(true)} className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white hover:bg-white/25" aria-label="Como calcular o saldo">
                Ajustar
            </button>

            {open && (
                <Sheet title="Como calcular seu saldo" onClose={() => setOpen(false)}>
                        <p className="text-xs text-gray-500">Escolha o que o card verde mostra. Nenhuma opção apaga seus lançamentos, e você pode trocar quando quiser.</p>
                        <Option active={prefs.mode === 'accumulated' && !prefs.startMonth} title="Saldo acumulado (padrão)"
                            desc="O que sobra de um mês passa para o próximo, como numa conta bancária. Ex.: sobrou R$ 300 em outubro e R$ 200 em novembro → novembro mostra R$ 500."
                            onClick={() => save({ mode: 'accumulated', startMonth: null })} />
                        <Option active={prefs.mode === 'monthly'} title="Só o resultado de cada mês"
                            desc="Nada passa de um mês para o outro: cada mês mostra apenas o que entrou menos o que saiu nele. Ex.: novembro mostra R$ 200, mesmo que tenha sobrado dinheiro em outubro."
                            onClick={() => save({ mode: 'monthly' })} />
                        <Option active={prefs.mode === 'accumulated' && !!prefs.startMonth}
                            title={prefs.startMonth ? `Zerado em ${monthLabelOf(prefs.startMonth)}, acumulando desde então` : `Zerar e voltar a acumular a partir de ${monthLabelOf(nextMonth)}`}
                            desc={prefs.startMonth
                                ? `O saldo antigo foi deixado de lado em ${monthLabelOf(prefs.startMonth)} e, desde lá, os meses voltaram a se somar. Meses anteriores continuam com o histórico. Toque para zerar de novo a partir de ${monthLabelOf(nextMonth)}.`
                                : `Bom para "virar a página" de um saldo negativo ou antigo: ${monthLabelOf(nextMonth)} começa do zero e, a partir dele, os meses voltam a se somar. Os meses anteriores continuam como estão.`}
                            onClick={() => save({ mode: 'accumulated', startMonth: nextMonth })} />
                </Sheet>
            )}
        </div>
    );
}


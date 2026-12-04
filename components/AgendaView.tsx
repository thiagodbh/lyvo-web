import { isSubscription, isCardSubscription, chargesIn } from '../services/subscriptions';
import { useGoogleLogin } from '@react-oauth/google';
import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Plus, X, RefreshCw, MapPin, Clock, Check, ArrowLeftRight } from 'lucide-react';
import { store } from "../services/firestoreStore";
import { CalendarEvent, CalendarConnection, CalendarCategory } from '../types';
import { getFunctions, httpsCallable } from "firebase/functions";
import { getApp } from "firebase/app";

// ─── Helpers ─────────────────────────────────────────────────────────────────
const isSameDate = (a: Date, b: Date) =>
      a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

// Converte ISO UTC para string local compatível com datetime-local input
const toLocalDatetimeInput = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const HOURS = Array.from({ length: 24 }, (_, i) => i);

const formatHour = (h: number) => {
      if (h === 0) return '';
      return `${String(h).padStart(2, '0')}:00`;
};

const COLOR_OPTIONS = [
  { id: 'blue',   bg: 'bg-blue-500',   ring: 'ring-blue-500',   hex: '#3b82f6' },
  { id: 'green',  bg: 'bg-green-500',  ring: 'ring-green-500',  hex: '#22c55e' },
  { id: 'red',    bg: 'bg-red-500',    ring: 'ring-red-500',    hex: '#ef4444' },
  { id: 'purple', bg: 'bg-purple-500', ring: 'ring-purple-500', hex: '#a855f7' },
  { id: 'yellow', bg: 'bg-yellow-400', ring: 'ring-yellow-400', hex: '#facc15' },
  { id: 'pink',   bg: 'bg-pink-500',   ring: 'ring-pink-500',   hex: '#ec4899' },
  { id: 'orange', bg: 'bg-orange-500', ring: 'ring-orange-500', hex: '#f97316' },
  { id: 'teal',   bg: 'bg-teal-500',   ring: 'ring-teal-500',   hex: '#14b8a6' },
];

const DEFAULT_COLOR = { bg: 'bg-blue-500', text: 'text-white' };

const getEventColor = (event: CalendarEvent, categories: CalendarCategory[] = []) => {
  if (event.categoryId) {
    const cat = categories.find(c => c.id === event.categoryId);
    if (cat) {
      const found = COLOR_OPTIONS.find(c => c.hex === cat.color);
      if (found) return { bg: found.bg, text: 'text-white' };
    }
  }
  if (event.color) {
    const found = COLOR_OPTIONS.find(c => c.hex === event.color);
    if (found) return { bg: found.bg, text: 'text-white' };
  }
  if (event.source === 'GOOGLE') return DEFAULT_COLOR;
  return { bg: 'bg-green-500', text: 'text-white' };
};

// ─── Mini-calendario (sidebar) ────────────────────────────────────────────────
const MiniCalendar: React.FC<{ selectedDate: Date; onSelect: (d: Date) => void }> = ({ selectedDate, onSelect }) => {
      const [viewDate, setViewDate] = useState(new Date(selectedDate));
      const today = new Date();
      const year = viewDate.getFullYear();
      const month = viewDate.getMonth();
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();

      return (
              <div className="w-full select-none px-2">
                    <div className="flex items-center justify-between mb-2 px-1">
                            <span className="text-sm font-medium text-gray-700 capitalize">
                                {viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                            </span>
                            <div className="flex gap-0.5">
                                      <button onClick={() => { const d = new Date(viewDate); d.setMonth(d.getMonth() - 1); setViewDate(d); }}
                                                      className="p-0.5 rounded hover:bg-gray-100 text-gray-500">
                                                  <ChevronLeft className="w-4 h-4" />
                                      </button>
                                      <button onClick={() => { const d = new Date(viewDate); d.setMonth(d.getMonth() + 1); setViewDate(d); }}
                                                      className="p-0.5 rounded hover:bg-gray-100 text-gray-500">
                                                  <ChevronRight className="w-4 h-4" />
                                      </button>
                            </div>
                    </div>
                    <div className="grid grid-cols-7 mb-1">
                        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
                            <div key={i} className="text-center text-[11px] font-medium text-gray-400 py-0.5">{d}</div>
                          ))}
                    </div>
                    <div className="grid grid-cols-7 gap-y-0.5">
                        {Array(firstDay).fill(null).map((_, i) => <div key={`b${i}`} />)}
                        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
                            const d = new Date(year, month, day);
                            const isSelected = isSameDate(d, selectedDate);
                            const isToday = isSameDate(d, today);
                            return (
                                            <button key={day} onClick={() => onSelect(d)}
                                                              className={`h-7 w-7 mx-auto flex items-center justify-center rounded-full text-xs transition-all
                                                                              ${isSelected ? 'bg-blue-600 text-white font-bold' :
                                                                                                  isToday ? 'text-blue-600 font-bold hover:bg-blue-50' :
                                                                                                    'text-gray-700 hover:bg-gray-100'}`}>
                                                {day}
                                            </button>
                                          );
              })}
                    </div>
              </div>
            );
};

// ─── Componente principal ─────────────────────────────────────────────────────
type ViewMode = 'DAY' | 'WEEK' | 'MONTH';

/** Marca "G" do Google (botão de conectar com o Google). */
const GoogleG: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>
);

const BANNER_KEY = 'lyvo_gcal_banner_hidden_until';
const bannerHidden = () => { try { return Number(localStorage.getItem(BANNER_KEY) || 0) > Date.now(); } catch { return false; } };
const syncTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const today = isSameDate(d, new Date());
  return today ? `hoje às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

const AgendaView: React.FC = () => {
      const [viewMode, setViewMode] = useState<ViewMode>('WEEK');
      const [selectedDate, setSelectedDate] = useState(new Date());
      const [events, setEvents] = useState<CalendarEvent[]>([]);
      const [connections, setConnections] = useState<CalendarConnection[]>([]);
      const [showSyncModal, setShowSyncModal] = useState(false);
      const [showEditModal, setShowEditModal] = useState(false);
      const [editingEvent, setEditingEvent] = useState<Partial<CalendarEvent> | null>(null);
      const [forceUpdate, setForceUpdate] = useState(0);
      const [isSyncing, setIsSyncing] = useState(false);
      const [showDeleteRecurringModal, setShowDeleteRecurringModal] = useState(false);
      const [currentOccurrenceDate, setCurrentOccurrenceDate] = useState<Date | null>(null);
      const [categories, setCategories] = useState<CalendarCategory[]>([]);
      const [showAddCategoryForm, setShowAddCategoryForm] = useState(false);
      const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
      const [categoryDraft, setCategoryDraft] = useState({ name: '', color: '#3b82f6' });
      const gridRef = useRef<HTMLDivElement>(null);
      const hasAutoSynced = useRef(false);
      const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
      const [hideBanner, setHideBanner] = useState(bannerHidden());
      const googleConn = connections.find(c => c.source === 'GOOGLE');
      const isConnected = googleConn?.connectionStatus === 'CONNECTED';
      const openSync = () => { setSyncMsg(null); setShowSyncModal(true); };
      const dismissBanner = () => { try { localStorage.setItem(BANNER_KEY, String(Date.now() + 7 * 864e5)); } catch { /* */ } setHideBanner(true); };
    
      const fns = getFunctions(getApp(), "us-central1");
      const googleConnectFn = httpsCallable(fns, "googleConnect");
      const googleSyncFn = httpsCallable(fns, "googleSync");
    
      // Scroll para hora atual
      useEffect(() => {
              if (gridRef.current && (viewMode === 'DAY' || viewMode === 'WEEK')) {
                        const h = new Date().getHours();
                        gridRef.current.scrollTop = Math.max(0, h * 60 - 120);
              }
      }, [viewMode]);
    
      // Carrega dados do store + auto-sync Google na primeira carga
      useEffect(() => {
              setEvents(store.getConsolidatedEvents());
              const conns = [...store.calendarConnections];
              setConnections(conns);
              setCategories([...store.categories]);

              if (!hasAutoSynced.current) {
                const googleConn = conns.find(c => c.source === 'GOOGLE' && c.connectionStatus === 'CONNECTED');
                if (googleConn) {
                  hasAutoSynced.current = true;
                  setIsSyncing(true);
                  googleSyncFn({})
                    .then(() => setForceUpdate(p => p + 1))
                    .catch(() => {})
                    .finally(() => setIsSyncing(false));
                }
              }
      }, [forceUpdate, showSyncModal]);
    
      // Escuta mudancas do Firestore em tempo real
      useEffect(() => {
              const handler = () => setForceUpdate(p => p + 1);
              window.addEventListener('lyvo:data-changed', handler);
              return () => window.removeEventListener('lyvo:data-changed', handler);
      }, []);

      // Pede permissão e configura FCM push
      useEffect(() => {
              const setupPush = async () => {
                if (!('Notification' in window)) return;
                const permission = Notification.permission === 'default'
                  ? await Notification.requestPermission()
                  : Notification.permission;
                if (permission !== 'granted') return;

                try {
                  const { getFirebaseMessaging } = await import('../services/firebase');
                  const { getToken } = await import('firebase/messaging');
                  const messaging = await getFirebaseMessaging();
                  if (!messaging) return;

                  const VAPID_KEY = 'BLPQrUn_Ku0BhKVvTyWPUZJPpKiq_OFQpT_J0VqIoNUZnxlerJG4knf-Uo7bcVuTplV4jhSPLp_hj1OrLnenmmo';

                  const token = await getToken(messaging, { vapidKey: VAPID_KEY });
                  if (token) await store.saveFcmToken(token);
                } catch { /* browser não suporta, ignora */ }
              };
              setupPush();
      }, []);

      // Verifica lembretes a cada minuto
      useEffect(() => {
              const checkReminders = () => {
                if (!('Notification' in window) || Notification.permission !== 'granted') return;
                const now = new Date();
                events.forEach(event => {
                  const rem = event.reminderMinutes;
                  if (!rem) return;
                  const eventTime = new Date(event.dateTime);
                  const minutesUntil = (eventTime.getTime() - now.getTime()) / 60000;
                  if (minutesUntil > rem - 1 && minutesUntil <= rem) {
                    const n = new Notification(`⏰ ${event.title}`, {
                      body: `Começa em ${rem < 60 ? rem + ' min' : rem / 60 + 'h'}${event.location ? ' · ' + event.location : ''}`,
                      icon: '/icons/icon-192.png',
                      tag: `${event.id}-${rem}`,
                    });
                    n.onclick = () => window.focus();
                  }
                });
              };
              const interval = setInterval(checkReminders, 60000);
              return () => clearInterval(interval);
      }, [events]);
    
      // ─── Google OAuth ──────────────────────────────────────────────────────────
      const loginComGoogle = useGoogleLogin({
              flow: 'auth-code',
              scope: 'https://www.googleapis.com/auth/calendar.events',
              access_type: 'offline',
              prompt: 'consent',
              onSuccess: async (codeResponse) => {
                        try {
                                    setIsSyncing(true);
                                    await googleConnectFn({ code: codeResponse.code });
                                    const result: any = await googleSyncFn({});
                                    setForceUpdate(p => p + 1);
                                    setShowSyncModal(true);
                                    setSyncMsg({ ok: true, text: `Conectado! ${result.data?.count ?? 0} evento(s) do Google trazidos para o Lyvo.` });
                        } catch (error: any) {
                                    console.error('Erro Google:', error);
                                    setSyncMsg({ ok: false, text: 'Não deu para conectar agora. Tente de novo em instantes.' });
                        } finally {
                                    setIsSyncing(false);
                        }
              },
              onError: (err) => { console.error(err); setSyncMsg({ ok: false, text: 'O login no Google foi cancelado ou falhou.' }); },
      });
    
      const handleManualSync = async () => {
              try {
                        setIsSyncing(true);
                        const result: any = await googleSyncFn({});
                        setForceUpdate(p => p + 1);
                        setSyncMsg({ ok: true, text: `Tudo em dia: ${result.data?.count ?? 0} evento(s) atualizados.` });
              } catch (error: any) {
                        console.error(error);
                        setSyncMsg({ ok: false, text: 'Não deu para sincronizar agora. Tente de novo em instantes.' });
              } finally {
                        setIsSyncing(false);
              }
      };
    
      // ─── Navegacao ────────────────────────────────────────────────────────────
      const navigate = (dir: 'prev' | 'next') => {
              const d = new Date(selectedDate);
              const delta = dir === 'next' ? 1 : -1;
              if (viewMode === 'MONTH') d.setMonth(d.getMonth() + delta);
              else if (viewMode === 'WEEK') d.setDate(d.getDate() + delta * 7);
              else d.setDate(d.getDate() + delta);
              setSelectedDate(d);
      };
    
      const goToday = () => setSelectedDate(new Date());
    
      // ─── Helpers de eventos ───────────────────────────────────────────────────
      const getEventsForDate = (date: Date) => {
              const pad = (n: number) => String(n).padStart(2, '0');
              const dateStr = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
              return events.filter(e => {
                        const ed = new Date(e.dateTime);
                        if (isSameDate(ed, date)) return true;
                        if (e.recurringDays?.includes(date.getDay())) {
                          // Only show from the creation date forward
                          const startDate = new Date(e.dateTime);
                          startDate.setHours(0, 0, 0, 0);
                          if (date < startDate) return false;
                          // Respect recurringEndDate
                          if (e.recurringEndDate && dateStr > e.recurringEndDate) return false;
                          if (e.recurringExceptions?.includes(dateStr)) return false;
                          return true;
                        }
                        return false;
              });
      };
    
      const getWeekDays = (date: Date): Date[] => {
              const start = new Date(date);
              start.setDate(start.getDate() - start.getDay());
              return Array.from({ length: 7 }, (_, i) => {
                        const d = new Date(start);
                        d.setDate(start.getDate() + i);
                        return d;
              });
      };
    
      // ─── Acoes de evento ──────────────────────────────────────────────────────
      const handleOpenCreate = (date?: Date, hour?: number) => {
              const dt = date ? new Date(date) : new Date(selectedDate);
              if (hour !== undefined) dt.setHours(hour, 0, 0, 0);
              setEditingEvent({ title: '', dateTime: dt.toISOString(), type: 'EVENT', status: 'PENDING', location: '', description: '' });
              setShowEditModal(true);
      };
    
      const handleEditEvent = (event: CalendarEvent, occurrenceDate?: Date) => {
              setCurrentOccurrenceDate(occurrenceDate || null);
              setEditingEvent(event);
              setShowEditModal(true);
      };
    
      const handleSaveEvent = async () => {
              if (!editingEvent?.title || !editingEvent.dateTime) return;
              try {
                        if (editingEvent.id) await store.updateEvent(editingEvent as CalendarEvent);
                        else await store.addEvent(editingEvent as Omit<CalendarEvent, 'id' | 'source'>);
                        setShowEditModal(false);
                        setEditingEvent(null);
                        setForceUpdate(p => p + 1);
              } catch { alert('Erro ao salvar.'); }
      };
    
      const handleDelete = async (id: string) => {
              const ev = editingEvent as any;
              if (ev?.recurringDays?.length > 0) {
                setShowDeleteRecurringModal(true);
                return;
              }
              if (!confirm('Excluir este compromisso?')) return;
              await store.deleteEvent(id, ev?.googleEventId);
              setShowEditModal(false);
              setForceUpdate(p => p + 1);
      };

      const handleDeleteRecurring = async (mode: 'THIS' | 'FORWARD' | 'ALL') => {
              setShowDeleteRecurringModal(false);
              if (!editingEvent?.id) return;
              const ev = editingEvent as any;
              const pad = (n: number) => String(n).padStart(2, '0');
              if (mode === 'ALL') {
                await store.deleteEvent(editingEvent.id, ev.googleEventId);
              } else if (mode === 'THIS' && currentOccurrenceDate) {
                const dateStr = `${currentOccurrenceDate.getFullYear()}-${pad(currentOccurrenceDate.getMonth() + 1)}-${pad(currentOccurrenceDate.getDate())}`;
                const exceptions = [...(ev.recurringExceptions || []), dateStr];
                await store.updateEvent({ ...editingEvent as CalendarEvent, recurringExceptions: exceptions });
              } else if (mode === 'FORWARD' && currentOccurrenceDate) {
                // Set recurringEndDate to the day before this occurrence
                const endDate = new Date(currentOccurrenceDate);
                endDate.setDate(endDate.getDate() - 1);
                const endDateStr = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}`;
                await store.updateEvent({ ...editingEvent as CalendarEvent, recurringEndDate: endDateStr });
              }
              setShowEditModal(false);
              setForceUpdate(p => p + 1);
      };
    
      const toggleConnection = (id: string) => {
              store.toggleConnection(id);
              setConnections([...store.calendarConnections]);
      };
    
      // ─── Vencimentos financeiros do dia ──────────────────────────────────────
      const getFinanceItemsForDate = (date: Date) => {
              const pad = (n: number) => String(n).padStart(2, '0');
              const monthStr = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
              const items: Array<{ id: string; title: string; value: number; isPaid: boolean }> = [];

              store.fixedBills.forEach(bill => {
                if (bill.dueDay !== date.getDate()) return;
                if (monthStr < bill.startMonth) return;
                if ((bill as any).endedAt && monthStr >= (bill as any).endedAt) return;
                if (bill.skippedMonths.includes(monthStr)) return;
                if (isSubscription(bill)) {
                  // assinatura: aparece só nos meses em que cobra; no cartão, "paga" = já lançada na fatura
                  if (!chargesIn(bill, monthStr)) return;
                  const paid = isCardSubscription(bill) ? !!store.getSubscriptionCharge(bill.id, monthStr) : bill.paidMonths.includes(monthStr);
                  items.push({ id: `bill-${bill.id}`, title: `${bill.name} (assinatura)`, value: bill.baseValue, isPaid: paid });
                  return;
                }
                items.push({ id: `bill-${bill.id}`, title: bill.name, value: bill.baseValue, isPaid: bill.paidMonths.includes(monthStr) });
              });

              store.forecasts.forEach(f => {
                if (!f.expectedDate) return;
                const fd = new Date(f.expectedDate);
                if (fd.getDate() !== date.getDate()) return;
                if (f.skippedMonths.includes(monthStr)) return;
                if ((f as any).endedAt && monthStr >= (f as any).endedAt) return;
                if (!f.isRecurring && f.startMonth !== monthStr) return;
                items.push({ id: `forecast-${f.id}`, title: f.description, value: f.value, isPaid: f.status !== 'PENDING' });
              });

              return items;
      };

      // ─── Titulo do header ──────────────────────────────────────────────────────
      const headerTitle = () => {
              if (viewMode === 'MONTH')
                        return selectedDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
              if (viewMode === 'WEEK') {
                        const days = getWeekDays(selectedDate);
                        return `${days[0].toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} - ${days[6].toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
              }
              return selectedDate.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      };
    
      // ─── Linha de tempo atual ─────────────────────────────────────────────────
      const CurrentTimeLine: React.FC = () => {
              const now = new Date();
              const pct = (now.getHours() * 60 + now.getMinutes()) / (24 * 60) * 100;
              return (
                        <div className="absolute left-0 right-0 z-10 pointer-events-none" style={{ top: `${pct}%` }}>
                                <div className="flex items-center">
                                          <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
                                          <div className="flex-1 h-px bg-red-500" />
                                </div>
                        </div>
                      );
      };
    
      // ─── Grade horaria (Dia ou Semana) ────────────────────────────────────────
      const renderTimeGrid = (days: Date[]) => (
              <div className="flex flex-col flex-1 overflow-hidden">
                  {/* Header dos dias */}
                    <div className="flex border-b border-gray-200 bg-white shrink-0">
                            <div className="w-14 shrink-0" />
                        {days.map((day, i) => {
                            const isToday = isSameDate(day, new Date());
                            return (
                                            <div key={i} className="flex-1 flex flex-col items-center py-2 border-l border-gray-100 first:border-l-0">
                                                          <span className={`text-xs font-medium uppercase ${isToday ? 'text-blue-600' : 'text-gray-500'}`}>
                                                              {day.toLocaleDateString('pt-BR', { weekday: 'short' })}
                                                          </span>
                                                          <span onClick={() => { setSelectedDate(day); setViewMode('DAY'); }}
                                                                              className={`w-9 h-9 flex items-center justify-center rounded-full cursor-pointer text-xl font-semibold mt-0.5
                                                                                                ${isToday ? 'bg-blue-600 text-white' : 'text-gray-800 hover:bg-gray-100'}`}>
                                                              {day.getDate()}
                                                          </span>
                                            </div>
                                          );
              })}
                    </div>
                  {/* Faixa de vencimentos */}
                  {days.some(d => getFinanceItemsForDate(d).length > 0) && (
                    <div className="flex border-b border-amber-100 bg-amber-50/40 shrink-0">
                      <div className="w-14 shrink-0 flex items-start justify-end pr-2 pt-1.5">
                        <span className="text-[9px] font-bold text-amber-500 uppercase">Venc.</span>
                      </div>
                      {days.map((day, i) => {
                        const items = getFinanceItemsForDate(day);
                        return (
                          <div key={i} className="flex-1 border-l border-amber-100 first:border-l-0 px-1 py-1 space-y-0.5 min-h-[28px]">
                            {items.map(item => (
                              <div key={item.id} title={`R$ ${item.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded truncate flex items-center gap-1 ${item.isPaid ? 'bg-gray-200 text-gray-400 line-through' : 'bg-amber-200 text-amber-800'}`}>
                                <span>💳</span>
                                <span className="truncate">{item.title}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Grade com scroll */}
                    <div ref={gridRef} className="flex-1 overflow-y-auto relative">
                            <div className="flex" style={{ minHeight: `${24 * 60}px` }}>
                                {/* Coluna de horas */}
                                      <div className="w-14 shrink-0 relative">
                                          {HOURS.map(h => (
                                <div key={h} className="absolute w-full pr-2 flex justify-end"
                                                    style={{ top: `${h * 60}px`, height: '60px' }}>
                                                <span className="text-[10px] text-gray-400 -mt-2">{formatHour(h)}</span>
                                </div>
                              ))}
                                      </div>
                                {/* Colunas dos dias */}
                                {days.map((day, di) => {
                              const isToday = isSameDate(day, new Date());
                              const dayEvents = getEventsForDate(day);
                              return (
                                                <div key={di} className={`flex-1 relative border-l border-gray-100 ${isToday ? 'bg-blue-50/20' : ''}`}>
                                                    {HOURS.map(h => (
                                                                      <div key={h} className="absolute w-full border-t border-gray-100 cursor-pointer hover:bg-blue-50/40 transition-colors"
                                                                                              style={{ top: `${h * 60}px`, height: '60px' }}
                                                                                              onClick={() => handleOpenCreate(day, h)} />
                                                                    ))}
                                                    {isToday && <CurrentTimeLine />}
                                                    {dayEvents.map(event => {
                                                                      const dt = new Date(event.dateTime);
                                                                      const top = dt.getHours() * 60 + dt.getMinutes();
                                                                      const clr = getEventColor(event, categories);
                                                                      return (
                                                                                              <div key={event.id}
                                                                                                                        onClick={(e) => { e.stopPropagation(); handleEditEvent(event, day); }}
                                                                                                                        className={`absolute left-1 right-1 rounded-md px-1.5 py-1 cursor-pointer overflow-hidden ${clr.bg} ${clr.text} shadow-sm hover:brightness-90 transition-all z-10 ${event.completed ? 'opacity-50' : ''}`}
                                                                                                                        style={{ top: `${top}px`, minHeight: '22px', maxHeight: '54px' }}>
                                                                                                                    <p className={`text-[11px] font-semibold truncate leading-tight ${event.completed ? 'line-through' : ''}`}>{event.title}</p>
                                                                                                                    <p className="text-[10px] opacity-80">{dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                                                                                                  </div>
                                                                                            );
                                                })}
                                                </div>
                                              );
              })}
                            </div>
                    </div>
              </div>
            );
    
      // ─── Vista mensal ─────────────────────────────────────────────────────────
      const renderMonthView = () => {
              const year = selectedDate.getFullYear();
              const month = selectedDate.getMonth();
              const firstDay = new Date(year, month, 1).getDay();
              const daysInMonth = new Date(year, month + 1, 0).getDate();
              const today = new Date();
              const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'];
              return (
                        <div className="flex-1 flex flex-col overflow-hidden">
                                <div className="grid grid-cols-7 border-b border-gray-200 shrink-0">
                                    {weekDays.map(d => (
                                        <div key={d} className="py-2 text-center text-xs font-medium text-gray-500">{d}</div>
                                      ))}
                                </div>
                                <div className="flex-1 grid grid-cols-7 border-l border-t border-gray-200 overflow-auto" style={{ gridAutoRows: 'minmax(80px, 1fr)' }}>
                                    {Array(firstDay).fill(null).map((_, i) => (
                                        <div key={`b${i}`} className="border-r border-b border-gray-200 bg-gray-50/30" />
                                      ))}
                                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
                                        const d = new Date(year, month, day);
                                        const isSelected = isSameDate(d, selectedDate);
                                        const isToday = isSameDate(d, today);
                                        const dayEvts = getEventsForDate(d);
                                        const finItems = getFinanceItemsForDate(d);
                                        return (
                                                          <div key={day}
                                                                              onClick={() => { setSelectedDate(d); setViewMode('DAY'); }}
                                                                              className={`border-r border-b border-gray-200 p-1 cursor-pointer group hover:bg-blue-50/20 transition-colors ${isSelected ? 'bg-blue-50' : ''}`}>
                                                                          <div className="flex justify-between items-center mb-0.5">
                                                                                            <span className={`w-7 h-7 flex items-center justify-center rounded-full text-sm
                                                                                                                ${isToday ? 'bg-blue-600 text-white font-bold' :
                                                                                                                                        isSelected ? 'text-blue-600 font-bold' : 'text-gray-700'}`}>
                                                                                                {day}
                                                                                                </span>
                                                                              {(dayEvts.length + finItems.length) > 3 && (
                                                                                                      <span className="text-[10px] text-blue-500 font-medium">+{dayEvts.length + finItems.length - 3}</span>
                                                                                            )}
                                                                          </div>
                                                                          <div className="space-y-0.5">
                                                                              {dayEvts.slice(0, 3).map(evt => {
                                                                                                      const clr = getEventColor(evt, categories);
                                                                                                      return (
                                                                                                                                <div key={evt.id}
                                                                                                                                                            onClick={(e) => { e.stopPropagation(); handleEditEvent(evt, d); }}
                                                                                                                                                            className={`truncate text-[11px] font-medium px-1.5 rounded ${clr.bg} ${clr.text} leading-5 ${evt.completed ? 'opacity-50 line-through' : ''}`}>
                                                                                                                                    {evt.title}
                                                                                                                                    </div>
                                                                                                                              );
                                                                                  })}
                                                                              {finItems.slice(0, Math.max(0, 3 - dayEvts.length)).map(item => (
                                                                                <div key={item.id}
                                                                                  className={`truncate text-[11px] font-medium px-1.5 rounded leading-5 ${item.isPaid ? 'bg-gray-200 text-gray-400 line-through' : 'bg-amber-200 text-amber-800'}`}>
                                                                                  💳 {item.title}
                                                                                </div>
                                                                              ))}
                                                                          </div>
                                                          </div>
                                                        );
                        })}
                                </div>
                        </div>
                      );
      };
    
      // ─── Render principal ─────────────────────────────────────────────────────
      return (
              <div className="flex h-full bg-white overflow-hidden">
              
                  {/* Sidebar */}
                    <aside className="hidden md:flex flex-col w-52 border-r border-gray-200 bg-white shrink-0 py-4 px-2 gap-4">
                            <button onClick={() => handleOpenCreate()}
                                          className="flex items-center gap-2 border border-gray-300 rounded-2xl px-4 py-3 shadow-sm hover:shadow-md transition-shadow text-gray-700 font-medium text-sm">
                                      <Plus className="w-5 h-5 text-gray-500" />
                                      Novo evento
                            </button>
                            <MiniCalendar selectedDate={selectedDate} onSelect={(d) => { setSelectedDate(d); setViewMode('DAY'); }} />
                            <div className="px-1 mt-1 flex-1 overflow-y-auto">
                                      <p className="text-[11px] font-semibold text-gray-500 uppercase mb-2">Calendarios</p>
                                {[
                  { label: 'Meus eventos', color: 'bg-green-500' },
                  { label: 'Google Agenda', color: 'bg-blue-500' },
                            ].map(cal => (
                                            <div key={cal.label} className="flex items-center gap-2 py-1">
                                                          <div className={`w-3 h-3 rounded-sm ${cal.color}`} />
                                                          <span className="text-xs text-gray-700">{cal.label}</span>
                                            </div>
                                          ))}
                                {/* Seção de categorias */}
                                <div className="mt-3">
                                  <div className="flex items-center justify-between mb-1.5">
                                    <p className="text-[11px] font-semibold text-gray-500 uppercase">Categorias</p>
                                    <button onClick={() => { setShowAddCategoryForm(v => !v); setCategoryDraft({ name: '', color: '#3b82f6' }); setEditingCategoryId(null); }}
                                      className="text-gray-400 hover:text-blue-600 transition-colors">
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  {categories.map(cat => (
                                    editingCategoryId === cat.id ? (
                                      <div key={cat.id} className="mb-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200 space-y-1.5">
                                        <input placeholder="Nome" className="w-full text-xs border rounded px-2 py-1 outline-none"
                                          value={categoryDraft.name}
                                          onChange={e => setCategoryDraft(d => ({ ...d, name: e.target.value }))} />
                                        <div className="flex gap-1 flex-wrap">
                                          {COLOR_OPTIONS.map(c => (
                                            <button key={c.id} type="button"
                                              onClick={() => setCategoryDraft(d => ({ ...d, color: c.hex }))}
                                              className={`w-5 h-5 rounded-full ${c.bg} ${categoryDraft.color === c.hex ? 'ring-2 ring-offset-1 ring-gray-400' : 'opacity-60 hover:opacity-100'}`} />
                                          ))}
                                        </div>
                                        <div className="flex gap-1">
                                          <button onClick={async () => {
                                            if (categoryDraft.name.trim()) {
                                              await store.updateCategory(cat.id, categoryDraft.name.trim(), categoryDraft.color);
                                              setEditingCategoryId(null);
                                            }
                                          }} className="flex-1 text-[11px] bg-blue-600 text-white py-1 rounded font-medium">Salvar</button>
                                          <button onClick={() => setEditingCategoryId(null)} className="text-[11px] text-gray-400 px-2">✕</button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div key={cat.id} className="flex items-center gap-2 py-0.5 group">
                                        <div className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: cat.color }} />
                                        <span className="text-xs text-gray-700 flex-1 truncate">{cat.name}</span>
                                        <button onClick={() => { setEditingCategoryId(cat.id); setCategoryDraft({ name: cat.name, color: cat.color }); setShowAddCategoryForm(false); }}
                                          className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-blue-600 transition-opacity">
                                          <span className="text-[10px]">✎</span>
                                        </button>
                                        <button onClick={() => store.deleteCategory(cat.id)}
                                          className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity">
                                          <X className="w-3 h-3" />
                                        </button>
                                      </div>
                                    )
                                  ))}
                                  {showAddCategoryForm && (
                                    <div className="mt-1 p-2 bg-gray-50 rounded-xl border border-gray-200 space-y-1.5">
                                      <input placeholder="Nome da categoria" className="w-full text-xs border rounded px-2 py-1 outline-none"
                                        value={categoryDraft.name}
                                        onChange={e => setCategoryDraft(d => ({ ...d, name: e.target.value }))} />
                                      <div className="flex gap-1 flex-wrap">
                                        {COLOR_OPTIONS.map(c => (
                                          <button key={c.id} type="button"
                                            onClick={() => setCategoryDraft(d => ({ ...d, color: c.hex }))}
                                            className={`w-5 h-5 rounded-full ${c.bg} ${categoryDraft.color === c.hex ? 'ring-2 ring-offset-1 ring-gray-400' : 'opacity-60 hover:opacity-100'}`} />
                                        ))}
                                      </div>
                                      <div className="flex gap-1">
                                        <button onClick={async () => {
                                          if (categoryDraft.name.trim()) {
                                            await store.addCategory(categoryDraft.name.trim(), categoryDraft.color);
                                            setShowAddCategoryForm(false);
                                            setCategoryDraft({ name: '', color: '#3b82f6' });
                                          }
                                        }} className="flex-1 text-[11px] bg-blue-600 text-white py-1 rounded font-medium">Criar</button>
                                        <button onClick={() => setShowAddCategoryForm(false)} className="text-[11px] text-gray-400 px-2">Cancelar</button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                            </div>
                            <button onClick={openSync}
                                          className={`mt-auto w-full rounded-2xl border p-3 text-left transition-shadow hover:shadow-md ${isConnected ? 'border-gray-200 bg-white' : 'border-blue-200 bg-blue-50'}`}>
                                      <span className="flex items-center gap-2">
                                                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-sm"><GoogleG /></span>
                                                <span className="text-xs font-bold text-gray-800">Google Agenda</span>
                                      </span>
                                      {isConnected ? (
                                        <span className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-500">
                                          <span className={`h-2 w-2 rounded-full ${isSyncing ? 'animate-pulse bg-amber-400' : 'bg-emerald-500'}`} />
                                          {isSyncing ? 'Sincronizando…' : `Conectado${syncTime(googleConn?.lastSyncDate) ? ' · ' + syncTime(googleConn?.lastSyncDate) : ''}`}
                                        </span>
                                      ) : (
                                        <>
                                          <span className="mt-2 block text-[11px] leading-snug text-gray-600">Veja seus compromissos do Google aqui e os do Lyvo lá.</span>
                                          <span className="mt-2 block rounded-lg bg-blue-600 py-1.5 text-center text-xs font-bold text-white">Conectar</span>
                                        </>
                                      )}
                            </button>
                    </aside>
              
                  {/* Area principal */}
                    <div className="flex flex-col flex-1 overflow-hidden">
                    
                        {/* Toolbar */}
                            <header className="flex items-center gap-1.5 md:gap-2 px-3 md:px-4 py-2 border-b border-gray-200 bg-white shrink-0">
                                      <span className="hidden md:block text-lg font-bold text-gray-800 mr-1">Agenda</span>
                                      <button onClick={goToday}
                                                      className="shrink-0 border border-gray-300 rounded-lg px-2 md:px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
                                                  Hoje
                                      </button>
                                      <button onClick={() => navigate('prev')} className="p-1.5 hover:bg-gray-100 rounded-full">
                                                  <ChevronLeft className="w-5 h-5 text-gray-600" />
                                      </button>
                                      <button onClick={() => navigate('next')} className="p-1.5 hover:bg-gray-100 rounded-full">
                                                  <ChevronRight className="w-5 h-5 text-gray-600" />
                                      </button>
                                      <h2 className="text-sm md:text-xl font-normal text-gray-800 flex-1 capitalize truncate min-w-0">{headerTitle()}</h2>
                            
                                {/* Seletor de visualizacao */}
                                      <div className="flex shrink-0 border border-gray-300 rounded-lg overflow-hidden">
                                          {(['DAY', 'WEEK', 'MONTH'] as const).map((mode) => (
                                <button key={mode} onClick={() => setViewMode(mode)}
                                                    className={`px-2 md:px-3 py-1.5 text-sm font-medium transition-colors border-l first:border-l-0 border-gray-300
                                                                      ${viewMode === mode ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-50'}`}>
                                    {mode === 'DAY' ? 'Dia' : mode === 'WEEK' ? 'Semana' : 'Mes'}
                                </button>
                              ))}
                                      </div>
                            
                                {/* Google Agenda: sempre visível, mostra se está conectado */}
                                      <button data-tour="agenda-google" onClick={openSync} title={isConnected ? 'Google Agenda conectado' : 'Conectar Google Agenda'}
                                                      aria-label={isConnected ? 'Google Agenda conectado' : 'Conectar Google Agenda'}
                                                      className={`relative flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1.5 text-sm font-semibold transition-colors md:px-3 ${isConnected ? 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50' : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'}`}>
                                                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white"><GoogleG className="h-3.5 w-3.5" /></span>
                                                  <span className="hidden lg:inline">{isConnected ? 'Google Agenda' : 'Conectar Google Agenda'}</span>
                                                  {isConnected && <span className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${isSyncing ? 'animate-pulse bg-amber-400' : 'bg-emerald-500'}`} />}
                                      </button>
                            </header>
                    
                        {/* Convite no celular, onde o botão do topo é só o ícone (some quando conecta; "agora não" esconde por 7 dias) */}
                            {!isConnected && !hideBanner && (
                              <div className="flex shrink-0 items-center gap-3 border-b border-blue-100 bg-blue-50 px-4 py-2.5 md:hidden">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white shadow-sm"><GoogleG /></span>
                                <p className="min-w-0 flex-1 text-xs leading-snug text-gray-700 sm:text-sm">
                                  <b>Conecte seu Google Agenda.</b> <span className="hidden sm:inline">Seus compromissos aparecem aqui e o que você marca no Lyvo vai para lá.</span><span className="sm:hidden">Tudo numa agenda só.</span>
                                </p>
                                <button onClick={openSync} className="shrink-0 rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700">Conectar</button>
                                <button onClick={dismissBanner} aria-label="Agora não" className="shrink-0 rounded-full p-1 text-gray-400 hover:bg-white"><X className="h-4 w-4" /></button>
                              </div>
                            )}

                        {/* Conteudo da agenda */}
                            <div className="flex-1 overflow-hidden flex flex-col">
                                {viewMode === 'MONTH' && renderMonthView()}
                                {viewMode === 'WEEK' && renderTimeGrid(getWeekDays(selectedDate))}
                                {viewMode === 'DAY' && renderTimeGrid([selectedDate])}
                            </div>
                    </div>
              
                  {/* FAB mobile */}
                    <button onClick={() => handleOpenCreate()}
                                className="md:hidden absolute bottom-20 right-5 w-14 h-14 bg-blue-600 text-white rounded-2xl shadow-xl flex items-center justify-center z-40 hover:bg-blue-700 active:scale-95 transition-all">
                            <Plus className="w-7 h-7" />
                    </button>
              
                  {/* Modal Google Agenda */}
                  {showSyncModal && (
                    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center" onClick={() => setShowSyncModal(false)}>
                      <div className="w-full max-w-sm rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl" onClick={e => e.stopPropagation()}
                        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}>
                        <div className="mb-5 flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-md ring-1 ring-gray-100"><GoogleG className="h-6 w-6" /></span>
                            <ArrowLeftRight className="h-4 w-4 text-gray-300" />
                            <img src="/brand/lyvo-icon-128.png" alt="" className="h-11 w-11 rounded-2xl object-contain shadow-md ring-1 ring-gray-100" />
                          </div>
                          <button onClick={() => setShowSyncModal(false)} aria-label="Fechar" className="rounded-full bg-gray-100 p-2 text-gray-600"><X className="h-5 w-5" /></button>
                        </div>

                        <h2 className="text-xl font-bold text-gray-900">Google Agenda</h2>
                        {isConnected ? (
                          <p className="mt-1 text-sm text-gray-500">Suas agendas estão vinculadas. O que muda num lado aparece no outro.</p>
                        ) : (
                          <p className="mt-1 text-sm text-gray-500">Vincule o Lyvo ao seu Google Agenda e tenha tudo num lugar só.</p>
                        )}

                        {isConnected ? (
                          <div className="mt-5 rounded-2xl border border-gray-100 bg-gray-50 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="flex items-center gap-1.5 text-sm font-bold text-gray-800">
                                  <span className={`h-2 w-2 rounded-full ${isSyncing ? 'animate-pulse bg-amber-400' : googleConn?.connectionStatus === 'CONNECTED' ? 'bg-emerald-500' : 'bg-gray-300'}`} />
                                  Conectado
                                </p>
                                <p className="truncate text-xs text-gray-500">{googleConn?.accountName}{syncTime(googleConn?.lastSyncDate) ? ` · atualizado ${syncTime(googleConn?.lastSyncDate)}` : ''}</p>
                              </div>
                              <button onClick={() => googleConn && toggleConnection(googleConn.id)} aria-label="Pausar sincronização"
                                className="h-7 w-12 shrink-0 rounded-full bg-green-500 p-1 transition-colors">
                                <div className="h-5 w-5 translate-x-5 transform rounded-full bg-white shadow-md transition-transform" />
                              </button>
                            </div>
                            <button onClick={handleManualSync} disabled={isSyncing}
                              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                              {isSyncing ? 'Sincronizando…' : 'Sincronizar agora'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <ul className="mt-5 space-y-2.5 text-sm text-gray-700">
                              {['Seus compromissos do Google aparecem no Lyvo', 'O que você marca no Lyvo vai para o Google', 'Atualiza sozinho toda vez que você abre a agenda'].map(t => (
                                <li key={t} className="flex items-start gap-2.5">
                                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50"><Check className="h-3.5 w-3.5 text-emerald-600" /></span>{t}
                                </li>
                              ))}
                            </ul>
                            {googleConn && (
                              <button onClick={() => toggleConnection(googleConn.id)}
                                className="mt-5 w-full rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                                Retomar sincronização de {googleConn.accountName}
                              </button>
                            )}
                            <button onClick={() => loginComGoogle()} disabled={isSyncing}
                              className={`${googleConn ? 'mt-2' : 'mt-6'} flex w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white py-3 text-sm font-semibold text-gray-800 shadow-sm hover:bg-gray-50 disabled:opacity-60`}>
                              <GoogleG className="h-5 w-5" />
                              {isSyncing ? 'Conectando…' : googleConn ? 'Conectar outra conta' : 'Conectar com o Google'}
                            </button>
                            <p className="mt-3 text-center text-[11px] text-gray-400">O Lyvo só acessa os eventos da sua agenda. Dá para desligar quando quiser.</p>
                          </>
                        )}

                        {syncMsg && (
                          <p className={`mt-4 rounded-xl px-3 py-2 text-sm ${syncMsg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{syncMsg.text}</p>
                        )}

                        <button onClick={() => { setShowSyncModal(false); setForceUpdate(p => p + 1); }}
                          className="mt-5 w-full rounded-xl bg-blue-600 py-3.5 font-bold text-white shadow-lg hover:bg-blue-700">
                          Concluído
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Modal Criar/Editar Evento */}
                  {showEditModal && editingEvent && (
                          <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                                    <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl">
                                                <div className="flex justify-between items-center mb-5">
                                                              <h2 className="text-xl font-bold text-gray-800">{editingEvent.id ? 'Editar Evento' : 'Novo Evento'}</h2>
                                                              <button onClick={() => { setShowEditModal(false); setEditingEvent(null); }}
                                                                                  className="p-2 bg-gray-100 rounded-full text-gray-500 hover:bg-gray-200 transition-colors">
                                                                              <X className="w-5 h-5" />
                                                              </button>
                                                </div>
                                                <div className="space-y-3">
                                                              <input type="text" placeholder="Titulo do evento"
                                                                                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 outline-none focus:border-blue-400 text-gray-800"
                                                                                  value={editingEvent.title || ''}
                                                                                  onChange={e => setEditingEvent({ ...editingEvent, title: e.target.value })} />
                                                
                                                              <div className="flex gap-2">
                                                                  {(['EVENT', 'TASK', 'REMINDER'] as const).map(t => (
                                                <button key={t} onClick={() => setEditingEvent({ ...editingEvent, type: t })}
                                                                        className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${editingEvent.type === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-500 border-gray-200 hover:border-blue-300'}`}>
                                                    {t === 'EVENT' ? 'Evento' : t === 'TASK' ? 'Tarefa' : 'Lembrete'}
                                                </button>
                                              ))}
                                                              </div>
                                                
                                                              {/* Concluído */}
                                                              <button type="button"
                                                                onClick={() => setEditingEvent({ ...editingEvent, completed: !(editingEvent as any).completed } as any)}
                                                                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl border transition-colors text-left ${(editingEvent as any).completed ? 'bg-green-50 border-green-300' : 'bg-gray-50 border-gray-200'}`}>
                                                                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${(editingEvent as any).completed ? 'bg-green-500 border-green-500' : 'border-gray-300'}`}>
                                                                  {(editingEvent as any).completed && <span className="text-white text-[10px] font-bold leading-none">✓</span>}
                                                                </div>
                                                                <span className={`text-sm font-medium ${(editingEvent as any).completed ? 'text-green-700' : 'text-gray-500'}`}>
                                                                  {(editingEvent as any).completed ? 'Concluído' : 'Marcar como concluído'}
                                                                </span>
                                                              </button>

                                                              {/* Categoria */}
                                                              {categories.length > 0 && (
                                                                <div>
                                                                  <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 mb-1 block">Categoria</label>
                                                                  <select
                                                                    className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 outline-none focus:border-blue-400 text-gray-800 text-sm"
                                                                    value={(editingEvent as any).categoryId || ''}
                                                                    onChange={e => setEditingEvent({ ...editingEvent, categoryId: e.target.value || undefined } as any)}>
                                                                    <option value="">Nenhuma</option>
                                                                    {categories.map(cat => (
                                                                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                                                                    ))}
                                                                  </select>
                                                                </div>
                                                              )}

                                                              {/* Cor do evento */}
                                                              <div>
                                                                <label className="text-[10px] font-bold text-gray-400 uppercase ml-1 mb-1 block">Cor</label>
                                                                <div className="flex gap-2 flex-wrap px-1">
                                                                  {COLOR_OPTIONS.map(c => (
                                                                    <button key={c.id} type="button"
                                                                      onClick={() => setEditingEvent({ ...editingEvent, color: c.hex })}
                                                                      className={`w-7 h-7 rounded-full ${c.bg} transition-all ${(editingEvent as any).color === c.hex ? `ring-2 ring-offset-2 ${c.ring}` : 'opacity-70 hover:opacity-100'}`} />
                                                                  ))}
                                                                </div>
                                                              </div>

                                                              <input type="text" placeholder="Localizacao (opcional)"
                                                                                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 outline-none focus:border-blue-400 text-gray-800"
                                                                                  value={(editingEvent as any).location || ''}
                                                                                  onChange={e => setEditingEvent({ ...editingEvent, location: e.target.value } as any)} />
                                                
                                                              <input type="datetime-local"
                                                                                  className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 outline-none focus:border-blue-400 text-gray-800"
                                                                                  value={editingEvent.dateTime ? toLocalDatetimeInput(editingEvent.dateTime) : ''}
                                                                                  onChange={e => setEditingEvent({ ...editingEvent, dateTime: new Date(e.target.value).toISOString() })} />
                                                
                                                              {/* Lembrete */}
                                                              <select
                                                                className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 outline-none focus:border-blue-400 text-gray-800"
                                                                value={editingEvent.reminderMinutes ?? ''}
                                                                onChange={e => setEditingEvent({ ...editingEvent, reminderMinutes: e.target.value !== '' ? parseInt(e.target.value) : undefined })}>
                                                                <option value="">🔔 Sem lembrete</option>
                                                                <option value="5">🔔 5 minutos antes</option>
                                                                <option value="15">🔔 15 minutos antes</option>
                                                                <option value="30">🔔 30 minutos antes</option>
                                                                <option value="60">🔔 1 hora antes</option>
                                                                <option value="120">🔔 2 horas antes</option>
                                                                <option value="1440">🔔 1 dia antes</option>
                                                              </select>

                                                    {/* Recorrencia semanal */}
                                                              <div>
                                                                              <label className="text-[10px] font-bold text-gray-400 uppercase ml-1">Repetir Semanalmente</label>
                                                                              <div className="flex justify-between mt-1 px-1">
                                                                                  {[{ l: 'D', v: 0 }, { l: 'S', v: 1 }, { l: 'T', v: 2 }, { l: 'Q', v: 3 }, { l: 'Q', v: 4 }, { l: 'S', v: 5 }, { l: 'S', v: 6 }].map((day) => {
                                                  const isSel = (editingEvent as any).recurringDays?.includes(day.v);
                                                  return (
                                                                            <button key={day.v} type="button"
                                                                                                        onClick={() => {
                                                                                                                                      const cur = (editingEvent as any).recurringDays || [];
                                                                                                                                      const next = isSel ? cur.filter((d: number) => d !== day.v) : [...cur, day.v];
                                                                                                                                      setEditingEvent({ ...editingEvent, recurringDays: next } as any);
                                                                                                            }}
                                                                                                        className={`w-8 h-8 rounded-full text-[10px] font-bold transition-all border ${isSel ? 'bg-blue-600 text-white border-blue-600' : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'}`}>
                                                                                {day.l}
                                                                            </button>
                                                                          );
                          })}
                                                                              </div>
                                                              </div>
                                                
                                                              <div className="flex gap-3 pt-2">
                                                                  {editingEvent.id && (
                                                <button onClick={() => handleDelete(editingEvent.id!)}
                                                                        className="px-5 py-3 rounded-xl bg-red-50 text-red-500 font-bold hover:bg-red-100 transition-colors">
                                                                    Excluir
                                                </button>
                                                                              )}
                                                                              <button onClick={handleSaveEvent}
                                                                                                    className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-bold shadow-md hover:bg-blue-700 transition-colors">
                                                                                                Salvar
                                                                              </button>
                                                              </div>
                                                </div>
                                    </div>
                          </div>
                    )}
                  {/* Modal exclusão recorrente */}
                  {showDeleteRecurringModal && (
                          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                                    <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
                                                <h3 className="text-lg font-bold text-gray-800 mb-1">Evento recorrente</h3>
                                                <p className="text-sm text-gray-500 mb-5">Este evento se repete. O que deseja excluir?</p>
                                                <div className="space-y-3">
                                                              <button onClick={() => handleDeleteRecurring('THIS')}
                                                                                  className="w-full py-3 rounded-xl border border-gray-200 text-gray-700 font-medium hover:bg-gray-50 transition-colors">
                                                                              Só este dia
                                                              </button>
                                                              <button onClick={() => handleDeleteRecurring('FORWARD')}
                                                                                  className="w-full py-3 rounded-xl border border-orange-200 text-orange-700 font-medium hover:bg-orange-50 transition-colors">
                                                                              Este e os seguintes
                                                              </button>
                                                              <button onClick={() => handleDeleteRecurring('ALL')}
                                                                                  className="w-full py-3 rounded-xl bg-red-500 text-white font-bold hover:bg-red-600 transition-colors">
                                                                              Todos os eventos
                                                              </button>
                                                              <button onClick={() => setShowDeleteRecurringModal(false)}
                                                                                  className="w-full py-3 text-gray-400 font-medium">
                                                                              Cancelar
                                                              </button>
                                                </div>
                                    </div>
                          </div>
                  )}
              </div>
            );
};

export default AgendaView;

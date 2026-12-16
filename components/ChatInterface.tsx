
import React, { useState, useRef, useEffect } from 'react';
import { Send, Mic, Camera, TrendingDown, TrendingUp, Calendar, Loader2, X, Check, ChevronDown, DollarSign, Type as TypeIcon, Tag, CalendarDays, CreditCard as CreditCardIcon, Clock } from 'lucide-react';
import { processUserCommand, pickCategory, INCOME_CATEGORIES } from '../services/geminiService';
import { store } from '../services/firestoreStore';
import { answerQuery } from '../services/assistantQuery';
import { findGoal, progress as goalProgress } from '../services/goals';
import WhatsAppConnect from './WhatsAppConnect';
import { auth, db } from '../services/firebase';
import { doc, getDoc } from 'firebase/firestore';

/** Saudação curta, pelo horário e pelo primeiro nome. */
function greeting(name?: string) {
  const h = new Date().getHours();
  const hi = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const raw = (name || auth.currentUser?.displayName || '').trim().split(/\s+/)[0];
  const first = raw ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : '';
  return `${hi}${first ? `, ${first}` : ''}! 👋\n\nMe conta o que aconteceu, do seu jeito, que eu anoto: "almoço 38 reais", "recebi 2 mil do cliente", "dentista quinta às 15h".\n\nE pode perguntar também: "quanto gastei com uber esse mês?"`;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string;
}

type EntryType = 'EXPENSE' | 'INCOME' | 'EVENT';

const DynamicManualEntryModal: React.FC<{
  type: EntryType;
  initialData?: any;
  onClose: () => void;
  onSave: (data: any) => void;
}> = ({ type, initialData, onClose, onSave }) => {
  // AJUSTE: Captura o horário real de Brasília no momento da abertura
  const getCurrentTime = () => {
    const now = new Date();
    return now.toTimeString().slice(0, 5); // Retorna "HH:MM"
  };

  const [value, setValue] = useState(initialData?.value?.toString() || '');
  
  // AJUSTE: Puxa o título identificado pela IA para a descrição
  const [description, setDescription] = useState(initialData?.description || initialData?.title || '');
  // lançamento sem valor não pode ser salvo (evita registro vazio por Enter acidental)
  const invalidValue = type !== 'EVENT' && !(parseFloat(String(value).replace(',', '.')) > 0);
  
  // AJUSTE: Sincroniza categorias com o Fluxo Geral (store.budgetLimits)
  const availableCategories = store.budgetLimits.map(l => l.category);
  const defaultCategory = type === 'INCOME' ? 'Salário' : (availableCategories[0] || 'Outros');

  const [category, setCategory] = useState(initialData?.category || defaultCategory);
  const [date, setDate] = useState(initialData?.date || new Date().toISOString().split('T')[0]);
  
  // AJUSTE: Define o horário dinâmico em vez de "09:00"
  const [time, setTime] = useState(initialData?.time || getCurrentTime());
  
  const [paymentMethod, setPaymentMethod] = useState(initialData?.paymentMethod || 'Dinheiro');
  const [cardId, setCardId] = useState(initialData?.cardId || store.creditCards[0]?.id || '');
  const [installments, setInstallments] = useState(initialData?.installments?.toString() || '1');
  const [customInst, setCustomInst] = useState((parseInt(initialData?.installments, 10) || 1) > 12);

  const isCredit = type === 'EXPENSE' && paymentMethod === 'Cartão de Crédito';
  
  // Lista reserva para receitas (Income)
  const incomeCategories = INCOME_CATEGORIES;

  const accent = type === 'EXPENSE' ? '#EF4444' : type === 'INCOME' ? '#10B981' : '#3A86FF';
  const cardSectionRef = React.useRef<HTMLDivElement>(null);
  const pickPayment = (m: string) => {
    setPaymentMethod(m);
    // cartão: leva a escolha do cartão e das parcelas para a área visível
    if (m === 'Cartão de Crédito') setTimeout(() => cardSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 60);
  };
  const valueNum = parseFloat(String(value).replace(',', '.')) || 0;
  const nInst = Math.min(72, Math.max(1, parseInt(installments, 10) || 1));
  const label = 'text-[11px] font-bold uppercase tracking-wide text-gray-500';
  const field = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-900 outline-none focus:border-[#3A86FF]';
  const chip = (on: boolean) => `shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition ${on ? 'bg-[#3A86FF] text-white shadow-sm' : 'bg-gray-100 text-gray-600'}`;
  const save = () => { if (!invalidValue) onSave({ type, value: String(value).replace(',', '.'), description, category, date, time, paymentMethod, cardId, installments: String(nInst) }); };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center sm:px-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        style={{ maxHeight: 'min(92dvh, 720px)' }}>
        {/* topo */}
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
            <h3 className="font-poppins text-base font-bold text-gray-900">{type === 'EXPENSE' ? 'Nova despesa' : type === 'INCOME' ? 'Nova receita' : 'Novo evento'}</h3>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-full bg-gray-100 p-2 text-gray-500"><X className="h-4 w-4" /></button>
        </div>

        {/* corpo (rola só se precisar) */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-4">
          {type !== 'EVENT' ? (
            <div className="flex items-baseline justify-center gap-1 rounded-2xl bg-gray-50 py-2">
              <span className="text-xl font-bold text-gray-400">R$</span>
              <input type="number" inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00"
                className="w-40 bg-transparent text-center text-3xl font-black text-gray-900 outline-none placeholder:text-gray-300" />
            </div>
          ) : null}

          <div className={type !== 'EVENT' ? 'grid grid-cols-2 gap-3' : ''}>
          <div className="min-w-0 space-y-1">
            <label className={label}>{type === 'EVENT' ? 'Título' : 'Descrição'}</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={type === 'EVENT' ? 'Ex.: Dentista' : type === 'INCOME' ? 'Ex.: Salário' : 'Ex.: Mercado'} className={field} />
          </div>

          {type !== 'EVENT' && (
            <div className="min-w-0 space-y-1">
              <label className={label}>Categoria</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
                {(type === 'EXPENSE' ? availableCategories : incomeCategories).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
          )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><label className={label}>Data</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></div>
            <div className="space-y-1"><label className={label}>Horário</label><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} /></div>
          </div>

          {type === 'EXPENSE' && (
            <div className="space-y-2">
              <label className={label}>Como pagou</label>
              <div className="grid grid-cols-3 gap-2">
                {[['Dinheiro', 'Dinheiro'], ['PIX', 'Pix'], ['Cartão de Crédito', 'Cartão']].map(([m, l]) => (
                  <button key={m} type="button" onClick={() => pickPayment(m)} className={`rounded-xl py-2.5 text-xs font-bold transition ${paymentMethod === m ? 'bg-[#3A86FF] text-white shadow-sm' : 'bg-gray-100 text-gray-600'}`}>{l}</button>
                ))}
              </div>
            </div>
          )}

          {isCredit && (
            <div ref={cardSectionRef} className="space-y-3 rounded-2xl bg-blue-50/60 p-3">
              {store.creditCards.length ? (
                <>
                  <div className="space-y-1.5">
                    <label className={label}>Cartão</label>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {store.creditCards.map((c) => <button key={c.id} type="button" onClick={() => setCardId(c.id)} className={chip(cardId === c.id)}>💳 {c.name}</button>)}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className={label}>Parcelas</label>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {Array.from({ length: 12 }, (_, k) => k + 1).map((n) => <button key={n} type="button" onClick={() => { setInstallments(String(n)); setCustomInst(false); setTimeout(() => cardSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 30); }} className={chip(!customInst && nInst === n)}>{n === 1 ? 'À vista' : `${n}x`}</button>)}
                      <button type="button" onClick={() => { setCustomInst(true); setInstallments(nInst > 12 ? String(nInst) : '18'); }} className={chip(customInst)}>Mais…</button>
                    </div>
                    {customInst && (
                      <div className="flex items-center gap-2">
                        <input type="number" inputMode="numeric" min={2} max={72} value={installments} autoFocus
                          onChange={(e) => setInstallments(e.target.value.replace(/\D/g, '').slice(0, 2))}
                          className="w-20 rounded-xl border border-gray-200 bg-white px-3 py-2 text-center text-sm font-bold text-gray-900 outline-none focus:border-[#3A86FF]" />
                        <span className="text-xs font-semibold text-gray-600">parcelas (até 72)</span>
                      </div>
                    )}
                    {nInst > 1 && valueNum > 0 && <p className="text-xs font-semibold text-blue-800">{nInst}x de R$ {(valueNum / nInst).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, cada uma na fatura certa</p>}
                  </div>
                </>
              ) : (
                <p className="text-xs font-semibold text-blue-900">Você ainda não tem cartão cadastrado. Cadastre em Finanças → Meus Cartões para separar as faturas.</p>
              )}
            </div>
          )}
        </div>

        {/* rodapé fixo */}
        <div className="flex gap-2 border-t border-gray-100 bg-white px-5 pt-3" style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}>
          <button onClick={onClose} className="rounded-2xl bg-gray-100 px-5 py-3.5 text-sm font-bold text-gray-600">Cancelar</button>
          <button onClick={save} disabled={invalidValue}
            className="flex-1 rounded-2xl bg-lyvo-primary hover:bg-lyvo-dark py-3.5 text-sm font-bold text-white shadow-lg transition active:scale-[.98] disabled:opacity-40">
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
};



const ChatInterface: React.FC = () => {
  const chatInputRef = useRef<HTMLInputElement>(null);
  // fim do tour: cursor no campo para o primeiro lançamento
  useEffect(() => {
    const f = () => chatInputRef.current?.focus();
    window.addEventListener('lyvo:focus-chat', f);
    return () => window.removeEventListener('lyvo:focus-chat', f);
  }, []);
  const [messages, setMessages] = useState<Message[]>([{ id: '1', role: 'assistant', content: greeting() }]);

  // o nome fica no perfil do usuário (não no login): busca e personaliza a saudação
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    getDoc(doc(db, 'users', uid)).then((snap) => {
      const name = (snap.data() as any)?.name;
      if (name) setMessages((prev) => prev.map((m) => (m.id === '1' ? { ...m, content: greeting(name) } : m)));
    }).catch(() => {});
  }, []);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [activeModal, setActiveModal] = useState<EntryType | null>(null);
  const [modalInitialData, setModalInitialData] = useState<any>(null);
  
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  useEffect(() => { scrollToBottom(); }, [messages]);

  // --- Multimodal: Audio Input (Speech Recognition) ---
  const handleAudioInput = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Seu navegador não suporta reconhecimento de voz.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => {
        setIsListening(false);
        alert("Erro ao capturar áudio.");
    };
    
   recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      
      // DESLIGA O MICROFONE AUTOMATICAMENTE
      recognition.stop();
      setIsListening(false);

      setInputText(transcript);
      handleSendMessage(transcript);
    };

    recognition.start();
  };

  // --- Multimodal: Camera Input (Vision) ---
  const handleCameraInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      // We send a default message while analyzing
      handleSendMessage("Analisando este recibo...", reader.result as string, base64);
    };
    reader.readAsDataURL(file);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  /**
   * SAFETY HANDLER: handleSendMessage with mandatory finally block.
   */
  const handleSendMessage = async (textOverride?: string, imageDisplay?: string, imageBase64?: string) => {
    const text = textOverride || inputText;
    if (!text.trim() && !imageBase64) return;
    
    setIsLoading(true);
    // If it's a camera upload, the textOverride is "Analisando..."
    setMessages(prev => {
      const newMessages = [...prev, { id: Date.now().toString(), role: 'user', content: text, image: imageDisplay }];
      // Mantém apenas as últimas 10 mensagens para não pesar o navegador
      return newMessages.length > 10 ? newMessages.slice(newMessages.length - 10) : newMessages;
    });
    setInputText('');

    try {
      const res = await processUserCommand(text, imageBase64);
      
      // pergunta: o app calcula a resposta com os dados do usuário (nada de abrir formulário)
      if (res.data?.action === 'QUERY') {
          let answer: string;
          try {
            const qd = { ...(res.data.queryDetails || { intent: 'SUMMARY' }) };
            // "de outubro até hoje": a IA às vezes esquece o fim; o texto do usuário manda
            if (/at[ée]\s+(hoje|agora)|\bdesde\b|[úu]ltim[oa]s?\s+\d*\s*(dias|semanas|meses)/i.test(text) && !qd.endDate) { const t = new Date(); qd.endDate = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
            answer = answerQuery(qd, {
              transactions: store.transactions, creditCards: store.creditCards, fixedBills: store.fixedBills,
              forecasts: store.forecasts, budgetLimits: store.budgetLimits, events: store.events, goals: store.goals,
            });
          } catch (qe) {
            console.error('Query Error:', qe);
            answer = 'Não consegui montar essa resposta agora. Tente perguntar de outro jeito, por exemplo: "quanto gastei com mercado este mês?"';
          }
          setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: answer }]);
      } else if (res.data?.action === 'GOAL') {
          // guardar/retirar de uma meta: aplica direto (dá para desfazer retirando/guardando de novo)
          const gd = res.data.goalDetails || {};
          const amount = Math.abs(Number(gd.amount) || 0);
          const goal = findGoal(store.goals, gd.goalName || '');
          let answer: string;
          if (!store.goals.length) answer = 'Você ainda não tem metas. Crie a primeira em Finanças → Metas e depois é só me dizer "guardei 200 na viagem".';
          else if (!goal) answer = `Em qual meta? Suas metas: ${store.goals.map((g) => `${g.emoji} ${g.name}`).join(', ')}.`;
          else if (!amount) answer = `Quanto você quer ${gd.operation === 'WITHDRAW' ? 'retirar de' : 'guardar em'} ${goal.name}?`;
          else {
            const next = await store.moveGoal(goal.id, gd.operation === 'WITHDRAW' ? -amount : amount);
            const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            answer = next
              ? `${gd.operation === 'WITHDRAW' ? '↩️ Retirado' : '✅ Guardado'}! ${goal.emoji} ${goal.name}: ${fmt(next.saved)} de ${fmt(next.target)} (${Math.floor(goalProgress(next) * 100)}%).${next.completedAt && !goal.completedAt ? ' 🎉 Meta batida!' : ''}`
              : 'Não consegui atualizar a meta agora. Tente de novo.';
          }
          setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: answer }]);
      } else if (res.data && res.data.action !== 'UNKNOWN') {
          const action = res.data.action;
          const details = res.data.transactionDetails || res.data.eventDetails || {};
          
          let type: EntryType = 'EXPENSE';
          if (action === 'ADD_EVENT') type = 'EVENT';
          else if (details.type === 'INCOME') type = 'INCOME';
        // Correção para garantir que a IA use o ano de 2026
        if (details.date) {
          const dateParts = details.date.split('-'); 
          if (parseInt(dateParts[0]) < 2026) {
            details.date = `2026-${dateParts[1]}-${dateParts[2]}`;
          }
        }

          // a IA pode sugerir uma categoria com outro nome: encaixa numa que existe no formulário
          if (action !== 'ADD_EVENT') {
            details.category = pickCategory(details.category, type === 'INCOME' ? INCOME_CATEGORIES : store.budgetLimits.map(l => l.category));
          }
          setModalInitialData({
              ...details,
              paymentMethod: action === 'ADD_CREDIT_TRANSACTION' ? 'Cartão de Crédito' : 'Dinheiro',
              cardId: store.creditCards.find(c => c.name.toLowerCase().includes(details.cardName?.toLowerCase() || ''))?.id
          });
          
          if (res.message) {
            setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: res.message }]);
          }
          setActiveModal(type);
      } else {
          setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: res.message || "Não entendi bem. Tente algo como: \"gastei 50 no mercado\", \"quanto gastei com uber este mês?\" ou \"o que tenho amanhã?\"." }]);
      }
    } catch (e: any) {
      console.error("Chat Error:", e);
      const errDetail = e?.message ? ` (${e.message})` : '';
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'assistant', content: `Ops! Tive um problema técnico. Tente novamente.${errDetail}` }]);
    } finally {
      // THE MANDATORY RESET: This kills the infinite thinking hang.
      setIsLoading(false); 
    }
  };

  const handleManualEntry = (type: EntryType) => {
    setModalInitialData(null);
    setActiveModal(type);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[#E5DDD5] relative overflow-hidden">
      {/* Visual Header */}
      <div className="bg-white/95 backdrop-blur-md shadow-sm z-10 rounded-b-[2.5rem] w-full p-6 pb-4 border-b border-gray-100">
        <div className="flex items-center space-x-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-white ring-1 ring-teal-100 flex items-center justify-center shadow-md p-1.5 flex-shrink-0"><img src="/brand/lyvo-icon-128.png" alt="Lyvo" className="w-full h-full object-contain" /></div>
            <div>
                <h1 className="font-poppins font-black text-gray-900 text-xl tracking-tight leading-none">Lyvo Assistente</h1>
                <div className="flex items-center space-x-1 mt-1">
                    <span className={`w-2 h-2 rounded-full ${isListening ? 'bg-red-500 animate-ping' : 'bg-green-500 animate-pulse'}`}></span>
                    <p className="text-[10px] text-gray-600 font-black uppercase tracking-widest">{isListening ? 'Ouvindo...' : 'Ativo'}</p>
                </div>
            </div>
        </div>
        <div data-tour="chat-manual" className="grid grid-cols-3 gap-3">
            <button onClick={() => handleManualEntry('EXPENSE')} className="py-3 bg-red-50 text-red-600 rounded-2xl border border-red-100 font-black text-[9px] uppercase flex flex-col items-center active:scale-95 transition-all"><TrendingDown className="w-5 h-5 mb-1" /> Despesa</button>
            <button onClick={() => handleManualEntry('INCOME')} className="py-3 bg-green-50 text-green-600 rounded-2xl border border-green-100 font-black text-[9px] uppercase flex flex-col items-center active:scale-95 transition-all"><TrendingUp className="w-5 h-5 mb-1" /> Receita</button>
            <button onClick={() => handleManualEntry('EVENT')} className="py-3 bg-blue-50 text-blue-600 rounded-2xl border border-blue-100 font-black text-[9px] uppercase flex flex-col items-center active:scale-95 transition-all"><Calendar className="w-5 h-5 mb-1" /> Evento</button>
        </div>
      </div>

      <WhatsAppConnect banner />

      {/* Chat History */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] px-4 py-3 rounded-[1.5rem] shadow-sm relative ${msg.role === 'user' ? 'bg-[#3A86FF] text-white rounded-tr-none' : 'bg-white text-gray-900 rounded-tl-none'}`}>
              {msg.image && <img src={msg.image} className="w-full rounded-xl mb-3 border border-gray-100 shadow-inner" alt="Recibo" />}
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}
        {isLoading && (
            <div className="flex justify-start">
                <div className="bg-white px-4 py-3 rounded-[1.5rem] shadow-sm flex items-center space-x-3 border border-gray-100">
                    <Loader2 className="w-4 h-4 animate-spin text-[#3A86FF]" />
                    <span className="text-xs text-gray-400 font-black uppercase tracking-widest">Lyvo está processando...</span>
                </div>
            </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Section */}
      <div data-tour="chat-input" className="bg-white px-3 pt-3 shadow-[0_-10px_30px_rgba(0,0,0,0.05)] flex items-center gap-2 sticky bottom-0 z-20 shrink-0" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <div className="min-w-0 flex-1 bg-gray-100 rounded-full flex items-center pl-3 pr-1 border border-gray-100">
             <input 
              ref={chatInputRef}
              type="text" 
              value={inputText} 
              onChange={(e) => setInputText(e.target.value)} 
              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="Digite ou use áudio/câmera..."
              className="min-w-0 flex-1 bg-transparent px-1 py-3 outline-none text-gray-900 text-base font-medium" 
            />
            <div data-tour="chat-media" className="flex shrink-0 items-center text-gray-400">
                <button 
                  onClick={() => cameraInputRef.current?.click()} 
                  className="p-2 hover:text-[#3A86FF] transition-colors"
                >
                  <Camera className="w-5 h-5" />
                </button>
                <input 
                  type="file" 
                  ref={cameraInputRef} 
                  onChange={handleCameraInput} 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                />
                <button 
                  onClick={handleAudioInput} 
                  className={`p-2 transition-all ${isListening ? 'text-red-500 scale-125' : 'hover:text-[#3A86FF]'}`}
                >
                  <Mic className="w-5 h-5" />
                </button>
            </div>
        </div>
        <button onClick={() => handleSendMessage()} disabled={!inputText.trim()} aria-label="Enviar" className={`shrink-0 p-3.5 rounded-full shadow-lg transition-all active:scale-90 ${inputText.trim() ? 'bg-[#3A86FF] text-white' : 'bg-gray-200 text-gray-400'}`}>
            <Send className="w-5 h-5" />
        </button>
      </div>

            {/* Manual Entry Modals */}
      {activeModal && (
        <DynamicManualEntryModal
          type={activeModal}
          initialData={modalInitialData}
          onClose={() => { setActiveModal(null); setModalInitialData(null); }}
          onSave={async (data) => {
            try {
              if (data.type === 'EVENT') {
                const [year, month, day] = data.date.split('-').map(Number);
                const [hour, minute] = data.time.split(':').map(Number);
                const eventDate = new Date(year, month - 1, day, hour, minute);

                await store.addEvent({
                  title: data.description || data.title || "Novo Evento",
                  dateTime: eventDate.toISOString(),
                  description: data.notes || '',
                  location: '' 
                });
              } else {
                const isCredit = data.paymentMethod === 'Cartão de Crédito';
                await store.addTransaction(
                  {
                    type: data.type as any,
                    value: parseFloat(data.value),
                    category: data.category,
                    description: data.description,
                    date: data.date,
                    ...(isCredit && data.cardId ? { relatedCardId: data.cardId } : {}),
                  },
                  isCredit ? parseInt(data.installments || '1', 10) : 1
                );
              }

              window.dispatchEvent(new Event('lyvo:data-changed'));

              setActiveModal(null);
              setModalInitialData(null);
              setMessages((prev) => [
                ...prev,
                { id: Date.now().toString(), role: 'assistant', content: '✅ Registrado com sucesso!' },
              ]);
            } catch (e) {
              console.error('SAVE ERROR:', e);
              setMessages((prev) => [
                ...prev,
                { id: Date.now().toString(), role: 'assistant', content: '❌ Erro ao salvar. Verifique sua conexão.' },
              ]);
            }
          }}
        />
      )}
    </div>
  );
};

export default ChatInterface;

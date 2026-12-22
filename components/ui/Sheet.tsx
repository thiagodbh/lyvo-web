// Modal padrão do app (bottom sheet no celular, cartão centralizado no desktop).
// - Renderiza no <body> (portal) e acima da barra de menus, então nada fica escondido atrás dela.
// - Corpo rola por dentro; topo e rodapé ficam fixos. O rodapé respeita a barra de gestos do iPhone.
// - Campos com 16px de fonte: abaixo disso o Safari do iPhone dá zoom ao focar e "desmonta" a tela.
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export const sheetLabel = 'block text-[11px] font-bold uppercase tracking-wide text-gray-500';
export const sheetField = 'lyvo-field w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-base font-semibold text-gray-900 outline-none transition focus:border-lyvo-primary placeholder:font-medium placeholder:text-gray-300';
export const sheetChip = (on: boolean) =>
  `shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition ${on ? 'bg-lyvo-primary text-white shadow-sm' : 'bg-gray-100 text-gray-600'}`;

export const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <div className={`min-w-0 space-y-1 ${className || ''}`}>
    <label className={sheetLabel}>{label}</label>
    {children}
  </div>
);

type SheetProps = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  dot?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerRight?: React.ReactNode;
  /** Altura fixa (ex.: listas longas); por padrão o sheet cresce até caber na tela. */
  tall?: boolean;
  z?: number;
};

export default function Sheet({ title, subtitle, dot, onClose, children, footer, headerRight, tall, z = 1000 }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const maxH = 'calc(100dvh - max(16px, env(safe-area-inset-top)))';
  return createPortal(
    <div className="fixed inset-0 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" style={{ zIndex: z }} onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white text-left text-gray-900 shadow-2xl sm:rounded-3xl"
        style={tall ? { height: `min(${maxH}, 680px)` } : { maxHeight: `min(${maxH}, 760px)` }}>
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {dot && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
              <h3 className="truncate font-poppins text-base font-bold text-gray-900">{title}</h3>
            </div>
            {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full bg-gray-100 p-2 text-gray-500"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-gray-100 bg-white px-5 pt-3" style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Rodapé padrão: Cancelar (cinza) + ação principal (verde da marca, ou vermelho para excluir). */
export const SheetActions: React.FC<{
  onCancel: () => void; onConfirm: () => void; confirmLabel?: string; cancelLabel?: string; disabled?: boolean; danger?: boolean;
}> = ({ onCancel, onConfirm, confirmLabel = 'Salvar', cancelLabel = 'Cancelar', disabled, danger }) => (
  <div className="flex gap-2">
    <button type="button" onClick={onCancel} className="rounded-2xl bg-gray-100 px-5 py-3.5 text-sm font-bold text-gray-600">{cancelLabel}</button>
    <button type="button" onClick={onConfirm} disabled={disabled}
      className={`flex-1 rounded-2xl py-3.5 text-sm font-bold text-white shadow-lg transition active:scale-[.98] disabled:opacity-40 ${danger ? 'bg-red-500 hover:bg-red-600' : 'bg-lyvo-primary hover:bg-lyvo-dark'}`}>
      {confirmLabel}
    </button>
  </div>
);

/** Lista vertical de escolhas (ex.: "só este mês" / "este e os futuros"). */
export const SheetChoice: React.FC<{ onClick: () => void; children: React.ReactNode; tone?: 'primary' | 'danger' | 'dark' | 'muted' }> = ({ onClick, children, tone = 'primary' }) => {
  const cls = {
    primary: 'bg-lyvo-primary text-white hover:bg-lyvo-dark',
    danger: 'bg-red-500 text-white hover:bg-red-600',
    dark: 'bg-gray-900 text-white hover:bg-gray-800',
    muted: 'bg-gray-100 text-gray-600',
  }[tone];
  return <button type="button" onClick={onClick} className={`w-full rounded-2xl py-3.5 text-sm font-bold transition active:scale-[.98] ${cls}`}>{children}</button>;
};

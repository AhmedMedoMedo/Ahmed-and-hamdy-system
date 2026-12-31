import React from 'react';
import { History, RotateCcw } from 'lucide-react';
import { formatCurrency } from '../utils/formatters';

interface MerchantPriceHintProps {
  basePrice: number | null;
  savedMerchantPrice: number | null;
  currentPrice: number;
  currency: string;
  isPrivacyMode: boolean;
  onRestoreBasePrice: () => void;
  onApplyMerchantPrice: () => void;
}

export const MerchantPriceHint: React.FC<MerchantPriceHintProps> = ({
  basePrice,
  savedMerchantPrice,
  currentPrice,
  currency,
  isPrivacyMode,
  onRestoreBasePrice,
  onApplyMerchantPrice,
}) => {
  if (basePrice === null) return null;

  const hasSavedDifferentPrice =
    savedMerchantPrice !== null &&
    savedMerchantPrice > 0 &&
    savedMerchantPrice !== basePrice;
  const isShowingSavedMerchantPrice =
    hasSavedDifferentPrice && currentPrice === savedMerchantPrice;
  const isShowingCustomPrice =
    currentPrice > 0 && currentPrice !== basePrice;

  const fmt = (val: number) => (isPrivacyMode ? '*****' : formatCurrency(val, currency));

  if (isShowingSavedMerchantPrice) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/70 text-[11px]">
        <span className="flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300 font-mono-num">
          <History className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="font-sans">سعر سابق للتاجر (الأساسي: </span>
          <span>{fmt(basePrice)}</span>
          <span className="font-sans">)</span>
        </span>
        <button
          type="button"
          onClick={onRestoreBasePrice}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-bold text-[10px] transition-colors active:scale-95 shrink-0"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>استعادة السعر الأساسي</span>
        </button>
      </div>
    );
  }

  if (isShowingCustomPrice) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200/90 dark:border-sky-800/70 text-[11px]">
        <span className="flex items-center gap-1 font-bold text-sky-800 dark:text-sky-300 font-mono-num">
          <History className="w-3 h-3 shrink-0 text-sky-600 dark:text-sky-400" />
          <span className="font-sans">سعر خاص (الأساسي: </span>
          <span>{fmt(basePrice)}</span>
          <span className="font-sans">)</span>
        </span>
        <button
          type="button"
          onClick={onRestoreBasePrice}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 border border-sky-300 dark:border-sky-700 font-bold text-[10px] transition-colors active:scale-95 shrink-0"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>استعادة السعر الأساسي</span>
        </button>
      </div>
    );
  }

  if (hasSavedDifferentPrice && currentPrice === basePrice) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px]">
        <span className="flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300 font-mono-num">
          <History className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="font-sans">آخر سعر للتاجر: </span>
          <span>{fmt(savedMerchantPrice)}</span>
        </span>
        <button
          type="button"
          onClick={onApplyMerchantPrice}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 font-bold text-[10px] transition-colors active:scale-95 shrink-0"
        >
          <span>تطبيق سعر التاجر</span>
        </button>
      </div>
    );
  }

  return null;
};

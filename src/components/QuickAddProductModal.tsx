import React, { useState, useEffect, useRef } from 'react';
import { Package, Plus, X, AlertCircle } from 'lucide-react';
import { ModalPortal } from './ModalPortal';
import { useApp } from '../context/AppContext';

export interface QuickCreatedProduct {
  id: string;
  name: string;
  price: number;
  unit: string;
}

interface QuickAddProductModalProps {
  isOpen: boolean;
  initialName?: string;
  accentColor?: 'emerald' | 'indigo';
  onClose: () => void;
  onCreated: (product: QuickCreatedProduct) => void;
}

const PRODUCT_UNITS = ['قطعة', 'شكارة', 'كرتونة', 'دستة'];

export const QuickAddProductModal: React.FC<QuickAddProductModalProps> = ({
  isOpen,
  initialName = '',
  accentColor = 'emerald',
  onClose,
  onCreated,
}) => {
  const { currency, saveProduct, showToast } = useApp();
  const [name, setName] = useState(initialName);
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('قطعة');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName.trim());
    setPrice('');
    setUnit('قطعة');
    setError(null);
    setIsSaving(false);

    const timer = window.setTimeout(() => {
      if (initialName.trim()) {
        priceInputRef.current?.focus();
      } else {
        nameInputRef.current?.focus();
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  const isIndigo = accentColor === 'indigo';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setError('يرجى إدخال اسم المنتج');
      nameInputRef.current?.focus();
      return;
    }

    const numericPrice = parseFloat(price);
    if (price.trim() === '' || Number.isNaN(numericPrice) || numericPrice < 0) {
      setError('يرجى إدخال سعر وحدة صحيح');
      priceInputRef.current?.focus();
      return;
    }

    const cleanUnit = unit.trim() || 'قطعة';
    setIsSaving(true);
    try {
      const newId = await saveProduct({
        name: cleanName,
        price: numericPrice,
        unit: cleanUnit,
        stock: 0,
        notes: '',
      });

      if (!newId) {
        setError('تعذر حفظ المنتج، يرجى المحاولة مرة أخرى');
        setIsSaving(false);
        return;
      }

      onCreated({
        id: newId,
        name: cleanName,
        price: numericPrice,
        unit: cleanUnit,
      });
      showToast(`تمت إضافة المنتج "${cleanName}" واختياره`);
      onClose();
    } catch {
      setError('حدث خطأ أثناء حفظ المنتج');
      setIsSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[98] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isSaving) {
            onClose();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="إضافة منتج جديد"
          className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-sm w-full p-4 sm:p-5 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white space-y-3"
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  isIndigo
                    ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                    : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <Package className="w-4 h-4" />
              </div>
              <span>إضافة منتج سريع</span>
            </h3>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 text-xs font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-xs sm:text-sm">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                اسم المنتج <span className="text-rose-500">*</span>
              </label>
              <input
                ref={nameInputRef}
                type="text"
                required
                placeholder="مثال: كرتونة ألعاب"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none ${
                  isIndigo ? 'focus:border-indigo-500' : 'focus:border-emerald-500'
                }`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سعر الوحدة الأساسي <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    ref={priceInputRef}
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono-num text-left font-bold text-xs focus:outline-none ${
                      isIndigo
                        ? 'text-indigo-700 dark:text-indigo-400 focus:border-indigo-500'
                        : 'text-emerald-700 dark:text-emerald-400 focus:border-emerald-500'
                    }`}
                  />
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 dark:text-slate-500">
                    {currency}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  الوحدة
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none ${
                    isIndigo ? 'focus:border-indigo-500' : 'focus:border-emerald-500'
                  }`}
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 pb-4 sm:pb-0 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs active:scale-95 transition-all disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={`py-2.5 rounded-xl text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50 ${
                  isIndigo
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isSaving ? 'جاري الحفظ...' : 'حفظ واختيار المنتج'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};

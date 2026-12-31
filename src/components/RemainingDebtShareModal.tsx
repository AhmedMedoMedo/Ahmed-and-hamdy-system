import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Camera, Download, Loader2, Phone, Send, Share2, Sparkles, X } from 'lucide-react';
import type { Merchant } from '../types';
import { useApp } from '../context/AppContext';
import { useAuth, type TenantData } from '../context/AuthContext';
import { formatCurrency, formatDateArabic, getTodayDateString } from '../utils/formatters';
import { ModalPortal } from './ModalPortal';

interface RemainingDebtShareModalProps {
  merchant: Merchant | null;
  currentDebt: number;
  currency: string;
  onClose: () => void;
}

const formatEgyptianPhoneForWhatsApp = (rawPhone: string): string => {
  const p = rawPhone.replace(/[^0-9]/g, '');
  if (!p) return '';
  if (p.startsWith('01') && p.length === 11) {
    return '20' + p.substring(1);
  }
  if (p.startsWith('20') && p.length === 12) {
    return p;
  }
  if (p.startsWith('0020')) {
    return p.substring(2);
  }
  return p;
};

const dataUrlToBlob = (dataUrl: string): Blob => {
  const parts = dataUrl.split(';base64,');
  const contentType = parts[0].split(':')[1] || 'image/png';
  const raw = window.atob(parts[1]);
  const uInt8Array = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) {
    uInt8Array[i] = raw.charCodeAt(i);
  }
  return new Blob([uInt8Array], { type: contentType });
};

export const RemainingDebtShareModal: React.FC<RemainingDebtShareModalProps> = ({
  merchant,
  currentDebt,
  currency,
  onClose,
}) => {
  const { storeName, showToast } = useApp();
  const { role, tenantData } = useAuth();

  const cardRef = useRef<HTMLDivElement>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [capturedImageDataUrl, setCapturedImageDataUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [customPhone, setCustomPhone] = useState('');
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  const resolvedTenant = useMemo<TenantData | null>(() => {
    if (role === 'tenant' && tenantData) return tenantData;
    try {
      const directTenantStr = localStorage.getItem('tenantData');
      if (directTenantStr) {
        const parsedDirect = JSON.parse(directTenantStr);
        if (parsedDirect?.name) return parsedDirect as TenantData;
      }
      const sessionRaw = localStorage.getItem('ah_saas_auth_session_v1');
      if (sessionRaw) {
        const parsedSession = JSON.parse(sessionRaw);
        if (parsedSession?.role === 'tenant' && parsedSession?.tenantData) {
          return parsedSession.tenantData as TenantData;
        }
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }, [role, tenantData]);

  const effectiveBrandName = useMemo(() => {
    if (resolvedTenant?.name) {
      if (storeName && storeName !== 'Ahmed And Hamdy') {
        return storeName;
      }
      return resolvedTenant.name;
    }
    return storeName || 'Ahmed And Hamdy';
  }, [resolvedTenant, storeName]);

  const logoSrc = useMemo(() => {
    if (logoLoadFailed) return '';
    if (resolvedTenant?.logoUrl) return resolvedTenant.logoUrl;
    return `${import.meta.env.BASE_URL}pwa-192x192.png`;
  }, [resolvedTenant, logoLoadFailed]);

  const todayStr = useMemo(() => getTodayDateString(), []);
  const formattedToday = useMemo(() => formatDateArabic(todayStr), [todayStr]);
  const safeFileName = useMemo(() => {
    const cleanName = (merchant?.name || 'تاجر')
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_');
    return `بيان_الدين_${cleanName}_${todayStr}.png`;
  }, [merchant?.name, todayStr]);

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      const dummyFile = new File([new Uint8Array([0])], 'test.png', { type: 'image/png' });
      return navigator.canShare({ files: [dummyFile] });
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [merchant?.id, resolvedTenant?.logoUrl]);

  useEffect(() => {
    if (!merchant) {
      setCapturedImageDataUrl(null);
      setCapturedBlob(null);
      setCaptureError(null);
      return;
    }

    setCustomPhone(merchant.phone || '');
    setCapturedImageDataUrl(null);
    setCapturedBlob(null);
    setCaptureError(null);
    setIsCapturing(true);

    let cancelled = false;
    const captureCard = async () => {
      try {
        // Wait for layout & logo image readiness before capturing
        await new Promise((resolve) => setTimeout(resolve, 90));
        if (cancelled) return;

        const el = cardRef.current;
        if (!el) {
          throw new Error('Card element missing');
        }

        const imgs = Array.from(el.querySelectorAll('img'));
        await Promise.all(
          imgs.map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise<void>((resolve) => {
              const done = () => resolve();
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
              window.setTimeout(done, 1500);
            });
          })
        );
        if (cancelled) return;

        const captureWidth = 560;
        const measuredHeight = Math.ceil(Math.max(el.scrollHeight, el.offsetHeight)) + 4;

        const dataUrl = await toPng(el, {
          cacheBust: true,
          backgroundColor: '#ffffff',
          pixelRatio: 2.5,
          skipFonts: true,
          fontEmbedCSS: '',
          width: captureWidth,
          height: measuredHeight,
        });

        if (cancelled) return;
        setCapturedImageDataUrl(dataUrl);
        setCapturedBlob(dataUrlToBlob(dataUrl));
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to capture remaining debt image:', err);
        setCaptureError('تعذر توليد صورة بيان الدين المتبقي، يرجى المحاولة مرة أخرى.');
      } finally {
        if (!cancelled) {
          setIsCapturing(false);
        }
      }
    };

    captureCard();
    return () => {
      cancelled = true;
    };
  }, [merchant, currentDebt, currency, effectiveBrandName, formattedToday, logoLoadFailed]);

  if (!merchant) return null;

  const handleDownloadImage = () => {
    if (!capturedImageDataUrl) return;
    const link = document.createElement('a');
    link.href = capturedImageDataUrl;
    link.download = safeFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('تم حفظ صورة بيان الدين في المعرض / التنزيلات 📥');
  };

  const handleOpenWhatsAppChat = () => {
    if (capturedBlob && navigator.clipboard && 'write' in navigator.clipboard && window.ClipboardItem) {
      try {
        navigator.clipboard
          .write([new ClipboardItem({ 'image/png': capturedBlob })])
          .catch(() => {});
      } catch {
        // Ignore clipboard errors on unsupported browsers
      }
    }

    if (capturedImageDataUrl) {
      const link = document.createElement('a');
      link.href = capturedImageDataUrl;
      link.download = safeFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    const cleanPhone = formatEgyptianPhoneForWhatsApp(customPhone);
    const waUrl = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showToast('تم حفظ الصورة وفتح محادثة واتساب التاجر للصقها 📸');
  };

  const handleNativeShareImage = async () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], safeFileName, { type: 'image/png' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `بيان الدين المتبقي - ${merchant.name}`,
        });
        showToast('تمت مشاركة صورة بيان الدين المتبقي عبر واتساب بنجاح');
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          console.error('Error sharing remaining debt image:', err);
          handleOpenWhatsAppChat();
        }
      }
    } else {
      handleOpenWhatsAppChat();
    }
  };

  const isDebtPositive = currentDebt > 0;
  const monogram = effectiveBrandName.trim().slice(0, 2) || 'AH';

  return (
    <ModalPortal>
      {/* Offscreen 560px high-resolution receipt card template (Remaining Debt ONLY) */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '560px',
          zIndex: -9999,
          backgroundColor: '#ffffff',
        }}
        dir="rtl"
      >
        <div
          ref={cardRef}
          style={{
            width: '560px',
            boxSizing: 'border-box',
            backgroundColor: '#ffffff',
            padding: '28px',
            fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Tahoma, Arial, sans-serif',
            color: '#0f172a',
          }}
        >
          <div
            style={{
              border: '2px solid #e2e8f0',
              borderRadius: '24px',
              overflow: 'hidden',
              backgroundColor: '#ffffff',
            }}
          >
            {/* Top Brand Accent Bar */}
            <div
              style={{
                height: '8px',
                background: isDebtPositive
                  ? 'linear-gradient(90deg, #e11d48 0%, #f43f5e 50%, #0f172a 100%)'
                  : 'linear-gradient(90deg, #059669 0%, #10b981 50%, #0f172a 100%)',
              }}
            />

            <div style={{ padding: '24px 26px 26px' }}>
              {/* Brand Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '14px',
                  paddingBottom: '18px',
                  borderBottom: '1.5px dashed #cbd5e1',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                  {logoSrc ? (
                    <img
                      src={logoSrc}
                      alt={effectiveBrandName}
                      crossOrigin="anonymous"
                      onError={() => setLogoLoadFailed(true)}
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '16px',
                        objectFit: 'cover',
                        border: '1.5px solid #e2e8f0',
                        flexShrink: 0,
                        backgroundColor: '#f8fafc',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '16px',
                        backgroundColor: '#0f172a',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: '18px',
                        flexShrink: 0,
                      }}
                    >
                      {monogram}
                    </div>
                  )}

                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '20px',
                        fontWeight: 900,
                        color: '#0f172a',
                        lineHeight: 1.25,
                      }}
                    >
                      {effectiveBrandName}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#64748b',
                        marginTop: '3px',
                      }}
                    >
                      نظام إدارة الحسابات
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '14px',
                    padding: '8px 14px',
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>التاريخ</div>
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 800,
                      color: '#0f172a',
                      marginTop: '2px',
                      direction: 'ltr',
                    }}
                  >
                    {formattedToday}
                  </div>
                </div>
              </div>

              {/* Document Title */}
              <div style={{ textAlign: 'center', paddingTop: '22px', paddingBottom: '18px' }}>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '6px 18px',
                    borderRadius: '10px',
                    backgroundColor: isDebtPositive ? '#fff1f2' : '#ecfdf5',
                    border: `1px solid ${isDebtPositive ? '#fecdd3' : '#a7f3d0'}`,
                    color: isDebtPositive ? '#be123c' : '#047857',
                    fontSize: '18px',
                    fontWeight: 900,
                    letterSpacing: '0.2px',
                  }}
                >
                  بيان الدين المتبقي
                </div>
              </div>

              {/* Merchant Name */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '16px',
                  padding: '14px 18px',
                  textAlign: 'center',
                  marginBottom: '18px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', marginBottom: '4px' }}>
                  اسم التاجر / العميل
                </div>
                <div
                  style={{
                    fontSize: '21px',
                    fontWeight: 900,
                    color: '#0f172a',
                    wordBreak: 'break-word',
                  }}
                >
                  {merchant.name}
                </div>
              </div>

              {/* Prominent Net Remaining Debt Box (ONLY value shown) */}
              <div
                style={{
                  borderRadius: '20px',
                  padding: '22px 20px',
                  textAlign: 'center',
                  background: isDebtPositive
                    ? 'linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)'
                    : 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
                  border: `2px solid ${isDebtPositive ? '#fda4af' : '#6ee7b7'}`,
                }}
              >
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 800,
                    color: isDebtPositive ? '#9f1239' : '#065f46',
                    marginBottom: '8px',
                  }}
                >
                  {isDebtPositive ? 'صافي الدين المتبقي حالياً' : 'الرصيد الحالي (خالص)'}
                </div>
                <div
                  style={{
                    fontSize: '36px',
                    fontWeight: 900,
                    color: isDebtPositive ? '#be123c' : '#047857',
                    lineHeight: 1.15,
                    direction: 'rtl',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatCurrency(Math.max(0, currentDebt), currency)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Share Preview Modal (matching PrintModal WhatsApp screenshot share flow) */}
      <div
        className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="مشاركة بيان الدين المتبقي عبر الواتساب"
          className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-4 sm:p-5 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col justify-between overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  مشاركة بيان الدين المتبقي (صورة فقط)
                </h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {merchant.name} • صورة مختصرة لصافي الدين المتبقي فقط
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto py-3 space-y-3.5 text-xs">
            {/* Merchant WhatsApp Phone Input */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                <Phone className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                <span>رقم واتساب التاجر (مصر):</span>
              </label>
              <input
                type="tel"
                dir="ltr"
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono-num text-right focus:ring-2 focus:ring-teal-500 outline-none"
              />
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                يمكنك إبقاء الرقم فارغاً لاختيار أي محادثة أو جروب يدوياً داخل الواتساب.
              </p>
            </div>

            {/* Live Image Preview */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                معاينة صورة بيان الدين المتبقي:
              </span>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-100/80 dark:bg-slate-950 p-2 min-h-40 max-h-64 overflow-y-auto flex items-center justify-center">
                {isCapturing ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin text-teal-600 dark:text-teal-400" />
                    <span className="text-xs font-bold">جاري تجهيز الصورة...</span>
                  </div>
                ) : captureError ? (
                  <div className="text-center py-6 px-3 text-rose-600 dark:text-rose-400 font-bold text-xs">
                    {captureError}
                  </div>
                ) : capturedImageDataUrl ? (
                  <img
                    src={capturedImageDataUrl}
                    alt={`بيان الدين المتبقي - ${merchant.name}`}
                    className="w-full max-w-sm rounded-lg shadow-xs object-contain"
                  />
                ) : null}
              </div>
            </div>

            {/* Note */}
            <div className="p-2.5 bg-emerald-50/70 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-[11px]">
              <Sparkles className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {canShareFiles
                  ? 'يتم إرسال صورة نقية لصافي الدين المتبقي فقط بدون أي فواتير أو دفعات أو نصوص.'
                  : 'متصفحك الحالي لا يدعم مشاركة الملفات مباشرة — سيتم حفظ الصورة ونسخها عند الضغط لتسهيل لصقها داخل واتساب.'}
              </span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={!capturedBlob || isCapturing}
                onClick={handleNativeShareImage}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98"
              >
                <Send className="w-4 h-4" />
                <span>مشاركة عبر واتساب (صورة فقط)</span>
              </button>

              <button
                type="button"
                disabled={!capturedImageDataUrl || isCapturing}
                onClick={handleOpenWhatsAppChat}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 disabled:opacity-50 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 border border-emerald-200 dark:border-emerald-800 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>فتح محادثة واتساب التاجر</span>
              </button>

              <button
                type="button"
                disabled={!capturedImageDataUrl || isCapturing}
                onClick={handleDownloadImage}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>حفظ الصورة في المعرض / الأستوديو</span>
              </button>
            </div>
          </div>

          {/* Footer Close */}
          <div className="pt-2 pb-6 sm:pb-0 border-t border-slate-100 dark:border-slate-800 flex justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs active:scale-95 transition-all"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth, type TenantData } from '../context/AuthContext';
import type { Invoice, Payment, WorkOrder, Expense, MerchantStatementPrintData } from '../types';
import { formatCurrency, formatDateArabic } from '../utils/formatters';
import { toPng } from 'html-to-image';
import { 
  Printer, 
  Share2, 
  X, 
  Camera, 
  Download, 
  User, 
  Phone, 
  Loader2, 
  Send, 
  Sparkles 
} from 'lucide-react';

interface PrintModalProps {
  invoice?: Invoice | null;
  payment?: Payment | null;
  order?: WorkOrder | null;
  expense?: Expense | null;
  merchantStatement?: MerchantStatementPrintData | null;
  balanceBefore?: number | undefined;
  balanceAfter?: number | undefined;
  currency?: string;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({
  invoice,
  payment,
  order,
  expense,
  merchantStatement,
  balanceBefore,
  balanceAfter,
  onClose,
}) => {
  const {
    merchantBalances,
    storeName,
    currency,
    merchants,
    invoices,
    payments,
    orders,
    systemLogs,
    currentUserName,
    showToast,
  } = useApp();
  const { role, tenantData } = useAuth();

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

  const isOrderView = Boolean(order && !invoice && !payment && !expense && !merchantStatement);

  // Resolve effective full sales invoice to print (only when an invoice is explicitly passed)
  const effectiveInvoice = useMemo<Invoice | null>(() => {
    if (invoice) return invoice;
    return null;
  }, [invoice]);

  // Universal operator name helpers across old & new documents
  const cleanValidOperatorName = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (
      !trimmed ||
      trimmed === 'مستخدم غير معروف' ||
      trimmed === 'undefined' ||
      trimmed === 'null'
    ) {
      return '';
    }
    return trimmed;
  };

  const extractOperatorFromRecord = (rec: unknown): string => {
    if (!rec || typeof rec !== 'object') return '';
    const r = rec as Record<string, unknown>;
    return (
      cleanValidOperatorName(r.createdBy) ||
      cleanValidOperatorName(r.userName) ||
      cleanValidOperatorName(r.operator) ||
      cleanValidOperatorName(r.performedBy) ||
      cleanValidOperatorName(r.author) ||
      cleanValidOperatorName(r.staffName) ||
      cleanValidOperatorName(r.employeeName) ||
      cleanValidOperatorName(r.operatorName)
    );
  };

  const singleRegisteredOperator = useMemo(() => {
    const distinctUsers = Array.from(
      new Set(systemLogs.map((l) => extractOperatorFromRecord(l)).filter(Boolean))
    );
    return distinctUsers.length === 1 ? distinctUsers[0] : '';
  }, [systemLogs]);

  const invoiceOperatorName = useMemo(() => {
    if (!effectiveInvoice) return '';

    // 1. Direct fields on the invoice object
    const directName = extractOperatorFromRecord(effectiveInvoice);
    if (directName) return directName;

    // 2. Linked payment or work order records
    const linkedPayments = payments.filter((p) => {
      if (p.invoiceId && p.invoiceId === effectiveInvoice.id) return true;
      if (
        effectiveInvoice.invoiceNumber &&
        p.notes &&
        p.notes.includes(effectiveInvoice.invoiceNumber)
      ) {
        return true;
      }
      return false;
    });
    for (const lp of linkedPayments) {
      const payCreator = extractOperatorFromRecord(lp);
      if (payCreator) return payCreator;
    }

    if (effectiveInvoice.orderId) {
      const linkedOrder = orders.find((o) => o.id === effectiveInvoice.orderId);
      const orderCreator = extractOperatorFromRecord(linkedOrder);
      if (orderCreator) return orderCreator;
    }

    // 3. Smart lookup in activity / systemLogs
    const invNum = (effectiveInvoice.invoiceNumber || '').trim();
    const invId = (effectiveInvoice.id || '').trim();
    const invMerchant = (effectiveInvoice.merchantName || '').trim();
    const invTotalStr = String(effectiveInvoice.total ?? '');
    const invCreatedTs = effectiveInvoice.createdAt
      ? new Date(effectiveInvoice.createdAt).getTime()
      : NaN;
    const invDatePrefix = (effectiveInvoice.date || '').slice(0, 10);

    const linkedOrderObj = effectiveInvoice.orderId
      ? orders.find((o) => o.id === effectiveInvoice.orderId)
      : undefined;
    const ordNum = (linkedOrderObj?.orderNumber || '').trim();

    const invoiceLogs = systemLogs.filter((log) => {
      const t = (log.target || '').trim();
      return (
        t === 'فاتورة' ||
        t === 'تسليم طلب' ||
        t.includes('فاتورة') ||
        (log.details || '').includes('فاتورة')
      );
    });

    const sortedLogs = [...invoiceLogs].sort((a, b) => {
      if (a.action === 'add' && b.action !== 'add') return -1;
      if (a.action !== 'add' && b.action === 'add') return 1;
      return 0;
    });

    for (const log of sortedLogs) {
      const details = log.details || '';
      const matchedRef =
        (invNum && details.includes(invNum)) ||
        (invId && details.includes(invId)) ||
        (ordNum && details.includes(ordNum));
      if (matchedRef) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    for (const log of sortedLogs) {
      const details = log.details || '';
      const hasMerchant = invMerchant ? details.includes(invMerchant) : false;
      const hasAmount = invTotalStr ? details.includes(invTotalStr) : false;

      let closeInTime = false;
      if (!Number.isNaN(invCreatedTs) && log.timestamp) {
        const logTs = new Date(log.timestamp).getTime();
        if (!Number.isNaN(logTs) && Math.abs(logTs - invCreatedTs) <= 120_000) {
          closeInTime = true;
        }
      } else if (invDatePrefix && log.timestamp && log.timestamp.slice(0, 10) === invDatePrefix) {
        closeInTime = true;
      }

      if ((hasMerchant && hasAmount && closeInTime) || (hasMerchant && closeInTime)) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    for (const log of systemLogs) {
      const details = log.details || '';
      if (invNum && details.includes(invNum)) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    return singleRegisteredOperator;
  }, [effectiveInvoice, payments, orders, systemLogs, singleRegisteredOperator]);

  const orderOperatorName = useMemo(() => {
    if (!order) return '';
    const directName = extractOperatorFromRecord(order);
    if (directName) return directName;
    const ordNum = (order.orderNumber || '').trim();
    if (ordNum) {
      for (const log of systemLogs) {
        if ((log.details || '').includes(ordNum)) {
          const logCreator = extractOperatorFromRecord(log);
          if (logCreator) return logCreator;
        }
      }
    }
    return singleRegisteredOperator;
  }, [order, systemLogs, singleRegisteredOperator]);

  const paymentOperatorName = useMemo(() => {
    if (!payment) return '';

    const directName = extractOperatorFromRecord(payment);
    if (directName) return directName;

    if (payment.invoiceId) {
      const linkedInvoice = invoices.find((inv) => inv.id === payment.invoiceId);
      const invCreator = extractOperatorFromRecord(linkedInvoice);
      if (invCreator) return invCreator;
    }

    const receiptNum = (payment.receiptNumber || '').trim();
    const payId = (payment.id || '').trim();
    const merchantName = (payment.merchantName || '').trim();
    const amountStr = String(payment.amount ?? '');
    const payCreatedTs = payment.createdAt ? new Date(payment.createdAt).getTime() : NaN;
    const payDatePrefix = (payment.date || '').slice(0, 10);

    const paymentLogs = systemLogs.filter((log) => {
      const t = (log.target || '').trim();
      return (
        t === 'دفعة' ||
        t === 'خصم مسموح به' ||
        t.includes('دفعة') ||
        t.includes('خصم') ||
        (log.details || '').includes('دفعة') ||
        (log.details || '').includes('خصم')
      );
    });

    const sortedLogs = [...paymentLogs].sort((a, b) => {
      if (a.action === 'add' && b.action !== 'add') return -1;
      if (a.action !== 'add' && b.action === 'add') return 1;
      return 0;
    });

    for (const log of sortedLogs) {
      const details = log.details || '';
      if ((receiptNum && details.includes(receiptNum)) || (payId && details.includes(payId))) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    for (const log of sortedLogs) {
      const details = log.details || '';
      const hasMerchant = merchantName ? details.includes(merchantName) : false;
      const hasAmount = amountStr ? details.includes(amountStr) : false;

      let closeInTime = false;
      if (!Number.isNaN(payCreatedTs) && log.timestamp) {
        const logTs = new Date(log.timestamp).getTime();
        if (!Number.isNaN(logTs) && Math.abs(logTs - payCreatedTs) <= 120_000) {
          closeInTime = true;
        }
      } else if (payDatePrefix && log.timestamp && log.timestamp.slice(0, 10) === payDatePrefix) {
        closeInTime = true;
      }

      if ((hasMerchant && hasAmount) || (hasAmount && closeInTime) || (hasMerchant && closeInTime)) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    return singleRegisteredOperator;
  }, [payment, invoices, systemLogs, singleRegisteredOperator]);

  const expenseOperatorName = useMemo(() => {
    if (!expense) return '';

    const directName = extractOperatorFromRecord(expense);
    if (directName) return directName;

    const expId = (expense.id || '').trim();
    const expTitle = (expense.title || '').trim();
    const expAmountStr = String(expense.amount ?? '');
    const expCreatedTs = expense.createdAt ? new Date(expense.createdAt).getTime() : NaN;
    const expDatePrefix = (expense.date || '').slice(0, 10);

    const expenseLogs = systemLogs.filter((log) => {
      const t = (log.target || '').trim();
      return t === 'مصروفات' || t.includes('مصروف') || (log.details || '').includes('مصروف');
    });

    const sortedLogs = [...expenseLogs].sort((a, b) => {
      if (a.action === 'add' && b.action !== 'add') return -1;
      if (a.action !== 'add' && b.action === 'add') return 1;
      return 0;
    });

    for (const log of sortedLogs) {
      const details = log.details || '';
      const hasId = expId ? details.includes(expId) : false;
      const hasTitle = expTitle ? details.includes(expTitle) : false;
      const hasAmount = expAmountStr ? details.includes(expAmountStr) : false;

      let closeInTime = false;
      if (!Number.isNaN(expCreatedTs) && log.timestamp) {
        const logTs = new Date(log.timestamp).getTime();
        if (!Number.isNaN(logTs) && Math.abs(logTs - expCreatedTs) <= 120_000) {
          closeInTime = true;
        }
      } else if (expDatePrefix && log.timestamp && log.timestamp.slice(0, 10) === expDatePrefix) {
        closeInTime = true;
      }

      if (hasId || (hasTitle && hasAmount) || (hasAmount && closeInTime)) {
        const logCreator = extractOperatorFromRecord(log);
        if (logCreator) return logCreator;
      }
    }

    return singleRegisteredOperator;
  }, [expense, systemLogs, singleRegisteredOperator]);

  const statementOperatorName = useMemo(() => {
    if (!merchantStatement) return '';
    const explicit =
      cleanValidOperatorName(merchantStatement.generatedBy) ||
      extractOperatorFromRecord(merchantStatement);
    if (explicit) return explicit;

    return (
      cleanValidOperatorName(currentUserName) ||
      cleanValidOperatorName(resolvedTenant?.name) ||
      singleRegisteredOperator
    );
  }, [merchantStatement, currentUserName, resolvedTenant, singleRegisteredOperator]);

  // Unified chronological ledger transactions for merchant statement with running balance
  const allTransactions = useMemo(() => {
    if (!merchantStatement) return [];

    const invs = (merchantStatement.invoices || []).map(inv => {
      const itemsList = inv.items?.map(it => `${it.productName}${it.quantity ? ` (${it.quantity})` : ''}`).join('، ') || '';
      const notesPart = inv.notes ? ` - ${inv.notes}` : '';
      const desc = `فاتورة #${inv.invoiceNumber}${itemsList ? ` (${itemsList})` : ''}${notesPart}`;

      return {
        id: inv.id,
        type: 'invoice' as const,
        date: inv.date,
        title: `فاتورة #${inv.invoiceNumber}`,
        details: desc,
        debit: inv.total,
        credit: 0,
        createdAt: inv.createdAt || inv.date,
      };
    });

    const pays = (merchantStatement.payments || []).map(pay => {
      const notesPart = pay.notes ? ` - ${pay.notes}` : '';
      const methodPart = pay.paymentMethod ? ` (${pay.paymentMethod})` : '';
      const desc = `سند قبض #${pay.receiptNumber || '0742'}${methodPart}${notesPart}`;

      return {
        id: pay.id,
        type: 'payment' as const,
        date: pay.date,
        title: `سند قبض #${pay.receiptNumber || '0742'}`,
        details: desc,
        debit: 0,
        credit: pay.amount,
        createdAt: pay.createdAt || pay.date,
      };
    });

    // Merge and sort ascending by date (oldest to newest)
    const combined = [...invs, ...pays].sort((a, b) => {
      const timeDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (timeDiff !== 0) return timeDiff;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    // Calculate running balance: +debit for invoice, -credit for payment
    let runningBalance = 0;
    return combined.map(tx => {
      runningBalance += (tx.debit - tx.credit);
      return {
        ...tx,
        runningBalance,
      };
    });
  }, [merchantStatement]);

  // Screenshot & Sharing States
  const [isCapturing, setIsCapturing] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [capturedImageDataUrl, setCapturedImageDataUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [selectedMerchantId, setSelectedMerchantId] = useState<string>(
    merchantStatement?.merchant.id || effectiveInvoice?.merchantId || payment?.merchantId || order?.merchantId || (merchants[0]?.id || '')
  );
  const [customPhone, setCustomPhone] = useState<string>(() => {
    const targetId = merchantStatement?.merchant.id || effectiveInvoice?.merchantId || payment?.merchantId || order?.merchantId;
    const m = merchants.find(item => item.id === targetId);
    return merchantStatement?.merchant.phone || m?.phone || '';
  });

  if (!effectiveInvoice && !payment && !expense && !merchantStatement && !isOrderView) return null;

  // Format a Date object's time in authentic Egyptian 12h commercial style
  const formatArabicTime = (d: Date) => {
    const hours = d.getHours();
    const mins = d.getMinutes().toString().padStart(2, '0');
    const period = hours >= 12 ? 'م' : 'ص';
    const formattedHours = (hours % 12 || 12).toString().padStart(2, '0');
    return `في ${formattedHours}:${mins} ${period}`;
  };

  // Format actual document date (and its own recorded time if available, never current time)
  const formatDocumentDateTime = (dateStr: string, createdAt?: string) => {
    const cleanDate = dateStr ? dateStr.slice(0, 10) : '';
    const arabicDate = formatDateArabic(cleanDate);
    if (createdAt) {
      const parsed = new Date(createdAt);
      if (!isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        const createdDateOnly = `${y}-${m}-${day}`;
        if (!cleanDate || createdDateOnly === cleanDate) {
          return `${arabicDate || formatDateArabic(createdDateOnly)} ${formatArabicTime(parsed)}`;
        }
      }
    }
    return arabicDate;
  };

  // Format current print date & time using new Date() for document footer
  const formatPrintNowDateTime = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${formatDateArabic(`${y}-${m}-${day}`)} ${formatArabicTime(now)}`;
  };

  const handlePrint = () => {
    window.print();
  };

  const resolveChronologicalBalance = (
    txType: 'invoice' | 'payment',
    txId: string,
    merchantId?: string,
    merchantName?: string
  ) => {
    const normalizedTargetName = (merchantName || '').trim().toLowerCase();
    const matchesMerchant = (itemMId?: string, itemMName?: string) => {
      if (merchantId && itemMId) return itemMId === merchantId;
      if (normalizedTargetName && itemMName) {
        return itemMName.trim().toLowerCase() === normalizedTargetName;
      }
      return false;
    };

    const combined = [
      ...invoices
        .filter((inv) => matchesMerchant(inv.merchantId, inv.merchantName))
        .map((inv) => ({
          id: inv.id,
          type: 'invoice' as const,
          date: inv.date || '',
          debit: Number(inv.total || 0),
          credit: 0,
          createdAt: inv.createdAt || inv.date || '',
        })),
      ...payments
        .filter((pay) => matchesMerchant(pay.merchantId, pay.merchantName))
        .map((pay) => ({
          id: pay.id,
          type: 'payment' as const,
          date: pay.date || '',
          debit: 0,
          credit: Number(pay.amount || 0),
          createdAt: pay.createdAt || pay.date || '',
        })),
    ].sort((a, b) => {
      const timeA = a.date ? new Date(a.date).getTime() : 0;
      const timeB = b.date ? new Date(b.date).getTime() : 0;
      const timeDiff = (Number.isNaN(timeA) ? 0 : timeA) - (Number.isNaN(timeB) ? 0 : timeB);
      if (timeDiff !== 0) return timeDiff;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    let running = 0;
    for (const tx of combined) {
      const before = running;
      running += Number(tx.debit || 0) - Number(tx.credit || 0);
      if (tx.type === txType && tx.id === txId) {
        return { balanceBefore: before, balanceAfter: running };
      }
    }
    return null;
  };

  // Balance calculations matching Egyptian accounting practice
  let invoicePrevDebt = 0;
  let invoiceNewTotalDebt = 0;
  let invoicePaymentStatusText = '';

  if (effectiveInvoice) {
    if (typeof balanceBefore === 'number' && typeof balanceAfter === 'number') {
      invoicePrevDebt = balanceBefore;
      invoiceNewTotalDebt = balanceAfter;
    } else {
      const chronological = resolveChronologicalBalance(
        'invoice',
        effectiveInvoice.id,
        effectiveInvoice.merchantId,
        effectiveInvoice.merchantName
      );
      if (chronological) {
        invoicePrevDebt = chronological.balanceBefore;
        invoiceNewTotalDebt = chronological.balanceAfter;
      } else {
        const mBal = merchantBalances[effectiveInvoice.merchantId];
        const currentDebt = mBal ? Math.max(0, mBal.currentDebt) : effectiveInvoice.remainingAmount;
        invoicePrevDebt = Math.max(0, currentDebt - effectiveInvoice.remainingAmount);
        invoiceNewTotalDebt = invoicePrevDebt + effectiveInvoice.remainingAmount;
      }
    }

    if (effectiveInvoice.remainingAmount <= 0) {
      invoicePaymentStatusText = 'كاش (مسددة بالكامل فوري)';
    } else if (effectiveInvoice.paidAmount > 0) {
      invoicePaymentStatusText = `سداد جزئي (مدفوع ${formatCurrency(effectiveInvoice.paidAmount, currency)} والباقي دين)`;
    } else {
      invoicePaymentStatusText = 'دين آجل (على الحساب بالكامل)';
    }
  }

  let paymentPrevDebt = 0;
  let paymentNewDebt = 0;

  if (payment) {
    if (typeof balanceBefore === 'number' && typeof balanceAfter === 'number') {
      paymentPrevDebt = balanceBefore;
      paymentNewDebt = balanceAfter;
    } else {
      const chronological = resolveChronologicalBalance(
        'payment',
        payment.id,
        payment.merchantId,
        payment.merchantName
      );
      if (chronological) {
        paymentPrevDebt = chronological.balanceBefore;
        paymentNewDebt = chronological.balanceAfter;
      } else {
        const mBal = merchantBalances[payment.merchantId];
        paymentNewDebt = mBal ? Math.max(0, mBal.currentDebt) : 0;
        paymentPrevDebt = paymentNewDebt + payment.amount;
      }
    }
  }

  // Convert Egyptian phone number to standard international WhatsApp format
  const formatEgyptianPhoneForWhatsApp = (rawPhone: string) => {
    let p = rawPhone.replace(/[^0-9]/g, '');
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

  // Helper to convert base64 dataUrl to Blob without extra render pass
  const dataUrlToBlob = (dataUrl: string): Blob => {
    const parts = dataUrl.split(';base64,');
    const contentType = parts[0].split(':')[1];
    const raw = window.atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
  };

  // 1. Capture screen from invoice element using html-to-image (Complete 100% Full Width & Height without ANY cutoffs)
  const handleCaptureAndOpenShare = async () => {
    const el = document.getElementById('printable-voucher');
    if (!el) return;

    setIsCapturing(true);
    let captureContainer: HTMLDivElement | null = null;
    try {
      // Standard commercial voucher width (560px) - ideal proportion for mobile & WhatsApp receipts
      const captureWidth = 560;

      // Create an offscreen staging container in the real DOM so styles & fonts compute at exactly 560px
      captureContainer = document.createElement('div');
      captureContainer.style.position = 'fixed';
      captureContainer.style.left = '-9999px';
      captureContainer.style.top = '0';
      captureContainer.style.width = `${captureWidth}px`;
      captureContainer.style.zIndex = '-9999';
      captureContainer.style.backgroundColor = '#ffffff';
      captureContainer.dir = 'rtl';

      // Clone the voucher element and force 100% full width and unconstrained height
      const clone = el.cloneNode(true) as HTMLElement;
      clone.id = 'printable-voucher-capture-clone';
      clone.style.width = `${captureWidth}px`;
      clone.style.maxWidth = `${captureWidth}px`;
      clone.style.minWidth = `${captureWidth}px`;
      clone.style.height = 'auto';
      clone.style.maxHeight = 'none';
      clone.style.overflow = 'visible';
      clone.style.margin = '0';
      clone.style.padding = '20px';
      clone.style.boxSizing = 'border-box';
      clone.style.backgroundColor = '#ffffff';
      clone.style.borderRadius = '0';
      clone.style.border = 'none';
      clone.style.boxShadow = 'none';

      captureContainer.appendChild(clone);
      document.body.appendChild(captureContainer);

      // Wait a tick for browser layout engine to calculate exact geometry at 560px
      await new Promise(resolve => setTimeout(resolve, 50));

      // Calculate exact rendered height of the clone at 560px width
      const measuredHeight = Math.ceil(Math.max(clone.scrollHeight, clone.offsetHeight)) + 6;

      // Capture the 560px clone DIRECTLY — ensures 100% full-width coverage and zero blank margins
      const dataUrl = await toPng(clone, {
        cacheBust: true,
        backgroundColor: '#ffffff',
        pixelRatio: 2.5,
        skipFonts: true,
        fontEmbedCSS: '',
        width: captureWidth,
        height: measuredHeight,
      });

      setCapturedImageDataUrl(dataUrl);
      const blob = dataUrlToBlob(dataUrl);
      setCapturedBlob(blob);

      // Initialize recipient selection
      const initialId = invoice?.merchantId || payment?.merchantId || order?.merchantId || (merchants[0]?.id || '');
      setSelectedMerchantId(initialId);
      const m = merchants.find(item => item.id === initialId);
      setCustomPhone(m?.phone || '');

      setIsShareModalOpen(true);
    } catch (err) {
      console.error('Failed to capture screenshot', err);
      showToast('تعذر التقاط سكرين الفاتورة، يرجى المحاولة مرة ثانية');
    } finally {
      if (captureContainer && captureContainer.parentNode) {
        captureContainer.parentNode.removeChild(captureContainer);
      }
      setIsCapturing(false);
    }
  };

  // When merchant selection changes in the share modal
  const handleRecipientChange = (merchantId: string) => {
    setSelectedMerchantId(merchantId);
    const m = merchants.find(item => item.id === merchantId);
    if (m && m.phone) {
      setCustomPhone(m.phone);
    } else {
      setCustomPhone('');
    }
  };

  // 2. Direct Web Share API (native WhatsApp image share on mobile - Photo Only without text)
  const handleNativeShareImage = async () => {
    if (!capturedBlob) return;
    const docNumber = invoice ? invoice.invoiceNumber : payment ? (payment.receiptNumber || '0742') : order ? order.orderNumber : (expense ? `صرف-${expense.id.slice(-4)}` : '001');
    const fileName = `مستند-${docNumber}.png`;
    const file = new File([capturedBlob], fileName, { type: 'image/png' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `مستند ${invoice?.merchantName || payment?.merchantName || order?.merchantName || expense?.title || ''}`,
        });
        showToast('تمت مشاركة صورة المستند بنجاح عبر الواتساب');
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          console.error('Error sharing file', err);
          handleFallbackWhatsAppChat();
        }
      }
    } else {
      // Fallback for browsers that don't support file sharing via navigator.share
      handleFallbackWhatsAppChat();
    }
  };

  // 3. Fallback: Copy image to clipboard, download PNG, and launch WhatsApp chat without text
  const handleFallbackWhatsAppChat = () => {
    const cleanPhone = formatEgyptianPhoneForWhatsApp(customPhone);

    // Try to copy image to clipboard
    if (capturedBlob && navigator.clipboard && 'write' in navigator.clipboard && window.ClipboardItem) {
      try {
        navigator.clipboard.write([
          new ClipboardItem({ 'image/png': capturedBlob })
        ]).catch(() => {});
      } catch {
        // Ignore clipboard error
      }
    }

    // Trigger image download to device gallery
    handleDownloadImage();

    // Open WhatsApp directly without any text parameters
    const waUrl = cleanPhone 
      ? `https://wa.me/${cleanPhone}`
      : `https://wa.me/`;

    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    showToast('تم حفظ صورة المستند في جهازك وفتح محادثة الواتساب مع التاجر 📸');
  };

  // 4. Download Image directly
  const handleDownloadImage = () => {
    if (!capturedImageDataUrl) return;
    const docNumber = invoice ? invoice.invoiceNumber : payment ? (payment.receiptNumber || '0742') : order ? order.orderNumber : (expense ? `صرف-${expense.id.slice(-4)}` : '001');
    const link = document.createElement('a');
    link.href = capturedImageDataUrl;
    link.download = `مستند_${docNumber}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs print:p-0 print:bg-white print:static">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-3 sm:p-5 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[96vh] flex flex-col justify-between overflow-hidden print:max-h-none print:shadow-none print:border-none print:rounded-none print:w-full print:p-0">
        
        {/* Top Control Bar (Hidden when printing) */}
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 mb-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة مستند A4</span>
            </button>

            {/* User Requested: Screenshot and WhatsApp share with Person Selection */}
            <button
              onClick={handleCaptureAndOpenShare}
              disabled={isCapturing}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all active:scale-95 disabled:opacity-50"
            >
              {isCapturing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري تصوير الفاتورة...</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>مشاركة سكرين واتساب</span>
                </>
              )}
            </button>
          </div>

          <button 
            onClick={onClose} 
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Container */}
        <div className="flex-1 overflow-y-auto p-1.5 sm:p-4 print:overflow-visible print:p-0">
          {/* Printable Voucher Sheet — Pure White Print Spooler Replica (Unconstrained Full Height) */}
          <div 
            id="printable-voucher" 
            className="p-4 sm:p-6 bg-white text-black font-sans print:p-0 border border-slate-200 rounded-2xl shadow-xs print:border-none print:shadow-none w-full max-w-2xl mx-auto"
            dir="rtl"
          >
          
          {/* ==================== 0. WORK ORDER VIEW ==================== */}
          {isOrderView && order && (() => {
            const isDelivered = order.status === 'delivered';
            const isPartial = order.status === 'partially_delivered';
            const statusLabel = isDelivered
              ? 'تم التسليم'
              : isPartial
              ? 'تسليم جزئي'
              : 'قيد التحضير';
            const statusBadgeClass = isDelivered
              ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
              : isPartial
              ? 'border-cyan-700 bg-cyan-50 text-cyan-900'
              : 'border-amber-700 bg-amber-50 text-amber-900';
            const statusTextClass = isDelivered
              ? 'text-emerald-700'
              : isPartial
              ? 'text-cyan-700'
              : 'text-amber-700';
            const statusSubText = isDelivered
              ? 'تم تسليم كامل أصناف الطلب للتاجر'
              : isPartial
              ? 'تم تسليم جزء من الطلب والباقي قيد التحضير'
              : 'لم يتم التسليم بعد — مخصص للمراجعة';
            const orderTotalValue = order.items.reduce(
              (sum, it) => sum + it.quantityOrdered * it.unitPrice,
              0
            ) || order.totalEstimatedAmount;
            const logoSrc = resolvedTenant?.logoUrl || (role !== 'tenant' ? `${import.meta.env.BASE_URL}app-icon.png` : '');

            return (
              <div className="space-y-3.5 w-full">
                {/* Header: Company Logo & Name (Right) + Order # / Date Box (Left) */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    {logoSrc && (
                      <img
                        src={logoSrc}
                        alt={effectiveBrandName}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                      />
                    )}
                    <div>
                      <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-tight">
                        {effectiveBrandName}
                      </h1>
                      <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                        النظام المحاسبي الداخلي — بيان طلب شغل
                      </p>
                    </div>
                  </div>

                  <div className="border border-slate-300 rounded-md text-[11px] font-mono-num divide-y divide-slate-200 min-w-[190px] text-right">
                    <div className="p-1.5 flex justify-between gap-2">
                      <span className="text-slate-500 font-sans">رقم الطلب:</span>
                      <span className="font-black text-black">#{order.orderNumber}</span>
                    </div>
                    <div className="p-1.5 flex justify-between gap-2">
                      <span className="text-slate-500 font-sans">تاريخ الطلب:</span>
                      <span className="font-bold text-black text-[10px]">
                        {formatDocumentDateTime(order.date, order.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-b-2 border-black my-2"></div>

                {/* Sub-Header: Document Type & Status Badge */}
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-2">
                    <span className="border border-slate-800 px-3 py-0.5 rounded text-[11px] font-bold text-black">
                      طلب شغل
                    </span>
                    <span className={`border px-2.5 py-0.5 rounded text-[11px] font-bold ${statusBadgeClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono-num">
                    {order.items.length} أصناف مطلوبة
                  </span>
                </div>

                {/* Two-Box Grid: Merchant & Order Status */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="border border-slate-300 rounded-md p-2 flex flex-col justify-between min-h-[64px]">
                    <span className="text-[10px] text-slate-500">الطلب باسم:</span>
                    <div className="text-sm sm:text-base font-black text-black break-words my-0.5">
                      {order.merchantName}
                    </div>
                    <span className="text-[10px] text-slate-500">التاجر / العميل</span>
                  </div>

                  <div className="border border-slate-300 rounded-md p-2 flex flex-col justify-between min-h-[64px]">
                    <span className="text-[10px] text-slate-500">حالة الطلب:</span>
                    <div className={`text-xs sm:text-sm font-black break-words my-0.5 ${statusTextClass}`}>
                      {statusLabel}
                    </div>
                    <span className="text-[10px] text-slate-500 break-words leading-tight">
                      {statusSubText}
                    </span>
                  </div>
                </div>

                {/* Items Table */}
                <div className="border border-slate-300 rounded-md overflow-hidden">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-300 text-[11px] font-bold text-black">
                        <th className="py-1.5 px-2 border-l border-slate-200">الصنف</th>
                        <th className="py-1.5 px-2 text-center border-l border-slate-200 w-24">الكمية المطلوبة</th>
                        {(isPartial || isDelivered) && (
                          <th className="py-1.5 px-2 text-center border-l border-slate-200 w-20">المسلّم</th>
                        )}
                        <th className="py-1.5 px-2 text-center border-l border-slate-200 w-24">سعر الوحدة</th>
                        <th className="py-1.5 px-2 text-left w-28">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono-num text-xs">
                      {order.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-2 font-sans font-bold text-black border-l border-slate-200">
                            {it.productName}
                          </td>
                          <td className="py-1.5 px-2 text-center border-l border-slate-200">
                            {it.quantityOrdered} قطعة
                          </td>
                          {(isPartial || isDelivered) && (
                            <td className="py-1.5 px-2 text-center border-l border-slate-200 text-emerald-700 font-bold">
                              {it.quantityDelivered} قطعة
                            </td>
                          )}
                          <td className="py-1.5 px-2 text-center border-l border-slate-200">
                            {formatCurrency(it.unitPrice, currency)}
                          </td>
                          <td className="py-1.5 px-2 text-left font-black text-black">
                            {formatCurrency(it.quantityOrdered * it.unitPrice, currency)}
                          </td>
                        </tr>
                      ))}

                      <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs">
                        <td
                          colSpan={isPartial || isDelivered ? 4 : 3}
                          className="py-1.5 px-2 font-black text-black text-right border-l border-slate-200"
                        >
                          إجمالي قيمة الطلب
                        </td>
                        <td className="py-1.5 px-2 text-left font-black text-black font-mono-num text-sm">
                          {formatCurrency(orderTotalValue, currency)}
                        </td>
                      </tr>

                      {(isPartial || isDelivered) && (order.deliveredTotalAmount || 0) > 0 && (
                        <tr className="bg-emerald-50/50 text-xs">
                          <td
                            colSpan={4}
                            className="py-1 px-2 font-bold text-emerald-800 text-right border-l border-slate-200"
                          >
                            قيمة ما تم تسليمه
                          </td>
                          <td className="py-1 px-2 text-left font-bold text-emerald-800 font-mono-num">
                            {formatCurrency(order.deliveredTotalAmount || 0, currency)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Review Notice for Undelivered Orders */}
                {!isDelivered && (
                  <div className={`p-2.5 rounded-md border text-[11px] font-bold ${
                    isPartial
                      ? 'border-cyan-300 bg-cyan-50/70 text-cyan-900'
                      : 'border-amber-300 bg-amber-50/70 text-amber-900'
                  }`}>
                    {isPartial
                      ? 'ملاحظة للمراجعة: هذا الطلب تم تسليم جزء منه فقط وما زال قيد استكمال التحضير، يرجى مراجعة الأصناف والكميات المتبقية قبل استكمال التسليم.'
                      : 'ملاحظة للمراجعة: هذا الطلب قيد التحضير ولم يتم تسليمه بعد، يرجى مراجعة الأصناف والكميات والأسعار والتأكيد قبل التسليم.'}
                  </div>
                )}

                {/* Notes (if any) */}
                {order.notes && (
                  <div className="p-2 border border-dashed border-slate-300 rounded-md text-[10px] text-slate-600">
                    <span className="font-bold">ملاحظات الطلب: </span>
                    <span>{order.notes}</span>
                  </div>
                )}

                {/* Footer */}
                <div className="pt-4 border-t border-dashed border-slate-300 space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <div>التوقيع والاعتماد: .......................................</div>
                    <div className="font-mono-num text-[10px]">
                      تاريخ طباعة المستند: {formatPrintNowDateTime()}
                    </div>
                  </div>
                  {orderOperatorName && (
                    <div className="flex justify-end leading-none">
                      <span className="text-[9px] text-gray-300 select-none">
                        {orderOperatorName}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ==================== 1. SALES INVOICE VIEW ==================== */}
          {effectiveInvoice && (
            <div className="space-y-3.5 w-full">
              
              {/* Header: Company Title (Right) + Invoice # / Date Box (Left) */}
              <div className="flex items-start justify-between gap-4">
                
                {/* Right: Company Name & System */}
                <div className="flex items-center gap-2.5">
                  {resolvedTenant?.logoUrl && (
                    <img
                      src={resolvedTenant.logoUrl}
                      alt={effectiveBrandName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-tight">
                      {effectiveBrandName}
                    </h1>
                    <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                      النظام المحاسبي الداخلي — بيان حركة بيع
                    </p>
                  </div>
                </div>

                {/* Left: Box with Invoice Number & Execution Date */}
                <div className="border border-slate-300 rounded-md text-[11px] font-mono-num divide-y divide-slate-200 min-w-[190px] text-right">
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">رقم الفاتورة:</span>
                    <span className="font-black text-black">#{effectiveInvoice.invoiceNumber}</span>
                  </div>
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">{order && !invoice ? 'تاريخ الطلب:' : 'تاريخ الفاتورة:'}</span>
                    <span className="font-bold text-black text-[10px]">
                      {formatDocumentDateTime(effectiveInvoice.date, effectiveInvoice.createdAt)}
                    </span>
                  </div>
                </div>

              </div>

              {/* Solid Horizontal Divider Line */}
              <div className="border-b-2 border-black my-2"></div>

              {/* Sub-Header: Clean Badge "فاتورة بيع" */}
              <div className="flex items-center justify-between text-xs">
                <span className="border border-slate-800 px-3 py-0.5 rounded text-[11px] font-bold text-black">
                  فاتورة بيع
                </span>
                <span className="text-[10px] text-slate-500 font-mono-num">
                  {effectiveInvoice.items.length} أصناف مباعة
                </span>
              </div>

              {/* USER REQUESTED: Two-Box Grid with "حالة الدفع" replacing "المخزن المصدر" */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                
                {/* Right Box: Invoice To (Merchant) */}
                <div className="border border-slate-300 rounded-md p-2 flex flex-col justify-between min-h-[64px]">
                  <span className="text-[10px] text-slate-500">الفاتورة إلى:</span>
                  <div className="text-sm sm:text-base font-black text-black break-words my-0.5">
                    {effectiveInvoice.merchantName}
                  </div>
                  <span className="text-[10px] text-slate-500">التاجر / العميل</span>
                </div>

                {/* Left Box: Payment Status (Replaces Warehouse as explicitly requested) */}
                <div className="border border-slate-300 rounded-md p-2 flex flex-col justify-between min-h-[64px]">
                  <span className="text-[10px] text-slate-500">حالة الدفع:</span>
                  <div className={`text-xs sm:text-sm font-black break-words my-0.5 ${
                    effectiveInvoice.remainingAmount <= 0 
                      ? 'text-emerald-700' 
                      : effectiveInvoice.paidAmount > 0 
                      ? 'text-teal-700' 
                      : 'text-rose-700'
                  }`}>
                    {invoicePaymentStatusText}
                  </div>
                  <span className="text-[10px] text-slate-500 break-words leading-tight">
                    {effectiveInvoice.remainingAmount <= 0 
                      ? 'مسددة بالكامل كاش فوري' 
                      : effectiveInvoice.paidAmount > 0 
                      ? `مسدد ${formatCurrency(effectiveInvoice.paidAmount, currency)} • باقي ${formatCurrency(effectiveInvoice.remainingAmount, currency)}` 
                      : 'متبقية بالكامل دين على الحساب'}
                  </span>
                </div>

              </div>

              {/* Table of Sold Items (Matching Screenshot) */}
              <div className="border border-slate-300 rounded-md overflow-hidden">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-300 text-[11px] font-bold text-black">
                      <th className="py-1.5 px-2 border-l border-slate-200">الصنف</th>
                      <th className="py-1.5 px-2 text-center border-l border-slate-200 w-24">الكمية</th>
                      <th className="py-1.5 px-2 text-center border-l border-slate-200 w-24">سعر الوحدة</th>
                      <th className="py-1.5 px-2 text-left w-28">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono-num text-xs">
                    {effectiveInvoice.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2 font-sans font-bold text-black border-l border-slate-200">
                          {it.productName}
                        </td>
                        <td className="py-1.5 px-2 text-center border-l border-slate-200">
                          {it.quantity} قطعة
                        </td>
                        <td className="py-1.5 px-2 text-center border-l border-slate-200">
                          {formatCurrency(it.unitPrice, currency)}
                        </td>
                        <td className="py-1.5 px-2 text-left font-black text-black">
                          {formatCurrency(it.total, currency)}
                        </td>
                      </tr>
                    ))}

                    {/* Subtotal */}
                    <tr className="bg-slate-50/70 border-t border-slate-300 text-xs">
                      <td colSpan={3} className="py-1 px-2 font-bold text-slate-700 text-right border-l border-slate-200">
                        المجموع الفرعي
                      </td>
                      <td className="py-1 px-2 text-left font-bold text-black font-mono-num">
                        {formatCurrency(effectiveInvoice.subtotal, currency)}
                      </td>
                    </tr>

                    {/* Discount (if applicable) */}
                    {effectiveInvoice.discount > 0 && (
                      <tr className="bg-amber-50/30 text-xs">
                        <td colSpan={3} className="py-1 px-2 font-bold text-amber-900 text-right border-l border-slate-200">
                          الخصم الممنوح
                        </td>
                        <td className="py-1 px-2 text-left font-bold text-amber-900 font-mono-num">
                          -{formatCurrency(effectiveInvoice.discount, currency)}
                        </td>
                      </tr>
                    )}

                    {/* Grand Total */}
                    <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs">
                      <td colSpan={3} className="py-1.5 px-2 font-black text-black text-right border-l border-slate-200">
                        الإجمالي الصافي
                      </td>
                      <td className="py-1.5 px-2 text-left font-black text-black font-mono-num text-sm">
                        {formatCurrency(effectiveInvoice.total, currency)}
                      </td>
                    </tr>

                    {/* If Paid upfront */}
                    {effectiveInvoice.paidAmount > 0 && (
                      <tr className="bg-teal-50/40 text-xs">
                        <td colSpan={3} className="py-1 px-2 font-bold text-teal-800 text-right border-l border-slate-200">
                          المدفوع كاش فوري
                        </td>
                        <td className="py-1 px-2 text-left font-bold text-teal-800 font-mono-num">
                          {formatCurrency(effectiveInvoice.paidAmount, currency)}
                        </td>
                      </tr>
                    )}

                    {/* If Remaining Debt */}
                    {effectiveInvoice.remainingAmount > 0 && (
                      <tr className="bg-rose-50/40 text-xs">
                        <td colSpan={3} className="py-1 px-2 font-black text-rose-700 text-right border-l border-slate-200">
                          الباقي دين على الحساب
                        </td>
                        <td className="py-1 px-2 text-left font-black text-rose-700 font-mono-num">
                          {formatCurrency(effectiveInvoice.remainingAmount, currency)}
                        </td>
                      </tr>
                    )}

                  </tbody>
                </table>
              </div>

              {/* Clean Minimalist Account Summary (4 Items) */}
              <div className="grid grid-cols-4 border border-slate-300 rounded-lg p-2.5 bg-slate-50/60 text-center font-mono-num text-xs divide-x divide-x-reverse divide-slate-200">
                <div className="px-1.5">
                  <span className="text-[11px] text-slate-500 font-sans block mb-1">الحساب السابق</span>
                  <span className="font-bold text-slate-800 text-xs sm:text-sm">
                    {formatCurrency(invoicePrevDebt, currency)}
                  </span>
                </div>

                <div className="px-1.5">
                  <span className="text-[11px] text-slate-500 font-sans block mb-1">إجمالي الفاتورة</span>
                  <span className="font-bold text-blue-700 text-xs sm:text-sm">
                    {formatCurrency(effectiveInvoice.total, currency)}
                  </span>
                </div>

                <div className="px-1.5">
                  <span className="text-[11px] text-slate-500 font-sans block mb-1">المسدد كاش</span>
                  <span className="font-bold text-emerald-700 text-xs sm:text-sm">
                    {formatCurrency(effectiveInvoice.paidAmount, currency)}
                  </span>
                </div>

                <div className="px-1.5">
                  <span className="text-[11px] text-slate-700 font-sans font-bold block mb-1">الحساب الحالي (الباقي)</span>
                  <span className={`text-sm sm:text-base font-black ${invoiceNewTotalDebt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatCurrency(invoiceNewTotalDebt, currency)}
                  </span>
                </div>
              </div>

              {/* Notes (if any) */}
              {effectiveInvoice.notes && (
                <div className="p-2 border border-dashed border-slate-300 rounded-md text-[10px] text-slate-600">
                  <span className="font-bold">ملاحظات الفاتورة: </span>
                  <span>{effectiveInvoice.notes}</span>
                </div>
              )}

              {/* Printable Footer with Signature Line */}
              <div className="pt-4 border-t border-dashed border-slate-300 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <div>التوقيع والختم: .......................................</div>
                  <div className="font-mono-num text-[10px]">
                    تاريخ طباعة المستند: {formatPrintNowDateTime()}
                  </div>
                </div>
                {invoiceOperatorName && (
                  <div className="flex justify-end leading-none">
                    <span className="text-[9px] text-gray-300 select-none">
                      {invoiceOperatorName}
                    </span>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ==================== 2. PAYMENT / VOUCHER VIEW ==================== */}
          {payment && (
            <div className="space-y-4 w-full">
              
              {/* Header: Company Title (Right) + Movement # / Date Box (Left) */}
              <div className="flex items-start justify-between gap-4">
                
                {/* Right: Company Name & System */}
                <div className="flex items-center gap-2.5">
                  {resolvedTenant?.logoUrl && (
                    <img
                      src={resolvedTenant.logoUrl}
                      alt={effectiveBrandName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-tight">
                      {effectiveBrandName}
                    </h1>
                    <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                      النظام المحاسبي الداخلي — حركة مالية
                    </p>
                  </div>
                </div>

                {/* Left: Box with Movement Number & Execution Date */}
                <div className="border border-slate-300 rounded-md text-[11px] font-mono-num divide-y divide-slate-200 min-w-[190px] text-right">
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">رقم الحركة:</span>
                    <span className="font-black text-black">#{payment.receiptNumber || '0742'}</span>
                  </div>
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">تاريخ ووقت التنفيذ:</span>
                    <span className="font-bold text-black text-[10px]">
                      {formatDocumentDateTime(payment.date, payment.createdAt)}
                    </span>
                  </div>
                </div>

              </div>

              {/* Solid Horizontal Divider Line */}
              <div className="border-b-2 border-black my-2"></div>

              {/* Sub-Header: Badge "حركة مالية" */}
              <div>
                <span className="border border-slate-800 px-3 py-0.5 rounded text-[11px] font-bold text-black">
                  حركة مالية
                </span>
              </div>

              {/* Merchant Name Box */}
              <div className="border-b border-slate-200 pb-2">
                <span className="text-[10px] text-slate-500 block mb-0.5">اسم التاجر</span>
                <div className="text-base sm:text-lg font-black text-black">
                  {payment.merchantName}
                </div>
              </div>

              {/* Movement Details Banner (Matching Screenshot) */}
              <div className="border-b border-slate-200 pb-3 space-y-1">
                <span className="text-[11px] text-slate-700 font-bold block">دفعة من التاجر</span>
                <div className="text-xs sm:text-sm font-bold text-black">
                  دفعة بقيمة <span className="font-black font-mono-num">{formatCurrency(payment.amount, currency)}</span> — {payment.paymentMethod} {payment.notes ? `(${payment.notes})` : ''}
                </div>
              </div>

              {/* Account Balance Before and After Box (Exact Match to Screenshot) */}
              <div className="border border-slate-300 rounded-md overflow-hidden text-xs">
                <div className="grid grid-cols-2 divide-x divide-x-reverse divide-slate-300 p-2 font-mono-num text-center">
                  
                  {/* Right Column: Balance Before Movement */}
                  <div className="px-2">
                    <span className="text-[10px] text-slate-500 font-sans block mb-1">الرصيد قبل الحركة</span>
                    <span className="font-bold text-black text-sm">
                      {formatCurrency(paymentPrevDebt, currency)}
                    </span>
                  </div>

                  {/* Left Column: Balance After Movement */}
                  <div className="px-2">
                    <span className="text-[10px] text-slate-500 font-sans block mb-1">الرصيد بعد الحركة</span>
                    <span className="font-black text-black text-sm">
                      {formatCurrency(paymentNewDebt, currency)}
                    </span>
                  </div>

                </div>

                {/* Sub-footer inside box */}
                <div className="bg-slate-50 px-3 py-1.5 border-t border-slate-200 text-center text-[11px] font-bold text-black">
                  <span>وضع الحساب بعد الحركة: </span>
                  {paymentNewDebt > 0 ? (
                    <span className="font-black text-rose-700 font-mono-num">
                      متبقي على التاجر {formatCurrency(paymentNewDebt, currency)}
                    </span>
                  ) : paymentNewDebt < 0 ? (
                    <span className="font-black text-teal-700 font-mono-num">
                      رصيد دائن للتاجر {formatCurrency(Math.abs(paymentNewDebt), currency)}
                    </span>
                  ) : (
                    <span className="font-black text-emerald-700">
                      حساب التاجر مسدد وخالص بالكامل
                    </span>
                  )}
                </div>
              </div>

              {/* Tiny Sub-label & Signatures */}
              <div className="flex items-center justify-between text-[10px] text-slate-500 pt-2">
                <div>دفعة من التاجر</div>
                <div className="font-mono-num">
                  تاريخ طباعة المستند: {formatPrintNowDateTime()}
                </div>
              </div>

              {/* Footer signature line */}
              <div className="pt-6 mt-4 border-t border-dashed border-slate-300 flex justify-between text-[10px] text-slate-500">
                <div>توقيع المستلم: .......................................</div>
                <div>توقيع التاجر / المسدد: .......................................</div>
              </div>

              <div className="flex items-center justify-between text-[9px] font-mono-num">
                <span className="text-slate-400">{payment.receiptNumber || '0742'}</span>
                {paymentOperatorName && (
                  <span className="font-sans text-[9px] text-gray-300 select-none">
                    {paymentOperatorName}
                  </span>
                )}
              </div>

            </div>
          )}



          {/* ==================== 4. EXPENSE VIEW ==================== */}
          {expense && (
            <div className="space-y-4 w-full">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  {resolvedTenant?.logoUrl && (
                    <img
                      src={resolvedTenant.logoUrl}
                      alt={effectiveBrandName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-tight">
                      {effectiveBrandName}
                    </h1>
                    <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                      النظام المحاسبي الداخلي — إذن صرف ومسحوبات
                    </p>
                  </div>
                </div>

                <div className="border border-slate-300 rounded-md text-[11px] font-mono-num divide-y divide-slate-200 min-w-[190px] text-right">
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">رقم الإذن:</span>
                    <span className="font-black text-black">#صرف-{expense.id.slice(-4)}</span>
                  </div>
                  <div className="p-1.5 flex justify-between gap-2">
                    <span className="text-slate-500 font-sans">تاريخ الصرف:</span>
                    <span className="font-bold text-black text-[10px]">
                      {formatDocumentDateTime(expense.date, expense.createdAt)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-b-2 border-black my-2"></div>

              <div className="flex items-center justify-between text-xs">
                <span className="border border-amber-800 bg-amber-50 text-amber-900 px-3 py-0.5 rounded text-[11px] font-bold">
                  إذن صرف نقدية / مسحوبات
                </span>
                <span className="text-[10px] text-slate-500">
                  تصنيف: {expense.category}
                </span>
              </div>

              <div className="border border-slate-300 rounded-md p-4 bg-amber-50/20 text-center">
                <span className="text-xs text-slate-500 block mb-1">المبلغ المنصرف / المسحوب</span>
                <div className="text-2xl sm:text-3xl font-black text-amber-700 font-mono-num">
                  {formatCurrency(expense.amount, currency)}
                </div>
                <span className="text-xs font-bold text-slate-700 mt-2 block">
                  البيان: {expense.title} ({expense.category})
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  طريقة السحب: {expense.paymentMethod}
                </span>
              </div>

              {expense.notes && (
                <div className="p-2 border border-dashed border-slate-300 rounded-md text-[10px] text-slate-600">
                  <span className="font-bold">ملاحظات الصرف: </span>
                  <span>{expense.notes}</span>
                </div>
              )}

              <div className="pt-4 border-t border-dashed border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
                <div>توقيع المستلم: .......................................</div>
                <div>توقيع أمين الصندوق: .......................................</div>
              </div>

              <div className="flex items-center justify-between text-[9px] text-slate-400 font-mono-num">
                <span>#صرف-{expense.id.slice(-4)}</span>
                <span>تاريخ طباعة المستند: {formatPrintNowDateTime()}</span>
              </div>
              {expenseOperatorName && (
                <div className="flex justify-end leading-none -mt-2">
                  <span className="text-[9px] text-gray-300 select-none">
                    {expenseOperatorName}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ==================== 5. MERCHANT ACCOUNT STATEMENT VIEW ==================== */}
          {merchantStatement && (
            <div className="space-y-3.5 w-full">
              {/* Header: Simplified and Clean */}
              <div className="flex items-start justify-between gap-4 pb-2 border-b-2 border-black">
                <div className="flex items-center gap-2.5">
                  {resolvedTenant?.logoUrl && (
                    <img
                      src={resolvedTenant.logoUrl}
                      alt={effectiveBrandName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-tight">
                      {effectiveBrandName}
                    </h1>
                    <p className="text-[11px] text-slate-600 font-bold mt-0.5">
                      كشف حساب تاجر — دفتر الأستاذ العام
                    </p>
                  </div>
                </div>

                <div className="text-left font-mono-num text-[11px]">
                  <div className="font-bold text-black text-[10px]">
                    تاريخ التقرير: {formatDocumentDateTime(merchantStatement.generatedAt || new Date().toISOString(), merchantStatement.generatedAt)}
                  </div>
                  <div className="text-[10px] text-slate-500 font-sans mt-0.5">
                    كود: #كشف-{merchantStatement.merchant.id.slice(0, 6)}
                  </div>
                </div>
              </div>

              {/* Merchant Info Card */}
              <div className="bg-slate-50 border border-slate-300 rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 font-bold">التاجر:</span>
                  <span className="text-sm font-black text-black">{merchantStatement.merchant.name}</span>
                </div>
                <div className="flex items-center gap-2 font-mono-num">
                  <span className="text-[11px] text-slate-500 font-sans font-bold">الهاتف:</span>
                  <span className="font-bold text-black">{merchantStatement.merchant.phone || 'بدون هاتف'}</span>
                </div>
                {merchantStatement.merchant.address && (
                  <div className="flex items-center gap-1.5 text-slate-600 text-[11px] w-full sm:w-auto">
                    <span className="text-slate-400 font-bold">العنوان:</span>
                    <span>{merchantStatement.merchant.address}</span>
                  </div>
                )}
              </div>

              {/* Financial Balances Summary Bar: (إجمالي المسحوبات - إجمالي المسدد = صافي المديونية الحالية) */}
              <div className="grid grid-cols-3 border border-slate-300 rounded-md overflow-hidden text-center text-xs divide-x divide-x-reverse divide-slate-300">
                <div className="p-2 bg-slate-50">
                  <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">إجمالي المسحوبات</span>
                  <span className="font-black font-mono-num text-rose-700 text-sm">
                    {formatCurrency(merchantStatement.balances.totalInvoicedAllTime, currency)}
                  </span>
                  <span className="text-[9px] text-slate-500 block mt-0.5 font-mono-num">
                    ({merchantStatement.invoices.length} فاتورة)
                  </span>
                </div>
                <div className="p-2 bg-slate-50">
                  <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">إجمالي المسدد</span>
                  <span className="font-black font-mono-num text-emerald-700 text-sm">
                    {formatCurrency(merchantStatement.balances.totalPaidAllTime, currency)}
                  </span>
                  <span className="text-[9px] text-slate-500 block mt-0.5 font-mono-num">
                    ({merchantStatement.payments.length} سند قبض)
                  </span>
                </div>
                <div className="p-2 bg-slate-100">
                  <span className="text-[10px] text-slate-700 block mb-0.5 font-bold">صافي المديونية الحالية</span>
                  <span className={`font-black font-mono-num text-sm ${merchantStatement.balances.currentDebt > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {formatCurrency(merchantStatement.balances.currentDebt, currency)}
                  </span>
                  <span className="text-[9px] text-slate-500 block mt-0.5 font-bold">
                    {merchantStatement.balances.currentDebt > 0 ? 'مطلوب سداده' : 'خالص تماماً'}
                  </span>
                </div>
              </div>

              {/* UNIFIED ACCOUNTING LEDGER TABLE */}
              <div className="w-full overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-[10px] sm:text-[11px] font-bold text-black">
                      <th className="py-1.5 px-2 border border-slate-300 text-center w-20 sm:w-24 whitespace-nowrap">التاريخ</th>
                      <th className="py-1.5 px-2 border border-slate-300">البيان</th>
                      <th className="py-1.5 px-2 border border-slate-300 text-center w-20 sm:w-24 text-rose-700 whitespace-nowrap">مدين / سحب</th>
                      <th className="py-1.5 px-2 border border-slate-300 text-center w-20 sm:w-24 text-emerald-700 whitespace-nowrap">دائن / سداد</th>
                      <th className="py-1.5 px-2 border border-slate-300 text-center w-24 sm:w-28 text-black font-black whitespace-nowrap">الرصيد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono-num text-[10px] sm:text-[11px]">
                    {allTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400 font-sans text-xs">
                          لا توجد حركات مسجلة لهذا التاجر
                        </td>
                      </tr>
                    ) : (
                      allTransactions.map((tx, idx) => (
                        <tr key={tx.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                          <td className="py-1.5 px-2 border border-slate-300 text-slate-700 text-center whitespace-nowrap text-[10px]">
                            {tx.date}
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300 font-sans text-[10px] sm:text-[11px] text-slate-800 leading-tight">
                            <span className="font-bold text-black">{tx.title}</span>
                            {tx.details && tx.details !== tx.title && (
                              <span className="text-slate-500 block text-[9px] sm:text-[10px] mt-0.5">
                                {tx.details}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300 text-center font-bold text-rose-700 whitespace-nowrap">
                            {tx.debit > 0 ? formatCurrency(tx.debit, currency) : '—'}
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300 text-center font-bold text-emerald-700 whitespace-nowrap">
                            {tx.credit > 0 ? formatCurrency(tx.credit, currency) : '—'}
                          </td>
                          <td className="py-1.5 px-2 border border-slate-300 text-center font-black text-black whitespace-nowrap bg-slate-50/80">
                            {formatCurrency(tx.runningBalance, currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {allTransactions.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-400 font-mono-num text-[10px] sm:text-[11px] font-black text-black">
                        <td colSpan={2} className="py-2 px-2 border border-slate-300 font-sans text-right">
                          الإجمالي النهائي:
                        </td>
                        <td className="py-2 px-2 border border-slate-300 text-center text-rose-700 whitespace-nowrap">
                          {formatCurrency(merchantStatement.balances.totalInvoicedAllTime, currency)}
                        </td>
                        <td className="py-2 px-2 border border-slate-300 text-center text-emerald-700 whitespace-nowrap">
                          {formatCurrency(merchantStatement.balances.totalPaidAllTime, currency)}
                        </td>
                        <td className="py-2 px-2 border border-slate-300 text-center text-black whitespace-nowrap bg-slate-200/60 font-black">
                          {formatCurrency(merchantStatement.balances.currentDebt, currency)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Status Banner */}
              <div className="bg-slate-100 p-2.5 rounded-md border border-slate-300 text-center text-xs font-bold">
                <span>الموقف المالي النهائي للحساب: </span>
                {merchantStatement.balances.currentDebt > 0 ? (
                  <span className="text-rose-700 font-black font-mono-num">
                    صافي مديونية قائمة على التاجر بمبلغ {formatCurrency(merchantStatement.balances.currentDebt, currency)}
                  </span>
                ) : (
                  <span className="text-emerald-700 font-black">
                    حساب التاجر مسدد وخالص بالكامل ولا توجد عليه أي مديونيات
                  </span>
                )}
              </div>

              {/* Signatures */}
              <div className="pt-4 mt-2 border-t border-dashed border-slate-300 flex justify-between text-[10px] text-slate-500">
                <div>توقيع التاجر / العميل: .......................................</div>
                <div>توقيع الحسابات / المعتمد: .......................................</div>
              </div>

              <div className="flex items-center justify-between text-[9px] text-slate-400 font-mono-num">
                <span>#كشف-{merchantStatement.merchant.id.slice(0, 6)}</span>
                <span>تاريخ طباعة المستند: {formatPrintNowDateTime()}</span>
              </div>
              {statementOperatorName && (
                <div className="flex justify-end leading-none -mt-2">
                  <span className="text-[9px] text-gray-300 select-none">
                    {statementOperatorName}
                  </span>
                </div>
              )}
            </div>
          )}

          </div>
        </div>

        {/* Modal Bottom Close Button (Hidden when printing) - Lifted above mobile navigation bar */}
        <div className="pt-2.5 pb-6 sm:pb-0 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center print:hidden shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {merchantStatement
              ? `كشف حساب: ${merchantStatement.merchant.name}`
              : invoice 
              ? `فاتورة #${invoice.invoiceNumber}` 
              : payment 
              ? `حركة #${payment.receiptNumber || '0742'}`
              : order 
              ? `طلب شغل #${order.orderNumber}`
              : `إذن صرف #${expense?.id.slice(-4)}`}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors active:scale-95"
          >
            إغلاق
          </button>
        </div>

      </div>

      {/* ========================================================= */}
      {/* USER REQUESTED: WHATSAPP SCREENSHOT & RECIPIENT PERSON MODAL */}
      {/* ========================================================= */}
      {isShareModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-4 sm:p-5 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col justify-between overflow-hidden">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    مشاركة سكرين الفاتورة عبر الواتساب
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    تم التقاط صورة طبق الأصل للفاتورة وجاهزة للإرسال
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsShareModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto py-3 space-y-3.5 text-xs">
              
              {/* Recipient Person Selection */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-xs">
                    <User className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>تحديد الشخص / التاجر المستلم:</span>
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {merchants.length} تاجر مسجل
                  </span>
                </div>

                {/* Merchant Selector */}
                <select
                  value={selectedMerchantId}
                  onChange={(e) => handleRecipientChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                >
                  {merchants.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.phone ? `(${m.phone})` : '— بدون هاتف مسجل'}
                    </option>
                  ))}
                </select>

                {/* WhatsApp Phone Number Input */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                    <span>رقم واتساب المستلم (مصر):</span>
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      dir="ltr"
                      value={customPhone}
                      onChange={(e) => setCustomPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono-num text-right focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                    يمكنك إبقاء الرقم فارغاً لاختيار أي محادثة أو جروب يدوياً داخل الواتساب.
                  </p>
                </div>
              </div>

              {/* Live Thumbnail Preview of the Screenshot */}
              {capturedImageDataUrl && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                    معاينة السكرين المُلتقط للفاتورة:
                  </span>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-100/80 dark:bg-slate-950 p-2 max-h-60 overflow-y-auto flex justify-center">
                    <img 
                      src={capturedImageDataUrl} 
                      alt="معاينة سكرين الفاتورة" 
                      className="w-full max-w-sm rounded-lg shadow-xs object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Note: Screenshot Only */}
              <div className="p-2.5 bg-emerald-50/70 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-[11px]">
                <Sparkles className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>يتم إرسال سكرين شوت الفاتورة مباشرة كصورة نقية وعالية الجودة بدون أي نصوص ورسائل.</span>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                {/* 1. Direct Share via Web Share (Image only) */}
                <button
                  onClick={handleNativeShareImage}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98"
                >
                  <Send className="w-4 h-4" />
                  <span>مشاركة سكرين الفاتورة عبر الواتساب (صورة فقط) 📱</span>
                </button>

                {/* 2. Direct Chat with copy & download */}
                <button
                  onClick={handleFallbackWhatsAppChat}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 border border-emerald-200 dark:border-emerald-800 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>فتح محادثة واتساب التاجر ولصق الصورة 💬</span>
                </button>

                {/* 3. Download Image button */}
                <button
                  onClick={handleDownloadImage}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>حفظ صورة الفاتورة في المعرض / الأستوديو 📥</span>
                </button>
              </div>

            </div>

            {/* Bottom Close - Lifted above mobile navigation bar */}
            <div className="pt-2 pb-6 sm:pb-0 border-t border-slate-100 dark:border-slate-800 flex justify-end shrink-0">
              <button
                onClick={() => setIsShareModalOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs active:scale-95 transition-all"
              >
                إغلاق
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};

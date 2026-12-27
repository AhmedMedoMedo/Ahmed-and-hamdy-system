import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Header } from './components/Header';
import { TopNav, getVisibleNavTabIds } from './components/TopNav';
import { LoginView } from './components/LoginView';
import { TenantsManager } from './components/TenantsManager';
import { DashboardView } from './components/DashboardView';
import { MerchantsView } from './components/MerchantsView';
import { ProductsView } from './components/ProductsView';
import { InvoicesView } from './components/InvoicesView';
import { PaymentsView } from './components/PaymentsView';
import { WorkOrdersView } from './components/WorkOrdersView';
import { PersonalLedgerView } from './components/PersonalLedgerView';
import { MonthlyArchiveView } from './components/MonthlyArchiveView';
import { MerchantDebtsView } from './components/MerchantDebtsView';
import { RecycleBinView } from './components/RecycleBinView';
import { ActivityLogView } from './components/ActivityLogView';
import { PrintModal } from './components/PrintModal';
import { SettingsModal } from './components/SettingsModal';
import { SecurityLockModal } from './components/SecurityLockModal';
import type { Invoice, Payment, Product, WorkOrder, Expense, MerchantStatementPrintData, PrintBalanceContext } from './types';
import { CheckCircle2 } from 'lucide-react';

const MainLayout: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    currency, 
    toastMessage, 
    isLocked, 
    unlockSystem, 
    systemPin, 
    storeName,
    showToast
  } = useApp();
  const { role, tenantData } = useAuth();

  // Easter Egg: Secret 5-tap reveal for Owner tabs (Activity Log)
  const [, setHeaderTapCount] = useState(0);
  const [showSecretTabs, setShowSecretTabs] = useState(false);

  const handleHeaderTitleClick = () => {
    setHeaderTapCount(prev => {
      const next = prev + 1;
      if (next >= 5) {
        setShowSecretTabs(true);
        showToast('تم فتح تبويبات المالك السرية 🔓');
        return 0;
      }
      return next;
    });
  };

  // Modals & Navigation triggers
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [printableInvoice, setPrintableInvoice] = useState<Invoice | null>(null);
  const [printablePayment, setPrintablePayment] = useState<Payment | null>(null);
  const [printableOrder, setPrintableOrder] = useState<WorkOrder | null>(null);
  const [printableExpense, setPrintableExpense] = useState<Expense | null>(null);
  const [printableMerchantStatement, setPrintableMerchantStatement] = useState<MerchantStatementPrintData | null>(null);
  const [printableBalanceContext, setPrintableBalanceContext] = useState<PrintBalanceContext | null>(null);

  // Cross-view deep links
  const [selectedMerchantForView, setSelectedMerchantForView] = useState<string | null>(null);
  const [autoOpenInvoice, setAutoOpenInvoice] = useState(false);
  const [editingInvoiceForView, setEditingInvoiceForView] = useState<Invoice | null>(null);
  const [invoiceMerchantId, setInvoiceMerchantId] = useState<string | null>(null);
  const [invoicePreselectedProduct, setInvoicePreselectedProduct] = useState<Product | null>(null);

  const [autoOpenPayment, setAutoOpenPayment] = useState(false);
  const [editingPaymentForView, setEditingPaymentForView] = useState<Payment | null>(null);
  const [paymentMerchantId, setPaymentMerchantId] = useState<string | null>(null);

  // Quick action from dashboard or merchants
  const handleOpenNewInvoice = (merchantId?: string, product?: Product) => {
    setInvoiceMerchantId(merchantId || null);
    setInvoicePreselectedProduct(product || null);
    setEditingInvoiceForView(null);
    setAutoOpenInvoice(true);
    setActiveTab('invoices');
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setEditingInvoiceForView(invoice);
    setActiveTab('invoices');
  };

  const handleOpenNewPayment = (merchantId?: string) => {
    setPaymentMerchantId(merchantId || null);
    setEditingPaymentForView(null);
    setAutoOpenPayment(true);
    setActiveTab('payments');
  };

  const handleEditPayment = (payment: Payment) => {
    setEditingPaymentForView(payment);
    setActiveTab('payments');
  };

  const handleSelectMerchant = (merchantId: string) => {
    setSelectedMerchantForView(merchantId);
    setActiveTab('merchants');
  };

  // Horizontal Swipe Navigation between visible tabs (RTL loop)
  const mainContentRef = useRef<HTMLElement>(null);
  const slideWrapperRef = useRef<HTMLDivElement>(null);
  const snapBackTimerRef = useRef<number | null>(null);
  const touchSwipeRef = useRef<{
    x: number;
    y: number;
    valid: boolean;
    lockedAxis: 'none' | 'horizontal' | 'vertical';
  }>({
    x: 0,
    y: 0,
    valid: false,
    lockedAxis: 'none',
  });

  const visibleTabIds = useMemo(
    () =>
      getVisibleNavTabIds(
        role,
        tenantData?.permissions as Record<string, boolean | undefined> | undefined,
        showSecretTabs
      ),
    [role, tenantData, showSecretTabs]
  );

  // Directional Slide Transition refs (computed synchronously to avoid any wrong-direction frame flicker)
  const prevTabRef = useRef<string>(activeTab);
  const pendingSwipeDirRef = useRef<'next' | 'prev' | null>(null);
  const lastSlideDirRef = useRef<'next' | 'prev' | null>(null);

  let slideDirection: 'next' | 'prev' | null = lastSlideDirRef.current;
  if (prevTabRef.current !== activeTab) {
    if (pendingSwipeDirRef.current) {
      slideDirection = pendingSwipeDirRef.current;
    } else {
      const prevIdx = visibleTabIds.indexOf(prevTabRef.current);
      const nextIdx = visibleTabIds.indexOf(activeTab);
      slideDirection = prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx ? 'prev' : 'next';
    }
  }

  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      lastSlideDirRef.current = slideDirection;
      pendingSwipeDirRef.current = null;
      prevTabRef.current = activeTab;
    }
  }, [activeTab, slideDirection]);

  const hasAppLevelModal = Boolean(
    isLocked ||
      isSettingsOpen ||
      printableInvoice ||
      printablePayment ||
      printableOrder ||
      printableExpense ||
      printableMerchantStatement
  );

  useEffect(() => {
    const mainEl = mainContentRef.current;
    if (!mainEl) return;

    const isEditableElement = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return el instanceof HTMLElement && el.isContentEditable;
    };

    const hasOpenOverlay = (): boolean => {
      if (hasAppLevelModal) return true;
      return Boolean(document.querySelector('[role="dialog"], [aria-modal="true"], .fixed.inset-0'));
    };

    const isInsideInteractiveOrHorizontalScroller = (target: EventTarget | null): boolean => {
      let node = target instanceof HTMLElement ? target : null;
      while (node && node !== mainEl) {
        if (
          isEditableElement(node) ||
          node.tagName === 'NAV' ||
          node.getAttribute('role') === 'dialog' ||
          node.getAttribute('role') === 'listbox' ||
          node.getAttribute('aria-modal') === 'true' ||
          node.dataset.swipeIgnore === 'true'
        ) {
          return true;
        }
        const style = window.getComputedStyle(node);
        const overflowX = style.overflowX;
        if (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          node.scrollWidth > node.clientWidth + 2
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const clearSnapBackTimer = () => {
      if (snapBackTimerRef.current !== null) {
        window.clearTimeout(snapBackTimerRef.current);
        snapBackTimerRef.current = null;
      }
    };

    const resetWrapperTransformImmediate = () => {
      clearSnapBackTimer();
      const el = slideWrapperRef.current;
      if (!el) return;
      el.style.transition = '';
      el.style.transform = '';
      el.style.willChange = '';
    };

    const snapBackWrapper = () => {
      clearSnapBackTimer();
      const el = slideWrapperRef.current;
      if (!el || !el.style.transform) return;
      el.style.transition = 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
      snapBackTimerRef.current = window.setTimeout(() => {
        if (slideWrapperRef.current) {
          slideWrapperRef.current.style.transition = '';
          slideWrapperRef.current.style.transform = '';
          slideWrapperRef.current.style.willChange = '';
        }
        snapBackTimerRef.current = null;
      }, 190);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        touchSwipeRef.current.valid = false;
        touchSwipeRef.current.lockedAxis = 'none';
        return;
      }
      if (hasOpenOverlay() || isEditableElement(document.activeElement)) {
        touchSwipeRef.current.valid = false;
        touchSwipeRef.current.lockedAxis = 'none';
        return;
      }
      if (isInsideInteractiveOrHorizontalScroller(e.target)) {
        touchSwipeRef.current.valid = false;
        touchSwipeRef.current.lockedAxis = 'none';
        return;
      }

      clearSnapBackTimer();
      const touch = e.touches[0];
      touchSwipeRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        valid: true,
        lockedAxis: 'none',
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const start = touchSwipeRef.current;
      if (!start.valid) return;
      if (e.touches.length !== 1) {
        start.valid = false;
        start.lockedAxis = 'none';
        snapBackWrapper();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;

      if (start.lockedAxis === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.25) {
          start.lockedAxis = 'horizontal';
        } else {
          start.lockedAxis = 'vertical';
          return;
        }
      }

      if (start.lockedAxis !== 'horizontal') return;
      const el = slideWrapperRef.current;
      if (!el) return;

      // Apply smooth finger tracking with gentle resistance (stronger at first/last tab edges)
      const currentIndex = visibleTabIds.indexOf(activeTab);
      const isEdgePull =
        (currentIndex === 0 && dx < 0) ||
        (currentIndex === visibleTabIds.length - 1 && dx > 0);
      const absDx = Math.abs(dx);
      const sign = dx >= 0 ? 1 : -1;
      const damped =
        absDx <= 72 ? absDx * (isEdgePull ? 0.35 : 0.72) : (isEdgePull ? 72 * 0.35 : 72 * 0.72) + (absDx - 72) * (isEdgePull ? 0.16 : 0.32);

      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = `translate3d(${sign * damped}px, 0, 0)`;
    };

    const handleTouchCancel = () => {
      touchSwipeRef.current.valid = false;
      touchSwipeRef.current.lockedAxis = 'none';
      snapBackWrapper();
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const start = touchSwipeRef.current;
      if (!start.valid) return;
      touchSwipeRef.current.valid = false;
      const wasHorizontal = start.lockedAxis === 'horizontal';
      start.lockedAxis = 'none';

      if (hasOpenOverlay() || isEditableElement(document.activeElement) || e.changedTouches.length === 0) {
        if (wasHorizontal) snapBackWrapper();
        return;
      }

      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;

      if (Math.abs(deltaX) < 80 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.6) {
        if (wasHorizontal) snapBackWrapper();
        return;
      }

      const currentIndex = visibleTabIds.indexOf(activeTab);
      if (currentIndex === -1 || visibleTabIds.length < 2) {
        if (wasHorizontal) snapBackWrapper();
        return;
      }

      resetWrapperTransformImmediate();

      // Swipe Right (deltaX > 0) => next tab; Swipe Left (deltaX < 0) => previous tab
      const isNext = deltaX > 0;
      const nextIndex = isNext
        ? (currentIndex + 1) % visibleTabIds.length
        : (currentIndex - 1 + visibleTabIds.length) % visibleTabIds.length;

      pendingSwipeDirRef.current = isNext ? 'next' : 'prev';
      setActiveTab(visibleTabIds[nextIndex]);
      if (window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };

    mainEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    mainEl.addEventListener('touchmove', handleTouchMove, { passive: true });
    mainEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    mainEl.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      clearSnapBackTimer();
      mainEl.removeEventListener('touchstart', handleTouchStart);
      mainEl.removeEventListener('touchmove', handleTouchMove);
      mainEl.removeEventListener('touchend', handleTouchEnd);
      mainEl.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [activeTab, visibleTabIds, hasAppLevelModal, setActiveTab]);

  return (
    <div className="min-h-screen bg-slate-200/60 dark:bg-slate-950 font-sans transition-colors duration-200" dir="rtl">
      
      {/* Mobile-Only Application Frame */}
      <div className="max-w-md mx-auto min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col relative shadow-2xl border-x border-slate-200 dark:border-slate-800">
        
        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="fixed top-14 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="bg-slate-900/95 dark:bg-slate-800/95 text-white px-4 py-2 rounded-2xl text-xs font-bold shadow-xl border border-slate-800 dark:border-slate-700 flex items-center gap-2 max-w-sm pointer-events-auto backdrop-blur-xs font-mono-num">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{toastMessage}</span>
            </div>
          </div>
        )}

        {/* Top Header & Navigation Bar (Seamlessly attached to Archive Date) */}
        <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-2xs">
          <Header 
            onOpenSettings={() => setIsSettingsOpen(true)} 
            onTitleClick={handleHeaderTitleClick}
          />
          <TopNav showSecretTabs={showSecretTabs} />
        </div>

        {/* Main Content Area */}
        <main ref={mainContentRef} className="flex-1 px-3 pt-3 pb-8 overflow-x-clip">
          <div
            ref={slideWrapperRef}
            key={activeTab}
            className={
              slideDirection === 'next'
                ? 'tab-slide-next'
                : slideDirection === 'prev'
                ? 'tab-slide-prev'
                : undefined
            }
          >
          {activeTab === 'dashboard' && (
            <DashboardView
              onOpenNewInvoice={() => handleOpenNewInvoice()}
              onOpenNewPayment={() => handleOpenNewPayment()}
              onOpenNewMerchant={() => {
                setSelectedMerchantForView(null);
                setActiveTab('merchants');
              }}
              onOpenNewProduct={() => setActiveTab('products')}
              onOpenNewOrder={() => setActiveTab('orders')}
              onSelectMerchant={handleSelectMerchant}
              onEditInvoice={handleEditInvoice}
              onEditPayment={handleEditPayment}
              onPrintInvoice={(inv, balanceCtx) => {
                setPrintableBalanceContext(balanceCtx || null);
                setPrintableInvoice(inv);
              }}
              onPrintPayment={(pay, balanceCtx) => {
                setPrintableBalanceContext(balanceCtx || null);
                setPrintablePayment(pay);
              }}
              onPrintOrder={(ord) => {
                setPrintableBalanceContext(null);
                setPrintableOrder(ord);
              }}
              onPrintExpense={(exp) => {
                setPrintableBalanceContext(null);
                setPrintableExpense(exp);
              }}
            />
          )}

          {activeTab === 'tenants' && role === 'admin' && (
            <TenantsManager />
          )}

          {activeTab === 'orders' && (
            <WorkOrdersView 
              onSelectMerchant={handleSelectMerchant}
              onPrintInvoice={(inv) => {
                setPrintableBalanceContext(null);
                setPrintableInvoice(inv);
              }}
              onPrintOrder={(ord) => {
                setPrintableBalanceContext(null);
                setPrintableOrder(ord);
              }}
            />
          )}

          {activeTab === 'debts' && (
            <MerchantDebtsView
              onSelectMerchant={handleSelectMerchant}
              onOpenNewPayment={(merchantId) => handleOpenNewPayment(merchantId)}
              onOpenNewInvoice={(merchantId) => handleOpenNewInvoice(merchantId)}
            />
          )}

          {activeTab === 'personal' && (
            <PersonalLedgerView />
          )}

          {activeTab === 'merchants' && (
            <MerchantsView
              initialSelectedMerchantId={selectedMerchantForView}
              onClearSelectedMerchant={() => setSelectedMerchantForView(null)}
              onOpenNewInvoiceWithMerchant={(mId) => handleOpenNewInvoice(mId)}
              onOpenNewPaymentWithMerchant={(mId) => handleOpenNewPayment(mId)}
              onEditInvoice={handleEditInvoice}
              onEditPayment={handleEditPayment}
              onPrintInvoice={(inv, balanceCtx) => {
                setPrintableBalanceContext(balanceCtx || null);
                setPrintableInvoice(inv);
              }}
              onPrintPayment={(pay, balanceCtx) => {
                setPrintableBalanceContext(balanceCtx || null);
                setPrintablePayment(pay);
              }}
              onPrintMerchantStatement={(stmt) => {
                setPrintableBalanceContext(null);
                setPrintableMerchantStatement(stmt);
              }}
            />
          )}

          {activeTab === 'invoices' && (
            <InvoicesView
              initialOpenCreate={autoOpenInvoice}
              initialEditingInvoice={editingInvoiceForView}
              initialMerchantId={invoiceMerchantId}
              initialProduct={invoicePreselectedProduct}
              onClearInitialCreate={() => {
                setAutoOpenInvoice(false);
                setEditingInvoiceForView(null);
                setInvoiceMerchantId(null);
                setInvoicePreselectedProduct(null);
              }}
              onPrintInvoice={(inv) => {
                setPrintableBalanceContext(null);
                setPrintableInvoice(inv);
              }}
              onSelectMerchant={handleSelectMerchant}
            />
          )}

          {activeTab === 'payments' && (
            <PaymentsView
              initialOpenCreate={autoOpenPayment}
              initialEditingPayment={editingPaymentForView}
              initialMerchantId={paymentMerchantId}
              onClearInitialCreate={() => {
                setAutoOpenPayment(false);
                setEditingPaymentForView(null);
                setPaymentMerchantId(null);
              }}
              onPrintPayment={(pay) => {
                setPrintableBalanceContext(null);
                setPrintablePayment(pay);
              }}
              onSelectMerchant={handleSelectMerchant}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              onSellProduct={(product) => handleOpenNewInvoice(undefined, product)}
            />
          )}

          {activeTab === 'archive' && (
            <MonthlyArchiveView />
          )}

          {activeTab === 'logs' && (
            <ActivityLogView />
          )}

          {activeTab === 'recycle_bin' && (
            <RecycleBinView />
          )}
          </div>
        </main>

        {/* Settings Modal */}
        {isSettingsOpen && (
          <SettingsModal
            setActiveTab={setActiveTab}
            onClose={() => setIsSettingsOpen(false)}
          />
        )}

        {/* Printable Invoice / Payment / Order / Expense / Merchant Statement Modal */}
        {(printableInvoice || printablePayment || printableOrder || printableExpense || printableMerchantStatement) && (
          <PrintModal
            invoice={printableInvoice}
            payment={printablePayment}
            order={printableOrder}
            expense={printableExpense}
            merchantStatement={printableMerchantStatement}
            balanceBefore={printableBalanceContext?.balanceBefore}
            balanceAfter={printableBalanceContext?.balanceAfter}
            currency={currency}
            onClose={() => {
              setPrintableInvoice(null);
              setPrintablePayment(null);
              setPrintableOrder(null);
              setPrintableExpense(null);
              setPrintableMerchantStatement(null);
              setPrintableBalanceContext(null);
            }}
          />
        )}

        {/* Security Lock Modal (PIN Prompt) */}
        <SecurityLockModal
          isOpen={isLocked}
          correctPin={systemPin}
          onUnlock={unlockSystem}
          storeName={storeName}
        />

      </div>
    </div>
  );
};

const AppGate: React.FC = () => {
  const { isAuthenticated, role, tenantData } = useAuth();

  useEffect(() => {
    const appName =
      role === 'tenant' && tenantData?.name
        ? tenantData.name
        : 'Ahmed And Hamdy';

    const rawIcon =
      role === 'tenant' && tenantData?.logoUrl
        ? tenantData.logoUrl
        : 'pwa-192x192.png';

    const rawIcon512 =
      role === 'tenant' && tenantData?.logoUrl
        ? tenantData.logoUrl
        : 'pwa-512x512.png';

    const baseHref =
      typeof window !== 'undefined'
        ? new URL('.', document.baseURI || window.location.href).href
        : '.';

    const resolveAssetUrl = (path: string) => {
      if (path.startsWith('http') || path.startsWith('data:')) return path;
      const cleanPath = path.replace(/^\/+/, '');
      return typeof window !== 'undefined'
        ? new URL(cleanPath, baseHref).href
        : `./${cleanPath}`;
    };

    const appIcon = resolveAssetUrl(rawIcon);
    const appIcon512 = resolveAssetUrl(rawIcon512);
    const defaultAppIcon = resolveAssetUrl('app-icon.png');

    document.title = appName;

    const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitleMeta) {
      appleTitleMeta.setAttribute('content', appName);
    }

    const appleTouchIcon = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
    if (appleTouchIcon) {
      appleTouchIcon.href = role === 'tenant' && tenantData?.logoUrl ? appIcon : defaultAppIcon;
    }

    const faviconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (faviconLink) {
      faviconLink.href = role === 'tenant' && tenantData?.logoUrl ? appIcon : defaultAppIcon;
    }

    const dynamicManifest = {
      name: appName,
      short_name: appName,
      start_url: baseHref,
      scope: baseHref,
      display: 'standalone',
      background_color: '#0f172a',
      theme_color: '#0f172a',
      icons: [
        {
          src: appIcon,
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: appIcon512,
          sizes: '512x512',
          type: 'image/png',
        },
      ],
    };

    const blob = new Blob([JSON.stringify(dynamicManifest)], { type: 'application/json' });
    const manifestUrl = URL.createObjectURL(blob);

    const manifestLink = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    if (manifestLink) {
      manifestLink.setAttribute('href', manifestUrl);
    }

    return () => {
      URL.revokeObjectURL(manifestUrl);
    };
  }, [isAuthenticated, role, tenantData]);

  if (!isAuthenticated) {
    return <LoginView />;
  }

  const providerKey = role === 'tenant' ? (tenantData?.pin || tenantData?.id || 'tenant') : 'admin';

  return (
    <AppProvider key={providerKey}>
      <MainLayout />
    </AppProvider>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  );
}

import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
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
import { generatePWAIconSet } from './utils/iconProcessor';
import {
  applyDynamicManifest,
  buildTenantSlug,
  ensureDefaultDarkModeForTenant,
  isStaticHasaballahVariant,
} from './utils/pwaManager';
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

  // Direct portal modals triggered from other tabs (no unintended activeTab switch)
  const [quickPaymentOpen, setQuickPaymentOpen] = useState(false);
  const [quickInvoiceOpen, setQuickInvoiceOpen] = useState(false);

  // Quick action from dashboard, debts, products, or merchants
  const handleOpenNewInvoice = (merchantId?: string, product?: Product) => {
    setInvoiceMerchantId(merchantId || null);
    setInvoicePreselectedProduct(product || null);
    setEditingInvoiceForView(null);
    if (activeTab === 'invoices') {
      setAutoOpenInvoice(true);
    } else {
      setQuickInvoiceOpen(true);
    }
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setEditingInvoiceForView(invoice);
    if (activeTab !== 'invoices') {
      setQuickInvoiceOpen(true);
    }
  };

  const handleOpenNewPayment = (merchantId?: string) => {
    setPaymentMerchantId(merchantId || null);
    setEditingPaymentForView(null);
    if (activeTab === 'payments') {
      setAutoOpenPayment(true);
    } else {
      setQuickPaymentOpen(true);
    }
  };

  const handleEditPayment = (payment: Payment) => {
    setEditingPaymentForView(payment);
    if (activeTab !== 'payments') {
      setQuickPaymentOpen(true);
    }
  };

  const handleSelectMerchant = (merchantId: string) => {
    setSelectedMerchantForView(merchantId);
    setActiveTab('merchants');
  };

  // Horizontal Swipe Navigation Track (zero re-renders during drag via rAF + direct ref)
  const mainContentRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activePaneRef = useRef<HTMLDivElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingDragDxRef = useRef<number>(0);
  const settleTimerRef = useRef<number | null>(null);
  const transitionEndCleanupRef = useRef<(() => void) | null>(null);
  const pendingCommitTabRef = useRef<string | null>(null);
  const isCommittingRef = useRef<boolean>(false);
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

  // Adjacent tabs for instant side-by-side live drag (matching inverted RTL swipe direction)
  const currentTabIndex = visibleTabIds.indexOf(activeTab);
  const nextTabId =
    currentTabIndex !== -1 && visibleTabIds.length >= 2
      ? visibleTabIds[(currentTabIndex + 1) % visibleTabIds.length]
      : null;
  const prevTabId =
    currentTabIndex !== -1 && visibleTabIds.length >= 2
      ? visibleTabIds[(currentTabIndex - 1 + visibleTabIds.length) % visibleTabIds.length]
      : null;

  const canPreloadPane = (tabId: string | null): tabId is string =>
    Boolean(
      tabId &&
        tabId !== activeTab &&
        (tabId === 'dashboard' ||
          tabId === 'orders' ||
          tabId === 'personal' ||
          tabId === 'debts' ||
          tabId === 'merchants' ||
          tabId === 'invoices' ||
          tabId === 'payments' ||
          tabId === 'products' ||
          tabId === 'archive')
    );

  // Directional Slide Transition refs for tap-based tab switches (skipped after live swipe commit)
  const prevTabRef = useRef<string>(activeTab);
  const skipNextEnterAnimRef = useRef<boolean>(false);
  const lastSlideDirRef = useRef<'next' | 'prev' | null>(null);

  let slideDirection: 'next' | 'prev' | null = lastSlideDirRef.current;
  if (prevTabRef.current !== activeTab) {
    if (skipNextEnterAnimRef.current) {
      slideDirection = null;
    } else {
      const prevIdx = visibleTabIds.indexOf(prevTabRef.current);
      const nextIdx = visibleTabIds.indexOf(activeTab);
      slideDirection = prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx ? 'prev' : 'next';
    }
  }

  // Synchronously zero track offset BEFORE browser paint once the new activeTab commits
  useLayoutEffect(() => {
    if (prevTabRef.current === activeTab) return;

    lastSlideDirRef.current = slideDirection;
    const wasSwipeCommit = skipNextEnterAnimRef.current;
    skipNextEnterAnimRef.current = false;
    prevTabRef.current = activeTab;
    pendingCommitTabRef.current = null;
    isCommittingRef.current = false;

    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (transitionEndCleanupRef.current) {
      transitionEndCleanupRef.current();
      transitionEndCleanupRef.current = null;
    }

    const trackEl = trackRef.current;
    if (trackEl) {
      trackEl.style.transition = 'none';
      trackEl.style.transform = '';
      trackEl.classList.remove('is-sliding');
      window.requestAnimationFrame(() => {
        if (trackRef.current && !isCommittingRef.current) {
          trackRef.current.style.transition = '';
        }
      });
    }

    if (wasSwipeCommit && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeTab, slideDirection]);

  // Clear enter animation classes (and release will-change: transform) once slide transition finishes
  useEffect(() => {
    const paneEl = activePaneRef.current;
    if (!paneEl) return;
    if (!paneEl.classList.contains('tab-slide-next') && !paneEl.classList.contains('tab-slide-prev')) {
      return;
    }

    let cleaned = false;
    const clearSlideClasses = () => {
      if (cleaned) return;
      cleaned = true;
      paneEl.classList.remove('tab-slide-next', 'tab-slide-prev');
    };

    const onAnimEnd = (ev: AnimationEvent) => {
      if (ev.target === paneEl) {
        clearSlideClasses();
      }
    };
    paneEl.addEventListener('animationend', onAnimEnd);
    const timer = window.setTimeout(clearSlideClasses, 210);

    return () => {
      paneEl.removeEventListener('animationend', onAnimEnd);
      window.clearTimeout(timer);
    };
  }, [activeTab, slideDirection]);

  const hasAppLevelModal = Boolean(
    isLocked ||
      isSettingsOpen ||
      quickPaymentOpen ||
      quickInvoiceOpen ||
      printableInvoice ||
      printablePayment ||
      printableOrder ||
      printableExpense ||
      printableMerchantStatement
  );

  useEffect(() => {
    const mainEl = mainContentRef.current;
    if (!mainEl) return;

    // Immediately cancel any active swipe and skip attaching touch listeners while an app-level modal is open
    if (hasAppLevelModal) {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (transitionEndCleanupRef.current) {
        transitionEndCleanupRef.current();
        transitionEndCleanupRef.current = null;
      }
      isCommittingRef.current = false;
      pendingCommitTabRef.current = null;
      touchSwipeRef.current.valid = false;
      touchSwipeRef.current.lockedAxis = 'none';
      const trackEl = trackRef.current;
      if (trackEl) {
        trackEl.style.transition = 'none';
        trackEl.style.transform = '';
        trackEl.classList.remove('is-sliding');
      }
      return;
    }

    const isEditableElement = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return el instanceof HTMLElement && el.isContentEditable;
    };

    const hasOpenOverlay = (): boolean => {
      if (hasAppLevelModal) return true;
      if (document.documentElement.dataset.modalOpen === 'true') return true;
      return Boolean(
        document.querySelector('[data-modal-portal="true"], [role="dialog"], [aria-modal="true"], .fixed.inset-0')
      );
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

    const cancelRaf = () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };

    const clearSettleTimer = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (transitionEndCleanupRef.current) {
        transitionEndCleanupRef.current();
        transitionEndCleanupRef.current = null;
      }
    };

    const resetTrackImmediate = () => {
      cancelRaf();
      clearSettleTimer();
      isCommittingRef.current = false;
      pendingCommitTabRef.current = null;
      const trackEl = trackRef.current;
      if (!trackEl) return;
      trackEl.style.transition = 'none';
      trackEl.style.transform = '';
      trackEl.classList.remove('is-sliding');
    };

    const scheduleTrackTranslate = (dx: number) => {
      pendingDragDxRef.current = dx;
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const trackEl = trackRef.current;
        if (!trackEl) return;
        trackEl.style.transform = `translate3d(${pendingDragDxRef.current}px, 0, 0)`;
      });
    };

    const snapBackTrack = () => {
      cancelRaf();
      clearSettleTimer();
      const trackEl = trackRef.current;
      if (!trackEl || !trackEl.style.transform) return;
      trackEl.classList.add('is-sliding');
      trackEl.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      trackEl.style.transform = 'translate3d(0, 0, 0)';

      let finished = false;
      const finishSnapBack = () => {
        if (finished) return;
        finished = true;
        clearSettleTimer();
        const el = trackRef.current;
        if (el) {
          el.style.transition = 'none';
          el.style.transform = '';
          el.classList.remove('is-sliding');
          window.requestAnimationFrame(() => {
            if (trackRef.current && !touchSwipeRef.current.valid && !isCommittingRef.current) {
              trackRef.current.style.transition = '';
            }
          });
        }
      };

      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === trackEl && ev.propertyName === 'transform') {
          finishSnapBack();
        }
      };
      trackEl.addEventListener('transitionend', onEnd);
      transitionEndCleanupRef.current = () => trackEl.removeEventListener('transitionend', onEnd);
      settleTimerRef.current = window.setTimeout(finishSnapBack, 210);
    };

    const handleTouchStart = (e: TouchEvent) => {
      // Cancel any in-flight transition/animation immediately on a fresh touch
      if (isCommittingRef.current) {
        const pendingTab = pendingCommitTabRef.current;
        clearSettleTimer();
        cancelRaf();
        if (pendingTab && pendingTab !== activeTab) {
          skipNextEnterAnimRef.current = true;
          setActiveTab(pendingTab);
        } else {
          resetTrackImmediate();
        }
      } else {
        clearSettleTimer();
        const trackEl = trackRef.current;
        if (trackEl && (trackEl.style.transition || trackEl.style.transform)) {
          trackEl.style.transition = 'none';
          trackEl.style.transform = '';
          trackEl.classList.remove('is-sliding');
        }
        // Cancel any running CSS keyframe enter animation on the active pane
        const activePane = trackEl?.querySelector('.tab-slide-next, .tab-slide-prev') as HTMLElement | null;
        if (activePane) {
          activePane.classList.remove('tab-slide-next', 'tab-slide-prev');
        }
      }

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
        snapBackTrack();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;

      if (start.lockedAxis === 'none') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.25) {
          start.lockedAxis = 'horizontal';
          const trackEl = trackRef.current;
          if (trackEl) {
            trackEl.classList.add('is-sliding');
            trackEl.style.transition = 'none';
          }
        } else {
          start.lockedAxis = 'vertical';
          return;
        }
      }

      if (start.lockedAxis !== 'horizontal') return;
      scheduleTrackTranslate(dx);
    };

    const handleTouchCancel = () => {
      touchSwipeRef.current.valid = false;
      touchSwipeRef.current.lockedAxis = 'none';
      snapBackTrack();
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const start = touchSwipeRef.current;
      if (!start.valid) return;
      touchSwipeRef.current.valid = false;
      const wasHorizontal = start.lockedAxis === 'horizontal';
      start.lockedAxis = 'none';
      cancelRaf();

      if (hasOpenOverlay() || isEditableElement(document.activeElement) || e.changedTouches.length === 0) {
        if (wasHorizontal) snapBackTrack();
        return;
      }

      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;

      if (Math.abs(deltaX) < 80 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.6) {
        if (wasHorizontal) snapBackTrack();
        return;
      }

      const idx = visibleTabIds.indexOf(activeTab);
      if (idx === -1 || visibleTabIds.length < 2) {
        if (wasHorizontal) snapBackTrack();
        return;
      }

      // Swipe Right (deltaX > 0) => next tab; Swipe Left (deltaX < 0) => previous tab
      const isNext = deltaX > 0;
      const targetTabId = isNext
        ? visibleTabIds[(idx + 1) % visibleTabIds.length]
        : visibleTabIds[(idx - 1 + visibleTabIds.length) % visibleTabIds.length];

      const trackEl = trackRef.current;
      if (!trackEl) {
        skipNextEnterAnimRef.current = false;
        setActiveTab(targetTabId);
        return;
      }

      const width = trackEl.getBoundingClientRect().width || window.innerWidth;
      const targetX = isNext ? width : -width;
      isCommittingRef.current = true;
      pendingCommitTabRef.current = targetTabId;
      clearSettleTimer();
      trackEl.classList.add('is-sliding');
      trackEl.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      trackEl.style.transform = `translate3d(${targetX}px, 0, 0)`;

      // Keep track at targetX until React commits the new activeTab in useLayoutEffect (zero jump/flash)
      let committed = false;
      const commitActiveTab = () => {
        if (committed) return;
        committed = true;
        clearSettleTimer();
        skipNextEnterAnimRef.current = true;
        setActiveTab(targetTabId);
      };

      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === trackEl && ev.propertyName === 'transform') {
          commitActiveTab();
        }
      };
      trackEl.addEventListener('transitionend', onEnd);
      transitionEndCleanupRef.current = () => trackEl.removeEventListener('transitionend', onEnd);
      settleTimerRef.current = window.setTimeout(commitActiveTab, 210);
    };

    mainEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    mainEl.addEventListener('touchmove', handleTouchMove, { passive: true });
    mainEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    mainEl.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      cancelRaf();
      clearSettleTimer();
      mainEl.removeEventListener('touchstart', handleTouchStart);
      mainEl.removeEventListener('touchmove', handleTouchMove);
      mainEl.removeEventListener('touchend', handleTouchEnd);
      mainEl.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [activeTab, visibleTabIds, hasAppLevelModal, setActiveTab]);

  const noop = () => {};

  const renderTabContent = (tabId: string, isPreview: boolean) => {
    switch (tabId) {
      case 'dashboard':
        return (
          <DashboardView
            onOpenNewInvoice={isPreview ? noop : () => handleOpenNewInvoice()}
            onOpenNewPayment={isPreview ? noop : () => handleOpenNewPayment()}
            onOpenNewMerchant={
              isPreview
                ? noop
                : () => {
                    setSelectedMerchantForView(null);
                    setActiveTab('merchants');
                  }
            }
            onOpenNewProduct={isPreview ? noop : () => setActiveTab('products')}
            onOpenNewOrder={isPreview ? noop : () => setActiveTab('orders')}
            onSelectMerchant={isPreview ? noop : handleSelectMerchant}
            onEditInvoice={isPreview ? undefined : handleEditInvoice}
            onEditPayment={isPreview ? undefined : handleEditPayment}
            onPrintInvoice={
              isPreview
                ? undefined
                : (inv, balanceCtx) => {
                    setPrintableBalanceContext(balanceCtx || null);
                    setPrintableInvoice(inv);
                  }
            }
            onPrintPayment={
              isPreview
                ? undefined
                : (pay, balanceCtx) => {
                    setPrintableBalanceContext(balanceCtx || null);
                    setPrintablePayment(pay);
                  }
            }
            onPrintOrder={
              isPreview
                ? undefined
                : (ord) => {
                    setPrintableBalanceContext(null);
                    setPrintableOrder(ord);
                  }
            }
            onPrintExpense={
              isPreview
                ? undefined
                : (exp) => {
                    setPrintableBalanceContext(null);
                    setPrintableExpense(exp);
                  }
            }
          />
        );
      case 'tenants':
        return role === 'admin' && !isPreview ? <TenantsManager /> : null;
      case 'orders':
        return (
          <WorkOrdersView
            onSelectMerchant={isPreview ? noop : handleSelectMerchant}
            onPrintInvoice={
              isPreview
                ? undefined
                : (inv) => {
                    setPrintableBalanceContext(null);
                    setPrintableInvoice(inv);
                  }
            }
            onPrintOrder={
              isPreview
                ? undefined
                : (ord) => {
                    setPrintableBalanceContext(null);
                    setPrintableOrder(ord);
                  }
            }
          />
        );
      case 'debts':
        return (
          <MerchantDebtsView
            onSelectMerchant={isPreview ? noop : handleSelectMerchant}
            onOpenNewPayment={isPreview ? noop : (merchantId) => handleOpenNewPayment(merchantId)}
            onOpenNewInvoice={isPreview ? noop : (merchantId) => handleOpenNewInvoice(merchantId)}
          />
        );
      case 'personal':
        return <PersonalLedgerView />;
      case 'merchants':
        return (
          <MerchantsView
            initialSelectedMerchantId={isPreview ? null : selectedMerchantForView}
            onClearSelectedMerchant={isPreview ? noop : () => setSelectedMerchantForView(null)}
            onOpenNewInvoiceWithMerchant={isPreview ? noop : (mId) => handleOpenNewInvoice(mId)}
            onOpenNewPaymentWithMerchant={isPreview ? noop : (mId) => handleOpenNewPayment(mId)}
            onEditInvoice={isPreview ? undefined : handleEditInvoice}
            onEditPayment={isPreview ? undefined : handleEditPayment}
            onPrintInvoice={
              isPreview
                ? undefined
                : (inv, balanceCtx) => {
                    setPrintableBalanceContext(balanceCtx || null);
                    setPrintableInvoice(inv);
                  }
            }
            onPrintPayment={
              isPreview
                ? undefined
                : (pay, balanceCtx) => {
                    setPrintableBalanceContext(balanceCtx || null);
                    setPrintablePayment(pay);
                  }
            }
            onPrintMerchantStatement={
              isPreview
                ? undefined
                : (stmt) => {
                    setPrintableBalanceContext(null);
                    setPrintableMerchantStatement(stmt);
                  }
            }
          />
        );
      case 'invoices':
        return (
          <InvoicesView
            initialOpenCreate={isPreview ? false : autoOpenInvoice}
            initialEditingInvoice={isPreview ? null : editingInvoiceForView}
            initialMerchantId={isPreview ? null : invoiceMerchantId}
            initialProduct={isPreview ? null : invoicePreselectedProduct}
            onClearInitialCreate={
              isPreview
                ? noop
                : () => {
                    setAutoOpenInvoice(false);
                    setEditingInvoiceForView(null);
                    setInvoiceMerchantId(null);
                    setInvoicePreselectedProduct(null);
                  }
            }
            onPrintInvoice={
              isPreview
                ? undefined
                : (inv) => {
                    setPrintableBalanceContext(null);
                    setPrintableInvoice(inv);
                  }
            }
            onSelectMerchant={isPreview ? noop : handleSelectMerchant}
          />
        );
      case 'payments':
        return (
          <PaymentsView
            initialOpenCreate={isPreview ? false : autoOpenPayment}
            initialEditingPayment={isPreview ? null : editingPaymentForView}
            initialMerchantId={isPreview ? null : paymentMerchantId}
            onClearInitialCreate={
              isPreview
                ? noop
                : () => {
                    setAutoOpenPayment(false);
                    setEditingPaymentForView(null);
                    setPaymentMerchantId(null);
                  }
            }
            onPrintPayment={
              isPreview
                ? undefined
                : (pay) => {
                    setPrintableBalanceContext(null);
                    setPrintablePayment(pay);
                  }
            }
            onSelectMerchant={isPreview ? noop : handleSelectMerchant}
          />
        );
      case 'products':
        return (
          <ProductsView
            onSellProduct={isPreview ? noop : (product) => handleOpenNewInvoice(undefined, product)}
          />
        );
      case 'archive':
        return <MonthlyArchiveView />;
      case 'logs':
        return !isPreview ? <ActivityLogView /> : null;
      case 'recycle_bin':
        return !isPreview ? <RecycleBinView /> : null;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-200/60 dark:bg-slate-950 font-sans transition-colors duration-200" dir="rtl">
      
      {/* Mobile-Only Application Frame */}
      <div className="max-w-md mx-auto min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col relative shadow-2xl border-x border-slate-200 dark:border-slate-800">
        
        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="fixed top-14 left-0 right-0 z-[130] flex justify-center px-4 pointer-events-none animate-in fade-in slide-in-from-top-2 duration-200">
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

        {/* Main Content Area (Header & TopNav remain strictly static) */}
        <main ref={mainContentRef} className="flex-1 w-full min-w-full max-w-full box-border overflow-x-clip touch-pan-y">
          <div ref={trackRef} className="tab-track">
            {canPreloadPane(nextTabId) && (
              <div
                key={nextTabId}
                aria-hidden="true"
                className="tab-pane tab-pane-side tab-pane-next min-w-full max-w-full box-border px-3 pt-3 pb-8"
              >
                {renderTabContent(nextTabId, true)}
              </div>
            )}

            <div
              key={activeTab}
              ref={activePaneRef}
              className={`tab-pane min-w-full max-w-full box-border px-3 pt-3 pb-8 ${
                slideDirection === 'next'
                  ? 'tab-slide-next'
                  : slideDirection === 'prev'
                  ? 'tab-slide-prev'
                  : ''
              }`}
            >
              {renderTabContent(activeTab, false)}
            </div>

            {prevTabId !== nextTabId && canPreloadPane(prevTabId) && (
              <div
                key={prevTabId}
                aria-hidden="true"
                className="tab-pane tab-pane-side tab-pane-prev min-w-full max-w-full box-border px-3 pt-3 pb-8"
              >
                {renderTabContent(prevTabId, true)}
              </div>
            )}
          </div>
        </main>

        {/* Quick Payment Modal Portal (opens directly over current tab) */}
        {quickPaymentOpen && (
          <PaymentsView
            modalOnly
            initialOpenCreate={!editingPaymentForView}
            initialEditingPayment={editingPaymentForView}
            initialMerchantId={paymentMerchantId}
            onClearInitialCreate={() => {
              setQuickPaymentOpen(false);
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

        {/* Quick Invoice Modal Portal (opens directly over current tab) */}
        {quickInvoiceOpen && (
          <InvoicesView
            modalOnly
            initialOpenCreate={!editingInvoiceForView}
            initialEditingInvoice={editingInvoiceForView}
            initialMerchantId={invoiceMerchantId}
            initialProduct={invoicePreselectedProduct}
            onClearInitialCreate={() => {
              setQuickInvoiceOpen(false);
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
    let cancelled = false;
    const isTenant = role === 'tenant' && Boolean(tenantData);
    const isStaticHasaballah = isStaticHasaballahVariant();

    ensureDefaultDarkModeForTenant(isTenant || isStaticHasaballah);

    if (!isStaticHasaballah) {
      // Sync URL ?tenant= param only on the shared multi-tenant app
      try {
        const url = new URL(window.location.href);
        if (isTenant && tenantData) {
          const slug = buildTenantSlug(tenantData);
          if (url.searchParams.get('tenant') !== slug) {
            url.searchParams.set('tenant', slug);
            url.searchParams.delete('app');
            window.history.replaceState(window.history.state, '', url.toString());
          }
        } else if (isAuthenticated && role === 'admin' && url.searchParams.has('tenant')) {
          url.searchParams.delete('tenant');
          window.history.replaceState(window.history.state, '', url.toString());
        }
      } catch {
        // Ignore history API restrictions
      }
    }

    // Apply branch name, apple-touch-icon, theme-color, and manifest immediately
    applyDynamicManifest({ role, tenantData, iconSet: null });

    // Generate 1:1 padded PNG icons (192, 512, maskable 512, apple-touch 180) from branch's uploaded logo
    if (isTenant && tenantData?.logoUrl) {
      generatePWAIconSet(tenantData.logoUrl).then((iconSet) => {
        if (!cancelled && iconSet) {
          applyDynamicManifest({ role, tenantData, iconSet });
        }
      });
    }

    return () => {
      cancelled = true;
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
